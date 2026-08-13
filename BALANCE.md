# Balanceamento

> Medições com `bun run sim meta`, formato canônico 5v5.
> Reproduzir: `bun run sim meta --level 50 --repeat 24`

Este documento é o registro do que a simulação encontrou e do que foi feito a respeito.
Existe porque, com 8 caminhos escolhidos 3 a 3, o balanceamento não cabe na cabeça de
ninguém — e porque quem for mexer nos números depois precisa saber o que já foi tentado, e
por quê.

---

## Como medir

Duas medições, e confundir as duas leva a conclusões erradas.

**`--mode marginal` (padrão).** Uma unidade da build sob teste mais 4 baselines, contra 5
baselines. Responde **"esta build vale um slot no time?"**. 50% significa que vale
exatamente um slot médio.

**`--mode mono`.** Times de 5 cópias da mesma build, todos contra todos. Mede a
*composição* junto com a build, e por isso condena qualquer arquétipo que dependa de
aliados: cinco Guardiões não conseguem matar ninguém e perdem 100% — o que não diz nada
sobre o Guardião.

A primeira rodada de medições usou `mono` e produziu 100% de espalhamento que parecia um
desastre. Metade daquilo era artefato de medição.

---

## Sistemas — calibrados

Três correções na engine, todas com o mesmo formato: o simulador expôs um número absurdo,
o diagnóstico apontou uma causa estrutural, a correção foi um parâmetro ou uma regra.

### 1. SPD era estritamente dominante

**Sintoma.** 100% de espalhamento; Assassino Veloz vencendo tudo.

**Diagnóstico.** Razão de SPD de **3,07x** entre presets. Com a barra de iniciativa
acumulando SPD crua, 3x de SPD dava 3x de turnos — e frequência de turno multiplica *tudo*
o que a unidade faz: dano, cura, uso de habilidade, reposicionamento. Nenhum outro atributo
multiplica tudo; o dobro de ATK não vale o dobro de dano, porque a defesa é subtraída.

É a preocupação registrada em **D1** — velocidade contando duas vezes — reaparecendo por um
caminho que a decisão não previa: não pelo doubling, e sim pelos ganhos de atributo.

**Correção.** A barra acumula a uma taxa comprimida:
`gaugeRate(spd) = GAUGE_BASE + spd × GAUGE_SPD_WEIGHT / 100`. Uma razão de 3,07x em SPD
virou ~1,6x em turnos. SPD continua valendo o número cheio para tudo o mais.

### 2. Unidades com SPD 0 nunca agiam

**Sintoma.** Guardião de Linha com SPD 0 na tabela de diagnóstico.

**Diagnóstico.** Quando o piso dos atributos passou a ser 1 em vez do nível, uma armadura
Pesada (−4 SPD) num personagem sem investimento em velocidade produzia SPD 0 — e
`nextActor` ignora unidades com SPD ≤ 0. A unidade ficava viva no tabuleiro e
permanentemente fora do jogo. Com o piso antigo isso era aritmeticamente impossível.

**Correção.** Piso de 1 em todo atributo, aplicado depois das penalidades de arma e
armadura.

### 3. DEF e RES eram atributos-armadilha

**Sintoma.** DEF mediana em **9%** do ATK mediano; batalhas terminando em 3 golpes.

**Diagnóstico.** Com dano por subtração, um ponto de HP e um ponto de DEF compram a mesma
coisa — golpes sobrevividos — mas em quantidades muito diferentes:

| | Ganho de sobrevivência |
|---|---|
| 1 ponto de HP | `valor / dano` |
| 1 ponto de DEF | `HP / dano²` |

Com HP na casa de 1000 e dano na casa de 130, um ponto de HP a 25 valia ~0,19 golpe e um
ponto de DEF a 1 valia ~0,006 — trinta vezes menos. O jogo oferecia DEF e RES e punia quem
os escolhesse.

**Correção.** `STAT_POINT_VALUE` passou a ser por atributo: HP 16, DEF/RES 2, o resto 1. Os
valores saem de igualar as duas expressões acima nos valores típicos medidos.

**Interdependência que custou caro descobrir.** Uma passagem intermediária ajustou só o HP
(para 32) sem refazer a conta de DEF nem renormalizar os caminhos. Resultado: 20 golpes para
derrubar uma unidade e **todas** as partidas do meta empatando no limite de turnos. Os três
números — valor de HP, valor de defesa e `perPoint` dos caminhos — formam um sistema: mexer
em um sem os outros desequilibra os três.

### 4. Caminhos rendiam valores incomparáveis por ponto

**Diagnóstico.** Os `perPoint` foram escritos quando um ponto de HP valia 10. Depois da
recalibração, medindo cada ciclo em *equivalentes de ponto de atributo*:

| Caminho | Equivalentes por ponto |
|---|---|
| Assassino | 2,50 |
| Mago de Batalha | 2,25 |
| Atirador | 2,05 |
| … | … |
| Clérigo | 0,92 |
| **Guardião** | **0,64** |

Quase 4x de diferença. Os caminhos defensivos eram conteúdo morto por aritmética, não por
design.

**Correção.** Todos os ciclos renormalizados para **~1,5 equivalentes por ponto** — abaixo
de 1,5×4 = 6 por ciclo, porque o ponto de caminho também compra habilidades. Há um teste
que falha se um caminho novo sair da faixa de 1,2 a 1,8.

### Estado atual dos sistemas

| Métrica | Alvo | Nível 50 | Nível 100 |
|---|---|---|---|
| DEF mediana ÷ ATK mediano | 20%–60% | **22%** | **21%** |
| Golpes para derrubar | 8–12 | **9,4** | **10,8** |
| Turnos até o contato | 2–3 rodadas | ~2 | ~2 |

A fórmula de dano com percentuais aditivos escala bem entre os dois níveis. O risco
principal antecipado em research.md §10 — a subtração degenerar em escala alta — **não se
concretizou** em nenhuma das configurações testadas.

---

## Conteúdo — aberto

Com os sistemas na faixa, o espalhamento do meta continua em 100%, e o padrão mudou de
lugar:

| Build | Contribuição marginal, nv50 |
|---|---|
| Berserker Puro | 100% |
| Guardião de Linha | 100% |
| Atirador de Elite | 33% |
| Vanguarda | 33% |
| Escaramuçador | 33% |
| Piromante | 9% |
| Comandante de Campo | 8% |
| Assassino Veloz | 0% |
| Lâmina Arcana | 0% |
| Sacerdote de Guerra | 0% |

### A. Sobrevivência tem retorno crescente; dano tem retorno linear

Este é o achado central da rodada, e é **estrutural**.

Com ~10 golpes para derrubar uma unidade, sobreviver um golpe a mais significa agir uma vez
a mais — e portanto causar mais dano. HP e DEF compram turnos; turnos compram dano. ATK
compra só dano.

O resultado é que builds resistentes acumulam vantagem ao longo da partida enquanto glass
cannons precisam matar antes de morrer, e com 10 golpes de margem raramente conseguem. Daí
Berserker (ATK+HP) e Guardião (HP+DEF) em 100% e Assassino (ATK+SPD, pouco HP) em 0%.

Três saídas possíveis, em ordem de custo:

1. **Reduzir os golpes para derrubar** para a faixa de 5–7. Menos margem, glass cannons
   voltam a ser viáveis. Custo: partidas mais curtas, mais decididas pelo primeiro contato.
2. **Dar às builds rápidas uma forma de converter velocidade em sobrevivência** — esquiva,
   reposicionamento após atacar, dano reduzido de longe. É conteúdo, não sistema.
3. **Aceitar** que resistência é o eixo dominante e balancear em torno disso, tornando
   controle e alcance as respostas ao invés de velocidade.

A opção 2 é a mais alinhada com o pilar de que a build é o jogo, e a mais cara.

### B. O generalista é estritamente pior em nível 50

A aritmética de research.md §4.4 previa que o generalista compensaria profundidade com
quantidade de habilidades. Em nível 100 acontece (12 contra 11). **Em nível 50, não:**

| Build | Distribuição | Habilidades | Tier máximo |
|---|---|---|---|
| Especialista | 50/0/0 | 6 | 50 |
| Generalista | 17/17/16 | 6 | 10 |

Mesma quantidade, tiers muito mais rasos. **Não corrigido** — a correção é decisão de
design, não ajuste de número:

1. Tiers mais próximos no começo (1, 5, 10, 20, 30, …), para o generalista destravar mais
   habilidades cedo.
2. Aceitar que nível 50 favorece especialização e nível 100 favorece generalismo, e tratar
   isso como diferença deliberada entre os dois formatos de sala.

A opção 2 custa zero, mas precisa ser uma escolha declarada em vez de um acidente.

### C. Piromante é totalmente back-loaded

Toda a força do caminho está em Conflagração (tier 50) e no que vem depois. Antes disso ele
não faz nada de relevante, e fica em 9% no nível onde só se chega ao tier 50. Um caminho não
deveria ser inútil em metade dos formatos do jogo — os tiers 1–40 precisam se sustentar
sozinhos.

### D. Guardião vence, mas por atrito

100% de contribuição marginal com **383 turnos de média**, contra ~180 dos demais. Ele não
ganha a partida: sobrevive até o oponente não conseguir mais matá-lo. Com vitória só por
eliminação, isso é um vencedor legítimo e uma partida ruim.

Vale considerar uma condição de vitória alternativa (controle de área, objetivo no mapa) ou
dar ao Guardião uma forma de converter sobrevivência em dano.

---

## Próxima rodada

Ordem sugerida, da causa mais estrutural para a mais cosmética:

1. Decidir **A** — é a causa da maior parte do espalhamento atual.
2. Decidir **B** — escolha de design que destrava o resto.
3. Dar conteúdo aos tiers 1–40 do Piromante (**C**).
4. Reavaliar **D** depois de 1–3; pode se resolver sozinho.
5. Rodar `sweep` em cada caminho e verificar se a curva de investimento é monotônica.

---

## Rodada 3 — o turno aberto (medição, não correção)

O turno deixou de ser uma intenção atômica: agora cada passo é aplicado na hora e a vez só
passa quando o orçamento acaba. Isso não foi feito por balanceamento — foi feito porque uma
família inteira de habilidades estava desligada (ver `packages/engine/test/turn.test.ts`).
Mas mudou o combate de verdade, e a medição precisa ficar registrada.

### O que mudou de mecânica

1. **Movimento sobra e pode ser gasto depois de agir.** Antes, mover resolvia antes de tudo
   e o resto do turno acabava. Agora quem anda 1 de 2, ataca e ainda tem 1 casa para recuar.
   Golpear e sair de alcance passou a existir.
2. **Ações extras finalmente funcionam.** Jogo de Pés (tier 20), Ataque Extra (30) e Combo de
   Corte (70) concediam cotas a um turno que já tinha terminado. Eram três tiers mortos.
3. **Movimento zero é zero.** A regra do primeiro passo ignorava o movimento restante, então
   o Agarrar nunca prendeu ninguém.

### Contribuição marginal — Lv50, 5v5, depois da mudança

| build | taxa | turnos |
| --- | ---: | ---: |
| Berserker Puro | 100.0% | 229 |
| Guardião de Linha | 100.0% | 390 |
| Espadachim | 83.3% | 214 |
| Sacerdote de Guerra | 75.0% | 388 |
| Vanguarda | 54.5% | 317 |
| Atirador de Elite | 8.3% | 267 |
| Piromante Incendiário | 8.3% | 267 |
| Assassino Veloz | 0.0% | 265 |
| Lâmina Arcana | 0.0% | 249 |
| Comandante de Campo | 0.0% | 285 |
| Escaramuçador | 0.0% | 258 |

**Espalhamento: 100%** (era 94,4%). Piorou, e a direção é clara: quem ganhou foi o corpo a
corpo. Faz sentido — recuar depois de bater era exatamente o que faltava para o melee, e a
distância deixou de ser proteção suficiente. Três das quatro builds no topo são de contato.

### E. O recuo pós-ação favorece o corpo a corpo (aberto)

Não é um bug: é a consequência de desenho que o simulador acusou na primeira medição. As
saídas possíveis, em ordem de custo:

1. **Aceitar.** O alcance vira uma vantagem menor do que era, e os caminhos à distância
   precisam de compensação própria — o que se resolve em conteúdo, não em regra.
2. **Ataque de oportunidade.** Sair do alcance de um inimigo adjacente custa um contra-ataque.
   Devolve peso ao posicionamento e é o remédio clássico. Custa uma regra nova, e regras
   novas no combate são caras.
3. **Movimento gasto ao agir.** Agir zera o movimento restante, salvo por habilidade que
   conceda o contrário. Preserva a Disparada e o Combo de Corte, e mata o hit-and-run
   genérico — mas ressuscita metade do problema original em forma mais sutil.

Nada disso é urgente antes de resolver **A**, que continua sendo a maior fonte de
espalhamento. Registrado para não parecer que o número piorou sem explicação.

---

## Rodada 4 — o arcano I e a poda do catálogo

O catálogo de caminhos passou a ser os 22 Arcanos Maiores (removidos desde então; ver `docs/classes/`). **I —
O Mago** foi implementado e sete dos oito genéricos saíram; restam três caminhos: o arcano,
o Caminho da Espada (prova de conceito, e única cobertura de ação etiquetada) e o Guardião
(único eixo defensivo). As armas encolheram junto, por invariante: toda arma precisa de um
caminho que a conceda.

### O baseline precisou mudar, e o motivo é aritmético

A primeira medição depois da poda deu **50% de espalhamento e 400 turnos em tudo** — o que
parecia equilíbrio perfeito e era o contrário: *nenhuma* partida terminava. O espelho do
baseline acabava com 5 sobreviventes de cada lado.

Causa: com três caminhos e `PATHS_PER_BUILD` igual a 3, toda build leva os três, e um deles
é defensivo. O baseline antigo dividia os pontos igualmente, o que colocava 34 pontos no
ciclo do Guardião mais o +10% de DEF do ponto 1 dele. Do outro lado, o ciclo do Mago alterna
SpATK e ATK, então metade dos pontos ofensivos não alimenta a arma equipada. O resultado foi
ATK + Might **abaixo** da DEF do alvo, e o combate inteiro virou o piso de 1 de dano.

Não é bug: é a consequência direta de tirar seis caminhos ofensivos de um conjunto de
referência que dependia deles. O baseline foi refeito para 40/40/20 (Espada, Mago, Guardião)
com os pontos de atributo concentrados em ATK. Com isso o espelho volta a terminar em ~198
turnos.

### Contribuição marginal — depois da poda

| build | Lv100 | turnos | Lv50 | turnos |
| --- | ---: | ---: | ---: | ---: |
| Espadachim | 100.0% | 106 | 100.0% | 136 |
| Guardião de Linha | 100.0% | 356 | 50.0% | 400 |
| Sentinela | 100.0% | 335 | 50.0% | 400 |
| Comandante de Campo | 14.3% | 169 | 12.5% | 210 |
| O Mago | 12.5% | 107 | 0.0% | 186 |
| Mago de Lâmina | 0.0% | 140 | 0.0% | 188 |
| Lâmina Arcana | 0.0% | 110 | 12.5% | 212 |

**Espalhamento: 100%** nos dois níveis. O padrão de sempre — corpo a corpo e sobrevivência
no topo — e o Mago no fundo.

### F. A IA não consegue medir um caminho de utilidade (aberto)

`evaluate` enxerga vida, morte e distância, e nada mais. É deliberado: essa cegueira é o que
a torna instrumento de medição em vez de opinião sobre o balanceamento (ver `packages/sim/src/ai.ts`).

O preço aparece agora. Um caminho cuja tese é *utilidade que não custa o turno* não tem
nenhum termo na heurística: reposicionar um aliado, criar um obstáculo, transmutar terreno e
trocar duas unidades de lugar valem exatamente zero para ela. A IA usa as habilidades — o
`inspect` mostra Raio Arcano, Barreira, Como em Cima, Prestidigitação e Mão que Empurra
sendo jogadas —, mas escolhe entre elas às cegas.

Então **12,5% não mede o Mago; mede o que a IA consegue ver dele.** Antes de mexer em número
do caminho, o instrumento precisa aprender a pontuar posição. Saídas possíveis, em ordem de
custo: um termo de formação (aliados adjacentes, linha de tiro bloqueada) na avaliação; um
termo de valor de status ativo; ou aceitar que caminhos de utilidade se medem em PvP e não
em simulação.

### G. O ciclo do Mago dilui metade de cada ponto até o tier 100

Sweep do investimento, Lv100 5v5:

| pontos | vitória vs meta | turnos |
| ---: | ---: | ---: |
| 20 | 77.8% | 252 |
| 40 | 66.7% | 238 |
| 60 | 30.0% | 237 |
| 80 | 10.0% | 205 |
| 100 | 15.4% | 167 |

A curva é **monotonicamente decrescente**, que é o pior formato possível: cada ponto a mais
no caminho piora a build. Parte é o achado **F**. Mas há uma causa própria: o ciclo alterna
SpATK e ATK, e uma arma só usa um dos dois. Entre os pontos 1 e 99, metade de cada ponto
vazio é desperdiçada — e só **O Mago** (ponto 100) unifica os dois de vez, com **Como em
Cima** (ponto 40) fazendo isso por um turno.

Isso é coerente com a carta e péssimo como curva. As saídas, em ordem de custo:

1. **Aceitar e compensar nos tiers rasos.** O caminho paga adiantado em habilidade o que
   perde em atributo. Hoje não paga o suficiente.
2. **Antecipar a unificação.** Mover algo como o ponto 100 para o meio da trilha, deixando
   ao ponto 100 uma transformação de outra natureza.
3. **Trocar o ciclo.** Um atributo principal só, e a dualidade fica por conta das
   habilidades. É a saída mais barata e a que menos respeita o arcano.

Nada disso antes de resolver **F**: com o instrumento cego para utilidade, qualquer correção
aqui estaria mirando um número que não mede o que diz medir.

---

## Rodada 5 — agir fecha o movimento (achado E, resolvido)

O achado **E** ficou aberto desde a rodada 3: com o turno aberto, bater e sair do alcance
era grátis, distância deixava de ser proteção, e o corpo a corpo levava tudo. Das três
saídas registradas lá, a escolhida foi a terceira — **agir fecha o movimento que sobrou**.

A implementação não é um sinalizador novo: `closeMovement` gasta o movimento restante. O
modelo já era `movimento efetivo − movimento gasto`, e essa aritmética dá de graça a exceção
que a regra precisa — um status que conceda movimento *depois* da ação volta a abrir um
passo, porque aumenta o total sem mexer no gasto. A Disparada continua funcionando, e é a
única habilidade com `keepsMove` no catálogo.

### Contribuição marginal — Lv100, 5v5, antes e depois

| build | antes | depois | turnos |
| --- | ---: | ---: | ---: |
| Espadachim | 100.0% | 100.0% | 133 |
| Sentinela | 100.0% | 100.0% | 336 |
| Lâmina Arcana | 0.0% | **62.5%** | 172 |
| Guardião de Linha | 100.0% | **50.0%** | 400 |
| Comandante de Campo | 14.3% | **28.6%** | 212 |
| O Mago | 12.5% | 12.5% | 131 |
| Mago de Lâmina | 0.0% | 0.0% | 126 |

O espalhamento continua em 100%, mas o formato mudou na direção prevista: as builds híbridas
subiram e o tanque puro caiu de 100% para 50%. Bater e recuar era o que sustentava a
vantagem do contato, e sem isso o meio da tabela deixou de ser vazio.

O que **não** mudou foi o Mago, e isso reforça o achado **F**: a IA continua sem termo para
utilidade, então mexer na regra de movimento não move um caminho cuja força é posicional.

### Nota sobre a medição

A IA sempre propôs `mover → agir`, nunca `agir → mover`. A diferença nos números vem do
turno aberto: ela é chamada de novo depois de agir, e antes disso ainda conseguia andar. A
regra fechou essa segunda chamada.


---

## Rodada 6 — os 21 arcanos, e o piso de 1 de dano visto de dentro do jogo

Os arcanos II a XXI entraram no catálogo (`packages/content/src/paths/`). Nada aqui é medição
de simulador ainda: é o relato de uma partida 1v1 real e a conta que ela expôs.

### H. Defesa custa metade do que vale, e por isso zera o dano (aberto)

**Sintoma.** Personagem de nível 50 com ATK 51, SpATK 47, DEF 43, RES 83, atacando um espelho
de si mesmo. Golpe mágico causando **1 de dano**; golpe físico causando 32.

**Diagnóstico.** É o piso de 1 (`computeDamageBreakdown`, passo 6), e a conta é direta:

| arma | ataque | − defesa | resultado | dano | golpes p/ matar |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tomo (mágico) | 71 | 83 | −12 | **1** | 496 |
| Cajado (mágico) | 65 | 83 | −18 | **1** | 496 |
| Espada (físico) | 75 | 43 | 32 | 32 | 16 |
| Machado (físico) | 79 | 43 | 36 | 36 | 14 |

A causa raiz não é o piso, é a **moeda**. Um ponto de atributo compra 1 de ATK e 2 de DEF/RES
(`STAT_POINT_VALUE`, correção do achado 3), mas a defesa é subtraída **1:1** do dano. Com N
pontos de cada lado:

```
ataque  = 1 + N     + Might(24)
defesa  = 1 + 2 × N + armadura(10)
```

O ataque só ganha enquanto `N < 14`. A partir do 14º ponto a defesa cresce duas vezes mais
rápido e nunca é realcançada — e, como a subtração tem piso de 1, o resultado não é "dano
menor", é **imunidade**. É a mesma falha registrada na rodada 4 ("o combate inteiro virou o
piso de 1 de dano"), agora vista do lado do jogador em vez do relatório: lá foi baseline mal
montado, aqui é qualquer build que invista a sério em RES ou DEF.

Piora com os arcanos porque metade dos ciclos novos alimenta defesa: `res · spatk · res · hp`
da Sacerdotisa rende ~36 de RES só dos pontos vazios, antes de qualquer ponto de atributo.

**Correção — não aplicada, por decisão.** Três saídas, com o efeito medido na ficha acima:

1. **Eficiência da defesa.** `beforeFloor = scaled + flat − defense × 0,5`. Um ponto gasto em
   DEF passa a valer 1 de mitigação — a mesma moeda que ATK. Tomo: 71 − 41 = **30**. Mantém o
   achado 3 resolvido (DEF continua rendendo mais que HP) sem conceder imunidade. É a saída
   recomendada, e é uma constante nova.
2. **Might muito maior** (24 → ~55). Não mexe na fórmula, mas achata a diferença entre investir
   e não investir em ataque: o Might é constante e passaria a ser a maior parte do dano.
3. **DEF/RES voltarem a 1 por ponto.** Resolve o piso e reabre o achado 3 — DEF volta a valer
   ~30x menos que HP.

Fica **aberto** de propósito: é calibração, e mexer nela desloca o valor de todo o conteúdo já
escrito. A próxima passada com o `sim` decide, e ela precisa medir os três eixos juntos — valor
de HP, valor de defesa e `perPoint` dos caminhos formam um sistema (achado 3).
