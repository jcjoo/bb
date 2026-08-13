/**
 * Acervo persistido.
 *
 * O ponto não óbvio deste arquivo: **toda build é validada contra o catálogo antes de ser
 * gravada**. O cliente já valida, mas o cliente é território hostil — a mesma disciplina
 * que faz o servidor de partida ser autoritativo (research.md §5.1) vale para a escrita de
 * personagem. Uma build inválida no banco vira uma exceção no meio de uma partida ranqueada.
 */

import { validateBuild, type BuildSpec, type Catalog, type CharacterDef, type Level } from '@bb/engine'

import { parseJson } from './json.js'
import { migrateBuild as migrate } from './migrate-hook.js'
import { db } from './pool.js'

export interface CharacterRow {
  readonly id: string
  readonly name: string
  readonly sprite: string
  readonly versions: Partial<Record<Level, BuildSpec>>
}

interface RawCharacter {
  id: string
  name: string
  sprite: string
  level: number | null
  /** JSONB — chega como string do driver; ver parseJson. */
  build: unknown
}

export async function listCharacters(userId: string): Promise<CharacterRow[]> {
  const rows = (await db()`
    SELECT c.id, c.name, c.sprite, v.level, v.build
    FROM character c
    LEFT JOIN character_version v ON v.character_id = c.id
    WHERE c.user_id = ${userId}
    ORDER BY c.created_at, v.level
  `) as RawCharacter[]

  const byId = new Map<string, CharacterRow & { versions: Record<number, BuildSpec> }>()
  for (const row of rows) {
    let entry = byId.get(row.id)
    if (!entry) {
      entry = { id: row.id, name: row.name, sprite: row.sprite, versions: {} }
      byId.set(row.id, entry)
    }
    if (row.level !== null && row.build != null) {
      entry.versions[row.level] = migrate(parseJson<BuildSpec>(row.build))
    }
  }

  return [...byId.values()]
}

export interface CharacterInput {
  readonly name: string
  readonly sprite?: string
  readonly versions: Partial<Record<Level, BuildSpec>>
}

/**
 * Sprites conhecidos. Vive aqui, e não no cliente, porque o servidor não confia em nada que
 * venha do navegador — inclusive num id de sprite, que acabaria gravado e devolvido a outros
 * jogadores. Um id desconhecido cai no padrão em vez de ser recusado: aparência errada é um
 * problema menor que impedir alguém de salvar a build.
 */
const SPRITE_IDS = ['warrior', 'knight', 'mage', 'cleric', 'ranger'] as const
const DEFAULT_SPRITE = 'warrior'

function normalizeSprite(sprite: string | undefined): string {
  return SPRITE_IDS.includes(sprite as (typeof SPRITE_IDS)[number]) ? (sprite as string) : DEFAULT_SPRITE
}

export class CharacterError extends Error {
  constructor(
    message: string,
    readonly details: readonly string[] = [],
  ) {
    super(message)
  }
}

function assertValid(versions: Partial<Record<Level, BuildSpec>>, catalog: Catalog): void {
  const levels = Object.keys(versions).map(Number) as Level[]
  if (levels.length === 0) {
    // research.md §4.1: as versões são opcionais individualmente, mas o personagem precisa
    // de pelo menos uma — sem isso ele não pode entrar em sala nenhuma e é lixo no acervo.
    throw new CharacterError('O personagem precisa de pelo menos uma versão (Lv50 ou Lv100).')
  }

  for (const level of levels) {
    const build = versions[level]
    if (!build) continue
    if (build.level !== level) {
      throw new CharacterError(`A versão Lv${level} declara nível ${build.level}.`)
    }
    const errors = validateBuild(build, catalog)
    if (errors.length > 0) throw new CharacterError(`Build Lv${level} inválida.`, errors)
  }
}

export async function createCharacter(
  userId: string,
  input: CharacterInput,
  catalog: Catalog,
): Promise<CharacterRow> {
  const name = input.name.trim()
  if (name.length === 0 || name.length > 40) {
    throw new CharacterError('O nome precisa ter entre 1 e 40 caracteres.')
  }
  const sprite = normalizeSprite(input.sprite)
  assertValid(input.versions, catalog)

  return db().begin(async (tx) => {
    const [row] = (await tx`
      INSERT INTO character (user_id, name, sprite)
      VALUES (${userId}, ${name}, ${sprite}) RETURNING id
    `) as { id: string }[]
    if (!row) throw new CharacterError('Falha ao criar o personagem.')

    for (const [level, build] of Object.entries(input.versions)) {
      if (!build) continue
      await tx`
        INSERT INTO character_version (character_id, level, build)
        VALUES (${row.id}, ${Number(level)}, ${JSON.stringify(build)}::jsonb)
      `
    }

    return { id: row.id, name, sprite, versions: input.versions }
  })
}

export async function updateCharacter(
  userId: string,
  characterId: string,
  input: CharacterInput,
  catalog: Catalog,
): Promise<CharacterRow> {
  const name = input.name.trim()
  if (name.length === 0 || name.length > 40) {
    throw new CharacterError('O nome precisa ter entre 1 e 40 caracteres.')
  }
  const sprite = normalizeSprite(input.sprite)
  assertValid(input.versions, catalog)

  return db().begin(async (tx) => {
    // O `user_id` no WHERE é a autorização: sem ele, qualquer sessão válida poderia editar
    // o personagem de qualquer outra pessoa passando o id certo.
    const updated = (await tx`
      UPDATE character SET name = ${name}, sprite = ${sprite}, updated_at = NOW()
      WHERE id = ${characterId}::uuid AND user_id = ${userId}
      RETURNING id
    `) as { id: string }[]
    if (updated.length === 0) throw new CharacterError('Personagem não encontrado.')

    await tx`DELETE FROM character_version WHERE character_id = ${characterId}::uuid`
    for (const [level, build] of Object.entries(input.versions)) {
      if (!build) continue
      await tx`
        INSERT INTO character_version (character_id, level, build)
        VALUES (${characterId}::uuid, ${Number(level)}, ${JSON.stringify(build)}::jsonb)
      `
    }

    return { id: characterId, name, sprite, versions: input.versions }
  })
}

export async function deleteCharacter(userId: string, characterId: string): Promise<boolean> {
  const rows = (await db()`
    DELETE FROM character WHERE id = ${characterId}::uuid AND user_id = ${userId} RETURNING id
  `) as { id: string }[]
  return rows.length > 0
}

/** Carrega uma versão específica para montar a partida. */
export async function loadVersion(
  userId: string,
  characterId: string,
  level: Level,
): Promise<{ name: string; sprite: string; build: BuildSpec } | undefined> {
  const rows = (await db()`
    SELECT c.name, c.sprite, v.build
    FROM character c
    JOIN character_version v ON v.character_id = c.id
    WHERE c.id = ${characterId}::uuid AND c.user_id = ${userId} AND v.level = ${level}
  `) as { name: string; sprite: string; build: unknown }[]

  const row = rows[0]
  if (!row) return undefined
  return { name: row.name, sprite: row.sprite, build: migrate(parseJson<BuildSpec>(row.build)) }
}

export function toCharacterDef(row: CharacterRow): CharacterDef {
  return { id: row.id, name: row.name, sprite: row.sprite, versions: row.versions }
}
