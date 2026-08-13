/**
 * Preferências de apresentação, guardadas no navegador.
 *
 * Só existe uma por enquanto: o duelo em close-up. Ela é preferência e não constante porque a
 * mesma cena é as duas coisas ao mesmo tempo — na primeira hora de jogo ela ensina o combate,
 * e na centésima ela é um segundo entre um clique e o próximo. Quem chegou lá desliga.
 *
 * O padrão vem de `prefers-reduced-motion`: quem já disse ao sistema que quer menos movimento
 * não deveria precisar dizer de novo aqui. Toda leitura é defendida contra ambiente sem
 * `window` — os componentes de batalha são renderizados nos testes por `renderToStaticMarkup`,
 * e um `localStorage` acessado direto no corpo derrubaria a suíte inteira.
 */

import { useCallback, useState } from 'react'

const KEY = 'bb:duel-cutin'

function prefersLessMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function read(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const stored = window.localStorage.getItem(KEY)
    if (stored === 'on') return true
    if (stored === 'off') return false
  } catch {
    // localStorage bloqueado (navegação privada, política de site): cai no padrão.
  }
  return !prefersLessMotion()
}

/** Liga e desliga o duelo. Devolve o valor atual e o interruptor. */
export function useCutIn(): readonly [boolean, () => void] {
  const [on, setOn] = useState(read)

  const toggle = useCallback(() => {
    setOn((previous) => {
      const next = !previous
      try {
        window.localStorage.setItem(KEY, next ? 'on' : 'off')
      } catch {
        // Sem persistência a preferência vale só nesta sessão, o que é melhor que quebrar.
      }
      return next
    })
  }, [])

  return [on, toggle]
}
