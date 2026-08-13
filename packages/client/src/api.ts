/**
 * Cliente da API.
 *
 * Toda leitura e escrita do acervo passa por aqui — não existe mais modo anônimo. O servidor
 * valida cada build antes de gravar e é a única fonte para montar partida; um acervo local
 * paralelo significaria personagens que a validação nunca viu.
 *
 * Isso cobra o preço de exigir cadastro dos testadores. Vale porque o servidor é
 * autoritativo: o que não passou por ele não é uma build do jogo, é um rascunho.
 */

import type { BuildSpec, Level } from '@bb/engine'

export const SERVER_URL =
  (import.meta.env?.VITE_SERVER_URL as string | undefined) ?? 'http://localhost:3000'

export interface ApiUser {
  readonly id: string
  readonly name: string
  readonly email: string
}

export interface ApiCharacter {
  readonly id: string
  readonly name: string
  readonly sprite: string
  readonly versions: Partial<Record<Level, BuildSpec>>
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: readonly string[] = [],
  ) {
    super(message)
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${SERVER_URL}${path}`, {
    // Sem isto o cookie de sessão não viaja, e toda rota autenticada devolve 401 sem
    // explicação óbvia.
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  })

  const text = await response.text()
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : {}

  if (!response.ok) {
    throw new ApiError(
      typeof body.error === 'string' ? body.error : `Erro ${response.status}`,
      response.status,
      Array.isArray(body.details) ? (body.details as string[]) : [],
    )
  }

  return body as T
}

// ---------------------------------------------------------------------------
// Sessão
// ---------------------------------------------------------------------------

export async function fetchMe(): Promise<ApiUser | undefined> {
  try {
    const { user } = await request<{ user: ApiUser | null }>('/api/me')
    return user ?? undefined
  } catch {
    // Servidor fora do ar é indistinguível de sessão ausente daqui; as duas levam à tela de
    // entrada, que é onde o erro de conexão aparece com nome.
    return undefined
  }
}

export async function signUp(name: string, email: string, password: string): Promise<void> {
  await request('/api/auth/sign-up/email', {
    method: 'POST',
    body: JSON.stringify({ name, email, password }),
  })
}

export async function signIn(email: string, password: string): Promise<void> {
  await request('/api/auth/sign-in/email', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function signOut(): Promise<void> {
  await request('/api/auth/sign-out', { method: 'POST', body: '{}' })
}

// ---------------------------------------------------------------------------
// Acervo
// ---------------------------------------------------------------------------

export async function fetchCharacters(): Promise<ApiCharacter[]> {
  const { characters } = await request<{ characters: ApiCharacter[] }>('/api/characters')
  return characters
}

export async function createCharacter(
  name: string,
  versions: Partial<Record<Level, BuildSpec>>,
  sprite?: string,
): Promise<ApiCharacter> {
  const { character } = await request<{ character: ApiCharacter }>('/api/characters', {
    method: 'POST',
    body: JSON.stringify({ name, versions, sprite }),
  })
  return character
}

export async function updateCharacter(
  id: string,
  name: string,
  versions: Partial<Record<Level, BuildSpec>>,
  sprite?: string,
): Promise<ApiCharacter> {
  const { character } = await request<{ character: ApiCharacter }>(`/api/characters/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ name, versions, sprite }),
  })
  return character
}

export async function deleteCharacter(id: string): Promise<void> {
  await request(`/api/characters/${id}`, { method: 'DELETE' })
}

// ---------------------------------------------------------------------------
// WebSocket
// ---------------------------------------------------------------------------

export function socketUrl(): string {
  const url = new URL('/ws', SERVER_URL)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}
