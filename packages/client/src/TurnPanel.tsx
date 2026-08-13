/**
 * A barra do turno: quem age, o que ainda tem, e o que dá para fazer com isso.
 *
 * Era um painel vertical na coluna da direita, e estava no lugar errado por um motivo
 * simples: **o alvo da ação está no tabuleiro.** Escolher uma habilidade e clicar numa casa
 * eram dois gestos a 320 px de distância um do outro, com o olho indo e voltando a cada
 * jogada. Como barra encostada embaixo do tabuleiro, a lista de ações e as casas legais ficam
 * no mesmo campo de visão.
 *
 * O elemento central é a **régua de recursos** — uma conta de movimento e de ações em
 * pastilhas que apagam conforme são gastas. Ela existe porque a regra mais fácil de
 * descobrir errando é a de que *agir fecha o movimento*: o jogador bate, vai andar, e as
 * casas simplesmente não acendem mais. A régua mostra as pastilhas de movimento sendo
 * riscadas no instante do golpe, então a regra se explica quando morde, e não depois.
 *
 * Tudo o mais aqui é deliberadamente quieto. Uma tela de tática já pede muita leitura por
 * turno; a lista de ações precisa ser escaneável, não decorada.
 *
 * Compartilhado pelo hotseat (`BattleView`) e pelo PvP (`OnlinePanel`) — as duas telas
 * tinham cópias que já estavam divergindo.
 */

import { useEffect } from 'react'

import {
  effectiveMove,
  effectiveStats,
  remainingMove,
  type BattleState,
  type UnitState,
} from '@bb/engine'

import { StatusChips, statusesOf } from './statusUi.js'

import {
  movementClosedByAction,
  quotaName,
  quotas,
  turnExhausted,
  turnOptions,
  type ActionOption,
  type Selection,
} from './turn.js'

interface TurnPanelProps {
  readonly state: BattleState
  readonly unit: UnitState
  readonly selection: Selection
  /** `undefined` limpa a seleção; uma opção pronta seleciona ou executa na hora. */
  readonly onChoose: (option: ActionOption | undefined) => void
  readonly onEndTurn: () => void
  /** Falso no PvP quando é a vez do oponente: mostra o painel sem deixar agir. */
  readonly interactive?: boolean
  /** Botão direito no nome abre a ficha completa. */
  readonly onInspect?: (unit: UnitState, event: React.MouseEvent) => void
}

export function TurnPanel({
  state,
  unit,
  selection,
  onChoose,
  onEndTurn,
  interactive = true,
  onInspect,
}: TurnPanelProps) {
  const stats = effectiveStats(state, unit)
  const options = turnOptions(state, unit)
  const selectedId =
    selection?.kind === 'attack' ? 'attack' : selection?.kind === 'skill' ? selection.skill.id : undefined

  // Esc cancela. Sem uma saída, escolher a habilidade errada obriga a achar de novo o mesmo
  // botão para desmarcá-lo — que é uma saída que ninguém adivinha.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onChoose(undefined)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onChoose])

  const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0

  return (
    <div className="turn-bar">
      <div className="turn-side">
        <div
          className="who"
          onContextMenu={
            onInspect
              ? (event) => {
                  event.preventDefault()
                  onInspect(unit, event)
                }
              : undefined
          }
          title="Botão direito: ficha completa"
        >
          <span className={`dot team-${unit.team}`} />
          <strong>{unit.name}</strong>
          <span className="mono faint">
            {unit.hp}/{unit.maxHp}
          </span>
        </div>

        <div className="who-hp">
          <i style={{ width: `${Math.max(0, ratio * 100)}%` }} />
        </div>

        <div className="stat-inline mono">
          <span>ATK {stats.atk}</span>
          <span>SpATK {stats.spatk}</span>
          <span>DEF {stats.def}</span>
          <span>RES {stats.res}</span>
          <span>SPD {stats.spd}</span>
          <span>Mov {effectiveMove(state, unit)}</span>
        </div>

        {/* Os status de quem está agindo ficam aqui, e não só no menu de contexto: são a
            primeira coisa que muda o que vale a pena fazer neste turno. */}
        <StatusChips entries={statusesOf(state, unit)} />
      </div>

      <div className="turn-main">
        <div className="turn-top">
          <ResourceRail state={state} unit={unit} />
          <p className="turn-hint">{hint(state, unit, selection)}</p>
          <div className="spacer" />
          <button className="end-turn" disabled={!interactive} onClick={onEndTurn}>
            Encerrar turno
          </button>
        </div>

        <div className="action-list">
          {options.map((option) => (
            <button
              key={option.id}
              className={`action-btn ${selectedId === option.id ? 'selected' : ''} ${
                option.ready ? '' : 'closed'
              }`}
              disabled={!interactive || !option.ready}
              title={option.description}
              onClick={() => onChoose(selectedId === option.id ? undefined : option)}
            >
              <span className="nm">{option.name}</span>
              {option.needsSecond && option.ready ? <span className="two-step">2 casas</span> : null}
              <span className="note">{option.note}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * A régua: movimento e cotas de ação em pastilhas.
 *
 * O movimento vem primeiro porque a ordem do turno é essa — anda e depois age. Quando a
 * ação fecha o movimento, as pastilhas gastas ganham a marca de fechado em vez de
 * simplesmente sumirem: a diferença entre "acabou" e "você encerrou" é a regra inteira.
 */
function ResourceRail({ state, unit }: { readonly state: BattleState; readonly unit: UnitState }) {
  const moveTotal = effectiveMove(state, unit)
  const moveLeft = remainingMove(state, unit)
  const closed = movementClosedByAction(state, unit)

  return (
    <div className="rail">
      <div className={`rail-group ${closed ? 'closed' : ''} ${moveLeft > 0 ? 'live' : ''}`}>
        <span className="rail-label">Movimento</span>
        <Pips total={moveTotal} left={moveLeft} />
      </div>

      {quotas(state, unit).map((quota) => (
        <div
          key={quota.tag}
          className={`rail-group ${quota.left > 0 ? 'live' : ''} ${quota.tag === '*' ? '' : 'tagged'}`}
        >
          <span className="rail-label">{quotaName(quota.tag)}</span>
          <Pips total={quota.total} left={quota.left} />
        </div>
      ))}
    </div>
  )
}

/**
 * Uma pastilha por ponto. Acima de seis vira número — sete bolinhas ninguém conta de
 * relance, e contar de relance é a única coisa que a régua precisa fazer.
 */
function Pips({ total, left }: { readonly total: number; readonly left: number }) {
  if (total > 6) {
    return (
      <span className="pips numeric">
        {left}
        <i>/{total}</i>
      </span>
    )
  }

  return (
    <span className="pips" aria-label={`${left} de ${total}`}>
      {Array.from({ length: Math.max(total, 1) }, (_, index) => (
        <i key={index} className={index < left ? 'on' : 'off'} />
      ))}
    </span>
  )
}

/**
 * Uma linha de orientação, e uma só.
 *
 * A ordem é por urgência: o que a tela está esperando de você vem antes do que ela quer te
 * ensinar. Voz ativa, sem exclamação — a interface fala, não comemora.
 */
function hint(state: BattleState, unit: UnitState, selection: Selection): string {
  if (selection?.kind === 'skill' && selection.target) {
    return `${selection.skill.name}: escolha a segunda casa. Esc cancela.`
  }
  if (selection !== undefined) {
    const what = selection.kind === 'attack' ? 'Atacar' : selection.skill.name
    return `${what}: escolha o alvo no tabuleiro. Esc cancela.`
  }
  // Antes de tudo: se não há jogada, dizer isso. O turno normalmente encerra sozinho nessa
  // situação (ver `turnExhausted`), então esta linha só aparece na janela entre a intenção
  // sair e o servidor responder, no PvP — e é justamente aí que um tabuleiro apagado sem
  // explicação parece travamento.
  if (turnExhausted(state, unit)) {
    return 'Sem jogada possível: o turno passa sozinho.'
  }
  if (movementClosedByAction(state, unit)) {
    return 'Você agiu, então o movimento deste turno fechou.'
  }
  if (remainingMove(state, unit) > 0) {
    return 'Ande antes de agir — a ação fecha o movimento que sobrou.'
  }
  return 'Escolha uma ação, ou encerre o turno.'
}
