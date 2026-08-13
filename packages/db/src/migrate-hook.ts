/**
 * Gancho de migração de build.
 *
 * `@bb/db` não importa `@bb/content` de propósito: a camada de dados não deveria conhecer
 * o catálogo, e o servidor já injeta o catálogo em toda escrita. Mas a *leitura* precisa
 * converter builds antigas, e essa conversão depende de conteúdo.
 *
 * A saída é injeção: o servidor registra a função no boot. Sem registro, a leitura devolve
 * a build como está — que é o comportamento correto para quem não tem catálogo.
 */

import type { BuildSpec } from '@bb/engine'

let hook: ((spec: BuildSpec) => BuildSpec) | undefined

export function setBuildMigration(fn: (spec: BuildSpec) => BuildSpec): void {
  hook = fn
}

export function migrateBuild(spec: BuildSpec): BuildSpec {
  return hook ? hook(spec) : spec
}
