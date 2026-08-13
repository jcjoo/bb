/**
 * Alcance e linha de tiro.
 *
 * Modelo Fire Emblem Heroes adaptado ao grid ortogonal (research.md §3.8):
 *   - corpo a corpo (alcance 1): somente as 4 casas ortogonalmente adjacentes
 *   - longo alcance (alcance ≥ 2): somente em linha reta nas 4 direções, e **não** atinge
 *     casas adjacentes — o alcance mínimo de uma arma à distância é 2
 *
 * Linha de tiro é bloqueada por obstáculos e por unidades. Isso é o que transforma
 * posicionamento de corpo a corpo em proteção real: pôr o Guardião na frente do Atirador
 * deixa de ser sabor e vira mecânica.
 */

import { blocksLineOfSight, inBounds, samePos, type GridState } from './grid.js'
import { DIRECTIONS, type Pos } from './types.js'

export interface LosContext {
  readonly grid: GridState
  /** Se há unidade viva na casa. */
  isOccupied(pos: Pos): boolean
  /** Habilidades como "Tiro Preciso" fazem unidades deixarem de bloquear. */
  readonly ignoreUnits?: boolean
}

export function isMelee(range: number): boolean {
  return range <= 1
}

/** Alcance mínimo: 1 para corpo a corpo, 2 para qualquer arma à distância. */
export function minRangeFor(range: number): number {
  return isMelee(range) ? 1 : 2
}

/**
 * Linha de tiro entre duas casas. Exige alinhamento ortogonal e casas intermediárias
 * livres. Obstáculos sempre bloqueiam; unidades bloqueiam salvo `ignoreUnits`.
 */
export function hasLineOfSight(context: LosContext, from: Pos, to: Pos): boolean {
  if (samePos(from, to)) return true
  if (from.x !== to.x && from.y !== to.y) return false

  const stepX = Math.sign(to.x - from.x)
  const stepY = Math.sign(to.y - from.y)

  let cursor: Pos = { x: from.x + stepX, y: from.y + stepY }
  while (!samePos(cursor, to)) {
    if (!inBounds(context.grid, cursor)) return false
    if (blocksLineOfSight(context.grid, cursor)) return false
    if (context.ignoreUnits !== true && context.isOccupied(cursor)) return false
    cursor = { x: cursor.x + stepX, y: cursor.y + stepY }
  }

  return true
}

/**
 * Casas que uma arma de alcance `range` atinge a partir de `from`.
 * Ordenadas por (y, x) para estabilidade.
 */
export function tilesInRange(context: LosContext, from: Pos, range: number): Pos[] {
  const out: Pos[] = []

  if (isMelee(range)) {
    for (const dir of DIRECTIONS) {
      const pos = { x: from.x + dir.x, y: from.y + dir.y }
      if (inBounds(context.grid, pos)) out.push(pos)
    }
    return sortTiles(out)
  }

  const min = minRangeFor(range)
  for (const dir of DIRECTIONS) {
    for (let distance = 1; distance <= range; distance++) {
      const pos = { x: from.x + dir.x * distance, y: from.y + dir.y * distance }
      if (!inBounds(context.grid, pos)) break

      // Um obstáculo interrompe a linha inteira a partir dali — mas a casa do próprio
      // obstáculo continua sendo alvo válido, porque obstáculos quebráveis são atacáveis.
      const blockedByTerrain = blocksLineOfSight(context.grid, pos)
      if (distance >= min) out.push(pos)
      if (blockedByTerrain) break

      if (context.ignoreUnits !== true && context.isOccupied(pos)) {
        // Uma unidade no caminho é alvo válido, mas nada além dela é alcançável.
        break
      }
    }
  }

  return sortTiles(out)
}

export interface LineOptions {
  readonly range: number
  /** Atravessa obstáculos em vez de parar neles. */
  readonly pierce?: boolean
  /** Alcance somado a cada obstáculo atravessado. */
  readonly rangePerObstacle?: number
}

/**
 * Casas de uma linha reta nas 4 direções, com regras próprias de bloqueio.
 *
 * Difere de `tilesInRange` em duas coisas: não tem alcance mínimo (uma linha de alcance 1 é
 * o vizinho, não as 4 casas de corpo a corpo), e o obstáculo pode alongá-la em vez de
 * interrompê-la. A casa do obstáculo entra na lista de qualquer forma — obstáculo quebrável
 * é alvo válido.
 */
export function tilesInLine(context: LosContext, from: Pos, options: LineOptions): Pos[] {
  const out: Pos[] = []
  const bonus = options.rangePerObstacle ?? 0

  for (const dir of DIRECTIONS) {
    let limit = options.range
    for (let distance = 1; distance <= limit; distance++) {
      const pos = { x: from.x + dir.x * distance, y: from.y + dir.y * distance }
      if (!inBounds(context.grid, pos)) break
      out.push(pos)

      if (blocksLineOfSight(context.grid, pos)) {
        if (options.pierce !== true) break
        limit += bonus
        continue
      }

      // Unidades continuam parando a linha mesmo com `pierce`: o alvo é a primeira que ela
      // encontra, e é isso que mantém corpo interposto valendo como proteção.
      if (context.ignoreUnits !== true && context.isOccupied(pos)) break
    }
  }

  return sortTiles(out)
}

/** Casas ortogonalmente adjacentes, dentro do grid. */
export function adjacentTiles(grid: GridState, from: Pos): Pos[] {
  const out: Pos[] = []
  for (const dir of DIRECTIONS) {
    const pos = { x: from.x + dir.x, y: from.y + dir.y }
    if (inBounds(grid, pos)) out.push(pos)
  }
  return sortTiles(out)
}

/** Casas dentro de uma distância de Manhattan, ignorando linha reta e bloqueios. */
export function tilesInRadius(grid: GridState, from: Pos, radius: number): Pos[] {
  const out: Pos[] = []
  for (let dy = -radius; dy <= radius; dy++) {
    const span = radius - Math.abs(dy)
    for (let dx = -span; dx <= span; dx++) {
      const pos = { x: from.x + dx, y: from.y + dy }
      if (!inBounds(grid, pos)) continue
      if (dx === 0 && dy === 0) continue
      out.push(pos)
    }
  }
  return sortTiles(out)
}

/** Direção normalizada de `from` para `to`, ou `undefined` se não estiverem alinhados. */
export function directionBetween(from: Pos, to: Pos): Pos | undefined {
  if (from.x === to.x && from.y === to.y) return undefined
  if (from.x !== to.x && from.y !== to.y) return undefined
  return { x: Math.sign(to.x - from.x), y: Math.sign(to.y - from.y) }
}

function sortTiles(tiles: Pos[]): Pos[] {
  return tiles.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x))
}
