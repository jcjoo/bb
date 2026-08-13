/**
 * Barra de iniciativa.
 *
 * Iniciativa individual estilo Final Fantasy Tactics: cada unidade acumula barra por tick e
 * age ao atingir o limiar. SPD é um atributo contínuo de build, não um limiar
 * (research.md §3.4).
 *
 * A barra acumula a uma **taxa comprimida**, não a SPD crua — ver `gaugeRate`. Frequência
 * de turno multiplica tudo o que a unidade faz, então SPD sem compressão é estritamente
 * dominante sobre qualquer outro atributo.
 *
 * Não há doubling universal: combinar doubling com esta barra faria a velocidade contar
 * duas vezes e dominaria o meta. O efeito existe, mas só como habilidade de caminho.
 */

import { GAUGE_BASE, GAUGE_SPD_WEIGHT, GAUGE_THRESHOLD } from './constants.js'

export interface InitiativeUnit {
  readonly id: number
  readonly team: number
  readonly slot: number
  gauge: number
  readonly spd: number
  readonly alive: boolean
}

/**
 * Quanto de barra uma unidade acumula por tick.
 *
 * A compressão está aqui, e não no atributo, de propósito: SPD continua valendo o número
 * cheio para tudo o mais (condições de `spd-advantage`, buffs, comparações), e só a
 * frequência de turno é amortecida. Ver `GAUGE_BASE` em constants.ts.
 */
export function gaugeRate(spd: number): number {
  return Math.max(1, GAUGE_BASE + Math.floor((Math.max(0, spd) * GAUGE_SPD_WEIGHT) / 100))
}

export interface InitiativeStep {
  readonly actorId: number
  /** Quantos ticks passaram até alguém agir. Usado para envelhecer efeitos temporários. */
  readonly ticks: number
}

/**
 * Avança a barra até que alguma unidade possa agir e devolve quem age.
 *
 * Em vez de simular tick a tick, calcula diretamente quantos ticks faltam para o primeiro
 * candidato — mesmo resultado, sem laço proporcional à diferença de velocidade (o que
 * importa quando o `sim` roda milhares de batalhas).
 *
 * Retorna `undefined` se ninguém pode agir (todas mortas ou com SPD ≤ 0), o que o loop de
 * batalha trata como fim de partida.
 */
export function nextActor(units: readonly InitiativeUnit[]): InitiativeStep | undefined {
  const contenders = units.filter((unit) => unit.alive && unit.spd > 0)
  if (contenders.length === 0) return undefined

  let ticks = Infinity
  for (const unit of contenders) {
    const missing = GAUGE_THRESHOLD - unit.gauge
    const needed = missing <= 0 ? 0 : Math.ceil(missing / gaugeRate(unit.spd))
    if (needed < ticks) ticks = needed
  }
  if (!Number.isFinite(ticks)) return undefined

  if (ticks > 0) {
    for (const unit of contenders) unit.gauge += gaugeRate(unit.spd) * ticks
  }

  // Desempate canônico: maior gauge, depois menor time, depois menor slot. Sem esta ordem
  // total o resultado da batalha dependeria da ordem do array (research.md §2.2).
  let actor: InitiativeUnit | undefined
  for (const unit of contenders) {
    if (unit.gauge < GAUGE_THRESHOLD) continue
    if (actor === undefined) {
      actor = unit
      continue
    }
    if (unit.gauge > actor.gauge) actor = unit
    else if (unit.gauge === actor.gauge) {
      if (unit.team < actor.team) actor = unit
      else if (unit.team === actor.team && unit.slot < actor.slot) actor = unit
    }
  }

  if (actor === undefined) return undefined
  return { actorId: actor.id, ticks }
}

/** Consome o custo do turno de quem acabou de agir. */
export function consumeTurn(unit: InitiativeUnit): void {
  unit.gauge -= GAUGE_THRESHOLD
  if (unit.gauge < 0) unit.gauge = 0
}

/**
 * Ajuste direto de gauge, usado pelas habilidades do Tático. Positivo adianta o turno do
 * alvo, negativo atrasa. Nunca passa do limiar, para que manipulação de barra não conceda
 * um turno imediato fora da ordem.
 */
export function adjustGauge(unit: InitiativeUnit, amount: number): void {
  unit.gauge = Math.max(0, Math.min(GAUGE_THRESHOLD - 1, unit.gauge + amount))
}
