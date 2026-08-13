/**
 * Mapas, um conjunto por formato.
 *
 * O grid é propriedade do mapa (research.md §3.9, D8): um 8×12 desenhado para 5v5 vira
 * caminhada vazia em 1v1, com os primeiros turnos virando deslocamento sem decisão. O
 * critério de desenho não é o tamanho e sim **2 a 3 turnos até o primeiro contato**.
 *
 * Legenda do desenho:
 *   `.` planície      `,` terreno difícil
 *   `#` obstáculo fixo  `x` obstáculo quebrável
 */

import type { MapDef, Pos, TerrainKind } from '@bb/engine'

const LEGEND: Record<string, TerrainKind> = {
  '.': 'plain',
  ',': 'rough',
  '#': 'wall',
  x: 'breakable',
}

function parse(rows: readonly string[]): { width: number; height: number; tiles: TerrainKind[] } {
  const height = rows.length
  const width = rows[0]?.length ?? 0

  const tiles: TerrainKind[] = []
  for (const row of rows) {
    if (row.length !== width) {
      throw new Error(`Linha de mapa com largura ${row.length}, esperado ${width}: "${row}"`)
    }
    for (const char of row) {
      const kind = LEGEND[char]
      if (!kind) throw new Error(`Caractere de terreno desconhecido: "${char}"`)
      tiles.push(kind)
    }
  }

  return { width, height, tiles }
}

function map(
  id: string,
  name: string,
  formats: readonly number[],
  rows: readonly string[],
  spawns: readonly [readonly Pos[], readonly Pos[]],
): MapDef {
  const { width, height, tiles } = parse(rows)
  for (const team of spawns) {
    for (const pos of team) {
      if (pos.x < 0 || pos.y < 0 || pos.x >= width || pos.y >= height) {
        throw new Error(`Casa inicial fora do mapa ${id}: (${pos.x}, ${pos.y})`)
      }
      const kind = tiles[pos.y * width + pos.x]
      if (kind !== 'plain' && kind !== 'rough') {
        throw new Error(`Casa inicial intransponível no mapa ${id}: (${pos.x}, ${pos.y})`)
      }
    }
  }
  return { id, name, width, height, tiles, spawns, formats }
}

/** 1v1 — 6×6. Duelo puro: contato em ~2 turnos, cobertura mínima. */
export const DUEL_YARD = map(
  'duel-yard',
  'Pátio do Duelo',
  [1],
  [
    '..,..#',
    '..#...',
    '......',
    '......',
    '...#..',
    '#..,..',
  ],
  [[{ x: 1, y: 5 }], [{ x: 4, y: 0 }]],
)

/** 2v2 — 6×8. Duas rotas separadas por uma parede quebrável no meio. */
export const NARROW_PASS = map(
  'narrow-pass',
  'Passo Estreito',
  [1, 2],
  [
    '..,..,',
    '.#..#.',
    '..xx..',
    '......',
    '......',
    '..xx..',
    '.#..#.',
    ',..,..',
  ],
  [
    [
      { x: 1, y: 7 },
      { x: 4, y: 7 },
    ],
    [
      { x: 1, y: 0 },
      { x: 4, y: 0 },
    ],
  ],
)

/** 3v3 — 7×9. Corredor central com cobertura lateral. */
export const BROKEN_HALL = map(
  'broken-hall',
  'Salão Quebrado',
  [1, 2, 3],
  [
    '..,...,',
    '.#...#.',
    '...x...',
    ',.....,',
    '#..x..#',
    ',.....,',
    '...x...',
    '.#...#.',
    ',...,..',
  ],
  [
    [
      { x: 1, y: 8 },
      { x: 3, y: 8 },
      { x: 5, y: 8 },
    ],
    [
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 5, y: 0 },
    ],
  ],
)

/** 4v4 — 8×10. Floresta nos flancos, centro aberto e perigoso. */
export const TWIN_GROVES = map(
  'twin-groves',
  'Bosques Gêmeos',
  [1, 2, 3, 4],
  [
    ',,......',
    ',,.#..#.',
    '...x.x..',
    '........',
    '.#....#.',
    '.#....#.',
    '........',
    '..x.x...',
    '.#..#.,,',
    '......,,',
  ],
  [
    [
      { x: 0, y: 9 },
      { x: 2, y: 9 },
      { x: 4, y: 9 },
      { x: 6, y: 9 },
    ],
    [
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 5, y: 0 },
      { x: 7, y: 0 },
    ],
  ],
)

/**
 * 5v5 — 8×12. **Mapa canônico.** Todo balanceamento se ancora aqui.
 *
 * Desenho: três rotas verticais separadas por obstáculos, com terreno difícil punindo o
 * flanco mais curto e paredes quebráveis oferecendo um quarto caminho a quem gastar turnos
 * para abri-lo.
 */
export const IRON_VALLEY = map(
  'iron-valley',
  'Vale de Ferro',
  [1, 2, 3, 4, 5],
  [
    '........',
    '.,#..#,.',
    '.,,..,,.',
    '...xx...',
    '.#....#.',
    '..,..,..',
    '..,..,..',
    '.#....#.',
    '...xx...',
    '.,,..,,.',
    '.,#..#,.',
    '........',
  ],
  [
    [
      { x: 0, y: 11 },
      { x: 2, y: 11 },
      { x: 4, y: 11 },
      { x: 6, y: 11 },
      { x: 7, y: 11 },
    ],
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 5, y: 0 },
      { x: 7, y: 0 },
    ],
  ],
)

/** 5v5 — 8×12 aberto, sem obstáculos. Referência de controle para o simulador. */
export const OPEN_FIELD = map(
  'open-field',
  'Campo Aberto',
  [1, 2, 3, 4, 5],
  [
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
  ],
  [
    [
      { x: 0, y: 11 },
      { x: 2, y: 11 },
      { x: 4, y: 11 },
      { x: 6, y: 11 },
      { x: 7, y: 11 },
    ],
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 5, y: 0 },
      { x: 7, y: 0 },
    ],
  ],
)

export const MAPS: readonly MapDef[] = [
  DUEL_YARD,
  NARROW_PASS,
  BROKEN_HALL,
  TWIN_GROVES,
  IRON_VALLEY,
  OPEN_FIELD,
]

export const MAP_MAP: ReadonlyMap<string, MapDef> = new Map(MAPS.map((entry) => [entry.id, entry]))

/** Mapas que suportam um formato. O canônico (5v5) vem primeiro quando aplicável. */
export function mapsForFormat(format: number): MapDef[] {
  return MAPS.filter((entry) => entry.formats.includes(format))
}
