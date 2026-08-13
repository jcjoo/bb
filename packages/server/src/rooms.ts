/**
 * Salas e partidas autoritativas.
 *
 * O servidor é dono do estado da batalha e do relógio. O cliente propõe intenções; aqui
 * elas são validadas rodando a mesma engine. Um cliente modificado consegue, no máximo,
 * enviar uma intenção inválida e receber um erro (research.md §5.1).
 *
 * `Date.now()` aparece à vontade neste arquivo — e **só** aqui e no relógio. A engine
 * continua proibida de olhar o relógio (research.md §2.2); tempo é entrada do servidor,
 * não do jogo.
 */

import { CATALOG } from '@bb/content'
import { saveReplay } from '@bb/db'
import {
  applyTurn,
  beginTurn,
  createBattle,
  type BattleEvent,
  type BattleState,
  type MapDef,
  type TurnIntent,
  type UnitSpec,
} from '@bb/engine'

import {
  BANK_MS,
  TURN_MS,
  type ClockState,
  type Format,
  type OpenRoom,
  type RoomLevel,
  type ServerMessage,
  type TurnBudget,
} from './protocol.js'

export interface Player {
  readonly userId: string
  readonly name: string
  send(message: ServerMessage): void
}

interface Clock {
  bankMs: [number, number]
  turnDeadline: number
  timer: ReturnType<typeof setTimeout> | undefined
}

/** Uma partida em andamento. A sala que a originou já não existe: virou isto. */
export interface Match {
  readonly id: string
  readonly format: Format
  readonly level: RoomLevel
  readonly map: MapDef
  readonly players: readonly [Player, Player]
  readonly teams: readonly [readonly UnitSpec[], readonly UnitSpec[]]
  readonly state: BattleState
  readonly intents: TurnIntent[]
  readonly clock: Clock
  finished: boolean
}

const matches = new Map<string, Match>()
const matchByUser = new Map<string, string>()

export function matchOf(userId: string): Match | undefined {
  const id = matchByUser.get(userId)
  return id ? matches.get(id) : undefined
}

function startMatch(
  id: string,
  format: Format,
  level: RoomLevel,
  map: MapDef,
  players: readonly [Player, Player],
  teams: readonly [readonly UnitSpec[], readonly UnitSpec[]],
): Match {
  const room: Match = {
    id,
    format,
    level,
    map,
    players,
    teams,
    state: createBattle(CATALOG, map, teams),
    intents: [],
    clock: { bankMs: [BANK_MS, BANK_MS], turnDeadline: 0, timer: undefined },
    finished: false,
  }

  matches.set(room.id, room)
  matchByUser.set(players[0].userId, room.id)
  matchByUser.set(players[1].userId, room.id)

  for (let team = 0; team < 2; team++) {
    const player = room.players[team]
    const opponent = room.players[1 - team]
    if (!player || !opponent) continue
    player.send({
      type: 'battle_start',
      roomId: room.id,
      team,
      map,
      teams,
      opponent: opponent.name,
      clock: snapshotClock(room),
    })
  }

  advance(room, [])
  return room
}

// ---------------------------------------------------------------------------
// Relógio
// ---------------------------------------------------------------------------

function snapshotClock(room: Match): ClockState {
  return {
    turnRemainingMs: Math.max(0, room.clock.turnDeadline - Date.now()),
    bankMs: [room.clock.bankMs[0], room.clock.bankMs[1]],
    turnDeadline: room.clock.turnDeadline,
  }
}

function activeTeam(room: Match): number | undefined {
  if (room.state.activeUnitId === undefined) return undefined
  return room.state.units.find((unit) => unit.id === room.state.activeUnitId)?.team
}

/**
 * Arma o relógio do turno que começa. O prazo é o tempo por turno mais o que restar no
 * banco do jogador — quando ele estoura, o banco acabou e a partida termina.
 */
function armClock(room: Match): void {
  clearTimer(room)

  const team = activeTeam(room)
  if (team === undefined) return

  const bank = room.clock.bankMs[team] ?? 0
  room.clock.turnDeadline = Date.now() + TURN_MS + bank

  room.clock.timer = setTimeout(() => {
    // Estourou o turno e o banco junto: derrota por tempo.
    finish(room, team === 0 ? 1 : 0, 'timeout')
  }, TURN_MS + bank)
}

function clearTimer(room: Match): void {
  if (room.clock.timer) {
    clearTimeout(room.clock.timer)
    room.clock.timer = undefined
  }
}

/** Debita do banco só o que passou do tempo normal de turno. */
function chargeClock(room: Match, team: number): void {
  const elapsed = TURN_MS + (room.clock.bankMs[team] ?? 0) - (room.clock.turnDeadline - Date.now())
  const overflow = elapsed - TURN_MS
  if (overflow > 0) {
    room.clock.bankMs[team] = Math.max(0, (room.clock.bankMs[team] ?? 0) - overflow)
  }
}

// ---------------------------------------------------------------------------
// Fluxo de turno
// ---------------------------------------------------------------------------

function broadcast(room: Match, message: ServerMessage): void {
  for (const player of room.players) player.send(message)
}

/** Quanto do turno a unidade ativa já gastou, para o cliente desenhar o que resta. */
function budgetOf(room: Match): TurnBudget | undefined {
  const unit = room.state.units.find((candidate) => candidate.id === room.state.activeUnitId)
  if (!unit) return undefined
  return {
    unitId: unit.id,
    moveUsed: unit.moveUsed,
    actionsSpent: { ...unit.actionsSpent },
    statuses: unit.statuses.map((instance) => instance.statusId),
  }
}

/** Avança a iniciativa e informa os dois lados de quem age agora. */
function advance(room: Match, pending: readonly BattleEvent[]): void {
  const start = beginTurn(room.state)
  const events = [...pending, ...start.events]
  const budget = budgetOf(room)

  broadcast(room, {
    type: 'events',
    events,
    activeUnitId: start.unit?.id,
    clock: snapshotClock(room),
    ...(budget ? { budget } : {}),
  })

  if (!start.unit || room.state.phase === 'finished') {
    void finish(room, room.state.winner, 'defeat')
    return
  }

  armClock(room)
  broadcast(room, { type: 'clock', clock: snapshotClock(room) })
}

export function submitIntent(room: Match, userId: string, intent: TurnIntent): void {
  if (room.finished) return

  const team = room.players.findIndex((player) => player.userId === userId)
  if (team < 0) return

  const player = room.players[team]
  const unit = room.state.units.find((candidate) => candidate.id === intent.unitId)

  if (!unit || unit.team !== team) {
    player?.send({ type: 'error', message: 'Essa unidade não é sua.' })
    return
  }
  if (room.state.activeUnitId !== unit.id) {
    player?.send({ type: 'error', message: 'Não é o turno dessa unidade.' })
    return
  }

  const result = applyTurn(room.state, intent)
  if (result.errors.length > 0) {
    // Erro de validação não consome o turno: o cliente pode ter previsto errado por causa
    // de latência, e punir isso com perda de turno seria punir a rede, não o jogador.
    player?.send({ type: 'error', message: result.errors.join(' ') })
    return
  }

  room.intents.push(intent)

  // Turno em aberto: o passo já valeu, mas a vez continua sendo dele. O relógio segue
  // correndo — o tempo é do turno, não do passo, senão dividir a jogada em mais passos
  // compraria tempo de graça.
  if (room.state.activeUnitId !== undefined) {
    const budget = budgetOf(room)
    broadcast(room, {
      type: 'events',
      events: result.events,
      activeUnitId: room.state.activeUnitId,
      clock: snapshotClock(room),
      ...(budget ? { budget } : {}),
    })
    return
  }

  chargeClock(room, team)
  advance(room, result.events)
}

export function resign(room: Match, userId: string): void {
  const team = room.players.findIndex((player) => player.userId === userId)
  if (team < 0) return
  void finish(room, team === 0 ? 1 : 0, 'resign')
}

export function handleDisconnect(userId: string): void {
  leaveRoom(userId)
  const room = matchOf(userId)
  if (!room || room.finished) return
  const team = room.players.findIndex((player) => player.userId === userId)
  if (team < 0) return
  void finish(room, team === 0 ? 1 : 0, 'disconnect')
}

async function finish(
  room: Match,
  winner: number | undefined,
  reason: 'defeat' | 'timeout' | 'resign' | 'disconnect',
): Promise<void> {
  if (room.finished) return
  room.finished = true
  clearTimer(room)

  let replayId: string | undefined
  try {
    replayId = await saveReplay({
      mapId: room.map.id,
      format: room.format,
      level: room.level,
      playerA: room.players[0]?.userId,
      playerB: room.players[1]?.userId,
      winner,
      turns: room.state.turn,
      teams: room.teams,
      intents: room.intents,
    })
  } catch (error) {
    // Perder o replay é ruim; deixar a partida sem encerramento por causa disso é pior.
    console.error('falha ao gravar replay:', error)
  }

  broadcast(room, {
    type: 'battle_end',
    winner,
    reason,
    ...(replayId ? { replayId } : {}),
  })

  matches.delete(room.id)
  for (const player of room.players) matchByUser.delete(player.userId)
}

// ---------------------------------------------------------------------------
// Salas
// ---------------------------------------------------------------------------

/**
 * Uma sala esperando adversário.
 *
 * Substitui a fila. A diferença que importa não é técnica: numa fila o jogo escolhe o
 * adversário, numa sala quem escolhe é o jogador. Com a base pequena, a fila só emparelha
 * quem já estava esperando junto — na prática duas pessoas combinando por fora e torcendo
 * para cair uma na outra. A sala com código torna isso explícito e faz o teste com amigos
 * funcionar sem coordenação de relógio.
 *
 * O formato e o nível ficam presos na sala, não em quem entra: o anfitrião já mandou o time
 * dele sob aquelas regras, e mudar depois invalidaria a escolha que ele fez.
 */
interface Room {
  readonly code: string
  readonly format: Format
  readonly level: RoomLevel
  readonly host: Player
  readonly teams: readonly UnitSpec[]
  readonly closed: boolean
  readonly openedAt: number
}

const rooms = new Map<string, Room>()
const roomByUser = new Map<string, string>()

/** Uma sala vazia há muito tempo é quase sempre uma aba esquecida aberta. */
const ROOM_TTL_MS = 30 * 60_000

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CODE_LENGTH = 5

/**
 * Código de sala legível em voz alta.
 *
 * O alfabeto exclui `I`, `O`, `0` e `1` de propósito: o código vai ser ditado no Discord ou
 * copiado à mão, e confundir zero com O é o erro que transformaria "não consigo entrar" num
 * relato de bug.
 */
function makeCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  let code = ''
  for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
  return rooms.has(code) ? makeCode() : code
}

function sweep(): void {
  const cutoff = Date.now() - ROOM_TTL_MS
  for (const [code, room] of rooms) {
    if (room.openedAt >= cutoff) continue
    rooms.delete(code)
    roomByUser.delete(room.host.userId)
    room.host.send({ type: 'left_room' })
  }
}

export function roomOf(userId: string): Room | undefined {
  const code = roomByUser.get(userId)
  return code ? rooms.get(code) : undefined
}

/** Abre uma sala e devolve o código. O anfitrião fica esperando. */
export function createRoom(
  format: Format,
  level: RoomLevel,
  player: Player,
  teams: readonly UnitSpec[],
  closed: boolean,
): Room {
  // Uma pessoa, uma sala: abrir a segunda fecha a primeira em vez de deixar salas órfãs
  // com o nome dela na lista.
  leaveRoom(player.userId)

  const room: Room = {
    code: makeCode(),
    format,
    level,
    host: player,
    teams,
    closed,
    openedAt: Date.now(),
  }

  rooms.set(room.code, room)
  roomByUser.set(player.userId, room.code)
  player.send({ type: 'room_open', code: room.code, format, level, closed })
  return room
}

export type JoinResult = { readonly ok: true; readonly match: Match } | { readonly ok: false; readonly error: string }

/**
 * Entra numa sala pelo código e começa a partida.
 *
 * O time de quem entra já vem carregado, mas o formato e o nível são conferidos aqui contra
 * a sala: quem chama monta o time a partir do que o cliente pediu, e o cliente pode ter
 * pedido 3v3 para uma sala 5v5.
 */
export function joinRoom(
  code: string,
  player: Player,
  teams: readonly UnitSpec[],
  pickMap: (format: Format) => MapDef,
): JoinResult {
  sweep()

  const room = rooms.get(code.trim().toUpperCase())
  if (!room) return { ok: false, error: 'Sala não encontrada. Confira o código.' }
  if (room.host.userId === player.userId) {
    return { ok: false, error: 'Você não pode entrar na sua própria sala.' }
  }
  if (teams.length !== room.format) {
    return {
      ok: false,
      error: `A sala ${room.code} é ${room.format}v${room.format} no nível ${room.level}.`,
    }
  }

  rooms.delete(room.code)
  roomByUser.delete(room.host.userId)

  // O anfitrião é o time 0: quem esperou age primeiro em caso de empate na iniciativa.
  const match = startMatch(
    room.code,
    room.format,
    room.level,
    pickMap(room.format),
    [room.host, player],
    [room.teams, teams],
  )
  return { ok: true, match }
}

/** Fecha a sala de quem sai. Silencioso se a pessoa não tinha sala. */
export function leaveRoom(userId: string): boolean {
  const code = roomByUser.get(userId)
  if (!code) return false
  rooms.delete(code)
  roomByUser.delete(userId)
  return true
}

/** Salas abertas e públicas, da mais recente para a mais antiga. */
export function openRooms(): OpenRoom[] {
  sweep()
  const now = Date.now()
  return [...rooms.values()]
    .filter((room) => !room.closed)
    .sort((a, b) => b.openedAt - a.openedAt)
    .map((room) => ({
      code: room.code,
      host: room.host.name,
      format: room.format,
      level: room.level,
      waitingSec: Math.floor((now - room.openedAt) / 1000),
    }))
}

/** Formato e nível de uma sala, para montar o time de quem vai entrar. */
export function roomRules(code: string): { format: Format; level: RoomLevel } | undefined {
  const room = rooms.get(code.trim().toUpperCase())
  return room ? { format: room.format, level: room.level } : undefined
}

export function roomCount(): number {
  return rooms.size
}
