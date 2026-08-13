import { describe, expect, it } from 'bun:test'

import { createGrid, indexOf } from '../src/grid.js'
import { computeReachable, reachableDestinations } from '../src/movement.js'
import type { MapDef, Pos, TerrainKind } from '../src/types.js'

const LEGEND: Record<string, TerrainKind> = { '.': 'plain', ',': 'rough', '#': 'wall', x: 'breakable' }

function testMap(rows: string[]): MapDef {
  const width = rows[0]?.length ?? 0
  const tiles = rows.flatMap((row) => [...row].map((char) => LEGEND[char] ?? 'plain'))
  return {
    id: 'test',
    name: 'test',
    width,
    height: rows.length,
    tiles,
    spawns: [[], []],
    formats: [1],
  }
}

function context(rows: string[], move: number, occupants: Record<string, number> = {}) {
  const grid = createGrid(testMap(rows))
  return {
    grid,
    team: 0,
    move,
    occupantTeam(pos: Pos) {
      return occupants[`${pos.x},${pos.y}`]
    },
  }
}

function has(result: ReturnType<typeof computeReachable>, grid: ReturnType<typeof createGrid>, pos: Pos) {
  return result.cost.has(indexOf(grid, pos))
}

describe('movimento', () => {
  it('alcança em quatro direções, sem diagonal', () => {
    const ctx = context(['.....', '.....', '.....'], 1)
    const reach = computeReachable(ctx, { x: 2, y: 1 })

    expect(has(reach, ctx.grid, { x: 1, y: 1 })).toBe(true)
    expect(has(reach, ctx.grid, { x: 3, y: 1 })).toBe(true)
    expect(has(reach, ctx.grid, { x: 2, y: 0 })).toBe(true)
    expect(has(reach, ctx.grid, { x: 2, y: 2 })).toBe(true)
    // Diagonal exigiria dois passos e o movimento é 1.
    expect(has(reach, ctx.grid, { x: 3, y: 2 })).toBe(false)
  })

  it('cobra 2 de movimento por terreno difícil', () => {
    const ctx = context(['..,..'], 3)
    const reach = computeReachable(ctx, { x: 0, y: 0 })

    expect(reach.cost.get(indexOf(ctx.grid, { x: 1, y: 0 }))).toBe(1)
    // Planície (1) + terreno difícil (2) = 3, não 2.
    expect(reach.cost.get(indexOf(ctx.grid, { x: 2, y: 0 }))).toBe(3)
    expect(has(reach, ctx.grid, { x: 3, y: 0 })).toBe(false)
  })

  it('não alcança terreno difícil distante quando o custo excede o movimento', () => {
    // A regra do primeiro passo vale só a partir da casa de origem; a casa difícil aqui
    // está a dois passos, então o custo 3 realmente excede o movimento 2.
    const ctx = context(['..,..'], 2)
    const reach = computeReachable(ctx, { x: 0, y: 0 })

    expect(has(reach, ctx.grid, { x: 1, y: 0 })).toBe(true)
    expect(has(reach, ctx.grid, { x: 2, y: 0 })).toBe(false)
  })

  it('deixa a unidade Pesada entrar em terreno difícil pela regra do primeiro passo', () => {
    // Sem esta regra, Mov 1 nunca entraria numa casa de custo 2 e metade do mapa ficaria
    // inacessível para armadura Pesada (research.md §3.6).
    const ctx = context([',.,'], 1)
    const reach = computeReachable(ctx, { x: 1, y: 0 })

    expect(has(reach, ctx.grid, { x: 0, y: 0 })).toBe(true)
    expect(has(reach, ctx.grid, { x: 2, y: 0 })).toBe(true)
  })

  it('para na casa de terreno difícil alcançada pela regra do primeiro passo', () => {
    const ctx = context([',,,,'], 1)
    const reach = computeReachable(ctx, { x: 0, y: 0 })

    expect(has(reach, ctx.grid, { x: 1, y: 0 })).toBe(true)
    // A regra vale só para o primeiro passo; não se encadeia.
    expect(has(reach, ctx.grid, { x: 2, y: 0 })).toBe(false)
  })

  it('não atravessa obstáculos', () => {
    const ctx = context(['.#.'], 3)
    const reach = computeReachable(ctx, { x: 0, y: 0 })

    expect(has(reach, ctx.grid, { x: 1, y: 0 })).toBe(false)
    expect(has(reach, ctx.grid, { x: 2, y: 0 })).toBe(false)
  })

  it('não atravessa obstáculos quebráveis enquanto estiverem em pé', () => {
    const ctx = context(['.x.'], 3)
    const reach = computeReachable(ctx, { x: 0, y: 0 })
    expect(has(reach, ctx.grid, { x: 2, y: 0 })).toBe(false)
  })

  it('é bloqueado por inimigos e atravessa aliados', () => {
    const blockedByEnemy = context(['....'], 3, { '1,0': 1 })
    const enemyReach = computeReachable(blockedByEnemy, { x: 0, y: 0 })
    expect(has(enemyReach, blockedByEnemy.grid, { x: 2, y: 0 })).toBe(false)

    const throughAlly = context(['....'], 3, { '1,0': 0 })
    const allyReach = computeReachable(throughAlly, { x: 0, y: 0 })
    expect(has(allyReach, throughAlly.grid, { x: 2, y: 0 })).toBe(true)
  })

  it('não deixa terminar o movimento numa casa ocupada por aliado', () => {
    const ctx = context(['....'], 3, { '1,0': 0 })
    const destinations = reachableDestinations(ctx, { x: 0, y: 0 })
    expect(destinations.some((pos) => pos.x === 1 && pos.y === 0)).toBe(false)
    expect(destinations.some((pos) => pos.x === 2 && pos.y === 0)).toBe(true)
  })

  it('produz o mesmo resultado em execuções repetidas', () => {
    const rows = ['..,..', '.#.x.', ',....']
    const first = reachableDestinations(context(rows, 3), { x: 0, y: 0 })
    for (let run = 0; run < 20; run++) {
      const again = reachableDestinations(context(rows, 3), { x: 0, y: 0 })
      expect(again).toEqual(first)
    }
  })
})
