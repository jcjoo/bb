/**
 * Catálogo de armas.
 *
 * A arma define **movimento, tipo de dano, alcance e rolagem** — e desde que a armadura saiu,
 * ela é a única fonte de movimento fora das passivas.
 *
 * **A rolagem é 100% em tudo, e a Adaga é a única exceção declarada.** É decisão de desenho, e
 * ela muda o que a arma significa: ela deixou de ser uma alavanca de balanceamento e virou uma
 * escolha de *forma* — movimento, alcance e tipo de dano. Quem diferencia poder de fogo agora é
 * a classe, não o equipamento.
 *
 * Duas consequências que valem escrever, porque nenhuma das duas dá erro em lugar nenhum:
 *
 * **1. Uma habilidade de "100% do ATK" vale exatamente um golpe básico.** Com rolagens
 * diferentes por arma, uma ativa escrita em 100% era pior que atacar em qualquer arma acima
 * disso. Com todas em 100, o número absoluto de uma habilidade passa a ser legível sozinho: o
 * que passa de 100 é o que ela acrescenta.
 *
 * **2. O alcance deixou de ser pago.** Arco e Espada têm o mesmo movimento, a mesma rolagem e o
 * mesmo tipo de dano — e o Arco alcança três casas. A compensação tem que vir inteira da classe
 * e do mapa, e é a questão aberta 3 de `docs/classes/README.md`.
 *
 * Contra as fichas de referência, um ATK maximizado (100) causa:
 *
 *     papel    HP  70 · DEF  30  →  70 de dano  →  1 golpe
 *     bruiser  HP 100 · DEF  50  →  50 de dano  →  2 golpes
 *     tank     HP 100 · DEF 100  →   0 de dano  →  imune ao ataque básico
 *
 * A imunidade do tank é **desenho aceito**: lidar com tank é problema de composição de time, e a
 * resposta vem das habilidades que furam defesa — o Corte Radiante do Guerreiro, a Flecha
 * Perfurante do Arqueiro, e o eixo mágico inteiro, que bate na RES.
 */

import type { WeaponDef } from '@bb/engine'

export const WEAPONS: readonly WeaponDef[] = [
  {
    id: 'sword',
    name: 'Espada',
    kind: 'sword',
    roll: 100,
    move: 2,
    damageKind: 'physical',
    range: 1,
  },
  {
    id: 'tome',
    name: 'Tomo',
    kind: 'tome',
    roll: 100,
    move: 2,
    damageKind: 'magical',
    range: 2,
  },
  {
    id: 'bow',
    name: 'Arco',
    kind: 'bow',
    roll: 100,
    move: 2,
    damageKind: 'physical',
    range: 3,
  },
]

export const WEAPON_MAP: ReadonlyMap<string, WeaponDef> = new Map(
  WEAPONS.map((weapon) => [weapon.id, weapon]),
)
