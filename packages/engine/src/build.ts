/**
 * Resolução de build: transforma uma `BuildSpec` (o que o jogador escolheu) numa
 * `ResolvedBuild` (atributos finais, habilidades destravadas, movimento, proficiência).
 *
 * Esta é a função mais consultada do jogo — o editor a chama a cada clique do jogador — e
 * por isso é pura e sem estado de batalha. Ver research.md §3.2 e §4.
 */

import {
  BASE_STAT,
  MAX_CLASSES_PER_BUILD,
  MAX_CLASS_POINTS,
  NON_PROFICIENT_ROLL_PCT,
  SKILLS_PER_CLASS,
  SKILL_TIER_STEP,
  STAT_CAP,
  STAT_POINTS_PER_CLASS,
  STAT_POINT_GAIN,
} from './constants.js'
import {
  GREEN_STATS,
  STAT_KEYS,
  STAT_SOURCES,
  colorOf,
  type BuildSpec,
  type Catalog,
  type ClassDef,
  type PartialStats,
  type PointColor,
  type SkillDef,
  type StatBreakdown,
  type StatKey,
  type StatSource,
  type Stats,
  type WeaponDef,
} from './types.js'

export interface ResolvedBuild {
  readonly stats: Stats
  /**
   * De onde cada ponto de cada atributo veio.
   *
   * Sem isto, uma habilidade que fale de *fonte* em vez de quantidade é inexprimível: no
   * momento em que um bônus vira `+18 DEF` dentro de `stats`, ele deixa de existir como
   * conceito.
   */
  readonly breakdown: StatBreakdown
  readonly move: number
  /** Alcance efetivo da arma, já com bônus de passivas. */
  readonly range: number
  readonly weapon: WeaponDef
  /** Rolagem da arma já ajustada pela penalidade de não-proficiência. */
  readonly effectiveRoll: number
  readonly proficient: boolean
  readonly skills: readonly SkillDef[]
  readonly actives: readonly SkillDef[]
  readonly passives: readonly SkillDef[]
  readonly ignoreLosBlock: boolean
  readonly ignoreRoughTerrain: boolean
}

/**
 * A etiqueta de apoio.
 *
 * Não é escrita em habilidade nenhuma: é derivada de "não causa dano" e anexada na hora de
 * pagar a ação.
 */
export const SUPPORT_TAG = 'support'

/** Se uma ativa conta como apoio. Explícito vence; na ausência, "não tem efeito de dano". */
export function isSupportSkill(skill: SkillDef): boolean {
  if (skill.kind !== 'active') return false
  if (skill.support !== undefined) return skill.support
  return !(skill.effects ?? []).some((effect) => effect.op === 'damage')
}

/** As etiquetas que pagam esta habilidade, já com a de apoio quando ela se aplica. */
export function skillTags(skill: SkillDef): string[] {
  const tags = [...(skill.tags ?? [])]
  if (isSupportSkill(skill) && !tags.includes(SUPPORT_TAG)) tags.push(SUPPORT_TAG)
  return tags
}

/** Os pontos em que uma classe concede habilidade, em ordem. Sempre 10, 20, …, 100. */
export function skillTiers(klass: ClassDef): number[] {
  return [...new Set(klass.skills.map((skill) => skill.tier))].sort((a, b) => a - b)
}

export function isSkillTier(klass: ClassDef, point: number): boolean {
  return klass.skills.some((skill) => skill.tier === point)
}

/** Quantas habilidades um investimento de `points` numa classe destrava. */
export function skillCountAt(klass: ClassDef, points: number): number {
  return klass.skills.filter((skill) => skill.tier <= points).length
}

/**
 * O que um ponto específico da classe concede.
 *
 * **Todo ponto concede algo.** Ou uma habilidade, ou um ponto de atributo de uma cor — nunca
 * nada. É a regra que a UI desenha como `o-o-o-o-o-o-o-o-o-[Habilidade]`, e é o que impede o
 * jogador de encontrar um ponto que não fez diferença.
 */
export type PointReward =
  | { readonly kind: 'skill'; readonly skill: SkillDef }
  | { readonly kind: 'stat'; readonly color: PointColor }

export function rewardAt(klass: ClassDef, point: number): PointReward | undefined {
  if (point < 1 || point > MAX_CLASS_POINTS) return undefined

  const skill = klass.skills.find((candidate) => candidate.tier === point)
  if (skill) return { kind: 'skill', skill }

  if (klass.colorPerPoint.length === 0) return undefined
  const color = klass.colorPerPoint[emptyPointIndex(klass, point) % klass.colorPerPoint.length]
  return color ? { kind: 'stat', color } : undefined
}

/**
 * Posição deste ponto entre os pontos "vazios" da classe.
 *
 * Contar só os vazios é o que mantém o ciclo de cores estável: mover uma habilidade de lugar
 * não deve embaralhar quais cores os outros pontos concedem.
 */
function emptyPointIndex(klass: ClassDef, point: number): number {
  let index = 0
  for (let candidate = 1; candidate < point; candidate++) {
    if (!isSkillTier(klass, candidate)) index++
  }
  return index
}

/** A trilha inteira de uma classe, um item por ponto. Usada pelo editor. */
export function classTrack(klass: ClassDef, max = MAX_CLASS_POINTS): PointReward[] {
  const out: PointReward[] = []
  for (let point = 1; point <= max; point++) {
    const reward = rewardAt(klass, point)
    if (reward) out.push(reward)
  }
  return out
}

/**
 * Quantos pontos de cada cor a classe concede até `points`.
 *
 * É o orçamento que a distribuição do jogador tem que fechar, e a **divisão verde/vermelho é
 * o eixo de balanceamento entre classes**: 45/45 num bruiser, 20/70 num papel, 70/20 num
 * tank. Os três somam 90, sempre — numa build de classe única.
 */
export function colorBudget(
  klass: ClassDef,
  points = MAX_CLASS_POINTS,
): Record<PointColor, number> {
  const budget: Record<PointColor, number> = { green: 0, red: 0, white: 0 }
  for (let point = 1; point <= Math.min(points, MAX_CLASS_POINTS); point++) {
    const reward = rewardAt(klass, point)
    if (reward?.kind === 'stat') budget[reward.color]++
  }
  return budget
}

/**
 * O orçamento de cores de uma build inteira: a soma do que cada classe concede.
 *
 * **Misturar classes muda a divisão de cores, e é essa a decisão.** Um Guerreiro puro tem
 * 45/45; 50 pontos de Guerreiro mais 50 de Arqueiro dão 32 verdes e 58 vermelhos, porque as
 * duas trilhas gastam cores em ritmos diferentes. Quem reparte pontos não está só comprando
 * habilidades de duas listas — está mudando o formato da própria ficha.
 *
 * O total continua sendo 90 em qualquer repartição, porque cada classe reserva um ponto a cada
 * dez para habilidade e todas as trilhas têm o mesmo ritmo de tiers.
 */
export function buildColorBudget(
  spec: BuildSpec,
  catalog: Catalog,
): Record<PointColor, number> {
  const total: Record<PointColor, number> = { green: 0, red: 0, white: 0 }
  for (const allocation of spec.classes) {
    const klass = catalog.classes.get(allocation.classId)
    if (!klass) continue
    const part = colorBudget(klass, allocation.points)
    total.green += part.green
    total.red += part.red
    total.white += part.white
  }
  return total
}

function emptyStats(): Stats {
  return { hp: 0, atk: 0, spatk: 0, def: 0, res: 0, spd: 0 }
}

function emptyBreakdown(): StatBreakdown {
  const out = {} as StatBreakdown
  for (const key of STAT_KEYS) {
    out[key] = { base: 0, points: 0, class: 0, weapon: 0, passives: 0 }
  }
  return out
}

/** Soma em `stats` e registra a origem no mesmo passo. */
function credit(
  stats: Stats,
  breakdown: StatBreakdown,
  source: StatSource,
  delta: PartialStats,
): void {
  for (const key of STAT_KEYS) {
    const value = delta[key]
    if (value === undefined || value === 0) continue
    stats[key] += value
    breakdown[key][source] += value
  }
}

/**
 * Atributos antes de qualquer investimento: o piso, igual para todos e em todos os atributos.
 *
 * 30 em cada, HP incluído e **sem escala própria**. HP tem o mesmo peso por ponto que DEF
 * porque a vantagem da DEF sobre o HP é o número de golpes da luta, e a luta aqui tem de 1 a
 * 3 — ver `STAT_POINT_GAIN`.
 */
export function baseStats(): Stats {
  return {
    hp: BASE_STAT,
    atk: BASE_STAT,
    spatk: BASE_STAT,
    def: BASE_STAT,
    res: BASE_STAT,
    spd: BASE_STAT,
  }
}

/** Total já distribuído numa alocação de atributos, em pontos. */
export function totalStatPoints(points: PartialStats): number {
  let total = 0
  for (const key of STAT_KEYS) total += points[key] ?? 0
  return total
}

/** Converte pontos distribuídos em atributos. Cada ponto vale o mesmo em qualquer atributo. */
export function statPointBonus(points: PartialStats): Stats {
  const out = emptyStats()
  for (const key of STAT_KEYS) out[key] = (points[key] ?? 0) * STAT_POINT_GAIN
  return out
}

/**
 * Quantos pontos de cada cor uma distribuição consome.
 *
 * Pontos brancos entram como folga: uma alocação é válida se cada cor recebeu **pelo menos** o
 * que a classe concedeu daquela cor, e o total bate. Sem isso, o branco viraria uma quarta cor
 * que o jogador teria que rastrear à mão.
 */
export function allocationByColor(points: PartialStats): { green: number; red: number } {
  let green = 0
  let red = 0
  for (const key of STAT_KEYS) {
    const amount = points[key] ?? 0
    if (colorOf(key) === 'green') green += amount
    else red += amount
  }
  return { green, red }
}

/**
 * Distribuição padrão: gasta cada cor no primeiro atributo dela, e o branco em HP.
 *
 * Existe para o editor abrir com uma build **válida** em vez de uma com zero pontos alocados e
 * uma lista de erros. Não tenta adivinhar intenção nenhuma; só devolve algo editável.
 */
export function defaultStatPoints(budget: Record<PointColor, number>): PartialStats {
  const out: PartialStats = {}
  const cap = Math.floor((STAT_CAP - BASE_STAT) / STAT_POINT_GAIN)

  const spend = (order: readonly StatKey[], amount: number): void => {
    let left = amount
    for (const key of order) {
      if (left <= 0) break
      const room = Math.max(0, cap - (out[key] ?? 0))
      const put = Math.min(room, left)
      out[key] = (out[key] ?? 0) + put
      left -= put
    }
  }

  spend(['hp', 'def', 'res'], budget.green)
  spend(['atk', 'spd', 'spatk'], budget.red)
  spend(['hp', 'atk', 'def', 'spd', 'res', 'spatk'], budget.white)
  return out
}

/** Preenche `statPoints` quando ausente ou incoerente, em vez de invalidar a build. */
export function withDefaultStatPoints(spec: BuildSpec, catalog: Catalog): BuildSpec {
  if (validateBuild(spec, catalog).length === 0) return spec
  return { ...spec, statPoints: defaultStatPoints(buildColorBudget(spec, catalog)) }
}

export class BuildError extends Error {}

/**
 * Valida uma build. Retorna a lista de problemas — vazia significa válida.
 *
 * Devolver uma lista em vez de lançar é deliberado: o editor precisa mostrar todos os
 * problemas de uma vez enquanto o jogador ainda está montando a build.
 */
export function validateBuild(spec: BuildSpec, catalog: Catalog): string[] {
  const errors: string[] = []
  const allocations = spec.classes ?? []

  if (allocations.length === 0) errors.push('A build precisa de pelo menos uma classe.')
  if (allocations.length > MAX_CLASSES_PER_BUILD) {
    errors.push(`A build tem ${allocations.length} classes; o máximo é ${MAX_CLASSES_PER_BUILD}.`)
  }

  const seen = new Set<string>()
  let invested = 0
  for (const allocation of allocations) {
    if (!catalog.classes.has(allocation.classId)) {
      errors.push(`Classe desconhecida: ${allocation.classId}`)
    }
    if (seen.has(allocation.classId)) errors.push(`Classe repetida: ${allocation.classId}`)
    seen.add(allocation.classId)

    if (!Number.isInteger(allocation.points) || allocation.points < 0) {
      errors.push(`Pontos inválidos em ${allocation.classId}: ${allocation.points}`)
    } else if (allocation.points > MAX_CLASS_POINTS) {
      errors.push(
        `${allocation.classId} tem ${allocation.points} pontos; o máximo é ${MAX_CLASS_POINTS}.`,
      )
    } else {
      invested += allocation.points
    }
  }

  if (invested !== spec.level) {
    errors.push(`Pontos de classe: ${invested}. O nível ${spec.level} concede ${spec.level}.`)
  }

  if (!catalog.weapons.has(spec.weaponId)) errors.push(`Arma desconhecida: ${spec.weaponId}`)

  const points = spec.statPoints ?? {}
  for (const key of STAT_KEYS) {
    const value = points[key]
    if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
      errors.push(`Pontos de atributo inválidos em ${key.toUpperCase()}: ${value}`)
    }
  }

  // Sem classes válidas não há orçamento contra o qual medir a distribuição, e reclamar dela
  // seria empilhar ruído em cima do erro que importa.
  if (errors.length > 0 && allocations.some((entry) => !catalog.classes.has(entry.classId))) {
    return errors
  }

  const budget = buildColorBudget(spec, catalog)
  const granted = budget.green + budget.red + budget.white
  const total = totalStatPoints(points)
  if (total !== granted) {
    errors.push(`Atributos distribuídos: ${total}. As classes concedem ${granted}.`)
  }

  // As cores: cada uma precisa receber pelo menos o que foi concedido dela. O branco é a
  // folga que cobre a diferença, e é por isso que a checagem é ">=" e não "==".
  const allocated = allocationByColor(points)
  if (allocated.green < budget.green) {
    errors.push(
      `Pontos verdes: ${allocated.green} em HP/DEF/RES, e as classes concedem ${budget.green}.`,
    )
  }
  if (allocated.red < budget.red) {
    errors.push(
      `Pontos vermelhos: ${allocated.red} em ATK/SpATK/SPD, e as classes concedem ${budget.red}.`,
    )
  }

  // O teto de 100 é linha de desenho sobre a **ficha**: vale para o que a build monta antes do
  // combate, e não para o que as habilidades fazem durante ele.
  for (const key of STAT_KEYS) {
    const sheet = BASE_STAT + (points[key] ?? 0) * STAT_POINT_GAIN
    if (sheet > STAT_CAP) {
      errors.push(`${key.toUpperCase()} chega a ${sheet} na ficha; o teto é ${STAT_CAP}.`)
    }
  }

  return errors
}

/**
 * As armas que a build pode equipar: a união das classes com **pelo menos um ponto**.
 *
 * Um ponto é barato, e isso é deliberado — respingar uma classe para pegar a arma dela é uma
 * jogada legítima, e custa o mesmo que qualquer outro ponto: +2 num atributo. O que ela não
 * compra é o kit, que começa no ponto 10.
 *
 * Uma classe com zero pontos não concede nada. Ela existe no `spec` só enquanto o jogador
 * ainda não decidiu quanto colocar nela.
 */
export function allowedWeaponKinds(spec: BuildSpec, catalog: Catalog): Set<string> {
  const kinds = new Set<string>()
  for (const allocation of spec.classes ?? []) {
    if (allocation.points < 1) continue
    const klass = catalog.classes.get(allocation.classId)
    for (const kind of klass?.weapons ?? []) kinds.add(kind)
  }
  return kinds
}

/** Quanto da defesa de uma build veio destas fontes. */
export function defenseFrom(
  build: ResolvedBuild,
  stat: StatKey,
  sources: readonly StatSource[],
): number {
  let total = 0
  for (const source of sources) {
    if (!STAT_SOURCES.includes(source)) continue
    total += build.breakdown[stat][source]
  }
  return Math.max(0, total)
}

/** Habilidades destravadas por investir `points` numa classe, em ordem de tier. */
export function classSkillsAt(klass: ClassDef, points: number): SkillDef[] {
  return klass.skills
    .filter((skill) => skill.tier <= points)
    .slice()
    .sort((a, b) => a.tier - b.tier)
}

/**
 * Resolve uma build em atributos finais e habilidades.
 *
 * Ordem de aplicação (fixa, e importa para determinismo):
 *   1. piso base
 *   2. pontos de atributo distribuídos pelo jogador
 *   3. atributos da arma
 *   4. `statMods` flat das passivas
 *   5. `statMods` percentuais das passivas — somados entre si e aplicados de uma vez, nunca
 *      multiplicados em cascata (research.md §3.5)
 *
 * A fonte `class` existe no detalhamento e fica zerada de propósito: a classe concede pontos,
 * e os pontos são creditados a `points` porque foi o jogador quem escolheu onde colocá-los.
 * Separar as duas coisas seria mentir sobre quem decidiu.
 */
export function resolveBuild(spec: BuildSpec, catalog: Catalog): ResolvedBuild {
  const errors = validateBuild(spec, catalog)
  if (errors.length > 0) throw new BuildError(errors.join(' '))

  const weapon = catalog.weapons.get(spec.weaponId)
  if (!weapon) throw new BuildError(`Arma desconhecida: ${spec.weaponId}`)

  const stats = emptyStats()
  const breakdown = emptyBreakdown()

  credit(stats, breakdown, 'base', baseStats())
  credit(stats, breakdown, 'points', statPointBonus(spec.statPoints ?? {}))

  // Ordem canônica das habilidades: classe declarada primeiro, depois tier. Determinismo
  // depende disso — a ordem de resolução de efeitos simultâneos segue esta lista.
  const skills: SkillDef[] = []
  for (const allocation of spec.classes) {
    const klass = catalog.classes.get(allocation.classId)
    if (!klass) throw new BuildError(`Classe desconhecida: ${allocation.classId}`)
    skills.push(...classSkillsAt(klass, allocation.points))
  }

  if (weapon.stats) credit(stats, breakdown, 'weapon', weapon.stats)

  const passives = skills.filter((skill) => skill.kind === 'passive')
  const actives = skills.filter((skill) => skill.kind === 'active')

  const proficient = allowedWeaponKinds(spec, catalog).has(weapon.kind)

  for (const skill of passives) {
    for (const mod of skill.passive?.statMods ?? []) {
      if (mod.flat !== undefined) credit(stats, breakdown, 'passives', { [mod.stat]: mod.flat })
    }
  }

  const pctTotals = emptyStats()
  for (const skill of passives) {
    for (const mod of skill.passive?.statMods ?? []) {
      if (mod.pct !== undefined) pctTotals[mod.stat] += mod.pct
    }
  }
  for (const key of STAT_KEYS) {
    if (pctTotals[key] === 0) continue
    const before = stats[key]
    stats[key] = Math.floor((before * (100 + pctTotals[key])) / 100)
    breakdown[key].passives += stats[key] - before
  }

  // Piso de 1 em todo atributo. Com base 30 é difícil chegar aqui, mas penalidades de arma e
  // de passiva empilhadas conseguem — e `nextActor` ignora unidades com SPD ≤ 0, o que
  // produziria uma unidade viva que nunca age.
  for (const key of STAT_KEYS) {
    if (stats[key] >= 1) continue
    breakdown[key].base += 1 - stats[key]
    stats[key] = 1
  }

  const bonusMove = passives.reduce((sum, skill) => sum + (skill.passive?.bonusMove ?? 0), 0)
  const move = Math.max(1, weapon.move + bonusMove)

  // Bônus de alcance só afeta armas de longo alcance: estendê-lo ao corpo a corpo
  // transformaria uma espada num arco e apagaria a distinção que sustenta o posicionamento.
  const bonusRange = passives.reduce((sum, skill) => sum + (skill.passive?.bonusRange ?? 0), 0)
  const range = weapon.range <= 1 ? 1 : weapon.range + bonusRange

  const effectiveRoll = proficient
    ? weapon.roll
    : Math.floor((weapon.roll * NON_PROFICIENT_ROLL_PCT) / 100)

  return {
    stats,
    breakdown,
    move,
    range,
    weapon,
    effectiveRoll,
    proficient,
    skills,
    actives,
    passives,
    ignoreLosBlock: passives.some((skill) => skill.passive?.ignoreLosBlock === true),
    ignoreRoughTerrain: passives.some((skill) => skill.passive?.ignoreRoughTerrain === true),
  }
}

/** Erros estruturais de uma classe. Roda na validação do catálogo. */
export function validateClass(klass: ClassDef): string[] {
  const errors: string[] = []
  const tiers = skillTiers(klass)

  if (klass.skills.length !== SKILLS_PER_CLASS) {
    errors.push(`${klass.id}: ${klass.skills.length} habilidades; são ${SKILLS_PER_CLASS}.`)
  }
  for (const tier of tiers) {
    if (tier % SKILL_TIER_STEP !== 0 || tier < SKILL_TIER_STEP || tier > MAX_CLASS_POINTS) {
      errors.push(`${klass.id}: tier ${tier} não é múltiplo de ${SKILL_TIER_STEP} entre 10 e 100.`)
    }
  }
  if (new Set(tiers).size !== tiers.length) errors.push(`${klass.id}: dois skills no mesmo tier.`)
  if (klass.colorPerPoint.length === 0) errors.push(`${klass.id}: colorPerPoint vazio.`)
  if (klass.weapons.length === 0) errors.push(`${klass.id}: nenhuma arma concedida.`)

  const budget = colorBudget(klass)
  const total = budget.green + budget.red + budget.white
  if (total !== STAT_POINTS_PER_CLASS) {
    errors.push(`${klass.id}: ${total} pontos de atributo; são ${STAT_POINTS_PER_CLASS}.`)
  }

  // Um pool que não cabe nos atributos daquela cor é uma build impossível de montar: três
  // atributos, teto de 100 cada, piso de 30. Verde e vermelho têm o mesmo espaço.
  const room = GREEN_STATS.length * Math.floor((STAT_CAP - BASE_STAT) / STAT_POINT_GAIN)
  if (budget.green > room) errors.push(`${klass.id}: ${budget.green} pontos verdes não cabem.`)
  if (budget.red > room) errors.push(`${klass.id}: ${budget.red} pontos vermelhos não cabem.`)

  const seen = new Set<string>()
  for (const skill of klass.skills) {
    if (seen.has(skill.id)) errors.push(`${klass.id}: habilidade duplicada ${skill.id}.`)
    seen.add(skill.id)
    if (skill.classId !== klass.id) {
      errors.push(`${skill.id}: classId "${skill.classId}" não bate com "${klass.id}".`)
    }
    if (skill.kind === 'active' && (!skill.effects || skill.effects.length === 0)) {
      errors.push(`${skill.id}: ativa sem efeitos.`)
    }
    if (skill.kind === 'passive' && !skill.passive) {
      errors.push(`${skill.id}: passiva sem bloco passive.`)
    }
  }

  return errors
}
