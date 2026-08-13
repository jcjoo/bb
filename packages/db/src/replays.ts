/**
 * Replays.
 *
 * Um replay é `{times iniciais, lista de intenções}` — consequência gratuita do
 * determinismo (research.md §5.4). Não guardamos estado por turno nem log de eventos:
 * reproduzir as intenções na engine devolve a partida byte a byte, e uma partida inteira
 * cabe em poucos KB.
 *
 * Isso também significa que um replay antigo só reproduz corretamente se o catálogo e as
 * constantes de balanceamento não mudaram. Ver a nota sobre versionamento no fim do arquivo.
 */

import type { TurnIntent, UnitSpec } from '@bb/engine'

import { parseJson } from './json.js'
import { db } from './pool.js'

export interface ReplayInput {
  readonly mapId: string
  readonly format: number
  readonly level: number
  readonly playerA: string | undefined
  readonly playerB: string | undefined
  readonly winner: number | undefined
  readonly turns: number
  readonly teams: readonly [readonly UnitSpec[], readonly UnitSpec[]]
  readonly intents: readonly TurnIntent[]
}

export interface ReplayRow extends ReplayInput {
  readonly id: string
  readonly createdAt: string
}

export async function saveReplay(input: ReplayInput): Promise<string> {
  const [row] = (await db()`
    INSERT INTO replay (map_id, format, level, player_a, player_b, winner, turns, teams, intents)
    VALUES (
      ${input.mapId}, ${input.format}, ${input.level},
      ${input.playerA ?? null}, ${input.playerB ?? null},
      ${input.winner ?? null}, ${input.turns},
      ${JSON.stringify(input.teams)}::jsonb,
      ${JSON.stringify(input.intents)}::jsonb
    )
    RETURNING id
  `) as { id: string }[]
  if (!row) throw new Error('Falha ao gravar o replay.')
  return row.id
}

type RawReplay = Omit<ReplayRow, 'teams' | 'intents'> & { teams: unknown; intents: unknown }

function hydrate(row: RawReplay): ReplayRow {
  return {
    ...row,
    teams: parseJson<ReplayRow['teams']>(row.teams),
    intents: parseJson<ReplayRow['intents']>(row.intents),
  }
}

export async function listReplays(userId: string, limit = 25): Promise<ReplayRow[]> {
  const rows = (await db()`
    SELECT id, map_id AS "mapId", format, level,
           player_a AS "playerA", player_b AS "playerB",
           winner, turns, teams, intents, created_at AS "createdAt"
    FROM replay
    WHERE player_a = ${userId} OR player_b = ${userId}
    ORDER BY created_at DESC
    LIMIT ${limit}
  `) as RawReplay[]
  return rows.map(hydrate)
}

export async function getReplay(id: string): Promise<ReplayRow | undefined> {
  const rows = (await db()`
    SELECT id, map_id AS "mapId", format, level,
           player_a AS "playerA", player_b AS "playerB",
           winner, turns, teams, intents, created_at AS "createdAt"
    FROM replay WHERE id = ${id}::uuid
  `) as RawReplay[]
  const row = rows[0]
  return row ? hydrate(row) : undefined
}

// Nota de manutenção: quando as constantes de balanceamento ou o catálogo mudarem, replays
// anteriores passam a reproduzir uma partida *diferente* da que aconteceu. A correção é
// gravar a versão do conteúdo junto com o replay e recusar reprodução cruzada — vale fazer
// antes de expor replays ao jogador, não depois.
