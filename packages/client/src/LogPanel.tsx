/**
 * O registro da partida, em gaveta.
 *
 * É o único painel de consulta *depois* do fato — tudo o que se consulta durante a jogada
 * mora ao redor do tabuleiro. Por isso ele sai da tela quando não é chamado: espaço fixo para
 * uma lista que se lê uma vez por partida sai caro num layout que não rola.
 *
 * Estava dentro de `BattleView`, e o PvP não tinha registro nenhum — a mesma partida contava
 * a própria história no hotseat e ficava muda online. Agora é um módulo, e as duas telas
 * mostram a mesma lista.
 *
 * A regra de escrita é uma só: **nome, nunca id**. `wheel-crown` é linguagem do código.
 */

import { unitById, type BattleEvent, type BattleState } from '@bb/engine'

import { skillName } from './battleFx.js'

interface LogPanelProps {
  readonly state: BattleState
  readonly log: readonly BattleEvent[]
  readonly onClose: () => void
}

export function LogPanel({ state, log, onClose }: LogPanelProps) {
  const name = (id: number) => unitById(state, id)?.name ?? `#${id}`

  const lines = log.map((event, index) => {
    switch (event.type) {
      case 'turn-start':
        return { cls: 'turn', text: `— turno ${event.turn}: ${name(event.unitId)}`, index }
      case 'attack':
        return {
          cls: 'hit',
          text: `${name(event.attackerId)} → ${name(event.targetId)}: ${event.total}${
            event.hits > 1 ? ` (${event.hits}× ${event.damagePerHit})` : ''
          }`,
          index,
        }
      case 'skill':
        return { cls: '', text: `${name(event.unitId)} usa ${skillName(state, event.skillId)}`, index }
      case 'damage':
        return { cls: 'hit', text: `  ${name(event.unitId)} −${event.amount}`, index }
      case 'heal':
        return { cls: 'heal', text: `  ${name(event.unitId)} +${event.amount}`, index }
      case 'death':
        return { cls: 'death', text: `${name(event.unitId)} caiu`, index }
      case 'status-applied':
        return {
          cls: '',
          text: `  ${name(event.unitId)}: ${
            state.catalog.statuses.get(event.statusId)?.name ?? event.statusId
          }`,
          index,
        }
      case 'obstacle-damaged':
        return {
          cls: '',
          text: `  obstáculo (${event.pos.x},${event.pos.y}) −${event.amount}${
            event.destroyed ? ' destruído' : ''
          }`,
          index,
        }
      case 'battle-end':
        return {
          cls: 'death',
          text: event.winner === undefined ? 'Empate.' : `Time ${event.winner} venceu.`,
          index,
        }
      default:
        return undefined
    }
  })

  return (
    <div className="panel log-drawer">
      <div className="panel-head">
        <h3>Registro</h3>
        <div className="spacer" />
        <button onClick={onClose} aria-label="Fechar">
          ×
        </button>
      </div>
      <div className="log">
        {lines
          .filter((line): line is NonNullable<typeof line> => line !== undefined)
          .slice(-120)
          .reverse()
          .map((line) => (
            <div key={line.index} className={`entry ${line.cls}`}>
              {line.text}
            </div>
          ))}
      </div>
    </div>
  )
}
