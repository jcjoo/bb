/**
 * @bb/db — persistência em Postgres.
 *
 * Duas responsabilidades: as tabelas do Better Auth (contrato externo, ver
 * migrations/001_init.sql) e as tabelas do jogo — acervo e replays.
 */

export * from './pool.js'
export * from './json.js'
export * from './migrate-hook.js'
export * from './migrate.js'
export * from './characters.js'
export * from './replays.js'
