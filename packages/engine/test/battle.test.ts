import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'bun:test'

import { CATALOG, IRON_VALLEY, OPEN_FIELD } from '@bb/content'
import { runBattle, teamOf } from '@bb/sim'

import { applyTurn, beginTurn, legalAttackTargets, legalMoves } from '../src/battle.js'
import { createBattle } from '../src/state.js'
import type { BuildSpec } from '../src/types.js'

/** As duas fichas de referência: o bruiser corpo a corpo e o papel de alcance. */
const bruiser: BuildSpec = {
  level: 100,
  classes: [{ classId: 'guerreiro', points: 100 }],
  statPoints: { hp: 35, def: 10, res: 0, atk: 35, spd: 10, spatk: 0 },
  weaponId: 'sword',
}

const archer: BuildSpec = {
  level: 100,
  classes: [{ classId: 'arqueiro', points: 100 }],
  statPoints: { hp: 20, def: 0, res: 0, atk: 35, spd: 35, spatk: 0 },
  weaponId: 'bow',
}

describe('loop de batalha', () => {
  it('monta a batalha nas casas iniciais do mapa', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      teamOf('a', bruiser, 2),
      teamOf('b', archer, 2),
    ])

    expect(state.units).toHaveLength(4)
    expect(state.units[0]?.pos).toEqual(OPEN_FIELD.spawns[0]?.[0])
    expect(state.units[2]?.pos).toEqual(OPEN_FIELD.spawns[1]?.[0])
    expect(state.phase).toBe('active')
  })

  it('recusa uma jogada fora do turno da unidade', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      teamOf('a', bruiser, 1),
      teamOf('b', archer, 1),
    ])
    beginTurn(state)

    const other = state.units.find((unit) => unit.id !== state.activeUnitId)
    const result = applyTurn(state, { unitId: other?.id ?? 99, action: { kind: 'wait' } })
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('recusa movimento para fora do alcance', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      teamOf('a', bruiser, 1),
      teamOf('b', archer, 1),
    ])
    const start = beginTurn(state)
    const unit = start.unit
    expect(unit).toBeDefined()
    if (!unit) return

    const result = applyTurn(state, {
      unitId: unit.id,
      moveTo: { x: unit.pos.x, y: unit.pos.y === 0 ? 11 : 0 },
      action: { kind: 'wait' },
    })
    expect(result.errors).toContain('Destino de movimento inválido.')
  })

  it('só oferece destinos dentro do movimento da arma', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      teamOf('a', bruiser, 1),
      teamOf('b', archer, 1),
    ])
    const unit = state.units[0]
    expect(unit).toBeDefined()
    if (!unit) return

    // Espada = movimento 2. Num campo aberto, nada além de 2 casas de distância.
    for (const pos of legalMoves(state, unit)) {
      const distance = Math.abs(pos.x - unit.pos.x) + Math.abs(pos.y - unit.pos.y)
      expect(distance).toBeLessThanOrEqual(2)
    }
  })

  it('não oferece alvos de ataque no início, com os times separados', () => {
    const state = createBattle(CATALOG, OPEN_FIELD, [
      teamOf('a', bruiser, 1),
      teamOf('b', archer, 1),
    ])
    const unit = state.units[0]
    if (!unit) return
    expect(legalAttackTargets(state, unit)).toHaveLength(0)
  })

  it('roda uma batalha 5v5 até haver um vencedor', () => {
    const result = runBattle(CATALOG, IRON_VALLEY, [
      teamOf('bruiser', bruiser, 5),
      teamOf('archer', archer, 5),
    ])

    expect(result.winner).toBeDefined()
    expect(result.turns).toBeGreaterThan(0)
    expect(result.turnsToContact).toBeDefined()
  })

  it('a batalha alcança contato em poucos turnos de time', () => {
    // O critério de desenho de mapa é 2–3 *rodadas* até o contato (research.md §3.9); com
    // 10 unidades, isso são ~20–30 turnos individuais.
    const result = runBattle(CATALOG, IRON_VALLEY, [
      teamOf('bruiser', bruiser, 5),
      teamOf('archer', archer, 5),
    ])
    expect(result.turnsToContact).toBeLessThanOrEqual(40)
  })
})

describe('determinismo', () => {
  it('a mesma batalha produz exatamente o mesmo resultado', () => {
    // É a propriedade que sustenta o pilar #1 e todo o modelo de rede: o servidor
    // autoritativo roda o mesmo código do cliente e chega no mesmo estado (research.md §2.2).
    const run = () =>
      runBattle(CATALOG, IRON_VALLEY, [teamOf('bruiser', bruiser, 5), teamOf('archer', archer, 5)])

    const reference = run()
    for (let attempt = 0; attempt < 5; attempt++) {
      const again = run()
      expect(again.winner).toBe(reference.winner)
      expect(again.turns).toBe(reference.turns)
      expect(again.survivors).toEqual(reference.survivors)
      expect(again.hpRemaining).toEqual(reference.hpRemaining)
      expect(again.turnsToContact).toBe(reference.turnsToContact)
    }
  })

  it('a sequência de eventos é idêntica entre execuções', () => {
    const run = () =>
      runBattle(
        CATALOG,
        OPEN_FIELD,
        [teamOf('bruiser', bruiser, 3), teamOf('archer', archer, 3)],
        { captureEvents: true },
      )

    const reference = run()
    const again = run()
    expect(again.log).toEqual(reference.log)
  })

  it('a engine não usa fontes de não-determinismo', () => {
    // Trava de arquitetura: `Math.random`, `Date.now` e `new Date` divergiriam entre
    // cliente e servidor e quebrariam a validação autoritativa (research.md §2.2).
    const dir = fileURLToPath(new URL('../src', import.meta.url))
    const files = readdirSync(dir).filter((name) => name.endsWith('.ts'))

    expect(files.length).toBeGreaterThan(5)
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8')
      expect(text, `${file} usa Math.random`).not.toMatch(/Math\.random\s*\(/)
      expect(text, `${file} usa Date.now`).not.toMatch(/Date\.now\s*\(/)
      expect(text, `${file} usa new Date`).not.toMatch(/new Date\s*\(/)
    }
  })

  it('a engine não tem dependências externas', () => {
    // A engine roda no browser, no Node e no servidor; qualquer import externo cria a
    // possibilidade de comportamento diferente entre eles.
    const dir = fileURLToPath(new URL('../src', import.meta.url))
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.ts'))) {
      const text = readFileSync(join(dir, file), 'utf8')
      for (const match of text.matchAll(/from '([^']+)'/g)) {
        expect(match[1], `${file} importa ${match[1]}`).toMatch(/^\.\//)
      }
    }
  })
})
