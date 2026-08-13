/**
 * @bb/content — o catálogo de Build Battles.
 *
 * Tudo aqui é dado declarativo: a engine lê o catálogo e não sabe o que tem dentro dele.
 * Adicionar uma classe é adicionar um arquivo e uma linha nesta lista.
 *
 * São três, e as três existem por razões diferentes:
 *
 *   - **Guerreiro** é a classe pedida, e a referência do eixo do meio (45 verdes / 45
 *     vermelhos).
 *   - **Arqueiro** e **Mago** são as referências do outro extremo (20/70), e existem em par
 *     porque uma sozinha não prova nada: é a diferença entre os dois — DEF contra RES, alcance
 *     3 contra alcance 2, distância contra ângulo — que mostra se o eixo de cores separa
 *     arquétipos de verdade.
 */

import { validateClass, type Catalog, type ClassDef } from '@bb/engine'

import { ARQUEIRO } from './classes/arqueiro.js'
import { GUERREIRO } from './classes/guerreiro.js'
import { MAGO } from './classes/mago.js'
import {
  BROKEN_HALL,
  DUEL_YARD,
  IRON_VALLEY,
  MAP_MAP,
  MAPS,
  NARROW_PASS,
  OPEN_FIELD,
  TWIN_GROVES,
  mapsForFormat,
} from './maps.js'
import { BASELINE_ID, PRESETS, PRESET_MAP, presetsAtLevel } from './presets.js'
import { STATUS_MAP, STATUSES } from './statuses.js'
import { WEAPON_MAP, WEAPONS } from './weapons.js'

export const CLASSES: readonly ClassDef[] = [GUERREIRO, ARQUEIRO, MAGO]

export const CLASS_MAP: ReadonlyMap<string, ClassDef> = new Map(
  CLASSES.map((klass) => [klass.id, klass]),
)

export const CATALOG: Catalog = {
  classes: CLASS_MAP,
  weapons: WEAPON_MAP,
  maps: MAP_MAP,
  statuses: STATUS_MAP,
}

/**
 * Verifica invariantes do catálogo. Roda nos testes e no boot do servidor: uma classe com um
 * tier fora do lugar ou um status inexistente é o tipo de erro que só aparece na batalha, e
 * aparecer na batalha significa aparecer para o jogador.
 */
export function validateCatalog(catalog: Catalog = CATALOG): string[] {
  const errors: string[] = []

  for (const klass of catalog.classes.values()) {
    // Estrutura da classe — 10 habilidades, tiers de 10 em 10, 90 pontos de atributo que
    // cabem nos pools. Mora na engine porque é a mesma conta que o editor precisa fazer.
    errors.push(...validateClass(klass))

    for (const skill of klass.skills) {
      for (const effect of skill.effects ?? []) {
        if (effect.op === 'status' && !catalog.statuses.has(effect.status)) {
          errors.push(`${skill.id}: status desconhecido "${effect.status}".`)
        }
      }
      const grant = skill.passive?.onTurnEndWithoutAttack
      if (grant && !catalog.statuses.has(grant.status)) {
        errors.push(`${skill.id}: status desconhecido "${grant.status}".`)
      }
    }
  }

  // Um gatilho por etiqueta que não encontra nenhuma habilidade com aquela etiqueta é uma
  // passiva morta — e do tipo que ninguém percebe, porque não dá erro em lugar nenhum.
  const tags = new Set<string>(['attack'])
  for (const klass of catalog.classes.values()) {
    for (const skill of klass.skills) for (const tag of skill.tags ?? []) tags.add(tag)
  }

  for (const klass of catalog.classes.values()) {
    for (const skill of klass.skills) {
      const trigger = skill.passive?.onTagHit
      if (trigger) {
        if (!tags.has(trigger.onTag)) errors.push(`${skill.id}: etiqueta "${trigger.onTag}" não existe.`)
        if (!tags.has(trigger.reduceTag)) {
          errors.push(`${skill.id}: etiqueta "${trigger.reduceTag}" não existe.`)
        }
      }
      const grant = skill.passive?.extraActions
      if (grant?.tag && !tags.has(grant.tag)) {
        errors.push(`${skill.id}: concede ações para a etiqueta "${grant.tag}", que não existe.`)
      }
    }
  }

  // Toda arma precisa de pelo menos uma classe que a conceda, senão é uma escolha que o jogo
  // oferece e imediatamente pune.
  const granted = new Set<string>()
  for (const klass of catalog.classes.values()) for (const kind of klass.weapons) granted.add(kind)
  for (const weapon of catalog.weapons.values()) {
    if (!granted.has(weapon.kind)) {
      errors.push(`Arma ${weapon.id} (${weapon.kind}) não tem nenhuma classe com proficiência.`)
    }
  }

  for (const entry of catalog.maps.values()) {
    if (entry.tiles.length !== entry.width * entry.height) {
      errors.push(`Mapa ${entry.id}: tiles não batem com width × height.`)
    }
    for (const format of entry.formats) {
      for (const team of [0, 1] as const) {
        const spawns = entry.spawns[team]
        if (spawns.length < format) {
          errors.push(
            `Mapa ${entry.id}: time ${team} tem ${spawns.length} spawns para ${format}v${format}.`,
          )
        }
      }
    }
  }

  return errors
}

export { ARQUEIRO, GUERREIRO, MAGO }
export { MAPS, MAP_MAP, mapsForFormat }
export { BROKEN_HALL, DUEL_YARD, IRON_VALLEY, NARROW_PASS, OPEN_FIELD, TWIN_GROVES }
export { BASELINE_ID, PRESETS, PRESET_MAP, presetsAtLevel }
export * from './migrate.js'
export type { Preset } from './presets.js'
export { STATUSES, STATUS_MAP }
export { WEAPONS, WEAPON_MAP }
