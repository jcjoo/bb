import { describe, expect, it } from 'bun:test'

import { GAUGE_BASE } from '../src/constants.js'
import {
  adjustGauge,
  consumeTurn,
  gaugeRate,
  nextActor,
  type InitiativeUnit,
} from '../src/initiative.js'

function unit(id: number, spd: number, team = 0, slot = id, gauge = 0): InitiativeUnit {
  return { id, team, slot, spd, gauge, alive: true }
}

describe('barra de iniciativa', () => {
  it('a unidade mais rápida age primeiro', () => {
    const units = [unit(0, 10), unit(1, 20)]
    expect(nextActor(units)?.actorId).toBe(1)
  })

  function countTurns(units: InitiativeUnit[], turns: number): Record<number, number> {
    const counts: Record<number, number> = {}
    for (let turn = 0; turn < turns; turn++) {
      const step = nextActor(units)
      if (!step) break
      counts[step.actorId] = (counts[step.actorId] ?? 0) + 1
      const actor = units.find((candidate) => candidate.id === step.actorId)
      if (actor) consumeTurn(actor)
    }
    return counts
  }

  it('mais SPD dá mais turnos', () => {
    const counts = countTurns([unit(0, 40), unit(1, 120)], 200)
    expect(counts[1] ?? 0).toBeGreaterThan(counts[0] ?? 0)
  })

  it('a vantagem de turnos é comprimida, não proporcional a SPD', () => {
    // Frequência de turno multiplica tudo o que a unidade faz — dano, cura, habilidades.
    // Sem compressão, o triplo de SPD valeria o triplo de tudo e SPD seria estritamente
    // melhor que qualquer outro atributo. O simulador mostrou exatamente isso: 3,07x de
    // razão de SPD colapsou o meta em 100% de espalhamento.
    const counts = countTurns([unit(0, 44), unit(1, 135)], 400)
    const ratio = (counts[1] ?? 0) / Math.max(1, counts[0] ?? 0)

    expect(ratio).toBeGreaterThan(1.2)
    expect(ratio).toBeLessThan(2)
  })

  it('gaugeRate cresce com SPD mas com piso', () => {
    expect(gaugeRate(0)).toBe(GAUGE_BASE)
    expect(gaugeRate(100)).toBeGreaterThan(gaugeRate(50))
    expect(gaugeRate(-50)).toBeGreaterThanOrEqual(1)
  })

  it('desempata por time e depois por slot', () => {
    const units = [unit(0, 10, 1, 0), unit(1, 10, 0, 3), unit(2, 10, 0, 1)]
    // Todos com a mesma SPD e o mesmo gauge: vence o menor time, depois o menor slot.
    expect(nextActor(units)?.actorId).toBe(2)
  })

  it('ignora unidades mortas', () => {
    const units = [{ ...unit(0, 50), alive: false }, unit(1, 10)]
    expect(nextActor(units)?.actorId).toBe(1)
  })

  it('devolve undefined quando ninguém pode agir', () => {
    expect(nextActor([])).toBeUndefined()
    expect(nextActor([{ ...unit(0, 10), alive: false }])).toBeUndefined()
    expect(nextActor([unit(0, 0)])).toBeUndefined()
  })

  it('produz a mesma ordem em execuções repetidas', () => {
    const build = () => [unit(0, 13), unit(1, 21, 1, 0), unit(2, 21), unit(3, 8, 1, 1)]

    const reference: number[] = []
    const units = build()
    for (let turn = 0; turn < 40; turn++) {
      const step = nextActor(units)
      if (!step) break
      reference.push(step.actorId)
      const actor = units.find((candidate) => candidate.id === step.actorId)
      if (actor) consumeTurn(actor)
    }

    for (let run = 0; run < 10; run++) {
      const again: number[] = []
      const fresh = build()
      for (let turn = 0; turn < 40; turn++) {
        const step = nextActor(fresh)
        if (!step) break
        again.push(step.actorId)
        const actor = fresh.find((candidate) => candidate.id === step.actorId)
        if (actor) consumeTurn(actor)
      }
      expect(again).toEqual(reference)
    }
  })

  it('manipulação de gauge nunca concede um turno fora de ordem', () => {
    // Adiantar a barra é vantagem de fração de turno, não um turno extra imediato.
    const target = unit(0, 10, 0, 0, 80)
    adjustGauge(target, 500)
    expect(target.gauge).toBe(99)

    adjustGauge(target, -500)
    expect(target.gauge).toBe(0)
  })
})
