/**
 * A moldura da tela de batalha.
 *
 * A batalha deixou de ser uma aba dentro do app e virou **modo**: enquanto ela está aberta, a
 * barra de navegação some e o combate ocupa a janela inteira. O motivo é de leitura, não de
 * estética — a navbar oferece "Acervo" e "PvP online" como se fossem escolhas disponíveis no
 * meio de um turno, e não são: sair da batalha é uma decisão com peso, e ela precisa estar
 * onde as outras decisões do combate estão, não no cabeçalho do site.
 *
 * A troca é literal: `body.in-battle` apaga a navbar (ver `styles.css`) e o rodapé desta
 * moldura passa a carregar o que ela carregava — as informações da partida e a saída. O
 * gancho é uma classe no `body` em vez de estado no `App` porque as duas telas de combate
 * (hotseat e PvP) montam por caminhos diferentes, e nenhuma delas deveria precisar avisar a
 * raiz de que existe.
 *
 * A tela fica em três faixas fixas: iniciativa em cima, tabuleiro no meio ocupando o que
 * sobra, e o painel de comando embaixo. Nada rola. Um tabuleiro que se move sob o cursor
 * entre um clique e outro é o jeito mais rápido de fazer alguém errar a casa.
 */

import { useEffect } from 'react'

interface ArenaShellProps {
  readonly children: React.ReactNode
}

export function ArenaShell({ children }: ArenaShellProps) {
  useEffect(() => {
    document.body.classList.add('in-battle')
    return () => document.body.classList.remove('in-battle')
  }, [])

  return <div className="arena">{children}</div>
}

/** Um dado da partida no rodapé: rótulo curto em cima, valor embaixo. */
export interface ArenaFact {
  readonly label: string
  readonly value: string
  /** `alert` pinta o valor de vermelho — usado pelo relógio do PvP nos últimos segundos. */
  readonly tone?: 'alert'
}

interface ArenaFooterProps {
  readonly title: string
  readonly facts: readonly ArenaFact[]
  /** Botões: registro, animação, sair. */
  readonly children?: React.ReactNode
}

/**
 * O rodapé que substituiu a navbar.
 *
 * Os números da partida ficam à esquerda e os botões à direita, com a saída sempre no canto —
 * o canto é o lugar de onde não se clica por engano, e é justamente o botão que não pode ser
 * clicado por engano.
 */
export function ArenaFooter({ title, facts, children }: ArenaFooterProps) {
  return (
    <div className="arena-foot">
      <span className="foot-title">{title}</span>

      <div className="foot-facts">
        {facts.map((fact) => (
          <span key={fact.label} className={`fact ${fact.tone ?? ''}`}>
            <i>{fact.label}</i>
            <b className="mono">{fact.value}</b>
          </span>
        ))}
      </div>

      <div className="spacer" />
      <div className="foot-actions">{children}</div>
    </div>
  )
}
