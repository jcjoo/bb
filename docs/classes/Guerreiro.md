# Guerreiro

Fica mais forte cercado: cada inimigo ao alcance é um bônus, e cada golpe recebido apressa o
próximo golpe dele.

## Ficha

| | |
| --- | --- |
| Arma | **Espada** — Mov 2, físico, alcance 1, rolagem 100% |
| Id no motor | `guerreiro` (`packages/content/src/classes/guerreiro.ts`) |
| Pontos de atributo | **45 verdes · 45 vermelhos** — classe balanceada |
| Pool verde (HP/DEF/RES) | 180 |
| Pool vermelho (ATK/SpATK/SPD) | 180 |

Distribuição típica dentro dos pools, com piso 30 e teto 100 por atributo:

```
HP 100 · DEF  50 · RES 30      ATK 100 · SPD 50 · SpATK 30
```

É a ficha de 2 golpes da tabela de alvos: leva 50 de um golpe de Espada maximizado (100 − 50) e
morre no segundo. Mata um papel em um golpe (100 − 30 = 70 contra 70 de HP) e **não fura um
tank** com o ataque básico — para isso ele tem o Corte Radiante, que corta metade da DEF.

## A trilha

| ponto | habilidade | tipo | efeito |
| ---: | --- | --- | --- |
| **10** | **Instinto de Batalha** | passiva | Recebe +2 ATK e +2 DEF por inimigo a até 2 casas, e +2 RES por aliado a até 2 casas. |
| **20** | **Manobra Ofensiva** | passiva | Ao atacar, aplica −5 ATK e −5 DEF no alvo por 1 turno. Não acumula. |
| **30** | **Último Suspiro** | ativa 1×/batalha | Restaura 50% do HP máximo. |
| **40** | **Espada Veloz** | passiva | Revida qualquer ataque recebido, a qualquer distância, se a própria SPD for maior que a de quem atacou. |
| **50** | **Corte Radiante** | ativa CD5 | Causa 100% do ATK, reduz a DEF do alvo em 50% durante o combate, e restaura 50% do dano causado. |
| **60** | **Instinto de Batalha II** | passiva | Recebe +2 ATK e +2 DEF por inimigo a até 2 casas, e +2 RES por aliado a até 2 casas. |
| **70** | **Mantendo Posição** | passiva | Se não atacar no turno, dobra a própria SPD até o começo do turno seguinte. |
| **80** | **Liderança** | passiva | Aliados a até 2 casas recebem +4 RES. |
| **90** | **Perseverança** | passiva | Sempre que for atacado, avança todas as recargas em 1. |
| **100** | **Corte Dimensional** | ativa CD10 | Causa 300% do ATK. |

**Ciclo de atributos:** alterna **vermelho** e **verde** a cada ponto vazio, começando em
vermelho — 90 pontos, 45 de cada, sem resto.

## Notas de escrita

Preenchimentos feitos para a trilha ser implementável. Nenhum estava decidido no rascunho, e
estão listados para serem confirmados em vez de herdados em silêncio:

- **Manobra Ofensiva** ganhou `1 turno` e `não acumula`. O motor exige `duration` em toda
  modificação de atributo, e a diferença entre acumular e não acumular é a diferença entre −5 e
  −20 de DEF ao fim de uma rodada.
- **Último Suspiro** virou `50% do HP máximo`. `50% da vida` é ambíguo, e os dois sentidos ficam
  ao dobro de distância um do outro justamente quando a habilidade é usada.
- **Luta com Espada** saiu da trilha: proficiência é propriedade da classe e agora está na ficha.
  É o que fecha a conta em 10 habilidades exatas.
- **Instinto de Batalha II** continua cópia literal do ponto 10, como no rascunho. Ver a primeira
  ressalva.

## Ressalvas de balanceamento

Desenho a decidir, não regra em vigor. As contas usam a ficha típica acima e as fichas de papel
e tank do [README](README.md).

**A medição do `sim` coloca uma coisa na frente de todas as outras:** o Guerreiro faz **0
vitórias em 20 duelos** contra o Arqueiro e contra o Mago, e o Guerreiro Veloz mede 37,5% de
contribuição marginal num meta cujo topo é 100%. A causa não é nenhuma das ressalvas abaixo — é
o golpe duplo, que transforma o alvo de 2 golpes da classe em 1 (ver
[Medições](README.md#medições)). Nada aqui vale calibrar antes disso.

1. **Instinto de Batalha II é o ponto 10 outra vez.** Mesmos números, mesmo texto, 50 pontos
   depois. Somados, com 3 inimigos por perto são +12 ATK e +12 DEF — o que é forte e certo: o
   Guerreiro fica mais duro exatamente quando é focado, e cercá-lo vira decisão em vez de
   execução. O problema é o *como*: ou o ponto 60 muda comportamento (alcance maior, ou converte
   a metade de RES em algo que a classe use), ou os dois se fundem e o ponto 60 fica livre.
2. **Último Suspiro vale um golpe inteiro.** +50 de HP numa unidade de 100 é literalmente um
   golpe de bruiser a mais. Numa economia de 2 golpes isso é uma vida extra, e é a habilidade
   mais forte da metade de baixo da trilha. Ver a questão aberta 7 do README.
3. **Corte Radiante deixou de estar errado, e virou a peça mais importante da classe.** Com a
   Espada em 100%, os `100% do ATK` dela são exatamente um golpe básico — e o −50% de DEF é
   ganho puro por cima. Contra um tank de DEF 100 ela faz 50 onde o ataque básico faz 0: **é a
   única razão pela qual "o básico não fura tank" é uma decisão aceitável e não um buraco.** A
   ressalva que resta é a cura (item 5).
4. **Perseverança transforma CD5 em ~CD1,5.** Num 5v5 o Guerreiro é atacado ~3 vezes por rodada e
   cada ataque avança todas as recargas. Somado ao avanço natural, nenhuma recarga da classe volta
   a ser sentida — e a mais afetada é justamente o Corte Radiante, que cura. Um teto de "no
   máximo uma vez por turno" resolve sem tirar a ideia.
5. **A cura do Corte Radiante desfaz meio golpe por uso.** 50% de ~50 de dano são 25 de HP, um
   quarto da vida da ficha — e contra a ficha couraçada, metade do que ela consegue tirar. Com a recarga real perto de 1,5 turnos (ressalva 4), o Guerreiro cura
   mais rápido do que um bruiser inimigo consegue tirar. Cura em percentual pequeno do HP máximo
   é o formato que sobrevive aos alvos de HKO.
6. **Espada Veloz apaga a vantagem de alcance.** Revidar a qualquer distância significa que Arco e
   Tomo perdem a razão de existir contra esta classe — e o alcance deles já foi pago na rolagem
   da arma, então eles pagariam duas vezes. Revidar a distância com dano reduzido, ou só dentro de
   Mov + alcance, mantém a habilidade sem apagar o posicionamento.
7. **Liderança dá RES a quem está levando dano físico.** Os aliados a 2 casas de um Guerreiro são
   a linha de frente, e a linha de frente leva golpe físico. +4 DEF faria o trabalho — e a classe
   já tem RES no Instinto, sem usar nenhuma das duas.
8. **Encostar não é vitória — e essa é a ressalva que reordena todas as outras.** A intenção
   declarada é que o Guerreiro destrua um papel ao alcançá-lo. Medido com ele **já adjacente**:

   | | golpe dele | revide |
   | --- | --- | --- |
   | contra o Arqueiro | 59 → **2 turnos** para matar | 61 × 2 = 122 → **1 turno** |
   | contra o Mago | 59 → **2 turnos** para matar | 85 × 2 = 170 → **1 turno** |

   Ele precisa de dois turnos para derrubar 70 de HP e morre no primeiro revide. O ponto 80 dos
   dois papéis (−20% de dano corpo a corpo) leva o golpe de 74 para 59 e transforma 1 golpe em
   2; o revide vem dobrado porque SPD 50 contra 100 é exatamente a razão de 2.
   Ver [Encostar não é vitória](README.md#encostar-não-é-vitória).

9. **E a classe não tem mobilidade em 100 pontos.** Nem passo extra, nem investida, nem ignorar
   terreno. Mantendo Posição (70) é o plano B para quando ele falha em alcançar; não existe
   plano A. Só que consertar isso hoje não ajudaria: pela ressalva 8, chegar mais rápido é
   chegar mais rápido ao revide. **A ordem é golpe duplo, depois ponto 80 dos papéis, depois
   mobilidade.**
