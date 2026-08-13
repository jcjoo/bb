/**
 * Execução de batalhas headless e coleta de métricas.
 *
 * Como tudo é determinístico, "repetir 1000×" não significa rodar a mesma coisa mil vezes —
 * significa **variar o cenário**: mapa, ordem dos slots, lado do time. A variação vem da
 * situação, nunca de dados (research.md §6.1).
 */

import {
  applyTurn,
  beginTurn,
  createBattle,
  livingUnits,
  MAX_TURNS,
  remainingActions,
  remainingMove,
  type BattleEvent,
  type BuildSpec,
  type Catalog,
  type MapDef,
  type UnitSpec,
} from '@bb/engine'

import { chooseTurn, type AiOptions } from './ai.js'

/**
 * Teto de passos por turno.
 *
 * O orçamento já limita naturalmente, mas um passo que falha sem gastar nada — a IA
 * escolhendo um alvo que a engine recusa — laçaria para sempre. O teto é a rede de proteção;
 * nenhuma build alcança perto disso.
 */
const MAX_STEPS_PER_TURN = 8

export interface BattleOutcome {
  /** 0, 1, ou `undefined` em empate por limite de turnos. */
  readonly winner: number | undefined
  readonly turns: number
  /** Turnos até o primeiro dano entre times. Métrica de desenho de mapa (research.md §3.9). */
  readonly turnsToContact: number | undefined
  readonly survivors: readonly [number, number]
  readonly hpRemaining: readonly [number, number]
  readonly damageByUnit: ReadonlyMap<string, number>
  readonly skillUses: ReadonlyMap<string, number>
  readonly events: number
}

export interface RunOptions extends AiOptions {
  readonly maxTurns?: number
  /** Coleta a lista completa de eventos. Caro; só para depuração e replays. */
  readonly captureEvents?: boolean
}

export interface RunResult extends BattleOutcome {
  readonly log?: readonly BattleEvent[]
}

/** Roda uma batalha até o fim com a IA controlando os dois lados. */
export function runBattle(
  catalog: Catalog,
  map: MapDef,
  teams: readonly [readonly UnitSpec[], readonly UnitSpec[]],
  options: RunOptions = {},
): RunResult {
  const state = createBattle(catalog, map, teams)
  const log: BattleEvent[] = []
  const limit = options.maxTurns ?? MAX_TURNS

  let turns = 0
  let turnsToContact: number | undefined

  while (state.phase === 'active' && turns < limit) {
    const start = beginTurn(state)
    if (options.captureEvents) log.push(...start.events)
    if (!start.unit) break

    // O turno é aberto: a IA joga um passo de cada vez enquanto sobrar orçamento. Sem isto
    // ela usaria uma ação só por turno e o simulador subestimaria todo caminho que concede
    // ações extras — que é justamente o que o balanceamento precisa medir.
    const unit = start.unit
    const events: BattleEvent[] = []

    for (let step = 0; step < MAX_STEPS_PER_TURN; step++) {
      const intent = chooseTurn(state, unit, options)
      const isWait = (intent.action ?? intent.actions?.[0])?.kind === 'wait' && !intent.moveTo
      const last = isWait || step === MAX_STEPS_PER_TURN - 1

      const result = applyTurn(state, { ...intent, end: last })
      events.push(...result.events)
      if (last || !unit.alive || state.phase !== 'active') {
        if (!last) applyTurn(state, { unitId: unit.id, steps: [] })
        break
      }

      const actionsLeft = [...remainingActions(state, unit).values()].reduce((a, b) => a + b, 0)
      if (actionsLeft === 0 && remainingMove(state, unit) === 0) {
        applyTurn(state, { unitId: unit.id, steps: [] })
        break
      }
    }

    if (options.captureEvents) log.push(...events)

    if (turnsToContact === undefined) {
      const hit = events.some((event) => event.type === 'damage' && event.amount > 0)
      if (hit) turnsToContact = turns + 1
    }

    turns++
  }

  const damageByUnit = new Map<string, number>()
  const skillUses = new Map<string, number>()
  for (const unit of state.units) {
    damageByUnit.set(unit.characterId, (damageByUnit.get(unit.characterId) ?? 0) + unit.damageDealt)
    for (const [skillId, count] of Object.entries(unit.skillUses)) {
      skillUses.set(skillId, (skillUses.get(skillId) ?? 0) + count)
    }
  }

  const teamA = livingUnits(state, 0)
  const teamB = livingUnits(state, 1)

  return {
    winner: state.winner,
    turns,
    turnsToContact,
    survivors: [teamA.length, teamB.length],
    hpRemaining: [
      teamA.reduce((sum, unit) => sum + unit.hp, 0),
      teamB.reduce((sum, unit) => sum + unit.hp, 0),
    ],
    damageByUnit,
    skillUses,
    events: log.length,
    ...(options.captureEvents ? { log } : {}),
  }
}

// ---------------------------------------------------------------------------
// Cenários
// ---------------------------------------------------------------------------

export interface Scenario {
  readonly map: MapDef
  readonly teams: readonly [readonly UnitSpec[], readonly UnitSpec[]]
  readonly label: string
}

/**
 * Gera cenários variando mapa, ordem dos slots e lado.
 *
 * A troca de lado é o que torna a taxa de vitória honesta: sem ela, mediria-se também a
 * vantagem do mapa e da posição inicial, não só a da build.
 */
export function buildScenarios(
  maps: readonly MapDef[],
  a: readonly UnitSpec[],
  b: readonly UnitSpec[],
  repeat: number,
): Scenario[] {
  const out: Scenario[] = []
  if (maps.length === 0) return out

  for (let index = 0; index < repeat; index++) {
    const map = maps[index % maps.length]
    if (!map) continue

    const rotation = Math.floor(index / maps.length)
    const teamA = rotate(a, rotation)
    const teamB = rotate(b, rotation)
    const swap = index % 2 === 1

    out.push({
      map,
      teams: swap ? [teamB, teamA] : [teamA, teamB],
      label: `${map.id}#${rotation}${swap ? '-swap' : ''}`,
    })
  }

  return out
}

function rotate<T>(items: readonly T[], by: number): T[] {
  if (items.length === 0) return []
  const offset = ((by % items.length) + items.length) % items.length
  return [...items.slice(offset), ...items.slice(0, offset)]
}

// ---------------------------------------------------------------------------
// Agregação
// ---------------------------------------------------------------------------

export interface MatchupReport {
  readonly battles: number
  /** Vitórias do time A, contando a troca de lados. */
  readonly winsA: number
  readonly winsB: number
  readonly draws: number
  readonly winRateA: number
  readonly avgTurns: number
  readonly avgTurnsToContact: number | undefined
  readonly avgSurvivorsA: number
  readonly avgSurvivorsB: number
  readonly skillUses: ReadonlyMap<string, number>
}

/** Roda um matchup e agrega. `swap` no cenário é compensado ao contar as vitórias. */
export function runMatchup(
  catalog: Catalog,
  scenarios: readonly Scenario[],
  options: RunOptions = {},
): MatchupReport {
  let winsA = 0
  let winsB = 0
  let draws = 0
  let turnSum = 0
  let contactSum = 0
  let contactCount = 0
  let survivorsA = 0
  let survivorsB = 0
  const skillUses = new Map<string, number>()

  for (const scenario of scenarios) {
    const swapped = scenario.label.endsWith('-swap')
    const result = runBattle(catalog, scenario.map, scenario.teams, options)

    const winner = result.winner === undefined ? undefined : swapped ? 1 - result.winner : result.winner
    if (winner === 0) winsA++
    else if (winner === 1) winsB++
    else draws++

    turnSum += result.turns
    if (result.turnsToContact !== undefined) {
      contactSum += result.turnsToContact
      contactCount++
    }

    const [sa, sb] = swapped
      ? [result.survivors[1], result.survivors[0]]
      : [result.survivors[0], result.survivors[1]]
    survivorsA += sa
    survivorsB += sb

    for (const [skillId, count] of result.skillUses) {
      skillUses.set(skillId, (skillUses.get(skillId) ?? 0) + count)
    }
  }

  const battles = scenarios.length || 1
  const decided = winsA + winsB

  return {
    battles: scenarios.length,
    winsA,
    winsB,
    draws,
    winRateA: decided === 0 ? 0.5 : winsA / decided,
    avgTurns: turnSum / battles,
    avgTurnsToContact: contactCount === 0 ? undefined : contactSum / contactCount,
    avgSurvivorsA: survivorsA / battles,
    avgSurvivorsB: survivorsB / battles,
    skillUses,
  }
}

/**
 * Monta um time de `size` unidades: uma da build sob teste e o resto da baseline.
 *
 * É a medição de **contribuição marginal**, e é a única honesta para builds de suporte e
 * defesa. Um time mono de cinco tanques perde 100% das vezes por não conseguir matar
 * ninguém — o que mede a composição, não a build.
 */
export function marginalTeam(
  testedName: string,
  tested: BuildSpec,
  baselineName: string,
  baseline: BuildSpec,
  size: number,
): UnitSpec[] {
  const out: UnitSpec[] = [{ characterId: testedName, name: `${testedName} 1`, build: tested }]
  for (let index = 1; index < size; index++) {
    out.push({ characterId: baselineName, name: `${baselineName} ${index}`, build: baseline })
  }
  return out
}

/** Monta N cópias de uma build como um time, com nomes estáveis. */
export function teamOf(name: string, build: BuildSpec, size: number): UnitSpec[] {
  return Array.from({ length: size }, (_, index) => ({
    characterId: name,
    name: `${name} ${index + 1}`,
    build,
  }))
}
