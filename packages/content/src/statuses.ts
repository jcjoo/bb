/**
 * Catálogo de status.
 *
 * Status são o mecanismo pelo qual habilidades ativas deixam consequências para além do
 * turno em que foram usadas. Como não há MP (research.md §3.3), quase toda a expressividade
 * das ativas vem daqui — em vez de gastar recurso, uma habilidade deixa um estado.
 */

import type { StatusDef } from '@bb/engine'

export const STATUSES: readonly StatusDef[] = [
  // -- O Mago ---------------------------------------------------------------
  {
    id: 'emboldened',
    name: 'Envalentonado',
    description: 'Causa mais dano.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 15 }],
  },
  {
    id: 'barrier',
    name: 'Barreira',
    description: 'Recebe menos dano.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 20 }],
  },
  {
    id: 'as-above',
    name: 'Como em Cima',
    description: 'Um ataque básico extra neste turno.',
    kind: 'buff',
    extraActions: { count: 1, tag: 'attack' },
  },
  {
    id: 'accelerated',
    name: 'Acelerado',
    description: 'A próxima habilidade usada não entra em recarga.',
    kind: 'buff',
    skipNextCooldown: true,
  },

  // -- Guerreiro ------------------------------------------------------------
  {
    id: 'holding',
    name: 'Mantendo Posição',
    description: 'Dobra a SPD até o começo do próximo turno.',
    kind: 'buff',
    statMods: [{ stat: 'spd', pct: 100 }],
  },

  // -- Caminho da Espada ----------------------------------------------------
  {
    id: 'dashing',
    name: 'Disparada',
    description: '+1 de movimento neste turno.',
    kind: 'buff',
    bonusMove: 1,
  },
  {
    id: 'grappled',
    name: 'Agarrado',
    description: 'Não pode se mover. Continua podendo agir.',
    kind: 'debuff',
    preventsMove: true,
  },
  {
    id: 'cut-combo',
    name: 'Combo de Corte',
    description: 'Duas ações extras neste turno, exclusivas para habilidades de corte.',
    kind: 'buff',
    extraActions: { count: 2, tag: 'cut' },
  },

  // -- Guardião -------------------------------------------------------------
  {
    id: 'bulwark',
    name: 'Baluarte',
    description: 'Defesa e Resistência aumentadas.',
    kind: 'buff',
    statMods: [
      { stat: 'def', pct: 30 },
      { stat: 'res', pct: 30 },
    ],
  },
  {
    id: 'taunted',
    name: 'Provocado',
    description: 'Ataque reduzido contra quem não provocou.',
    kind: 'debuff',
    statMods: [{ stat: 'atk', pct: -20 }],
  },
  {
    id: 'exposed',
    name: 'Exposto',
    description: 'Defesa reduzida.',
    kind: 'debuff',
    statMods: [{ stat: 'def', pct: -25 }],
  },
  {
    id: 'stunned',
    name: 'Atordoado',
    description: 'Não pode agir.',
    kind: 'debuff',
    preventsAction: true,
  },

  // -- Genéricos dos arcanos -------------------------------------------------
  //
  // Ficam sem prefixo de caminho de propósito: "enraizado" é enraizado seja quem enraizou, e
  // status compartilhado é o que faz `target-has-status` virar linguagem comum entre arcanos.
  // A Força se beneficia de um alvo que a Imperatriz prendeu, e nenhuma das duas precisa
  // saber que a outra existe.
  {
    id: 'rooted',
    name: 'Enraizado',
    description: 'Não pode se mover.',
    kind: 'debuff',
    preventsMove: true,
  },
  {
    id: 'silenced',
    name: 'Silenciado',
    description: 'Não pode agir.',
    // O documento diz "não pode usar habilidades", e a engine só tem "não pode agir": a
    // diferença exigiria separar cota de ataque de cota de habilidade dentro do status.
    // Fica registrado como desvio — silêncio aqui é mais forte do que no papel.
    kind: 'debuff',
    preventsAction: true,
  },
  {
    id: 'weakened',
    name: 'Enfraquecido',
    description: 'Causa menos dano.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: -20 }],
  },
  {
    id: 'blessed',
    name: 'Abençoado',
    description: 'Causa mais dano.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 20 }],
  },
  {
    id: 'hastened',
    name: 'Apressado',
    description: '+2 de movimento.',
    kind: 'buff',
    bonusMove: 2,
  },
  {
    id: 'fervor',
    name: 'Fervor',
    description: 'Mais dano e mais movimento.',
    kind: 'buff',
    bonusMove: 1,
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 15 }],
  },
  {
    id: 'guarded',
    name: 'Guardado',
    description: 'Recebe bem menos dano.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 30 }],
  },
  {
    id: 'shielded',
    name: 'Protegido',
    description: 'O próximo dano recebido é quase todo absorvido.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 70 }],
  },
  {
    id: 'marked',
    name: 'Marcado',
    description: 'Recebe mais dano de todas as fontes.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: -25 }],
  },
  {
    id: 'bleeding',
    name: 'Sangrando',
    description: 'Perde HP no início de cada turno.',
    kind: 'debuff',
    damageOverTime: { kind: 'physical', flat: 60 },
  },
  {
    id: 'regen',
    name: 'Regeneração',
    description: 'Recupera HP no início de cada turno.',
    kind: 'buff',
    healOverTime: { flat: 60 },
  },

  // -- II — A Sacerdotisa ---------------------------------------------------
  {
    id: 'warded',
    name: 'Manto de Lua',
    description: 'Quase imune a ataques à distância.',
    kind: 'buff',
    combat: [
      { when: { kind: 'attack-range', range: 'ranged' }, role: 'defender', damageTakenPct: 70 },
    ],
  },
  {
    id: 'veiled',
    name: 'Atrás do Véu',
    description: 'Recebe muito menos dano.',
    // "Não pode ser alvo de nada" não existe como primitiva — seria uma regra de seleção de
    // alvo, não um modificador. Vira redução alta: o efeito prático de um turno inteiro é o
    // mesmo, sem mexer na legalidade das jogadas.
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 80 }],
  },
  {
    id: 'presaged',
    name: 'Presságio',
    description: 'O próximo dano que causar cai pela metade.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: -50 }],
    consumeOnAttack: true,
  },
  {
    id: 'insight',
    name: 'Conhecer',
    description: 'Seus ataques ignoram parte da defesa do alvo.',
    kind: 'buff',
    // Era "ignora a defesa vinda da armadura". A armadura saiu do jogo, e a fonte que
    // sobrou com o mesmo papel — defesa que não veio dos pontos do jogador — é `passives`.
    combat: [{ when: { kind: 'always' }, role: 'attacker', ignoreDefenseFrom: ['passives'] }],
  },

  // -- IV — O Imperador -----------------------------------------------------
  {
    id: 'unshaken',
    name: 'Ordem',
    description: 'Defesa firme: mais DEF e RES.',
    kind: 'buff',
    statMods: [
      { stat: 'def', pct: 20 },
      { stat: 'res', pct: 20 },
    ],
  },
  {
    id: 'curfew',
    name: 'Toque de Recolher',
    description: 'Movimento reduzido.',
    kind: 'debuff',
    bonusMove: -2,
  },

  // -- VI — Os Amantes ------------------------------------------------------
  {
    id: 'sworn',
    name: 'Voto',
    description: 'Mais dano e mais defesa junto do par.',
    kind: 'buff',
    combat: [
      { when: { kind: 'always' }, role: 'attacker', atkPct: 15 },
      { when: { kind: 'always' }, role: 'defender', damageTakenPct: 15 },
    ],
  },

  // -- VII — O Carro --------------------------------------------------------
  {
    id: 'momentum',
    name: 'Ímpeto',
    description: 'Mais dano enquanto o avanço não para.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 20 }],
  },

  // -- VIII — A Força -------------------------------------------------------
  {
    id: 'subdued',
    name: 'Domado',
    description: 'Cada turno preso cobra o dano.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: -25 }],
  },

  // -- IX — O Eremita -------------------------------------------------------
  {
    id: 'revealed',
    name: 'Revelado',
    description: 'Não se esconde, e recebe mais dano.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: -20 }],
  },
  {
    id: 'lone-blessing',
    name: 'Palavra do Velho',
    description: 'Os bônus da solidão, emprestados.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 20 }],
    ignoreLosBlock: true,
  },

  // -- X — A Roda da Fortuna ------------------------------------------------
  //
  // As quatro posições da roda. No documento ela gira sozinha a cada turno; a engine não tem
  // gancho de "início do turno concede status", então quem gira é o jogador — as ativas de
  // ponto 10 e 15 são a manivela. O desvio está registrado em `wheel.ts`.
  {
    id: 'wheel-rise',
    name: 'Ascensão',
    description: 'Posição da roda: +20% de dano.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 20 }],
  },
  {
    id: 'wheel-crown',
    name: 'Coroa',
    description: 'Posição da roda: −20% de dano recebido.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 20 }],
  },
  {
    id: 'wheel-fall',
    name: 'Queda',
    description: 'Posição da roda: seus tiros atravessam quem está no caminho.',
    kind: 'buff',
    ignoreLosBlock: true,
  },
  {
    id: 'wheel-bottom',
    name: 'Fundo',
    description: 'Posição da roda: a próxima habilidade não entra em recarga.',
    kind: 'buff',
    skipNextCooldown: true,
  },
  {
    id: 'wheel-free',
    name: 'Roda Livre',
    description: 'As quatro posições ao mesmo tempo.',
    kind: 'buff',
    ignoreLosBlock: true,
    skipNextCooldown: true,
    combat: [
      { when: { kind: 'always' }, role: 'attacker', atkPct: 20 },
      { when: { kind: 'always' }, role: 'defender', damageTakenPct: 20 },
    ],
  },

  // -- XI — A Justiça -------------------------------------------------------
  {
    id: 'measured',
    name: 'Medida',
    description: 'Não pode passar da medida: dano bem menor.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: -30 }],
  },
  {
    id: 'sentenced',
    name: 'Sentença',
    description: 'Todo dano que causa, também recebe.',
    // O ideal seria reagir ao dano causado; sem gancho de "ao causar dano", a cobrança vira
    // parcela no início do turno. O sinal é o mesmo: atacar sob sentença dói.
    kind: 'debuff',
    damageOverTime: { kind: 'physical', flat: 90 },
  },
  {
    id: 'weighed',
    name: 'Pesado na Balança',
    description: 'Recebe mais dano de quem o pesou.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: -25 }],
  },

  // -- XII — O Enforcado ----------------------------------------------------
  {
    id: 'suspended',
    name: 'Suspenso',
    description: 'O que ia acontecer acontece um turno depois.',
    kind: 'debuff',
    damageOverTime: { kind: 'magical', flat: 110 },
  },
  {
    id: 'hanged',
    name: 'Pendurado',
    description: 'Não age.',
    kind: 'debuff',
    preventsAction: true,
  },
  {
    id: 'inverted',
    name: 'Invertido',
    description: 'O mundo ao contrário: causa menos dano.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: -25 }],
  },
  {
    id: 'halo',
    name: 'Halo',
    description: 'Recebe menos dano enquanto espera.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 20 }],
  },

  // -- XIII — A Morte -------------------------------------------------------
  {
    id: 'doomed',
    name: 'Passagem Estreita',
    description: 'Marcado para o fim: recebe muito mais dano.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: -40 }],
  },
  {
    id: 'reaped',
    name: 'Colheita',
    description: 'O que morreu virou força.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 25 }],
  },

  // -- XIV — A Temperança ---------------------------------------------------
  {
    id: 'mixed',
    name: 'Mistura',
    description: 'O próximo golpe bate na defesa mais fraca do alvo.',
    // "Metade físico, metade mágico" precisaria de dois cálculos por golpe. O efeito que o
    // jogador percebe — a armadura errada não protege — sai de `vsLowestDefense`.
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', vsLowestDefense: true }],
    consumeOnAttack: true,
  },
  {
    id: 'channeled',
    name: 'Canal',
    description: 'Recebe uma parcela de cura por turno.',
    kind: 'buff',
    healOverTime: { flat: 45 },
  },

  // -- XV — O Diabo ---------------------------------------------------------
  {
    id: 'chained',
    name: 'Acorrentado',
    description: 'A corrente cobra: recebe mais dano e não escapa fácil.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: -25 }],
    bonusMove: -1,
  },
  {
    id: 'tempted',
    name: 'Tentação',
    description: 'Causa mais dano agora e paga depois.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 30 }],
    damageOverTime: { kind: 'magical', flat: 140 },
  },
  {
    id: 'bloodpact',
    name: 'Sangue por Poder',
    description: 'O que foi pago em HP volta como dano.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: 25 }],
  },

  // -- XVI — A Torre --------------------------------------------------------
  {
    id: 'burning',
    name: 'Em Chamas',
    description: 'Perde HP no início de cada turno.',
    kind: 'debuff',
    damageOverTime: { kind: 'magical', flat: 90 },
  },
  {
    id: 'cracked',
    name: 'Rachado',
    description: 'DEF e RES bem menores.',
    kind: 'debuff',
    statMods: [
      { stat: 'def', pct: -30 },
      { stat: 'res', pct: -30 },
    ],
  },

  // -- XVII — A Estrela -----------------------------------------------------
  {
    id: 'hopeful',
    name: 'Esperança',
    description: 'A cura chega em parcelas fortes.',
    kind: 'buff',
    healOverTime: { flat: 110 },
  },

  // -- XVIII — A Lua --------------------------------------------------------
  {
    id: 'dazed',
    name: 'Confuso',
    description: 'Erra o alvo verdadeiro: causa menos dano.',
    kind: 'debuff',
    combat: [{ when: { kind: 'always' }, role: 'attacker', atkPct: -25 }],
  },

  // -- XX — O Julgamento ----------------------------------------------------
  {
    id: 'judged',
    name: 'Julgado',
    description: 'A conta é cobrada em parcelas.',
    kind: 'debuff',
    damageOverTime: { kind: 'magical', flat: 100 },
  },
  {
    id: 'raised',
    name: 'Erguido',
    description: 'Recupera o que perdeu, aos poucos.',
    kind: 'buff',
    healOverTime: { flat: 100 },
  },
  {
    id: 'sanctified',
    name: 'Santificado',
    description: 'Protegido pela trombeta.',
    kind: 'buff',
    combat: [{ when: { kind: 'always' }, role: 'defender', damageTakenPct: 40 }],
  },
]

export const STATUS_MAP: ReadonlyMap<string, StatusDef> = new Map(
  STATUSES.map((status) => [status.id, status]),
)
