# Mago

Bate onde ninguém comprou defesa. Alcance 2, dano mágico, e um kit de controle em vez de dano
bruto — porque o dano bruto ele já tem de graça.

## Ficha

| | |
| --- | --- |
| Arma | **Tomo** — Mov 2, mágico, alcance 2, rolagem 100% |
| Id no motor | `mago` (`packages/content/src/classes/mago.ts`) |
| Pontos de atributo | **20 verdes · 70 vermelhos** — papel |
| Pool verde (HP/DEF/RES) | 130 |
| Pool vermelho (ATK/SpATK/SPD) | 230 |

Distribuição típica dentro dos pools, com piso 30 e teto 100 por atributo:

```
HP  70 · DEF 30 · RES 30      SpATK 100 · SPD 100 · ATK 30
```

Mesma divisão de cores do [Arqueiro](Arqueiro.md), e — pela medição — o mesmo **não**-destino se
for alcançado: o Manto Arcano (ponto 80) corta 20% do dano corpo a corpo, o golpe do Guerreiro
chega a 59 contra 70 de HP, e o revide dobrado mata ele primeiro. Ver
[Encostar não é vitória](README.md#encostar-não-é-vitória).

Os dois existem em par de propósito: uma classe de alcance sozinha não prova nada, e é a
**diferença** entre elas que mostra se o eixo de cores separa arquétipos de verdade.

## O que o separa do Arqueiro

Não é o tipo de dano por si — é **qual atributo defende contra ele**.

| | Arqueiro | Mago |
| --- | --- | --- |
| Alcance | 3 | 2 |
| Rolagem | 100% | 100% |
| Defende contra ele | DEF | **RES** |
| Passiva de posição | Olho de Águia: +1 alcance | Passo Etéreo: atira através de aliados |

O Arqueiro compra **distância**; o Mago compra **ângulo**. Atirar por cima da própria linha de
frente é o que permite ao Mago ficar atrás do time em vez de na borda do mapa — é a mesma
resposta ao mesmo problema, resolvida por outro eixo.

E a RES fica em **30 nas três fichas de referência**, porque o pool verde não alcança HP, DEF e
RES ao mesmo tempo. Com o Tomo a 100% e o Foco Arcano a +15%, isso são **85 por golpe contra
qualquer um** — tank incluído, que é o alvo que o Arqueiro não tem. A trilha dele é de controle
por isso: o problema difícil já está resolvido na primeira linha da ficha.

A uniformização de rolagens tirou 20 pontos do Tomo (era 120%) e o dano por golpe caiu de 105
para 85. **Não mudou nada na medição:** ele continua em 100,0% de contribuição marginal, porque
o que o sustenta não é a rolagem — é bater num atributo que ninguém pode comprar.

## A trilha

| ponto | habilidade | tipo | efeito |
| ---: | --- | --- | --- |
| **10** | **Foco Arcano** | passiva | Causa +15% de dano quando ataca à distância. |
| **20** | **Mão que Empurra** | ativa CD2 | Empurra o alvo duas casas para longe. |
| **30** | **Raio Arcano** | ativa CD3 | Causa 130% do SpATK em linha, atravessando obstáculos. |
| **40** | **Barreira** | ativa CD3 | Concede Barreira a um aliado ou a si mesmo por 2 turnos. |
| **50** | **Enfraquecer** | passiva | Ao atacar, aplica −6 RES no alvo por 2 turnos. Não acumula. |
| **60** | **Passo Etéreo** | passiva | Ataques à distância ignoram unidades na linha de tiro. |
| **70** | **Nova** | ativa CD4 | Causa 100% do SpATK num raio de 1 ao redor do alvo. |
| **80** | **Manto Arcano** | passiva | Recebe 20% menos dano de atacantes corpo a corpo. |
| **90** | **Supremacia Arcana** | passiva | Calcula o dano contra a menor entre DEF e RES do alvo. |
| **100** | **Cataclismo** | ativa CD8 | Causa 220% do SpATK numa cruz de raio 2 centrada no alvo. |

**Ciclo de atributos:** ciclo de nove pontos com dois verdes — `vermelho ×4, verde, vermelho ×3,
verde` —, repetido dez vezes em 90 pontos. Fecha em 20 verdes e 70 vermelhos, sem resto.

## Ressalvas de balanceamento

Desenho a decidir, não regra em vigor. Medido na primeira rodada do `sim`: **100,0% de
contribuição marginal** — a classe nunca perdeu um slot, e divide o topo do espalhamento de
62,5 pontos com o Arqueiro.

1. **A RES não é comprável, e é isso que está quebrado — não a classe.** Medido, com o Mago de
   referência a 2 casas contra três fichas de Guerreiro:

   | alvo | dano/golpe | golpes | turnos para morrer |
   | --- | ---: | ---: | :-: |
   | bruiser padrão — HP 100 · DEF 50 · RES 30 | 85 | 2 | **1** |
   | couraçado — HP 70 · DEF 80 · RES 30 | 85 | 2 | **1** |
   | anti-mágico — HP 70 · DEF 30 · **RES 80** | 81 | 2 | **1** |

   Vinte e cinco pontos verdes investidos em RES compram **4 de dano por golpe**. Pior: a mesma
   build fica mais frágil contra o Arqueiro (81 em vez de 61), porque a DEF que ela abandonou é
   a que o Arco ataca. Investir em defesa mágica não só não funciona contra o Mago — piora o
   confronto contra o resto. É a questão aberta 3 do [README](README.md).

2. **A Supremacia Arcana é o que fecha a saída, e por isso é a primeira coisa a cortar.** A
   linha "anti-mágico" da tabela acima só perde 4 de dano porque o ponto 90 redireciona o golpe
   para a DEF do alvo. Sem ela, subir RES para 80 levaria o dano de 85 para 35 — a defesa
   mágica voltaria a ser uma decisão. Escrevi a passiva como fechamento deliberado do
   arquétipo, e a medição diz que o fechamento é forte demais para existir junto com o resto.

3. **O Manto Arcano faz o mesmo que a Distância Segura do Arqueiro, e o mesmo demais.** −20% de
   dano corpo a corpo leva o golpe do Guerreiro de 74 para 59 contra 70 de HP: a diferença entre
   morrer no primeiro golpe e sobreviver a ele. Escrita para comprar um turno, ela está comprando
   o encontro inteiro.

4. **O Enfraquecer empilha no eixo já podre.** −6 RES sobre um atributo que já está em 30 é
   20% da defesa que o alvo tinha. Numa build onde a RES fosse comprável, seria uma boa
   passiva; nesta, é sal na ferida.

5. **A Nova e o Cataclismo se sobrepõem, e o de baixo é mais barato.** 100% do SpATK em raio 1
   (CD4) contra 220% em cruz de raio 2 (CD8). A cruz de raio 2 acerta mais casas, mas em 5v5 o
   raio 1 pega o aglomerado que importa por metade da recarga. Mesmo problema do Arqueiro: o
   capstone só ganha em situações que o meio da trilha já resolveu.

6. **A Mão que Empurra é apoio puro numa economia de uma ação — provavelmente morta.** Empurrar
   *ou* atacar é uma escolha que o jogador resolve atacando, ainda mais numa classe cujo ataque
   básico mata um papel em um golpe. Ou ela vira parte do ataque (empurra ao acertar), ou ganha
   uma cota de ação própria, ou não é jogada.

7. **O alcance 2 não está pagando o que deveria — e agora nada mais está.** A ideia era que o
   Mago comprasse poder de fogo universal com uma casa a menos de alcance e, antes, com 20
   pontos a mais de rolagem. Os 20 pontos foram embora na uniformização e a medição não se
   mexeu: 100,0% antes, 100,0% depois. A casa a menos nunca custou nada, e tirar rolagem não
   alcança o problema. **A alavanca certa é a RES**, não o Tomo.
