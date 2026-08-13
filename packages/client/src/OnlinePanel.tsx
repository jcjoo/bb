/**
 * PvP online.
 *
 * O cliente **não** é dono do estado da batalha. Ele mantém uma cópia local aplicando os
 * eventos que o servidor manda, e envia intenções. Como as duas pontas rodam a mesma
 * engine, a cópia local nunca diverge — mas se divergisse, quem está certo é o servidor
 * (research.md §5.1).
 *
 * Por isso a cópia local é reconstruída a partir de `battle_start` e alimentada só por
 * eventos: nunca aplicamos `applyTurn` localmente na partida online. O saldo do turno
 * (movimento e ações gastos) também vem do servidor, pela mesma razão — é ele quem sabe
 * quanto já foi gasto, e é dele que o cliente copia para calcular o que ainda é legal.
 *
 * A entrada é por **sala**, não por fila: quem joga escolhe contra quem, em vez de o
 * servidor parear. Com a base pequena, uma fila só emparelha quem já tinha combinado por
 * fora — a sala com código torna isso explícito.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CATALOG } from '@bb/content'
import {
  createBattle,
  legalAttackTargets,
  legalMoves,
  legalSecondaryTargets,
  legalSkillTargets,
  remainingActions,
  remainingMove,
  unitById,
  type BattleEvent,
  type BattleState,
  type CharacterDef,
  type Level,
  type MapDef,
  type Pos,
  type TurnStep,
  type UnitSpec,
} from '@bb/engine'

import { ArenaFooter, ArenaShell } from './ArenaShell.js'
import { Board, key, type Highlight } from './Board.js'
import { CombatCutIn } from './CombatCutIn.js'
import { InitiativeStrip } from './InitiativeStrip.js'
import { LogPanel } from './LogPanel.js'
import { TurnPanel } from './TurnPanel.js'
import { UnitMenu, type MenuAnchor } from './UnitMenu.js'
import { VictoryModal, battleSummary } from './VictoryModal.js'
import { socketUrl } from './api.js'
import { useBattleFx } from './battleFx.js'
import { useCutIn } from './prefs.js'
import {
  canAttackNow,
  chainedSelection,
  grantedQuota,
  turnExhausted,
  type ActionOption,
  type Selection,
} from './turn.js'

interface OnlinePanelProps {
  readonly roster: readonly CharacterDef[]
  readonly level: Level
}

interface OpenRoom {
  readonly code: string
  readonly host: string
  readonly format: number
  readonly level: Level
  readonly waitingSec: number
}

interface TurnBudget {
  readonly unitId: number
  readonly moveUsed: number
  readonly actionsSpent: Record<string, number>
  readonly statuses: readonly string[]
}

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'connecting' }
  | { readonly kind: 'hosting'; readonly code: string; readonly closed: boolean }
  | { readonly kind: 'playing' }
  | { readonly kind: 'over'; readonly winner: number | undefined; readonly reason: string }

export function OnlinePanel({ roster, level }: OnlinePanelProps) {
  const [format, setFormat] = useState(5)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [error, setError] = useState<string | undefined>(undefined)
  const [picked, setPicked] = useState<string[]>([])
  const [closed, setClosed] = useState(false)
  const [rooms, setRooms] = useState<OpenRoom[]>([])
  const [joinCode, setJoinCode] = useState('')

  const [state, setState] = useState<BattleState | undefined>(undefined)
  const [myTeam, setMyTeam] = useState(0)
  const [activeUnitId, setActiveUnitId] = useState<number | undefined>(undefined)
  const [opponent, setOpponent] = useState('')
  const [deadline, setDeadline] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  const [selection, setSelection] = useState<Selection>(undefined)
  const [cutIn, toggleCutIn] = useCutIn()
  const { fx, pops, banner, duel, clearDuel, play } = useBattleFx({ duels: cutIn })
  const [menu, setMenu] = useState<MenuAnchor | undefined>(undefined)
  const [log, setLog] = useState<BattleEvent[]>([])
  const [logOpen, setLogOpen] = useState(false)
  const [resultSeen, setResultSeen] = useState(false)

  const inspectAt = (unitId: number, event: React.MouseEvent) => {
    setMenu({ unitId, x: event.clientX + 8, y: event.clientY + 8 })
  }

  const socketRef = useRef<WebSocket | undefined>(undefined)
  // O handler do socket é registrado uma vez; sem a referência viva, ele leria o estado do
  // render em que foi criado.
  const stateRef = useRef<BattleState | undefined>(undefined)
  stateRef.current = state
  const activeRef = useRef<number | undefined>(undefined)
  activeRef.current = activeUnitId
  const myTeamRef = useRef(0)
  myTeamRef.current = myTeam
  /** Última situação em que o turno foi encerrado sozinho. Ver o handler de `events`. */
  const autoEndRef = useRef<string | undefined>(undefined)

  const eligible = useMemo(
    () => roster.filter((character) => character.versions[level] !== undefined),
    [roster, level],
  )

  // Relógio: só um tique de 1 s para desenhar. A autoridade sobre o tempo é do servidor,
  // que é quem encerra a partida quando o banco acaba (research.md §5.3).
  useEffect(() => {
    if (phase.kind !== 'playing') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [phase.kind])

  const send = useCallback((message: unknown) => {
    const socket = socketRef.current
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
  }, [])

  const connect = useCallback(() => {
    if (socketRef.current) return socketRef.current

    const socket = new WebSocket(socketUrl())
    socketRef.current = socket

    socket.onclose = () => {
      socketRef.current = undefined
      setPhase((previous) => (previous.kind === 'playing' ? previous : { kind: 'idle' }))
    }
    socket.onerror = () => setError('Conexão perdida com o servidor.')

    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as {
        type: string
        [k: string]: unknown
      }

      switch (message.type) {
        case 'room_open':
          setPhase({ kind: 'hosting', code: String(message.code), closed: message.closed === true })
          setError(undefined)
          return

        case 'room_list':
          setRooms(message.rooms as OpenRoom[])
          return

        case 'left_room':
          setPhase({ kind: 'idle' })
          return

        case 'battle_start': {
          const map = message.map as MapDef
          const teams = message.teams as [UnitSpec[], UnitSpec[]]
          setState(createBattle(CATALOG, map, teams))
          setMyTeam(message.team as number)
          setOpponent(String(message.opponent))
          setPhase({ kind: 'playing' })
          setError(undefined)
          // Partida nova, registro e resultado zerados: sem isto, a segunda partida abre com
          // o log da primeira e com o modal de vitória já dispensado.
          setLog([])
          setResultSeen(false)
          autoEndRef.current = undefined
          return
        }

        case 'events': {
          const budget = message.budget as TurnBudget | undefined
          const events = message.events as BattleEvent[]
          setLog((previous) => [...previous, ...events].slice(-400))
          const current = stateRef.current
          const wasActing = activeRef.current
          // Cotas de antes de aplicar: é a comparação que revela uma ação recém-concedida.
          const before =
            current && wasActing !== undefined
              ? quotasOf(current, wasActing)
              : undefined

          if (current) {
            // `applyEvents` muta a cópia local e devolve o mesmo objeto, então aplicar aqui
            // em vez de dentro do atualizador não muda nada — e é o que permite animar
            // depois, a partir das posições finais.
            setState(applyEvents(current, events, budget))
            play(current, events)
          }

          const acting = message.activeUnitId as number | undefined
          setActiveUnitId(acting)

          // Encadeamento: se continua sendo a mesma unidade e ela ganhou uma cota que não
          // tinha, a tela aponta para a ação concedida em vez de deixar o jogador procurar.
          const unit = current && acting !== undefined ? unitById(current, acting) : undefined
          setSelection(
            before && unit && acting === wasActing
              ? chainedSelection(current!, unit, grantedQuota(before, remainingActions(current!, unit)))
              : undefined,
          )
          const clock = message.clock as { turnDeadline: number } | undefined
          if (clock) setDeadline(clock.turnDeadline)

          /*
           * Encerramento automático, do lado certo do relógio.
           *
           * No hotseat dá para prever o fim do turno logo depois de aplicar o passo, porque o
           * cliente é dono do estado. Aqui não é: o servidor é a autoridade, e é o estado
           * *depois* dos eventos dele que diz se ainda existe jogada. Por isso a checagem mora
           * aqui, no fim do handler, e não junto do envio da intenção — onde ela teria de
           * adivinhar as posições que o passo ainda ia produzir.
           *
           * A trava por `${unidade}:${ações}` impede o laço óbvio: se o servidor recusar o
           * encerramento, o `events` seguinte reentraria aqui com o mesmo estado e mandaria de
           * novo, para sempre. Uma intenção automática por situação, e depois disso a decisão
           * volta a ser do jogador.
           */
          if (current && unit && acting !== undefined && unit.team === myTeamRef.current) {
            const at = `${acting}:${current.actionCount}`
            if (autoEndRef.current !== at && turnExhausted(current, unit)) {
              autoEndRef.current = at
              send({ type: 'submit_intent', intent: { unitId: acting, steps: [], end: true } })
            }
          }
          return
        }

        case 'clock': {
          const clock = message.clock as { turnDeadline: number }
          setDeadline(clock.turnDeadline)
          return
        }

        case 'battle_end':
          setPhase({
            kind: 'over',
            winner: message.winner as number | undefined,
            reason: String(message.reason),
          })
          setActiveUnitId(undefined)
          return

        case 'error':
          setError(String(message.message))
          return
      }
    }

    return socket
  }, [])

  useEffect(() => () => socketRef.current?.close(), [])

  /** Conecta se preciso e manda a mensagem quando o socket estiver pronto. */
  const sendWhenReady = useCallback(
    (message: unknown) => {
      const socket = connect()
      if (socket.readyState === WebSocket.OPEN) send(message)
      else socket.addEventListener('open', () => send(message), { once: true })
    },
    [connect, send],
  )

  // A lista de salas se atualiza sozinha enquanto o jogador está no saguão: uma sala aberta
  // agora não aparecer até ele clicar em algo é o tipo de coisa que faz parecer vazio.
  useEffect(() => {
    if (phase.kind !== 'idle' && phase.kind !== 'hosting') return
    sendWhenReady({ type: 'list_rooms' })
    const timer = setInterval(() => send({ type: 'list_rooms' }), 4000)
    return () => clearInterval(timer)
  }, [phase.kind, sendWhenReady, send])

  const createRoom = () => {
    if (picked.length !== format) {
      setError(`Escolha exatamente ${format} personagens.`)
      return
    }
    setError(undefined)
    setPhase({ kind: 'connecting' })
    sendWhenReady({ type: 'create_room', format, level, characterIds: picked, closed })
  }

  const joinRoom = (code: string, roomFormat: number) => {
    if (picked.length !== roomFormat) {
      setError(`Essa sala é ${roomFormat}v${roomFormat}: escolha ${roomFormat} personagens.`)
      return
    }
    setError(undefined)
    setPhase({ kind: 'connecting' })
    sendWhenReady({ type: 'join_room', code, characterIds: picked })
  }

  // --- interação do tabuleiro ----------------------------------------------

  const active = state && activeUnitId !== undefined ? unitById(state, activeUnitId) : undefined
  const myTurn = active?.team === myTeam

  const highlights = useMemo(() => {
    const out = new Map<string, Highlight>()
    if (!state || !active || !myTurn) return out
    const origin = active.pos

    if (selection === undefined) {
      for (const pos of legalMoves(state, active)) out.set(key(pos), 'move')
      // Só o que dá para fazer agora: marcar um ataque já gasto é prometer o que o servidor
      // vai recusar.
      if (canAttackNow(state, active)) {
        for (const pos of legalAttackTargets(state, active, origin)) out.set(key(pos), 'attack')
      }
      return out
    }
    if (selection.kind === 'attack') {
      for (const pos of legalAttackTargets(state, active, origin)) out.set(key(pos), 'attack')
    } else if (selection.target) {
      for (const pos of legalSecondaryTargets(state, active, selection.skill, selection.target)) {
        out.set(key(pos), 'skill')
      }
    } else {
      for (const pos of legalSkillTargets(state, active, selection.skill, origin)) {
        out.set(key(pos), 'skill')
      }
    }
    return out
  }, [state, active, selection, myTurn])

  /**
   * Manda um passo do turno. `end` decide se a vez passa.
   *
   * A previsão aqui é grosseira de propósito — só conta cota e movimento, sem saber se ainda
   * haverá alvo depois do passo. Ela existe para o caso comum (mover e atacar passa a vez com
   * dois cliques) economizar uma ida ao servidor.
   *
   * O caso fino — sobrou ação, mas não sobrou nada para fazer com ela — não dá para prever
   * daqui, porque depende das posições que o passo ainda vai produzir. Ele é resolvido no
   * handler de `events`, sobre o estado que o servidor devolveu. As duas camadas se somam: esta
   * é rápida e às vezes cega, a de lá é exata e custa um ida-e-volta.
   */
  const step = (turnStep: TurnStep | undefined, end = false) => {
    if (!active || !state) return

    let shouldEnd = end
    if (!shouldEnd && turnStep) {
      // A previsão é otimista de propósito: se errar, o servidor manda o saldo real no
      // evento seguinte e a tela se corrige. Quem decide é ele.
      const actionsLeft = [...remainingActions(state, active).values()].reduce((a, b) => a + b, 0)
      const costsAction = turnStep.kind !== 'move'
      const moveLeft = remainingMove(state, active)
      shouldEnd = costsAction ? actionsLeft <= 1 && moveLeft === 0 : moveLeft <= 1 && actionsLeft === 0
    }

    send({
      type: 'submit_intent',
      intent: {
        unitId: active.id,
        steps: turnStep ? [turnStep] : [],
        end: shouldEnd,
      },
    })
  }

  /**
   * Clique no nome de uma ação. Alvo próprio resolve na hora, sem pedir uma casa.
   */
  const choose = (option: ActionOption | undefined) => {
    if (!active || !option || !option.ready) {
      setSelection(undefined)
      return
    }
    if (option.id === 'attack') {
      setSelection({ kind: 'attack' })
      return
    }
    const skill = option.skill
    if (!skill) return
    if (option.immediate) {
      step({ kind: 'skill', skillId: skill.id, target: active.pos })
      return
    }
    setSelection({ kind: 'skill', skill })
  }

  const onTileClick = (pos: Pos) => {
    if (!active || !myTurn) return
    const highlight = highlights.get(key(pos))
    if (highlight === 'move') step({ kind: 'move', to: pos })
    else if (highlight === 'attack') step({ kind: 'attack', target: pos })
    else if (highlight === 'skill' && selection?.kind === 'skill') {
      if (selection.target) {
        step({
          kind: 'skill',
          skillId: selection.skill.id,
          target: selection.target,
          target2: pos,
        })
        return
      }
      if (selection.skill.target?.secondary) {
        setSelection({ ...selection, target: pos })
        return
      }
      step({ kind: 'skill', skillId: selection.skill.id, target: pos })
    }
  }

  // --- render ---------------------------------------------------------------

  if (phase.kind === 'playing' || phase.kind === 'over') {
    const remaining = Math.max(0, Math.floor((deadline - now) / 1000))

    const menuUnit =
      menu !== undefined ? state?.units.find((entry) => entry.id === menu.unitId) : undefined

    const clock = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`

    return (
      <ArenaShell>
        {/* O aviso de turno fica sobre o tabuleiro, não num cabeçalho: em PvP é a informação
            que decide se vale a pena olhar a tela agora. */}
        <div className={`arena-turn ${myTurn ? 'mine' : ''}`}>
          <span className={`dot team-${myTeam}`} />
          {phase.kind === 'over' ? 'partida encerrada' : myTurn ? 'seu turno' : `turno de ${opponent}`}
        </div>

        {error ? <div className="errors arena-error">{error}</div> : null}

        {state ? (
          <InitiativeStrip state={state} onInspect={(unit, event) => inspectAt(unit.id, event)} />
        ) : null}

        <div className="arena-board">
          {state ? (
            <Board
              state={state}
              highlights={highlights}
              fx={fx}
              pops={pops}
              onTileClick={phase.kind === 'playing' ? onTileClick : undefined}
              onTileContextMenu={(pos, event) => {
                const unit = state.units.find(
                  (entry) => entry.alive && entry.pos.x === pos.x && entry.pos.y === pos.y,
                )
                if (unit) inspectAt(unit.id, event)
              }}
              {...(banner !== undefined ? { banner } : {})}
              {...(active ? { activeUnitId: active.id } : {})}
            />
          ) : null}
        </div>

        <div className="arena-dock">
          {active && state ? (
            <TurnPanel
              state={state}
              unit={active}
              selection={selection}
              onChoose={choose}
              onEndTurn={() => step(undefined, true)}
              interactive={myTurn && phase.kind === 'playing'}
              onInspect={(unit, event) => inspectAt(unit.id, event)}
            />
          ) : (
            <div className="turn-bar waiting">
              <p className="faint">Aguardando o oponente.</p>
            </div>
          )}

          <ArenaFooter
            title={`contra ${opponent}`}
            facts={[
              ...(state ? [{ label: 'Turno', value: String(state.turn) }] : []),
              { label: 'Lado', value: myTeam === 0 ? 'azul' : 'vermelho' },
              ...(phase.kind === 'playing'
                ? [{ label: 'Relógio', value: clock, ...(remaining < 10 ? { tone: 'alert' as const } : {}) }]
                : []),
            ]}
          >
            <button
              className={cutIn ? 'selected' : ''}
              onClick={toggleCutIn}
              title="Corte de câmera a cada golpe. Um clique pula a cena em andamento."
            >
              Duelo {cutIn ? 'ligado' : 'desligado'}
            </button>
            <button className={logOpen ? 'selected' : ''} onClick={() => setLogOpen(!logOpen)}>
              Registro
            </button>
            {phase.kind === 'playing' ? (
              <button className="danger" onClick={() => send({ type: 'resign' })}>
                Desistir
              </button>
            ) : (
              <button className="danger" onClick={() => setPhase({ kind: 'idle' })}>
                Sair da batalha
              </button>
            )}
          </ArenaFooter>
        </div>

        {logOpen && state ? (
          <LogPanel state={state} log={log} onClose={() => setLogOpen(false)} />
        ) : null}

        {menu !== undefined && menuUnit && state ? (
          <UnitMenu state={state} unit={menuUnit} at={menu} onClose={() => setMenu(undefined)} />
        ) : null}

        {duel ? <CombatCutIn duel={duel} onDone={clearDuel} /> : null}

        {phase.kind === 'over' && state && !resultSeen && !duel ? (
          <VictoryModal
            outcome={phase.winner === undefined ? 'draw' : phase.winner === myTeam ? 'win' : 'loss'}
            title={
              phase.winner === undefined
                ? 'Ninguém derrubou o time do outro.'
                : phase.winner === myTeam
                  ? `Você venceu ${opponent}.`
                  : `${opponent} venceu.`
            }
            subtitle={phase.reason}
            rows={battleSummary(state)}
            onReview={() => setResultSeen(true)}
            onExit={() => setPhase({ kind: 'idle' })}
            exitLabel="Voltar ao saguão"
          />
        ) : null}
      </ArenaShell>
    )
  }

  // --- saguão ---------------------------------------------------------------

  if (phase.kind === 'hosting') {
    return (
      <div className="plate" style={{ maxWidth: 440 }}>
        <div className="plate-head">
          <h2 className="plate-title">Sala aberta</h2>
          <span className="plate-rule" />
          <span className="hint">{phase.closed ? 'fechada' : 'pública'}</span>
        </div>

        <p className="plate-note">Passe o código para quem vai jogar com você.</p>

        <div className="code-plate">
          <code>{phase.code}</code>
          <button
            className="btn"
            onClick={() => {
              void navigator.clipboard.writeText(phase.code)
            }}
          >
            Copiar
          </button>
        </div>

        <p className="hint">
          {format}v{format} · nível {level} · {picked.length} personagens enviados. A partida
          começa sozinha quando alguém entrar.
        </p>

        <button
          className="btn"
          style={{ marginTop: 14 }}
          onClick={() => {
            send({ type: 'leave_room' })
            setPhase({ kind: 'idle' })
          }}
        >
          Fechar sala
        </button>
      </div>
    )
  }

  return (
    <div className="lobby">
      <div className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Seu time</h2>
          <span className="plate-rule" />
          <span className={`tally ${picked.length === format ? 'is-done' : ''}`}>
            <b>{picked.length}</b>/{format}
          </span>
        </div>

        {/* Havia um seletor de nível aqui, com 50 e 100. O nível 50 saiu do jogo e nenhum
            personagem tem essa versão — o que a opção fazia era abrir uma sala em que ninguém
            do próprio acervo cabe. O nível virou o rótulo que ele já era. */}
        <div className="bar-row" style={{ marginBottom: 14 }}>
          <label className="field-set">
            <span>Formato</span>
            <select
              className="field"
              value={format}
              onChange={(event) => {
                setFormat(Number(event.target.value))
                setPicked([])
              }}
            >
              {[1, 2, 3, 4, 5].map((size) => (
                <option key={size} value={size}>
                  {size}v{size}
                  {size === 5 ? ' (canônico)' : ''}
                </option>
              ))}
            </select>
          </label>

          <span className="hint">nível {level}</span>
        </div>

        <div className="pick-list">
          {eligible.map((character) => {
            const chosen = picked.includes(character.id)
            return (
              <button
                key={character.id}
                className={`pick ${chosen ? 'is-on' : ''}`}
                onClick={() =>
                  setPicked((previous) =>
                    chosen
                      ? previous.filter((id) => id !== character.id)
                      : previous.length < format
                        ? [...previous, character.id]
                        : previous,
                  )
                }
              >
                <span>{character.name}</span>
                {chosen ? (
                  <span className="pick-slot">{picked.indexOf(character.id) + 1}</span>
                ) : null}
              </button>
            )
          })}
          {eligible.length === 0 ? (
            <p className="hint" style={{ margin: '4px 6px' }}>
              Nenhum personagem com versão Lv{level}. Só entra na sala Lv{level} quem tem a
              versão daquele nível.
            </p>
          ) : null}
        </div>

        {error ? (
          <div className="errors" style={{ marginBottom: 12 }}>
            {error}
          </div>
        ) : null}

        <label className="check" style={{ marginBottom: 12 }}>
          <input
            type="checkbox"
            checked={closed}
            onChange={(event) => setClosed(event.target.checked)}
          />
          Sala fechada — não aparece na lista, só entra quem tem o código
        </label>

        <button
          className="btn is-steel btn-block"
          onClick={createRoom}
          disabled={phase.kind === 'connecting'}
        >
          {phase.kind === 'connecting' ? 'Conectando…' : 'Abrir sala'}
        </button>
      </div>

      <div className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Salas abertas</h2>
          <span className="plate-rule" />
          <button className="btn" onClick={() => send({ type: 'list_rooms' })}>
            Atualizar
          </button>
        </div>

        <div className="bar-row" style={{ marginBottom: 8 }}>
          <input
            className="field code-field"
            placeholder="CÓDIGO"
            maxLength={5}
            value={joinCode}
            onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
          />
          <button
            className="btn is-steel"
            disabled={joinCode.length < 5}
            onClick={() => joinRoom(joinCode, format)}
          >
            Entrar
          </button>
        </div>

        <p className="plate-note">
          Entrando por código, confira que o formato acima é o mesmo da sala.
        </p>

        <div className="room-list">
          {rooms.map((room) => (
            <button
              key={room.code}
              className="room"
              onClick={() => joinRoom(room.code, room.format)}
            >
              <code>{room.code}</code>
              <span className="room-host">{room.host}</span>
              <span className="room-rules">
                {room.format}v{room.format} · Lv{room.level}
              </span>
              <span className="room-wait">{formatWait(room.waitingSec)}</span>
            </button>
          ))}
          {rooms.length === 0 ? (
            <p className="hint" style={{ margin: '6px 2px' }}>
              Nenhuma sala aberta. Abra a sua — ela aparece aqui para os outros.
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** As cotas restantes de uma unidade, ou `undefined` se ela não está mais no tabuleiro. */
function quotasOf(state: BattleState, unitId: number): ReadonlyMap<string, number> | undefined {
  const unit = unitById(state, unitId)
  return unit ? remainingActions(state, unit) : undefined
}

function formatWait(seconds: number): string {
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}min`
}

/**
 * Aplica os eventos do servidor à cópia local.
 *
 * Cobre só o que muda o desenho do tabuleiro. Não recalcula nada de regra — se um evento
 * novo aparecer e não estiver aqui, a tela fica desatualizada, nunca *errada*: a verdade
 * segue no servidor.
 */
function applyEvents(
  state: BattleState,
  events: readonly BattleEvent[],
  budget: TurnBudget | undefined,
): BattleState {
  for (const event of events) {
    switch (event.type) {
      case 'move':
      case 'push': {
        const unit = unitById(state, event.unitId)
        if (unit) unit.pos = { ...event.to }
        break
      }
      case 'damage': {
        const unit = unitById(state, event.unitId)
        if (unit) unit.hp = Math.max(0, unit.hp - event.amount)
        break
      }
      case 'heal': {
        const unit = unitById(state, event.unitId)
        if (unit) unit.hp = Math.min(unit.maxHp, unit.hp + event.amount)
        break
      }
      case 'death': {
        const unit = unitById(state, event.unitId)
        if (unit) {
          unit.alive = false
          unit.hp = 0
        }
        break
      }
      case 'terrain': {
        const index = event.pos.y * state.grid.width + event.pos.x
        state.grid.terrain[index] = event.to
        break
      }
      case 'obstacle-damaged': {
        const index = event.pos.y * state.grid.width + event.pos.x
        state.grid.obstacleHp[index] = Math.max(
          0,
          (state.grid.obstacleHp[index] ?? 0) - event.amount,
        )
        break
      }
      case 'turn-start':
        state.turn = event.turn
        state.activeUnitId = event.unitId
        break
      case 'battle-end':
        state.phase = 'finished'
        if (event.winner !== undefined) state.winner = event.winner
        break
    }
  }

  // O saldo vem do servidor por último e sobrescreve qualquer palpite local: é ele quem
  // decide quanto do turno já foi gasto e quais status estão valendo.
  if (budget) {
    const unit = unitById(state, budget.unitId)
    if (unit) {
      unit.moveUsed = budget.moveUsed
      unit.actionsSpent = { ...budget.actionsSpent }
      unit.statuses = budget.statuses.map((statusId) => ({
        statusId,
        turnsLeft: 1,
        sourceId: unit.id,
      }))
    }
  }

  // Cópia rasa: o React precisa de identidade nova para repintar, e o estado interno já foi
  // mutado no lugar.
  return { ...state }
}
