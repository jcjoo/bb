/**
 * O que a unidade ativa pode fazer agora, e por que não pode o resto.
 *
 * Existe por um motivo específico: a tela oferecia coisas que a engine recusava. Os
 * inimigos continuavam marcados depois de a ação ter sido gasta, e as habilidades sem alvo
 * ao alcance ficavam clicáveis — o clique falhava em silêncio, e o jogo parecia travado.
 *
 * A regra de qual cota paga uma ação vem de `payingQuota`, a **mesma** função que a engine
 * usa para cobrar. Uma segunda cópia dessa regra aqui seria uma tela que promete o que o
 * motor nega, que é exatamente o defeito que este módulo conserta.
 *
 * As duas telas de batalha (hotseat e online) consomem daqui.
 */

import {
  actionBudget,
  effectiveMove,
  type Pos,
  legalAttackTargets,
  legalMoves,
  legalSkillTargets,
  payingQuota,
  remainingActions,
  remainingMove,
  skillReady,
  skillTags,
  type BattleState,
  type SkillDef,
  type UnitState,
} from '@bb/engine'

/** Por que uma ação não está disponível. */
export type Block = 'cooldown' | 'used' | 'no-action' | 'moved' | 'no-target'

/**
 * O que está selecionado no tabuleiro.
 *
 * `target` presente numa habilidade significa que o primeiro clique já aconteceu e a tela
 * espera a **segunda** casa — a direção da Mão que Empurra, o par do Deslocar.
 */
export type Selection =
  | { kind: 'attack' }
  | { kind: 'skill'; skill: SkillDef; target?: Pos }
  | undefined

export interface ActionOption {
  /** `'attack'` para o ataque básico; o id da habilidade para o resto. */
  readonly id: string
  readonly name: string
  readonly description: string
  /** Cota que pagaria a ação. Ausente quando nenhuma serve. */
  readonly payTag?: string
  readonly block?: Block
  /** Texto curto à direita do botão: o custo, ou o motivo de estar fechada. */
  readonly note: string
  readonly ready: boolean
  /**
   * Resolve no clique, sem pedir alvo.
   *
   * Toda habilidade de alvo próprio cai aqui: pedir para clicar na própria casa depois de
   * já ter clicado no nome da habilidade é um passo que não decide nada.
   */
  readonly immediate: boolean
  /** Pede uma segunda casa depois do alvo. */
  readonly needsSecond: boolean
  readonly skill?: SkillDef
}

/** Nome das cotas etiquetadas. A etiqueta crua (`cut`) não diz nada a quem joga. */
export const TAG_NAME: Record<string, string> = {
  '*': 'Ação',
  attack: 'Ataque',
  control: 'Controle',
  cut: 'Corte',
  support: 'Apoio',
}

export function quotaName(tag: string): string {
  return TAG_NAME[tag] ?? tag
}

/** Se a unidade já gastou alguma ação neste turno. */
export function hasActed(unit: UnitState): boolean {
  return Object.values(unit.actionsSpent).some((spent) => spent > 0)
}

/**
 * O movimento fechou porque a unidade agiu, e não porque andou tudo.
 *
 * A distinção é a mensagem: "você já agiu" ensina a regra, "sem movimento" só constata.
 */
export function movementClosedByAction(state: BattleState, unit: UnitState): boolean {
  return hasActed(unit) && remainingMove(state, unit) === 0 && effectiveMove(state, unit) > 0
}

export function canAttackNow(state: BattleState, unit: UnitState): boolean {
  return attackOption(state, unit).ready
}

function attackOption(state: BattleState, unit: UnitState): ActionOption {
  const payTag = payingQuota(remainingActions(state, unit), ['attack'])
  const targets = legalAttackTargets(state, unit).length

  const block: Block | undefined =
    payTag === undefined ? 'no-action' : targets === 0 ? 'no-target' : undefined

  return {
    id: 'attack',
    name: 'Atacar',
    description: `${unit.build.weapon.name} · alcance ${unit.build.range}`,
    ...(payTag !== undefined ? { payTag } : {}),
    ...(block !== undefined ? { block } : {}),
    note: block ? blockNote(block) : `${quotaName(payTag ?? '*')} · alc ${unit.build.range}`,
    ready: block === undefined,
    immediate: false,
    needsSecond: false,
  }
}

function skillOption(state: BattleState, unit: UnitState, skill: SkillDef): ActionOption {
  const cooldown = unit.cooldowns[skill.id] ?? 0
  const spent = skill.oncePerBattle === true && unit.usedOncePerBattle.includes(skill.id)
  const payTag = payingQuota(remainingActions(state, unit), skillTags(skill))
  const blockedByMove = skill.requiresNoMove === true && unit.movedThisTurn
  const targets = skillReady(unit, skill) ? legalSkillTargets(state, unit, skill).length : 1

  const block: Block | undefined = spent
    ? 'used'
    : cooldown > 0
      ? 'cooldown'
      : blockedByMove
        ? 'moved'
        : payTag === undefined
          ? 'no-action'
          : targets === 0
            ? 'no-target'
            : undefined

  const immediate = skill.target?.shape.kind === 'self'
  const cost = quotaName(payTag ?? '*')

  return {
    id: skill.id,
    name: skill.name,
    description: skill.description,
    ...(payTag !== undefined ? { payTag } : {}),
    ...(block !== undefined ? { block } : {}),
    note:
      block === 'cooldown'
        ? `${cooldown} ${cooldown === 1 ? 'turno' : 'turnos'}`
        : block
          ? blockNote(block)
          : immediate
            ? `${cost} · na hora`
            : cost,
    ready: block === undefined,
    immediate,
    needsSecond: skill.target?.secondary !== undefined,
    skill,
  }
}

function blockNote(block: Block): string {
  switch (block) {
    case 'used':
      return 'já usada'
    case 'cooldown':
      return 'em recarga'
    case 'moved':
      return 'já se moveu'
    case 'no-action':
      return 'sem ação'
    case 'no-target':
      return 'sem alvo'
  }
}

/**
 * Todas as ações do turno, na ordem em que a build as concede.
 *
 * Ordem estável de propósito: as fechadas continuam no lugar em vez de irem para o fim da
 * lista. Um botão que muda de posição a cada turno obriga a reler a lista inteira toda vez.
 */
export function turnOptions(state: BattleState, unit: UnitState): ActionOption[] {
  return [
    attackOption(state, unit),
    ...unit.build.actives.map((skill) => skillOption(state, unit, skill)),
  ]
}

/**
 * Não sobrou jogada nenhuma: nem casa para onde ir, nem ação que possa sair.
 *
 * É a condição do encerramento automático do turno, e a razão de ela existir é que a conta
 * anterior — "sobrou cota de ação ou sobrou movimento?" — mede o **orçamento**, não o que dá
 * para fazer com ele. As duas coisas divergem o tempo todo:
 *
 *   - a unidade tem ação de sobra, mas todas as habilidades estão em recarga e não há inimigo
 *     ao alcance do ataque básico;
 *   - a unidade tem movimento de sobra, mas está cercada e nenhuma casa vizinha é livre.
 *
 * Nos dois casos o orçamento diz "ainda pode", a tela não acende nada, e o jogador fica
 * olhando um tabuleiro morto sem saber se travou — até descobrir que precisa clicar em
 * "Encerrar turno" para um turno que já tinha acabado.
 *
 * A checagem reusa `turnOptions` e `legalMoves`, que são exatamente o que a tela desenha. Isso
 * é o ponto: **o turno encerra quando não há nada aceso**, e não segundo uma segunda regra que
 * pode discordar do que está na tela.
 */
export function turnExhausted(state: BattleState, unit: UnitState): boolean {
  if (!unit.alive) return true
  if (legalMoves(state, unit).length > 0) return false
  return !turnOptions(state, unit).some((option) => option.ready)
}

export interface Quota {
  readonly tag: string
  readonly total: number
  readonly left: number
}

/** As cotas do turno, para a régua de recursos. A livre primeiro, depois as etiquetadas. */
export function quotas(state: BattleState, unit: UnitState): Quota[] {
  const total = actionBudget(state, unit)
  const left = remainingActions(state, unit)

  return [...total.entries()]
    .sort(([a], [b]) => (a === '*' ? -1 : b === '*' ? 1 : a.localeCompare(b)))
    .map(([tag, count]) => ({ tag, total: count, left: left.get(tag) ?? 0 }))
}

/**
 * A cota que **cresceu** depois de uma ação.
 *
 * É como a UI descobre que "Como em Cima, Assim Embaixo" acabou de conceder um ataque, ou
 * que o Combo de Corte abriu duas ações de corte. Sem isto, a habilidade concede a ação e o
 * jogador precisa descobrir sozinho que ela existe.
 */
export function grantedQuota(
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
): string | undefined {
  for (const [tag, count] of after) {
    if (tag === '*') continue
    if (count > (before.get(tag) ?? 0)) return tag
  }
  return undefined
}

/** A única habilidade disponível que aquela cota paga, se for uma só. */
function soleSkillFor(state: BattleState, unit: UnitState, tag: string): SkillDef | undefined {
  const matches = unit.build.actives.filter(
    (skill) => skillTags(skill).includes(tag) && skillOption(state, unit, skill).ready,
  )
  return matches.length === 1 ? matches[0] : undefined
}

/**
 * Para onde apontar depois de uma ação que concedeu outra.
 *
 * Ataque extra vira o modo de ataque direto. Uma cota etiquetada só aponta quando há uma
 * única habilidade que a gasta — com duas, escolher pelo jogador seria adivinhar.
 */
export function chainedSelection(
  state: BattleState,
  unit: UnitState,
  granted: string | undefined,
): Selection {
  if (granted === undefined) return undefined
  if (granted === 'attack') return { kind: 'attack' }
  const skill = soleSkillFor(state, unit, granted)
  return skill ? { kind: 'skill', skill } : undefined
}
