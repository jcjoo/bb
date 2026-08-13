/**
 * Guerreiro — bruiser corpo a corpo.
 *
 * Fica mais forte cercado: cada inimigo ao alcance é um bônus, e cada golpe recebido apressa
 * o próximo golpe dele. É a classe que transforma ser focado em vantagem, e a única cuja
 * ficha de referência é 45/45 — o eixo do meio, contra o qual papel e tank são medidos.
 *
 * Ficha de referência: `HP 100 · DEF 50 · RES 30 | ATK 100 · SPD 50 · SpATK 30`.
 * Com Espada (140%), leva 90 de um golpe maximizado e morre no segundo — o alvo de 2 golpes.
 *
 * As ressalvas de balanceamento estão em `docs/classes/Guerreiro.md` e **não foram
 * silenciosamente corrigidas aqui**: os números são os do documento, para o `sim` medir o que
 * está escrito em vez do que eu achei que deveria estar.
 */

import type { ClassDef } from '@bb/engine'

/** O bônus por unidade próxima, repetido nos pontos 10 e 60. */
const INSTINTO = {
  radius: 2,
  perEnemy: [
    { stat: 'atk', flat: 2 },
    { stat: 'def', flat: 2 },
  ],
  perAlly: [{ stat: 'res', flat: 2 }],
} as const

export const GUERREIRO: ClassDef = {
  id: 'guerreiro',
  name: 'Guerreiro',
  description:
    'Bruiser de espada. Ganha atributo por inimigo próximo, enfraquece quem ataca e acelera ' +
    'as próprias recargas apanhando.',
  weapons: ['sword'],
  // 45 verdes e 45 vermelhos: alternar ponto a ponto fecha exatamente, sem resto.
  colorPerPoint: ['red', 'green'],
  skills: [
    {
      id: 'gu-instinto',
      classId: 'guerreiro',
      tier: 10,
      name: 'Instinto de Batalha',
      description: '+2 ATK e +2 DEF por inimigo a até 2 casas, e +2 RES por aliado a até 2 casas.',
      kind: 'passive',
      passive: { perNearbyUnit: INSTINTO },
    },
    {
      id: 'gu-manobra',
      classId: 'guerreiro',
      tier: 20,
      name: 'Manobra Ofensiva',
      description: 'Ao atacar, aplica −5 ATK e −5 DEF no alvo por 1 turno. Não acumula.',
      kind: 'passive',
      passive: {
        onAttack: {
          targetMods: [
            { stat: 'atk', flat: -5, duration: 1 },
            { stat: 'def', flat: -5, duration: 1 },
          ],
          stacks: false,
        },
      },
    },
    {
      id: 'gu-ultimo-suspiro',
      classId: 'guerreiro',
      tier: 30,
      name: 'Último Suspiro',
      description: 'Restaura 50% do HP máximo.',
      kind: 'active',
      oncePerBattle: true,
      target: { shape: { kind: 'self' }, filter: 'ally-or-self' },
      effects: [{ op: 'heal', scale: 0, pctOfMax: 50 }],
    },
    {
      id: 'gu-espada-veloz',
      classId: 'guerreiro',
      tier: 40,
      name: 'Espada Veloz',
      description:
        'Revida a qualquer distância, se a própria SPD for maior que a de quem atacou.',
      kind: 'passive',
      passive: {
        counterattack: { anyRange: true, when: { kind: 'spd-advantage', amount: 1 } },
      },
    },
    {
      id: 'gu-corte-radiante',
      classId: 'guerreiro',
      tier: 50,
      name: 'Corte Radiante',
      description:
        'Causa 100% do ATK, reduz a DEF do alvo em 50% durante o golpe e restaura 50% do ' +
        'dano causado.',
      kind: 'active',
      cooldown: 5,
      tags: ['cut'],
      target: { shape: { kind: 'weapon-range' }, filter: 'enemy' },
      effects: [
        { op: 'damage', kind: 'weapon', scale: 100, reduceDefensePct: 50, lifestealPct: 50 },
      ],
    },
    {
      id: 'gu-instinto-2',
      classId: 'guerreiro',
      tier: 60,
      name: 'Instinto de Batalha II',
      description: '+2 ATK e +2 DEF por inimigo a até 2 casas, e +2 RES por aliado a até 2 casas.',
      kind: 'passive',
      passive: { perNearbyUnit: INSTINTO },
    },
    {
      id: 'gu-mantendo-posicao',
      classId: 'guerreiro',
      tier: 70,
      name: 'Mantendo Posição',
      description: 'Se não atacar no turno, dobra a própria SPD até o começo do turno seguinte.',
      kind: 'passive',
      passive: { onTurnEndWithoutAttack: { status: 'holding', duration: 1 } },
    },
    {
      id: 'gu-lideranca',
      classId: 'guerreiro',
      tier: 80,
      name: 'Liderança',
      description: 'Aliados a até 2 casas recebem +4 RES.',
      kind: 'passive',
      passive: { allyAura: { radius: 2, statMods: [{ stat: 'res', flat: 4 }] } },
    },
    {
      id: 'gu-perseveranca',
      classId: 'guerreiro',
      tier: 90,
      name: 'Perseverança',
      description: 'Sempre que for atacado, avança todas as recargas em 1.',
      kind: 'passive',
      // Sem `maxPerTurn`: é o número do documento. A ressalva 4 de `Guerreiro.md` mede o que
      // acontece sem teto, e o teto é uma edição de uma linha aqui quando for decidido.
      passive: { onAttacked: { advanceCooldowns: 1 } },
    },
    {
      id: 'gu-corte-dimensional',
      classId: 'guerreiro',
      tier: 100,
      name: 'Corte Dimensional',
      description: 'Causa 300% do ATK.',
      kind: 'active',
      cooldown: 10,
      tags: ['cut'],
      target: { shape: { kind: 'weapon-range' }, filter: 'enemy' },
      effects: [{ op: 'damage', kind: 'weapon', scale: 300 }],
    },
  ],
}
