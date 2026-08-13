# As Classes

O catálogo de progressão é um conjunto de **classes**. Uma por personagem, escolhida na
criação e seguida até o ponto 100.

Um personagem escolhe **até três**, com os 100 pontos repartidos entre elas. Cem numa só
destrava as dez habilidades daquela trilha; 50/30/20 dá cinco da primeira, três da segunda e
duas da terceira.

Isto substitui os 22 Caminhos, e a diferença não é o número três — é a **moeda**. Nos caminhos
eram pontos de trilha *mais* uma moeda separada de atributos, distribuídas independentemente,
sobre um catálogo de 22 combinadas três a três, mais armadura. O espaço era grande demais para
ser balanceado e grande demais para ser explicado.

Aqui o mesmo ponto que compra profundidade é o que deixa de comprar atributo, e a **cor** dele
vem da classe que o concedeu. Repartir não é só pegar habilidades de duas listas: é mudar o
formato da própria ficha. Um Guerreiro puro tem 45 verdes e 45 vermelhos; metade Guerreiro
metade Arqueiro tem outra divisão, porque as duas trilhas gastam cores em ritmos diferentes.

## O que mudou em relação aos Caminhos

| | Caminhos | Classes |
| --- | --- | --- |
| Trilhas por personagem | 3 | **até 3** |
| Níveis com sala de PvP | 50 e 100 | **só 100** |
| Pontos de atributo | moeda separada, 1 por nível | **só o que a trilha concede** |
| Armadura | 3 perfis, fonte de movimento e defesa | **removida** |
| Movimento | vem da armadura | **vem da arma e das passivas** |
| Piso de atributo | 1 | **30** |

As duas remoções são as que mais mexem no jogo. Sem a moeda separada de atributos, **a classe
decide os números** — o jogador não escolhe mais onde colocá-los livremente, e a identidade
numérica de cada classe passa a ser dado dela, não do jogador. Sem armadura, o movimento e boa
parte da defesa saem do orçamento e passam a ser propriedade da arma.

## Progressão

O personagem tem **100 pontos**, um por nível, repartidos entre **até três classes**. Dentro de
cada classe:

- **1 habilidade a cada dez pontos**: 10, 20, 30, …, 100. Uma classe levada ao fim dá dez.
- **9 ganhos de atributo** a cada dez pontos, na cor que aquela classe gasta.

Somando, uma build sempre tem 90 pontos de atributo e o resto em habilidades — não importa como
os 100 foram repartidos, porque toda classe reserva um a cada dez.

A proficiência de arma **não é habilidade**. Com uma classe por personagem, quais armas ela usa
é propriedade da classe, escrita no cabeçalho do documento — gastar um ponto numa escolha que
já foi feita na criação seria cobrar duas vezes pela mesma decisão. É o que libera o ponto 1 e
fecha a conta em 10 habilidades exatas.

### Os ganhos de atributo

Cada ponto vazio concede **+2** num atributo, e a classe diz de qual grupo:

```
+2 verde     → HP, DEF ou RES
+2 vermelho  → SPD, ATK ou SpATK
+2 branco    → qualquer atributo
```

Verde é sobrevivência, vermelho é pressão, branco é livre. A classe define *quanto* e *de que
tipo*; o jogador escolhe *onde*. É a decisão que a moeda separada de atributos tinha, devolvida
sem a liberdade inteira.

**A divisão verde/vermelho é o eixo de balanceamento das classes.** Ela é o que separa um
arquétipo do outro antes de qualquer habilidade ser escrita:

| Arquétipo | verde | vermelho | Pool verde | Pool vermelho |
| --- | :-: | :-: | :-: | :-: |
| Papel (mago, arqueiro) | 20 | 70 | 130 | 230 |
| Bruiser (Guerreiro) | 45 | 45 | 180 | 180 |
| Tank | 70 | 20 | 230 | 130 |

O pool é `90 + 2 × pontos` — os 90 do piso do grupo (30 × 3) mais o ganho. Com teto de 100 e
piso de 30 por atributo, o pool determina sozinho o formato da build:

```
Papel     HP  70 · DEF  30 · RES 30   |   ATK 100 · SPD 100 · SpATK 30
Bruiser   HP 100 · DEF  50 · RES 30   |   ATK 100 · SPD  50 · SpATK 30
Tank      HP 100 · DEF 100 · RES 30   |   ATK  70 · SPD  30 · SpATK 30
```

**Misturar muda a divisão.** As tabelas acima são de classe única; repartir soma os orçamentos
parciais de cada trilha, e o resultado raramente é a média — depende de em que pontos cada uma
gasta verde. É a decisão que a mistura compra, e a razão pela qual ela não é só "duas listas de
habilidade".

> **Aberto:** um ponto branco vale mais que um verde ou vermelho — flexibilidade é valor.
> Enquanto os três custarem `+2`, a classe que concede branco é estritamente mais forte por
> ponto. Ver [Questões abertas](#questões-abertas).

## Atributos

São seis: **HP, ATK, SpATK, DEF, RES, SPD**.

| | Valor |
| --- | --- |
| Piso, antes de qualquer ganho | **30** em cada |
| Teto por atributo, **na ficha** | **100** |
| Total típico sem bônus | **360** |
| Total típico com bônus | **400+** |

O teto de 100 é **linha de desenho, não trava de motor**: nenhuma classe pode montar uma ficha
com um atributo acima de 100 antes do combate. Bônus de habilidade passam disso à vontade — o
Instinto de Batalha do Guerreiro leva o ATK dele a 112 com três inimigos por perto, e está
correto.

O piso de 30 é 30% do teto, então nenhum atributo chega a zero e nenhuma build é indefensável
por omissão. A faixa útil de todo atributo é **30 a 100** — 3,3× entre abandonar e maximizar.

### Quantos golpes uma unidade aguenta

O alvo de desenho do 5v5. Com ATK maximizado (100) e rolagem 100%, o dano cru é **100** — e a
subtração usa **dois atributos diferentes**, que é o que torna a conta menos simples do que
parece:

| dano | ataca com | subtrai |
| --- | --- | --- |
| **físico** — Espada, Arco, Adaga | ATK | **DEF** |
| **mágico** — Tomo | SpATK | **RES** |

Contra as fichas de referência, um golpe básico:

| Alvo | DEF | RES | vs físico | vs mágico |
| --- | :-: | :-: | :-: | :-: |
| Papel — mago, arqueiro | 30 | 30 | 70 → **1 golpe** | 70 → **1 golpe** |
| Bruiser — Guerreiro e afins | 50 | 30 | 50 → **2 golpes** | 70 → 2 golpes |
| Tank | 100 | 30 | 0 → **imune ao básico** | 70 → **2 golpes** |

Os alvos declarados são a coluna do físico, e os dois primeiros batem exatos. O terceiro é uma
**decisão**: um ataque básico físico não fura um tank, e lidar com tank passa a ser problema de
composição de time.

### Os dois eixos defensivos, e por que ninguém cobre os dois

A coluna da direita é o que a tabela acima existe para mostrar. **O tank de referência não é um
tank contra magia** — a RES dele está em 30, como a de todo mundo, e ele leva 70 por golpe do
mesmo jeito que o papel.

Isso não é descuido da ficha: é aritmética do pool. O pool verde de um tank é 230, distribuídos
entre HP, DEF e RES com piso 30 e teto 100 em cada. Cobrir os dois eixos custa `100 + 100 = 200`
e sobram **30 de HP** — o piso. Medido, essa build leva 20 por golpe físico e 45 por mágico, e
morre em 1 a 2 golpes de qualquer coisa.

**Não existe ficha neste jogo que seja resistente aos dois tipos de dano.** Todo alvo tem um
lado aberto, e quem escolhe qual lado atacar é o atacante — não o defensor. Duas consequências:

- **A composição de time é a defesa real.** Uma linha de frente que mistura DEF alta e RES alta
  força o inimigo a escolher alvo em vez de escolher dano.
- **O eixo mágico está muito mais barato que o físico**, porque todo mundo já paga DEF por
  causa do resto do jogo e ninguém paga RES. É a questão aberta 3, e é a mais cara de consertar.

A contrapartida do tank imune ao básico físico é obrigatória, e é o que torna a decisão
aceitável: **alguma coisa tem que furar defesa**. Hoje são duas, e as duas matam em 2 golpes:

```
Corte Radiante    Guerreiro 50   100% do ATK cortando 50% da DEF   →  50 de dano
Flecha Perfurante Arqueiro  30   120% do ATK cortando 30% da DEF   →  50 de dano
```

O ataque mágico **não** entra nessa lista, e a distinção importa: ele não fura defesa nenhuma —
ele ataca um atributo que o alvo não comprou. É uma solução diferente para o mesmo problema, e
some no dia em que a RES virar comprável.

`packages/engine/test/build.test.ts` guarda as linhas como teste. Se a última quebrar, o tank
virou invencível e o jogo perdeu uma peça inteira.

Cura, revive e redução de dano existem por cima disso e são o que estica a conta.

### Por que HP não precisa de escala própria

Sob dano por subtração, DEF economiza dano *por golpe* e HP economiza dano *uma vez*. A vantagem
de DEF sobre HP é, portanto, **o número de golpes da luta** — e a luta aqui tem 1 ou 2. Medido no
bruiser (HP 100, DEF 50, dano cru 100):

| | golpes até morrer |
| --- | :-: |
| base | 100/50 = 2,00 |
| +10 HP (5 pontos verdes) | 110/50 = 2,20 &nbsp;(**+0,20**) |
| +10 DEF (5 pontos verdes) | 100/40 = 2,50 &nbsp;(**+0,50**) |

**DEF vale 2,5× HP.** Os dois ainda competem dentro do mesmo pool verde, e é por isso que
`STAT_POINT_GAIN` é uniforme em vez de ter um peso por atributo. Numa economia de 5+ golpes o
mesmo cálculo daria 9×, e HP seria atributo-armadilha; os alvos de golpes são o que impede isso.

**O que vigiar:** a razão cresce conforme a DEF se aproxima do dano cru, e passa dos 100 de DEF
ela é infinita. Era 1,25× quando a Espada rolava 140%; virou 2,5× com 100%. Se o meta convergir
para builds de DEF alta, o HP volta a ser armadilha e o peso por ponto tem que voltar a ser
diferente por atributo.

## Armas

A arma define **movimento, tipo de dano e alcance**. Não há armadura: o que a arma não der em
movimento, só uma passiva dá.

| Arma | Mov | Dano | Alcance | Rolagem |
| --- | :-: | --- | :-: | :-: |
| Espada | 2 | físico | 1 | 100% |
| Tomo | 2 | mágico | 2 | 100% |
| Arco | 2 | físico | 3 | 100% |
| Adaga | 3 | físico | 1 | **70%** — *a implementar* |

**A rolagem é 100% em tudo, e a Adaga é a única exceção.** A arma deixou de ser alavanca de
balanceamento e virou escolha de *forma*: movimento, alcance e tipo de dano. Quem diferencia
poder de fogo é a classe.

Duas consequências, e nenhuma delas dá erro em lugar nenhum:

**Uma habilidade de "100% do ATK" vale exatamente um golpe básico.** Com rolagens diferentes por
arma, uma ativa escrita em 100% era pior que atacar; agora o número absoluto de uma habilidade é
legível sozinho — o que passa de 100 é o que ela acrescenta. É o que fecha a antiga questão 7.

**O alcance deixou de ser pago.** Arco e Espada têm o mesmo movimento, a mesma rolagem e o mesmo
tipo de dano, e o Arco alcança três casas. A compensação tem que vir inteira da classe e do
mapa — ver a questão aberta 2.

A Adaga é a única que compra forma com poder: **+1 de movimento é a vantagem mais cara do
jogo**, e ela paga 30 pontos de rolagem por isso. Ainda não está no catálogo do motor, e a
ausência é uma invariante funcionando — toda arma precisa de uma classe que a conceda, e nenhuma
das três escritas concede Adaga. Dá-la ao Arqueiro para preencher o vazio seria armadilha, não
decisão. Ela entra junto com a classe que a usa.

### Movimento

O padrão é **2**, e é problema do jogador lidar com isso — posicionamento é o jogo. Duas
consequências que valem escrever:

- **+1 de movimento é vantagem enorme**, e por isso é raro e caro. Virá da Adaga ou de passiva.
- **Tanks andam 1**, definido pelas habilidades deles, em troca de um teto alto no resto.
  Dependem do time para se deslocar com eficiência, e isso é a fraqueza deles.

O **terreno** é o que impede o alcance 3 de dominar o tabuleiro: um mapa sem quebra de linha de
tiro entrega a partida para o arqueiro antes do primeiro contato.

A intenção declarada é que **encostar seja difícil, e que quem encosta ganhe**. A primeira
metade é o mapa; a segunda não está acontecendo. Ver
[Encostar não é vitória](#encostar-não-é-vitória).

## Combate

### Dano

```
Dano = (ATK + bônus flat) × (arma% + Σ bônus de ATK%) − DEF × (1 + Σ bônus de DEF%)
```

Herdada do Fire Emblem Heroes. Onde:

- **ATK** é ATK contra DEF no dano físico, e SpATK contra RES no mágico.
- **arma%** é a rolagem da arma — ver a tabela acima.
- Os **percentuais somam entre si**, nunca multiplicam. Dez bônus de +20% valem ×3,00 e não
  ×6,19; cada bônus vale o mesmo em qualquer build, e o jogador faz a conta de cabeça.
- **DEF subtrai 1 para 1.** 50 de DEF contra 50 de dano cru é zero; +2 de DEF é 2 de dano a
  menos. A legibilidade da ficha depende disso e nada deve quebrá-la.

> **Aberto:** falta decidir se o percentual de uma habilidade **substitui** a rolagem da arma ou
> **soma** a ela. Uma habilidade escrita como "causa 100% do ATK" é *pior que atacar* se
> substituir os 140% da Espada. Ver [Questões abertas](#questões-abertas).

### Golpe duplo

Uma unidade com **o dobro da SPD** do oponente bate **duas vezes**.

> **Aberto:** com piso 30 e teto 100, só se dobra quem está em SPD 50 ou menos, e ~11 pontos
> vermelhos compram imunidade permanente. Ver [Questões abertas](#questões-abertas).

### Revide

Uma unidade atacada por um alvo **ao alcance da arma dela** revida com a jogada padrão. Sempre —
não depende de ter atacado no turno anterior, não custa ação, não precisa de habilidade.

**A vantagem de atacar é atacar primeiro.** Quem inicia resolve as próprias passivas antes:
a Manobra Ofensiva do Guerreiro tira 5 de ATK e 5 de DEF do alvo *antes* de o revide acontecer,
então o revide vem 5 mais fraco e o golpe seguinte entra em 5 a mais. Iniciar é sempre a jogada
certa, e nada no sistema premia esperar.

A exceção é declarada e estreita: o **Mantendo Posição** do Guerreiro (ponto 70) existe para o
caso em que ele *não consegue* alcançar — contra arqueiro e mago, esperar compra o dobro de SPD,
e o dobro de SPD é o que destrava o revide à distância da Espada Veloz. É o plano B de quem
falhou em encostar, não uma alternativa a encostar.

## Geometria

O tabuleiro é ortogonal: **sem diagonal**, e distância contada em casas. `1 Hex` abaixo lê-se
"uma casa de distância" — é distância de Manhattan, não hexágono de seis lados.

`u` é o usuário, `x` são as casas válidas.

**Alcance 1** — as 4 casas adjacentes:

```
[ ][ ][ ][ ][ ]
[ ][ ][x][ ][ ]
[ ][x][u][x][ ]
[ ][ ][x][ ][ ]
[ ][ ][ ][ ][ ]
```

**Alcance 2** — 12 casas:

```
[ ][ ][x][ ][ ]
[ ][x][x][x][ ]
[x][x][u][x][x]
[ ][x][x][x][ ]
[ ][ ][x][ ][ ]
```

**Alcance 3** — 24 casas:

```
[ ][ ][ ][x][ ][ ][ ]
[ ][ ][x][x][x][ ][ ]
[ ][x][x][x][x][x][ ]
[x][x][x][u][x][x][x]
[ ][x][x][x][x][x][ ]
[ ][ ][x][x][x][ ][ ]
[ ][ ][ ][x][ ][ ][ ]
```

Movimento usa a mesma contagem: **1 Mov = 1 casa**, e alcance não é movimento — uma arma de
alcance 3 atinge três casas de onde estiver, sem andar.

## As classes escritas

| Classe | Arma | verde / vermelho | Estado |
| --- | --- | :-: | --- |
| [**Guerreiro**](Guerreiro.md) | Espada | 45 / 45 | implementado |
| [**Arqueiro**](Arqueiro.md) | Arco | 20 / 70 | implementado |
| [**Mago**](Mago.md) | Tomo | 20 / 70 | implementado |

Três, e é pouco de propósito: são o mínimo para o eixo verde/vermelho ser testável. O Guerreiro
é o meio, e Arqueiro e Mago são o outro extremo **em par** — uma classe de alcance sozinha não
prova nada, e é a diferença entre as duas (DEF contra RES, distância contra ângulo) que mostra
se a divisão de cores separa arquétipos ou só troca números de lugar.

Falta o **tank** (70/20), e a falta é sentida: ele é a ficha de referência do alvo de 3 golpes e
não existe para ser medido. As demais classes de `docs/classes/` continuam em branco.

## Formato de um documento de classe

`<Nome>.md`, enxuto:

1. Título e **uma frase** que define a classe.
2. **Ficha**: arma, divisão verde/vermelho, e os pools que ela produz.
3. **A trilha**: tabela de ponto, habilidade, tipo e efeito, nos pontos 10 a 100. É o documento
   de verdade.
4. Uma linha com o **ciclo de atributos**.

Convenções da tabela, para que duas classes sejam comparáveis lendo:

- **Exatamente 10 habilidades**, nos pontos 10, 20, …, 100. Nem 9 nem 11.
- **Tipo** é `passiva`, `ativa CD<n>` ou `ativa 1×/batalha`. Nada mais.
- **Efeito** começa com verbo e termina em ponto.
- Toda modificação temporária declara **duração** e se **acumula**. Sem isso a habilidade não é
  implementável — `stat-mod` exige `duration` no motor.
- Distância em **casas**, nunca em "Hex".
- Percentuais de atributo dizem de qual atributo: `100% do ATK`, não `100%`.
- **Proficiência de arma não é habilidade.** Vai na ficha.
- Os pontos verde e vermelho da ficha somam **90**. É a conta que fecha a classe.

## Medições

Rodada do `sim` com as três classes implementadas e todas as rolagens em 100%. **Nada aqui está
calibrado** — são os números do documento rodando, e o valor deles é mostrar onde as questões
abertas doem.

```
bun run sim meta --repeat 8        contribuição marginal, 5v5, nível 100

  Arqueiro                   100.0%    127.1 turnos
  Mago                       100.0%     35.4
  Caçador de Linha            71.4%     85.9    (Guerreiro 70 / Arqueiro 30)
  Mago de Retaguarda          71.4%     82.1
  Guerreiro Veloz             37.5%     44.8
  Lâmina Arcana               28.6%     86.0    (Mago 60 / Guerreiro 40)

  espalhamento: 71.4%
```

**Misturar ajuda o corpo a corpo e não ajuda o alcance.** O Caçador de Linha — Guerreiro que
troca os três últimos tiers pelo Arco — sobe de 37,5% para 71,4%, quase o dobro do Guerreiro
puro. A Lâmina Arcana faz o caminho contrário: Mago que gasta 40 pontos na Espada Veloz cai de
100% para 28,6%.

A leitura é a mesma dos dois lados: **o que vale é ter alcance, não ter o kit**. O Guerreiro
melhora porque ganha uma arma de três casas; o Mago piora porque paga 40 pontos por uma resposta
a corpo a corpo que ele não precisava ter — o problema dele nunca foi ser alcançado, foi
ninguém conseguir alcançá-lo. É a questão aberta 2 outra vez, medida por um terceiro caminho.

As duas classes de alcance **nunca perderam um slot**. O bruiser vale pouco mais de um terço.

### O que a uniformização de rolagem mudou

Antes (Espada 140%, Tomo 120%, Arco 100%) o espalhamento era **75,0%** e o Guerreiro Veloz media
25,0%. Com tudo em 100%:

| | antes | agora |
| --- | :-: | :-: |
| espalhamento | 75,0% | **62,5%** |
| Guerreiro Veloz | 25,0% | **37,5%** |
| Arqueiro | 83,3% | **100,0%** |
| Mago | 100,0% | 100,0% |

O Guerreiro melhorou 12 pontos e o Arqueiro subiu 17 — os dois pelo mesmo motivo, e não é o que
parece. O Guerreiro **não ganhou poder**: perdeu 40 pontos de rolagem como todo mundo, e a
contagem de golpes dele contra papel e bruiser não mudou (a subtração de DEF absorveu a
diferença). O que melhorou foi relativo: o Mago perdeu 20 pontos de rolagem e caiu de 105 para
85 de dano por golpe.

O Arqueiro subiu porque **não perdeu nada** — o Arco já rolava 100% — enquanto todo o resto
caiu. É a questão aberta 2 medida: sem a rolagem pagando o alcance, a arma de três casas passou
a ser gratuitamente melhor.

### O alvo de 2 golpes no bruiser continua sendo 1

Medido contra três fichas de Guerreiro, a distância, com o golpe duplo ativo:

| atacante | bruiser padrão | couraçado | anti-mágico |
| --- | :-: | :-: | :-: |
| | HP 100 · DEF 50 · RES 30 | HP 70 · DEF 80 · RES 30 | HP 70 · DEF 30 · RES 80 |
| **Mago** | 85 × 2 = **170** | 85 × 2 = **170** | 81 × 2 = **162** |
| **Arqueiro** | 61 × 3 = **183** | 31 × 3 = 93 | 81 × 3 = **243** |
| **Guerreiro** | 50 × 1 = 50 | 20 × 1 = 20 | 70 × 1 = 70 |

Os dois papéis matam qualquer uma das três fichas **num turno só**. O Guerreiro precisa de dois
turnos contra a ficha padrão e de quatro contra a couraçada, e leva o dobro de golpes no
caminho.

A causa é o **golpe duplo**: SPD 50 no bruiser contra 100 nos papéis é exatamente a razão de 2,
então a multiplicação sai de graça. No Arqueiro ainda entra o Tiro Rápido (ponto 90), que soma
um terceiro golpe contra alvo isolado. É a questão aberta 1, e nenhuma mudança de rolagem a
alcança — ela multiplica *depois* da subtração.

**Em duelo o corpo a corpo não vence nenhuma:** `sim duel guerreiro-linha vs arqueiro-puro` dá
**0 vitórias, 13 derrotas, 7 empates em 142 turnos**, idêntico ao resultado de antes. Os empates
são o limite de turnos — o Guerreiro nunca alcança.

### A RES continua sem comprador

A coluna "anti-mágico" da tabela acima é o teste: 25 pontos verdes investidos em RES compram
**4 de dano por golpe** contra o Mago (85 → 81). A Supremacia Arcana (ponto 90) redireciona o
golpe para a DEF, que a build baixou para pagar a RES. Contra o Arqueiro a mesma build é
*pior* — 81 em vez de 61 — porque a DEF que ela abandonou é justamente a que o Arco ataca.

Investir em defesa mágica não só não funciona contra o Mago: piora o confronto contra o resto.

### Encostar não é vitória

O achado que contraria a intenção declarada mais diretamente. Medido com o Guerreiro **já
adjacente** ao papel — ou seja, depois de o problema difícil estar resolvido:

| | golpe do Guerreiro | revide do papel |
| --- | --- | --- |
| contra o **Arqueiro** | 59 × 1 = 59 → **2 turnos** para matar | 61 × 2 = 122 → **1 turno** |
| contra o **Mago** | 59 × 1 = 59 → **2 turnos** para matar | 85 × 2 = 170 → **1 turno** |

**Encostar é uma jogada perdedora.** O Guerreiro precisa de dois turnos para derrubar um papel
de 70 de HP e morre no primeiro revide. Duas coisas somam para isso, e nenhuma delas é dano:

1. **O ponto 80 dos dois papéis corta 20% do dano corpo a corpo.** Distância Segura e Manto
   Arcano existem para comprar um turno contra quem chegou; medidos, elas levam o golpe de 74
   para 59 e transformam 1 golpe em 2. Elas fazem exatamente o que foram escritas para fazer, e
   o problema é que "comprar um turno" e "sobreviver ao encontro" viraram a mesma coisa.
2. **O revide é dobrado.** SPD 50 contra 100 é a razão de 2, e o revide entra duas vezes. O
   Guerreiro leva 122 ou 170 de HP que ele não tem.

Consequência: nenhuma das duas metades da intenção está de pé. Encostar é difícil *e* não
compensa, e a classe corpo a corpo não tem condição de vitória nenhuma. Isso reordena as
prioridades — o golpe duplo (questão 1) precisa ser resolvido antes dos mapas (questão 2),
porque consertar o mapa hoje só entrega o Guerreiro mais rápido ao revide.

## Questões abertas

Revisadas a cada decisão de desenho. As fechadas ficam registradas porque a conta que as fechou
é o que sustenta os números do documento.

### Fechadas

- ~~**HP é atributo-armadilha.**~~ **Não é, dados os alvos de golpes.** A vantagem de DEF sobre
  HP é o número de golpes da luta, e a luta tem 1 ou 2. DEF vale 2,5× HP no bruiser — mais que
  os 1,25× de quando a Espada rolava 140%, e ainda dentro do que um mesmo pool aguenta. HP fica
  na faixa 30–100 sem multiplicador. Ver [Por que HP não precisa de escala própria](#por-que-hp-não-precisa-de-escala-própria).
- ~~**Revide universal incentiva o impasse.**~~ **Não incentiva.** Quem ataca resolve as
  próprias passivas primeiro, então iniciar é sempre melhor. A única recompensa por esperar é o
  Mantendo Posição do Guerreiro, que é o plano B contra quem ele não alcança.
- ~~**Percentual de habilidade: substitui a rolagem da arma ou soma a ela?**~~ **Fechada pela
  uniformização de rolagem.** O percentual substitui, e como toda rolagem é 100%, uma habilidade
  escrita em "100% do ATK" vale exatamente um golpe básico — o número absoluto de uma ativa
  passou a ser legível sozinho, e o que passa de 100 é o que ela acrescenta. O Corte Radiante,
  que media pior que atacar, agora é um golpe normal com metade da DEF do alvo cortada.

### Abertas

Em ordem de urgência.

1. **O golpe duplo transforma o alvo de 2 golpes em 1, e é a causa raiz do espalhamento.** A
   ficha do bruiser tem SPD 50 e a do papel tem 100 — exatamente a razão de 2 —, então o papel
   dobra de graça e mata num turno só. Nenhuma mudança de rolagem alcança isso: a multiplicação
   acontece *depois* da subtração de defesa.
   Do outro lado da mesma moeda: **11 pontos vermelhos** (SPD 51) compram imunidade permanente
   ao golpe duplo contra qualquer inimigo, para sempre. Metade da faixa é intocável e a outra
   metade é automática — não há gradiente.
   Recomendação: usar a regra do Fire Emblem Heroes de verdade, que é **diferença, não razão** —
   lá o golpe duplo sai com `SPD − SPD do alvo ≥ 5` sobre uma faixa de ~30–45. Escalado para
   30–100, algo como **+15 de SPD** dá um gradiente contínuo, sem cliff no teto e sem ponto de
   compra ótimo. No motor é uma linha: `DOUBLE_ATTACK_RATIO` vira um limiar de diferença em
   `resolveAttack`.

2. **O alcance não é pago por nada.** Era pago na rolagem — Arco 100% contra Espada 140% — e a
   uniformização tirou o único preço que ele tinha. Arco e Espada agora têm o mesmo movimento, a
   mesma rolagem e o mesmo tipo de dano, e um alcança três casas. Medido: o Arqueiro subiu de
   83,3% para **100,0%** de contribuição marginal sem que nada nele mudasse.
   Mov 2 ser padrão e lidar com isso ser problema do jogador continua valendo — mas a
   compensação tem que vir inteira de **classe e mapa**, e hoje não vem de nenhum dos dois: em
   `sim duel` o Guerreiro faz 0 vitórias e 7 empates por limite de turnos. Os mapas atuais foram
   desenhados na era dos caminhos, para movimento 1–3 vindo de armadura. **É o próximo
   trabalho.**

3. **A RES não tem comprador, e investir nela piora a build.** Nas três fichas de referência a
   RES fica em 30, porque o pool verde não alcança HP, DEF *e* RES. Medido: 25 pontos verdes em
   RES compram 4 de dano por golpe contra o Mago — e a mesma build fica *pior* contra o Arqueiro,
   porque a DEF que ela abandonou é a que o Arco ataca. Ou o pool verde cresce, ou a Supremacia
   Arcana sai, ou alguma classe precisa conceder RES de graça.

4. **O ponto 80 dos dois papéis anula o encontro que deveria matá-los.** Distância Segura e
   Manto Arcano cortam 20% do dano corpo a corpo, e o corte cai exatamente em cima do limiar de
   um golpe: 74 → 59 contra 70 de HP. Somado ao revide dobrado, o Guerreiro que encosta morre
   primeiro. Escritas para comprar um turno, elas compram o encontro inteiro. Ver
   [Encostar não é vitória](#encostar-não-é-vitória).

5. **Nenhuma classe concede Mov 3, e nenhuma tem gap-closer.** A Adaga está fora do catálogo por
   falta de dono, e o Guerreiro não tem passiva de movimento em 100 pontos. **Mas isto é o
   terceiro da fila, não o primeiro:** enquanto encostar for jogada perdedora, chegar mais rápido
   é chegar mais rápido ao revide.

6. **A razão DEF/HP cresce sem limite perto do teto.** Subiu de 1,25× para 2,5× no bruiser com a
   uniformização, e passa dos 100 de DEF é infinita. É consequência aceita do ataque básico não
   furar tank, mas se o meta convergir para builds de DEF alta, HP volta a ser armadilha e
   `STAT_POINT_GAIN` precisa deixar de ser uniforme. **A vigiar, não a consertar agora.**

7. **`DEF × (1 + Σ bônus de DEF%)` pode ressuscitar a imunidade.** Um bônus de +50% de DEF sobre
   uma ficha de 100 subtrai 150, acima de qualquer dano cru do jogo. O lado do ataque não tem
   esse problema porque `arma% + Σ%` é uma soma só. Recomendação: bônus de DEF/RES são **flat**,
   e percentuais de defesa ficam limitados a ~+25%. Reduções percentuais (o −50% de DEF do Corte
   Radiante) não têm o problema — elas empurram para o lado seguro.

8. **Cura e revive numa economia de 1 a 2 golpes.** Restaurar 50 de HP desfaz um golpe inteiro;
   um revive desfaz um turno de trabalho de um time. O Último Suspiro do Guerreiro devolve 50 de
   HP numa unidade de 100 — uma vida extra. Recomendação: cura em percentual de **HP máximo** e
   em números pequenos (10–20%), e revive com custo alto e irrepetível.

9. **Os três capstones perdem para o meio da própria trilha.** Corte Dimensional (300%, CD10)
   contra Corte Radiante (100% + metade da DEF + cura, CD5); Tiro Fatal (250%, alvo único, CD8)
   contra Chuva de Flechas (90%, área, CD4); Cataclismo (220%, cruz raio 2, CD8) contra Nova
   (100%, raio 1, CD4). Em 5v5 a área barata ganha quase sempre, e um capstone que só é melhor
   no 1v1 é um capstone que não é jogado.

10. **O ponto branco não tem preço.** Com 45/45 como linha de base, um ponto branco vale mais que
   um verde ou vermelho porque nunca é desperdiçado. Recomendação: cobrá-lo em dobro do
   orçamento da classe (1 branco = 2 coloridos), ou fazê-lo conceder `+1` em vez de `+2`.

11. **Falta o tank.** Ele é a ficha de referência de um dos alvos de golpes e não existe para ser
    medido — as tabelas de medição usam Guerreiros couraçados como aproximação. Sem ele, "o
    ataque básico não fura tank" é uma decisão que ninguém testou jogando.

12. **Sem o nível 50 e sem builds prontas, a primeira partida de um jogador novo é PvP de 100
    pontos.** A rampa de entrada eram os dois níveis e os presets — o 50 saiu, e os presets
    voltaram como as fichas de referência, que não são builds para jogar.
