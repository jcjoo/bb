/**
 * Editor de build — a bancada.
 *
 * É o marco crítico do projeto (research.md §8, M3): antes dele uma pessoa testa builds,
 * depois dele todo mundo testa. Por isso a prioridade é feedback imediato — atributos e
 * habilidades recalculam a cada clique, sem botão de confirmar.
 *
 * A build tem **até três classes** com os 100 pontos repartidos entre elas, e a tela é
 * organizada em torno disso: as trilhas em cima, os atributos embaixo, e a ficha resolvida
 * fixa ao lado. A ordem importa — quem mexe numa trilha quer ver o efeito nos números, e um
 * número que sai da tela quando você rola até o controle que o move não é feedback.
 *
 * Quatro coisas que as versões anteriores erravam e que este arquivo existe para não errar de
 * novo:
 *
 *   1. **A régua do atributo era relativa ao que sobrava.** Com todos os pontos gastos, o
 *      máximo do `input` era o valor atual, e 50 desenhava a mesma barra que 100. A escala
 *      agora é absoluta — a barra sempre mede de 30 a 100, e o preenchimento é a ficha.
 *   2. **A arma oferecia opções que a classe não concede.** Equipar uma arma sem proficiência
 *      corta a rolagem pela metade; oferecê-la lado a lado com as válidas é uma armadilha.
 *   3. **A ficha rolava para fora da tela.**
 *   4. **A trilha desenhava noventa botões e virava uma cerca.** Os marcos de habilidade, que
 *      são a informação que decide o investimento, sumiam no meio do ruído. Agora as cem
 *      graduações são um gradiente só — uma cor por ponto, montada da própria trilha — e o que
 *      sobra de elemento clicável são os dez entalhes de habilidade.
 */

import { useMemo } from 'react'

import { CATALOG, CLASSES } from '@bb/content'

import { Equipment } from './Equipment.js'
import {
  BASE_STAT,
  GREEN_STATS,
  MAX_CLASSES_PER_BUILD,
  MAX_CLASS_POINTS,
  RED_STATS,
  STAT_CAP,
  STAT_KEYS,
  STAT_POINT_GAIN,
  allocationByColor,
  allowedWeaponKinds,
  buildColorBudget,
  classTrack,
  colorOf,
  defaultStatPoints,
  resolveBuild,
  totalStatPoints,
  validateBuild,
  type BuildSpec,
  type ClassAllocation,
  type PointColor,
  type PointReward,
  type StatKey,
} from '@bb/engine'

const STAT_LABEL: Record<StatKey, string> = {
  hp: 'HP',
  atk: 'ATK',
  spatk: 'SpATK',
  def: 'DEF',
  res: 'RES',
  spd: 'SPD',
}

const STAT_HINT: Record<StatKey, string> = {
  hp: 'Vida. Não tem escala própria: numa luta de 1 a 2 golpes, HP e DEF valem quase o mesmo.',
  atk: 'Dano físico, multiplicado pela rolagem da arma e reduzido pela DEF do alvo.',
  spatk: 'Dano mágico. Subtrai a RES do alvo, que quase ninguém compra.',
  def: 'Reduz dano físico 1 para 1. 50 de DEF contra 50 de dano cru é zero.',
  res: 'Reduz dano mágico 1 para 1. É a defesa que ninguém compra — e por isso a mais barata.',
  spd: 'Frequência de turnos, e o dobro da SPD do alvo bate duas vezes.',
}

const COLOR_LABEL: Record<PointColor, string> = {
  green: 'verde',
  red: 'vermelho',
  white: 'branco',
}

/** Pontos máximos que cabem num atributo sem estourar o teto de ficha. */
const MAX_POINTS_PER_STAT = Math.floor((STAT_CAP - BASE_STAT) / STAT_POINT_GAIN)

interface BuildEditorProps {
  readonly build: BuildSpec
  readonly onChange: (build: BuildSpec) => void
}

export function BuildEditor({ build, onChange }: BuildEditorProps) {
  const errors = useMemo(() => validateBuild(build, CATALOG), [build])
  const budget = useMemo(() => buildColorBudget(build, CATALOG), [build])

  const granted = budget.green + budget.red + budget.white
  const spent = totalStatPoints(build.statPoints)
  const allocated = allocationByColor(build.statPoints)

  const investedPoints = build.classes.reduce((sum, entry) => sum + entry.points, 0)
  const freeClassPoints = build.level - investedPoints

  // Quanto ainda pode ir para cada grupo. O branco é a folga: um grupo pode passar da cota
  // dele consumindo branco, e é isso que a conta abaixo expressa.
  const freeStatPoints = granted - spent
  const roomGreen = Math.max(0, budget.green + budget.white - allocated.green)
  const roomRed = Math.max(0, budget.red + budget.white - allocated.red)

  /**
   * Redistribui os atributos sempre que a mistura de classes muda.
   *
   * Não é conveniência: mexer numa trilha muda o **orçamento de cores**, e manter a
   * distribuição antiga produziria uma build inválida no instante seguinte ao clique. O editor
   * mantém a build sempre válida em vez de deixar o jogador construir um estado errado e
   * reclamar depois.
   */
  const withClasses = (classes: readonly ClassAllocation[]): BuildSpec => {
    const next: BuildSpec = { ...build, classes }
    const weapons = allowedWeaponKinds(next, CATALOG)
    const current = CATALOG.weapons.get(next.weaponId)
    const weaponId =
      current && weapons.has(current.kind)
        ? next.weaponId
        : ([...CATALOG.weapons.values()].find((entry) => weapons.has(entry.kind))?.id ??
          next.weaponId)

    return { ...next, weaponId, statPoints: defaultStatPoints(buildColorBudget(next, CATALOG)) }
  }

  const setClassPoints = (index: number, points: number) => {
    const current = build.classes[index]?.points ?? 0
    const clamped = Math.max(0, Math.min(MAX_CLASS_POINTS, Math.floor(points)))
    const allowed = Math.min(clamped, current + freeClassPoints)
    onChange(
      withClasses(
        build.classes.map((entry, i) => (i === index ? { ...entry, points: allowed } : entry)),
      ),
    )
  }

  const setClassId = (index: number, classId: string) => {
    if (build.classes.some((entry, i) => i !== index && entry.classId === classId)) return
    onChange(
      withClasses(build.classes.map((entry, i) => (i === index ? { ...entry, classId } : entry))),
    )
  }

  const addClass = () => {
    if (build.classes.length >= MAX_CLASSES_PER_BUILD) return
    const taken = new Set(build.classes.map((entry) => entry.classId))
    const next = CLASSES.find((klass) => !taken.has(klass.id))
    if (!next) return
    onChange(withClasses([...build.classes, { classId: next.id, points: 0 }]))
  }

  const removeClass = (index: number) => {
    if (build.classes.length <= 1) return
    const dropped = build.classes[index]?.points ?? 0
    const rest = build.classes.filter((_, i) => i !== index)
    // Os pontos da classe removida voltam para a primeira, senão a build fica com um buraco
    // que o jogador tem que consertar à mão sem ter pedido por ele.
    const first = rest[0]
    onChange(
      withClasses(
        first
          ? [
              { ...first, points: Math.min(MAX_CLASS_POINTS, first.points + dropped) },
              ...rest.slice(1),
            ]
          : rest,
      ),
    )
  }

  const setStat = (stat: StatKey, value: number) => {
    const current = build.statPoints[stat] ?? 0
    const room = colorOf(stat) === 'green' ? roomGreen : roomRed
    const ceiling = Math.min(MAX_POINTS_PER_STAT, current + Math.min(freeStatPoints, room))
    const allowed = Math.max(0, Math.min(Math.floor(value), ceiling))
    onChange({ ...build, statPoints: { ...build.statPoints, [stat]: allowed } })
  }

  return (
    <>
      <section className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Classes</h2>
          <span className="plate-rule" />
          <Tally spent={investedPoints} total={build.level} left={freeClassPoints} unit="pts" />
        </div>

        <p className="plate-note">
          Até {MAX_CLASSES_PER_BUILD} classes, com os {build.level} pontos repartidos entre elas.
          Cada dez pontos numa trilha destravam uma habilidade dela; os outros nove viram
          atributo, na cor que aquela classe gasta.
        </p>

        <div className="track-stack">
          {build.classes.map((allocation, index) => (
            <ClassTrack
              key={`${allocation.classId}-${index}`}
              allocation={allocation}
              index={index}
              available={allocation.points + Math.max(0, freeClassPoints)}
              taken={build.classes.filter((_, i) => i !== index).map((entry) => entry.classId)}
              canRemove={build.classes.length > 1}
              onClassChange={(classId) => setClassId(index, classId)}
              onPointsChange={(points) => setClassPoints(index, points)}
              onRemove={() => removeClass(index)}
            />
          ))}
        </div>

        {build.classes.length < MAX_CLASSES_PER_BUILD ? (
          <button className="btn btn-block" style={{ marginTop: 14 }} onClick={addClass}>
            Misturar outra classe
          </button>
        ) : null}
      </section>

      <section className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Atributos</h2>
          <span className="plate-rule" />
          <Tally spent={spent} total={granted} left={freeStatPoints} unit="pts" />
        </div>

        <p className="plate-note">
          Cada ponto vale +{STAT_POINT_GAIN}. As classes decidem a cor, você decide o atributo —
          verdes em HP/DEF/RES, vermelhos em ATK/SpATK/SPD. Nada passa de {STAT_CAP} na ficha.
        </p>

        <div className="quotas">
          <Quota color="green" used={allocated.green} total={budget.green} />
          <Quota color="red" used={allocated.red} total={budget.red} />
          {budget.white > 0 ? <Quota color="white" used={0} total={budget.white} /> : null}
        </div>

        <div className="allot">
          {STAT_KEYS.map((stat) => {
            const value = build.statPoints[stat] ?? 0
            const room = colorOf(stat) === 'green' ? roomGreen : roomRed
            return (
              <StatRow
                key={stat}
                stat={stat}
                value={value}
                ceiling={Math.min(MAX_POINTS_PER_STAT, value + Math.min(freeStatPoints, room))}
                onChange={(next) => setStat(stat, next)}
              />
            )
          })}
        </div>
      </section>

      <Equipment build={build} onChange={onChange} />

      {errors.length > 0 ? (
        <div className="plate">
          <div className="errors">
            {errors.map((error) => (
              <div key={error}>{error}</div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}

/** Saldo de pontos: gasto/total, e o que sobra destacado ao lado. */
function Tally({
  spent,
  total,
  left,
  unit,
}: {
  readonly spent: number
  readonly total: number
  readonly left: number
  readonly unit: string
}) {
  const state = left === 0 ? 'is-done' : left > 0 ? 'is-left' : 'is-over'
  return (
    <span className={`tally ${state}`}>
      <b>
        {spent}/{total}
      </b>{' '}
      {unit}
      {left !== 0 ? <strong>{left > 0 ? `${left} livres` : `${-left} a mais`}</strong> : null}
    </span>
  )
}

function Quota({
  color,
  used,
  total,
}: {
  readonly color: PointColor
  readonly used: number
  readonly total: number
}) {
  return (
    <span className={`quota ${color}`}>
      <i />
      {COLOR_LABEL[color]}
      <b>
        {used}/{total}
      </b>
    </span>
  )
}

// ---------------------------------------------------------------------------
// Trilha de classe
// ---------------------------------------------------------------------------

/**
 * A têmpera do tier.
 *
 * Aço revenido corre por palha, bronze, violeta e azul, e cada cor marca uma temperatura.
 * Aqui marca profundidade de trilha — é a mesma informação que o número do tier, lida antes
 * dele, e vem do material do próprio jogo em vez de uma paleta de UI.
 */
function temper(tier: number): string {
  if (tier >= 80) return 't-temper'
  if (tier >= 50) return 't-violet'
  if (tier >= 20) return 't-bronze'
  return 't-straw'
}

/** O centro da faixa de um ponto, em porcento. O ponto `n` ocupa de `n-1`% a `n`%. */
function centerOf(point: number): number {
  return point - 0.5
}

const GRADUATIONS = [10, 30, 50, 70, 90, 100]

const BAND_COLOR: Record<PointColor, string> = {
  green: 'var(--s-hp)',
  red: 'var(--s-atk)',
  white: '#cfd6e2',
}

/** Ponto de habilidade: não concede cor de atributo, então não finge que concede. */
const BAND_SKILL = '#6d7789'

/**
 * As cem graduações como um gradiente só.
 *
 * Uma parada por ponto, na cor que aquele ponto concede, com as faixas iguais coladas. Sai um
 * `linear-gradient` de umas poucas dezenas de paradas em vez de noventa elementos no DOM — e é
 * o que permite desenhar a régua inteira duas vezes (apagada e acesa) sem custo.
 */
function bandsOf(track: readonly PointReward[]): string {
  const stops: string[] = []
  let runColor = ''
  let runStart = 0

  const flush = (end: number) => {
    if (runColor) stops.push(`${runColor} ${runStart}% ${end}%`)
  }

  track.forEach((reward, index) => {
    const color = reward.kind === 'skill' ? BAND_SKILL : BAND_COLOR[reward.color]
    if (color !== runColor) {
      flush(index)
      runColor = color
      runStart = index
    }
  })
  flush(track.length)

  return `linear-gradient(90deg, ${stops.join(', ')})`
}

/**
 * Uma classe da mistura: nome, quantos pontos, e a trilha desenhada como régua.
 *
 * A régua é o **controle**: arrastar sobre ela investe até onde o cursor está, as setas do
 * teclado andam de um em um, e clicar num entalhe investe exatamente o necessário para
 * alcançar aquela habilidade. Cem pontos cabem numa régua; não cabem em cem caixas.
 *
 * A parte investida fica acesa e o resto apagado, então o que a classe ainda tem a oferecer é
 * visível sem virar ruído.
 */
function ClassTrack({
  allocation,
  index,
  available,
  taken,
  canRemove,
  onClassChange,
  onPointsChange,
  onRemove,
}: {
  readonly allocation: ClassAllocation
  readonly index: number
  readonly available: number
  readonly taken: readonly string[]
  readonly canRemove: boolean
  readonly onClassChange: (classId: string) => void
  readonly onPointsChange: (points: number) => void
  readonly onRemove: () => void
}) {
  const klass = CATALOG.classes.get(allocation.classId)
  const track = useMemo(() => (klass ? classTrack(klass, MAX_CLASS_POINTS) : []), [klass])
  const bands = useMemo(() => bandsOf(track), [track])
  if (!klass) return null

  const points = allocation.points
  const unlocked = klass.skills.filter((skill) => skill.tier <= points)
  const next = klass.skills
    .filter((skill) => skill.tier > points)
    .sort((a, b) => a.tier - b.tier)[0]

  return (
    <article className={`track ${points === 0 ? 'is-empty' : ''}`}>
      <header className="track-head">
        <span className="track-rank">{index === 0 ? 'principal' : `${index + 1}ª`}</span>

        <select
          className="field track-class"
          value={klass.id}
          onChange={(event) => onClassChange(event.target.value)}
          aria-label="Classe"
        >
          {CLASSES.map((option) => (
            <option key={option.id} value={option.id} disabled={taken.includes(option.id)}>
              {option.name}
            </option>
          ))}
        </select>

        <span className="track-weapons">
          {klass.weapons.map((kind) => WEAPON_NAME[kind] ?? kind).join(' · ')}
        </span>

        <span className="plate-rule" />

        <div className="spin">
          <button onClick={() => onPointsChange(points - 1)} disabled={points <= 0} aria-label="Menos um ponto">
            −
          </button>
          <span className="spin-val">{points}</span>
          <button
            onClick={() => onPointsChange(points + 1)}
            disabled={points >= available}
            aria-label="Mais um ponto"
          >
            +
          </button>
        </div>

        {canRemove ? (
          <button className="btn-icon" onClick={onRemove} title="Remover classe" aria-label="Remover classe">
            ×
          </button>
        ) : null}
      </header>

      <div
        className={`heat ${points === 0 ? 'is-zero' : ''}`}
        style={{ '--pt': points } as React.CSSProperties}
      >
        <div className="heat-bed">
          <div className="heat-bands" style={{ background: bands }} />
          <div className="heat-lit" style={{ background: bands }} />
        </div>

        <input
          className="heat-range"
          type="range"
          min={0}
          max={MAX_CLASS_POINTS}
          value={points}
          aria-label={`Pontos em ${klass.name}`}
          onChange={(event) => onPointsChange(Number(event.target.value))}
        />

        <div className="heat-edge" />

        {klass.skills.map((skill) => {
          const on = points >= skill.tier
          const locked = skill.tier > available
          const cd =
            skill.kind === 'passive'
              ? 'passiva'
              : skill.oncePerBattle
                ? 'ativa, 1×/batalha'
                : skill.cooldown
                  ? `ativa, CD ${skill.cooldown}`
                  : 'ativa, sem recarga'

          return (
            <button
              key={skill.id}
              type="button"
              className={`notch ${temper(skill.tier)} ${on ? 'is-on' : ''}`}
              style={{ left: `${centerOf(skill.tier)}%` }}
              disabled={locked}
              onClick={() => onPointsChange(Math.min(skill.tier, available))}
              title={`${skill.tier} — ${skill.name} · ${cd}\n${skill.description}`}
              aria-label={`Investir ${skill.tier} pontos: ${skill.name}`}
            />
          )
        })}
      </div>

      <div className="heat-scale">
        {GRADUATIONS.map((graduation) => (
          <span key={graduation} style={{ left: `${centerOf(graduation)}%` }}>
            {graduation}
          </span>
        ))}
      </div>

      <div className="track-skills">
        {unlocked.map((skill) => (
          <span
            key={skill.id}
            className={`temper-chip ${temper(skill.tier)}`}
            title={skill.description}
          >
            <i>{skill.tier}</i>
            {skill.name}
          </span>
        ))}
        {next ? (
          <span className="temper-chip is-next" title={next.description}>
            <i>{next.tier}</i>
            {next.name}
          </span>
        ) : null}
        {unlocked.length === 0 && !next ? <span className="hint">sem pontos</span> : null}
      </div>
    </article>
  )
}

const WEAPON_NAME: Record<string, string> = {
  sword: 'Espada',
  bow: 'Arco',
  tome: 'Tomo',
  dagger: 'Adaga',
  lance: 'Lança',
  axe: 'Machado',
  staff: 'Cajado',
  crossbow: 'Besta',
}

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------

/**
 * Uma linha de atributo.
 *
 * A barra mede **de 30 a 100 sempre**, não do piso ao que você pode alcançar agora. A versão
 * anterior usava `max = valor + disponível`, e com todos os pontos gastos isso virava
 * `max = valor` — 50 e 100 desenhavam a mesma barra cheia. Uma régua cuja escala muda conforme
 * o orçamento não é uma régua.
 *
 * O teto alcançável aparece como uma marca sobre a barra, em vez de encolher a escala: assim
 * "quanto ainda dá para subir" é uma informação a mais, e não uma distorção da que já estava
 * lá.
 */
function StatRow({
  stat,
  value,
  ceiling,
  onChange,
}: {
  readonly stat: StatKey
  readonly value: number
  readonly ceiling: number
  readonly onChange: (value: number) => void
}) {
  const sheet = BASE_STAT + value * STAT_POINT_GAIN
  const reachable = BASE_STAT + ceiling * STAT_POINT_GAIN
  const pct = (points: number) =>
    ((BASE_STAT + points * STAT_POINT_GAIN - BASE_STAT) / (STAT_CAP - BASE_STAT)) * 100

  return (
    <div className="allot-row" title={STAT_HINT[stat]}>
      <span className="allot-name">
        <i style={{ background: `var(--s-${stat})` }} />
        {STAT_LABEL[stat]}
        <em className={colorOf(stat)}>{COLOR_LABEL[colorOf(stat)]}</em>
      </span>

      <div className="gauge">
        <div className="gauge-bed">
          {/* O que dá para alcançar com o orçamento atual, atrás do valor. */}
          <i className="gauge-reach" style={{ width: `${pct(ceiling)}%` }} />
          <i
            className="gauge-fill"
            style={{ width: `${pct(value)}%`, '--c': `var(--s-${stat})` } as React.CSSProperties}
          />
        </div>
        <input
          className="gauge-range"
          type="range"
          min={0}
          max={MAX_POINTS_PER_STAT}
          value={value}
          aria-label={STAT_LABEL[stat]}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </div>

      <div className="spin">
        <button onClick={() => onChange(value - 1)} disabled={value <= 0} aria-label="Menos um ponto">
          −
        </button>
        {/* O número que decide a build é o atributo final, não quantos pontos ele custou. */}
        <span className="spin-val">{sheet}</span>
        <button
          onClick={() => onChange(value + 1)}
          disabled={value >= ceiling}
          aria-label="Mais um ponto"
        >
          +
        </button>
      </div>

      <span className="allot-reach" title="máximo alcançável com os pontos que sobram">
        {reachable > sheet ? `↑${reachable}` : ''}
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Ficha resolvida
// ---------------------------------------------------------------------------

/** Atributos finais. Atualiza a cada clique do editor, e fica fixa enquanto se rola a página. */
export function StatsPanel({ build }: { readonly build: BuildSpec }) {
  const resolved = useMemo(() => {
    try {
      return resolveBuild(build, CATALOG)
    } catch {
      return undefined
    }
  }, [build])

  if (!resolved) {
    return (
      <div className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Ficha</h2>
          <span className="plate-rule" />
        </div>
        <p className="hint">Distribua todos os pontos para ver os atributos finais.</p>
      </div>
    )
  }

  const { stats } = resolved
  const green = GREEN_STATS.reduce((sum, key) => sum + stats[key], 0)
  const red = RED_STATS.reduce((sum, key) => sum + stats[key], 0)
  const cru = Math.floor((stats.atk * resolved.effectiveRoll) / 100)
  const cruMagico = Math.floor((stats.spatk * resolved.effectiveRoll) / 100)

  return (
    <>
      <div className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Ficha</h2>
          <span className="plate-rule" />
          <span className="tally">
            verde <b>{green}</b> · vermelho <b>{red}</b>
          </span>
        </div>

        <div className="sheet-stats">
          {STAT_KEYS.map((key) => (
            <SheetStat key={key} stat={key} label={STAT_LABEL[key]} value={stats[key]} />
          ))}
        </div>

        <div className="sheet-gear">
          <span>{resolved.weapon.name}</span>
          <span>Mov {resolved.move}</span>
          <span>Alc {resolved.range}</span>
          <span>{resolved.effectiveRoll}%</span>
        </div>

        {/* O dano cru é o número que decide se a build alcança os alvos de golpes, e ele não é
            nenhum dos atributos acima — é o produto de dois deles. */}
        <div className="sheet-out">
          <span>
            <b>{cru}</b> dano físico cru
          </span>
          <span>
            <b>{cruMagico}</b> mágico
          </span>
          <em>antes de subtrair a defesa do alvo</em>
        </div>

        {!resolved.proficient ? (
          <div className="errors" style={{ marginTop: 12 }}>
            Nenhuma classe da build concede {resolved.weapon.name}: rolagem reduzida a{' '}
            {resolved.effectiveRoll}% de {resolved.weapon.roll}%.
          </div>
        ) : null}
      </div>

      <div className="plate">
        <div className="plate-head">
          <h2 className="plate-title">Habilidades</h2>
          <span className="plate-rule" />
          <span className="tally">
            <b>{resolved.skills.length}</b>
          </span>
        </div>

        <ul className="skill-list">
          {resolved.skills.map((skill) => (
            <li key={skill.id} className={`skill-item ${temper(skill.tier)}`}>
              <div className="skill-top">
                <span className="skill-tier">{skill.tier}</span>
                <span className="skill-name">{skill.name}</span>
                <span className="skill-kind">{skill.kind === 'active' ? 'ativa' : 'passiva'}</span>
              </div>
              <p className="skill-desc">{skill.description}</p>
            </li>
          ))}
        </ul>

        {resolved.skills.length === 0 ? (
          <p className="hint">Invista ao menos 10 pontos numa classe.</p>
        ) : null}
      </div>
    </>
  )
}

function SheetStat({
  stat,
  label,
  value,
}: {
  readonly stat: StatKey
  readonly label: string
  readonly value: number
}) {
  const pct = Math.max(0, Math.min(100, ((value - BASE_STAT) / (STAT_CAP - BASE_STAT)) * 100))
  return (
    <div className="sheet-row">
      <span className="sheet-label">{label}</span>
      <span className="sheet-val">{value}</span>
      <i className="sheet-meter">
        <i style={{ width: `${pct}%`, background: `var(--s-${stat})` }} />
      </i>
    </div>
  )
}
