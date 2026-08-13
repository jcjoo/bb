/**
 * IA de referência.
 *
 * Com o PvE fora de escopo (research.md §1), a IA existe por causa do **simulador**: sem
 * um agente que jogue de forma consistente, não há como medir se uma build é forte — a
 * medição mediria o jogador, não a build.
 *
 * Duas propriedades importam mais que jogar bem:
 *   1. **Determinismo.** Mesmo estado, mesma jogada. Sem isso, repetir uma simulação não
 *      reproduz nada e o balanceamento vira ruído.
 *   2. **Neutralidade.** A heurística não pode favorecer um arquétipo. Ela avalia posição
 *      por HP e proximidade, não por "isto é um mago" — senão o balanceamento estaria
 *      medindo a opinião da IA sobre cada caminho.
 */

import {
  applyTurn,
  availableSkills,
  cloneBattle,
  legalAttackTargets,
  legalMoves,
  legalSecondaryTargets,
  legalSkillTargets,
  livingUnits,
  manhattan,
  movementContext,
  remainingActions,
  computeReachable,
  indexOf,
  posOf,
  type BattleState,
  type Pos,
  type TurnIntent,
  type UnitState,
} from '@bb/engine'

/** Quantos turnos candidatos passam pela avaliação cara. */
const CANDIDATE_LIMIT = 28

export interface AiOptions {
  /** Peso da agressividade posicional. Maior = fecha distância mais rápido. */
  readonly aggression?: number
}

/**
 * Escolhe o turno da unidade ativa.
 *
 * Estratégia: gera candidatos, faz uma pré-seleção barata, e só então clona o estado para
 * avaliar os finalistas de verdade. A pré-seleção existe porque clonar é o custo dominante
 * e o simulador roda milhares de batalhas.
 */
export function chooseTurn(
  state: BattleState,
  unit: UnitState,
  options: AiOptions = {},
): TurnIntent {
  const candidates = generateCandidates(state, unit)
  if (candidates.length === 0) return { unitId: unit.id, action: { kind: 'wait' } }

  const shortlist = candidates
    .map((candidate) => ({ candidate, prescore: prescore(state, unit, candidate) }))
    .sort((a, b) => {
      if (b.prescore !== a.prescore) return b.prescore - a.prescore
      return compareIntents(a.candidate, b.candidate)
    })
    .slice(0, CANDIDATE_LIMIT)

  let best: TurnIntent | undefined
  let bestScore = -Infinity

  for (const { candidate } of shortlist) {
    const probe = cloneBattle(state)
    probe.activeUnitId = unit.id
    applyTurn(probe, candidate)
    const score = evaluate(probe, unit.team, options.aggression ?? 1)

    if (score > bestScore) {
      bestScore = score
      best = candidate
      continue
    }
    // Empate resolvido pela ordem canônica da intenção: sem isso, a jogada dependeria da
    // ordem de geração e a simulação deixaria de ser reproduzível.
    if (score === bestScore && best !== undefined && compareIntents(candidate, best) < 0) {
      best = candidate
    }
  }

  return best ?? { unitId: unit.id, action: { kind: 'wait' } }
}

// ---------------------------------------------------------------------------
// Geração de candidatos
// ---------------------------------------------------------------------------

function generateCandidates(state: BattleState, unit: UnitState): TurnIntent[] {
  const out: TurnIntent[] = []
  const destinations: (Pos | undefined)[] = [undefined, ...legalMoves(state, unit)]
  const skills = availableSkills(unit)

  // Num turno aberto a IA pode ser chamada de novo depois de já ter agido. Propor ações sem
  // cota gera candidatos que a engine recusa, e a IA passaria o resto do turno tentando.
  const hasAction = [...remainingActions(state, unit).values()].some((count) => count > 0)
  if (!hasAction) {
    for (const moveTo of legalMoves(state, unit)) {
      out.push({ unitId: unit.id, moveTo, action: { kind: 'wait' } })
    }
    out.push({ unitId: unit.id, action: { kind: 'wait' } })
    return out
  }

  for (const moveTo of destinations) {
    const from = moveTo ?? unit.pos

    for (const target of legalAttackTargets(state, unit, from)) {
      out.push({
        unitId: unit.id,
        ...(moveTo ? { moveTo } : {}),
        action: { kind: 'attack', target },
      })
    }

    for (const skill of skills) {
      for (const target of legalSkillTargets(state, unit, skill, from)) {
        // Habilidade de duas casas: cada segunda casa é um candidato distinto, porque a
        // direção *é* a jogada. Sem isto, a IA nunca usaria Mão que Empurra nem Deslocar.
        if (skill.target?.secondary) {
          for (const target2 of legalSecondaryTargets(state, unit, skill, target)) {
            out.push({
              unitId: unit.id,
              ...(moveTo ? { moveTo } : {}),
              action: { kind: 'skill', skillId: skill.id, target, target2 },
            })
          }
          continue
        }

        out.push({
          unitId: unit.id,
          ...(moveTo ? { moveTo } : {}),
          action: { kind: 'skill', skillId: skill.id, target },
        })
      }
    }
  }

  // Reposicionamento puro: sempre uma opção, e a única quando nada está ao alcance.
  for (const moveTo of legalMoves(state, unit)) {
    out.push({ unitId: unit.id, moveTo, action: { kind: 'wait' } })
  }
  out.push({ unitId: unit.id, action: { kind: 'wait' } })

  return out
}

/**
 * Pré-avaliação barata, sem clonar: agir vale mais que esperar, e chegar perto vale mais
 * que ficar longe. Serve só para escolher quem merece a avaliação cara.
 */
function prescore(state: BattleState, unit: UnitState, intent: TurnIntent): number {
  let score = 0
  const kind = intent.action?.kind ?? 'wait'

  if (kind === 'attack') score += 100
  else if (kind === 'skill') score += 90

  const from = intent.moveTo ?? unit.pos
  const enemies = livingUnits(state).filter((other) => other.team !== unit.team)
  if (enemies.length > 0) {
    const nearest = Math.min(...enemies.map((enemy) => manhattan(from, enemy.pos)))
    score -= nearest
  }

  return score
}

// ---------------------------------------------------------------------------
// Avaliação de posição
// ---------------------------------------------------------------------------

const UNIT_ALIVE_VALUE = 1000
const UNIT_HP_VALUE = 600

/**
 * Avalia a posição do ponto de vista de `team`.
 *
 * Vale notar o que **não** está aqui: nenhum termo depende de caminho, arma ou habilidade.
 * A IA só enxerga vida, morte e distância. É essa cegueira que a torna um instrumento de
 * medição em vez de mais uma opinião sobre o balanceamento.
 */
export function evaluate(state: BattleState, team: number, aggression = 1): number {
  let score = 0

  for (const unit of state.units) {
    const sign = unit.team === team ? 1 : -1
    if (!unit.alive) continue
    const hpRatio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0
    score += sign * (UNIT_ALIVE_VALUE + hpRatio * UNIT_HP_VALUE)
  }

  // Termo de aproximação: sem ele, dois times de longo alcance sem linha de tiro ficam
  // parados até o limite de turnos, e a simulação mede paciência em vez de build.
  const mine = livingUnits(state, team)
  const theirs = livingUnits(state).filter((unit) => unit.team !== team)

  if (mine.length > 0 && theirs.length > 0) {
    let distanceSum = 0
    for (const unit of mine) {
      distanceSum += Math.min(...theirs.map((enemy) => manhattan(unit.pos, enemy.pos)))
    }
    score -= (distanceSum / mine.length) * 8 * aggression
  }

  return score
}

// ---------------------------------------------------------------------------
// Ordem canônica de intenções
// ---------------------------------------------------------------------------

const ACTION_ORDER: Record<string, number> = { attack: 0, skill: 1, wait: 2 }

/** Ordem total sobre intenções, usada só para desempate determinístico. */
function compareIntents(a: TurnIntent, b: TurnIntent): number {
  const aKind = a.action?.kind ?? 'wait'
  const bKind = b.action?.kind ?? 'wait'
  const byKind = (ACTION_ORDER[aKind] ?? 9) - (ACTION_ORDER[bKind] ?? 9)
  if (byKind !== 0) return byKind

  if (aKind === 'skill' && bKind === 'skill') {
    const aId = a.action && 'skillId' in a.action ? a.action.skillId : ''
    const bId = b.action && 'skillId' in b.action ? b.action.skillId : ''
    if (aId !== bId) return aId < bId ? -1 : 1
  }

  const aTarget = a.action && 'target' in a.action ? a.action.target : undefined
  const bTarget = b.action && 'target' in b.action ? b.action.target : undefined
  const byTarget = comparePos(aTarget, bTarget)
  if (byTarget !== 0) return byTarget

  // Duas jogadas idênticas exceto pela direção do empurrão são jogadas diferentes: sem este
  // desempate, qual delas ganha dependeria da ordem de geração e a simulação deixaria de ser
  // reproduzível.
  const aSecond = a.action && 'target2' in a.action ? a.action.target2 : undefined
  const bSecond = b.action && 'target2' in b.action ? b.action.target2 : undefined
  const bySecond = comparePos(aSecond, bSecond)
  if (bySecond !== 0) return bySecond

  return comparePos(a.moveTo, b.moveTo)
}

function comparePos(a: Pos | undefined, b: Pos | undefined): number {
  if (a === undefined && b === undefined) return 0
  if (a === undefined) return -1
  if (b === undefined) return 1
  if (a.y !== b.y) return a.y - b.y
  return a.x - b.x
}

export { computeReachable, indexOf, movementContext, posOf }
