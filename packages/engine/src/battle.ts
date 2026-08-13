/**
 * Loop de batalha: quem age, o que pode fazer, e o que acontece quando faz.
 *
 * Um turno é **uma intenção atômica**: mover (opcional) e depois agir (opcional). Isso é
 * deliberado — vira uma mensagem só no protocolo de rede, e o servidor valida o turno
 * inteiro de uma vez em vez de manter uma máquina de estados intermediária que o cliente
 * poderia dessincronizar (research.md §5.1).
 */

import { MAX_TURNS } from './constants.js'
import { skillTags } from './build.js'
import { resolveAttack } from './combat.js'
import { evaluateCondition } from './conditions.js'
import { executeEffects, applyDamage, applyHeal } from './effects.js'
import type { BattleEvent } from './events.js'
import {
  indexOf,
  isBreakable,
  posOf,
  samePos,
  terrainAt,
  tickTerrain,
  damageObstacle,
} from './grid.js'
import {
  adjacentTiles,
  hasLineOfSight,
  isMelee,
  tilesInLine,
  tilesInRadius,
  tilesInRange,
} from './los.js'
import { consumeTurn, nextActor, type InitiativeUnit } from './initiative.js'
import { computeReachable, pathTo, type MovementContext } from './movement.js'
import {
  canAct,
  effectiveMove,
  effectiveStats,
  ignoresLosBlock,
  livingUnits,
  remainingActions,
  remainingMove,
  unitAt,
  unitById,
  type BattleState,
  type UnitState,
  hasStatus,
} from './state.js'
import type { Pos, SkillDef, TargetSpec } from './types.js'

// ---------------------------------------------------------------------------
// Intenções
// ---------------------------------------------------------------------------

export type TurnAction =
  | { readonly kind: 'attack'; readonly target: Pos }
  | {
      readonly kind: 'skill'
      readonly skillId: string
      readonly target: Pos
      /** A segunda casa, obrigatória quando a habilidade declara `target.secondary`. */
      readonly target2?: Pos
    }
  | { readonly kind: 'wait' }

/** Um passo do turno. Movimento é um passo como qualquer outro, não uma fase à parte. */
export type TurnStep = { readonly kind: 'move'; readonly to: Pos } | TurnAction

export interface TurnIntent {
  readonly unitId: number
  /** Casa de destino. Ausente = não se move. Atalho para um passo `move`. */
  readonly moveTo?: Pos
  /** Uma ação. Conveniência para o caso comum. */
  readonly action?: TurnAction
  /**
   * Várias ações, na ordem. Usado por quem tem ações extras — "Ataque Extra" e "Combo de
   * Corte" do Caminho da Espada.
   *
   * Coexiste com `action` porque a esmagadora maioria dos turnos tem uma ação só, e forçar
   * todo chamador a montar um array tornaria o caso comum mais feio sem ganho nenhum.
   */
  readonly actions?: readonly TurnAction[]
  /**
   * A sequência completa, quando a ordem importa.
   *
   * `moveTo` + `actions` sempre resolvia o movimento primeiro, e isso matava qualquer
   * habilidade que alterasse movimento: a Disparada dava +1 de movimento num turno cujo
   * movimento já tinha acabado de acontecer. Com passos, "andar, disparar, andar mais" é
   * exprimível. Quando presente, ignora `moveTo`/`action`/`actions`.
   */
  readonly steps?: readonly TurnStep[]
  /**
   * `false` mantém o turno aberto: os passos são aplicados e a unidade continua ativa.
   *
   * É o que permite ao cliente mandar um passo de cada vez e receber o estado de volta antes
   * de decidir o próximo — necessário porque o resultado de um passo muda o que é legal no
   * seguinte, e no PvP quem sabe o estado é o servidor. Padrão `true`, para que todo chamador
   * antigo (IA, testes, replays) continue enviando o turno inteiro de uma vez.
   */
  readonly end?: boolean
}

export interface TurnResult {
  readonly events: readonly BattleEvent[]
  readonly errors: readonly string[]
}

// ---------------------------------------------------------------------------
// Início de turno
// ---------------------------------------------------------------------------

export interface TurnStart {
  /** Quem age. `undefined` significa que a batalha acabou. */
  readonly unit: UnitState | undefined
  readonly events: readonly BattleEvent[]
}

/**
 * Avança a iniciativa e prepara o turno da próxima unidade: recarga de habilidades, dano
 * contínuo, expiração de status e de terreno temporário.
 *
 * Devolve os eventos **mesmo quando a batalha acaba** — o `battle-end` é gerado aqui e o
 * chamador precisa dele para o replay e para a transmissão em rede.
 */
export function beginTurn(state: BattleState): TurnStart {
  const events: BattleEvent[] = []
  if (state.phase === 'finished') return { unit: undefined, events }

  // Pular unidades impedidas de agir consome o turno delas, senão um status de atordoamento
  // travaria a batalha inteira.
  for (let attempts = 0; attempts < state.units.length + 1; attempts++) {
    const gauges: InitiativeUnit[] = state.units.map((unit) => ({
      id: unit.id,
      team: unit.team,
      slot: unit.slot,
      gauge: unit.gauge,
      spd: effectiveStats(state, unit).spd,
      alive: unit.alive,
    }))

    const step = nextActor(gauges)
    if (!step) {
      finish(state, events, 'timeout')
      return { unit: undefined, events }
    }

    for (const gauge of gauges) {
      const unit = unitById(state, gauge.id)
      if (unit) unit.gauge = gauge.gauge
    }

    const unit = unitById(state, step.actorId)
    if (!unit) {
      finish(state, events, 'timeout')
      return { unit: undefined, events }
    }

    state.turn += 1
    if (state.turn > MAX_TURNS) {
      finish(state, events, 'timeout')
      return { unit: undefined, events }
    }

    tickUnitTimers(state, unit, events)

    if (!unit.alive) {
      continue
    }

    if (!canAct(state, unit)) {
      consumeTurn(unitAsInitiative(unit))
      unit.gauge = Math.max(0, unit.gauge - 100)
      events.push({ type: 'turn-end', unitId: unit.id })
      if (checkVictory(state, events)) return { unit: undefined, events }
      continue
    }

    state.activeUnitId = unit.id
    unit.movedThisTurn = false
    unit.attackedThisTurn = false
    unit.attackedReactions = 0
    unit.moveUsed = 0
    unit.actionsSpent = {}
    events.push({ type: 'turn-start', unitId: unit.id, turn: state.turn })
    return { unit, events }
  }

  finish(state, events, 'timeout')
  return { unit: undefined, events }
}

function unitAsInitiative(unit: UnitState): InitiativeUnit {
  return {
    id: unit.id,
    team: unit.team,
    slot: unit.slot,
    gauge: unit.gauge,
    spd: 1,
    alive: unit.alive,
  }
}

/** Recarga, status, modificadores temporários e terreno pertencentes a esta unidade. */
function tickUnitTimers(state: BattleState, unit: UnitState, events: BattleEvent[]): void {
  for (const skillId of Object.keys(unit.cooldowns).sort()) {
    const remaining = (unit.cooldowns[skillId] ?? 0) - 1
    if (remaining <= 0) delete unit.cooldowns[skillId]
    else unit.cooldowns[skillId] = remaining
  }

  for (const instance of unit.statuses.slice()) {
    const def = state.catalog.statuses.get(instance.statusId)
    if (def?.damageOverTime) {
      applyDamage(
        state,
        unit,
        def.damageOverTime.flat,
        instance.sourceId,
        def.damageOverTime.kind,
        (event) => events.push(event),
      )
    }
    // A regeneração vem depois do dano contínuo no mesmo tique: quem carrega os dois
    // sobrevive à parcela deste turno, e é o que faz "cura em parcelas" ser resposta a
    // "dano em parcelas" em vez de os dois se anularem na ordem de inserção.
    if (def?.healOverTime && unit.alive) {
      applyHeal(unit, def.healOverTime.flat, instance.sourceId, (event) => events.push(event))
    }
  }

  if (!unit.alive) return

  const expired: string[] = []
  for (const instance of unit.statuses) {
    instance.turnsLeft -= 1
    if (instance.turnsLeft <= 0) expired.push(instance.statusId)
  }
  for (const statusId of expired.sort()) {
    events.push({ type: 'status-expired', unitId: unit.id, statusId })
  }
  unit.statuses = unit.statuses.filter((instance) => instance.turnsLeft > 0)

  for (const mod of unit.statMods) mod.turnsLeft -= 1
  unit.statMods = unit.statMods.filter((mod) => mod.turnsLeft > 0)

  for (const entry of tickTerrain(state.grid, unit.id)) {
    events.push({ type: 'terrain', pos: posOf(state.grid, entry.index), to: entry.to })
  }
}

// ---------------------------------------------------------------------------
// Ações legais
// ---------------------------------------------------------------------------

export function movementContext(state: BattleState, unit: UnitState): MovementContext {
  return {
    grid: state.grid,
    team: unit.team,
    // O que resta, não o total: a unidade pode já ter andado parte do turno.
    move: remainingMove(state, unit),
    ignoreRoughTerrain: unit.build.ignoreRoughTerrain,
    occupantTeam(pos: Pos) {
      return unitAt(state, pos)?.team
    },
  }
}

export function legalMoves(state: BattleState, unit: UnitState): Pos[] {
  const { cost } = computeReachable(movementContext(state, unit), unit.pos)
  const out: Pos[] = []
  for (const index of [...cost.keys()].sort((a, b) => a - b)) {
    const pos = posOf(state.grid, index)
    if (unitAt(state, pos) !== undefined) continue
    out.push(pos)
  }
  return out
}

/** Casas que o ataque básico da unidade pode atingir, a partir de `from`. */
export function legalAttackTargets(state: BattleState, unit: UnitState, from = unit.pos): Pos[] {
  const range = unit.build.range
  const context = {
    grid: state.grid,
    ignoreUnits: ignoresLosBlock(state, unit),
    isOccupied(pos: Pos) {
      return unitAt(state, pos) !== undefined
    },
  }

  return tilesInRange(context, from, range).filter((pos) => {
    const victim = unitAt(state, pos)
    if (victim) return victim.team !== unit.team
    return isBreakable(state.grid, pos)
  })
}

/** Casas válidas para uma habilidade, a partir de `from`. */
export function legalSkillTargets(
  state: BattleState,
  unit: UnitState,
  skill: SkillDef,
  from = unit.pos,
): Pos[] {
  const spec = skill.target
  if (!spec) return [from]

  const candidates = candidateTiles(state, unit, spec, from)
  return candidates.filter((pos) => matchesFilter(state, unit, spec, pos, from))
}

/**
 * Casas válidas para o **segundo** alvo, dado o primeiro.
 *
 * Sempre entre as adjacentes ao primeiro. Duas casas livres pelo tabuleiro inteiro dariam
 * uma UI de dois cliques sem relação visual nenhuma entre eles.
 */
export function legalSecondaryTargets(
  state: BattleState,
  unit: UnitState,
  skill: SkillDef,
  primary: Pos,
): Pos[] {
  const secondary = skill.target?.secondary
  if (!secondary) return []

  const spec: TargetSpec = {
    shape: { kind: 'adjacent' },
    filter: secondary.filter,
    ...(secondary.terrain !== undefined ? { terrain: secondary.terrain } : {}),
    requiresLos: false,
  }
  return adjacentTiles(state.grid, primary).filter((pos) =>
    matchesFilter(state, unit, spec, pos, primary),
  )
}

function candidateTiles(
  state: BattleState,
  unit: UnitState,
  spec: TargetSpec,
  from: Pos,
): Pos[] {
  const context = {
    grid: state.grid,
    ignoreUnits: ignoresLosBlock(state, unit),
    isOccupied(pos: Pos) {
      return unitAt(state, pos) !== undefined
    },
  }

  switch (spec.shape.kind) {
    case 'self':
      return [from]
    case 'adjacent':
      return adjacentTiles(state.grid, from)
    case 'weapon-range':
      return tilesInRange(context, from, unit.build.range)
    case 'line':
      return tilesInLine(context, from, {
        range: spec.shape.range,
        ...(spec.shape.pierce !== undefined ? { pierce: spec.shape.pierce } : {}),
        ...(spec.shape.rangePerObstacle !== undefined
          ? { rangePerObstacle: spec.shape.rangePerObstacle }
          : {}),
      })
    case 'radius':
      return tilesInRadius(state.grid, from, spec.shape.range)
  }
}

function matchesFilter(
  state: BattleState,
  unit: UnitState,
  spec: TargetSpec,
  pos: Pos,
  from: Pos,
): boolean {
  // Uma linha que atravessa obstáculo já resolveu o próprio bloqueio ao ser traçada; passar
  // de novo pela linha de tiro normal desfaria exatamente o que a habilidade compra.
  const shapeHandlesBlocking = spec.shape.kind === 'line' && spec.shape.pierce === true
  const needsLos = spec.requiresLos ?? spec.shape.kind !== 'self'
  if (
    needsLos &&
    !shapeHandlesBlocking &&
    spec.shape.kind !== 'self' &&
    spec.shape.kind !== 'adjacent'
  ) {
    const context = {
      grid: state.grid,
      ignoreUnits: ignoresLosBlock(state, unit),
      isOccupied(candidate: Pos) {
        return unitAt(state, candidate) !== undefined
      },
    }
    if (!hasLineOfSight(context, from, pos)) return false
  }

  const occupant = unitAt(state, pos)

  switch (spec.filter) {
    case 'enemy':
      return occupant !== undefined && occupant.team !== unit.team
    case 'ally':
      return occupant !== undefined && occupant.team === unit.team && occupant.id !== unit.id
    case 'ally-or-self':
      return occupant !== undefined && occupant.team === unit.team
    case 'any-unit':
      return occupant !== undefined
    case 'empty':
      return occupant === undefined && !isBreakable(state.grid, pos)
    case 'breakable':
      return isBreakable(state.grid, pos)
    case 'terrain': {
      if (occupant !== undefined) return false
      const terrain = terrainAt(state.grid, pos)
      if (terrain === undefined) return false
      return spec.terrain === undefined || spec.terrain.includes(terrain)
    }
    case 'any-tile':
      return true
  }
}

export function skillReady(unit: UnitState, skill: SkillDef): boolean {
  if (skill.kind !== 'active') return false
  if ((unit.cooldowns[skill.id] ?? 0) > 0) return false
  if (skill.oncePerBattle === true && unit.usedOncePerBattle.includes(skill.id)) return false
  return true
}

export function availableSkills(unit: UnitState): SkillDef[] {
  return unit.build.actives.filter((skill) => skillReady(unit, skill))
}

// ---------------------------------------------------------------------------
// Aplicação de um turno
// ---------------------------------------------------------------------------

/**
 * Escolhe de que cota sai esta ação, ou `undefined` se não sobrou nenhuma que sirva.
 *
 * Tenta primeiro a cota etiquetada e só depois a livre — gastar a ação livre numa coisa
 * que a etiquetada cobriria desperdiça a mais flexível das duas.
 *
 * Devolve a chave da cota, não `true`: o turno é aberto, e o gasto precisa ficar registrado
 * na unidade para o passo seguinte saber o que ainda resta.
 *
 * Exportada porque a UI precisa da **mesma** resposta antes de oferecer o botão. Uma
 * segunda cópia desta regra no cliente é uma tela que promete o que a engine recusa.
 */
export function payingQuota(
  budget: ReadonlyMap<string, number>,
  tags: readonly string[],
): string | undefined {
  for (const tag of tags) {
    if ((budget.get(tag) ?? 0) > 0) return tag
  }
  return (budget.get('*') ?? 0) > 0 ? '*' : undefined
}

export function applyTurn(state: BattleState, intent: TurnIntent): TurnResult {
  const events: BattleEvent[] = []
  const errors: string[] = []
  const emit = (event: BattleEvent) => events.push(event)

  const unit = unitById(state, intent.unitId)
  if (!unit || !unit.alive) {
    return { events, errors: ['Unidade inválida ou morta.'] }
  }
  if (state.activeUnitId !== unit.id) {
    return { events, errors: ['Não é o turno desta unidade.'] }
  }

  for (const step of stepsOf(intent)) {
    if (!unit.alive) break

    if (step.kind === 'wait') continue

    if (step.kind === 'move') {
      applyMove(state, unit, step.to, emit, errors)
      if (errors.length > 0) break
      continue
    }

    // A cota é recalculada a cada passo de propósito: o Combo de Corte é uma ação que
    // concede outras ações, e um orçamento congelado no início do turno o anularia.
    const used =
      step.kind === 'attack'
        ? undefined
        : unit.build.actives.find((skill) => skill.id === step.skillId)
    const tags = step.kind === 'attack' ? ['attack'] : used ? skillTags(used) : []

    const paid = payingQuota(remainingActions(state, unit), tags)
    if (!paid) {
      errors.push('Sem ações restantes neste turno.')
      break
    }
    unit.actionsSpent[paid] = (unit.actionsSpent[paid] ?? 0) + 1

    const failures = errors.length
    if (step.kind === 'attack') applyBasicAttack(state, unit, step.target, emit, errors)
    else applySkill(state, unit, step.skillId, step.target, step.target2, emit, errors)

    // Agir fecha o movimento que sobrou. Só quando a ação de fato aconteceu: um alvo
    // inválido não deveria custar o turno inteiro.
    if (errors.length === failures && used?.keepsMove !== true) closeMovement(state, unit)
  }

  // Um turno em aberto não avança a iniciativa: quem age continua sendo a mesma unidade, e
  // o próximo passo chega numa chamada nova.
  if (intent.end !== false) {
    applyEndOfTurnPassives(state, unit, emit)
    consumeTurnFor(unit)
    state.actionCount += 1
    state.activeUnitId = undefined
    emit({ type: 'turn-end', unitId: unit.id })
  }

  checkVictory(state, events)
  return { events, errors }
}

/** Normaliza as três formas de escrever um turno numa sequência única de passos. */
function stepsOf(intent: TurnIntent): TurnStep[] {
  if (intent.steps) return [...intent.steps]
  const steps: TurnStep[] = []
  if (intent.moveTo) steps.push({ kind: 'move', to: intent.moveTo })
  for (const action of intent.actions ?? (intent.action ? [intent.action] : [])) steps.push(action)
  return steps
}

/**
 * Anda até `to`, cobrando do movimento que resta.
 *
 * Cobrar do que resta em vez de marcar "já andou" é o que permite andar, usar a Disparada e
 * andar de novo — e é o que impede andar duas vezes o movimento inteiro.
 */
function applyMove(
  state: BattleState,
  unit: UnitState,
  to: Pos,
  emit: (event: BattleEvent) => void,
  errors: string[],
): void {
  if (samePos(to, unit.pos)) return

  const context = movementContext(state, unit)
  const reach = computeReachable(context, unit.pos)
  const index = indexOf(state.grid, to)
  const cost = reach.cost.get(index)

  if (cost === undefined || unitAt(state, to) !== undefined) {
    errors.push('Destino de movimento inválido.')
    return
  }

  const from = { ...unit.pos }
  const path = pathTo(state.grid, reach, from, to)
  unit.pos = { ...to }
  unit.moveUsed += cost
  unit.movedThisTurn = true
  emit({ type: 'move', unitId: unit.id, from, to: unit.pos, path })
}

/**
 * Fecha o movimento restante do turno.
 *
 * Implementado como "gastar tudo o que resta" em vez de um sinalizador porque o modelo já
 * é `movimento efetivo − movimento gasto`, e essa aritmética dá de graça a exceção que a
 * regra precisa: um status que conceda movimento **depois** de a unidade agir volta a abrir
 * um passo, porque aumenta o total sem mexer no gasto. É assim que a Disparada continua
 * valendo alguma coisa num turno que já teve ação.
 *
 * A regra em si é o achado E de `BALANCE.md`: sem ela, bater e sair do alcance é grátis, e
 * distância deixa de ser proteção. Andar antes de agir volta a ser uma decisão.
 */
function closeMovement(state: BattleState, unit: UnitState): void {
  unit.moveUsed = Math.max(unit.moveUsed, effectiveMove(state, unit))
}

/**
 * Passivas que leem o que a unidade fez no turno, resolvidas ao encerrá-lo.
 *
 * Hoje é só `onTurnEndWithoutAttack` — a única coisa no jogo que premia não atacar, e que
 * existe para um caso estreito: a classe corpo a corpo que não conseguiu alcançar um alvo à
 * distância. Ver `docs/classes/README.md`.
 */
function applyEndOfTurnPassives(
  state: BattleState,
  unit: UnitState,
  emit: (event: BattleEvent) => void,
): void {
  if (!unit.alive || unit.attackedThisTurn) return
  for (const skill of unit.build.passives) {
    const grant = skill.passive?.onTurnEndWithoutAttack
    if (!grant) continue
    if (!state.catalog.statuses.has(grant.status)) continue
    if (hasStatus(unit, grant.status)) continue
    unit.statuses.push({ statusId: grant.status, turnsLeft: grant.duration, sourceId: unit.id })
    emit({ type: 'status-applied', unitId: unit.id, statusId: grant.status, duration: grant.duration })
  }
}

function consumeTurnFor(unit: UnitState): void {
  const proxy = unitAsInitiative(unit)
  consumeTurn(proxy)
  unit.gauge = proxy.gauge
}

function applyBasicAttack(
  state: BattleState,
  unit: UnitState,
  target: Pos,
  emit: (event: BattleEvent) => void,
  errors: string[],
): void {
  const legal = legalAttackTargets(state, unit)
  if (!legal.some((pos) => samePos(pos, target))) {
    errors.push('Alvo fora de alcance ou sem linha de tiro.')
    return
  }

  if (isBreakable(state.grid, target)) {
    const stats = effectiveStats(state, unit)
    const amount = Math.floor((stats.atk * unit.build.effectiveRoll) / 100)
    const result = damageObstacle(state.grid, target, amount)
    emit({ type: 'obstacle-damaged', pos: target, amount: result.applied, destroyed: result.destroyed })
    if (result.destroyed) emit({ type: 'terrain', pos: target, to: 'plain' })
    consumeAttackStatuses(state, unit, emit)
    return
  }

  const victim = unitAt(state, target)
  if (!victim || victim.team === unit.team) {
    errors.push('Alvo inválido.')
    return
  }

  const result = resolveAttack(state, unit, victim, { isBasicAttack: true, allowDouble: true })
  unit.attackedThisTurn = true
  emit({
    type: 'attack',
    attackerId: unit.id,
    targetId: victim.id,
    damagePerHit: result.damagePerHit,
    hits: result.hits,
    total: result.total,
    kind: result.kind,
  })

  for (let hit = 0; hit < result.hits && victim.alive; hit++) {
    applyDamage(state, victim, result.damagePerHit, unit.id, result.kind, emit)
  }

  consumeAttackStatuses(state, unit, emit)

  // A ordem daqui até o fim da função é a regra que dá sentido a iniciar: quem ataca aplica
  // as próprias passivas **antes** do revide, então luta contra um alvo já enfraquecido e o
  // revide vem mais fraco. Sem isso, atacar e ser atacado seriam simétricos e a jogada ótima
  // dos dois lados seria esperar.
  applyOnAttack(state, unit, victim, emit)
  reactToBeingAttacked(victim)
  applyCounterattack(state, victim, unit, emit)
}

/** Modificadores que o atacante aplica no alvo depois de bater. Antes do revide, sempre. */
function applyOnAttack(
  state: BattleState,
  attacker: UnitState,
  victim: UnitState,
  emit: (event: BattleEvent) => void,
): void {
  if (!victim.alive) return
  for (const skill of attacker.build.passives) {
    const onAttack = skill.passive?.onAttack
    if (!onAttack) continue
    for (const mod of onAttack.targetMods) {
      if (onAttack.stacks !== true) {
        const existing = victim.statMods.findIndex(
          (instance) => instance.stat === mod.stat && instance.source === skill.id,
        )
        if (existing >= 0) victim.statMods.splice(existing, 1)
      }
      victim.statMods.push({
        stat: mod.stat,
        flat: mod.flat ?? 0,
        pct: mod.pct ?? 0,
        turnsLeft: mod.duration,
        source: skill.id,
      })
    }
    emit({ type: 'skill', unitId: attacker.id, skillId: skill.id, target: victim.pos })
  }
}

/**
 * Reações de quem levou o ataque.
 *
 * O teto por turno não é detalhe: num 5v5 uma unidade de linha de frente é atacada ~3 vezes
 * por rodada, e uma reação que avança recarga sem teto transforma um CD5 em CD1,5 — a
 * habilidade perde o custo sem que nada no texto dela diga isso.
 */
function reactToBeingAttacked(victim: UnitState): void {
  if (!victim.alive) return
  for (const skill of victim.build.passives) {
    const reaction = skill.passive?.onAttacked
    if (!reaction) continue
    const cap = reaction.maxPerTurn
    if (cap !== undefined && victim.attackedReactions >= cap) continue
    victim.attackedReactions++

    const advance = reaction.advanceCooldowns ?? 0
    if (advance <= 0) continue
    for (const id of Object.keys(victim.cooldowns)) {
      const left = victim.cooldowns[id] ?? 0
      if (left <= 0) continue
      victim.cooldowns[id] = Math.max(0, left - advance)
    }
  }
}

/**
 * Revide do defensor.
 *
 * **Universal.** Toda unidade atacada por alguém ao alcance da própria arma revida, sem
 * habilidade, sem custo de ação e independente do que fez no turno anterior. Era uma passiva
 * que poucas builds tinham; virou regra do jogo, e é o que torna posicionamento a decisão
 * central em vez de uma preferência.
 *
 * A vantagem de atacar não é escapar do revide — é **bater primeiro**, com as próprias
 * passivas já aplicadas no alvo.
 *
 * A passiva `counterattack` só existe para ampliar a regra: `anyRange` revida fora do alcance
 * da arma, sob a condição declarada. É a Espada Veloz.
 *
 * Não desencadeia revide do revide: o contra-ataque não é um ataque básico do ponto de vista
 * das regras, é um efeito do ataque original.
 */
function applyCounterattack(
  state: BattleState,
  defender: UnitState,
  attacker: UnitState,
  emit: (event: BattleEvent) => void,
): void {
  if (!defender.alive || !attacker.alive) return
  if (!canCounter(state, defender, attacker)) return

  const result = resolveAttack(state, defender, attacker, { allowDouble: true })
  emit({
    type: 'attack',
    attackerId: defender.id,
    targetId: attacker.id,
    damagePerHit: result.damagePerHit,
    hits: result.hits,
    total: result.total,
    kind: result.kind,
  })
  for (let hit = 0; hit < result.hits && attacker.alive; hit++) {
    applyDamage(state, attacker, result.damagePerHit, defender.id, result.kind, emit)
  }
}

/** Se `defender` alcança `attacker` para revidar — pela arma, ou por uma passiva que amplie. */
export function canCounter(
  state: BattleState,
  defender: UnitState,
  attacker: UnitState,
): boolean {
  const attackRange = isMelee(attacker.build.range) ? 'melee' : 'ranged'
  const context = { state, self: defender, target: attacker, attackRange } as const

  for (const skill of defender.build.passives) {
    const extend = skill.passive?.counterattack
    if (!extend?.anyRange) continue
    if (extend.when && !evaluateCondition(extend.when, context)) continue
    return true
  }

  return legalAttackTargets(state, defender).some((pos) => samePos(pos, attacker.pos))
}

/** Remove status marcados como "próximo ataque" depois que o ataque acontece. */
function consumeAttackStatuses(
  state: BattleState,
  unit: UnitState,
  emit: (event: BattleEvent) => void,
): void {
  const consumed = unit.statuses.filter(
    (instance) => state.catalog.statuses.get(instance.statusId)?.consumeOnAttack === true,
  )
  if (consumed.length === 0) return

  for (const instance of consumed.sort((a, b) => a.statusId.localeCompare(b.statusId))) {
    emit({ type: 'status-expired', unitId: unit.id, statusId: instance.statusId })
  }
  unit.statuses = unit.statuses.filter(
    (instance) => state.catalog.statuses.get(instance.statusId)?.consumeOnAttack !== true,
  )
}

function applySkill(
  state: BattleState,
  unit: UnitState,
  skillId: string,
  target: Pos,
  target2: Pos | undefined,
  emit: (event: BattleEvent) => void,
  errors: string[],
): void {
  const skill = unit.build.actives.find((candidate) => candidate.id === skillId)
  if (!skill) {
    errors.push(`Habilidade indisponível: ${skillId}`)
    return
  }
  if (!skillReady(unit, skill)) {
    errors.push(`Habilidade em recarga: ${skillId}`)
    return
  }
  if (skill.requiresNoMove === true && unit.movedThisTurn) {
    errors.push(`${skill.name} exige não ter se movido neste turno.`)
    return
  }

  const legal = legalSkillTargets(state, unit, skill)
  if (!legal.some((pos) => samePos(pos, target))) {
    errors.push('Alvo inválido para a habilidade.')
    return
  }

  if (skill.target?.secondary) {
    const legalSecond = legalSecondaryTargets(state, unit, skill, target)
    if (!target2 || !legalSecond.some((pos) => samePos(pos, target2))) {
      errors.push(`${skill.name} exige uma segunda casa válida.`)
      return
    }
  }

  // Capturado **antes** dos efeitos: a Aceleração aplica o próprio status, e sem isto ela
  // consumiria a si mesma no instante em que fosse usada.
  const accelerated = unit.statuses.find(
    (instance) => state.catalog.statuses.get(instance.statusId)?.skipNextCooldown === true,
  )

  emit({ type: 'skill', unitId: unit.id, skillId, target })
  unit.skillUses[skillId] = (unit.skillUses[skillId] ?? 0) + 1

  executeEffects(skill.effects ?? [], {
    state,
    actor: unit,
    targetPos: target,
    ...(target2 ? { secondaryPos: target2 } : {}),
    emit,
  })

  const skipsCooldown = accelerated !== undefined && unit.statuses.includes(accelerated)
  if (skipsCooldown) {
    unit.statuses = unit.statuses.filter((instance) => instance !== accelerated)
    emit({ type: 'status-expired', unitId: unit.id, statusId: accelerated.statusId })
  } else if (skill.cooldown !== undefined && skill.cooldown > 0) {
    // +1 porque a recarga decrementa no início do próprio turno da unidade: sem o ajuste,
    // uma habilidade de CD 1 estaria pronta de novo no turno seguinte, o que é CD 0.
    unit.cooldowns[skillId] = skill.cooldown + 1
  }
  if (skill.oncePerBattle === true) unit.usedOncePerBattle.push(skillId)

  applyTagTriggers(unit, skill)
}

/**
 * Gatilhos de passiva por etiqueta — a "Arte da Espada" do Caminho da Espada.
 *
 * Aplicado depois de a habilidade entrar em recarga, então uma habilidade pode reduzir a
 * própria recarga. É intencional: é o que faz o encadeamento de cortes acelerar em vez de
 * apenas não desacelerar.
 */
function applyTagTriggers(unit: UnitState, used: SkillDef): void {
  const tags = used.tags ?? []
  if (tags.length === 0) return

  for (const passive of unit.build.passives) {
    const trigger = passive.passive?.onTagHit
    if (!trigger || !tags.includes(trigger.onTag)) continue

    for (const candidate of unit.build.actives) {
      if (!(candidate.tags ?? []).includes(trigger.reduceTag)) continue
      const remaining = unit.cooldowns[candidate.id]
      if (remaining === undefined) continue
      const next = remaining - trigger.amount
      if (next <= 0) delete unit.cooldowns[candidate.id]
      else unit.cooldowns[candidate.id] = next
    }
  }
}

// ---------------------------------------------------------------------------
// Fim de batalha
// ---------------------------------------------------------------------------

export function checkVictory(state: BattleState, events: BattleEvent[]): boolean {
  if (state.phase === 'finished') return true

  const teamA = livingUnits(state, 0).length
  const teamB = livingUnits(state, 1).length

  if (teamA > 0 && teamB > 0) return false

  const winner = teamA > 0 ? 0 : teamB > 0 ? 1 : undefined
  state.phase = 'finished'
  if (winner !== undefined) state.winner = winner
  events.push({ type: 'battle-end', ...(winner !== undefined ? { winner } : {}), reason: 'defeat' })
  return true
}

function finish(state: BattleState, events: BattleEvent[], reason: 'defeat' | 'timeout'): void {
  if (state.phase === 'finished') return
  state.phase = 'finished'
  events.push({ type: 'battle-end', reason })
}
