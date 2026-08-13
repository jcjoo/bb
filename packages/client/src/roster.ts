/**
 * Acervo de personagens.
 *
 * O jogador monta personagens, não times (research.md §3.9, D10) — a escolha de quem entra
 * na partida acontece na hora, conforme o formato. O acervo é o único lugar onde se investe
 * esforço.
 *
 * A persistência é **só do servidor**. Havia um modo anônimo em `localStorage` para reduzir
 * o atrito dos testadores, mas ele criava duas verdades sobre o mesmo personagem: a versão
 * do navegador nunca passava pela validação do servidor, e era ela que a pessoa editava. Com
 * o servidor autoritativo, o acervo tem um dono e um lugar.
 */

import { CATALOG, CLASSES, WEAPONS, migrateBuild } from '@bb/content'
import {
  STAT_KEYS,
  buildColorBudget,
  defaultStatPoints,
  totalStatPoints,
  type BuildSpec,
  type CharacterDef,
  type Level,
  type PartialStats,
  type StatKey,
} from '@bb/engine'

import { DEFAULT_SPRITE, SPRITE_MAP } from './sprites.js'

export const LEVELS: readonly Level[] = [100]

/**
 * Build inicial de um personagem novo.
 *
 * Abre na primeira classe do catálogo, com a arma que ela concede e a distribuição padrão de
 * pontos. É uma build **válida**, não um esqueleto: abrir o editor numa tela cheia de erros
 * de validação ensina a ignorá-los.
 */
export function emptyBuild(level: Level = 100): BuildSpec {
  const klass = CLASSES[0]
  const weapon = [...CATALOG.weapons.values()].find((entry) => klass?.weapons.includes(entry.kind))
  const spec: BuildSpec = {
    level,
    classes: [{ classId: klass?.id ?? '', points: level }],
    statPoints: {},
    weaponId: weapon?.id ?? WEAPONS[0]?.id ?? 'sword',
  }
  return { ...spec, statPoints: defaultStatPoints(buildColorBudget(spec, CATALOG)) }
}

let nextId = 1

/**
 * Personagem novo, ainda sem id do servidor.
 *
 * O id local (`novo-1`) vive só até a primeira gravação, quando o servidor devolve o UUID
 * definitivo. É a forma do id que distingue "criar" de "atualizar" — um personagem com id
 * local ainda não existe lá.
 */
export function newCharacter(name: string, level: Level = 100): CharacterDef {
  return {
    id: `novo-${nextId++}`,
    name,
    sprite: DEFAULT_SPRITE,
    versions: { [level]: emptyBuild(level) },
  }
}

/** Se o personagem já existe no servidor. Ids do servidor são UUID. */
export function isSaved(character: CharacterDef): boolean {
  return /^[0-9a-f-]{36}$/.test(character.id)
}

/** Um personagem precisa de pelo menos uma versão (research.md §4.1). */
export function hasAnyVersion(character: CharacterDef): boolean {
  return LEVELS.some((level) => character.versions[level] !== undefined)
}

export function versionsOf(character: CharacterDef): Level[] {
  return LEVELS.filter((level) => character.versions[level] !== undefined)
}

/** Personagens elegíveis para uma sala: precisam ter a versão daquele nível. */
export function eligibleFor(roster: readonly CharacterDef[], level: Level): CharacterDef[] {
  return roster.filter((character) => character.versions[level] !== undefined)
}

// ---------------------------------------------------------------------------
// Compartilhamento por link
// ---------------------------------------------------------------------------

/**
 * Serializa uma build na URL. Sem servidor e sem encurtador — o link *é* a build.
 *
 * Continua valendo mesmo com conta obrigatória: quem recebe o link não precisa de permissão
 * no acervo de quem mandou, e a build entra como personagem novo no acervo de quem abriu.
 *
 * O formato é posicional e curto de propósito: JSON em base64 gerava URLs longas demais
 * para colar em chat, que é exatamente onde o compartilhamento acontece.
 *
 *   nível.classe:pontos,….atributos-na-ordem-canônica.arma.sprite
 *
 * Os atributos vão posicionais, na ordem de `STAT_KEYS`, porque repetir o nome de cada um
 * dobraria o tamanho da parte que mais cresce. O campo de armadura saiu com ela, e os três
 * caminhos viraram um id de classe — o link encolheu para menos da metade.
 */
export function encodeBuild(build: BuildSpec, sprite?: string): string {
  const classes = build.classes.map((entry) => `${entry.classId}:${entry.points}`).join(',')
  const stats = STAT_KEYS.map((key) => build.statPoints[key] ?? 0).join('-')
  return `${build.level}.${classes}.${stats}.${build.weaponId}.${sprite ?? DEFAULT_SPRITE}`
}

export function decodeBuild(encoded: string): { build: BuildSpec; sprite: string } | undefined {
  const parts = encoded.split('.')
  if (parts.length !== 5) return undefined

  const level = Number(parts[0])
  if (level !== 100) return undefined

  const classes = (parts[1] ?? '')
    .split(',')
    .filter(Boolean)
    .map((chunk) => {
      const [classId, points] = chunk.split(':')
      return { classId: classId ?? '', points: Number(points ?? 0) }
    })
  if (classes.length === 0 || classes.some((entry) => !entry.classId)) return undefined

  const raw = (parts[2] ?? '').split('-').map(Number)
  if (raw.length !== STAT_KEYS.length || raw.some((value) => !Number.isInteger(value) || value < 0)) {
    return undefined
  }
  const statPoints: PartialStats = {}
  STAT_KEYS.forEach((key: StatKey, index) => {
    statPoints[key] = raw[index] ?? 0
  })
  if (totalStatPoints(statPoints) === 0) return undefined

  const weaponId = parts[3] ?? ''
  const sprite = SPRITE_MAP.has(parts[4] ?? '') ? (parts[4] as string) : DEFAULT_SPRITE

  // `migrateBuild` é a rede: um link antigo, de uma classe que não existe mais ou com pontos
  // que não fecham, entra como build válida em vez de derrubar a tela de quem abriu.
  return {
    build: migrateBuild({ level: level as Level, classes, statPoints, weaponId }),
    sprite,
  }
}

export function buildShareUrl(build: BuildSpec, name: string, sprite?: string): string {
  const url = new URL(window.location.href)
  url.hash = ''
  url.search = ''
  url.searchParams.set('build', encodeBuild(build, sprite))
  url.searchParams.set('name', name)
  return url.toString()
}

export function readSharedBuild():
  | { build: BuildSpec; name: string; sprite: string }
  | undefined {
  const params = new URLSearchParams(window.location.search)
  const encoded = params.get('build')
  if (!encoded) return undefined
  const decoded = decodeBuild(encoded)
  if (!decoded) return undefined
  return { ...decoded, name: params.get('name') ?? 'Build compartilhada' }
}
