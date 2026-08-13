import { describe, expect, it } from 'bun:test'

import { computeDamage, computeDamageBreakdown, computeHeal } from '../src/damage.js'

describe('fórmula de dano', () => {
  it('subtrai a defesa do ataque', () => {
    expect(computeDamage({ attack: 100, defense: 40 })).toBe(60)
  })

  it('nunca causa menos de 1 de dano', () => {
    expect(computeDamage({ attack: 10, defense: 999 })).toBe(1)
  })

  it('aplica percentuais antes da subtração de defesa', () => {
    // 100 * 150% = 150, menos 40 de defesa = 110.
    // Se a ordem fosse invertida seria (100 - 40) * 150% = 90.
    expect(computeDamage({ attack: 100, pctBonus: 50, defense: 40 })).toBe(110)
  })

  it('soma os percentuais em vez de multiplicá-los', () => {
    // Cinco bônus de +20% valem ×2,00 (aditivo), não ×2,49 (multiplicativo).
    // É o comportamento que impede a explosão combinatória descrita em research.md §3.5.
    const additive = computeDamage({ attack: 100, pctBonus: 100, defense: 0 })
    expect(additive).toBe(200)
    expect(additive).toBeLessThan(249)
  })

  it('escala linearmente conforme os bônus se acumulam', () => {
    const values = [0, 20, 40, 60, 80, 100].map((pctBonus) =>
      computeDamage({ attack: 100, pctBonus, defense: 0 }),
    )
    expect(values).toEqual([100, 120, 140, 160, 180, 200])

    // Cada +20% vale exatamente o mesmo, independente de quantos já existem.
    const steps = values.slice(1).map((value, index) => value - (values[index] ?? 0))
    expect(new Set(steps).size).toBe(1)
  })

  it('põe o multiplicador em zero em vez de deixá-lo negativo', () => {
    // Sem o piso, penalidades empilhadas fariam o dano voltar a subir.
    const breakdown = computeDamageBreakdown({ attack: 100, pctBonus: -250, defense: 0 })
    expect(breakdown.pct).toBe(0)
    expect(breakdown.scaled).toBe(0)
    expect(breakdown.damage).toBe(1)
  })

  it('trata o flat de dano como não escalável', () => {
    // +5 ATK numa build com +100% valeria 10; +5 de dano vale 5 sempre.
    const withFlatStat = computeDamage({ attack: 105, pctBonus: 100, defense: 0 })
    const withFlatDamage = computeDamage({ attack: 100, pctBonus: 100, flatDamage: 5, defense: 0 })
    expect(withFlatStat).toBe(210)
    expect(withFlatDamage).toBe(205)
  })

  it('só produz inteiros', () => {
    for (let attack = 1; attack <= 200; attack += 7) {
      for (const pctBonus of [-33, 0, 17, 133]) {
        const damage = computeDamage({ attack, pctBonus, defense: 13 })
        expect(Number.isInteger(damage)).toBe(true)
      }
    }
  })

  it('aplica ignoreDefense antes da subtração', () => {
    expect(computeDamage({ attack: 100, defense: 40, ignoreDefense: 40 })).toBe(100)
    expect(computeDamage({ attack: 100, defense: 40, ignoreDefense: 999 })).toBe(100)
  })

  it('aplica redução de dano recebido depois da defesa', () => {
    // (100 - 40) = 60, menos 25% = 45.
    expect(computeDamage({ attack: 100, defense: 40, damageTakenPct: 25 })).toBe(45)
  })

  it('cura não tem piso de 1 nem subtrai defesa', () => {
    expect(computeHeal(100, 150)).toBe(150)
    expect(computeHeal(0, 150)).toBe(0)
    expect(computeHeal(10, 0, 40)).toBe(40)
  })
})
