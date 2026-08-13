/**
 * O fim da partida.
 *
 * Antes era uma faixa de texto acima do tabuleiro — "Time Azul venceu." — e o problema não era
 * de tom, era de **função**: uma faixa não fecha nada. A batalha acabava e a tela continuava
 * exatamente igual, com a barra de ações ainda ali oferecendo comandos que já não valiam.
 * Ninguém sabia se tinha acabado ou se tinha travado.
 *
 * O modal fecha. Ele cobre a tela, diz o resultado numa palavra, mostra o que a partida
 * rendeu e oferece as duas únicas coisas que ainda fazem sentido: olhar o campo mais uma vez,
 * ou sair. Fechar o modal deixa o tabuleiro visível e a saída à mão no rodapé — quem quer
 * revisar as posições finais não precisa perdê-las para fechar a janela.
 *
 * O resumo sai de contadores que a engine já mantém por unidade (`damageDealt`), então é a
 * partida contando de si mesma, e não a tela inventando uma métrica.
 */

import type { BattleState } from '@bb/engine'

export type Outcome = 'win' | 'loss' | 'draw'

export interface SummaryRow {
  readonly label: string
  readonly value: string
}

interface VictoryModalProps {
  readonly outcome: Outcome
  readonly title: string
  readonly subtitle?: string
  readonly rows: readonly SummaryRow[]
  /** Fecha o modal e devolve o tabuleiro, sem sair da partida. */
  readonly onReview: () => void
  readonly onExit: () => void
  readonly exitLabel?: string
}

const HEADLINE: Record<Outcome, string> = {
  win: 'Vitória',
  loss: 'Derrota',
  draw: 'Empate',
}

export function VictoryModal({
  outcome,
  title,
  subtitle,
  rows,
  onReview,
  onExit,
  exitLabel = 'Sair da batalha',
}: VictoryModalProps) {
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label={HEADLINE[outcome]}>
      <div className={`victory ${outcome}`}>
        <div className="victory-crest" aria-hidden="true">
          <Crest outcome={outcome} />
        </div>

        <h2 className="victory-headline">{HEADLINE[outcome]}</h2>
        <p className="victory-title">{title}</p>
        {subtitle ? <p className="victory-sub faint">{subtitle}</p> : null}

        <dl className="victory-rows">
          {rows.map((row) => (
            <div key={row.label} className="victory-row">
              <dt>{row.label}</dt>
              <dd className="mono">{row.value}</dd>
            </div>
          ))}
        </dl>

        <div className="victory-actions">
          <button onClick={onReview}>Ver o campo</button>
          <button className="primary" onClick={onExit}>
            {exitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Um brasão por resultado.
 *
 * Louros para a vitória, escudo partido para a derrota, lâminas cruzadas para o empate. É a
 * única coisa decorativa da tela inteira, e ela está aqui porque o fim de uma partida é o
 * único momento em que a interface tem o direito de comemorar.
 */
function Crest({ outcome }: { readonly outcome: Outcome }) {
  if (outcome === 'win') {
    return (
      <svg viewBox="0 0 64 64" width="64" height="64">
        <path
          d="M20 46q-12-8-12-22 8 1 12 6M44 46q12-8 12-22-8 1-12 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M32 8l6.5 13.5L53 23.5 42.5 34l2.5 15L32 42l-13 7 2.5-15L11 23.5l14.5-2z"
          fill="currentColor"
        />
      </svg>
    )
  }

  if (outcome === 'loss') {
    return (
      <svg viewBox="0 0 64 64" width="64" height="64">
        <path d="M32 6 12 13v18q0 15 20 27V6z" fill="currentColor" opacity="0.5" />
        <path d="M32 6l20 7v18q0 15-20 27" fill="none" stroke="currentColor" strokeWidth="3.5" />
        <path d="M32 4v24l-7 8 7 6-5 12" fill="none" stroke="var(--bg-sunken)" strokeWidth="4" />
      </svg>
    )
  }

  return (
    <svg viewBox="0 0 64 64" width="64" height="64">
      <path
        d="M14 12l36 40M50 12L14 52"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="7" fill="currentColor" />
    </svg>
  )
}

// ---------------------------------------------------------------------------

/**
 * O resumo da partida, em três linhas.
 *
 * Três porque é o que se lê sem querer. Turnos diz quanto durou, sobreviventes dizem quão
 * apertado foi, e o maior causador de dano é a única linha que fala de *build* — que é o
 * assunto do jogo.
 */
export function battleSummary(state: BattleState): SummaryRow[] {
  const alive = (team: number) => state.units.filter((unit) => unit.team === team && unit.alive).length

  const top = [...state.units].sort((a, b) => b.damageDealt - a.damageDealt)[0]

  const rows: SummaryRow[] = [
    { label: 'Turnos', value: String(state.turn) },
    { label: 'Sobreviventes', value: `${alive(0)} azul · ${alive(1)} vermelho` },
  ]

  if (top && top.damageDealt > 0) {
    rows.push({ label: 'Mais dano', value: `${top.name} · ${top.damageDealt}` })
  }

  return rows
}
