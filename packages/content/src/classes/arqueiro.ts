/**
 * Arqueiro — papel de alcance físico.
 *
 * Existe como **referência do outro extremo da divisão de cores**: 20 verdes contra 70
 * vermelhos, onde o Guerreiro é 45/45. É com ele que se mede se o eixo verde/vermelho separa
 * arquétipos de verdade antes de qualquer habilidade ser escrita.
 *
 * Ficha de referência: `HP 70 · DEF 30 · RES 30 | ATK 100 · SPD 100 · SpATK 30`.
 * Morre de um golpe de Espada (140 − 30 = 110 contra 70 de HP) e dobra quase todo mundo com
 * SPD 100. A classe inteira é sobre **nunca deixar isso acontecer**.
 *
 * O Arco paga o alcance na rolagem — 100% contra os 140% da Espada —, e a consequência é
 * declarada: o Arqueiro **não fura um tank** (100 − 100 = 0). Ele tem alvos que não são dele,
 * e é isso que o torna uma escolha em vez de um passo à frente.
 *
 * A trilha é escrita em torno de uma pergunta só: *como manter distância?* Recuo, terreno,
 * alcance extra e punição a quem se aproxima. Nada aqui melhora o corpo a corpo dele.
 */

import type { ClassDef } from '@bb/engine'

export const ARQUEIRO: ClassDef = {
  id: 'arqueiro',
  name: 'Arqueiro',
  description:
    'Papel de alcance 3. Frágil por construção, rápido o bastante para dobrar quase todos, e ' +
    'inteiramente dependente de nunca ser alcançado.',
  weapons: ['bow'],
  // 20 verdes e 70 vermelhos: dois verdes a cada nove pontos, dez ciclos em 90.
  colorPerPoint: ['red', 'red', 'red', 'red', 'green', 'red', 'red', 'red', 'green'],
  skills: [
    {
      id: 'ar-tiro-certeiro',
      classId: 'arqueiro',
      tier: 10,
      name: 'Tiro Certeiro',
      description: '+15% de dano quando ataca à distância.',
      kind: 'passive',
      passive: {
        combat: [
          { when: { kind: 'attack-range', range: 'ranged' }, role: 'attacker', atkPct: 15 },
        ],
      },
    },
    {
      id: 'ar-recuo',
      classId: 'arqueiro',
      tier: 20,
      name: 'Recuo Tático',
      description: 'Afasta-se uma casa do alvo. Não fecha o movimento do turno.',
      kind: 'active',
      keepsMove: true,
      cooldown: 2,
      target: { shape: { kind: 'weapon-range' }, filter: 'enemy' },
      effects: [{ op: 'move-self', mode: 'away-from-target', distance: 1 }],
    },
    {
      id: 'ar-perfurante',
      classId: 'arqueiro',
      tier: 30,
      name: 'Flecha Perfurante',
      description: 'Causa 120% do ATK reduzindo a DEF do alvo em 30% durante o golpe.',
      kind: 'active',
      cooldown: 3,
      target: { shape: { kind: 'line', range: 3 }, filter: 'enemy' },
      effects: [{ op: 'damage', kind: 'physical', scale: 120, reduceDefensePct: 30 }],
    },
    {
      id: 'ar-passo-leve',
      classId: 'arqueiro',
      tier: 40,
      name: 'Passo Leve',
      description: 'Ignora o custo extra de terreno difícil.',
      kind: 'passive',
      passive: { ignoreRoughTerrain: true },
    },
    {
      id: 'ar-marca',
      classId: 'arqueiro',
      tier: 50,
      name: 'Marca do Caçador',
      description: 'Ao atacar, aplica −4 DEF e −4 SPD no alvo por 2 turnos. Não acumula.',
      kind: 'passive',
      passive: {
        onAttack: {
          targetMods: [
            { stat: 'def', flat: -4, duration: 2 },
            { stat: 'spd', flat: -4, duration: 2 },
          ],
          stacks: false,
        },
      },
    },
    {
      id: 'ar-olho-de-aguia',
      classId: 'arqueiro',
      tier: 60,
      name: 'Olho de Águia',
      description: '+1 de alcance da arma.',
      kind: 'passive',
      // Alcance 4 com movimento 2 é a assinatura da classe: ele atira de onde ninguém que
      // ande 2 consegue chegar em um turno, e o preço já foi pago na rolagem do Arco.
      passive: { bonusRange: 1 },
    },
    {
      id: 'ar-chuva',
      classId: 'arqueiro',
      tier: 70,
      name: 'Chuva de Flechas',
      description: 'Causa 90% do ATK numa cruz de raio 1 centrada no alvo.',
      kind: 'active',
      cooldown: 4,
      target: { shape: { kind: 'line', range: 3 }, filter: 'enemy' },
      effects: [
        { op: 'damage', kind: 'physical', scale: 90, area: { kind: 'cross', radius: 1 } },
      ],
    },
    {
      id: 'ar-distancia-segura',
      classId: 'arqueiro',
      tier: 80,
      name: 'Distância Segura',
      description: 'Recebe 20% menos dano de atacantes corpo a corpo.',
      kind: 'passive',
      // Não conserta ser alcançado — 20% de 110 ainda mata uma ficha de 70 de HP. Só compra
      // um turno quando o Guerreiro chega com o Instinto ainda não somado.
      passive: {
        combat: [
          { when: { kind: 'attack-range', range: 'melee' }, role: 'defender', damageTakenPct: 20 },
        ],
      },
    },
    {
      id: 'ar-tiro-rapido',
      classId: 'arqueiro',
      tier: 90,
      name: 'Tiro Rápido',
      description: 'Ataques básicos contra alvos sem aliados adjacentes acertam uma vez a mais.',
      kind: 'passive',
      // Condicionado a alvo isolado de propósito: sem a condição, isto empilharia com o golpe
      // duplo por SPD e o Arqueiro faria quatro golpes num turno.
      passive: {
        combat: [
          {
            when: { kind: 'target-has-no-adjacent-allies' },
            role: 'attacker',
            extraHits: 1,
          },
        ],
      },
    },
    {
      id: 'ar-tiro-fatal',
      classId: 'arqueiro',
      tier: 100,
      name: 'Tiro Fatal',
      description: 'Causa 250% do ATK ignorando 20 pontos de DEF.',
      kind: 'active',
      cooldown: 8,
      target: { shape: { kind: 'line', range: 3 }, filter: 'enemy' },
      effects: [{ op: 'damage', kind: 'physical', scale: 250, ignoreDefense: 20 }],
    },
  ],
}
