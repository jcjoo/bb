/**
 * Status na tela: indicadores no tabuleiro e lista legível.
 *
 * Até agora, saber que uma unidade estava enraizada ou abençoada exigia passar o mouse na
 * casa e ler um `title` com o **id cru** do status (`wheel-crown (2)`). Isso é o pior dos dois
 * mundos: a informação existe, é decisiva para a jogada, e está escrita numa linguagem que é
 * do código, não do jogador.
 *
 * Aqui ela vira duas coisas com papéis diferentes:
 *
 *   - **pontos** no ficha da unidade, para saber *que existe algo* sem parar o olho;
 *   - **lista**, no menu de contexto e na barra de turno, para saber *o quê* — nome, efeito e
 *     quantos turnos faltam.
 *
 * A cor é a única codificação: verde é bom para quem carrega, vermelho é ruim. `kind` vem do
 * catálogo (`StatusDef.kind`), então nenhum caminho novo precisa ensinar a tela a pintá-lo.
 */

import type { BattleState, StatKey, UnitState } from '@bb/engine'

export interface StatusEntry {
  readonly key: string
  readonly name: string
  readonly description: string
  readonly kind: 'buff' | 'debuff'
  readonly turnsLeft: number
}

const STAT_LABEL: Record<StatKey, string> = {
  hp: 'HP',
  atk: 'ATK',
  spatk: 'SpATK',
  def: 'DEF',
  res: 'RES',
  spd: 'SPD',
}

/**
 * Tudo o que está pesando numa unidade agora: status do catálogo e modificadores soltos.
 *
 * Os `statMods` entram na mesma lista de propósito. Para o jogador não existe diferença entre
 * "está com Rachado" e "está com −30% de DEF por 2 turnos" — as duas coisas mudam a conta do
 * próximo golpe, e separá-las em dois lugares só faria ele procurar em dois lugares.
 */
export function statusesOf(state: BattleState, unit: UnitState): StatusEntry[] {
  const entries: StatusEntry[] = unit.statuses.map((instance, index) => {
    const def = state.catalog.statuses.get(instance.statusId)
    return {
      key: `${instance.statusId}-${index}`,
      name: def?.name ?? instance.statusId,
      description: def?.description ?? '',
      kind: def?.kind ?? 'debuff',
      turnsLeft: instance.turnsLeft,
    }
  })

  for (const [index, mod] of unit.statMods.entries()) {
    const parts: string[] = []
    if (mod.pct !== 0) parts.push(`${mod.pct > 0 ? '+' : ''}${mod.pct}%`)
    if (mod.flat !== 0) parts.push(`${mod.flat > 0 ? '+' : ''}${mod.flat}`)
    const good = mod.pct + mod.flat >= 0

    entries.push({
      key: `mod-${mod.stat}-${index}`,
      name: `${STAT_LABEL[mod.stat]} ${parts.join(' ')}`,
      description: good ? 'Modificador temporário.' : 'Penalidade temporária.',
      kind: good ? 'buff' : 'debuff',
      turnsLeft: mod.turnsLeft,
    })
  }

  return entries
}

/**
 * Pontos coloridos no ficha da unidade.
 *
 * O teto é baixo (quatro) e o excedente vira `+N`: o indicador tem que ser contável de
 * relance, e uma fileira de nove pontos não é. Quem precisa do detalhe abre o menu.
 */
export function StatusDots({
  entries,
  max = 4,
}: {
  readonly entries: readonly StatusEntry[]
  readonly max?: number
}) {
  if (entries.length === 0) return null

  const shown = entries.slice(0, max)
  const rest = entries.length - shown.length

  return (
    <span className="status-dots" aria-hidden="true">
      {shown.map((entry) => (
        <i key={entry.key} className={entry.kind} />
      ))}
      {rest > 0 ? <b>+{rest}</b> : null}
    </span>
  )
}

/** Pastilhas com nome e turnos restantes. Usada na barra de turno. */
export function StatusChips({ entries }: { readonly entries: readonly StatusEntry[] }) {
  if (entries.length === 0) {
    return <span className="status-chips empty">sem status</span>
  }

  return (
    <span className="status-chips">
      {entries.map((entry) => (
        <span key={entry.key} className={`chip ${entry.kind}`} title={entry.description}>
          {entry.name}
          <i>{entry.turnsLeft}</i>
        </span>
      ))}
    </span>
  )
}

/** Lista completa, com o que cada status faz. Usada no menu de contexto. */
export function StatusList({ entries }: { readonly entries: readonly StatusEntry[] }) {
  if (entries.length === 0) {
    return <p className="faint no-status">Nenhum status ativo.</p>
  }

  return (
    <ul className="status-list">
      {entries.map((entry) => (
        <li key={entry.key} className={entry.kind}>
          <span className="nm">{entry.name}</span>
          <span className="turns">
            {entry.turnsLeft} {entry.turnsLeft === 1 ? 'turno' : 'turnos'}
          </span>
          {entry.description ? <span className="desc">{entry.description}</span> : null}
        </li>
      ))}
    </ul>
  )
}
