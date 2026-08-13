import { describe, expect, it } from 'bun:test'

import { createGrid } from '../src/grid.js'
import { hasLineOfSight, minRangeFor, tilesInRange } from '../src/los.js'
import type { MapDef, Pos, TerrainKind } from '../src/types.js'

const LEGEND: Record<string, TerrainKind> = { '.': 'plain', ',': 'rough', '#': 'wall', x: 'breakable' }

function grid(rows: string[]) {
  const width = rows[0]?.length ?? 0
  const map: MapDef = {
    id: 'test',
    name: 'test',
    width,
    height: rows.length,
    tiles: rows.flatMap((row) => [...row].map((char) => LEGEND[char] ?? 'plain')),
    spawns: [[], []],
    formats: [1],
  }
  return createGrid(map)
}

function context(rows: string[], occupied: string[] = [], ignoreUnits = false) {
  const set = new Set(occupied)
  return {
    grid: grid(rows),
    ignoreUnits,
    isOccupied(pos: Pos) {
      return set.has(`${pos.x},${pos.y}`)
    },
  }
}

function contains(tiles: Pos[], x: number, y: number) {
  return tiles.some((pos) => pos.x === x && pos.y === y)
}

describe('alcance e linha de tiro', () => {
  it('corpo a corpo atinge só as quatro adjacentes', () => {
    const tiles = tilesInRange(context(['.....', '.....', '.....']), { x: 2, y: 1 }, 1)
    expect(tiles).toHaveLength(4)
    expect(contains(tiles, 1, 1)).toBe(true)
    expect(contains(tiles, 3, 1)).toBe(true)
    expect(contains(tiles, 2, 0)).toBe(true)
    expect(contains(tiles, 2, 2)).toBe(true)
    // Nada de diagonal.
    expect(contains(tiles, 3, 2)).toBe(false)
  })

  it('armas de longo alcance não atingem casas adjacentes', () => {
    expect(minRangeFor(1)).toBe(1)
    expect(minRangeFor(2)).toBe(2)

    const tiles = tilesInRange(context(['.....', '.....', '.....']), { x: 2, y: 1 }, 2)
    expect(contains(tiles, 1, 1)).toBe(false)
    expect(contains(tiles, 0, 1)).toBe(true)
  })

  it('longo alcance só funciona em linha reta', () => {
    const tiles = tilesInRange(context(['.....', '.....', '.....']), { x: 2, y: 1 }, 2)
    // (0,0) está a distância 3 de Manhattan e não está alinhado.
    expect(contains(tiles, 0, 0)).toBe(false)
  })

  it('obstáculos bloqueiam a linha, mas o obstáculo em si continua atacável', () => {
    const ctx = context(['..x..'])
    const tiles = tilesInRange(ctx, { x: 0, y: 0 }, 4)
    expect(contains(tiles, 2, 0)).toBe(true)
    expect(contains(tiles, 3, 0)).toBe(false)
  })

  it('unidades bloqueiam a linha de tiro', () => {
    // É a regra que faz o Guardião na frente do Atirador virar mecânica (research.md §3.8).
    const ctx = context(['.....'], ['2,0'])
    const tiles = tilesInRange(ctx, { x: 0, y: 0 }, 4)
    expect(contains(tiles, 2, 0)).toBe(true)
    expect(contains(tiles, 3, 0)).toBe(false)
  })

  it('ignoreUnits atravessa corpos mas não paredes', () => {
    const withUnits = context(['.....'], ['2,0'], true)
    expect(contains(tilesInRange(withUnits, { x: 0, y: 0 }, 4), 3, 0)).toBe(true)

    const withWall = context(['..#..'], [], true)
    expect(contains(tilesInRange(withWall, { x: 0, y: 0 }, 4), 3, 0)).toBe(false)
  })

  it('terreno difícil não bloqueia linha de tiro', () => {
    const ctx = context(['..,..'])
    expect(hasLineOfSight(ctx, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(true)
  })

  it('não há linha de tiro entre casas desalinhadas', () => {
    const ctx = context(['.....', '.....'])
    expect(hasLineOfSight(ctx, { x: 0, y: 0 }, { x: 2, y: 1 })).toBe(false)
  })
})
