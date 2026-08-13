# Arqueiro

Nunca deixa encostar. Três casas de alcance, velocidade para dobrar quase todo mundo, e um
corpo que morre de um golpe se o plano falhar.

## Ficha

| | |
| --- | --- |
| Arma | **Arco** — Mov 2, físico, alcance 3, rolagem 100% |
| Id no motor | `arqueiro` (`packages/content/src/classes/arqueiro.ts`) |
| Pontos de atributo | **20 verdes · 70 vermelhos** — papel |
| Pool verde (HP/DEF/RES) | 130 |
| Pool vermelho (ATK/SpATK/SPD) | 230 |

Distribuição típica dentro dos pools, com piso 30 e teto 100 por atributo:

```
HP  70 · DEF 30 · RES 30      ATK 100 · SPD 100 · SpATK 30
```

É a ficha de 1 golpe da tabela de alvos — **no papel**. A tabela mede o golpe cru (100 − 30 = 70
contra 70 de HP), e a classe completa não confirma: a Distância Segura (ponto 80) corta 20% do
dano corpo a corpo e o golpe chega a **59**, o que são dois turnos. Contra dano **mágico**, que
subtrai RES em vez de DEF e não é reduzido por ela, ele morre no primeiro golpe como previsto.

A classe inteira existe para que ninguém encoste — e, pela medição, encostar deixou de ser
suficiente para matá-la.

Contra um tank de DEF 100 o Arqueiro faz 15 por golpe — sete turnos para matar. É a fraqueza
declarada da classe, e a única que ela tem.

**O Arco não paga mais pelo alcance.** Ele rolava 100% contra os 140% da Espada, e a
uniformização de rolagens tirou esse preço: mesmo movimento, mesma rolagem, mesmo tipo de dano,
e três casas de alcance contra uma. Medido, o Arqueiro subiu de 83,3% para **100,0%** de
contribuição marginal sem que nada nele mudasse — só o resto do jogo caiu. A compensação agora
precisa vir do mapa e da classe, e é a questão aberta 2 do [README](README.md).

## A trilha

| ponto | habilidade | tipo | efeito |
| ---: | --- | --- | --- |
| **10** | **Tiro Certeiro** | passiva | Causa +15% de dano quando ataca à distância. |
| **20** | **Recuo Tático** | ativa CD2 | Afasta-se uma casa do alvo. Não fecha o movimento do turno. |
| **30** | **Flecha Perfurante** | ativa CD3 | Causa 120% do ATK reduzindo a DEF do alvo em 30% durante o golpe. |
| **40** | **Passo Leve** | passiva | Ignora o custo extra de terreno difícil. |
| **50** | **Marca do Caçador** | passiva | Ao atacar, aplica −4 DEF e −4 SPD no alvo por 2 turnos. Não acumula. |
| **60** | **Olho de Águia** | passiva | Recebe +1 de alcance da arma. |
| **70** | **Chuva de Flechas** | ativa CD4 | Causa 90% do ATK numa cruz de raio 1 centrada no alvo. |
| **80** | **Distância Segura** | passiva | Recebe 20% menos dano de atacantes corpo a corpo. |
| **90** | **Tiro Rápido** | passiva | Ataques básicos contra alvos sem aliados adjacentes acertam uma vez a mais. |
| **100** | **Tiro Fatal** | ativa CD8 | Causa 250% do ATK ignorando 20 pontos de DEF. |

**Ciclo de atributos:** ciclo de nove pontos com dois verdes — `vermelho ×4, verde, vermelho ×3,
verde` —, repetido dez vezes em 90 pontos. Fecha em 20 verdes e 70 vermelhos, sem resto.

## A leitura da classe

A trilha responde a uma pergunta só: **como manter distância?** Nada aqui melhora o corpo a
corpo, e é deliberado — uma classe de papel com resposta para adjacência é uma classe sem
fraqueza.

As quatro ferramentas são diferentes de propósito, e cada uma cobre um jeito de ser alcançado:

- **Recuo Tático** (20) responde a quem já chegou. `keepsMove` é o que a torna jogável: sem
  isso, ela gastaria a ação para conceder um passo que a regra de "agir fecha o movimento"
  acabou de tirar.
- **Passo Leve** (40) responde ao terreno, que é o instrumento que o mapa usa contra alcance.
- **Marca do Caçador** (50) responde ao perseguidor: −4 SPD é a diferença entre ele te dobrar
  e não te dobrar.
- **Olho de Águia** (60) responde a todos de uma vez. Alcance 4 com movimento 2 é a assinatura
  da classe — ele atira de onde ninguém que ande 2 chega em um turno.

## Ressalvas de balanceamento

Desenho a decidir, não regra em vigor. Medido: **100,0% de contribuição marginal** — a classe
nunca perdeu um slot —, num meta cujo espalhamento é 62,5 pontos.

1. **O Tiro Rápido mata o bruiser em um turno, e desfaz o alvo de 2 golpes.** Medido a 3 casas
   contra a ficha de referência do Guerreiro: **61 por golpe × 3 golpes = 183** contra 100 de
   HP. Os três golpes são o básico, mais o dobro por SPD (100 contra 50), mais o do Tiro
   Rápido. A causa raiz é o golpe duplo — questão aberta 1 do [README](README.md) —, mas o
   ponto 90 é o que empilha por cima: a condição de "alvo isolado" foi escrita justamente para
   impedir isso, e num 5v5 alvos isolados são o que um arqueiro procura o tempo todo.
2. **O Tiro Certeiro fura a fraqueza declarada da classe.** Sem ele, ATK 100 contra DEF 100 é
   zero e o tank simplesmente não é alvo do Arqueiro. Com +15% no ponto 10 são 115 − 100 =
   **15**, e o alvo que não era dele passa a ser dele em sete golpes. Sete é lento, mas não é
   "nunca" — e "nunca" era o ponto. Condicionado a alvo de defesa baixa, ou flat em vez de
   percentual, a fraqueza sobreviveria.
3. **Distância Segura faz mais do que foi escrita para fazer.** A intenção era comprar um turno
   contra quem chegou. Medido com o Guerreiro adjacente, ela leva o golpe dele de 74 para **59**
   — e como o Arqueiro tem 70 de HP, isso transforma "morre em 1" em "morre em 2". Somada ao
   revide dobrado (SPD 100 contra 50), o resultado é que **o Guerreiro morre primeiro**: 122 de
   revide contra os 100 de HP dele. Ver [Encostar não é vitória](README.md#encostar-não-é-vitória).
   Ela é a primeira coisa a olhar depois do golpe duplo — não porque o número seja grande, mas
   porque ele cai exatamente em cima do limiar de um golpe.
4. **Chuva de Flechas e Tiro Fatal competem pelo mesmo turno, e o de baixo ganha.** 90% em cruz
   de raio 1 (CD4) contra 250% em alvo único (CD8): a área acerta até cinco unidades por 90
   cada, o capstone acerta uma por 250. Em 5v5 a matemática favorece a de CD4 quase sempre, e
   um capstone que só é melhor no 1v1 é um capstone que não é jogado.
5. **Olho de Águia é o ponto mais forte da trilha e está no meio dela.** Alcance 4 contra
   movimento 2 é a única coisa no jogo que torna uma unidade inalcançável em um turno. Com o
   alcance tendo deixado de ser pago na rolagem, ele passou de forte a decisivo: se o
   balanceamento tiver que cortar algo do Arqueiro, é aqui — e não nos números de dano.
