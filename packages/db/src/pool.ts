/**
 * Conexão com o Postgres.
 *
 * Usa o cliente SQL nativo do Bun (`bun:sql`) em vez de `pg`: já vem com pool, prepared
 * statements e interpolação segura por template tagged, e é uma dependência a menos para
 * manter e para o Docker copiar.
 */

import { SQL } from 'bun'

let client: SQL | undefined

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error(
      'DATABASE_URL não definida. Veja .env.example — em desenvolvimento, ' +
        '`docker compose up postgres` já a fornece.',
    )
  }
  return url
}

export function db(): SQL {
  if (!client) client = new SQL({ url: databaseUrl(), max: 10 })
  return client
}

export async function closeDb(): Promise<void> {
  if (!client) return
  await client.close()
  client = undefined
}

/**
 * Espera o banco aceitar conexões.
 *
 * O `depends_on: service_healthy` do compose cobre o caso normal, mas em reinício de
 * container o Postgres pode aceitar TCP antes de aceitar queries. Sem esta espera, o
 * servidor sobe, falha na primeira query e o compose entra em laço de restart.
 */
export async function waitForDb(attempts = 30, delayMs = 500): Promise<void> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await db()`SELECT 1`
      return
    } catch (error) {
      if (attempt === attempts) throw error
      await Bun.sleep(delayMs)
    }
  }
}
