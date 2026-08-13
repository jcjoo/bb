/**
 * Animação de combate: arremetida, tranco e número.
 *
 * O modelo é o do Fire Emblem Heroes, reduzido ao que um tabuleiro de DOM/CSS consegue
 * fazer sem virar engine de animação: **quem ataca avança na direção de quem levou**, quem
 * levou treme, e o dano sai escrito na casa dele. O objetivo é explícito — tirar o registro
 * do caminho crítico. Ler `Fulano → Ciclano: 214` numa lista é lento; ver o número subir da
 * cabeça do Ciclano é imediato.
 *
 * Continua **sem fila**: os eventos de um passo são desenhados todos ao mesmo tempo. A razão
 * é a mesma que fez o turno virar aberto — cada passo é aplicado na hora e o jogador decide o
 * próximo olhando o estado *atual*. Uma fila que reproduzisse os eventos em sequência
 * atrasaria a informação em troca de espetáculo.
 *
 * O que ganhou fila foi só a leitura: dois golpes no mesmo alvo saem escalonados por
 * `delay`, senão os números se sobrepõem e nenhum dos dois é legível.
 *
 * As posições saem do estado já aplicado, não dos eventos: um golpe que empurra o alvo anima
 * na casa em que ele parou. Para 400 ms de tranco é o que se quer.
 *
 * Sobre isso tudo veio o **duelo** — o corte de câmera do FEH, com os dois personagens frente
 * a frente e as barras de vida caindo. Ele não substituiu nada: o tabuleiro continua contando
 * a história inteira sozinho, e o duelo é uma leitura por cima, que o jogador pode pular com
 * um clique e desligar de vez pelo rodapé. Essa foi a condição para ele existir. Um corte
 * obrigatório a cada golpe devolveria ao turno aberto exatamente a espera que ele tinha sido
 * desenhado para não ter.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  unitById,
  type BattleEvent,
  type BattleState,
  type DamageKind,
  type Pos,
  type UnitState,
} from '@bb/engine'

import { key } from './Board.js'

/** Duração do tranco e da arremetida. */
export const FX_MS = 400
/** Quanto tempo o número fica na tela. Mais longo que o tranco: é informação, não enfeite. */
export const POP_MS = 1150
/** Quanto tempo o nome da habilidade fica anunciado. */
export const BANNER_MS = 1000
/** Escalonamento entre dois números na mesma casa. */
const POP_STAGGER = 130

/** O que acontece numa casa: uma classe de animação e, para quem ataca, a direção. */
export interface TileFx {
  readonly cls?: string
  /** Direção da arremetida, em casas (−1, 0 ou 1 por eixo). */
  readonly lunge?: { readonly dx: number; readonly dy: number }
}

export type BattleFx = ReadonlyMap<string, TileFx>

export type PopKind = 'dmg' | 'heal' | 'death' | 'shield'

/** Um número (ou marca) flutuando sobre uma casa. */
export interface Pop {
  readonly id: number
  readonly text: string
  readonly kind: PopKind
  readonly delay: number
}

export type BattlePops = ReadonlyMap<string, readonly Pop[]>

/** Quanto mais alto, mais a classe se impõe quando duas caem na mesma casa. */
const PRIORITY: Record<string, number> = {
  'fx-cast': 1,
  'fx-break': 2,
  'fx-heal': 3,
  'fx-lunge': 4,
  'fx-hit': 5,
}

/**
 * Nome de habilidade pelo id, procurado nas builds das unidades em campo.
 *
 * Antes vinha de um índice montado a partir de `CATALOG.paths`, e isso quebrou no momento em
 * que o catálogo de trilhas ficou vazio: um índice de zero trilhas nomeia zero habilidades, e
 * "nenhuma tela mostra id" é regra de produto, não preferência.
 *
 * A build resolvida da unidade é a fonte certa de qualquer forma — é ela que sabe o que a
 * unidade destravou —, e ler dela deixa a camada de FX independente do catálogo global.
 */
function findSkillName(state: BattleState, id: string): string | undefined {
  for (const unit of state.units) {
    for (const skill of unit.build.skills) if (skill.id === id) return skill.name
  }
  return undefined
}

/** Nome de habilidade com o id cru como último recurso. Nenhuma tela mostra id. */
export function skillName(state: BattleState, id: string): string {
  return findSkillName(state, id) ?? id
}

function put(
  out: Map<string, TileFx>,
  pos: Pos | undefined,
  cls: string,
  lunge?: TileFx['lunge'],
): void {
  if (!pos) return
  const at = key(pos)
  const current = out.get(at)
  const currentCls = current?.cls

  const nextCls =
    currentCls !== undefined && (PRIORITY[currentCls] ?? 0) >= (PRIORITY[cls] ?? 0)
      ? currentCls
      : cls
  // A arremetida sobrevive à disputa de classe: quem ataca e leva no mesmo passo (um revide)
  // precisa das duas coisas, e a direção não conflita com o tranco.
  const nextLunge = lunge ?? current?.lunge

  out.set(at, nextLunge ? { cls: nextCls, lunge: nextLunge } : { cls: nextCls })
}

/** Direção normalizada de `from` para `to`. Zero quando as casas coincidem. */
function direction(from: Pos, to: Pos): { dx: number; dy: number } {
  return { dx: Math.sign(to.x - from.x), dy: Math.sign(to.y - from.y) }
}

export interface FxFrame {
  readonly tiles: BattleFx
  readonly pops: BattlePops
  readonly banner?: string
}

/**
 * Traduz os eventos de um passo em animação.
 *
 * `nextId` é um contador externo porque a chave do número precisa mudar a cada passo — sem
 * isso o React reaproveita o nó e a animação CSS não reinicia, e dois golpes seguidos no
 * mesmo alvo mostram um número só.
 */
export function fxFromEvents(
  state: BattleState,
  events: readonly BattleEvent[],
  nextId: () => number,
): FxFrame {
  const tiles = new Map<string, TileFx>()
  const pops = new Map<string, Pop[]>()
  let banner: string | undefined

  const pop = (pos: Pos | undefined, text: string, kind: PopKind): void => {
    if (!pos) return
    const at = key(pos)
    const list = pops.get(at) ?? []
    list.push({ id: nextId(), text, kind, delay: list.length * POP_STAGGER })
    pops.set(at, list)
  }

  for (const event of events) {
    switch (event.type) {
      case 'skill': {
        const caster = unitById(state, event.unitId)
        put(tiles, caster?.pos, 'fx-cast')
        put(tiles, event.target, 'fx-cast')
        const name = skillName(state, event.skillId)
        banner = caster ? `${caster.name} · ${name}` : name
        break
      }
      case 'attack': {
        // A arremetida é o coração da coisa: sem direção, o ataque básico não se distingue
        // de uma habilidade lançada de longe.
        const attacker = unitById(state, event.attackerId)
        const victim = unitById(state, event.targetId)
        if (attacker && victim) {
          put(tiles, attacker.pos, 'fx-lunge', direction(attacker.pos, victim.pos))
        } else {
          put(tiles, attacker?.pos, 'fx-cast')
        }
        break
      }
      case 'damage':
        // O número vem do evento de dano, não do de ataque: é ele que existe uma vez por
        // golpe, então um ataque de dois golpes mostra dois números.
        put(tiles, unitById(state, event.unitId)?.pos, 'fx-hit')
        pop(unitById(state, event.unitId)?.pos, `−${event.amount}`, 'dmg')
        break
      case 'heal':
        put(tiles, unitById(state, event.unitId)?.pos, 'fx-heal')
        pop(unitById(state, event.unitId)?.pos, `+${event.amount}`, 'heal')
        break
      case 'death': {
        const fallen = unitById(state, event.unitId)
        put(tiles, fallen?.pos, 'fx-hit')
        pop(fallen?.pos, '✕', 'death')
        break
      }
      case 'obstacle-damaged':
        put(tiles, event.pos, 'fx-break')
        pop(event.pos, `−${event.amount}`, 'shield')
        break
      case 'terrain':
        put(tiles, event.pos, 'fx-break')
        break
      default:
        break
    }
  }

  return { tiles, pops, ...(banner !== undefined ? { banner } : {}) }
}

// ---------------------------------------------------------------------------
// Duelo: o mesmo passo, contado de perto
//
// O tabuleiro mostra *onde* o golpe aconteceu; o duelo mostra *o que* aconteceu. São os dois
// registros do mesmo evento em escalas diferentes, e o segundo existe porque a casa de 52 px
// não tem espaço para a única coisa que o jogador realmente quer ver quando bate: os dois
// personagens, e quanto de vida sobrou em cada um.
//
// Só passos com **dano entre duas unidades** viram duelo. Cura, buff e habilidade sem alvo
// continuam resolvendo no tabuleiro e só ali — cortar para uma cena a cada regeneração
// transformaria o ritmo do turno aberto em espera, que é exatamente o que este arquivo
// sempre evitou.

export interface DuelSide {
  readonly unitId: number
  readonly name: string
  readonly sprite: string | undefined
  readonly team: number
  /** HP antes do passo. Reconstruído somando o dano ao HP atual, porque o estado já foi aplicado. */
  readonly hpFrom: number
  readonly hpTo: number
  readonly maxHp: number
}

export interface Duel {
  readonly id: number
  readonly attacker: DuelSide
  readonly defender: DuelSide
  /** Um número por golpe, na ordem. Um ataque de dois golpes anima dois impactos. */
  readonly hits: readonly number[]
  readonly kind: DamageKind
  /** Nome da habilidade, quando o dano veio de uma. */
  readonly skill?: string
  readonly lethal: boolean
}

function side(unit: UnitState, taken: number): DuelSide {
  return {
    unitId: unit.id,
    name: unit.name,
    sprite: unit.sprite,
    team: unit.team,
    hpFrom: Math.min(unit.maxHp, unit.hp + taken),
    hpTo: unit.hp,
    maxHp: unit.maxHp,
  }
}

/**
 * Encontra o par protagonista do passo e o descreve.
 *
 * A escolha do par é por **volume de dano**, não por ordem dos eventos: uma habilidade em área
 * que acerta três inimigos tem um alvo que importa mais que os outros, e é ele que merece a
 * cena. Os demais continuam recebendo número na casa, como sempre.
 *
 * Devolve `undefined` quando nada disso se aplica — e aí não há corte nenhum.
 */
export function duelFromEvents(
  state: BattleState,
  events: readonly BattleEvent[],
  id: number,
): Duel | undefined {
  const damage = events.filter((event) => event.type === 'damage')
  if (damage.length === 0) return undefined

  // Dano por (fonte, alvo). Dano sem fonte identificável — veneno de terreno, por exemplo —
  // não tem dois personagens para colocar em cena.
  const byPair = new Map<string, { source: number; target: number; hits: number[]; kind: DamageKind }>()
  for (const event of damage) {
    if (event.sourceId === event.unitId) continue
    const at = `${event.sourceId}>${event.unitId}`
    const found = byPair.get(at) ?? { source: event.sourceId, target: event.unitId, hits: [], kind: event.kind }
    found.hits.push(event.amount)
    byPair.set(at, found)
  }

  let best: { source: number; target: number; hits: number[]; kind: DamageKind } | undefined
  let bestTotal = -1
  for (const pair of byPair.values()) {
    const total = pair.hits.reduce((a, b) => a + b, 0)
    if (total > bestTotal) {
      best = pair
      bestTotal = total
    }
  }
  if (!best) return undefined

  const attacker = unitById(state, best.source)
  const defender = unitById(state, best.target)
  if (!attacker || !defender) return undefined

  // O revide entra na mesma cena: quem atacou e levou de volta no mesmo passo aparece com a
  // própria barra caindo, em vez de o revide virar um segundo corte logo em seguida.
  const counter = damage
    .filter((event) => event.unitId === attacker.id)
    .reduce((sum, event) => sum + event.amount, 0)

  const skillEvent = events.find(
    (event) => event.type === 'skill' && event.unitId === attacker.id,
  )
  const skill =
    skillEvent?.type === 'skill' ? findSkillName(state, skillEvent.skillId) : undefined

  return {
    id,
    attacker: side(attacker, counter),
    defender: side(defender, bestTotal),
    hits: best.hits,
    kind: best.kind,
    ...(skill !== undefined ? { skill } : {}),
    lethal: events.some((event) => event.type === 'death' && event.unitId === defender.id),
  }
}

const NO_TILES: BattleFx = new Map()
const NO_POPS: BattlePops = new Map()

/**
 * Guarda a animação do último passo e a apaga sozinha, em três relógios.
 *
 * São três porque as três coisas têm tempos diferentes de leitura: o tranco é reflexo (400
 * ms), o nome da habilidade é reconhecimento (1 s) e o número é *dado* — precisa durar o
 * suficiente para alguém somar de cabeça quanto falta para o alvo cair.
 */
export function useBattleFx(options?: { readonly duels?: boolean }): {
  fx: BattleFx
  pops: BattlePops
  banner: string | undefined
  /** Passo atual em close-up, ou `undefined` quando não há corte de câmera. */
  duel: Duel | undefined
  clearDuel: () => void
  play: (state: BattleState, events: readonly BattleEvent[]) => void
  /** Escreve uma linha sobre o tabuleiro sem que nenhum evento a tenha causado. */
  announce: (text: string) => void
} {
  const [fx, setFx] = useState<BattleFx>(NO_TILES)
  const [pops, setPops] = useState<BattlePops>(NO_POPS)
  const [banner, setBanner] = useState<string | undefined>(undefined)
  const [duel, setDuel] = useState<Duel | undefined>(undefined)

  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const counter = useRef(0)

  // Ref e não dependência: `play` é passado para dentro de callbacks de turno que não devem
  // ser reconstruídos toda vez que o jogador liga ou desliga a cena.
  const duelsOn = useRef(options?.duels ?? false)
  duelsOn.current = options?.duels ?? false

  const clearDuel = useCallback(() => setDuel(undefined), [])

  const play = useCallback((state: BattleState, events: readonly BattleEvent[]) => {
    if (duelsOn.current) {
      const next = duelFromEvents(state, events, ++counter.current)
      if (next) setDuel(next)
    }

    const frame = fxFromEvents(state, events, () => ++counter.current)
    if (frame.tiles.size === 0 && frame.pops.size === 0 && frame.banner === undefined) return

    for (const timer of timers.current) clearTimeout(timer)
    timers.current = []

    // Zera antes de aplicar para que a mesma classe na mesma casa reinicie a animação —
    // sem isto, dois golpes seguidos no mesmo alvo piscam uma vez só.
    setFx(NO_TILES)
    requestAnimationFrame(() => {
      setFx(frame.tiles)
      setPops(frame.pops)
      setBanner(frame.banner)
    })

    // Os números só saem depois do escalonamento do último da casa mais cheia, senão o
    // terceiro golpe de um combo aparece e desaparece no mesmo quadro.
    const deepest = Math.max(0, ...[...frame.pops.values()].map((list) => list.length - 1))

    timers.current.push(
      setTimeout(() => setFx(NO_TILES), FX_MS),
      setTimeout(() => setBanner(undefined), BANNER_MS),
      setTimeout(() => setPops(NO_POPS), POP_MS + deepest * POP_STAGGER),
    )
  }, [])

  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer)
    },
    [],
  )

  /**
   * O único texto do tabuleiro que não vem de um evento da engine.
   *
   * Existe para o turno pulado automaticamente: um turno que passa sozinho e em silêncio é
   * indistinguível de um turno que não chegou a acontecer, e quem está jogando fica sem saber
   * se a unidade foi ignorada ou se a tela travou. A linha dura o mesmo que o nome de uma
   * habilidade — é reconhecimento, não leitura.
   */
  const announce = useCallback((text: string) => {
    setBanner(text)
    timers.current.push(setTimeout(() => setBanner(undefined), BANNER_MS))
  }, [])

  return { fx, pops, banner, duel, clearDuel, play, announce }
}
