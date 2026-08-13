#!/usr/bin/env -S node --experimental-strip-types
/**
 * CLI de simulação.
 *
 * Quatro comandos, todos ancorados no formato canônico 5v5 (research.md §6.1). O `duel`
 * (1v1) existe como ferramenta de diagnóstico, não como critério de balanceamento —
 * balancear em 1v1 e extrapolar daria resultado errado, porque metade das habilidades
 * interessantes (proteger aliado, área, reposicionamento, bloqueio de linha) só existe com
 * time.
 */

import { readFileSync } from 'node:fs'

import {
  BASELINE_ID,
  CATALOG,
  PRESETS,
  PRESET_MAP,
  mapsForFormat,
  presetsAtLevel,
  validateCatalog,
} from '@bb/content'
import {
  BASE_STAT,
  GREEN_STATS,
  RED_STATS,
  STAT_CAP,
  STAT_KEYS,
  STAT_POINT_GAIN,
  buildColorBudget,
  colorOf,
  defaultStatPoints,
  resolveBuild,
  validateBuild,
  type BuildSpec,
  type ClassDef,
  type Level,
  type MapDef,
  type PartialStats,
  type StatKey,
  type UnitSpec,
} from '@bb/engine'

import {
  buildScenarios,
  marginalTeam,
  runBattle,
  runMatchup,
  teamOf,
  type MatchupReport,
} from './run.js'

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------

interface Args {
  readonly command: string
  readonly flags: ReadonlyMap<string, string>
  readonly booleans: ReadonlySet<string>
}

function parseArgs(argv: readonly string[]): Args {
  const command = argv[0] ?? 'help'
  const flags = new Map<string, string>()
  const booleans = new Set<string>()

  for (let index = 1; index < argv.length; index++) {
    const token = argv[index]
    if (!token?.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[index + 1]
    if (next !== undefined && !next.startsWith('--')) {
      flags.set(key, next)
      index++
    } else {
      booleans.add(key)
    }
  }

  return { command, flags, booleans }
}

function num(args: Args, key: string, fallback: number): number {
  const raw = args.flags.get(key)
  if (raw === undefined) return fallback
  const value = Number(raw)
  return Number.isFinite(value) ? value : fallback
}

function level(args: Args): Level {
  // Só existe um nível desde que o 50 saiu. A flag continua aceita para os comandos gravados
  // em scripts não quebrarem, mas só um valor passa.
  const value = num(args, 'level', 100)
  if (value !== 100) fail(`Nível inválido: ${value}. Só existe sala de nível 100.`)
  return value as Level
}

function fail(message: string): never {
  process.stderr.write(`erro: ${message}\n`)
  process.exit(1)
}

// ---------------------------------------------------------------------------
// Resolução de builds
// ---------------------------------------------------------------------------

/** Aceita um id de preset ou um caminho para um JSON com uma `BuildSpec`. */
function loadBuild(reference: string, wanted: Level): { name: string; build: BuildSpec } {
  const preset = PRESET_MAP.get(reference)
  if (preset) {
    const build = preset.builds[wanted]
    if (!build) fail(`O preset "${reference}" não tem versão de nível ${wanted}.`)
    return { name: preset.name, build }
  }

  let text: string
  try {
    text = readFileSync(reference, 'utf8')
  } catch {
    fail(`Não é um preset conhecido nem um arquivo legível: ${reference}`)
  }

  const parsed = JSON.parse(text) as BuildSpec
  if (parsed.level !== wanted) {
    // A separação de versões por nível existe justamente para isso (research.md §4.2):
    // comparar uma build de 50 com uma de 100 nunca deve acontecer por acidente.
    fail(`${reference} é de nível ${parsed.level}, mas a simulação pediu ${wanted}.`)
  }
  return { name: reference, build: parsed }
}

function mapsFor(args: Args, format: number): MapDef[] {
  const requested = args.flags.get('map')
  if (requested !== undefined && requested !== 'all') {
    const found = CATALOG.maps.get(requested)
    if (!found) fail(`Mapa desconhecido: ${requested}`)
    return [found]
  }
  const maps = mapsForFormat(format)
  if (maps.length === 0) fail(`Nenhum mapa suporta o formato ${format}v${format}.`)
  return maps
}

function formatOf(args: Args): number {
  const raw = args.flags.get('format')
  if (raw === undefined) return 5
  const match = /^(\d+)(?:v\d+)?$/.exec(raw)
  const value = match?.[1] ? Number(match[1]) : Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    fail(`Formato inválido: ${raw}. Use de 1v1 a 5v5.`)
  }
  return value
}

// ---------------------------------------------------------------------------
// Saída
// ---------------------------------------------------------------------------

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function printReport(labelA: string, labelB: string, report: MatchupReport): void {
  const lines = [
    ``,
    `  ${labelA}  vs  ${labelB}`,
    `  ${'─'.repeat(Math.max(labelA.length + labelB.length + 8, 40))}`,
    `  batalhas          ${report.battles}`,
    `  vitórias          ${report.winsA} — ${report.winsB}  (empates: ${report.draws})`,
    `  taxa de vitória A  ${pct(report.winRateA)}`,
    `  turnos médios      ${report.avgTurns.toFixed(1)}`,
    `  turnos até contato ${report.avgTurnsToContact?.toFixed(1) ?? '—'}`,
    `  sobreviventes      ${report.avgSurvivorsA.toFixed(2)} — ${report.avgSurvivorsB.toFixed(2)}`,
    ``,
  ]
  process.stdout.write(lines.join('\n'))
}

// ---------------------------------------------------------------------------
// Comandos
// ---------------------------------------------------------------------------

function commandMatchup(args: Args, defaultFormat?: number): void {
  const wanted = level(args)
  const format = defaultFormat ?? formatOf(args)
  const repeat = num(args, 'repeat', 40)

  const a = args.flags.get('a')
  const b = args.flags.get('b')
  if (!a || !b) fail('Informe --a e --b (id de preset ou caminho para um JSON de build).')

  const left = loadBuild(a, wanted)
  const right = loadBuild(b, wanted)

  const maps = mapsFor(args, format)
  const scenarios = buildScenarios(
    maps,
    teamOf(left.name, left.build, format),
    teamOf(right.name, right.build, format),
    repeat,
  )

  printReport(left.name, right.name, runMatchup(CATALOG, scenarios))
}

/**
 * Varre o investimento num **atributo**, medindo cada nível contra o meta.
 *
 * Substituiu o sweep de caminho, que perdeu o sentido quando a build passou a ter uma classe
 * só e nível fixo em 100: não há mais "quantos pontos no caminho X" para variar.
 *
 * O que sobrou de variável é onde os 90 pontos de atributo vão parar, e é exatamente onde as
 * questões abertas moram. `--stat spd` responde a mais urgente delas: se a curva subir de
 * forma abrupta em torno de SPD 51, o degrau do golpe duplo é real e caro
 * (`docs/classes/README.md`, questão 6).
 *
 * A varredura respeita as cores: os pontos vêm do mesmo grupo do atributo pedido, então
 * `--stat spd` tira de ATK e SpATK, nunca de HP.
 */
function commandSweep(args: Args): void {
  const wanted = level(args)
  const format = formatOf(args)
  const repeat = num(args, 'repeat', 20)
  const step = num(args, 'step', 10)

  const classId = args.flags.get('class')
  if (!classId) fail('Informe --class <id-da-classe>.')
  const klass = CATALOG.classes.get(classId)
  if (!klass) fail(`Classe desconhecida: ${classId}`)

  const statArg = (args.flags.get('stat') ?? 'spd') as StatKey
  if (!STAT_KEYS.includes(statArg)) fail(`Atributo desconhecido: ${statArg}`)

  const weaponId = args.flags.get('weapon') ?? defaultWeaponFor(klass)
  const donors = (colorOf(statArg) === 'green' ? GREEN_STATS : RED_STATS).filter(
    (key) => key !== statArg,
  )
  const budget = buildColorBudget(
    { level: wanted, classes: [{ classId, points: wanted }], statPoints: {}, weaponId },
    CATALOG,
  )
  const pool = colorOf(statArg) === 'green' ? budget.green : budget.red
  const maxPoints = Math.floor((STAT_CAP - BASE_STAT) / STAT_POINT_GAIN)

  const opponents = presetsAtLevel(wanted)
  const maps = mapsFor(args, format)

  process.stdout.write(`\n  Sweep de ${statArg.toUpperCase()} em ${klass.name} (${weaponId})\n`)
  process.stdout.write(`  ficha    vitória vs meta   turnos\n`)
  process.stdout.write(`  ${'─'.repeat(40)}\n`)

  for (let points = 0; points <= Math.min(maxPoints, pool); points += step) {
    const spec = sweepBuild(klass, weaponId, wanted, statArg, points, donors)
    if (!spec) {
      process.stdout.write(`  ${String(BASE_STAT + points * STAT_POINT_GAIN).padStart(5)}   sem distribuição válida\n`)
      continue
    }
    try {
      resolveBuild(spec, CATALOG)
    } catch (error) {
      process.stdout.write(`  ${String(BASE_STAT + points * STAT_POINT_GAIN).padStart(5)}   build inválida: ${String(error)}\n`)
      continue
    }

    let wins = 0
    let decided = 0
    let turnSum = 0
    let battles = 0

    for (const opponent of opponents) {
      const scenarios = buildScenarios(
        maps,
        teamOf('sweep', spec, format),
        teamOf(opponent.preset.id, opponent.build, format),
        repeat,
      )
      const report = runMatchup(CATALOG, scenarios)
      wins += report.winsA
      decided += report.winsA + report.winsB
      turnSum += report.avgTurns * report.battles
      battles += report.battles
    }

    const winRate = decided === 0 ? 0 : wins / decided
    process.stdout.write(
      `  ${String(BASE_STAT + points * STAT_POINT_GAIN).padStart(5)}   ${pct(winRate).padStart(15)}   ${(turnSum / Math.max(1, battles)).toFixed(1)}\n`,
    )
  }
  process.stdout.write('\n')
}

/**
 * Uma build com `points` no atributo varrido e o resto do pool nos doadores da mesma cor.
 *
 * Devolve `undefined` quando os doadores não têm espaço para o resto do pool — com teto de
 * ficha em 100, um pool grande não cabe em dois atributos, e forçar produziria uma build que
 * a validação recusa.
 */
function sweepBuild(
  klass: ClassDef,
  weaponId: string,
  wanted: Level,
  stat: StatKey,
  points: number,
  donors: readonly StatKey[],
): BuildSpec | undefined {
  const spec0: BuildSpec = {
    level: wanted,
    classes: [{ classId: klass.id, points: wanted }],
    statPoints: {},
    weaponId,
  }
  const budget = buildColorBudget(spec0, CATALOG)
  const maxPoints = Math.floor((STAT_CAP - BASE_STAT) / STAT_POINT_GAIN)
  const statPoints: PartialStats = { [stat]: points }

  const sameColor = colorOf(stat)
  const ownPool = sameColor === 'green' ? budget.green : budget.red
  let left = ownPool - points
  if (left < 0) return undefined
  for (const key of donors) {
    const put = Math.min(maxPoints, left)
    statPoints[key] = put
    left -= put
  }
  if (left > 0) return undefined

  // A outra cor e o branco ficam na distribuição padrão, para não contaminarem a medição.
  const other = defaultStatPoints(budget)
  const otherKeys = sameColor === 'green' ? RED_STATS : GREEN_STATS
  for (const key of otherKeys) statPoints[key] = other[key] ?? 0

  const spec: BuildSpec = { ...spec0, statPoints }
  return validateBuild(spec, CATALOG).length === 0 ? spec : undefined
}

/** Primeira arma que a classe concede. */
function defaultWeaponFor(klass: ClassDef): string {
  for (const weapon of CATALOG.weapons.values()) {
    if (klass.weapons.includes(weapon.kind)) return weapon.id
  }
  return 'sword'
}

/**
 * Foto do meta.
 *
 * Dois modos, e a diferença entre eles importa:
 *
 *   - `marginal` (padrão) — cada build ocupa **um** slot num time de baselines, contra um
 *     time só de baselines. Responde "esta build vale um slot?", que é a pergunta real.
 *   - `mono` — cinco cópias da mesma build umas contra as outras. Mede a composição junto
 *     com a build, e por isso condena qualquer arquétipo que dependa de aliados: cinco
 *     tanques não conseguem matar, cinco curandeiros também não.
 */
function commandMeta(args: Args): void {
  const wanted = level(args)
  const format = formatOf(args)
  const repeat = num(args, 'repeat', 12)
  const csv = args.booleans.has('csv') || args.flags.get('report') === 'csv'
  const mode = args.flags.get('mode') ?? 'marginal'

  const population = presetsAtLevel(wanted)
  const maps = mapsFor(args, format)

  if (mode === 'marginal') return metaMarginal(args, wanted, format, repeat, csv)

  const results = population.map((entry) => ({
    id: entry.preset.id,
    name: entry.preset.name,
    wins: 0,
    decided: 0,
    turns: 0,
    battles: 0,
  }))

  for (let i = 0; i < population.length; i++) {
    for (let j = i + 1; j < population.length; j++) {
      const left = population[i]
      const right = population[j]
      const statLeft = results[i]
      const statRight = results[j]
      if (!left || !right || !statLeft || !statRight) continue

      const scenarios = buildScenarios(
        maps,
        teamOf(left.preset.id, left.build, format),
        teamOf(right.preset.id, right.build, format),
        repeat,
      )
      const report = runMatchup(CATALOG, scenarios)

      statLeft.wins += report.winsA
      statRight.wins += report.winsB
      const decided = report.winsA + report.winsB
      statLeft.decided += decided
      statRight.decided += decided
      statLeft.turns += report.avgTurns * report.battles
      statRight.turns += report.avgTurns * report.battles
      statLeft.battles += report.battles
      statRight.battles += report.battles
    }
  }

  const rows = results
    .map((entry) => ({
      ...entry,
      winRate: entry.decided === 0 ? 0 : entry.wins / entry.decided,
      avgTurns: entry.battles === 0 ? 0 : entry.turns / entry.battles,
    }))
    .sort((a, b) => b.winRate - a.winRate)

  if (csv) {
    process.stdout.write('id,nome,vitorias,decididas,taxa,turnos\n')
    for (const row of rows) {
      process.stdout.write(
        `${row.id},"${row.name}",${row.wins},${row.decided},${row.winRate.toFixed(4)},${row.avgTurns.toFixed(1)}\n`,
      )
    }
    return
  }

  process.stdout.write(`\n  Meta — nível ${wanted}, ${format}v${format}, ${rows.length} builds\n`)
  process.stdout.write(`  ${'build'.padEnd(24)} ${'taxa'.padStart(8)} ${'turnos'.padStart(8)}\n`)
  process.stdout.write(`  ${'─'.repeat(42)}\n`)
  for (const row of rows) {
    process.stdout.write(
      `  ${row.name.padEnd(24)} ${pct(row.winRate).padStart(8)} ${row.avgTurns.toFixed(1).padStart(8)}\n`,
    )
  }

  // O espalhamento é a métrica que importa: um meta saudável é apertado.
  const best = rows[0]?.winRate ?? 0
  const worst = rows[rows.length - 1]?.winRate ?? 0
  process.stdout.write(`\n  espalhamento: ${pct(best - worst)} (${pct(worst)} — ${pct(best)})\n\n`)
}

function metaMarginal(
  args: Args,
  wanted: Level,
  format: number,
  repeat: number,
  csv: boolean,
): void {
  const baseline = PRESET_MAP.get(BASELINE_ID)?.builds[wanted]
  if (!baseline) fail(`O preset baseline não tem versão de nível ${wanted}.`)

  const maps = mapsFor(args, format)
  const rows: { id: string; name: string; winRate: number; avgTurns: number }[] = []

  for (const entry of presetsAtLevel(wanted)) {
    if (entry.preset.id === BASELINE_ID) continue

    const scenarios = buildScenarios(
      maps,
      marginalTeam(entry.preset.id, entry.build, 'baseline', baseline, format),
      teamOf('baseline', baseline, format),
      repeat,
    )
    const report = runMatchup(CATALOG, scenarios)
    rows.push({
      id: entry.preset.id,
      name: entry.preset.name,
      winRate: report.winRateA,
      avgTurns: report.avgTurns,
    })
  }

  rows.sort((a, b) => b.winRate - a.winRate)

  if (csv) {
    process.stdout.write('id,nome,taxa,turnos\n')
    for (const row of rows) {
      process.stdout.write(`${row.id},"${row.name}",${row.winRate.toFixed(4)},${row.avgTurns.toFixed(1)}\n`)
    }
    return
  }

  process.stdout.write(
    `\n  Contribuição marginal — nível ${wanted}, ${format}v${format}\n` +
      `  1 unidade da build + ${format - 1} baseline, contra ${format} baseline.\n` +
      `  50% = vale exatamente um slot médio.\n\n`,
  )
  process.stdout.write(`  ${'build'.padEnd(24)} ${'taxa'.padStart(8)} ${'turnos'.padStart(8)}\n`)
  process.stdout.write(`  ${'─'.repeat(42)}\n`)
  for (const row of rows) {
    process.stdout.write(
      `  ${row.name.padEnd(24)} ${pct(row.winRate).padStart(8)} ${row.avgTurns.toFixed(1).padStart(8)}\n`,
    )
  }

  const best = rows[0]?.winRate ?? 0
  const worst = rows[rows.length - 1]?.winRate ?? 0
  process.stdout.write(`\n  espalhamento: ${pct(best - worst)} (${pct(worst)} — ${pct(best)})\n\n`)
}

/** Uma batalha única com log legível. Diagnóstico, não estatística. */
function commandInspect(args: Args): void {
  const wanted = level(args)
  const format = formatOf(args)

  const a = args.flags.get('a')
  const b = args.flags.get('b')
  if (!a || !b) fail('Informe --a e --b.')

  const left = loadBuild(a, wanted)
  const right = loadBuild(b, wanted)
  const map = mapsFor(args, format)[0]
  if (!map) fail('Nenhum mapa disponível.')

  const teams: [UnitSpec[], UnitSpec[]] = [
    teamOf(left.name, left.build, format),
    teamOf(right.name, right.build, format),
  ]
  const result = runBattle(CATALOG, map, teams, { captureEvents: true })

  process.stdout.write(`\n  ${left.name} vs ${right.name} — ${map.name} (${format}v${format})\n\n`)
  for (const event of result.log ?? []) {
    process.stdout.write(`  ${JSON.stringify(event)}\n`)
  }
  process.stdout.write(
    `\n  vencedor: ${result.winner ?? 'empate'} | turnos: ${result.turns} | ` +
      `sobreviventes: ${result.survivors.join(' — ')}\n\n`,
  )
}

function commandPresets(): void {
  process.stdout.write('\n  Builds de referência\n\n')
  for (const preset of PRESETS) {
    const levels = Object.keys(preset.builds).join(', ')
    process.stdout.write(`  ${preset.id.padEnd(18)} ${preset.name}  [níveis: ${levels}]\n`)
    process.stdout.write(`  ${' '.repeat(18)} ${preset.description}\n\n`)
  }
}

function commandHelp(): void {
  process.stdout.write(`
  sim — simulador de builds do Build Battles

  Comandos:
    matchup   --a <build> --b <build> [--format 5] [--map all] [--repeat 40]
    duel      --a <build> --b <build> [--repeat 40]
                Atalho para --format 1. Diagnóstico: isola qual interação causa um
                desequilíbrio já detectado no 5v5, não substitui a medição em 5v5.
    sweep     --class <id> [--stat spd] [--weapon <id>] [--step 10] [--format 5] [--repeat 20]
                Varre o investimento num atributo contra o meta, respeitando as cores.
                Vigia se um atributo domina — em especial o degrau do golpe duplo.
    meta      [--mode marginal|mono] [--format 5] [--repeat 12] [--csv]
                marginal (padrão): cada build ocupa 1 slot num time de baselines.
                  Responde "esta build vale um slot?". 50% = vale um slot médio.
                mono: round-robin de times de 5 cópias. Mede composição junto com
                  build, então condena arquétipos que dependem de aliados.
                O espalhamento da taxa é a métrica de saúde do balanceamento.
    inspect   --a <build> --b <build>
                Uma batalha com log de eventos.
    presets   Lista as builds de referência.

  <build> é o id de um preset ou o caminho para um JSON com uma BuildSpec.
  O formato canônico é 5v5; todo balanceamento se ancora nele.

`)
}

// ---------------------------------------------------------------------------

function main(): void {
  const catalogErrors = validateCatalog()
  if (catalogErrors.length > 0) {
    process.stderr.write('Catálogo inválido:\n')
    for (const error of catalogErrors) process.stderr.write(`  - ${error}\n`)
    process.exit(1)
  }

  const args = parseArgs(process.argv.slice(2))

  switch (args.command) {
    case 'matchup':
      return commandMatchup(args)
    case 'duel':
      return commandMatchup(args, 1)
    case 'sweep':
      return commandSweep(args)
    case 'meta':
      return commandMeta(args)
    case 'inspect':
      return commandInspect(args)
    case 'presets':
      return commandPresets()
    default:
      return commandHelp()
  }
}

main()
