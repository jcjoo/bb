/**
 * Eventos de batalha.
 *
 * O servidor é autoritativo e transmite *eventos*, não estado (research.md §5.1). O cliente
 * anima essa lista. Como a engine é a mesma dos dois lados, o cliente também pode aplicar
 * os eventos localmente e prever o resultado sem esperar a rede.
 */

import type { DamageKind, Pos, StatKey, TerrainKind } from './types.js'

export type BattleEvent =
  | { readonly type: 'battle-start'; readonly units: readonly number[] }
  | { readonly type: 'turn-start'; readonly unitId: number; readonly turn: number }
  | {
      readonly type: 'move'
      readonly unitId: number
      readonly from: Pos
      readonly to: Pos
      readonly path: readonly Pos[]
    }
  | {
      readonly type: 'attack'
      readonly attackerId: number
      readonly targetId: number
      readonly damagePerHit: number
      readonly hits: number
      readonly total: number
      readonly kind: DamageKind
    }
  | {
      readonly type: 'skill'
      readonly unitId: number
      readonly skillId: string
      readonly target: Pos
    }
  | {
      readonly type: 'damage'
      readonly unitId: number
      readonly amount: number
      readonly sourceId: number
      readonly kind: DamageKind
    }
  | { readonly type: 'heal'; readonly unitId: number; readonly amount: number; readonly sourceId: number }
  | { readonly type: 'death'; readonly unitId: number }
  | {
      readonly type: 'status-applied'
      readonly unitId: number
      readonly statusId: string
      readonly duration: number
    }
  | { readonly type: 'status-expired'; readonly unitId: number; readonly statusId: string }
  | {
      readonly type: 'stat-mod'
      readonly unitId: number
      readonly stat: StatKey
      readonly flat: number
      readonly pct: number
      readonly duration: number
    }
  | { readonly type: 'gauge'; readonly unitId: number; readonly amount: number }
  | {
      readonly type: 'terrain'
      readonly pos: Pos
      readonly to: TerrainKind
      readonly duration?: number
    }
  | {
      readonly type: 'obstacle-damaged'
      readonly pos: Pos
      readonly amount: number
      readonly destroyed: boolean
    }
  | { readonly type: 'push'; readonly unitId: number; readonly from: Pos; readonly to: Pos }
  | { readonly type: 'turn-end'; readonly unitId: number }
  | { readonly type: 'battle-end'; readonly winner?: number; readonly reason: 'defeat' | 'timeout' }

export type EventSink = (event: BattleEvent) => void
