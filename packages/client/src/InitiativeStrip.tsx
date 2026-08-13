/**
 * Fita de iniciativa, no topo do tabuleiro.
 *
 * Era um painel vertical na coluna da direita, e o problema não era o desenho: era a
 * distância. A ordem de quem age é a informação que se consulta **enquanto** se olha o
 * tabuleiro — "dá tempo de andar até lá antes dele agir?" é uma pergunta sobre as duas coisas
 * ao mesmo tempo. Com a lista a 320 px de distância, o olho fazia a viagem toda vez.
 *
 * Horizontal e encostada no tabuleiro, ela vira parte da mesma leitura. A ordem é a prevista
 * pela barra de gauge, que a engine já expõe de graça — quem está mais perto do limiar age
 * antes.
 */

import { effectiveStats, type BattleState, type UnitState } from '@bb/engine'

import { Sprite } from './sprites.js'
import { StatusDots, statusesOf } from './statusUi.js'

interface InitiativeStripProps {
  readonly state: BattleState
  /** Botão direito abre a ficha, igual ao tabuleiro. */
  readonly onInspect?: (unit: UnitState, event: React.MouseEvent) => void
}

export function InitiativeStrip({ state, onInspect }: InitiativeStripProps) {
  const alive = state.units.filter((unit) => unit.alive)
  const fallen = state.units.filter((unit) => !unit.alive)

  const order = [...alive].sort((a, b) => {
    const byGauge = b.gauge - a.gauge
    if (byGauge !== 0) return byGauge
    return a.team !== b.team ? a.team - b.team : a.slot - b.slot
  })

  return (
    <div className="init-strip">
      <span className="strip-label">
        Iniciativa
        <i className="mono">turno {state.turn}</i>
      </span>

      <div className="strip-track">
        {order.map((unit, index) => (
          <StripCard
            key={unit.id}
            state={state}
            unit={unit}
            position={index}
            current={unit.id === state.activeUnitId}
            {...(onInspect ? { onInspect } : {})}
          />
        ))}

        {fallen.map((unit) => (
          <div key={unit.id} className={`strip-card dead team-${unit.team}`} title={`${unit.name} caiu`}>
            <span className="portrait">
              <Sprite id={unit.sprite} size={20} />
            </span>
            <span className="nm">{unit.name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function StripCard({
  state,
  unit,
  position,
  current,
  onInspect,
}: {
  readonly state: BattleState
  readonly unit: UnitState
  readonly position: number
  readonly current: boolean
  readonly onInspect?: (unit: UnitState, event: React.MouseEvent) => void
}) {
  const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0
  const color = ratio > 0.5 ? 'var(--hp)' : ratio > 0.25 ? 'var(--hp-low)' : 'var(--hp-critical)'
  const stats = effectiveStats(state, unit)
  const entries = statusesOf(state, unit)

  return (
    <div
      className={`strip-card team-${unit.team} ${current ? 'current' : ''}`}
      onContextMenu={
        onInspect
          ? (event) => {
              event.preventDefault()
              onInspect(unit, event)
            }
          : undefined
      }
      title={`${unit.name} — ${unit.hp}/${unit.maxHp} HP · SPD ${stats.spd} · gauge ${unit.gauge}\nBotão direito abre a ficha.`}
    >
      <span className="slot mono">{position + 1}</span>
      <span className="portrait">
        <Sprite id={unit.sprite} size={20} />
      </span>
      <span className="body">
        <span className="nm">{unit.name}</span>
        <span className="bar">
          <i style={{ width: `${Math.max(0, ratio * 100)}%`, background: color }} />
        </span>
      </span>
      <StatusDots entries={entries} max={3} />
    </div>
  )
}
