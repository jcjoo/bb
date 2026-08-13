/**
 * Fórmula de dano.
 *
 *     Dano = (ATK + flat) × (arma% + Σ bônus de ATK%) − DEF × (1 + Σ bônus de DEF%)
 *
 * Subtração no estilo Fire Emblem Heroes, com **percentuais somados entre si, nunca
 * multiplicados** (research.md §3.5). A escolha aditiva é o que impede a explosão
 * combinatória num jogo cuja premissa é empilhar efeitos de build: dez bônus de +20% valem
 * ×3,00 em vez de ×6,19, cada bônus vale o mesmo em qualquer build, e o jogador consegue
 * fazer a conta de cabeça.
 *
 * **DEF subtrai 1 para 1.** 50 de DEF contra 50 de dano cru é zero; +2 de DEF é 2 de dano a
 * menos. A ficha ser legível depende disso, e nada deve quebrá-la — nem uma curva, nem um
 * fator de conversão.
 *
 * O lado esquerdo é multiplicativo e o direito é subtrativo, e a consequência é dura: com todas
 * as armas em 100% de rolagem, um ATK maximizado (100) **não fura uma DEF maximizada (100)** —
 * o dano cai no piso de 1. Isso é desenho aceito, não bug: lidar com tank é problema de
 * composição de time, e a resposta vem das habilidades que furam defesa (`reduceDefensePct`,
 * `ignoreDefense`) ou de atacar pelo eixo que o alvo não defendeu.
 *
 * A consequência que **não** é aceita e precisa de vigilância: perto desse ponto, a DEF vira
 * infinitamente melhor que o HP. A 50 de DEF ela vale 2,5× o HP; a 100, vale tudo. É por isso
 * que `reduceDefensePct` existe como primitiva em vez de `ignoreDefense` solto — ela escala com
 * a defesa real do alvo, então continua funcionando exatamente onde a subtração para de
 * funcionar.
 *
 * A ordem dos passos é normativa. Alterá-la muda o valor de todo o conteúdo já escrito.
 */

export interface DamageInput {
  /** Passo 1: atributo de ataque já somado ao Might e aos modificadores flat de atributo. */
  readonly attack: number
  /** Passo 2: soma de bônus e penalidades, em pontos percentuais. +30 significa +30%. */
  readonly pctBonus?: number
  /** Passo 4: dano flat, aplicado depois da multiplicação — não é escalado por percentuais. */
  readonly flatDamage?: number
  /** Passo 5: defesa do alvo (DEF no físico, RES no mágico). */
  readonly defense: number
  /** Passo 5: soma dos bônus percentuais de defesa do alvo, em pontos percentuais. */
  readonly defensePctBonus?: number
  /**
   * Passo 5: redução percentual da defesa do alvo, aplicada **depois** dos bônus dele.
   *
   * Vem antes de `ignoreDefense` na ordem porque escala com a defesa real do alvo: cortar 50%
   * de uma DEF de 100 tira 50, e de uma DEF de 30 tira 15. É o que permite uma habilidade ter
   * resposta para tank sem ter resposta desproporcional para papel.
   */
  readonly reduceDefensePct?: number
  /** Pontos de defesa ignorados, depois de percentuais. */
  readonly ignoreDefense?: number
  /** Redução percentual do dano recebido, aplicada depois da subtração de defesa. */
  readonly damageTakenPct?: number
}

export interface DamageBreakdown {
  readonly attack: number
  readonly pct: number
  readonly scaled: number
  readonly flatDamage: number
  readonly defense: number
  readonly beforeFloor: number
  readonly damage: number
}

/**
 * Calcula o dano e devolve cada passo intermediário.
 *
 * O detalhamento não é luxo: o pilar de transparência (research.md §1) exige que o cliente
 * consiga mostrar ao jogador de onde cada número veio, e o simulador precisa disso para
 * diagnosticar por que uma build está forte demais.
 */
export function computeDamageBreakdown(input: DamageInput): DamageBreakdown {
  const attack = Math.max(0, Math.floor(input.attack))

  // Passo 2 — somatório percentual, com piso em 0. Sem o piso, penalidades empilhadas
  // levariam o multiplicador a negativo e o dano voltaria a subir.
  const pct = Math.max(0, 100 + Math.floor(input.pctBonus ?? 0))

  // Passo 3 — só inteiros. Float diverge entre plataformas e quebraria o determinismo.
  const scaled = Math.floor((attack * pct) / 100)

  const flatDamage = Math.floor(input.flatDamage ?? 0)

  // Passo 5 — defesa efetiva, na ordem: bônus do alvo, redução percentual, ignorar flat.
  const defensePct = Math.max(0, 100 + Math.floor(input.defensePctBonus ?? 0))
  let defense = Math.floor((Math.max(0, Math.floor(input.defense)) * defensePct) / 100)

  const cut = Math.min(100, Math.max(0, Math.floor(input.reduceDefensePct ?? 0)))
  if (cut > 0) defense = Math.floor((defense * (100 - cut)) / 100)

  defense = Math.max(0, defense - Math.floor(input.ignoreDefense ?? 0))

  let beforeFloor = scaled + flatDamage - defense

  const taken = Math.floor(input.damageTakenPct ?? 0)
  if (taken !== 0 && beforeFloor > 0) {
    const keep = Math.max(0, 100 - taken)
    beforeFloor = Math.floor((beforeFloor * keep) / 100)
  }

  // Passo 6 — piso de 1: nenhum ataque é completamente anulado por defesa.
  const damage = Math.max(1, beforeFloor)

  return { attack, pct, scaled, flatDamage, defense, beforeFloor, damage }
}

export function computeDamage(input: DamageInput): number {
  return computeDamageBreakdown(input).damage
}

/** Cura usa a mesma disciplina de inteiros, mas sem defesa nem piso de 1. */
export function computeHeal(spatk: number, scale: number, flat = 0): number {
  const scaled = Math.floor((Math.max(0, Math.floor(spatk)) * Math.max(0, scale)) / 100)
  return Math.max(0, scaled + Math.floor(flat))
}
