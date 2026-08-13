/**
 * Migrações.
 *
 * Arquivos `NNN_nome.sql` aplicados em ordem, cada um dentro de uma transação, com o que já
 * rodou registrado numa tabela. Deliberadamente pequeno: um projeto com um schema deste
 * tamanho não precisa de uma ferramenta de migração, precisa de ordem e idempotência.
 */

import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { db, waitForDb } from './pool.js'

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url))

async function ensureTable(): Promise<void> {
  await db()`
    CREATE TABLE IF NOT EXISTS schema_migration (
      name       TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
}

export async function migrate(): Promise<string[]> {
  await waitForDb()
  await ensureTable()

  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort()

  const applied = new Set(
    (await db()`SELECT name FROM schema_migration`).map((row: { name: string }) => row.name),
  )

  const ran: string[] = []
  for (const file of files) {
    if (applied.has(file)) continue

    const sql = await Bun.file(join(MIGRATIONS_DIR, file)).text()

    // `.simple()` permite múltiplos statements num comando só, que é o que um arquivo de
    // migração é. Envolvido em transação para que um arquivo falho não deixe schema pela
    // metade e registrado como aplicado.
    await db().begin(async (tx) => {
      await tx.unsafe(sql).simple()
      await tx`INSERT INTO schema_migration (name) VALUES (${file})`
    })

    ran.push(file)
    console.log(`  aplicada: ${file}`)
  }

  return ran
}

if (import.meta.main) {
  const ran = await migrate()
  console.log(ran.length === 0 ? '  nada a aplicar — schema em dia.' : `  ${ran.length} migração(ões).`)
  process.exit(0)
}
