/**
 * Estado de batalha e atributos efetivos.
 *
 * `UnitState` é a única coisa mutável da engine. Tudo mais é função pura sobre ele. Essa
 * separação é o que permite ao servidor validar uma jogada rodando exatamente o mesmo
 * código do cliente (research.md §5.1).
 */

import { resolveBuild, type ResolvedBuild } from './build.js'
import { createGrid, manhattan, type GridState } from './grid.js'
import { cloneGrid } from './grid.js'
import {
  STAT_KEYS,
  type BuildSpec,
  type Catalog,
  type CombatModifier,
  type MapDef,
  type Pos,
  type StatKey,
  type Stats,
} from './types.js'

export interface StatusInstance {
  readonly statusId: string
  turnsLeft: number
  /** Quem aplicou. Usado para atribuição de dano contínuo. */
  readonly sourceId: number
}

export interface StatModInstance {
  /**
   * Quem aplicou. Só usado para não empilhar: uma passiva que reaplica o mesmo modificador
   * substitui o próprio em vez de somar mais uma cópia.
   */
  source?: string
  readonly stat: StatKey
  readonly flat: number
  readonly pct: number
  turnsLeft: number
}

export interface UnitState {
  readonly id: number
  readonly team: number
  readonly slot: number
  readonly name: string
  readonly characterId: string
  readonly sprite: string | undefined
  pos: Pos
  hp: number
  readonly maxHp: number
  gauge: number
  alive: boolean
  readonly build: ResolvedBuild
  /** Turnos restantes de recarga, por id de habilidade. */
  cooldowns: Record<string, number>
  usedOncePerBattle: string[]
  /** Se a unidade já se moveu no turno atual. Gate de habilidades como Corte Focado. */
  movedThisTurn: boolean
  /** Se a unidade atacou no turno atual. Gate do Mantendo Posição. */
  attackedThisTurn: boolean
  /** Quantas vezes as reações de `onAttacked` já dispararam neste turno. */
  attackedReactions: number
  /**
   * Movimento já gasto no turno atual.
   *
   * Existe porque o turno é aberto: a unidade pode andar, agir e andar de novo. Sem este
   * contador, "andei 1 de 2" viraria "posso andar 2 de novo", e a Disparada não teria como
   * conceder +1 depois de a pessoa já ter andado.
   */
  moveUsed: number
  /** Ações já gastas no turno, pela cota que pagou cada uma (`'*'` é a cota livre). */
  actionsSpent: Record<string, number>
  statuses: StatusInstance[]
  statMods: StatModInstance[]
  /** Contadores para relatório do simulador. */
  damageDealt: number
  damageTaken: number
  skillUses: Record<string, number>
}

export type BattlePhase = 'active' | 'finished'

export interface BattleState {
  readonly catalog: Catalog
  readonly map: MapDef
  grid: GridState
  units: UnitState[]
  /** Rodadas completas — incrementado quando o turno volta para a primeira unidade. */
  turn: number
  /** Ações resolvidas até agora. Cresce monotonicamente. */
  actionCount: number
  phase: BattlePhase
  winner?: number
  activeUnitId?: number
}

export interface UnitSpec {
  readonly characterId: string
  readonly name: string
  /** Aparência. Dado de apresentação, como o nome — a engine só o repassa. */
  readonly sprite?: string
  readonly build: BuildSpec
}

/**
 * Monta uma batalha. As unidades são criadas em ordem canônica (time, depois slot) e essa
 * ordem é a base de todo desempate posterior.
 */
export function createBattle(
  catalog: Catalog,
  map: MapDef,
  teams: readonly [readonly UnitSpec[], readonly UnitSpec[]],
): BattleState {
  const grid = createGrid(map)
  const units: UnitState[] = []
  let nextId = 0

  for (let team = 0; team < 2; team++) {
    const roster = teams[team] ?? []
    const spawns = map.spawns[team] ?? []

    for (let slot = 0; slot < roster.length; slot++) {
      const spec = roster[slot]
      const spawn = spawns[slot]
      if (!spec) continue
      if (!spawn) {
        throw new Error(
          `Mapa ${map.id} não tem casa inicial para o slot ${slot} do time ${team}.`,
        )
      }

      const build = resolveBuild(spec.build, catalog)
      units.push({
        id: nextId++,
        team,
        slot,
        name: spec.name,
        characterId: spec.characterId,
        sprite: spec.sprite,
        pos: spawn,
        hp: build.stats.hp,
        maxHp: build.stats.hp,
        gauge: 0,
        alive: true,
        build,
        cooldowns: {},
        usedOncePerBattle: [],
        movedThisTurn: false,
      attackedThisTurn: false,
      attackedReactions: 0,
        moveUsed: 0,
        actionsSpent: {},
        statuses: [],
        statMods: [],
        damageDealt: 0,
        damageTaken: 0,
        skillUses: {},
      })
    }
  }

  return {
    catalog,
    map,
    grid,
    units,
    turn: 0,
    actionCount: 0,
    phase: 'active',
  }
}

export function cloneBattle(state: BattleState): BattleState {
  return {
    catalog: state.catalog,
    map: state.map,
    grid: cloneGrid(state.grid),
    units: state.units.map((unit) => ({
      ...unit,
      pos: { ...unit.pos },
      cooldowns: { ...unit.cooldowns },
      // Cópia rasa aqui é obrigatória, não estética: a IA avalia candidatos aplicando
      // turnos num clone, e um `actionsSpent` compartilhado gastaria as ações da unidade
      // real a cada simulação até ela não conseguir mais agir.
      actionsSpent: { ...unit.actionsSpent },
      usedOncePerBattle: unit.usedOncePerBattle.slice(),
      statuses: unit.statuses.map((status) => ({ ...status })),
      statMods: unit.statMods.map((mod) => ({ ...mod })),
      skillUses: { ...unit.skillUses },
    })),
    turn: state.turn,
    actionCount: state.actionCount,
    phase: state.phase,
    ...(state.winner !== undefined ? { winner: state.winner } : {}),
    ...(state.activeUnitId !== undefined ? { activeUnitId: state.activeUnitId } : {}),
  }
}

export function unitById(state: BattleState, id: number): UnitState | undefined {
  return state.units.find((unit) => unit.id === id)
}

export function unitAt(state: BattleState, pos: Pos): UnitState | undefined {
  return state.units.find(
    (unit) => unit.alive && unit.pos.x === pos.x && unit.pos.y === pos.y,
  )
}

export function livingUnits(state: BattleState, team?: number): UnitState[] {
  return state.units.filter((unit) => unit.alive && (team === undefined || unit.team === team))
}

/**
 * Atributos efetivos: build resolvida mais os modificadores temporários ativos.
 *
 * Percentuais são somados entre si e aplicados de uma vez só, igual à fórmula de dano — se
 * fossem multiplicados em cascata, um buff valeria mais em quem já tem buffs, e o jogo
 * deixaria de ser avaliável isoladamente (research.md §3.5).
 */
export function effectiveStats(state: BattleState, unit: UnitState): Stats {
  const stats: Stats = { ...unit.build.stats }
  const pct: Stats = { hp: 0, atk: 0, spatk: 0, def: 0, res: 0, spd: 0 }

  // Auras. Contadas a cada consulta, nunca guardadas em estado: uma unidade que sai de perto
  // devolve o bônus no mesmo instante, e é isso que faz cercar alguém ser uma decisão em vez
  // de uma execução. O custo é recontar; o benefício é não ter um estado que possa divergir
  // do tabuleiro.
  for (const skill of unit.build.passives) {
    const near = skill.passive?.perNearbyUnit
    if (!near) continue
    let enemies = 0
    let allies = 0
    for (const other of state.units) {
      if (!other.alive || other.id === unit.id) continue
      if (manhattan(other.pos, unit.pos) > near.radius) continue
      if (other.team === unit.team) allies++
      else enemies++
    }
    for (const mod of near.perEnemy ?? []) {
      if (mod.flat !== undefined) stats[mod.stat] += mod.flat * enemies
      if (mod.pct !== undefined) pct[mod.stat] += mod.pct * enemies
    }
    for (const mod of near.perAlly ?? []) {
      if (mod.flat !== undefined) stats[mod.stat] += mod.flat * allies
      if (mod.pct !== undefined) pct[mod.stat] += mod.pct * allies
    }
  }

  // Auras concedidas por aliados. Quem carrega a passiva não se beneficia dela — senão
  // "aliados a até 2 casas" seria uma forma cara de escrever "eu mesmo".
  for (const source of state.units) {
    if (!source.alive || source.id === unit.id || source.team !== unit.team) continue
    for (const skill of source.build.passives) {
      const aura = skill.passive?.allyAura
      if (!aura || manhattan(source.pos, unit.pos) > aura.radius) continue
      for (const mod of aura.statMods) {
        if (mod.flat !== undefined) stats[mod.stat] += mod.flat
        if (mod.pct !== undefined) pct[mod.stat] += mod.pct
      }
    }
  }

  for (const mod of unit.statMods) {
    stats[mod.stat] += mod.flat
    pct[mod.stat] += mod.pct
  }

  for (const instance of unit.statuses) {
    const def = state.catalog.statuses.get(instance.statusId)
    for (const mod of def?.statMods ?? []) {
      if (mod.flat !== undefined) stats[mod.stat] += mod.flat
      if (mod.pct !== undefined) pct[mod.stat] += mod.pct
    }
  }

  for (const key of STAT_KEYS) {
    if (pct[key] !== 0) stats[key] = Math.floor((stats[key] * Math.max(0, 100 + pct[key])) / 100)
    if (stats[key] < 0) stats[key] = 0
  }

  return stats
}

/** Todos os modificadores de combate ativos numa unidade: passivas de caminho e status. */
export function combatModifiers(state: BattleState, unit: UnitState): CombatModifier[] {
  const out: CombatModifier[] = []

  for (const skill of unit.build.passives) {
    for (const mod of skill.passive?.combat ?? []) out.push(mod)
  }
  for (const instance of unit.statuses) {
    const def = state.catalog.statuses.get(instance.statusId)
    for (const mod of def?.combat ?? []) out.push(mod)
  }

  return out
}

export function hasStatus(unit: UnitState, statusId: string): boolean {
  return unit.statuses.some((instance) => instance.statusId === statusId)
}

export function canAct(state: BattleState, unit: UnitState): boolean {
  if (!unit.alive) return false
  for (const instance of unit.statuses) {
    const def = state.catalog.statuses.get(instance.statusId)
    if (def?.preventsAction === true) return false
  }
  return true
}

/**
 * Movimento efetivo: o da build mais o que os status somam.
 *
 * Piso em 0, não em 1: "Agarrar" precisa conseguir prender alguém no lugar, e uma unidade
 * presa continua podendo agir — só não anda.
 */
export function effectiveMove(state: BattleState, unit: UnitState): number {
  let move = unit.build.move
  for (const instance of unit.statuses) {
    const def = state.catalog.statuses.get(instance.statusId)
    if (!def) continue
    if (def.preventsMove === true) return 0
    move += def.bonusMove ?? 0
  }
  return Math.max(0, move)
}

/**
 * Quantas ações a unidade tem neste turno, e a que ficam restritas.
 *
 * O padrão é uma ação livre. Passivas e status podem somar ações **etiquetadas** — o
 * "Ataque Extra" concede uma ação que só serve para ataque básico, e o "Combo de Corte"
 * concede duas que só servem para habilidades de corte. Ações irrestritas praticamente não
 * existem, porque uma ação livre a mais é forte demais para o preço de qualquer tier.
 *
 * É recalculado a cada consulta, e não guardado no início do turno, porque o próprio turno
 * pode aumentá-lo: o Combo de Corte é uma ativa que concede duas ações de corte. Congelar o
 * orçamento no começo do turno mataria essa habilidade inteira.
 */
export function actionBudget(state: BattleState, unit: UnitState): Map<string, number> {
  const budget = new Map<string, number>([['*', 1]])

  const add = (grant: { count: number; tag?: string } | undefined) => {
    if (!grant) return
    const key = grant.tag ?? '*'
    budget.set(key, (budget.get(key) ?? 0) + grant.count)
  }

  for (const skill of unit.build.passives) add(skill.passive?.extraActions)
  for (const instance of unit.statuses) {
    add(state.catalog.statuses.get(instance.statusId)?.extraActions)
  }

  return budget
}

/** O que sobrou do orçamento: o total menos o que já foi gasto neste turno. */
export function remainingActions(state: BattleState, unit: UnitState): Map<string, number> {
  const budget = actionBudget(state, unit)
  for (const [key, spent] of Object.entries(unit.actionsSpent)) {
    budget.set(key, Math.max(0, (budget.get(key) ?? 0) - spent))
  }
  return budget
}

/** Movimento que a unidade ainda pode gastar neste turno. */
export function remainingMove(state: BattleState, unit: UnitState): number {
  return Math.max(0, effectiveMove(state, unit) - unit.moveUsed)
}

/** Se os ataques desta unidade ignoram unidades na linha de tiro. */
export function ignoresLosBlock(state: BattleState, unit: UnitState): boolean {
  if (unit.build.ignoreLosBlock) return true
  return unit.statuses.some(
    (instance) => state.catalog.statuses.get(instance.statusId)?.ignoreLosBlock === true,
  )
}
