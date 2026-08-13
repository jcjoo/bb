/**
 * Partida hotseat local.
 *
 * O turno é **aberto**: cada passo — andar, atacar, usar habilidade — é aplicado na hora, e
 * a vez só passa quando não sobra nada ou quando o jogador encerra. A UI precisa ser assim
 * porque o resultado de um passo muda o que é legal no seguinte: a Disparada concede
 * movimento, o Combo de Corte concede ações. Com o turno fechado numa intenção só, essas
 * habilidades não tinham como existir.
 *
 * Como efeito colateral, a unidade aparece onde você clicou no instante do clique, em vez de
 * só depois de agir.
 *
 * A tela é modo, não aba: entra em tela cheia, apaga a navbar e devolve no rodapé o que ela
 * fazia (ver `ArenaShell`). O fim de partida é um modal, e cada golpe pode virar um duelo em
 * close-up — as duas coisas que faltavam para o combate parecer combate e não formulário.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { CATALOG } from '@bb/content'
import {
  applyTurn,
  beginTurn,
  createBattle,
  legalAttackTargets,
  legalMoves,
  legalSecondaryTargets,
  legalSkillTargets,
  remainingActions,
  samePos,
  unitById,
  type BattleEvent,
  type BattleState,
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

interface BattleViewProps {
  readonly map: MapDef
  readonly teams: readonly [readonly UnitSpec[], readonly UnitSpec[]]
  readonly onExit: () => void
}

export function BattleView({ map, teams, onExit }: BattleViewProps) {
  const [state] = useState<BattleState>(() => createBattle(CATALOG, map, teams))
  const [, forceRender] = useState(0)
  const [log, setLog] = useState<BattleEvent[]>([])
  const [selection, setSelection] = useState<Selection>(undefined)
  const [menu, setMenu] = useState<MenuAnchor | undefined>(undefined)
  const [logOpen, setLogOpen] = useState(false)
  const [cutIn, toggleCutIn] = useCutIn()
  const [resultSeen, setResultSeen] = useState(false)
  const { fx, pops, banner, duel, clearDuel, play, announce } = useBattleFx({ duels: cutIn })

  const inspectAt = useCallback((unitId: number, event: React.MouseEvent) => {
    setMenu({ unitId, x: event.clientX + 8, y: event.clientY + 8 })
  }, [])

  const redraw = useCallback(() => forceRender((tick) => tick + 1), [])

  const pushEvents = useCallback((events: readonly BattleEvent[]) => {
    setLog((previous) => [...previous, ...events].slice(-400))
  }, [])

  /**
   * Avança a iniciativa até alguém poder **jogar**.
   *
   * A engine já pula quem não pode agir — atordoado, morto. O que ela não pula é quem *pode*
   * agir e não tem o que fazer: cercado, todas as habilidades em recarga, nenhum inimigo ao
   * alcance. Esse turno chegava à tela sem nada aceso e ficava esperando um clique em
   * "Encerrar turno" para encerrar um turno que já estava encerrado.
   *
   * O laço tem teto igual ao número de unidades: se *todo mundo* estiver travado, ele para e
   * devolve o controle em vez de queimar a partida inteira sozinho. Nesse caso a saída manual
   * continua ali, que é o comportamento certo para uma situação que não deveria existir.
   */
  const advance = useCallback(() => {
    for (let guard = 0; guard <= state.units.length; guard++) {
      const start = beginTurn(state)
      pushEvents(start.events)

      const unit = start.unit
      if (!unit || !turnExhausted(state, unit)) break

      announce(`${unit.name} · sem jogada`)
      pushEvents(applyTurn(state, { unitId: unit.id, steps: [] }).events)
    }

    setSelection(undefined)
    redraw()
  }, [state, pushEvents, redraw, announce])

  useEffect(() => {
    if (state.activeUnitId === undefined && state.phase === 'active') advance()
    // Só na montagem: o avanço seguinte é disparado pelo fim de cada turno.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const active = state.activeUnitId !== undefined ? unitById(state, state.activeUnitId) : undefined

  const highlights = useMemo(() => {
    const out = new Map<string, Highlight>()
    if (!active) return out
    const origin = active.pos

    if (selection === undefined) {
      for (const pos of legalMoves(state, active)) out.set(key(pos), 'move')
      // Só marca o que dá para atacar **agora**. Antes marcava sempre, e depois de a ação
      // ter sido gasta o clique falhava em silêncio — que é como a tela parecia travada.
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
    // `state` é mutado no lugar; o contador de redesenho é o que sinaliza que mudou.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, active, selection, log.length])

  /**
   * Aplica um passo mantendo o turno aberto, e só encerra quando não sobra jogada.
   *
   * O encerramento automático preserva o ritmo antigo — mover e atacar ainda passa a vez
   * sozinho, porque aí a cota acabou — sem impedir quem tem ações extras de usá-las.
   */
  const step = useCallback(
    (turnStep: TurnStep | undefined, end = false) => {
      if (!active) return

      const before = remainingActions(state, active)
      const result = applyTurn(state, {
        unitId: active.id,
        steps: turnStep ? [turnStep] : [],
        end,
      })
      pushEvents(result.events)
      play(state, result.events)
      if (result.errors.length > 0) console.warn(result.errors)

      if (end) {
        advance()
        return
      }

      const after = remainingActions(state, active)

      // Encerra sozinho quando não sobrou **jogada** — e não quando não sobrou orçamento. A
      // diferença é o caso comum de ter ação de sobra sem nenhum alvo ao alcance: pela conta
      // antiga o turno continuava aberto sobre um tabuleiro apagado. Ver `turnExhausted`.
      if (turnExhausted(state, active)) {
        pushEvents(applyTurn(state, { unitId: active.id, steps: [] }).events)
        advance()
        return
      }

      // Uma ação que concede outra ação precisa apontar para ela. "Como em Cima, Assim
      // Embaixo" dá um ataque; o Combo de Corte dá dois cortes. Sem este salto, a habilidade
      // concede a ação e o jogador tem que descobrir sozinho que ela apareceu.
      setSelection(chainedSelection(state, active, grantedQuota(before, after)))
      redraw()
    },
    [state, active, pushEvents, advance, redraw, play],
  )

  /**
   * Clique no nome de uma ação.
   *
   * Alvo próprio resolve na hora: pedir para clicar na própria casa depois de já ter clicado
   * no nome da habilidade é um passo que não decide nada.
   */
  const choose = useCallback(
    (option: ActionOption | undefined) => {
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
    },
    [active, step],
  )

  const onTileClick = useCallback(
    (pos: Pos) => {
      if (!active) return
      const highlight = highlights.get(key(pos))
      if (!highlight) return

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
        // Habilidade de duas casas: o primeiro clique só escolhe o alvo, e o highlight
        // seguinte sai dele.
        if (selection.skill.target?.secondary) {
          setSelection({ ...selection, target: pos })
          return
        }
        step({ kind: 'skill', skillId: selection.skill.id, target: pos })
      }
    },
    [active, highlights, selection, step],
  )

  const finished = state.phase === 'finished'

  const menuUnit = menu !== undefined ? unitById(state, menu.unitId) : undefined

  return (
    <ArenaShell>
      <InitiativeStrip state={state} onInspect={(unit, event) => inspectAt(unit.id, event)} />

      <div className="arena-board">
        <Board
          state={state}
          highlights={highlights}
          fx={fx}
          pops={pops}
          onTileClick={finished ? undefined : onTileClick}
          onTileContextMenu={(pos, event) => {
            const unit = state.units.find((entry) => entry.alive && samePos(entry.pos, pos))
            if (unit) inspectAt(unit.id, event)
          }}
          {...(banner !== undefined ? { banner } : {})}
          {...(active ? { activeUnitId: active.id } : {})}
        />
      </div>

      <div className="arena-dock">
        {active && !finished ? (
          <TurnPanel
            state={state}
            unit={active}
            selection={selection}
            onChoose={choose}
            onEndTurn={() => step(undefined, true)}
            onInspect={(unit, event) => inspectAt(unit.id, event)}
          />
        ) : (
          <div className="turn-bar waiting">
            <p className="faint">
              {finished ? 'Partida encerrada.' : 'Passando a vez…'}
            </p>
          </div>
        )}

        <ArenaFooter
          title={map.name}
          facts={[
            { label: 'Turno', value: String(state.turn) },
            { label: 'Formato', value: `${teams[0].length}v${teams[1].length}` },
            { label: 'Campo', value: `${map.width}×${map.height}` },
            { label: 'Modo', value: 'hotseat' },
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
          <button className="danger" onClick={onExit}>
            Sair da batalha
          </button>
        </ArenaFooter>
      </div>

      {logOpen ? <LogPanel state={state} log={log} onClose={() => setLogOpen(false)} /> : null}

      {menu !== undefined && menuUnit ? (
        <UnitMenu
          state={state}
          unit={menuUnit}
          at={menu}
          onClose={() => setMenu(undefined)}
        />
      ) : null}

      {/* O duelo sai de cena antes do modal: ver o golpe que decidiu a partida e só então
          ler o resultado é a ordem certa dos dois. */}
      {duel ? <CombatCutIn duel={duel} onDone={clearDuel} /> : null}

      {finished && !resultSeen && !duel ? (
        <VictoryModal
          outcome={state.winner === undefined ? 'draw' : 'win'}
          title={
            state.winner === undefined
              ? 'Empate por limite de turnos.'
              : `Time ${state.winner === 0 ? 'Azul' : 'Vermelho'} venceu.`
          }
          subtitle="Hotseat local · os dois times saíram do mesmo acervo."
          rows={battleSummary(state)}
          onReview={() => setResultSeen(true)}
          onExit={onExit}
        />
      ) : null}
    </ArenaShell>
  )
}
