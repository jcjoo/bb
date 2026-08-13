/**
 * @bb/engine — regras de Build Battles.
 *
 * Zero dependências, zero I/O, totalmente determinística. O mesmo código roda no cliente,
 * no servidor autoritativo e no simulador headless — é o que torna impossível uma
 * dessincronização entre eles (research.md §2.1).
 */

export * from './constants.js'
export * from './types.js'
export * from './build.js'
export * from './grid.js'
export * from './damage.js'
export * from './movement.js'
export * from './initiative.js'
export * from './los.js'
export * from './state.js'
export * from './conditions.js'
export * from './combat.js'
export * from './effects.js'
export * from './events.js'
export * from './battle.js'
