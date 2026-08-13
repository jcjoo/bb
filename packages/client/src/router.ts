/**
 * Roteamento por hash.
 *
 * O app inteiro vivia num `useState<Tab>`, e a consequência era chata de um jeito específico:
 * **F5 sempre voltava para o acervo.** Um jogador que estava no meio de uma build, apertava
 * recarregar por qualquer motivo e perdia o lugar; um link para "o meu Guerreiro" não existia;
 * o botão de voltar do navegador saía do jogo.
 *
 * Hash e não History API porque o cliente é servido como arquivo estático e não há regra de
 * reescrita no servidor: `/#/build/abc` chega ao `index.html` sozinho, `/build/abc` daria 404.
 * É a escolha que faz o roteamento funcionar em `bun run dev`, no Docker e num `file://`.
 *
 * Sem dependência: o app tem quatro telas e nenhuma delas tem rota aninhada. Um roteador de
 * verdade traria um resolvedor de rotas que este projeto não usaria.
 */

import { useEffect, useState } from 'react'

export type Route =
  | { readonly name: 'roster' }
  | { readonly name: 'build'; readonly characterId: string }
  | { readonly name: 'local' }
  | { readonly name: 'online' }

export const DEFAULT_ROUTE: Route = { name: 'roster' }

/** A rota como texto de hash. É o que vai para a barra de endereço e para um link colado. */
export function routeToHash(route: Route): string {
  switch (route.name) {
    case 'build':
      return `#/personagem/${encodeURIComponent(route.characterId)}`
    case 'local':
      return '#/batalha'
    case 'online':
      return '#/pvp'
    default:
      return '#/acervo'
  }
}

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const [head, tail] = parts

  if (head === 'personagem' && tail) return { name: 'build', characterId: decodeURIComponent(tail) }
  if (head === 'batalha') return { name: 'local' }
  if (head === 'pvp') return { name: 'online' }
  return DEFAULT_ROUTE
}

/**
 * A rota atual, e a função que navega.
 *
 * `navigate` escreve no hash e deixa o evento `hashchange` fechar o ciclo, em vez de mexer no
 * estado direto. É o que faz o botão de voltar do navegador funcionar sem código nenhum: ele
 * dispara o mesmo evento que um clique nosso.
 */
export function useRoute(): [Route, (route: Route) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash))

  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash))
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const navigate = (next: Route) => {
    const hash = routeToHash(next)
    if (window.location.hash === hash) return
    window.location.hash = hash
  }

  return [route, navigate]
}
