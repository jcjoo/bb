/**
 * Grid, terreno e obstáculos.
 *
 * O grid é ortogonal, de dimensão definida pelo mapa (default 8×12), e o terreno não
 * concede nenhum bônus de atributo: existe apenas como custo de movimento e como bloqueio
 * de linha de tiro. Ver research.md §3.7 — a razão é que qualquer aritmética que não venha
 * da build dilui o objeto de interesse do jogo.
 */

import { BREAKABLE_HP, TERRAIN_COST } from './constants.js'
import { DIRECTIONS, type MapDef, type Pos, type TerrainKind } from './types.js'

/**
 * Terreno temporário aguardando reversão (muros de fogo do Piromante, por exemplo).
 *
 * A duração é contada nos turnos de *quem criou* o terreno, não em rodadas. É a mesma
 * unidade dos cooldowns, então "duração 3" significa a mesma coisa nos dois lugares — o
 * autor de conteúdo não precisa manter dois modelos mentais de tempo.
 */
interface TerrainTimer {
  index: number
  revertTo: TerrainKind
  turnsLeft: number
  ownerId: number
}

export interface GridState {
  readonly width: number
  readonly height: number
  terrain: TerrainKind[]
  /** HP de obstáculos quebráveis, por casa. 0 onde não há obstáculo quebrável. */
  obstacleHp: number[]
  timers: TerrainTimer[]
}

export function createGrid(map: MapDef): GridState {
  const terrain = map.tiles.slice()
  const obstacleHp = terrain.map((kind) => (kind === 'breakable' ? BREAKABLE_HP : 0))
  return { width: map.width, height: map.height, terrain, obstacleHp, timers: [] }
}

export function cloneGrid(grid: GridState): GridState {
  return {
    width: grid.width,
    height: grid.height,
    terrain: grid.terrain.slice(),
    obstacleHp: grid.obstacleHp.slice(),
    timers: grid.timers.map((timer) => ({ ...timer })),
  }
}

export function indexOf(grid: GridState, pos: Pos): number {
  return pos.y * grid.width + pos.x
}

export function posOf(grid: GridState, index: number): Pos {
  return { x: index % grid.width, y: Math.floor(index / grid.width) }
}

export function inBounds(grid: GridState, pos: Pos): boolean {
  return pos.x >= 0 && pos.y >= 0 && pos.x < grid.width && pos.y < grid.height
}

export function terrainAt(grid: GridState, pos: Pos): TerrainKind | undefined {
  if (!inBounds(grid, pos)) return undefined
  return grid.terrain[indexOf(grid, pos)]
}

/** Custo de entrar numa casa. `null` significa intransponível. */
export function moveCost(grid: GridState, pos: Pos, ignoreRough = false): number | null {
  const kind = terrainAt(grid, pos)
  if (kind === undefined) return null
  const cost = TERRAIN_COST[kind]
  if (cost === null) return null
  return ignoreRough ? 1 : cost
}

export function isPassable(grid: GridState, pos: Pos): boolean {
  return moveCost(grid, pos) !== null
}

/** Só obstáculos bloqueiam linha de tiro. Terreno difícil não (research.md §3.7). */
export function blocksLineOfSight(grid: GridState, pos: Pos): boolean {
  const kind = terrainAt(grid, pos)
  return kind === 'wall' || kind === 'breakable'
}

export function isBreakable(grid: GridState, pos: Pos): boolean {
  return terrainAt(grid, pos) === 'breakable'
}

/**
 * Aplica dano a um obstáculo quebrável. Ao ser destruído vira planície, o que pode abrir
 * uma linha de tiro ou um atalho — decisão tática sem aritmética nova (research.md §3.7).
 *
 * Retorna o dano efetivamente aplicado e se o obstáculo caiu.
 */
export function damageObstacle(
  grid: GridState,
  pos: Pos,
  amount: number,
): { applied: number; destroyed: boolean } {
  if (!isBreakable(grid, pos)) return { applied: 0, destroyed: false }
  const index = indexOf(grid, pos)
  const before = grid.obstacleHp[index] ?? 0
  const applied = Math.min(before, Math.max(0, amount))
  const after = before - applied
  grid.obstacleHp[index] = after
  if (after <= 0) {
    grid.terrain[index] = 'plain'
    grid.obstacleHp[index] = 0
    grid.timers = grid.timers.filter((timer) => timer.index !== index)
    return { applied, destroyed: true }
  }
  return { applied, destroyed: false }
}

/** Muda o terreno de uma casa, opcionalmente por um número de turnos de `ownerId`. */
export function setTerrain(
  grid: GridState,
  pos: Pos,
  kind: TerrainKind,
  duration?: number,
  ownerId = -1,
): void {
  if (!inBounds(grid, pos)) return
  const index = indexOf(grid, pos)
  const previous = grid.terrain[index]
  if (previous === undefined) return

  grid.terrain[index] = kind
  grid.obstacleHp[index] = kind === 'breakable' ? BREAKABLE_HP : 0

  grid.timers = grid.timers.filter((timer) => timer.index !== index)
  if (duration !== undefined && duration > 0) {
    grid.timers.push({ index, revertTo: previous, turnsLeft: duration, ownerId })
  }
}

/**
 * Decrementa os temporizadores pertencentes a `ownerId`, chamado no início do turno dessa
 * unidade. Devolve as casas revertidas, ordenadas por índice para manter determinismo.
 */
export function tickTerrain(grid: GridState, ownerId: number): { index: number; to: TerrainKind }[] {
  const reverted: { index: number; to: TerrainKind }[] = []
  const remaining: TerrainTimer[] = []

  for (const timer of grid.timers) {
    if (timer.ownerId !== ownerId) {
      remaining.push(timer)
      continue
    }
    timer.turnsLeft -= 1
    if (timer.turnsLeft <= 0) reverted.push({ index: timer.index, to: timer.revertTo })
    else remaining.push(timer)
  }

  reverted.sort((a, b) => a.index - b.index)
  for (const entry of reverted) {
    grid.terrain[entry.index] = entry.to
    grid.obstacleHp[entry.index] = entry.to === 'breakable' ? BREAKABLE_HP : 0
  }

  grid.timers = remaining
  return reverted
}

export function manhattan(a: Pos, b: Pos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y
}

export function neighbors(grid: GridState, pos: Pos): Pos[] {
  const out: Pos[] = []
  for (const dir of DIRECTIONS) {
    const next = { x: pos.x + dir.x, y: pos.y + dir.y }
    if (inBounds(grid, next)) out.push(next)
  }
  return out
}
