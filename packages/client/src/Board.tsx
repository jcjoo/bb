/**
 * Tabuleiro de batalha.
 *
 * Renderizado em DOM/CSS, não em PixiJS como research.md §2.1 previa. É um desvio
 * deliberado: um grid de no máximo 96 casas com ~10 unidades não precisa de WebGL, e o
 * caminho até M3 (o marco crítico, onde não-devs passam a testar builds) fica bem mais
 * curto sem a camada de render. Como a engine é totalmente separada, trocar este arquivo
 * por um renderer Pixi depois não toca em nenhuma regra.
 */

import {
  effectiveStats,
  posOf,
  samePos,
  unitAt,
  type BattleState,
  type Pos,
  type UnitState,
} from '@bb/engine'

import { Sprite } from './sprites.js'
import { StatusDots, statusesOf } from './statusUi.js'
import type { BattleFx, BattlePops } from './battleFx.js'

export type Highlight = 'move' | 'attack' | 'skill'

/**
 * Prévia de movimento.
 *
 * Existe porque um turno é **atômico** na engine: mover e agir são aplicados juntos
 * (research.md §5.1). Sem prévia, o jogador clica no destino e nada acontece na tela até
 * escolher a ação — o que parece travamento. A unidade é desenhada no destino, com um
 * rastro na casa de origem, deixando claro que o movimento ainda não foi confirmado.
 */
export interface MovePreview {
  readonly unitId: number
  readonly from: Pos
  readonly to: Pos
}

interface BoardProps {
  readonly state: BattleState
  readonly highlights: ReadonlyMap<string, Highlight>
  readonly onTileClick?: (pos: Pos) => void
  /** Botão direito numa casa com unidade: abre a ficha dela. */
  readonly onTileContextMenu?: (pos: Pos, event: React.MouseEvent) => void
  readonly activeUnitId?: number
  readonly preview?: MovePreview
  /** Animação por casa, do último passo: classe e direção da arremetida. Ver `battleFx.ts`. */
  readonly fx?: BattleFx
  /** Números flutuantes por casa — dano, cura, morte. */
  readonly pops?: BattlePops
  /** Nome da habilidade que acabou de sair, anunciado sobre o tabuleiro. */
  readonly banner?: string
}

/**
 * Quanto a unidade avança na arremetida, em pixels.
 *
 * O tamanho da casa virou a variável CSS `--tile` — a arena em tela cheia tem espaço para
 * casas maiores que os 46 px de quando o tabuleiro dividia a tela com uma coluna de painéis, e
 * casa maior é sprite maior. A arremetida acompanha por fração da casa em vez de constante em
 * pixels, senão ela encolhe de importância quando o tabuleiro cresce.
 */
const LUNGE_RATIO = 0.3

export function key(pos: Pos): string {
  return `${pos.x},${pos.y}`
}

export function Board({
  state,
  highlights,
  onTileClick,
  onTileContextMenu,
  activeUnitId,
  preview,
  fx,
  pops,
  banner,
}: BoardProps) {
  const { grid } = state
  const tiles: React.ReactNode[] = []

  for (let index = 0; index < grid.terrain.length; index++) {
    const pos = posOf(grid, index)
    const terrain = grid.terrain[index] ?? 'plain'
    const highlight = highlights.get(key(pos))
    const clickable = highlight !== undefined && onTileClick !== undefined

    // Com prévia ativa, a unidade que se move é desenhada no destino e some da origem.
    const occupant = unitAt(state, pos)
    const movingAway = preview !== undefined && occupant?.id === preview.unitId
    const arriving =
      preview !== undefined && samePos(pos, preview.to)
        ? state.units.find((unit) => unit.id === preview.unitId)
        : undefined
    const unit = arriving ?? (movingAway ? undefined : occupant)

    const classes = ['tile', terrain]
    if (highlight) classes.push(`hl-${highlight}`)
    if (clickable) classes.push('clickable')
    if (unit && unit.id === activeUnitId) classes.push('active-unit')
    if (arriving) classes.push('preview-target')

    const animation = fx?.get(key(pos))
    if (animation?.cls) classes.push(animation.cls)

    // A direção da arremetida entra como variável CSS em vez de keyframe por direção: são
    // quatro direções ortogonais mais o caso de origem e alvo coincidirem, e um keyframe
    // parametrizado é menos CSS do que cinco.
    const style = animation?.lunge
      ? ({
          '--lunge-x': `calc(var(--tile) * ${animation.lunge.dx * LUNGE_RATIO})`,
          '--lunge-y': `calc(var(--tile) * ${animation.lunge.dy * LUNGE_RATIO})`,
        } as React.CSSProperties)
      : undefined

    const numbers = pops?.get(key(pos)) ?? []

    tiles.push(
      <button
        key={index}
        className={classes.join(' ')}
        style={style}
        disabled={!clickable}
        onClick={clickable ? () => onTileClick(pos) : undefined}
        // A casa é um <button>, então precisa continuar habilitada para receber o clique
        // direito mesmo quando não é jogada legal — inspecionar não é agir.
        onContextMenu={
          occupant && onTileContextMenu
            ? (event) => {
                event.preventDefault()
                onTileContextMenu(pos, event)
              }
            : undefined
        }
        title={tooltip(state, pos, unit)}
      >
        {movingAway ? <span className="ghost" /> : null}
        {unit ? <UnitToken state={state} unit={unit} preview={arriving !== undefined} /> : null}
        {terrain === 'breakable' ? (
          <span className="obstacle-hp">{grid.obstacleHp[index] ?? 0}</span>
        ) : null}
        {numbers.map((number) => (
          <span
            key={number.id}
            className={`pop ${number.kind}`}
            style={{ animationDelay: `${number.delay}ms` }}
          >
            {number.text}
          </span>
        ))}
      </button>,
    )
  }

  return (
    <div className="board-wrap">
      <div className="board-stage">
        <div
          className="board"
          style={{ gridTemplateColumns: `repeat(${grid.width}, var(--tile))` }}
        >
          {tiles}
        </div>
        {/* O anúncio fica sobre o tabuleiro, não no painel: é para ser lido sem desviar o
            olho de onde a ação aconteceu. */}
        {banner ? <div className="fx-banner">{banner}</div> : null}
      </div>
    </div>
  )
}

function UnitToken({
  state,
  unit,
  preview,
}: {
  readonly state: BattleState
  readonly unit: UnitState
  readonly preview: boolean
}) {
  const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0
  const color = ratio > 0.5 ? 'var(--hp)' : ratio > 0.25 ? 'var(--hp-low)' : 'var(--hp-critical)'

  return (
    <span
      className={`unit team-${unit.team} ${preview ? 'preview' : ''}`}
      // Dez unidades respirando em uníssono viram uma pulsação de tela inteira. O atraso por
      // id desmonta o compasso sem custar nada.
      style={{ '--idle-delay': `${(unit.id % 7) * 0.28}s` } as React.CSSProperties}
    >
      <Sprite id={unit.sprite} size={38} />
      {/* Os pontos ficam acima da barra de HP e fora do sprite: é a única informação da casa
          que muda no meio do turno de outra pessoa. */}
      <StatusDots entries={statusesOf(state, unit)} max={4} />
      <span className="hpbar">
        <i style={{ width: `${Math.max(0, ratio * 100)}%`, background: color }} />
      </span>
    </span>
  )
}

const TERRAIN_LABEL: Record<string, string> = {
  plain: 'Planície (custo 1)',
  rough: 'Terreno difícil (custo 2)',
  wall: 'Obstáculo fixo — bloqueia linha de tiro',
  breakable: 'Obstáculo quebrável — bloqueia linha de tiro',
}

function tooltip(state: BattleState, pos: Pos, unit: UnitState | undefined): string {
  const terrain = state.grid.terrain[pos.y * state.grid.width + pos.x] ?? 'plain'
  const lines = [`(${pos.x}, ${pos.y}) — ${TERRAIN_LABEL[terrain] ?? terrain}`]

  if (unit) {
    const stats = effectiveStats(state, unit)
    lines.push(
      `${unit.name} — ${unit.hp}/${unit.maxHp} HP`,
      `ATK ${stats.atk} · SpATK ${stats.spatk} · DEF ${stats.def} · RES ${stats.res} · SPD ${stats.spd}`,
      `Mov ${unit.build.move} · Alcance ${unit.build.range} · ${unit.build.weapon.name}`,
    )
    // Nome, não id: `wheel-crown (2)` é linguagem do código. O detalhe completo está no
    // menu de contexto (botão direito).
    const entries = statusesOf(state, unit)
    if (entries.length > 0) {
      lines.push(`Status: ${entries.map((s) => `${s.name} (${s.turnsLeft})`).join(', ')}`)
    }
    lines.push('Botão direito: ficha completa')
  }

  return lines.join('\n')
}
