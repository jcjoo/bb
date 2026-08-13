/**
 * Servidor Build Battles.
 *
 * Um único `Bun.serve` atende três coisas: as rotas do Better Auth, a API REST do acervo, e
 * o WebSocket das partidas. Unificar é o que permite a sessão do cookie governar também o
 * WebSocket — o upgrade só acontece para quem tem sessão válida.
 */

import {
  CATALOG,
  CLASSES,
  PRESETS,
  WEAPONS,
  mapsForFormat,
  migrateBuild,
  validateCatalog,
} from '@bb/content'
import {
  CharacterError,
  createCharacter,
  deleteCharacter,
  listCharacters,
  listReplays,
  loadVersion,
  migrate,
  setBuildMigration,
  waitForDb,
  updateCharacter,
} from '@bb/db'
import type { BuildSpec, Level, MapDef, UnitSpec } from '@bb/engine'

import { auth, currentUser, requireUser, trustedOrigins, type SessionUser } from './auth.js'
import { parseClientMessage, type Format, type RoomLevel, type ServerMessage } from './protocol.js'
import {
  createRoom,
  handleDisconnect,
  joinRoom,
  leaveRoom,
  matchOf,
  openRooms,
  resign,
  roomCount,
  roomRules,
  submitIntent,
  type Player,
} from './rooms.js'

const PORT = Number(process.env.PORT ?? 3000)

// ---------------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------------

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') ?? ''
  if (!trustedOrigins.includes(origin)) return {}
  return {
    'Access-Control-Allow-Origin': origin,
    // Cookie de sessão atravessa origens em desenvolvimento (cliente 5173, servidor 3000).
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
  }
}

function json(request: Request, body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders(request) })
}

// ---------------------------------------------------------------------------
// Sessão do WebSocket
// ---------------------------------------------------------------------------

interface SocketData {
  readonly user: SessionUser
}

type Socket = Bun.ServerWebSocket<SocketData>

const sockets = new Map<string, Socket>()

function playerFor(socket: Socket): Player {
  return {
    userId: socket.data.user.id,
    name: socket.data.user.name,
    send(message: ServerMessage) {
      // Uma sessão só pode estar num socket: se o jogador abriu outra aba, o socket antigo
      // já foi substituído e escrever nele seria escrever no vazio.
      const current = sockets.get(socket.data.user.id)
      if (current && current.readyState === WebSocket.OPEN) current.send(JSON.stringify(message))
    },
  }
}

function pickMap(format: Format): MapDef {
  const maps = mapsForFormat(format)
  const chosen = maps[0]
  if (!chosen) throw new Error(`Nenhum mapa suporta o formato ${format}v${format}.`)
  return chosen
}

/** Carrega as builds do acervo. O cliente manda ids; as builds vêm do banco. */
async function loadTeam(
  userId: string,
  characterIds: readonly string[],
  level: Level,
  format: number,
): Promise<UnitSpec[] | string> {
  if (characterIds.length !== format) {
    return `O formato ${format}v${format} exige exatamente ${format} personagens.`
  }

  const out: UnitSpec[] = []
  for (const characterId of characterIds) {
    const found = await loadVersion(userId, characterId, level)
    if (!found) {
      // A separação de versões por nível existe justamente para isto (research.md §4.1):
      // só entra na sala Lv50 quem tem versão Lv50.
      return `Personagem ${characterId} não existe ou não tem versão Lv${level}.`
    }
    out.push({ characterId, name: found.name, sprite: found.sprite, build: found.build })
  }
  return out
}

// ---------------------------------------------------------------------------
// Rotas HTTP
// ---------------------------------------------------------------------------

interface CharacterPayload {
  name?: unknown
  sprite?: unknown
  versions?: unknown
}

function readVersions(payload: CharacterPayload): Partial<Record<Level, BuildSpec>> {
  const raw = payload.versions
  if (typeof raw !== 'object' || raw === null) return {}
  const out: Partial<Record<Level, BuildSpec>> = {}
  for (const level of [50, 100] as Level[]) {
    const build = (raw as Record<string, BuildSpec | undefined>)[String(level)]
    if (build) out[level] = build
  }
  return out
}

async function handleHttp(request: Request, server: Bun.Server<SocketData>): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) })
  }

  // --- WebSocket ------------------------------------------------------------
  if (path === '/ws') {
    const user = await currentUser(request)
    if (!user) return new Response('Autenticação necessária.', { status: 401 })
    if (server.upgrade(request, { data: { user } })) return new Response(null, { status: 101 })
    return new Response('Falha no upgrade.', { status: 400 })
  }

  // --- Better Auth ----------------------------------------------------------
  if (path.startsWith('/api/auth')) {
    const response = await auth.handler(request)
    for (const [key, value] of Object.entries(corsHeaders(request))) {
      response.headers.set(key, value)
    }
    return response
  }

  // --- Saúde e catálogo -----------------------------------------------------
  if (path === '/api/health') {
    return json(request, { ok: true, rooms: roomCount() })
  }

  if (path === '/api/catalog') {
    // O cliente já embute o catálogo no bundle; esta rota existe para ferramentas e para
    // conferir que servidor e cliente estão na mesma versão de conteúdo.
    return json(request, {
      classes: CLASSES.map((entry) => ({
        id: entry.id,
        name: entry.name,
        weapons: entry.weapons,
        skills: entry.skills.length,
      })),
      weapons: WEAPONS.map((entry) => ({ id: entry.id, name: entry.name, kind: entry.kind })),
      presets: PRESETS.map((entry) => ({ id: entry.id, name: entry.name })),
      maps: [...CATALOG.maps.keys()],
    })
  }

  if (path === '/api/me') {
    const user = await currentUser(request)
    return json(request, { user: user ?? null })
  }

  // --- Acervo ---------------------------------------------------------------
  if (path === '/api/characters') {
    const user = await requireUser(request)
    if (user instanceof Response) return user

    if (request.method === 'GET') {
      return json(request, { characters: await listCharacters(user.id) })
    }

    if (request.method === 'POST') {
      const payload = (await request.json()) as CharacterPayload
      try {
        const created = await createCharacter(
          user.id,
          {
            name: String(payload.name ?? ''),
            sprite: typeof payload.sprite === 'string' ? payload.sprite : undefined,
            versions: readVersions(payload),
          },
          CATALOG,
        )
        return json(request, { character: created }, 201)
      } catch (error) {
        if (error instanceof CharacterError) {
          return json(request, { error: error.message, details: error.details }, 400)
        }
        throw error
      }
    }
  }

  const characterMatch = /^\/api\/characters\/([0-9a-f-]{36})$/.exec(path)
  if (characterMatch?.[1]) {
    const user = await requireUser(request)
    if (user instanceof Response) return user
    const characterId = characterMatch[1]

    if (request.method === 'PUT') {
      const payload = (await request.json()) as CharacterPayload
      try {
        const updated = await updateCharacter(
          user.id,
          characterId,
          {
            name: String(payload.name ?? ''),
            sprite: typeof payload.sprite === 'string' ? payload.sprite : undefined,
            versions: readVersions(payload),
          },
          CATALOG,
        )
        return json(request, { character: updated })
      } catch (error) {
        if (error instanceof CharacterError) {
          return json(request, { error: error.message, details: error.details }, 400)
        }
        throw error
      }
    }

    if (request.method === 'DELETE') {
      const removed = await deleteCharacter(user.id, characterId)
      return json(request, { removed }, removed ? 200 : 404)
    }
  }

  if (path === '/api/replays') {
    const user = await requireUser(request)
    if (user instanceof Response) return user
    return json(request, { replays: await listReplays(user.id) })
  }

  return json(request, { error: 'Rota não encontrada.' }, 404)
}

// ---------------------------------------------------------------------------
// Mensagens do WebSocket
// ---------------------------------------------------------------------------

async function handleMessage(socket: Socket, raw: string): Promise<void> {
  const message = parseClientMessage(raw)
  const player = playerFor(socket)

  if (!message) {
    player.send({ type: 'error', message: 'Mensagem inválida.' })
    return
  }

  switch (message.type) {
    case 'ping':
      player.send({ type: 'pong' })
      return

    case 'list_rooms':
      player.send({ type: 'room_list', rooms: openRooms() })
      return

    case 'create_room': {
      if (matchOf(socket.data.user.id)) {
        player.send({ type: 'error', message: 'Você já está numa partida.' })
        return
      }
      const teams = await loadTeam(
        socket.data.user.id,
        message.characterIds,
        message.level as Level,
        message.format,
      )
      if (typeof teams === 'string') {
        player.send({ type: 'error', message: teams })
        return
      }
      createRoom(message.format, message.level as RoomLevel, player, teams, message.closed === true)
      return
    }

    case 'join_room': {
      if (matchOf(socket.data.user.id)) {
        player.send({ type: 'error', message: 'Você já está numa partida.' })
        return
      }
      // O formato e o nível vêm da sala, não do cliente: é a sala que define as regras, e
      // quem entra aceita as que já estavam lá.
      const rules = roomRules(message.code)
      if (!rules) {
        player.send({ type: 'error', message: 'Sala não encontrada. Confira o código.' })
        return
      }
      const teams = await loadTeam(
        socket.data.user.id,
        message.characterIds,
        rules.level as Level,
        rules.format,
      )
      if (typeof teams === 'string') {
        player.send({ type: 'error', message: teams })
        return
      }
      // Entrar numa sala abandona a sua, senão ela ficaria órfã na lista com você já em jogo.
      leaveRoom(socket.data.user.id)
      const result = joinRoom(message.code, player, teams, pickMap)
      if (!result.ok) player.send({ type: 'error', message: result.error })
      return
    }

    case 'leave_room':
      leaveRoom(socket.data.user.id)
      player.send({ type: 'left_room' })
      return

    case 'submit_intent': {
      const room = matchOf(socket.data.user.id)
      if (!room) {
        player.send({ type: 'error', message: 'Você não está numa partida.' })
        return
      }
      submitIntent(room, socket.data.user.id, message.intent)
      return
    }

    case 'resign': {
      const room = matchOf(socket.data.user.id)
      if (room) resign(room, socket.data.user.id)
      return
    }
  }
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

const catalogErrors = validateCatalog()
if (catalogErrors.length > 0) {
  console.error('Catálogo inválido — o servidor não sobe com conteúdo quebrado:')
  for (const error of catalogErrors) console.error(`  - ${error}`)
  process.exit(1)
}

// A camada de dados não conhece o catálogo; o servidor conhece. Registrar a conversão
// aqui é o que faz builds antigas serem lidas em vez de derrubarem a partida.
setBuildMigration(migrateBuild)

await waitForDb()
if (process.env.AUTO_MIGRATE !== 'false') await migrate()

const server = Bun.serve<SocketData, never>({
  port: PORT,
  idleTimeout: 120,

  async fetch(request, srv) {
    try {
      return await handleHttp(request, srv)
    } catch (error) {
      console.error('erro não tratado:', error)
      return json(request, { error: 'Erro interno.' }, 500)
    }
  },

  websocket: {
    open(socket) {
      const previous = sockets.get(socket.data.user.id)
      // Uma sessão, um socket. Reabrir a aba substitui a conexão anterior em vez de criar
      // duas identidades para o mesmo jogador — o que faria a fila parear alguém consigo.
      if (previous && previous !== socket) previous.close(4000, 'Sessão aberta em outro lugar.')
      sockets.set(socket.data.user.id, socket)

      socket.send(
        JSON.stringify({
          type: 'hello',
          userId: socket.data.user.id,
          name: socket.data.user.name,
        } satisfies ServerMessage),
      )
    },

    async message(socket, raw) {
      try {
        await handleMessage(socket, typeof raw === 'string' ? raw : raw.toString())
      } catch (error) {
        console.error('erro ao tratar mensagem:', error)
        socket.send(JSON.stringify({ type: 'error', message: 'Erro interno.' } satisfies ServerMessage))
      }
    },

    close(socket) {
      if (sockets.get(socket.data.user.id) === socket) {
        sockets.delete(socket.data.user.id)
        handleDisconnect(socket.data.user.id)
      }
    },
  },
})

console.log(`Build Battles — servidor em http://localhost:${server.port}`)
console.log(`  origens confiáveis: ${trustedOrigins.join(', ')}`)
