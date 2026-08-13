/**
 * Autenticação — Better Auth sobre Postgres.
 *
 * E-mail e senha apenas: o jogo não tem economia nem itens, então a conta serve para
 * guardar o acervo e o histórico, não para proteger valor. Adicionar OAuth depois é
 * configuração, não refatoração.
 *
 * Ponto importante: a sessão também governa o WebSocket. Sem isso, o servidor seria
 * autoritativo sobre as regras (research.md §5.1) mas anônimo sobre a identidade — qualquer
 * um poderia jogar como qualquer um.
 */

import { betterAuth } from 'better-auth'
import { Pool } from 'pg'

import { databaseUrl } from '@bb/db'

function requireSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret || secret.length < 32) {
    throw new Error(
      'BETTER_AUTH_SECRET ausente ou curta demais (mínimo 32 caracteres). ' +
        'Gere com: openssl rand -base64 32',
    )
  }
  return secret
}

export const baseUrl = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000'

/** Origens autorizadas a enviar cookies de sessão. */
export const trustedOrigins = (process.env.TRUSTED_ORIGINS ?? 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

export const auth = betterAuth({
  // Pool do `pg`: é o que o adapter Kysely do Better Auth reconhece. O resto do projeto
  // usa o cliente SQL nativo do Bun (@bb/db) — são duas conexões ao mesmo banco, uma para
  // a biblioteca de autenticação e outra para as tabelas do jogo.
  database: new Pool({ connectionString: databaseUrl(), max: 5 }),
  secret: requireSecret(),
  baseURL: baseUrl,
  basePath: '/api/auth',
  trustedOrigins,
  emailAndPassword: {
    enabled: true,
    // Sem envio de e-mail configurado, exigir verificação tornaria o cadastro um beco sem
    // saída. Ligar junto com um provedor de e-mail, nunca antes.
    requireEmailVerification: false,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  advanced: {
    // O cliente roda em porta/origem diferente do servidor em desenvolvimento, então o
    // cookie precisa atravessar origens.
    defaultCookieAttributes: {
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    },
  },
})

export interface SessionUser {
  readonly id: string
  readonly name: string
  readonly email: string
}

/**
 * Resolve a sessão a partir dos cabeçalhos da requisição.
 * Devolve `undefined` para anônimo — não lança: várias rotas funcionam sem conta.
 */
export async function currentUser(request: Request): Promise<SessionUser | undefined> {
  try {
    const result = await auth.api.getSession({ headers: request.headers })
    if (!result?.user) return undefined
    return { id: result.user.id, name: result.user.name, email: result.user.email }
  } catch {
    return undefined
  }
}

/** Igual a `currentUser`, mas para rotas que exigem conta. */
export async function requireUser(request: Request): Promise<SessionUser | Response> {
  const user = await currentUser(request)
  if (!user) {
    return Response.json({ error: 'Autenticação necessária.' }, { status: 401 })
  }
  return user
}
