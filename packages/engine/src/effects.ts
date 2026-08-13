/**
 * Executor de efeitos.
 *
 * Este arquivo é o interpretador do conteúdo: recebe a lista declarativa de primitivas de
 * uma habilidade e a aplica ao estado. Enquanto uma habilidade nova só combinar primitivas
 * existentes, ela é puro dado e não passa por aqui (research.md §7).
 */

import { resolveAttack } from './combat.js'
import { computeHeal } from './damage.js'
import type { EventSink } from './events.js'
import {
  damageObstacle,
  inBounds,
  isBreakable,
  samePos,
  setTerrain,
  type GridState,
} from './grid.js'
import { adjacentTiles, directionBetween, tilesInRadius } from './los.js'
import {
  effectiveStats,
  unitAt,
  type BattleState,
  type UnitState,
} from './state.js'
import { DIRECTIONS, type AffectFilter, type AreaShape, type Effect, type Pos } from './types.js'

export interface EffectContext {
  readonly state: BattleState
  readonly actor: UnitState
  readonly targetPos: Pos
  /** A segunda casa, quando a habilidade pede duas. Ver `SecondaryTarget` em types.ts. */
  readonly secondaryPos?: Pos
  readonly emit: EventSink
}

/** Casas afetadas por uma área, a partir de quem age e da casa alvo. */
export function resolveArea(
  grid: GridState,
  actor: Pos,
  target: Pos,
  area: AreaShape | undefined,
): Pos[] {
  const shape: AreaShape = area ?? { kind: 'single' }

  switch (shape.kind) {
    case 'single':
      return [target]

    case 'radius':
      return [target, ...tilesInRadius(grid, target, shape.radius)].filter((pos) =>
        inBounds(grid, pos),
      )

    case 'cross': {
      const out: Pos[] = [target]
      for (const dir of DIRECTIONS) {
        for (let step = 1; step <= shape.radius; step++) {
          const pos = { x: target.x + dir.x * step, y: target.y + dir.y * step }
          if (!inBounds(grid, pos)) break
          out.push(pos)
        }
      }
      return out
    }

    case 'self-adjacent':
      return adjacentTiles(grid, actor)

    case 'surrounding': {
      // Única forma no jogo que enxerga diagonal. Ver AreaShape em types.ts.
      const out: Pos[] = []
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue
          const pos = { x: actor.x + dx, y: actor.y + dy }
          if (inBounds(grid, pos)) out.push(pos)
        }
      }
      return out
    }

    case 'behind-target': {
      const dir = directionBetween(actor, target)
      if (!dir) return [target]
      const out: Pos[] = []
      for (let step = 1; step <= shape.size; step++) {
        const pos = { x: target.x + dir.x * step, y: target.y + dir.y * step }
        if (!inBounds(grid, pos)) break
        out.push(pos)
      }
      return out
    }

    case 'line-through': {
      const dir = directionBetween(actor, target)
      if (!dir) return [target]
      const out: Pos[] = []
      for (let step = 1; step <= shape.length; step++) {
        const pos = { x: actor.x + dir.x * step, y: actor.y + dir.y * step }
        if (!inBounds(grid, pos)) break
        out.push(pos)
      }
      return out
    }
  }
}

/** Aplica dano a uma unidade, emitindo os eventos e tratando morte. */
export function applyDamage(
  state: BattleState,
  target: UnitState,
  amount: number,
  sourceId: number,
  kind: 'physical' | 'magical',
  emit: EventSink,
): void {
  if (!target.alive || amount <= 0) return

  const applied = Math.min(target.hp, amount)
  target.hp -= applied
  target.damageTaken += applied

  const source = state.units.find((unit) => unit.id === sourceId)
  if (source) source.damageDealt += applied

  emit({ type: 'damage', unitId: target.id, amount: applied, sourceId, kind })

  if (target.hp <= 0) {
    target.hp = 0
    target.alive = false
    emit({ type: 'death', unitId: target.id })
  }
}

export function applyHeal(
  target: UnitState,
  amount: number,
  sourceId: number,
  emit: EventSink,
): void {
  if (!target.alive || amount <= 0) return
  const applied = Math.min(target.maxHp - target.hp, amount)
  if (applied <= 0) return
  target.hp += applied
  emit({ type: 'heal', unitId: target.id, amount: applied, sourceId })
}

/**
 * Empurra uma unidade. Para ao encontrar borda, obstáculo ou outra unidade — o empurrão
 * não causa dano extra por colisão, deliberadamente: seria aritmética fora da build.
 */
function pushUnit(state: BattleState, unit: UnitState, dir: Pos, distance: number, emit: EventSink): void {
  const from = { ...unit.pos }
  let current = unit.pos

  for (let step = 0; step < distance; step++) {
    const next = { x: current.x + dir.x, y: current.y + dir.y }
    if (!inBounds(state.grid, next)) break
    const terrain = state.grid.terrain[next.y * state.grid.width + next.x]
    if (terrain === 'wall' || terrain === 'breakable') break
    if (unitAt(state, next) !== undefined) break
    current = next
  }

  if (!samePos(current, from)) {
    unit.pos = current
    emit({ type: 'push', unitId: unit.id, from, to: current })
  }
}

/** Executa a lista de efeitos de uma habilidade. */
export function executeEffects(
  effects: readonly Effect[],
  context: EffectContext,
): void {
  for (const effect of effects) executeEffect(effect, context)
}

function executeEffect(effect: Effect, context: EffectContext): void {
  const { state, actor, targetPos, emit } = context
  const grid = state.grid

  switch (effect.op) {
    case 'damage': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      // Ordem canônica de resolução: a casa alvo primeiro, depois as demais por (y, x).
      // Sem isso, a ordem das mortes dependeria da ordem de iteração do array de unidades.
      for (const pos of sortTargets(tiles, targetPos)) {
        if (isBreakable(grid, pos)) {
          const stats = effectiveStats(state, actor)
          const raw = effect.kind === 'magical' ? stats.spatk : stats.atk
          const amount = Math.floor((raw * effect.scale) / 100) + (effect.flat ?? 0)
          const result = damageObstacle(grid, pos, amount)
          if (result.applied > 0) {
            emit({
              type: 'obstacle-damaged',
              pos,
              amount: result.applied,
              destroyed: result.destroyed,
            })
            if (result.destroyed) emit({ type: 'terrain', pos, to: 'plain' })
          }
          continue
        }

        const victim = unitAt(state, pos)
        if (!victim || victim.team === actor.team) continue

        const attackOptions = {
          kind: effect.kind,
          scale: effect.scale,
          ...(effect.flat !== undefined ? { flat: effect.flat } : {}),
          ...(effect.ignoreDefense !== undefined ? { ignoreDefense: effect.ignoreDefense } : {}),
          ...(effect.ignoreDefenseFrom !== undefined
            ? { ignoreDefenseFrom: effect.ignoreDefenseFrom }
            : {}),
          ...(effect.vsLowestDefense !== undefined
            ? { vsLowestDefense: effect.vsLowestDefense }
            : {}),
          ...(effect.reduceDefensePct !== undefined
            ? { reduceDefensePct: effect.reduceDefensePct }
            : {}),
        }
        const result = resolveAttack(state, actor, victim, attackOptions)
        const before = victim.hp
        applyDamage(state, victim, result.total, actor.id, result.kind, emit)

        // Roubo de vida sobre o dano **efetivamente aplicado**, não o calculado: bater num
        // alvo com 3 de HP restante cura 3, não o total do golpe. Sem isso, executar um alvo
        // quase morto seria a forma mais barata de se curar.
        const lifesteal = effect.lifestealPct ?? 0
        if (lifesteal > 0) {
          const dealt = Math.max(0, before - victim.hp)
          const healed = Math.min(
            Math.floor((dealt * lifesteal) / 100),
            actor.maxHp - actor.hp,
          )
          if (healed > 0) {
            actor.hp += healed
            emit({ type: 'heal', unitId: actor.id, amount: healed, sourceId: actor.id })
          }
        }
      }
      return
    }

    case 'heal': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      const stats = effectiveStats(state, actor)
      const base = computeHeal(stats.spatk, effect.scale, effect.flat ?? 0)
      for (const pos of sortTargets(tiles, targetPos)) {
        const ally = unitAt(state, pos)
        if (!ally || ally.team !== actor.team) continue
        // A cura percentual escala com o alvo, não com quem cura: é o que permite um
        // caminho sem atributo mágico ter recuperação própria sem virar suporte.
        const fromMax = Math.floor((ally.maxHp * (effect.pctOfMax ?? 0)) / 100)
        applyHeal(ally, base + fromMax, actor.id, emit)
      }
      return
    }

    case 'status': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        const unit = unitAt(state, pos)
        if (!unit || !affects(actor, unit, effect.affects)) continue
        applyStatus(unit, effect.status, effect.duration, actor.id, emit)
      }
      return
    }

    case 'clear-status': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        const unit = unitAt(state, pos)
        if (!unit || !affects(actor, unit, effect.affects)) continue
        for (const instance of unit.statuses) {
          const def = state.catalog.statuses.get(instance.statusId)
          if (def?.kind !== 'debuff') continue
          emit({ type: 'status-expired', unitId: unit.id, statusId: instance.statusId })
        }
        unit.statuses = unit.statuses.filter(
          (instance) => state.catalog.statuses.get(instance.statusId)?.kind !== 'debuff',
        )
      }
      return
    }

    case 'stat-mod': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        const unit = unitAt(state, pos)
        if (!unit || !affects(actor, unit, effect.affects)) continue
        unit.statMods.push({
          stat: effect.stat,
          flat: effect.flat ?? 0,
          pct: effect.pct ?? 0,
          turnsLeft: effect.duration,
        })
        emit({
          type: 'stat-mod',
          unitId: unit.id,
          stat: effect.stat,
          flat: effect.flat ?? 0,
          pct: effect.pct ?? 0,
          duration: effect.duration,
        })
      }
      return
    }

    case 'gauge': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        const unit = unitAt(state, pos)
        if (!unit) continue
        unit.gauge = Math.max(0, Math.min(99, unit.gauge + effect.amount))
        emit({ type: 'gauge', unitId: unit.id, amount: effect.amount })
      }
      return
    }

    case 'terrain': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        // Não se ergue terreno em cima de uma unidade: transformaria posicionamento em
        // remoção instantânea, que nenhuma primitiva deveria conseguir fazer de graça.
        if (unitAt(state, pos) !== undefined) continue
        setTerrain(grid, pos, effect.to, effect.duration, actor.id)
        emit({
          type: 'terrain',
          pos,
          to: effect.to,
          ...(effect.duration !== undefined ? { duration: effect.duration } : {}),
        })
      }
      return
    }

    case 'push': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        const unit = unitAt(state, pos)
        if (!unit || unit.id === actor.id) continue
        const dir = directionBetween(actor.pos, unit.pos)
        if (!dir) continue
        pushUnit(state, unit, dir, effect.distance, emit)
      }
      return
    }

    case 'pull': {
      const unit = unitAt(state, targetPos)
      if (!unit || unit.id === actor.id) return

      if (effect.toAdjacent === true) {
        const landing = nearestFreeAdjacent(state, actor.pos, unit.pos)
        if (!landing) return
        const from = { ...unit.pos }
        unit.pos = landing
        emit({ type: 'push', unitId: unit.id, from, to: landing })
        return
      }

      const dir = directionBetween(unit.pos, actor.pos)
      if (!dir) return
      pushUnit(state, unit, dir, effect.distance, emit)
      return
    }

    case 'move-self': {
      const from = { ...actor.pos }
      const destination = resolveSelfMove(state, actor, targetPos, effect, emit)
      if (destination && !samePos(destination, from)) {
        actor.pos = destination
        emit({ type: 'move', unitId: actor.id, from, to: destination, path: [destination] })
      }
      return
    }

    case 'swap-stats': {
      const unit = unitAt(state, targetPos)
      if (!unit) return
      // A troca é calculada sobre os atributos efetivos do momento — é o que faz "troca ATK
      // e SpATK" significar a mesma coisa numa build de 100 pontos e numa de 10.
      const stats = effectiveStats(state, unit)
      const delta = stats[effect.b] - stats[effect.a]
      if (delta === 0) return

      for (const [stat, flat] of [
        [effect.a, delta],
        [effect.b, -delta],
      ] as const) {
        unit.statMods.push({ stat, flat, pct: 0, turnsLeft: effect.duration })
        emit({ type: 'stat-mod', unitId: unit.id, stat, flat, pct: 0, duration: effect.duration })
      }
      return
    }

    case 'shift': {
      const unit = unitAt(state, targetPos)
      const toward = context.secondaryPos
      if (!unit || !toward) return
      const dir = directionBetween(targetPos, toward)
      if (!dir) return
      pushUnit(state, unit, dir, effect.distance, emit)
      return
    }

    case 'swap-targets': {
      const toward = context.secondaryPos
      if (!toward) return
      const first = unitAt(state, targetPos)
      const second = unitAt(state, toward)
      if (!first || !second || first.id === second.id) return

      const firstFrom = { ...first.pos }
      const secondFrom = { ...second.pos }
      first.pos = secondFrom
      second.pos = firstFrom
      emit({ type: 'push', unitId: first.id, from: firstFrom, to: secondFrom })
      emit({ type: 'push', unitId: second.id, from: secondFrom, to: firstFrom })
      return
    }

    case 'transmute': {
      const tiles = resolveArea(grid, actor.pos, targetPos, effect.area)
      for (const pos of sortTargets(tiles, targetPos)) {
        if (unitAt(state, pos) !== undefined) continue
        const current = grid.terrain[pos.y * grid.width + pos.x]
        if (current === undefined) continue
        const next = effect.map[current]
        if (next === undefined || next === current) continue
        setTerrain(grid, pos, next)
        emit({ type: 'terrain', pos, to: next })
      }
      return
    }
  }
}

/** Se um efeito de área deve alcançar `unit`, do ponto de vista de quem agiu. */
function affects(actor: UnitState, unit: UnitState, filter: AffectFilter | undefined): boolean {
  switch (filter ?? 'all') {
    case 'allies':
      return unit.team === actor.team
    case 'enemies':
      return unit.team !== actor.team
    case 'all':
      return true
  }
}

function resolveSelfMove(
  state: BattleState,
  actor: UnitState,
  targetPos: Pos,
  effect: Extract<Effect, { op: 'move-self' }>,
  emit: EventSink,
): Pos | undefined {
  const grid = state.grid

  switch (effect.mode) {
    case 'swap': {
      const other = unitAt(state, targetPos)
      if (!other) return undefined
      const mine = { ...actor.pos }
      other.pos = mine
      // O deslocamento do outro também é evento: sem isto, quem troca de lugar com o Mago
      // teleportava em silêncio e o cliente não tinha o que animar.
      emit({ type: 'push', unitId: other.id, from: { ...targetPos }, to: mine })
      return { ...targetPos }
    }

    case 'to-target': {
      if (unitAt(state, targetPos) !== undefined) return undefined
      if (!isEnterable(state, targetPos)) return undefined
      return targetPos
    }

    case 'behind-target': {
      const dir = directionBetween(actor.pos, targetPos)
      if (!dir) return undefined
      const pos = { x: targetPos.x + dir.x, y: targetPos.y + dir.y }
      if (!isEnterable(state, pos) || unitAt(state, pos) !== undefined) return undefined
      return pos
    }

    case 'away-from-target':
    case 'toward-target': {
      const forward = directionBetween(actor.pos, targetPos)
      const dir =
        effect.mode === 'away-from-target' && forward
          ? { x: -forward.x, y: -forward.y }
          : forward
      if (!dir) return undefined
      let current = actor.pos
      const distance = effect.distance ?? 1
      for (let step = 0; step < distance; step++) {
        const next = { x: current.x + dir.x, y: current.y + dir.y }
        if (!inBounds(grid, next)) break
        if (!isEnterable(state, next)) break
        if (unitAt(state, next) !== undefined) break
        current = next
      }
      return current
    }
  }
}

/**
 * A casa livre adjacente a `around` mais próxima de `from`.
 *
 * Empate resolvido pela ordem canônica de `adjacentTiles` — (y, x) — para que o Chamado
 * ponha o aliado sempre no mesmo lugar dado o mesmo tabuleiro.
 */
function nearestFreeAdjacent(state: BattleState, around: Pos, from: Pos): Pos | undefined {
  let best: Pos | undefined
  let bestDistance = Infinity

  for (const pos of adjacentTiles(state.grid, around)) {
    if (!isEnterable(state, pos) || unitAt(state, pos) !== undefined) continue
    const distance = Math.abs(pos.x - from.x) + Math.abs(pos.y - from.y)
    if (distance < bestDistance) {
      bestDistance = distance
      best = pos
    }
  }

  return best
}

function isEnterable(state: BattleState, pos: Pos): boolean {
  if (!inBounds(state.grid, pos)) return false
  const terrain = state.grid.terrain[pos.y * state.grid.width + pos.x]
  return terrain === 'plain' || terrain === 'rough'
}

export function applyStatus(
  unit: UnitState,
  statusId: string,
  duration: number,
  sourceId: number,
  emit: EventSink,
): void {
  if (!unit.alive) return
  const existing = unit.statuses.find((instance) => instance.statusId === statusId)
  if (existing) {
    // Reaplicar renova em vez de empilhar: empilhamento de duração transforma controle em
    // bloqueio permanente, que é o modo mais comum de um jogo tático deixar de ser jogo.
    existing.turnsLeft = Math.max(existing.turnsLeft, duration)
  } else {
    unit.statuses.push({ statusId, turnsLeft: duration, sourceId })
  }
  emit({ type: 'status-applied', unitId: unit.id, statusId, duration })
}

/** Casa alvo primeiro, depois as demais por (y, x). Ordem total = determinismo. */
function sortTargets(tiles: readonly Pos[], target: Pos): Pos[] {
  const unique = new Map<string, Pos>()
  for (const pos of tiles) unique.set(`${pos.x},${pos.y}`, pos)

  return [...unique.values()].sort((a, b) => {
    const aIsTarget = samePos(a, target) ? 0 : 1
    const bIsTarget = samePos(b, target) ? 0 : 1
    if (aIsTarget !== bIsTarget) return aIsTarget - bIsTarget
    if (a.y !== b.y) return a.y - b.y
    return a.x - b.x
  })
}

