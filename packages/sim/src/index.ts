/**
 * @bb/sim — simulação headless e IA de referência.
 *
 * Não é ferramenta de depuração: com 8 caminhos escolhidos 3 a 3 são 56 combinações, e com
 * 20 caminhos são 1140. Balancear isso à mão é impossível, então o simulador é pilar do
 * projeto e não acessório (research.md §6).
 */

export * from './ai.js'
export * from './run.js'
