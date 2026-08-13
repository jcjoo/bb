/**
 * Migração de builds antigas.
 *
 * Uma build gravada antes das classes é dado válido que ficou desatualizado, e a diferença
 * entre isso e dado corrompido é a diferença entre uma tela que abre e uma que não abre. O
 * caso mais duro é a build da era dos caminhos: ela não tem `classId`, tem três alocações que
 * não existem mais e uma armadura que saiu do jogo — e mesmo assim tem que sair daqui
 * jogável.
 */

import { describe, expect, it } from 'bun:test'

import { CATALOG, WEAPON_ALIASES, migrateBuild, migrateCharacter } from '@bb/content'

import { resolveBuild, validateBuild } from '../src/build.js'
import type { BuildSpec, CharacterDef } from '../src/types.js'

/** Uma build como era gravada na era dos três caminhos. */
const legacy = {
  level: 50,
  paths: [
    { pathId: 'sword', points: 50 },
    { pathId: 'guardian', points: 0 },
    { pathId: 'marksman', points: 0 },
  ],
  statPoints: { atk: 50 },
  weaponId: 'iron-sword',
  armor: 'medium',
} as unknown as BuildSpec

describe('migração de builds antigas', () => {
  it('converte ids de arma que não existem mais', () => {
    expect(CATALOG.weapons.has('iron-sword')).toBe(false)
    expect(migrateBuild(legacy).weaponId).toBe('sword')
  })

  it('todo alias aponta para uma arma que existe', () => {
    for (const [old, current] of Object.entries(WEAPON_ALIASES)) {
      expect(CATALOG.weapons.has(current), `${old} → ${current}`).toBe(true)
    }
  })

  it('uma build da era dos caminhos sai jogável', () => {
    // O teste que importa: sem `classId`, com trilhas mortas e nível 50, e ainda assim
    // resolvível. É a diferença entre o jogador ver um personagem e ver uma tela branca.
    const migrated = migrateBuild(legacy)
    expect(migrated.classes.every((entry) => CATALOG.classes.has(entry.classId))).toBe(true)
    expect(migrated.level).toBe(100)
    expect(validateBuild(migrated, CATALOG)).toEqual([])
    expect(() => resolveBuild(migrated, CATALOG)).not.toThrow()
  })

  it('é idempotente', () => {
    const once = migrateBuild(legacy)
    expect(migrateBuild(once)).toEqual(once)
    // Uma build já atual passa pela migração sem ser recriada.
    expect(migrateBuild(once)).toBe(once)
  })

  it('um id de arma desconhecido cai numa arma válida em vez de quebrar a tela', () => {
    const alien = migrateBuild({ ...legacy, weaponId: 'espada-do-além' } as BuildSpec)
    expect(CATALOG.weapons.has(alien.weaponId)).toBe(true)
  })

  it('uma classe desconhecida cai na classe padrão', () => {
    const orphan = migrateBuild({
      level: 100,
      classes: [{ classId: 'necromante', points: 100 }],
      statPoints: {},
      weaponId: 'sword',
    } as BuildSpec)
    expect(orphan.classes.map((entry) => entry.classId)).toEqual(['guerreiro'])
    expect(validateBuild(orphan, CATALOG)).toEqual([])
  })

  it('preserva a arma quando a nova classe também a concede', () => {
    const migrated = migrateBuild({
      level: 100,
      classes: [{ classId: 'inexistente', points: 100 }],
      statPoints: {},
      weaponId: 'sword',
    } as BuildSpec)
    expect(migrated.weaponId).toBe('sword')
  })

  it('colapsa todas as versões no nível 100', () => {
    // O nível 50 saiu. Guardar a versão sob a chave antiga produziria um personagem com uma
    // versão que nenhuma tela abre.
    const character = migrateCharacter({
      id: 'c1',
      name: 'Antigo',
      versions: { 50: legacy, 100: { ...legacy, level: 100, weaponId: 'long-bow' } },
    } as unknown as CharacterDef)

    expect(Object.keys(character.versions)).toEqual(['100'])
    const only = character.versions[100]
    expect(only).toBeDefined()
    if (only) expect(validateBuild(only, CATALOG)).toEqual([])
  })
})
