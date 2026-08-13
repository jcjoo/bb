/**
 * Resolução de ataque: junta os modificadores ativos dos dois lados e aplica a fórmula.
 *
 * O ponto delicado aqui é *onde* cada modificador entra. `atkPct` soma no passo 2 e é
 * multiplicado; `flatDamage` entra no passo 4 e não é. A diferença é uma alavanca de design
 * deliberada, documentada em research.md §3.5 — efeitos que devem escalar com a build usam
 * um, efeitos que devem socorrer builds fracas usam o outro.
 */

import { defenseFrom } from './build.js'
import { DOUBLE_ATTACK_RATIO } from './constants.js'
import { evaluateCondition } from './conditions.js'
import { computeDamageBreakdown, type DamageBreakdown } from './damage.js'
import { isMelee } from './los.js'
import { combatModifiers, effectiveStats, type BattleState, type UnitState } from './state.js'
import { DAMAGE_STATS, type DamageKind, type StatKey, type StatSource } from './types.js'

export interface AttackOptions {
  /** `weapon` usa o tipo de dano da arma equipada. */
  readonly kind?: DamageKind | 'weapon'
  /**
   * Percentual do atributo de ataque. **Substitui a rolagem da arma**, não soma a ela.
   *
   * Ausente, o ataque usa a rolagem da arma equipada — que é o ataque básico. Uma habilidade
   * que declara `scale` está dizendo "esqueça a arma, use este número".
   *
   * Ver `docs/classes/README.md`, questão aberta 7: enquanto substituir, uma habilidade
   * escrita em 100% é **pior que atacar** com qualquer arma de rolagem acima de 100.
   */
  readonly scale?: number
  readonly flat?: number
  readonly ignoreDefense?: number
  /** Calcula contra a menor entre DEF e RES do alvo. */
  readonly vsLowestDefense?: boolean
  /** Ignora a defesa que veio destas fontes. */
  readonly ignoreDefenseFrom?: readonly StatSource[]
  /** Reduz a defesa do alvo em N% só neste golpe. */
  readonly reduceDefensePct?: number
  /** Ataques básicos recebem `extraHits` das passivas; habilidades não. */
  readonly isBasicAttack?: boolean
  /**
   * Se o golpe duplo por SPD se aplica.
   *
   * Vale para ataque básico e revide — é regra do jogo, não propriedade da ação —, e não vale
   * para habilidade: uma ativa que já tem número próprio dobrar por velocidade empilharia duas
   * fontes de multiplicação sobre o mesmo golpe.
   */
  readonly allowDouble?: boolean
}

export interface AttackResult {
  readonly damagePerHit: number
  readonly hits: number
  /** Se este resultado inclui o golpe extra por vantagem de SPD. */
  readonly doubled: boolean
  readonly total: number
  readonly breakdown: DamageBreakdown
  readonly kind: DamageKind
  readonly attackStat: StatKey
  readonly defenseStat: StatKey
}

/**
 * Calcula o resultado de um ataque sem aplicá-lo.
 *
 * Separar cálculo de aplicação é o que permite ao cliente mostrar a prévia de dano antes
 * do jogador confirmar — que é o que sustenta o pilar de transparência.
 */
export function resolveAttack(
  state: BattleState,
  attacker: UnitState,
  defender: UnitState,
  options: AttackOptions = {},
): AttackResult {
  const weapon = attacker.build.weapon
  const kind: DamageKind = options.kind === undefined || options.kind === 'weapon'
    ? weapon.damageKind
    : options.kind

  const attackRange = isMelee(attacker.build.range) ? 'melee' : 'ranged'
  const attackerContext = { state, self: attacker, target: defender, attackRange } as const
  const defenderContext = { state, self: defender, target: attacker, attackRange } as const

  const attackerMods = combatModifiers(state, attacker).filter(
    (mod) => mod.role === 'attacker' && evaluateCondition(mod.when, attackerContext),
  )
  const defenderMods = combatModifiers(state, defender).filter(
    (mod) => mod.role === 'defender' && evaluateCondition(mod.when, defenderContext),
  )

  let attackStat: StatKey = DAMAGE_STATS[kind].attack
  let defenseStat: StatKey = DAMAGE_STATS[kind].defense

  for (const mod of attackerMods) {
    if (mod.useStatInstead?.attack) attackStat = mod.useStatInstead.attack
    if (mod.useStatInstead?.defense) defenseStat = mod.useStatInstead.defense
  }

  // O defensor também pode redirecionar qual atributo o protege — é assim que a "Muralha
  // Viva" do Guardião faz dano mágico bater na DEF dele. Aplicado depois do atacante, para
  // que a escolha do defensor prevaleça: defesa é o último a falar sobre a própria defesa.
  for (const mod of defenderMods) {
    if (mod.useStatInstead?.defense) defenseStat = mod.useStatInstead.defense
  }

  const attackerStats = effectiveStats(state, attacker)
  const defenderStats = effectiveStats(state, defender)

  // Depois de `useStatInstead` e antes da defesa: quem ataca com o maior atributo escolhe
  // olhando os números já resolvidos, não os da build crua — a troca de ATK/SpATK do Mago
  // (ponto 40) precisa ser visível daqui.
  if (attackerMods.some((mod) => mod.useHighestAttack === true)) {
    attackStat = attackerStats.atk >= attackerStats.spatk ? 'atk' : 'spatk'
  }

  const vsLowest =
    options.vsLowestDefense === true || attackerMods.some((mod) => mod.vsLowestDefense === true)
  if (vsLowest) {
    defenseStat = defenderStats.def <= defenderStats.res ? 'def' : 'res'
  }

  // A rolagem da arma **é** o multiplicador base. Uma habilidade com `scale` o substitui.
  const roll = options.scale ?? attacker.build.effectiveRoll
  const attack = attackerStats[attackStat]

  // `roll` entra como percentual, junto com os bônus somados — nunca multiplicado por eles.
  let pctBonus = Math.max(0, roll) - 100
  let flatDamage = options.flat ?? 0
  let ignoreDefense = options.ignoreDefense ?? 0
  let extraHits = 0

  // Fontes de defesa ignoradas. "Ignora a armadura" escala com a armadura que o alvo
  // escolheu — 18 contra Pesada, 4 contra Leve — em vez de ser um número solto que
  // envelhece a cada rebalanceamento.
  const ignoredSources = new Set<StatSource>(options.ignoreDefenseFrom ?? [])

  for (const mod of attackerMods) {
    pctBonus += mod.atkPct ?? 0
    flatDamage += mod.flatDamage ?? 0
    ignoreDefense += mod.ignoreDefense ?? 0
    for (const source of mod.ignoreDefenseFrom ?? []) ignoredSources.add(source)
    if (options.isBasicAttack === true) extraHits += mod.extraHits ?? 0
  }

  if (ignoredSources.size > 0) {
    ignoreDefense += defenseFrom(defender.build, defenseStat, [...ignoredSources])
  }

  let damageTakenPct = 0
  let defensePctBonus = 0
  for (const mod of defenderMods) {
    damageTakenPct += mod.damageTakenPct ?? 0
    // Um modificador defensivo com `atkPct` reduz o dano recebido — é assim que
    // "-20% de dano sofrido de ataques físicos" se expressa sem uma primitiva nova.
    pctBonus += mod.atkPct ?? 0
    defensePctBonus += mod.defensePct ?? 0
  }

  const breakdown = computeDamageBreakdown({
    attack,
    pctBonus,
    flatDamage,
    defense: defenderStats[defenseStat],
    defensePctBonus,
    reduceDefensePct: options.reduceDefensePct ?? 0,
    ignoreDefense,
    damageTakenPct,
  })

  // Golpe duplo: o dobro da SPD do oponente bate duas vezes. Regra do jogo, aplicada ao
  // ataque básico e ao revide. A ressalva sobre o degrau desta razão está em
  // `DOUBLE_ATTACK_RATIO`.
  const doubled =
    options.allowDouble === true &&
    defenderStats.spd > 0 &&
    attackerStats.spd >= defenderStats.spd * DOUBLE_ATTACK_RATIO

  const hits = 1 + Math.max(0, extraHits) + (doubled ? 1 : 0)

  return {
    damagePerHit: breakdown.damage,
    hits,
    doubled,
    total: breakdown.damage * hits,
    breakdown,
    kind,
    attackStat,
    defenseStat,
  }
}
