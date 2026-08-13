/**
 * Movimento: busca de menor custo em grid ortogonal.
 *
 * Regras (research.md §3.6):
 *   - quatro direções, sem diagonal
 *   - alcance vem da armadura (Pesada 1, Média 2, Leve 3), não de atributo
 *   - custo por terreno: planície 1, terreno difícil 2, obstáculo intransponível
 *   - inimigos bloqueiam passagem; aliados não bloqueiam, mas não se pode terminar em cima
 *   - regra do primeiro passo (ver abaixo)
 */

import { moveCost, indexOf, posOf, type GridState } from './grid.js'
import { DIRECTIONS, type Pos } from './types.js'

export interface MovementContext {
  readonly grid: GridState
  /** Time de quem ocupa a casa, ou `undefined` se vazia. */
  occupantTeam(pos: Pos): number | undefined
  readonly team: number
  readonly move: number
  readonly ignoreRoughTerrain?: boolean
}

export interface ReachResult {
  /** Custo acumulado até cada casa alcançável, por índice de casa. */
  readonly cost: ReadonlyMap<number, number>
  /** Casa anterior no caminho ótimo, por índice de casa. */
  readonly cameFrom: ReadonlyMap<number, number>
}

/**
 * Todas as casas alcançáveis a partir de `from`, com o custo de chegar em cada uma.
 *
 * **Regra do primeiro passo:** uma unidade sempre pode entrar numa casa adjacente
 * transponível, mesmo que o custo exceda o movimento restante — mas ao fazê-lo, para ali.
 * Sem essa regra uma unidade Pesada (Mov 1) jamais entraria em terreno difícil (custo 2) e
 * metade do mapa ficaria inacessível para ela.
 *
 * A regra vale para *movimento insuficiente*, não para *movimento nenhum*: com `move` 0 ela
 * não se aplica. A diferença importa porque zero é como se expressam duas coisas reais — o
 * Agarrar, que precisa prender a unidade no lugar, e o turno em que ela já gastou tudo o que
 * tinha. Enquanto a regra valia também para zero, os dois eram silenciosamente ignorados.
 */
export function computeReachable(context: MovementContext, from: Pos): ReachResult {
  const { grid } = context
  const cost = new Map<number, number>()
  const cameFrom = new Map<number, number>()
  const terminal = new Set<number>()

  const startIndex = indexOf(grid, from)
  cost.set(startIndex, 0)

  // Dijkstra com fila simples: os grids são pequenos (no máximo algumas centenas de casas)
  // e um heap traria complexidade sem ganho mensurável.
  const queue: number[] = [startIndex]

  while (queue.length > 0) {
    let bestSlot = 0
    for (let i = 1; i < queue.length; i++) {
      const a = queue[i]
      const b = queue[bestSlot]
      if (a === undefined || b === undefined) continue
      const costA = cost.get(a) ?? Infinity
      const costB = cost.get(b) ?? Infinity
      // Desempate por índice de casa: sem isso a ordem de expansão dependeria da ordem de
      // inserção e o resultado deixaria de ser determinístico.
      if (costA < costB || (costA === costB && a < b)) bestSlot = i
    }

    const currentIndex = queue.splice(bestSlot, 1)[0]
    if (currentIndex === undefined) continue
    if (terminal.has(currentIndex)) continue

    const currentCost = cost.get(currentIndex) ?? Infinity
    const current = posOf(grid, currentIndex)

    for (const dir of DIRECTIONS) {
      const next: Pos = { x: current.x + dir.x, y: current.y + dir.y }
      const step = moveCost(grid, next, context.ignoreRoughTerrain === true)
      if (step === null) continue

      const occupant = context.occupantTeam(next)
      // Inimigos bloqueiam a passagem por completo; aliados deixam passar.
      if (occupant !== undefined && occupant !== context.team) continue

      const nextIndex = indexOf(grid, next)
      const nextCost = currentCost + step

      let accepted = nextCost <= context.move
      let stopsHere = false

      if (!accepted && currentIndex === startIndex && context.move > 0) {
        // Regra do primeiro passo.
        accepted = true
        stopsHere = true
      }
      if (!accepted) continue

      const known = cost.get(nextIndex)
      if (known !== undefined && known <= nextCost) continue

      cost.set(nextIndex, nextCost)
      cameFrom.set(nextIndex, currentIndex)
      if (stopsHere) terminal.add(nextIndex)
      else terminal.delete(nextIndex)
      queue.push(nextIndex)
    }
  }

  cost.delete(startIndex)
  return { cost, cameFrom }
}

/**
 * Casas onde a unidade pode efetivamente terminar o movimento: alcançáveis e não ocupadas.
 * Ordenadas por índice para que o resultado seja estável entre execuções.
 */
export function reachableDestinations(context: MovementContext, from: Pos): Pos[] {
  const { cost } = computeReachable(context, from)
  const out: Pos[] = []
  for (const index of [...cost.keys()].sort((a, b) => a - b)) {
    const pos = posOf(context.grid, index)
    if (context.occupantTeam(pos) !== undefined) continue
    out.push(pos)
  }
  return out
}

/** Reconstrói o caminho até `to`, inclusive, para animação no cliente. */
export function pathTo(grid: GridState, result: ReachResult, from: Pos, to: Pos): Pos[] {
  const startIndex = indexOf(grid, from)
  const path: Pos[] = []
  let cursor = indexOf(grid, to)

  while (cursor !== startIndex) {
    path.push(posOf(grid, cursor))
    const previous = result.cameFrom.get(cursor)
    if (previous === undefined) return []
    cursor = previous
  }

  path.reverse()
  return path
}

export function canReach(context: MovementContext, from: Pos, to: Pos): boolean {
  const { cost } = computeReachable(context, from)
  const index = indexOf(context.grid, to)
  if (!cost.has(index)) return false
  return context.occupantTeam(to) === undefined
}
