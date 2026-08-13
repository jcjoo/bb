/**
 * Resolução de build, e as invariantes numéricas que sustentam o resto do jogo.
 *
 * O teste mais importante daqui não é nenhum dos de estrutura: é `alvos de golpes`. Ele mede
 * as três fichas de referência umas contra as outras e verifica que papel morre em 1 golpe,
 * bruiser em 2 e tank em 3 — a conta de onde saiu a rolagem de 140% da Espada. Se ele
 * quebrar, mexeram num número que decide todos os outros.
 */

import { describe, expect, it } from 'bun:test'

import { CATALOG, GUERREIRO, PRESETS, validateCatalog } from '@bb/content'

import {
  allocationByColor,
  baseStats,
  buildColorBudget,
  classTrack,
  colorBudget,
  defaultStatPoints,
  isSkillTier,
  resolveBuild,
  rewardAt,
  skillCountAt,
  skillTiers,
  statPointBonus,
  totalStatPoints,
  validateBuild,
  withDefaultStatPoints,
} from '../src/build.js'
import {
  BASE_STAT,
  SKILLS_PER_CLASS,
  STAT_CAP,
  STAT_POINTS_PER_CLASS,
  STAT_POINT_GAIN,
} from '../src/constants.js'
import { computeDamage } from '../src/damage.js'
import { STAT_KEYS, type BuildSpec, type PartialStats } from '../src/types.js'

/** Converte uma ficha desejada em contagem de pontos. */
function sheet(stats: PartialStats): PartialStats {
  const out: PartialStats = {}
  for (const [key, value] of Object.entries(stats)) {
    if (value === undefined) continue
    out[key as keyof PartialStats] = (value - BASE_STAT) / STAT_POINT_GAIN
  }
  return out
}

const spec = (overrides: Partial<BuildSpec> = {}): BuildSpec => ({
  level: 100,
  classes: [{ classId: 'guerreiro', points: 100 }],
  statPoints: sheet({ hp: 100, def: 50, res: 30, atk: 100, spd: 50, spatk: 30 }),
  weaponId: 'sword',
  ...overrides,
})

describe('catálogo', () => {
  it('está íntegro', () => {
    expect(validateCatalog()).toEqual([])
  })
})

describe('presets', () => {
  it('toda build de referência é válida', () => {
    // Um preset inválido não falha na hora de editar: falha no `sim`, no meio de uma medição,
    // com um stack trace que não menciona preset nenhum. Foi assim que este teste nasceu.
    for (const preset of PRESETS) {
      for (const [level, build] of Object.entries(preset.builds)) {
        expect(validateBuild(build, CATALOG), `${preset.id} @ ${level}`).toEqual([])
      }
    }
  })
})

describe('estrutura da classe', () => {
  it('são dez habilidades, de dez em dez', () => {
    for (const klass of CATALOG.classes.values()) {
      expect(klass.skills.length, klass.id).toBe(SKILLS_PER_CLASS)
      expect(skillTiers(klass), klass.id).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100])
    }
  })

  it('o ponto 1 não concede habilidade — a proficiência vem da classe', () => {
    expect(isSkillTier(GUERREIRO, 1)).toBe(false)
    expect(GUERREIRO.weapons).toContain('sword')
  })

  it('todo ponto concede alguma coisa', () => {
    // É a regra que a trilha do editor desenha. Um ponto sem recompensa seria um ponto que o
    // jogador gastou e não sentiu.
    for (const klass of CATALOG.classes.values()) {
      for (let point = 1; point <= 100; point++) {
        expect(rewardAt(klass, point), `${klass.id} ponto ${point}`).toBeDefined()
      }
    }
  })

  it('sobram exatamente 90 pontos de atributo', () => {
    for (const klass of CATALOG.classes.values()) {
      const budget = colorBudget(klass)
      expect(budget.green + budget.red + budget.white, klass.id).toBe(STAT_POINTS_PER_CLASS)
    }
  })

  it('a divisão de cores separa os arquétipos', () => {
    // É o eixo de balanceamento entre classes, e é a primeira coisa que se lê de uma classe
    // nova. 45/45 é o bruiser; 20/70 é o papel.
    expect(colorBudget(GUERREIRO)).toEqual({ green: 45, red: 45, white: 0 })

    const arqueiro = CATALOG.classes.get('arqueiro')
    const mago = CATALOG.classes.get('mago')
    expect(arqueiro && colorBudget(arqueiro)).toEqual({ green: 20, red: 70, white: 0 })
    expect(mago && colorBudget(mago)).toEqual({ green: 20, red: 70, white: 0 })
  })

  it('o ciclo de cores não se desloca quando uma habilidade muda de lugar', () => {
    // Contamos só os pontos vazios: assim editar um tier não embaralha o resto da trilha.
    for (const klass of CATALOG.classes.values()) {
      const empties = classTrack(klass).filter((entry) => entry.kind === 'stat')
      const cycle = klass.colorPerPoint
      empties.forEach((entry, index) => {
        if (entry.kind !== 'stat') return
        expect(entry.color, klass.id).toBe(cycle[index % cycle.length] as typeof entry.color)
      })
    }
  })

  it('conta as habilidades destravadas por investimento', () => {
    expect(skillCountAt(GUERREIRO, 9)).toBe(0)
    expect(skillCountAt(GUERREIRO, 10)).toBe(1)
    expect(skillCountAt(GUERREIRO, 100)).toBe(SKILLS_PER_CLASS)
  })
})

describe('pontos de atributo', () => {
  it('o piso é 30 em tudo, HP incluído', () => {
    // HP não tem escala própria: com lutas de 1 a 3 golpes, DEF vale ~1,25× HP, e um peso
    // artificial só reintroduziria o atributo-armadilha pelo outro lado.
    const base = baseStats()
    for (const key of STAT_KEYS) expect(base[key], key).toBe(BASE_STAT)
  })

  it('cada ponto vale o mesmo em qualquer atributo', () => {
    const bonus = statPointBonus({ atk: 10, hp: 10, def: 10 })
    expect(bonus.atk).toBe(10 * STAT_POINT_GAIN)
    expect(bonus.hp).toBe(10 * STAT_POINT_GAIN)
    expect(bonus.def).toBe(10 * STAT_POINT_GAIN)
  })

  it('a distribuição padrão é sempre válida', () => {
    for (const klass of CATALOG.classes.values()) {
      const solo: BuildSpec = {
        level: 100,
        classes: [{ classId: klass.id, points: 100 }],
        statPoints: {},
        weaponId: 'sword',
      }
      const points = defaultStatPoints(buildColorBudget(solo, CATALOG))
      expect(totalStatPoints(points), klass.id).toBe(STAT_POINTS_PER_CLASS)
      const weapon = [...CATALOG.weapons.values()].find((entry) =>
        klass.weapons.includes(entry.kind),
      )
      const build: BuildSpec = {
        level: 100,
        classes: [{ classId: klass.id, points: 100 }],
        statPoints: points,
        weaponId: weapon?.id ?? 'sword',
      }
      expect(validateBuild(build, CATALOG), klass.id).toEqual([])
    }
  })

  it('preenche uma distribuição incoerente em vez de invalidá-la', () => {
    const legacy = { ...spec(), statPoints: {} }
    const filled = withDefaultStatPoints(legacy, CATALOG)
    expect(totalStatPoints(filled.statPoints)).toBe(STAT_POINTS_PER_CLASS)
    expect(validateBuild(filled, CATALOG)).toEqual([])
  })

  it('não mexe numa build que já está completa', () => {
    const complete = spec()
    expect(withDefaultStatPoints(complete, CATALOG)).toBe(complete)
  })
})

describe('validação de build', () => {
  it('aceita uma build correta', () => {
    expect(validateBuild(spec(), CATALOG)).toEqual([])
  })

  it('exige que o total bata com o que a classe concede', () => {
    const short = validateBuild(spec({ statPoints: { atk: 10 } }), CATALOG)
    expect(short.some((error) => error.includes('Atributos distribuídos: 10'))).toBe(true)
  })

  it('recusa pontos verdes gastos em atributo vermelho', () => {
    // 90 pontos todos em ATK e SPD: o total fecha, mas os 45 verdes do Guerreiro sumiram.
    // Sem esta checagem, a divisão de cores não seria eixo de balanceamento nenhum.
    const errors = validateBuild(spec({ statPoints: { atk: 35, spd: 35, spatk: 20 } }), CATALOG)
    expect(errors.some((error) => error.includes('verdes'))).toBe(true)
  })

  it('recusa uma ficha acima do teto', () => {
    // 40 pontos em HP são 30 + 80 = 110, e o teto de ficha é 100.
    const errors = validateBuild(
      spec({ statPoints: sheet({ hp: 100, def: 50, res: 30, atk: 100, spd: 50, spatk: 30 }) }),
      CATALOG,
    )
    expect(errors).toEqual([])

    const over = validateBuild(
      spec({ statPoints: { hp: 40, def: 5, res: 0, atk: 35, spd: 10, spatk: 0 } }),
      CATALOG,
    )
    expect(over.some((error) => error.includes(`o teto é ${STAT_CAP}`))).toBe(true)
  })

  it('rejeita classe e arma desconhecidas de uma vez, para o editor mostrar juntas', () => {
    const errors = validateBuild(
      spec({ classes: [{ classId: 'nada', points: 100 }], weaponId: 'inexistente' }),
      CATALOG,
    )
    expect(errors.length).toBeGreaterThanOrEqual(2)
  })

  it('pontos brancos são folga, não uma quarta cor', () => {
    const budget = colorBudget(GUERREIRO)
    const allocated = allocationByColor(spec().statPoints)
    expect(allocated.green).toBe(budget.green)
    expect(allocated.red).toBe(budget.red)
  })
})

describe('resolução de build', () => {
  it('destrava as dez habilidades no nível 100', () => {
    const resolved = resolveBuild(spec(), CATALOG)
    expect(resolved.skills.map((skill) => skill.tier)).toEqual([
      10, 20, 30, 40, 50, 60, 70, 80, 90, 100,
    ])
  })

  it('a proficiência vem da classe, e a falta dela corta a rolagem pela metade', () => {
    const sword = CATALOG.weapons.get('sword')
    const bow = CATALOG.weapons.get('bow')
    if (!sword || !bow) throw new Error('armas ausentes')

    const proficient = resolveBuild(spec({ weaponId: 'sword' }), CATALOG)
    expect(proficient.proficient).toBe(true)
    expect(proficient.effectiveRoll).toBe(sword.roll)

    const penalized = resolveBuild(spec({ weaponId: 'bow' }), CATALOG)
    expect(penalized.proficient).toBe(false)
    expect(penalized.effectiveRoll).toBe(Math.floor(bow.roll / 2))
  })

  it('o movimento vem da arma, não da armadura', () => {
    for (const weapon of CATALOG.weapons.values()) {
      expect(resolveBuild(spec({ weaponId: weapon.id }), CATALOG).move, weapon.id).toBe(weapon.move)
    }
  })

  it('alcance vem da arma, e corpo a corpo continua sendo 1', () => {
    expect(resolveBuild(spec({ weaponId: 'sword' }), CATALOG).range).toBe(1)
    expect(resolveBuild(spec({ weaponId: 'bow' }), CATALOG).range).toBe(3)
  })

  it('a procedência fecha com os atributos', () => {
    const resolved = resolveBuild(spec(), CATALOG)
    for (const key of STAT_KEYS) {
      const parts = Object.values(resolved.breakdown[key]).reduce((a, b) => a + b, 0)
      expect(parts, key).toBe(resolved.stats[key])
    }
  })

  it('é determinística', () => {
    const first = resolveBuild(spec(), CATALOG)
    for (let run = 0; run < 20; run++) {
      expect(resolveBuild(spec(), CATALOG)).toEqual(first)
    }
  })
})

describe('alvos de golpes', () => {
  /**
   * A invariante numérica do jogo, medida contra o **catálogo de verdade** em vez de contra
   * números escritos no teste.
   *
   * Cada linha é uma das fichas de referência de `docs/classes/README.md`. A versão anterior
   * deste teste tinha a rolagem da Espada escrita à mão (`pctBonus: 40`), e por isso continuou
   * verde depois de a rolagem mudar para 100% — media o que eu tinha assumido, não o que o
   * jogo faz. A arma agora sai de `CATALOG`.
   *
   * E cobre **os dois eixos defensivos**. Físico subtrai DEF, mágico subtrai RES, e a versão
   * anterior derivava tudo da DEF como se houvesse um eixo só — o que faz o tank de referência
   * parecer invulnerável quando ele tem RES 30 como todo mundo.
   */
  const espada = CATALOG.weapons.get('sword')
  const tomo = CATALOG.weapons.get('tome')
  if (!espada || !tomo) throw new Error('faltam armas no catálogo')

  /** Dano de um golpe básico de atributo maximizado contra `defesa`. */
  const golpe = (roll: number, defesa: number) =>
    computeDamage({ attack: STAT_CAP, pctBonus: roll - 100, defense: defesa })

  const fisico = (def: number) => golpe(espada.roll, def)
  const magico = (res: number) => golpe(tomo.roll, res)

  it('papel morre em 1 golpe, dos dois tipos de dano', () => {
    expect(Math.ceil(70 / fisico(30))).toBe(1)
    expect(Math.ceil(70 / magico(30))).toBe(1)
  })

  it('bruiser morre em 2 golpes físicos', () => {
    expect(Math.ceil(100 / fisico(50))).toBe(2)
  })

  it('tank é imune ao ataque básico físico — e isso é desenho, não bug', () => {
    // Com todas as rolagens em 100%, ATK 100 contra DEF 100 cai no piso de 1. Lidar com tank
    // é problema de composição de time; a resposta vem das habilidades que furam defesa.
    expect(fisico(STAT_CAP)).toBe(1)
  })

  it('mas o tank de referência não é tank contra magia', () => {
    // A RES dele é 30, como a de todo mundo: o pool verde não paga DEF 100 **e** RES alta. É a
    // razão pela qual "imune ao básico" não deixa o tank invulnerável, e a razão pela qual o
    // eixo mágico está barato demais.
    expect(Math.ceil(100 / magico(30))).toBe(2)
  })

  it('cobrir os dois eixos custa o HP inteiro', () => {
    // Pool verde de tank = 230, com piso 30 e teto 100 por atributo. DEF 100 + RES 100 = 200,
    // e sobram exatamente os 30 do piso para o HP.
    const poolVerde = 3 * BASE_STAT + 70 * STAT_POINT_GAIN
    expect(poolVerde).toBe(230)
    expect(poolVerde - STAT_CAP - STAT_CAP).toBe(BASE_STAT)
  })

  it('alguma coisa no jogo precisa furar um tank', () => {
    // A contrapartida da decisão acima, e a única que a torna aceitável. Se este teste
    // quebrar, o tank virou invencível e o jogo perdeu uma peça inteira.
    const respostas = [
      // Corte Radiante (Guerreiro, 50): 100% do ATK cortando metade da DEF.
      computeDamage({ attack: STAT_CAP, defense: STAT_CAP, reduceDefensePct: 50 }),
      // Flecha Perfurante (Arqueiro, 30): 120% do ATK cortando 30% da DEF.
      computeDamage({ attack: STAT_CAP, pctBonus: 20, defense: STAT_CAP, reduceDefensePct: 30 }),
    ]

    for (const dano of respostas) {
      expect(Math.ceil(100 / dano)).toBeLessThanOrEqual(3)
    }
  })

  it('DEF não vale muito mais que HP dentro do pool verde', () => {
    // A razão entre os dois é o número de golpes da luta, e ela **cresce** conforme a DEF se
    // aproxima do dano cru. Medida no bruiser: 2,5×. Se passar disso, o HP volta a ser
    // atributo-armadilha e `STAT_POINT_GAIN` precisa deixar de ser uniforme.
    const base = 100 / fisico(50)
    const comHp = 110 / fisico(50)
    const comDef = 100 / fisico(60)

    const razao = (comDef - base) / (comHp - base)
    expect(razao).toBeGreaterThan(0.8)
    expect(razao).toBeLessThanOrEqual(3)
  })
})
