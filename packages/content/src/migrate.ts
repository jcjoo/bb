/**
 * Migração de builds salvas.
 *
 * Uma build antiga é dado válido que ficou desatualizado, não dado corrompido — e a diferença
 * importa porque `resolveBuild` lança ao encontrar um id que não existe mais, e isso chega ao
 * jogador como uma tela que não abre. A regra aqui é converter e seguir.
 *
 * **Onde chamar:** em toda leitura de build vinda de fora da memória — `localStorage`, banco,
 * link compartilhado. É barato e idempotente; chamar duas vezes não muda nada.
 *
 * A migração de **trilha** não existe, e a ausência é deliberada. A build deixou de ser três
 * caminhos somados mais uma moeda separada de atributos, e passou a ser uma classe com pontos
 * coloridos: não há tabela de aliases que converta uma coisa na outra sem inventar a intenção
 * do jogador. Uma build da era dos caminhos cai no caminho de baixo — classe desconhecida —,
 * e sai daqui como uma build **nova e válida** da classe padrão, com a arma preservada quando
 * ela ainda existir.
 */

import {
  buildColorBudget,
  defaultStatPoints,
  validateBuild,
  type BuildSpec,
  type Catalog,
  type CharacterDef,
  type Level,
} from '@bb/engine'

import { CATALOG } from './index.js'

/**
 * Ids de arma antigos e seus equivalentes atuais.
 *
 * As variantes tinham números diferentes, então a conversão perde precisão — uma "Espada
 * Rúnica" vira "Espada". É o custo aceito de ter reduzido o catálogo, e é preferível a manter
 * dezesseis armas vivas só para não migrar nada.
 *
 * Machado, lança, adaga, besta e cajado apontam para o par mais próximo do que restou: três
 * armas é o catálogo inteiro hoje, e um id sem destino viraria a arma padrão de qualquer
 * forma. A Adaga volta a ser um destino quando a classe que a concede for escrita.
 */
export const WEAPON_ALIASES: Readonly<Record<string, string>> = {
  'iron-sword': 'sword',
  'runic-sword': 'sword',
  axe: 'sword',
  'great-axe': 'sword',
  'war-axe': 'sword',
  lance: 'sword',
  'iron-lance': 'sword',
  'bulwark-lance': 'sword',
  'swift-dagger': 'sword',
  'venom-dagger': 'sword',
  dagger: 'sword',
  'short-bow': 'bow',
  'long-bow': 'bow',
  crossbow: 'bow',
  'heavy-crossbow': 'bow',
  'flame-tome': 'tome',
  'arc-tome': 'tome',
  'far-tome': 'tome',
  staff: 'tome',
  'mend-staff': 'tome',
  'command-staff': 'tome',
}

const FALLBACK_WEAPON = 'sword'
const FALLBACK_CLASS = 'guerreiro'

/**
 * Converte uma build antiga para o formato atual. Idempotente.
 *
 * Cobre três coisas, e todas já quebraram de verdade:
 *   - id de arma que não existe mais, do catálogo consolidado;
 *   - `statPoints` ausente ou com total que não bate com o que a classe concede;
 *   - alocação de classe ausente, desconhecida, repetida, em número acima de três, ou com
 *     pontos que não somam o nível — inclusive toda build da era dos caminhos, que não tem
 *     `classes` nenhum.
 */
export function migrateBuild(spec: BuildSpec, catalog: Catalog = CATALOG): BuildSpec {
  const patch: { -readonly [K in keyof BuildSpec]?: BuildSpec[K] } = {}

  if (!catalog.weapons.has(spec.weaponId)) {
    const aliased = WEAPON_ALIASES[spec.weaponId]
    // Um id fora do mapa de aliases não deveria acontecer, mas devolver uma build inválida
    // seria pior que devolver uma arma padrão: o jogador conserta a arma em dois cliques, e
    // não conserta uma tela que não abre.
    patch.weaponId =
      aliased !== undefined && catalog.weapons.has(aliased) ? aliased : FALLBACK_WEAPON
  }

  // O nível vem antes da alocação: os pontos de classe têm que somar o nível **de destino**,
  // e uma build de 50 que sobe para 100 precisa dos 100 pontos, não dos 50 que ela tinha.
  const level: Level = 100
  if (spec.level !== level) patch.level = level

  // Alocação de classe: qualquer coisa que não seja uma lista de 1 a 3 classes conhecidas,
  // com pontos somando o nível, é reconstruída inteira. Remendar entrada por entrada produziria
  // builds que passam aqui e falham na validação, que é o pior dos dois mundos.
  const classes = spec.classes ?? []
  const known = classes.filter((entry) => catalog.classes.has(entry.classId))
  const unique = known.filter(
    (entry, index) => known.findIndex((other) => other.classId === entry.classId) === index,
  )
  const invested = unique.reduce((sum, entry) => sum + Math.max(0, entry.points || 0), 0)

  if (unique.length === 0 || unique.length > 3 || invested !== level) {
    const fallback = catalog.classes.has(FALLBACK_CLASS)
      ? FALLBACK_CLASS
      : ([...catalog.classes.keys()][0] ?? FALLBACK_CLASS)
    // Preserva o que dá para preservar: se havia uma classe conhecida, ela fica com tudo.
    const keep = unique[0]?.classId ?? fallback
    patch.classes = [{ classId: keep, points: level }]
  } else if (unique.length !== classes.length) {
    patch.classes = unique
  }

  const merged = Object.keys(patch).length === 0 ? spec : { ...spec, ...patch }

  // Os pontos vêm por último: eles dependem da classe, e a classe pode ter acabado de mudar.
  // Reatribuir a distribuição inteira em vez de remendá-la é o que garante que as cores e o
  // teto de ficha fechem — remendar produziria builds que passam aqui e falham na validação.
  if (validateBuild(merged, catalog).length === 0) return merged
  return { ...merged, statPoints: defaultStatPoints(buildColorBudget(merged, catalog)) }
}

/** Converte todas as versões de um personagem. */
export function migrateCharacter(
  character: CharacterDef,
  catalog: Catalog = CATALOG,
): CharacterDef {
  const versions: Partial<Record<Level, BuildSpec>> = {}
  let changed = false

  for (const [key, build] of Object.entries(character.versions)) {
    if (!build) continue
    const next = migrateBuild(build, catalog)
    // Toda versão colapsa no nível 100: o 50 saiu, e guardá-la sob a chave antiga produziria
    // um personagem com uma versão que nenhuma tela abre.
    versions[100] = next
    if (next !== build || key !== '100') changed = true
  }

  return changed ? { ...character, versions } : character
}
