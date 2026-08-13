/**
 * Constantes de balanceamento.
 *
 * Os números aqui não são gosto: quase todos são consequência dos **alvos de golpes** do 5v5
 * (`docs/classes/README.md`) — papel morre em 1 golpe básico, bruiser em 2, e tank é imune ao
 * básico e depende de habilidade que fure defesa. Mexer em um sem refazer a conta dos outros
 * quebra os três.
 */

/**
 * Piso de todo atributo, antes de qualquer ganho.
 *
 * É 30, não 1: o piso é 30% do teto, então nenhuma build é indefensável por omissão e a faixa
 * útil de todo atributo é 30–100. A diferença entre abandonar e maximizar é 3,3×, e não ordens
 * de grandeza.
 *
 * Com dano por subtração e rolagem de arma em 100%, isso significa que **atacante e defensor
 * sorteiam da mesma faixa**: ATK 100 contra DEF 100 é zero. Ver `damage.ts`.
 */
export const BASE_STAT = 30

/**
 * Teto de atributo **na ficha**.
 *
 * Linha de desenho, não trava de motor: nenhuma build pode ser montada com um atributo acima
 * disso antes do combate. Bônus de habilidade passam à vontade — o Instinto de Batalha leva o
 * ATK do Guerreiro a 112 com três inimigos por perto, e está correto.
 *
 * O par `BASE_STAT`/`STAT_CAP` é o que fixa os pools: 30 de piso × 3 atributos + 2 por ponto.
 */
export const STAT_CAP = 100

/**
 * Quanto cada ponto de atributo concede.
 *
 * Um número só, igual para todos os atributos — e essa uniformidade é uma mudança de regime.
 * O modelo anterior dava pesos diferentes por atributo (`hp: 16, def: 2, atk: 1`) porque com
 * lutas de 5+ golpes a DEF valia ~9× o HP e ele virava atributo-armadilha.
 *
 * Com os alvos de 1 a 3 golpes isso deixou de ser verdade: a vantagem da DEF sobre o HP **é o
 * número de golpes da luta**, porque DEF economiza dano por golpe e HP economiza uma vez só.
 * Medido no bruiser (HP 100, DEF 50, dano cru 100), DEF vale **2,5×** HP — mais que os 1,25×
 * de quando a Espada rolava 140%, e ainda dentro do que um mesmo pool aguenta.
 *
 * A vigiar: a razão cresce conforme a DEF se aproxima do dano cru, e passa dos 100 de DEF ela é
 * infinita. Se o meta convergir para builds de DEF alta, o HP volta a ser atributo-armadilha e
 * o peso por ponto tem que voltar a ser diferente por atributo.
 */
export const STAT_POINT_GAIN = 2

/** Pontos de classe concedidos por nível. */
export const POINTS_PER_LEVEL = 1

/** Investimento máximo numa classe. Igual ao nível máximo: dá para gastar tudo numa só. */
export const MAX_CLASS_POINTS = 100

/**
 * Quantas classes uma build pode misturar.
 *
 * Três é o mesmo número do sistema de caminhos que isto substituiu, e a repetição não é
 * preguiça: três é o menor número em que a mistura vira uma **leitura** em vez de uma soma —
 * uma principal, uma de apoio e um respingo. Com duas, toda build é um híbrido; com quatro,
 * ninguém chega ao tier 40 de nada.
 *
 * A diferença para os caminhos é a moeda: lá eram pontos de trilha **mais** uma moeda separada
 * de atributos. Aqui o mesmo ponto que compra profundidade é o que deixa de comprar atributo.
 */
export const MAX_CLASSES_PER_BUILD = 3

/**
 * Habilidades por classe, uma a cada dez pontos.
 *
 * Fixo e verificado no catálogo. É o que deixa 90 pontos de atributo, e 90 é o número que a
 * divisão verde/vermelho das classes precisa fechar.
 */
export const SKILLS_PER_CLASS = 10
export const SKILL_TIER_STEP = 10

/** Pontos de atributo que uma classe concede: 100 menos os pontos de habilidade. */
export const STAT_POINTS_PER_CLASS = MAX_CLASS_POINTS - SKILLS_PER_CLASS

/** Níveis em que existem salas de PvP. O nível 50 saiu junto com as builds de três caminhos. */
export const LEVELS = [100] as const

/**
 * Fração da rolagem preservada ao usar uma arma que a classe não concede.
 *
 * A arma continua utilizável — o jogo não esconde a opção —, mas com todas as rolagens em 100%
 * a metade é a diferença entre 100% e 50%: um ATK maximizado passa a causar 50 de dano cru, o
 * que não fura nem a DEF de um bruiser. Sem proficiência a build sai dos alvos de golpes
 * inteira, e é para isso que a penalidade serve.
 */
export const NON_PROFICIENT_ROLL_PCT = 50

/** Gauge necessário para agir na barra de iniciativa. Ver research.md §3.4. */
export const GAUGE_THRESHOLD = 100

/**
 * Compressão da velocidade na barra de iniciativa.
 *
 * A barra acumula `GAUGE_BASE + spd × GAUGE_SPD_WEIGHT / 100` por tick, não `spd` cru.
 *
 * Sem a compressão, SPD é estritamente dominante: frequência de turno multiplica *tudo* o que
 * a unidade faz. Com a faixa de 30 a 100, a razão bruta de SPD chega a 3,3×; comprimida, vira
 * ~1,6× em turnos. E a SPD já paga duas vezes fora daqui — golpe duplo e o gatilho da Espada
 * Veloz —, então a barra é o lugar certo para segurá-la.
 */
export const GAUGE_BASE = 50
export const GAUGE_SPD_WEIGHT = 50

/**
 * Razão de SPD que concede o golpe duplo.
 *
 * Regra do jogo: o dobro da SPD do oponente bate duas vezes.
 *
 * **Ressalva registrada** (`docs/classes/README.md`, questão aberta 6): com piso 30 e teto 100,
 * só se dobra quem está em SPD ≤ 50, e 11 pontos vermelhos compram imunidade permanente. A
 * regra do Fire Emblem Heroes — de onde a fórmula de dano veio — é por **diferença**, não por
 * razão. Trocar `DOUBLE_ATTACK_RATIO` por um limiar de diferença é uma edição de uma linha
 * aqui mais uma em `resolveAttack`.
 */
export const DOUBLE_ATTACK_RATIO = 2

/** Custo de movimento por tipo de terreno. `null` = intransponível. */
export const TERRAIN_COST = {
  plain: 1,
  rough: 2,
  wall: null,
  breakable: null,
} as const

/** HP padrão de um obstáculo quebrável. Ver research.md §3.7 (D12). */
export const BREAKABLE_HP = 40

/** Limite de turnos antes de uma batalha ser declarada empate. Rede de segurança do `sim`. */
export const MAX_TURNS = 400
