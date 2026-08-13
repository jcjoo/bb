/**
 * Mago — papel de alcance mágico.
 *
 * Mesma divisão de cores do Arqueiro (20 verdes / 70 vermelhos) e o mesmo destino se for
 * alcançado. Existe ao lado dele para provar que **o eixo mágico não é o físico com outro
 * nome**: os dois atacam à distância e nada mais neles coincide.
 *
 * Ficha de referência: `HP 70 · DEF 30 · RES 30 | SpATK 100 · SPD 100 · ATK 30`.
 *
 * A diferença que importa está no atributo que defende. O Arqueiro bate em DEF, que é onde
 * o tank investe; o Mago bate em **RES**, que quase ninguém compra — nas três fichas de
 * referência a RES fica em 30, porque o pool verde não alcança os três atributos. Com o Tomo
 * a 120%, isso são 120 − 30 = **90 contra qualquer um**, tank incluído.
 *
 * É por isso que ele tem alcance 2 e não 3, e por isso a trilha dele é de controle em vez de
 * dano: o Mago já resolve o problema que o Arqueiro não resolve, e o preço disso é ter que
 * chegar uma casa mais perto para cobrar.
 */

import type { ClassDef } from '@bb/engine'

export const MAGO: ClassDef = {
  id: 'mago',
  name: 'Mago',
  description:
    'Papel de alcance 2 e dano mágico. Bate na RES, que quase ninguém compra, e paga isso ' +
    'com uma casa a menos de alcance e um kit de controle em vez de dano bruto.',
  weapons: ['tome'],
  colorPerPoint: ['red', 'red', 'red', 'red', 'green', 'red', 'red', 'red', 'green'],
  skills: [
    {
      id: 'mg-foco-arcano',
      classId: 'mago',
      tier: 10,
      name: 'Foco Arcano',
      description: '+15% de dano quando ataca à distância.',
      kind: 'passive',
      passive: {
        combat: [
          { when: { kind: 'attack-range', range: 'ranged' }, role: 'attacker', atkPct: 15 },
        ],
      },
    },
    {
      id: 'mg-empurrar',
      classId: 'mago',
      tier: 20,
      name: 'Mão que Empurra',
      description: 'Empurra o alvo duas casas para longe.',
      kind: 'active',
      cooldown: 2,
      // Apoio puro: não causa dano, então o custo dele é a ação do turno inteira. Numa
      // economia de uma ação, isso é caro — e é o que impede o Mago de empurrar de graça
      // todo turno enquanto o time dele atira.
      target: { shape: { kind: 'radius', range: 2 }, filter: 'enemy' },
      effects: [{ op: 'push', distance: 2 }],
    },
    {
      id: 'mg-raio',
      classId: 'mago',
      tier: 30,
      name: 'Raio Arcano',
      description: 'Causa 130% do SpATK em linha, atravessando obstáculos.',
      kind: 'active',
      cooldown: 3,
      target: { shape: { kind: 'line', range: 3, pierce: true }, filter: 'enemy' },
      effects: [
        { op: 'damage', kind: 'magical', scale: 130, area: { kind: 'line-through', length: 3 } },
      ],
    },
    {
      id: 'mg-barreira',
      classId: 'mago',
      tier: 40,
      name: 'Barreira',
      description: 'Concede Barreira a um aliado ou a si mesmo por 2 turnos.',
      kind: 'active',
      cooldown: 3,
      target: { shape: { kind: 'radius', range: 2 }, filter: 'ally-or-self' },
      effects: [{ op: 'status', status: 'barrier', duration: 2 }],
    },
    {
      id: 'mg-enfraquecer',
      classId: 'mago',
      tier: 50,
      name: 'Enfraquecer',
      description: 'Ao atacar, aplica −6 RES no alvo por 2 turnos. Não acumula.',
      kind: 'passive',
      passive: {
        onAttack: { targetMods: [{ stat: 'res', flat: -6, duration: 2 }], stacks: false },
      },
    },
    {
      id: 'mg-passo-etereo',
      classId: 'mago',
      tier: 60,
      name: 'Passo Etéreo',
      description: 'Ataques à distância ignoram unidades na linha de tiro.',
      kind: 'passive',
      // O equivalente do Olho de Águia, e deliberadamente diferente: o Arqueiro compra
      // distância, o Mago compra **ângulo**. Atirar por cima do próprio time é o que permite
      // a ele ficar atrás da linha de frente em vez de na borda do mapa.
      passive: { ignoreLosBlock: true },
    },
    {
      id: 'mg-nova',
      classId: 'mago',
      tier: 70,
      name: 'Nova',
      description: 'Causa 100% do SpATK num raio de 1 ao redor do alvo.',
      kind: 'active',
      cooldown: 4,
      target: { shape: { kind: 'radius', range: 2 }, filter: 'enemy' },
      effects: [
        { op: 'damage', kind: 'magical', scale: 100, area: { kind: 'radius', radius: 1 } },
      ],
    },
    {
      id: 'mg-manto',
      classId: 'mago',
      tier: 80,
      name: 'Manto Arcano',
      description: 'Recebe 20% menos dano de atacantes corpo a corpo.',
      kind: 'passive',
      passive: {
        combat: [
          { when: { kind: 'attack-range', range: 'melee' }, role: 'defender', damageTakenPct: 20 },
        ],
      },
    },
    {
      id: 'mg-supremacia',
      classId: 'mago',
      tier: 90,
      name: 'Supremacia Arcana',
      description: 'Calcula o dano contra a menor entre DEF e RES do alvo.',
      kind: 'passive',
      // Contra as fichas de referência isto quase nunca muda o alvo — RES 30 já é a menor em
      // todas as três. O que ele fecha é a saída: uma build que subisse RES para se proteger
      // do Mago passaria a ser atingida na DEF.
      passive: {
        combat: [{ when: { kind: 'always' }, role: 'attacker', vsLowestDefense: true }],
      },
    },
    {
      id: 'mg-cataclismo',
      classId: 'mago',
      tier: 100,
      name: 'Cataclismo',
      description: 'Causa 220% do SpATK numa cruz de raio 2 centrada no alvo.',
      kind: 'active',
      cooldown: 8,
      target: { shape: { kind: 'radius', range: 2 }, filter: 'enemy' },
      effects: [
        { op: 'damage', kind: 'magical', scale: 220, area: { kind: 'cross', radius: 2 } },
      ],
    },
  ],
}
