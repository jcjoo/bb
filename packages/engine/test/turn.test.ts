/**
 * O turno em aberto, e as regras de combate que as classes assumem.
 *
 * A primeira metade é herdada: a versão antiga da engine aplicava o turno inteiro de uma vez
 * e o encerrava sempre, o que desligava em silêncio qualquer habilidade cujo efeito fosse
 * *poder fazer mais coisa neste turno*. Os testes daqui são o contrato que impede isso de
 * voltar.
 *
 * A segunda metade é nova, e cobre o que passou a ser regra do **jogo** em vez de propriedade
 * de uma habilidade: revide universal, golpe duplo por SPD, e a ordem que faz iniciar valer a
 * pena. Nenhuma delas daria erro em lugar nenhum se parasse de funcionar.
 */

import { describe, expect, it } from 'bun:test'

import { CATALOG, OPEN_FIELD } from '@bb/content'

import { applyTurn, beginTurn, canCounter, legalMoves } from '../src/battle.js'
import { resolveAttack } from '../src/combat.js'
import {
  createBattle,
  effectiveStats,
  remainingActions,
  remainingMove,
  type BattleState,
  type UnitState,
} from '../src/state.js'
import type { BuildSpec } from '../src/types.js'

const guerreiro: BuildSpec = {
  level: 100,
  classes: [{ classId: 'guerreiro', points: 100 }],
  statPoints: { hp: 35, def: 10, res: 0, atk: 35, spd: 10, spatk: 0 },
  weaponId: 'sword',
}

/** O mesmo Guerreiro com a SPD no teto: existe para os testes de golpe duplo. */
const veloz: BuildSpec = {
  ...guerreiro,
  statPoints: { hp: 35, def: 10, res: 0, atk: 10, spd: 35, spatk: 0 },
}

const arqueiro: BuildSpec = {
  level: 100,
  classes: [{ classId: 'arqueiro', points: 100 }],
  statPoints: { hp: 20, def: 0, res: 0, atk: 35, spd: 35, spatk: 0 },
  weaponId: 'bow',
}

/** Uma batalha com o turno já iniciado para a unidade do time 0. */
function opened(
  build: BuildSpec,
  foeBuild: BuildSpec = guerreiro,
): { state: BattleState; unit: UnitState; foe: UnitState } {
  const state = createBattle(CATALOG, OPEN_FIELD, [
    [{ characterId: 'a', name: 'A', build }],
    [{ characterId: 'b', name: 'B', build: foeBuild }],
  ])
  // A iniciativa pode dar o primeiro turno a qualquer um dos dois; avança até ser o nosso.
  for (let guard = 0; guard < 10; guard++) {
    const start = beginTurn(state)
    if (!start.unit) break
    if (start.unit.team === 0) {
      const foe = state.units.find((other) => other.team === 1)
      if (!foe) break
      return { state, unit: start.unit, foe }
    }
    applyTurn(state, { unitId: start.unit.id, action: { kind: 'wait' } })
  }
  throw new Error('a unidade do time 0 nunca agiu')
}

describe('turno em aberto', () => {
  it('`end: false` não passa a vez', () => {
    const { state, unit } = opened(guerreiro)

    applyTurn(state, { unitId: unit.id, steps: [], end: false })
    expect(state.activeUnitId).toBe(unit.id)

    applyTurn(state, { unitId: unit.id, steps: [] })
    expect(state.activeUnitId).toBeUndefined()
  })

  it('o movimento é cobrado do que resta, não zerado a cada passo', () => {
    const { state, unit } = opened(guerreiro)
    expect(remainingMove(state, unit)).toBe(2) // Espada

    const step = { ...unit.pos, x: unit.pos.x + 1 }
    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'move', to: step }], end: false })

    expect(unit.moveUsed).toBe(1)
    expect(remainingMove(state, unit)).toBe(1)
    for (const pos of legalMoves(state, unit)) {
      expect(Math.abs(pos.x - unit.pos.x) + Math.abs(pos.y - unit.pos.y)).toBeLessThanOrEqual(1)
    }
  })

  it('andar duas vezes não dá movimento dobrado', () => {
    const { state, unit } = opened(guerreiro)
    const start = { ...unit.pos }

    for (let step = 0; step < 4; step++) {
      applyTurn(state, {
        unitId: unit.id,
        steps: [{ kind: 'move', to: { x: start.x + step + 1, y: start.y } }],
        end: false,
      })
    }

    expect(unit.pos.x - start.x).toBe(2)
  })

  it('o movimento vem da arma, não da armadura', () => {
    const { state, unit } = opened(arqueiro)
    expect(remainingMove(state, unit)).toBe(2)
  })

  it('a cota de ações se esgota dentro do mesmo turno', () => {
    const { state, unit, foe } = opened(guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 1 }

    expect(remainingActions(state, unit).get('*')).toBe(1)
    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })
    expect(remainingActions(state, unit).get('*')).toBe(0)

    const second = applyTurn(state, {
      unitId: unit.id,
      steps: [{ kind: 'attack', target: foe.pos }],
      end: false,
    })
    expect(second.errors[0]).toContain('Sem ações restantes')
  })

  it('o Recuo Tático do Arqueiro preserva o movimento — `keepsMove` no dado', () => {
    const { state, unit, foe } = opened(arqueiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 2 }

    applyTurn(state, {
      unitId: unit.id,
      steps: [{ kind: 'skill', skillId: 'ar-recuo', target: foe.pos }],
      end: false,
    })

    // Agir fecha o movimento — menos nas habilidades cujo efeito *é* movimento, que gastariam
    // a ação para conceder um passo que a própria regra acabou de tirar.
    expect(remainingMove(state, unit)).toBeGreaterThan(0)
  })

  it('agir fecha o movimento — andar é decisão de antes, não de depois', () => {
    const { state, unit, foe } = opened(guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 1 }

    expect(remainingMove(state, unit)).toBe(2)
    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })

    expect(remainingMove(state, unit)).toBe(0)
    expect(legalMoves(state, unit)).toEqual([])
  })

  it('um alvo inválido não fecha o movimento — a ação nem aconteceu', () => {
    const { state, unit } = opened(guerreiro)

    const result = applyTurn(state, {
      unitId: unit.id,
      steps: [{ kind: 'attack', target: { x: unit.pos.x, y: unit.pos.y - 3 } }],
      end: false,
    })

    expect(result.errors.length).toBeGreaterThan(0)
    expect(remainingMove(state, unit)).toBe(2)
  })
})

describe('revide', () => {
  it('é universal: não precisa de habilidade nem de ação', () => {
    // Era uma passiva que poucas builds tinham. Virou regra do jogo, e é o que torna
    // posicionamento a decisão central em vez de uma preferência.
    const { state, unit, foe } = opened(guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 1 }
    const before = unit.hp

    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })

    expect(foe.hp).toBeLessThan(foe.maxHp)
    expect(unit.hp).toBeLessThan(before)
  })

  it('não acontece quando quem revidaria não alcança', () => {
    // Arco (alcance 3) contra Espada (alcance 1): o Arqueiro atira e o Guerreiro não devolve.
    // É a vantagem que o Arco pagou na rolagem, e ela tem que existir de verdade.
    const { state, unit, foe } = opened(arqueiro, guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 3 }
    const before = unit.hp

    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })

    expect(foe.hp).toBeLessThan(foe.maxHp)
    expect(unit.hp).toBe(before)
  })

  it('a Espada Veloz revida fora do alcance quando tem SPD de sobra', () => {
    // Ponto 40 do Guerreiro, e a única coisa no jogo que fura a vantagem de alcance.
    //
    // Medido em `canCounter` e não numa batalha inteira de propósito: com o Tiro Rápido
    // (ponto 90 do Arqueiro) o disparo acerta duas vezes e mata a ficha do Guerreiro no
    // mesmo golpe, então o revide nunca chegaria a acontecer e o teste estaria medindo
    // letalidade em vez da passiva.
    const { state, unit, foe } = opened(arqueiro, veloz)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 3 }

    // Guerreiro Veloz e Arqueiro empatam em SPD 100 — sem vantagem, sem revide à distância.
    expect(canCounter(state, foe, unit)).toBe(false)

    foe.statMods.push({ stat: 'spd', flat: 20, pct: 0, turnsLeft: 9 })
    expect(canCounter(state, foe, unit)).toBe(true)
  })
})

describe('golpe duplo', () => {
  it('o dobro da SPD bate duas vezes', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      [{ characterId: 'a', name: 'A', build: veloz }],
      [{ characterId: 'b', name: 'B', build: guerreiro }],
    ])
    const [fast, slow] = state.units as [UnitState, UnitState]
    fast.pos = { x: 0, y: 0 }
    slow.pos = { x: 9, y: 9 }

    expect(effectiveStats(state, fast).spd).toBe(effectiveStats(state, slow).spd * 2)

    const result = resolveAttack(state, fast, slow, { isBasicAttack: true, allowDouble: true })
    expect(result.doubled).toBe(true)
    expect(result.hits).toBe(2)
    expect(result.total).toBe(result.damagePerHit * 2)
  })

  it('um ponto abaixo do dobro não dobra — o degrau é real', () => {
    // A ressalva registrada em `DOUBLE_ATTACK_RATIO`: com piso 30 e teto 100, a razão de 2× é
    // um limiar duro, e este teste é o que torna o degrau visível em vez de teórico.
    const state = createBattle(CATALOG, OPEN_FIELD, [
      [{ characterId: 'a', name: 'A', build: veloz }],
      [{ characterId: 'b', name: 'B', build: guerreiro }],
    ])
    const [fast, slow] = state.units as [UnitState, UnitState]
    fast.pos = { x: 0, y: 0 }
    slow.pos = { x: 9, y: 9 }
    slow.statMods.push({ stat: 'spd', flat: 1, pct: 0, turnsLeft: 9 })

    expect(resolveAttack(state, fast, slow, { allowDouble: true }).doubled).toBe(false)
  })

  it('habilidade não dobra: o número próprio dela já é a multiplicação', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      [{ characterId: 'a', name: 'A', build: veloz }],
      [{ characterId: 'b', name: 'B', build: guerreiro }],
    ])
    const [fast, slow] = state.units as [UnitState, UnitState]
    expect(resolveAttack(state, fast, slow, { scale: 300 }).doubled).toBe(false)
  })
})

describe('a vantagem de atacar primeiro', () => {
  it('a Manobra Ofensiva entra antes do revide', () => {
    // É a regra que dá sentido a iniciar num jogo de revide universal: quem ataca resolve as
    // próprias passivas primeiro e luta contra um alvo já enfraquecido. Se a ordem inverter,
    // atacar e ser atacado ficam simétricos e esperar passa a ser a jogada ótima dos dois.
    const { state, unit, foe } = opened(guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 1 }

    const atkAntes = effectiveStats(state, foe).atk
    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })

    expect(effectiveStats(state, foe).atk).toBe(atkAntes - 5)
  })

  it('atacar duas vezes não empilha a Manobra', () => {
    const { state, unit, foe } = opened(guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 1 }
    const atkAntes = effectiveStats(state, foe).atk

    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })
    applyTurn(state, { unitId: unit.id, steps: [{ kind: 'attack', target: foe.pos }], end: false })

    expect(effectiveStats(state, foe).atk).toBe(atkAntes - 5)
  })
})

describe('auras', () => {
  it('o Instinto de Batalha conta inimigos por perto, e devolve quando eles saem', () => {
    const { state, unit, foe } = opened(guerreiro)
    foe.pos = { x: unit.pos.x, y: unit.pos.y - 5 }
    const sozinho = effectiveStats(state, unit).atk

    foe.pos = { x: unit.pos.x, y: unit.pos.y - 1 }
    // Dois pontos por inimigo, e a passiva está escrita duas vezes (10 e 60).
    expect(effectiveStats(state, unit).atk).toBe(sozinho + 4)

    foe.pos = { x: unit.pos.x, y: unit.pos.y - 5 }
    expect(effectiveStats(state, unit).atk).toBe(sozinho)
  })

  it('a Liderança vale para aliados e não para quem a carrega', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      [
        { characterId: 'a', name: 'A', build: guerreiro },
        { characterId: 'b', name: 'B', build: arqueiro },
      ],
      [{ characterId: 'c', name: 'C', build: guerreiro }],
    ])
    const [lider, aliado, inimigo] = state.units as [UnitState, UnitState, UnitState]
    inimigo.pos = { x: 9, y: 9 }
    aliado.pos = { x: lider.pos.x, y: lider.pos.y + 1 }

    // O Arqueiro não tem passiva de RES nenhuma: os +4 só podem ter vindo da Liderança.
    expect(effectiveStats(state, aliado).res).toBe(aliado.build.stats.res + 4)
    // O líder recebe do próprio Instinto (+2 por aliado, duas cópias), não da Liderança.
    expect(effectiveStats(state, lider).res).toBe(lider.build.stats.res + 4)
  })
})
