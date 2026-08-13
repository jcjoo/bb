/**
 * Builds de referência.
 *
 * Servem a três propósitos ao mesmo tempo, e por isso valem o esforço de serem boas em vez de
 * apenas válidas:
 *
 *   1. **Meta de referência do simulador.** Toda build nova é medida contra este conjunto.
 *   2. **Rampa de entrada.** Sem PvE, o jogador novo cai direto no PvP; presets prontos são a
 *      mitigação registrada em research.md §10.
 *   3. **Cobertura de arquétipos.** O conjunto exercita as três classes e as três armas.
 *
 * As fichas aqui são as **fichas de referência** de `docs/classes/README.md`, e não builds
 * espertas: são elas que aparecem nas desigualdades que fixaram a rolagem das armas. Se elas
 * mudarem, os alvos de 1/2/3 golpes mudam junto, e as armas precisam ser recalculadas.
 *
 * Cada preset gasta exatamente os pontos que a classe concede, respeitando as cores e o teto
 * de 100 na ficha — `validateBuild` recusa qualquer coisa fora disso.
 */

import {
  buildColorBudget,
  defaultStatPoints,
  type BuildSpec,
  type Catalog,
  type Level,
  type PartialStats,
} from '@bb/engine'

import { ARQUEIRO } from './classes/arqueiro.js'
import { GUERREIRO } from './classes/guerreiro.js'
import { MAGO } from './classes/mago.js'

/**
 * Catálogo mínimo, montado aqui em vez de importado de `index.ts`.
 *
 * `index.ts` importa este arquivo para montar `CATALOG`, então importá-lo de volta cria um
 * ciclo — e como os presets são calculados na avaliação do módulo, o ciclo não é teórico:
 * `mix` roda antes de `CATALOG` existir e estoura com "Cannot access before initialization".
 *
 * Só as classes são necessárias: `buildColorBudget` não olha armas nem mapas.
 */
const CLASS_ONLY: Catalog = {
  classes: new Map([GUERREIRO, ARQUEIRO, MAGO].map((klass) => [klass.id, klass])),
  weapons: new Map(),
  maps: new Map(),
  statuses: new Map(),
}

export interface Preset {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly builds: Partial<Record<Level, BuildSpec>>
}

/**
 * Converte a ficha desejada em contagem de pontos.
 *
 * Escrever `{ hp: 100, def: 50 }` e deixar a conversão para cá é o que mantém os presets
 * legíveis: o número que importa para o desenho é o atributo final, não quantos pontos ele
 * custou.
 */
function sheet(stats: PartialStats): PartialStats {
  const out: PartialStats = {}
  for (const [key, value] of Object.entries(stats)) {
    if (value === undefined) continue
    out[key as keyof PartialStats] = (value - 30) / 2
  }
  return out
}

function build(classId: string, weaponId: string, stats: PartialStats): BuildSpec {
  return { level: 100, classes: [{ classId, points: 100 }], statPoints: sheet(stats), weaponId }
}

/**
 * Uma build que mistura classes. Os pontos somam 100 e a ordem define a classe principal.
 *
 * A distribuição de atributos vem de `defaultStatPoints` em vez de uma ficha escrita à mão:
 * **misturar muda o orçamento de cores**, e o número exato de verdes e vermelhos de cada
 * repartição não é adivinhável de cabeça. Escrever a ficha aqui seria escrever um preset que
 * quebra na próxima vez que um tier de classe mudar de cor.
 */
function mix(classes: readonly [string, number][], weaponId: string): BuildSpec {
  const spec: BuildSpec = {
    level: 100,
    classes: classes.map(([classId, points]) => ({ classId, points })),
    statPoints: {},
    weaponId,
  }
  return { ...spec, statPoints: defaultStatPoints(buildColorBudget(spec, CLASS_ONLY)) }
}

/**
 * Build neutra de referência.
 *
 * Existe para medir **contribuição marginal**: um time de 4 baselines mais a build sob teste,
 * contra 5 baselines. Taxa acima de 50% significa que a build vale mais que um slot médio.
 *
 * Essa medição é necessária porque medir times *mono* engana: cinco Arqueiros não sobrevivem
 * ao primeiro contato e perdem 100%, o que não diz que Arqueiro é ruim — diz que cinco cópias
 * de um papel não formam um time.
 */
export const BASELINE_ID = 'guerreiro-linha'

export const PRESETS: readonly Preset[] = [
  {
    id: BASELINE_ID,
    name: 'Guerreiro de Linha',
    description:
      'A ficha de referência do bruiser: 45 verdes e 45 vermelhos, HP e ATK no teto. É a ' +
      'régua contra a qual as outras são medidas, e a build que fixou o alvo de 2 golpes.',
    builds: {
      100: build('guerreiro', 'sword', { hp: 100, def: 50, res: 30, atk: 100, spd: 50, spatk: 30 }),
    },
  },
  {
    id: 'guerreiro-veloz',
    name: 'Guerreiro Veloz',
    description:
      'O mesmo Guerreiro com a SPD no teto e a DEF no piso. Mede se o golpe duplo compensa ' +
      'abrir mão da defesa — e se a Espada Veloz, que depende de vantagem de SPD, muda o ' +
      'confronto contra alcance.',
    builds: {
      100: build('guerreiro', 'sword', { hp: 100, def: 30, res: 50, atk: 50, spd: 100, spatk: 30 }),
    },
  },
  {
    id: 'arqueiro-puro',
    name: 'Arqueiro',
    description:
      'A ficha de referência do papel: 20 verdes e 70 vermelhos, ATK e SPD no teto. Morre de ' +
      'um golpe de Espada e não fura tank. Mede se manter distância é jogável.',
    builds: {
      100: build('arqueiro', 'bow', { hp: 70, def: 30, res: 30, atk: 100, spd: 100, spatk: 30 }),
    },
  },
  {
    id: 'mago-puro',
    name: 'Mago',
    description:
      'O papel mágico, com a mesma divisão do Arqueiro. Bate na RES, que fica em 30 nas três ' +
      'fichas de referência — é a build que mede se o eixo mágico é forte demais por não ter ' +
      'quem se defenda dele.',
    builds: {
      100: build('mago', 'tome', { hp: 70, def: 30, res: 30, spatk: 100, spd: 100, atk: 30 }),
    },
  },
  {
    id: 'guerreiro-arqueiro',
    name: 'Caçador de Linha',
    description:
      'Guerreiro 70 / Arqueiro 30: troca os três últimos tiers da Espada pelo Arco, pelo Tiro ' +
      'Certeiro e pelo Recuo Tático. É a build que mede se misturar resolve o problema de o ' +
      'corpo a corpo não ter o que fazer com quem foge.',
    builds: {
      100: mix([['guerreiro', 70], ['arqueiro', 30]], 'bow'),
    },
  },
  {
    id: 'mago-guerreiro',
    name: 'Lâmina Arcana',
    description:
      'Mago 60 / Guerreiro 40: dano mágico com a Espada Veloz do ponto 40, que revida à ' +
      'distância. Mede se o eixo mágico fica ainda mais barato quando ganha uma resposta a ' +
      'quem encosta.',
    builds: {
      100: mix([['mago', 60], ['guerreiro', 40]], 'tome'),
    },
  },
  {
    id: 'mago-resistente',
    name: 'Mago de Retaguarda',
    description:
      'Mago que gasta os poucos verdes em RES em vez de HP, e a SPD em SpATK. Mede o outro ' +
      'lado da mesma pergunta: se investir em RES compra alguma coisa contra um Mago inimigo.',
    builds: {
      100: build('mago', 'tome', { hp: 30, def: 30, res: 70, spatk: 100, spd: 60, atk: 70 }),
    },
  },
]

export const PRESET_MAP: ReadonlyMap<string, Preset> = new Map(
  PRESETS.map((preset) => [preset.id, preset]),
)

/** Builds de um nível, na ordem canônica. Este é o "meta" contra o qual tudo é medido. */
export function presetsAtLevel(level: Level): { preset: Preset; build: BuildSpec }[] {
  const out: { preset: Preset; build: BuildSpec }[] = []
  for (const preset of PRESETS) {
    const spec = preset.builds[level]
    if (spec) out.push({ preset, build: spec })
  }
  return out
}
