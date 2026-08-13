/**
 * Protocolo WebSocket.
 *
 * O cliente envia **intenções**, nunca resultados (research.md §5.1). O servidor roda a
 * mesma engine, valida, aplica, e devolve a lista de eventos. Como as duas pontas rodam o
 * mesmo código de regras, o cliente pode aplicar os eventos localmente sem risco de
 * divergir.
 *
 * JSON puro: um jogo de turnos troca poucas mensagens pequenas, e a legibilidade em
 * depuração vale mais que os bytes que o MessagePack economizaria.
 */

import type { BattleEvent, MapDef, TurnIntent, UnitSpec } from '@bb/engine'

export type Format = 1 | 2 | 3 | 4 | 5
export type RoomLevel = 50 | 100

// --------------------------------------------------------------- cliente → servidor

export type ClientMessage =
  | {
      readonly type: 'create_room'
      readonly format: Format
      readonly level: RoomLevel
      /** Ids do acervo, na ordem dos slots. O servidor carrega as builds do banco. */
      readonly characterIds: readonly string[]
      /** Sala fechada não aparece na lista: só entra quem recebeu o código. */
      readonly closed?: boolean
    }
  | {
      readonly type: 'join_room'
      readonly code: string
      readonly characterIds: readonly string[]
    }
  | { readonly type: 'leave_room' }
  | { readonly type: 'list_rooms' }
  | { readonly type: 'submit_intent'; readonly intent: TurnIntent }
  | { readonly type: 'resign' }
  | { readonly type: 'ping' }

// --------------------------------------------------------------- servidor → cliente

export type ServerMessage =
  | { readonly type: 'hello'; readonly userId: string; readonly name: string }
  /** Você é o anfitrião desta sala e está esperando alguém entrar. */
  | {
      readonly type: 'room_open'
      readonly code: string
      readonly format: Format
      readonly level: RoomLevel
      readonly closed: boolean
    }
  | { readonly type: 'room_list'; readonly rooms: readonly OpenRoom[] }
  | { readonly type: 'left_room' }
  | {
      readonly type: 'battle_start'
      readonly roomId: string
      /** Índice do time deste jogador: 0 ou 1. */
      readonly team: number
      readonly map: MapDef
      readonly teams: readonly [readonly UnitSpec[], readonly UnitSpec[]]
      readonly opponent: string
      readonly clock: ClockState
    }
  | {
      readonly type: 'events'
      readonly events: readonly BattleEvent[]
      /** Unidade que age agora, ou `undefined` se a batalha acabou. */
      readonly activeUnitId: number | undefined
      readonly clock: ClockState
      /** Quanto sobrou do turno de quem está agindo. Ausente quando ninguém está agindo. */
      readonly budget?: TurnBudget
    }
  | { readonly type: 'clock'; readonly clock: ClockState }
  | {
      readonly type: 'battle_end'
      readonly winner: number | undefined
      readonly reason: 'defeat' | 'timeout' | 'resign' | 'disconnect'
      readonly replayId?: string
    }
  | { readonly type: 'error'; readonly message: string }
  | { readonly type: 'pong' }

/**
 * O gasto do turno em aberto, cru como está no servidor.
 *
 * Vai cru — quanto já foi gasto, não quanto sobra — porque o cliente escreve isto direto na
 * cópia local dele e passa a calcular movimento e alvos legais com a mesma função da engine.
 * Mandar "o que sobra" obrigaria a inverter a conta dos dois lados, e um dos dois erraria.
 */
export interface TurnBudget {
  readonly unitId: number
  readonly moveUsed: number
  readonly actionsSpent: Readonly<Record<string, number>>
  /**
   * Status ativos na unidade, por id.
   *
   * Vem junto porque movimento e cota de ações dependem deles — a Disparada soma movimento,
   * o Combo de Corte soma ações, o Agarrar zera o movimento. O cliente substitui a lista
   * inteira em vez de acompanhar durações por conta própria: contar turno de status nos dois
   * lados é garantir que um dos dois vai errar.
   */
  readonly statuses: readonly string[]
}

/** Uma sala aberta na lista do saguão. Sem as builds: só o suficiente para decidir entrar. */
export interface OpenRoom {
  readonly code: string
  readonly host: string
  readonly format: Format
  readonly level: RoomLevel
  /** Há quanto tempo espera, em segundos. Uma sala parada há muito costuma estar abandonada. */
  readonly waitingSec: number
}

/**
 * Relógio no modelo de xadrez: tempo por turno mais um banco por jogador
 * (research.md §5.3). Vive no servidor; o cliente só desenha o que recebe.
 */
export interface ClockState {
  /** Milissegundos restantes no turno atual. */
  readonly turnRemainingMs: number
  /** Banco restante de cada jogador, indexado por time. */
  readonly bankMs: readonly [number, number]
  readonly turnDeadline: number
}

export const TURN_MS = 45_000
export const BANK_MS = 5 * 60_000

export function parseClientMessage(raw: string): ClientMessage | undefined {
  try {
    const parsed = JSON.parse(raw) as ClientMessage
    if (typeof parsed !== 'object' || parsed === null) return undefined
    if (typeof (parsed as { type?: unknown }).type !== 'string') return undefined
    return parsed
  } catch {
    return undefined
  }
}
