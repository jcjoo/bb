/**
 * Tipos centrais da engine.
 *
 * Regra que atravessa este arquivo inteiro: conteúdo é *dado*, não código (research.md §7).
 * Nenhum tipo aqui carrega função — habilidades são estruturas declarativas interpretadas
 * pelo executor de efeitos. É o que permite o catálogo de caminhos crescer sem que a engine
 * mude.
 */

// ---------------------------------------------------------------------------
// Atributos
// ---------------------------------------------------------------------------

export type StatKey = 'hp' | 'atk' | 'spatk' | 'def' | 'res' | 'spd'

export const STAT_KEYS: readonly StatKey[] = ['hp', 'atk', 'spatk', 'def', 'res', 'spd']

export type Stats = Record<StatKey, number>
export type PartialStats = Partial<Stats>

export type DamageKind = 'physical' | 'magical'

/**
 * De onde um ponto de atributo veio.
 *
 * O modelo antigo somava tudo num número só e jogava a origem fora — e aí uma habilidade
 * como "ignora a armadura" era inexprimível, porque a armadura tinha deixado de existir
 * como conceito no momento em que virou `+18 DEF`.
 *
 * Guardar a procedência é o que permite uma habilidade falar de *fonte* em vez de só de
 * quantidade. Custa um registro por atributo e destrava uma família inteira de efeitos.
 */
export type StatSource = 'base' | 'points' | 'class' | 'weapon' | 'passives'

export const STAT_SOURCES: readonly StatSource[] = ['base', 'points', 'class', 'weapon', 'passives']

/** Quanto cada fonte contribuiu para cada atributo. */
export type StatBreakdown = Record<StatKey, Record<StatSource, number>>

/** Qual atributo ataca e qual defende, por tipo de dano. */
export const DAMAGE_STATS: Record<DamageKind, { attack: StatKey; defense: StatKey }> = {
  physical: { attack: 'atk', defense: 'def' },
  magical: { attack: 'spatk', defense: 'res' },
}

// ---------------------------------------------------------------------------
// Geometria
// ---------------------------------------------------------------------------

export interface Pos {
  readonly x: number
  readonly y: number
}

/** As quatro direções ortogonais, em ordem canônica. Sem diagonal (research.md §3.6). */
export const DIRECTIONS: readonly Pos[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
]

// ---------------------------------------------------------------------------
// Terreno
// ---------------------------------------------------------------------------

export type TerrainKind = 'plain' | 'rough' | 'wall' | 'breakable'

export interface MapDef {
  readonly id: string
  readonly name: string
  readonly width: number
  readonly height: number
  /** Row-major, comprimento = width * height. */
  readonly tiles: readonly TerrainKind[]
  /** Casas iniciais por time, na ordem dos slots. */
  readonly spawns: readonly [readonly Pos[], readonly Pos[]]
  /** Formatos suportados por este mapa (1 a 5). */
  readonly formats: readonly number[]
}

// ---------------------------------------------------------------------------
// Equipamento
// ---------------------------------------------------------------------------

export type WeaponKind =
  | 'sword'
  | 'axe'
  | 'lance'
  | 'dagger'
  | 'bow'
  | 'crossbow'
  | 'staff'
  | 'tome'

export interface WeaponDef {
  readonly id: string
  readonly name: string
  readonly kind: WeaponKind
  /**
   * Rolagem base, em pontos percentuais do atributo de ataque. 140 = 140%.
   *
   * Substituiu o Might flat, e a diferença é estrutural: um valor somado ao atributo dá o
   * mesmo bônus para quem investiu e para quem não investiu; um multiplicador escala com a
   * build, que é o que a fórmula do FEH pede.
   *
   * **Invariante de desenho:** `ATK máximo × roll` tem que passar do teto de DEF. Com ATK 100
   * e DEF ≤ 100, isso significa `roll` ≥ ~140 em pelo menos uma arma — senão um tank
   * maximizado leva zero de tudo e o alvo de 3 golpes deixa de existir.
   *
   * **O alcance é pago aqui.** Espada 140 a uma casa, Arco 100 a três: sem isso o Arco domina
   * a Espada por definição, porque tem o mesmo movimento e o mesmo tipo de dano.
   */
  readonly roll: number
  readonly damageKind: DamageKind
  /**
   * Movimento em casas. Única fonte de movimento fora das passivas — a armadura saiu.
   *
   * O padrão é 2. **+1 é a vantagem mais cara do jogo**: é a diferença entre alcançar e não
   * alcançar, e nenhuma outra estatística decide tanto uma partida.
   */
  readonly move: number
  /**
   * Alcance máximo. 1 = corpo a corpo (4 casas adjacentes).
   * Acima de 1 = somente em linha reta (research.md §3.8).
   */
  readonly range: number
  readonly stats?: PartialStats
}

// ---------------------------------------------------------------------------
// Condições — a linguagem de gatilhos do conteúdo
// ---------------------------------------------------------------------------

export type Condition =
  | { readonly kind: 'always' }
  | { readonly kind: 'self-hp-below'; readonly pct: number }
  | { readonly kind: 'self-hp-above'; readonly pct: number }
  | { readonly kind: 'target-hp-below'; readonly pct: number }
  | { readonly kind: 'target-hp-above'; readonly pct: number }
  | { readonly kind: 'spd-advantage'; readonly amount: number }
  | { readonly kind: 'weapon-is'; readonly kinds: readonly WeaponKind[] }
  | { readonly kind: 'attack-range'; readonly range: 'melee' | 'ranged' }
  | { readonly kind: 'self-has-no-adjacent-allies' }
  /** Pelo menos N inimigos adjacentes a quem tem a passiva. */
  | { readonly kind: 'self-adjacent-enemies'; readonly atLeast: number }
  | { readonly kind: 'target-has-no-adjacent-allies' }
  | { readonly kind: 'has-status'; readonly status: string }
  | { readonly kind: 'target-has-status'; readonly status: string }
  | { readonly kind: 'not'; readonly of: Condition }
  | { readonly kind: 'all'; readonly of: readonly Condition[] }
  | { readonly kind: 'any'; readonly of: readonly Condition[] }

// ---------------------------------------------------------------------------
// Alvos e áreas
// ---------------------------------------------------------------------------

export type TargetShape =
  /** A própria unidade. */
  | { readonly kind: 'self' }
  /** Onde quer que a arma equipada alcance. */
  | { readonly kind: 'weapon-range' }
  /** As 4 casas ortogonalmente adjacentes. */
  | { readonly kind: 'adjacent' }
  /** Linha reta nas 4 direções, até `range`. */
  | {
      readonly kind: 'line'
      readonly range: number
      /**
       * A linha atravessa obstáculos em vez de parar neles.
       *
       * Unidades continuam parando a linha: o que atravessa é a pedra, não a pessoa.
       */
      readonly pierce?: boolean
      /**
       * Alcance somado por obstáculo atravessado.
       *
       * É a inversão que define o Raio Arcano: o mesmo terreno que encurta todo o resto do
       * jogo é o que o alonga. Sem `pierce`, não faz nada.
       */
      readonly rangePerObstacle?: number
    }
  /** Distância de Manhattan até `range`, ignorando linha reta. */
  | { readonly kind: 'radius'; readonly range: number }

export type TargetFilter =
  | 'enemy'
  | 'ally'
  | 'ally-or-self'
  | 'any-unit'
  | 'empty'
  | 'breakable'
  /** Casas cujo terreno está em `terrain`. Sem a lista, qualquer terreno serve. */
  | 'terrain'
  /** Qualquer casa dentro do tabuleiro. Só faz sentido num alvo secundário de direção. */
  | 'any-tile'

/**
 * O segundo alvo de uma habilidade, escolhido **entre as casas adjacentes ao primeiro**.
 *
 * Existe porque há verbos que uma casa só não expressa. "Empurra ou puxa" é uma direção, não
 * um alvo; "troca duas unidades quaisquer" são dois alvos. Amarrar o segundo ao primeiro é o
 * que mantém a coisa jogável — a UI pede dois cliques, não uma caixa de diálogo.
 */
export interface SecondaryTarget {
  readonly filter: TargetFilter
  readonly terrain?: readonly TerrainKind[]
}

export interface TargetSpec {
  readonly shape: TargetShape
  readonly filter: TargetFilter
  /** Terrenos aceitos quando `filter` é `'terrain'`. */
  readonly terrain?: readonly TerrainKind[]
  /** Se a linha de tiro precisa estar livre. Default true para formas à distância. */
  readonly requiresLos?: boolean
  readonly secondary?: SecondaryTarget
}

/** Como um efeito se espalha a partir da casa alvo. */
export type AreaShape =
  | { readonly kind: 'single' }
  /** As N casas atrás do alvo, na direção do ataque. */
  | { readonly kind: 'behind-target'; readonly size: number }
  /** Distância de Manhattan a partir do alvo. */
  | { readonly kind: 'radius'; readonly radius: number }
  /** Cruz ortogonal centrada no alvo. */
  | { readonly kind: 'cross'; readonly radius: number }
  /** Todas as casas da linha entre quem age e o alvo, e além. */
  | { readonly kind: 'line-through'; readonly length: number }
  /** As 4 casas adjacentes a quem age. */
  | { readonly kind: 'self-adjacent' }
  /**
   * As 8 casas ao redor de quem age, **incluindo diagonais**.
   *
   * É a única coisa no jogo que enxerga diagonal — movimento, alcance e linha de tiro são
   * todos ortogonais (research.md §3.6). A exceção é deliberada: um golpe giratório que
   * deixasse as quatro diagonais de fora seria estranho de olhar e fácil de explorar.
   */
  | { readonly kind: 'surrounding' }

/**
 * Quem, dentro da área, o efeito atinge.
 *
 * O padrão é `'all'` porque foi assim que a engine sempre se comportou, e mudá-lo em
 * silêncio reescreveria o catálogo inteiro. Um buff em área **precisa** declarar `'allies'`:
 * sem isso, "Envalentonar num raio de 2" também envalentona quem está do outro lado.
 */
export type AffectFilter = 'all' | 'allies' | 'enemies'

// ---------------------------------------------------------------------------
// Efeitos primitivos
// ---------------------------------------------------------------------------

/**
 * O conjunto fechado de primitivas. Um caminho novo só exige código quando precisa de uma
 * primitiva que não existe — e a primitiva nova fica disponível para todos os caminhos
 * seguintes (research.md §7).
 */
export type Effect =
  | {
      readonly op: 'damage'
      /** `weapon` usa o tipo de dano da arma equipada. */
      readonly kind: DamageKind | 'weapon'
      /** Percentual do atributo de ataque. 100 = dano normal. */
      readonly scale: number
      readonly flat?: number
      readonly area?: AreaShape
      /** Calcula contra a menor entre DEF e RES do alvo. */
      readonly vsLowestDefense?: boolean
      /** Ignora N pontos da defesa do alvo. */
      readonly ignoreDefense?: number
      /** Ignora a defesa que veio destas fontes. Ver `StatSource`. */
      readonly ignoreDefenseFrom?: readonly StatSource[]
      /**
       * Reduz a defesa do alvo em N% **só durante este golpe**.
       *
       * Não é `ignoreDefense`: aquele é um número absoluto que envelhece a cada
       * rebalanceamento, este escala com a defesa que o alvo realmente montou. É a primitiva
       * que faz uma classe corpo a corpo ter resposta para tank sem que a resposta seja "mais
       * ATK" — e, num jogo de dano por subtração, é a única forma de furar defesa que não
       * quebra os alvos de golpes.
       */
      readonly reduceDefensePct?: number
      /** Cura quem usou em N% do dano efetivamente causado. */
      readonly lifestealPct?: number
    }
  | {
      readonly op: 'heal'
      /** Percentual do SpATK de quem cura. */
      readonly scale: number
      readonly flat?: number
      /** Percentual do HP máximo do alvo. Cura que não depende de atributo mágico. */
      readonly pctOfMax?: number
      readonly area?: AreaShape
    }
  | {
      readonly op: 'status'
      readonly status: string
      readonly duration: number
      readonly area?: AreaShape
      readonly affects?: AffectFilter
    }
  | {
      readonly op: 'clear-status'
      readonly area?: AreaShape
      readonly affects?: AffectFilter
    }
  | {
      readonly op: 'stat-mod'
      readonly stat: StatKey
      readonly flat?: number
      readonly pct?: number
      readonly duration: number
      readonly area?: AreaShape
      readonly affects?: AffectFilter
    }
  | {
      /**
       * Troca dois atributos da unidade alvo por `duration` turnos.
       *
       * Não é um `stat-mod` com número escrito à mão porque a troca depende do valor que os
       * dois atributos têm **no momento do uso** — escrever "+40 ATK" seria congelar uma
       * build específica dentro do conteúdo.
       */
      readonly op: 'swap-stats'
      readonly a: StatKey
      readonly b: StatKey
      readonly duration: number
    }
  | {
      /** Desloca a unidade do alvo primário na direção do alvo secundário. */
      readonly op: 'shift'
      readonly distance: number
    }
  /** Troca de lugar as unidades do alvo primário e do secundário. */
  | { readonly op: 'swap-targets' }
  | {
      /**
       * Converte terreno segundo uma tabela. Cada casa vira o que `map` disser do que ela é
       * hoje; o que não estiver na tabela fica como está.
       */
      readonly op: 'transmute'
      readonly map: Readonly<Partial<Record<TerrainKind, TerrainKind>>>
      readonly area?: AreaShape
    }
  | {
      readonly op: 'move-self'
      readonly mode:
        | 'to-target'
        | 'swap'
        | 'behind-target'
        | 'toward-target'
        /** Afasta-se do alvo. É o "Recuar" do Caminho da Espada. */
        | 'away-from-target'
      readonly distance?: number
    }
  | {
      readonly op: 'push'
      readonly distance: number
      readonly area?: AreaShape
    }
  | {
      readonly op: 'pull'
      readonly distance: number
      /**
       * Em vez de puxar em linha, traz o alvo para a casa livre adjacente a quem agiu.
       *
       * O puxão em linha exige alinhamento ortogonal e para na primeira coisa que encontra —
       * o que faz "traga o aliado até mim" falhar exatamente nas posições em que ele seria
       * útil. `distance` continua valendo como o alcance máximo do chamado.
       */
      readonly toAdjacent?: boolean
    }
  | {
      readonly op: 'gauge'
      /** Positivo adianta o turno do alvo, negativo atrasa. */
      readonly amount: number
      readonly area?: AreaShape
    }
  | {
      readonly op: 'terrain'
      readonly to: TerrainKind
      readonly area: AreaShape
      /** Turnos até reverter. Ausente = permanente. */
      readonly duration?: number
    }

// ---------------------------------------------------------------------------
// Habilidades
// ---------------------------------------------------------------------------

/**
 * Modificador de combate concedido por uma passiva. Aplicado quando `when` é satisfeita e
 * a unidade está no papel `role`.
 *
 * A distinção entre `atkPct` e `flatDamage` é significativa e está documentada em
 * research.md §3.5: `atkPct` entra no passo 2 (somatório percentual) e `flatDamage` no
 * passo 4 (depois da multiplicação).
 */
export interface CombatModifier {
  readonly when: Condition
  readonly role: 'attacker' | 'defender'
  /** Pontos percentuais somados ao multiplicador de dano. */
  readonly atkPct?: number
  /** Dano flat somado depois da multiplicação. */
  readonly flatDamage?: number
  /** Pontos percentuais de redução do dano recebido. */
  readonly damageTakenPct?: number
  /** Pontos percentuais somados à própria defesa, no papel de defensor. */
  readonly defensePct?: number
  /** Ignora N pontos da defesa do alvo. */
  readonly ignoreDefense?: number
  /** Ignora a defesa que veio destas fontes. Ver `StatSource`. */
  readonly ignoreDefenseFrom?: readonly StatSource[]
  /** Ataques básicos acertam N vezes a mais. */
  readonly extraHits?: number
  /** Troca o atributo usado no ataque e/ou na defesa. */
  readonly useStatInstead?: {
    readonly attack?: StatKey
    readonly defense?: StatKey
  }
  /** Calcula contra a menor entre DEF e RES do alvo. */
  readonly vsLowestDefense?: boolean
  /**
   * Ataca com o maior entre ATK e SpATK, seja qual for o tipo de dano.
   *
   * Combinado com `vsLowestDefense`, é o tier 100 do Mago: as duas metades da build deixam
   * de competir entre si, e a escolha de arma deixa de decidir qual atributo importa.
   */
  readonly useHighestAttack?: boolean
}

/** Um ganho de atributo: flat, percentual, ou os dois. */
export interface StatDelta {
  readonly stat: StatKey
  readonly flat?: number
  readonly pct?: number
}

export interface PassiveDef {
  readonly grantsProficiency?: readonly WeaponKind[]
  /** Modificadores permanentes de atributo. `pct` é sobre o valor base resolvido. */
  readonly statMods?: readonly StatDelta[]
  readonly combat?: readonly CombatModifier[]
  /** Ataques à distância ignoram unidades na linha de tiro. */
  readonly ignoreLosBlock?: boolean
  /** Movimento adicional, somado ao da armadura. */
  readonly bonusMove?: number
  /** Alcance adicional da arma. Só faz efeito em armas de longo alcance. */
  readonly bonusRange?: number
  /** Ignora o custo extra de terreno difícil. */
  readonly ignoreRoughTerrain?: boolean
  /** Ações extras por turno. */
  readonly extraActions?: ActionGrant
  /**
   * Revide estendido.
   *
   * O revide **básico não passa por aqui**: toda unidade revida um atacante que esteja ao
   * alcance da arma dela, sem habilidade nenhuma (`applyCounterattack`). Este bloco só existe
   * para as exceções que ampliam a regra.
   */
  readonly counterattack?: {
    /**
     * Revida a qualquer distância, mesmo fora do alcance da própria arma.
     *
     * É a Espada Veloz do Guerreiro. Apaga a vantagem de alcance de quem atacou, então quase
     * sempre quer vir com `when` — sem condição, uma classe corpo a corpo passa a bater em
     * arqueiro de graça e o alcance deixa de ser uma escolha.
     */
    readonly anyRange?: boolean
    /** Condição avaliada com o revidador como `self` e o atacante como `target`. */
    readonly when?: Condition
  }

  /**
   * Atributos que escalam com quem está por perto.
   *
   * Contado no momento do uso, nunca acumulado em estado: uma unidade que sai de perto
   * devolve o bônus na hora. É o Instinto de Batalha — a classe fica mais dura exatamente
   * quando é focada, o que torna cercá-la uma decisão em vez de uma execução.
   */
  readonly perNearbyUnit?: {
    readonly radius: number
    /** Ganho por inimigo dentro do raio. */
    readonly perEnemy?: readonly StatDelta[]
    /** Ganho por aliado dentro do raio. */
    readonly perAlly?: readonly StatDelta[]
  }

  /** Concede atributos a **aliados** dentro do raio. Não afeta quem carrega a passiva. */
  readonly allyAura?: {
    readonly radius: number
    readonly statMods: readonly StatDelta[]
  }

  /**
   * Aplica modificadores no alvo depois de um ataque básico.
   *
   * A ordem importa e é o que dá sentido a iniciar: os modificadores entram **antes** do
   * revide, então quem ataca primeiro luta contra um alvo já enfraquecido, e quem revida não.
   */
  readonly onAttack?: {
    readonly targetMods: readonly (StatDelta & { readonly duration: number })[]
    /** Se uma segunda aplicação empilha com a primeira. */
    readonly stacks?: boolean
  }

  /** Reage a ter sido atacado. */
  readonly onAttacked?: {
    /** Avança todas as recargas em N. */
    readonly advanceCooldowns?: number
    /**
     * Teto de disparos por turno.
     *
     * Sem teto, num 5v5 a passiva dispara ~3 vezes por rodada e uma recarga de 5 vira 1,5 —
     * a habilidade deixa de ter custo sem que nada no texto dela diga isso.
     */
    readonly maxPerTurn?: number
  }

  /**
   * Ganha um status ao terminar o turno **sem ter atacado**.
   *
   * É a única coisa no jogo que premia não atacar, e existe para um caso estreito: a classe
   * corpo a corpo que não conseguiu alcançar um alvo à distância. Ver `docs/classes/README.md`.
   */
  readonly onTurnEndWithoutAttack?: {
    readonly status: string
    readonly duration: number
  }
  /**
   * Ao acertar com uma habilidade da etiqueta `onTag`, reduz a recarga de todas as
   * habilidades da etiqueta `reduceTag` em `amount`.
   */
  readonly onTagHit?: {
    readonly onTag: string
    readonly reduceTag: string
    readonly amount: number
  }
}

/**
 * Ações extras concedidas por uma passiva ou status.
 *
 * `tag` restringe o que a ação extra pode ser: `'attack'` para ataque básico, ou a
 * etiqueta de um grupo de habilidades. Sem restrição, a ação extra serve para qualquer
 * coisa — o que quase nunca é o que se quer.
 */
export interface ActionGrant {
  readonly count: number
  readonly tag?: string
}

export interface SkillDef {
  readonly id: string
  readonly classId: string
  /**
   * Em que ponto da classe a habilidade é destravada.
   *
   * **Fixo em múltiplos de 10**, de 10 a 100, e são exatamente 10 por classe. O ritmo livre
   * saiu junto com os caminhos: com uma trilha por personagem, um ritmo diferente por classe
   * não é variedade, é ruído entre coisas que o jogador compara lado a lado.
   */
  readonly tier: number
  readonly name: string
  readonly description: string
  readonly kind: 'active' | 'passive'
  readonly cooldown?: number
  readonly oncePerBattle?: boolean
  /** Só pode ser usada se a unidade não se moveu neste turno. */
  readonly requiresNoMove?: boolean
  /**
   * Usar esta habilidade **não** fecha o movimento do turno.
   *
   * Agir fecha o movimento (ver `applyTurn`), e é a regra que faz andar antes de agir ser
   * uma decisão em vez de um detalhe de ordem. A exceção existe para as habilidades cujo
   * efeito *é* movimento — a Disparada gastaria a ação para conceder um passo que a própria
   * regra acabou de tirar.
   */
  readonly keepsMove?: boolean
  readonly target?: TargetSpec
  readonly effects?: readonly Effect[]
  readonly passive?: PassiveDef
  /**
   * Etiquetas para agrupar habilidades que interagem entre si — `'cut'` para os Cortes do
   * Caminho da Espada, por exemplo. É o que permite "reduz o CD de todas as habilidades de
   * corte" existir como dado em vez de como código.
   */
  readonly tags?: readonly string[]
  /**
   * Se esta habilidade conta como **apoio** — a etiqueta que as Mãos Livres do Mago pagam.
   *
   * Ausente, é derivado: apoio é toda ativa que não tem nenhum efeito de dano. Derivar em
   * vez de etiquetar à mão é o que faz a sinergia funcionar entre arcanos — o Mago joga de
   * graça as habilidades de apoio dos *outros* caminhos da build, inclusive dos que ainda
   * não foram escritos.
   *
   * Declarar explicitamente serve para a exceção: "Como em Cima, Assim Embaixo" não causa
   * dano, mas concede um ataque. Se a ação de apoio a pagasse, o Mago teria duas fontes de
   * ação extra empilhadas no mesmo turno — que é exatamente como uma versão anterior dele
   * quebrou: duas passivas de ação extra na mesma trilha empilham.
   */
  readonly support?: boolean
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------

/**
 * A cor de um ponto de atributo.
 *
 * A classe decide a cor; o jogador decide o atributo dentro dela. É o que devolve ao jogador
 * a decisão que a moeda separada de atributos tinha, sem devolver a liberdade inteira.
 *
 * **A divisão verde/vermelho é o eixo de balanceamento entre classes** — ela separa papel de
 * bruiser de tank antes de qualquer habilidade ser escrita.
 */
export type PointColor = 'green' | 'red' | 'white'

export const GREEN_STATS: readonly StatKey[] = ['hp', 'def', 'res']
export const RED_STATS: readonly StatKey[] = ['atk', 'spatk', 'spd']

export function colorOf(stat: StatKey): Exclude<PointColor, 'white'> {
  return GREEN_STATS.includes(stat) ? 'green' : 'red'
}

export interface ClassDef {
  readonly id: string
  readonly name: string
  readonly description: string
  /**
   * Armas que a classe concede.
   *
   * Propriedade da classe, **não habilidade**: com uma classe por personagem, quais armas ela
   * usa já foi decidido na criação, e cobrar um ponto por isso seria cobrar duas vezes pela
   * mesma decisão. É também o que libera o ponto 1 e fecha a conta em 10 habilidades exatas.
   */
  readonly weapons: readonly WeaponKind[]
  /**
   * A cor de cada ponto que não concede habilidade, como um ciclo.
   *
   * O ponto vazio de índice N usa `colorPerPoint[N % colorPerPoint.length]`, contando só os
   * pontos vazios — assim o ciclo não se desloca quando as habilidades mudam de lugar.
   */
  readonly colorPerPoint: readonly PointColor[]
  readonly skills: readonly SkillDef[]
}

// ---------------------------------------------------------------------------
// Personagens e builds
// ---------------------------------------------------------------------------

/** Só existe sala de PvP no 100. O nível 50 saiu junto com as builds de três caminhos. */
export type Level = 100

/** Quantos pontos um personagem investiu numa classe. */
export interface ClassAllocation {
  readonly classId: string
  readonly points: number
}

/**
 * Uma versão de personagem: a unidade de edição do jogo (research.md §4.2).
 *
 * **Até três classes**, com os 100 pontos repartidos entre elas. Uma classe só é o caso comum e
 * o mais forte em profundidade — 100 pontos numa trilha destravam as dez habilidades dela —,
 * mas repartir compra amplitude: 50/30/20 dá cinco habilidades da primeira, três da segunda e
 * duas da terceira.
 *
 * A diferença para o sistema de caminhos que isto substituiu não é o número três: é que a
 * moeda é **uma só**. Antes eram pontos de caminho *mais* uma moeda separada de atributos, e o
 * jogador distribuía as duas independentemente. Agora o mesmo ponto que compra profundidade é
 * o que deixa de comprar atributo, e a divisão de cores de cada classe vem junto com ele.
 */
export interface BuildSpec {
  readonly level: Level
  readonly classes: readonly ClassAllocation[]
  /**
   * Onde o jogador colocou os pontos de atributo, em **contagem de pontos** por atributo.
   *
   * Cada ponto vale `STAT_POINT_GAIN`. A soma tem que bater com os pontos que a classe
   * concedeu, e a distribuição tem que respeitar as cores: pontos verdes só em HP/DEF/RES,
   * vermelhos só em ATK/SpATK/SPD, brancos em qualquer um.
   */
  readonly statPoints: PartialStats
  readonly weaponId: string
}

/**
 * Versões são uma coleção indexada por nível, não campos fixos — assim adicionar uma versão
 * nova (o PvE adiado, por exemplo) não exige migração de dados (research.md §4.1).
 */
export interface CharacterDef {
  readonly id: string
  readonly name: string
  /**
   * Aparência. Fica no personagem e não na versão porque, por D11, as versões compartilham
   * exatamente duas coisas: nome e aparência.
   */
  readonly sprite?: string
  readonly versions: Partial<Record<Level, BuildSpec>>
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

/**
 * Status são o mecanismo de estado temporário: buffs, debuffs, dano contínuo e efeitos de
 * "próximo ataque". Como tudo o mais aqui, são dados — nenhum status precisa de código
 * novo na engine.
 */
export interface StatusDef {
  readonly id: string
  readonly name: string
  readonly description: string
  readonly kind: 'buff' | 'debuff'
  readonly statMods?: readonly StatDelta[]
  readonly combat?: readonly CombatModifier[]
  /** Dano ao início do turno de quem carrega o status. */
  readonly damageOverTime?: {
    readonly kind: DamageKind
    readonly flat: number
  }
  /**
   * Cura ao início do turno de quem carrega o status.
   *
   * É o espelho de `damageOverTime`, e existe porque **regeneração** não é cura fraca: é
   * cura que chega em parcelas, e matar a fonte antes da última parcela é a jogada que a
   * responde. Sem esta primitiva, III — A Imperatriz não tem trilha nenhuma — a carta
   * inteira dela é tempo — e XVII — A Estrela viraria uma cópia dela em cura instantânea.
   */
  readonly healOverTime?: {
    readonly flat: number
  }
  /** A unidade não pode agir enquanto o status durar. */
  readonly preventsAction?: boolean
  /** A unidade não pode se mover, mas continua podendo agir. */
  readonly preventsMove?: boolean
  /** Movimento somado (ou subtraído) enquanto durar. */
  readonly bonusMove?: number
  /** Ações extras concedidas neste turno, opcionalmente restritas a uma etiqueta. */
  readonly extraActions?: ActionGrant
  /** Removido assim que a unidade faz um ataque — para efeitos de "próximo ataque". */
  readonly consumeOnAttack?: boolean
  /**
   * A próxima habilidade usada não entra em recarga. Consumido no uso.
   *
   * Não zera recargas já em curso: o que a Aceleração do Mago compra é *repetir*, e reabrir
   * o que já está fechado seria uma habilidade diferente e muito mais forte.
   */
  readonly skipNextCooldown?: boolean
  readonly ignoreLosBlock?: boolean
}

// ---------------------------------------------------------------------------
// Catálogo de conteúdo
// ---------------------------------------------------------------------------

export interface Catalog {
  readonly classes: ReadonlyMap<string, ClassDef>
  readonly weapons: ReadonlyMap<string, WeaponDef>
  readonly maps: ReadonlyMap<string, MapDef>
  readonly statuses: ReadonlyMap<string, StatusDef>
}
