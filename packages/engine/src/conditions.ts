/**
 * Avaliação de condições.
 *
 * As condições são a linguagem de gatilhos que o conteúdo usa para expressar coisas como
 * "enquanto abaixo de 50% de HP" ou "contra alvos isolados". Manter isso declarativo é o
 * que permite adicionar caminhos sem tocar na engine (research.md §7).
 */

import { adjacentTiles } from './los.js'
import {
  effectiveStats,
  hasStatus,
  unitAt,
  type BattleState,
  type UnitState,
} from './state.js'
import type { Condition } from './types.js'

export interface ConditionContext {
  readonly state: BattleState
  readonly self: UnitState
  readonly target?: UnitState
  /** Se o ataque em avaliação é corpo a corpo. */
  readonly attackRange?: 'melee' | 'ranged'
}

export function evaluateCondition(condition: Condition, context: ConditionContext): boolean {
  const { state, self, target } = context

  switch (condition.kind) {
    case 'always':
      return true

    case 'self-hp-below':
      return pctOfMax(self) < condition.pct

    case 'self-hp-above':
      return pctOfMax(self) > condition.pct

    case 'target-hp-below':
      return target !== undefined && pctOfMax(target) < condition.pct

    case 'target-hp-above':
      return target !== undefined && pctOfMax(target) > condition.pct

    case 'spd-advantage': {
      if (target === undefined) return false
      const mine = effectiveStats(state, self).spd
      const theirs = effectiveStats(state, target).spd
      return mine - theirs >= condition.amount
    }

    case 'weapon-is':
      // Sem proficiência, condições de arma nunca disparam: é a segunda metade da
      // penalidade descrita em research.md §4.6, junto com o Might pela metade.
      if (!self.build.proficient) return false
      return condition.kinds.includes(self.build.weapon.kind)

    case 'attack-range':
      return context.attackRange === condition.range

    case 'self-has-no-adjacent-allies':
      return countAdjacentAllies(state, self) === 0

    case 'self-adjacent-enemies':
      return countAdjacentEnemies(state, self) >= condition.atLeast

    case 'target-has-no-adjacent-allies':
      return target !== undefined && countAdjacentAllies(state, target) === 0

    case 'has-status':
      return hasStatus(self, condition.status)

    case 'target-has-status':
      return target !== undefined && hasStatus(target, condition.status)

    case 'not':
      return !evaluateCondition(condition.of, context)

    case 'all':
      return condition.of.every((sub) => evaluateCondition(sub, context))

    case 'any':
      return condition.of.some((sub) => evaluateCondition(sub, context))
  }
}

function pctOfMax(unit: UnitState): number {
  if (unit.maxHp <= 0) return 0
  return Math.floor((unit.hp * 100) / unit.maxHp)
}

function countAdjacentEnemies(state: BattleState, unit: UnitState): number {
  let count = 0
  for (const pos of adjacentTiles(state.grid, unit.pos)) {
    const other = unitAt(state, pos)
    if (other !== undefined && other.team !== unit.team) count++
  }
  return count
}

function countAdjacentAllies(state: BattleState, unit: UnitState): number {
  let count = 0
  for (const pos of adjacentTiles(state.grid, unit.pos)) {
    const other = unitAt(state, pos)
    if (other !== undefined && other.team === unit.team && other.id !== unit.id) count++
  }
  return count
}

