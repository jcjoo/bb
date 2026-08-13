# Build Battles — Research & Design Document

> Status: **v0.4** — implementado. Stack revisada após decisão de infraestrutura.
> Data: 2026-08-09
> Escopo desta versão: **PvP apenas.** O modo PvE foi adiado (ver §9).
> Medições de balanceamento e o que elas mudaram: `BALANCE.md`.

---

## 1. Visão do jogo

**Build Battles** é um jogo de batalha tática em grid onde o conteúdo principal não é o
combate em si, mas a **construção do personagem**. O jogador monta builds combinando três
caminhos de habilidade, distribui pontos entre eles, escolhe arma e armadura, e testa o
resultado contra outros jogadores em PvP online.

A frase que resume o jogo: *"o combate é o teste, a build é o jogo."*

Consequência de design mais importante disso: **o sistema precisa ser transparente e
determinístico**. O jogador tem que conseguir olhar duas builds e raciocinar sobre quem
ganha. Se o resultado depende de sorte, a build deixa de ser a variável interessante.

### Pilares

1. **Determinismo total.** Sem dados. Mesma entrada, mesmo resultado, sempre.
2. **Profundidade por combinação, não por complexidade.** Poucas regras, muitas interações.
3. **Ferramenta antes de jogo.** O simulador de builds é cidadão de primeira classe, não
   um debug tool. Não-desenvolvedores precisam conseguir criar e testar builds sozinhos.
4. **Catálogo crescente.** 8 caminhos no lançamento, expandindo indefinidamente. A
   arquitetura tem que tratar caminhos como *dados*, nunca como código.

### Fora de escopo nesta versão

**Campanha PvE.** Adiada por decisão de escopo (D6/D7). Consequências que valem registrar,
porque afetam o que se constrói agora:

- Personagens não têm estado persistente de progressão. Não há XP, não há nível variável.
- Existem apenas dois níveis no jogo: **50 e 100**.
- Não há economia, itens ou desbloqueios. Todo o conteúdo está disponível desde o início.
- A IA continua sendo necessária — não para campanha, mas para o **simulador** (§6), que
  é pilar. É o único componente do PvE que sobrevive ao corte.

Isso torna o jogo, na prática, um **jogo de builds competitivo puro**, o que está alinhado
com o pilar #1: sem grind, a única variável entre dois jogadores é a qualidade da build e
a execução tática.

---

## 2. Decisões técnicas

### 2.1 Stack

**TypeScript sobre Bun, web-first, com Postgres.**

Requisitos: desktop Windows + Linux, online tempo real via WebSocket, viabilidade de mobile
com o mesmo código, e não-devs precisam conseguir testar builds.

Esse último requisito é o que decide o web-first. Se o testador precisa instalar alguma
coisa, ele não testa. Com web, você manda um link.

```
buildbattles/
├── packages/
│   ├── engine/     # regras puras. zero dependências, zero I/O, determinístico.
│   ├── content/    # caminhos, skills, armas, mapas, presets — dados puros.
│   ├── sim/        # IA de referência + CLI de simulação em massa.
│   ├── db/         # Postgres: schema, migrações, acervo, replays.
│   ├── server/     # Bun.serve — Better Auth + REST + WebSocket autoritativo.
│   └── client/     # React + Vite.
└── docker/         # Dockerfiles e nginx
```

| Peça | Escolha | Razão |
|---|---|---|
| Runtime e gerenciador | **Bun** | Executa TypeScript direto, então servidor e simulador não têm passo de build — some a classe de bugs em que produção diverge de desenvolvimento. Workspaces, test runner e cliente SQL já vêm juntos. |
| Linguagem | TypeScript | Uma linguagem para engine, servidor, cliente e simulador. O servidor autoritativo roda *exatamente* o mesmo código de regras que o cliente — impossível dessincronizar. |
| Engine de regras | TS puro, sem deps | Roda no navegador, no Bun e no servidor. Testável sem UI. É o ativo mais valioso do projeto, e há teste que falha se alguém importar algo de fora dela. |
| Persistência | **Postgres** | Acervo, contas e replays. JSONB para as `BuildSpec`, que são documentos e não relações. |
| Autenticação | **Better Auth** | E-mail e senha com sessão em cookie. A mesma sessão governa o WebSocket, então identidade e autoridade ficam no mesmo lugar. |
| Servidor | `Bun.serve` | HTTP e WebSocket no mesmo processo e na mesma porta — é o que permite o cookie de sessão autorizar o upgrade do socket. |
| Render da batalha | **DOM + CSS** | Ver a nota abaixo. |
| UI de menus/editor | React | O editor de build é UI de formulário complexa. HTML/CSS resolve isso em uma fração do tempo de qualquer engine de jogo. |
| Empacotamento | Docker Compose | Postgres, migração, servidor e cliente sobem com um comando. |
| Desktop | Tauri v2 | Binários de ~5 MB (vs ~120 MB do Electron), Windows + Linux nativos, usa a webview do sistema. Pendente. |
| Mobile | Tauri v2 mobile | Tauri v2 tem alvo Android/iOS. É mais novo que o desktop — se der atrito, **Capacitor** é o plano B maduro e usa o mesmo build web. |

**Desvio consciente — PixiJS.** O plano original previa PixiJS para o tabuleiro. A
implementação usa DOM e CSS: um grid de no máximo 96 casas com ~10 unidades não precisa de
WebGL, e o caminho até M3 (o marco crítico, onde não-devs passam a testar builds) fica bem
mais curto sem a camada de render. Como a engine é totalmente separada, trocar o componente
do tabuleiro por um renderer Pixi depois não toca em nenhuma regra — é exatamente o tipo de
decisão que a separação foi feita para permitir adiar.

**Alternativa considerada e descartada — Godot 4:** exporta para Windows, Linux, Android,
iOS e Web, tem WebSocket nativo e é melhor em *game feel*. Mas cria dois problemas sérios
para *este* jogo: (1) simulação em massa headless é desajeitada, e simulação é um pilar; e
(2) o servidor autoritativo teria que ser Godot headless ou uma reimplementação das regras
em outra linguagem — reimplementar regras determinísticas em dois lugares é uma fonte
garantida de bugs de dessincronização.

### 2.2 Determinismo — regras de implementação

Determinismo não acontece por acidente. Regras que a `engine` precisa obedecer:

- **Zero `Math.random()`.** Se algum dia for preciso aleatoriedade (mapas gerados, ordem de
  IA), usar um PRNG com seed explícita passada no estado da batalha.
- **Zero ponto flutuante em cálculo de dano.** Só inteiros. Multiplicadores percentuais
  aplicados como `Math.floor(valor * pct / 100)`. Float diverge entre plataformas.
- **Zero `Date.now()`** dentro da engine. Tempo é entrada, não ambiente.
- **Iteração ordenada.** Nunca iterar `Object.keys()` ou `Set` sem ordenar. Toda coleção de
  unidades tem ordem canônica (time, depois índice de slot).
- **Desempate determinístico.** Todo empate — iniciativa, ordem de efeitos, alvos de área —
  resolve por `(time, slot)`. Sempre.

**Consequência boa:** uma batalha inteira é `{estado inicial, lista de ações}`. Replays são
minúsculos, o servidor valida barato, e o simulador reproduz qualquer partida exatamente.

---

## 3. Sistema de combate

### 3.1 Atributos

Seis atributos, sem MP:

| Atributo | Sigla | Função |
|---|---|---|
| Pontos de Vida | HP | Chega a 0, a unidade sai da batalha. |
| Ataque | ATK | Dano físico. |
| Ataque Especial | SpATK | Dano mágico. |
| Defesa | DEF | Reduz dano físico. |
| Resistência | RES | Reduz dano mágico. |
| Velocidade | SPD | Frequência de turnos. |

**Movimento não é atributo** — é determinado pela armadura (Pesada 1 / Média 2 / Leve 3).
Isso mantém movimento como *escolha* em vez de *stat acumulável*, e evita que a build
ótima seja sempre "tudo em velocidade".

### 3.2 Atributos: piso, pontos e caminhos

Cada nível concede **duas moedas separadas**:

| Moeda | Por nível | O que compra |
|---|---|---|
| **Ponto de caminho** | 1 | Crescimento temático do caminho + habilidade nos tiers 1/10/20/… |
| **Ponto de atributo** | 1 | Um ponto num dos seis atributos, escolhido pelo jogador |

```
atributo_final = PISO
               + pontos_distribuídos_pelo_jogador
               + Σ(bônus dos 3 caminhos)
               + bônus de arma e armadura
               + modificadores de passivas
```

**O piso é 1, não o nível.** Um atributo em que ninguém investiu fica perto de zero. Isso é
duro de propósito: largar uma defesa passa a ser uma decisão com preço, não uma economia
sem custo. Um mago de 1 de DEF toma dano cheio de qualquer coisa que o alcance, e a build
tem que responder por isso com posicionamento ou com aliados.

**Por que duas moedas em vez de uma.** Com moeda única, subir de nível seria uma decisão só,
e a build perderia um eixo inteiro: *que caminhos eu sigo* e *onde ponho meus números* são
perguntas diferentes, e um Guardião com atributos ofensivos ou um Berserker que investiu em
RES são builds legítimas que uma moeda só apagaria.

**Todo ponto de caminho também dá atributo.** O ponto 10 dá o bônus do caminho *e* a
habilidade do tier — nenhum ponto é gasto só em habilidade. Sem isso o jogador encontraria,
a cada dez pontos, um que rendeu menos que o anterior.

**HP tem escala própria.** Vale tanto para o piso quanto para cada ponto investido: um ponto
de HP concede `HP_MULT`. Sem isso, 1 de HP contra ataques de três dígitos não seria uma
escolha, seria um ponto jogado fora — e o atributo deixaria de existir como opção.

**Todas essas constantes — `BASE_STAT`, `HP_MULT` e os bônus por ponto de cada caminho — são
parâmetros de balanceamento, não verdades.** Ficam num único módulo na engine e são
calibradas empiricamente pelo `sim` (§6). O alvo é uma batalha 5v5 de **15 a 30 minutos**, o
que na prática significa 8 a 12 golpes efetivos para derrubar uma unidade média.

### 3.3 Sem MP — economia de recursos

Como as partidas são fechadas e não há long run, MP não faz sentido: só cria contabilidade
sem decisão interessante. Substituição: **cooldown em turnos.**

- Toda habilidade ativa tem um CD em turnos.
- O CD decrementa 1 no início do turno da própria unidade.
- Habilidades de tier alto (50+) podem ter CD longo (4–6 turnos) ou ser **1× por batalha**.

Isso resolve o exemplo do Mago de Batalha sem MP:

> **Lâmina Arcana** (CD 3) — Seu próximo ataque básico usa SpATK em vez de ATK e é
> calculado contra RES em vez de DEF.

A decisão vira *quando* usar, não *se tenho recurso* — que é a decisão tática melhor.

> **Alternativa rejeitada:** pool de "Carga" que regenera por turno. É MP com outro nome,
> e reintroduz a contabilidade que queríamos remover.

### 3.4 Ordem de turnos — barra de iniciativa

Iniciativa individual estilo Final Fantasy Tactics, implementada como barra de acúmulo:

```
a cada tick:
  para cada unidade viva (em ordem canônica):
    unidade.gauge += unidade.SPD
  se alguma unidade tem gauge >= 100:
    a de maior gauge age (empate → menor (time, slot))
    após agir: unidade.gauge -= 100
```

**A barra acumula a uma taxa comprimida, não a SPD crua:**

```
taxa = GAUGE_BASE + floor(SPD × GAUGE_SPD_WEIGHT / 100)     // 50 + SPD/2
```

A compressão foi acrescentada depois da primeira rodada de simulação (ver BALANCE.md).
Motivo: frequência de turno multiplica **tudo** o que a unidade faz — dano, cura, uso de
habilidade, reposicionamento. Com a barra acumulando SPD crua, o dobro de SPD valia o dobro
de tudo, enquanto o dobro de ATK vale menos que o dobro de dano porque a defesa é subtraída.
SPD virava estritamente o melhor atributo do jogo, e o simulador mostrou isso na primeira
medição: 3,07x de razão de SPD entre os presets, meta com 100% de espalhamento.

É a preocupação de **D1** — velocidade contando duas vezes — chegando por um caminho que a
decisão não previa: não pelo doubling, e sim pelos ganhos de atributo dos caminhos.

Com a compressão, uma razão de 3x em SPD vira ~1,6x em turnos. SPD continua sendo uma
escolha real e contínua de build, e continua valendo o número cheio para tudo o mais
(condições de `spd-advantage`, buffs, comparações) — só a frequência de turno é amortecida.

**Sem doubling universal.** Fire Emblem Heroes concede um segundo ataque quando a SPD supera
a do inimigo em 5+, mas combinar isso com a barra de iniciativa faria a velocidade contar
duas vezes e dominaria o meta. O sabor do doubling continua disponível como *skill de
caminho* — por exemplo:

> **Golpe Duplo** — se sua SPD ≥ SPD do alvo + 5, seu ataque básico acerta duas vezes.

Assim é uma escolha de build, não uma regra universal.

### 3.5 Fórmula de dano

Subtração no estilo FEH — o jogador consegue fazer a conta de cabeça — com
**bônus percentuais somados entre si, nunca multiplicados**.

```
Dano Físico = max(1, floor(ATK   × Σbônus% / 100) + bônusFlat - DEF)
Dano Mágico = max(1, floor(SpATK × Σbônus% / 100) + bônusFlat - RES)
```

**Ordem de aplicação** (fixa, e a engine precisa obedecê-la literalmente):

| # | Passo | Detalhe |
|---|---|---|
| 1 | Atributo efetivo | `ATK = ATK_final + Might_da_arma + modificadores_de_atributo` |
| 2 | Somatório percentual | `pct = 100 + Σ(bônus%) − Σ(penalidades%)`, com piso em 0 |
| 3 | Aplicação | `bruto = floor(ATK × pct / 100)` |
| 4 | Flat de dano | `bruto + bônusFlat` |
| 5 | Defesa | `− DEF` (ou `− RES` no mágico) |
| 6 | Piso | `max(1, …)` |

**Distinção que os autores de conteúdo precisam entender:** existem dois tipos de bônus
flat, e eles entram em passos diferentes.

- **Flat de atributo** (passo 1) — "+5 ATK". É multiplicado pelos percentuais depois.
- **Flat de dano** (passo 4) — "+5 de dano". Não é multiplicado, mas também não é diluído.

Um `+5 ATK` numa build com +100% de bônus vale 10 de dano; um `+5 de dano` vale 5 sempre.
Isso é uma alavanca de design útil: efeitos que devem escalar com a build entram no passo 1,
efeitos que devem ajudar builds fracas entram no passo 4.

**Por que aditivo é a escolha certa aqui.** Este é um jogo cuja premissa é empilhar efeitos
de build — e é exatamente aí que percentuais multiplicativos explodem:

| | Multiplicativo | Aditivo |
|---|---|---|
| 5× (+20%) | ×2,49 | ×2,00 |
| 10× (+20%) | ×6,19 | ×3,00 |

Com multiplicação, a build ótima é sempre "empilhe o máximo de percentuais possível" e o
valor de cada bônus depende de quantos outros você tem — o que torna impossível avaliar uma
habilidade isoladamente. Com soma, cada `+20%` vale o mesmo em qualquer build, o crescimento
é linear e previsível, e a comparação entre habilidades é honesta. Também torna a conta de
cabeça viável, o que sustenta o pilar de transparência.

### 3.6 Movimento

- Grid ortogonal. Quatro direções. **Sem diagonal.**
- Alcance de movimento vem da armadura: **Pesada 1, Média 2, Leve 3.**
- Movimento é pathfinding por custo de terreno (BFS com custo), não distância em linha reta.
- Unidades inimigas **bloqueiam** passagem. Unidades aliadas **não** bloqueiam (você passa
  por cima, mas não pode terminar o movimento na mesma casa).

**Regra do primeiro passo:** uma unidade sempre pode entrar em uma casa adjacente
transponível, mesmo que o custo do terreno exceda o movimento restante. Sem isso, uma
unidade Pesada (Mov 1) jamais entraria em terreno difícil (custo 2), e metade do mapa
ficaria inacessível para ela.

A regra vale para movimento **insuficiente**, nunca para movimento **zero**. Zero é como se
expressam duas coisas reais — o Agarrar, que precisa prender a unidade no lugar, e o turno em
que ela já gastou tudo. Enquanto a regra valia também para zero, os dois eram ignorados em
silêncio.

**O movimento é um saldo do turno, não uma fase.** Uma unidade pode andar, agir e andar de
novo com o que sobrou; o custo é cobrado de `move` efetivo, e o total do turno nunca excede
esse valor. É isso que permite à Disparada conceder movimento a quem já andou. A consequência
de combate — bater e recuar — está medida em `BALANCE.md`, achado **E**.

### 3.7 Terreno e obstáculos

Modelo Fire Emblem Heroes: **terreno não concede bônus de atributo.** Só existe como
obstáculo e como custo de movimento.

| Terreno | Custo | Bloqueia linha de tiro |
|---|---|---|
| Planície | 1 | Não |
| Terreno difícil (floresta, pântano, escombros) | 2 | Não |
| Obstáculo fixo (parede, rocha) | Intransponível | **Sim** |
| **Obstáculo quebrável** (muro, caixa) | Intransponível | **Sim** |

**Por que sem bônus:** bônus de terreno adicionariam uma variável ao cálculo de dano que não
vem da build — e a build é o objeto de interesse. Sem eles, o mapa influencia a partida por
**posicionamento e tempo** (onde dá pra chegar, em quantos turnos, com linha de tiro para
quem) em vez de por aritmética. É menos coisa pra simular, menos coisa pra explicar, e
mantém a fórmula de dano legível de cabeça.

**Obstáculos quebráveis** (D12) têm HP e podem ser alvo de ataque como uma unidade sem
defesa. Ao serem destruídos, viram planície. Adicionam decisão tática — abrir uma linha de
tiro, criar um atalho, ou gastar um turno fazendo isso — **sem adicionar nenhuma aritmética
nova**, que é exatamente o critério que os bônus de terreno não passaram.

**Consequência para a armadura:** terreno difícil pune a armadura Leve pelo que ela é —
custo de movimento. Uma unidade Leve (Mov 3) atravessa 3 casas de planície ou apenas 1 de
floresta; uma Pesada (Mov 1) entra na floresta e gasta o turno inteiro. O contrapeso é
puramente espacial.

### 3.8 Alcance e linha de tiro

Modelo Fire Emblem Heroes, adaptado ao grid ortogonal:

- **Corpo a corpo** (espada, machado, lança, adaga): apenas as **4 casas ortogonalmente
  adjacentes**.
- **Longo alcance** (arco, besta, cajado, tomo): apenas em **linha reta** nas 4 direções,
  até o alcance máximo da arma.

**Linha de tiro é bloqueada por obstáculos e por unidades** (aliadas ou inimigas). Isso torna
o posicionamento de corpo a corpo uma ferramenta real de proteção — colocar o Guardião na
frente do Arqueiro deixa de ser sabor e vira mecânica.

O bloqueio por unidades é uma regra forte, que pode tornar arqueiros fracos demais em mapas
apertados. O contrapeso é dar aos caminhos de alcance uma habilidade que o ignore:

> **Tiro Preciso** — seus ataques à distância ignoram unidades na linha de tiro.

### 3.9 Tamanho da batalha

- **Grid customizável**, definido por mapa. **Default 8 × 12.**
- **Time: de 1v1 até 5v5.** O **modo canônico é 5v5** — é o formato de referência para
  balanceamento, para o simulador e para o PvP ranqueado. Os formatos menores existem para
  partidas rápidas e para isolar interações específicas entre builds.

**O mapa precisa acompanhar o tamanho do time.** Um grid 8×12 desenhado para 5v5 vira uma
caminhada longa e vazia em 1v1 — os primeiros turnos viram deslocamento sem decisão. Por
isso o grid é propriedade do mapa, e há mapas por formato:

| Formato | Grid sugerido | Observação |
|---|---|---|
| 1v1 | 6 × 6 | Contato em ~2 turnos. Duelo puro. |
| 2v2 | 6 × 8 | |
| 3v3 | 7 × 9 | |
| 4v4 | 8 × 10 | |
| **5v5** | **8 × 12** (default) | **Canônico.** Todo balanceamento se ancora aqui. |

O critério real não é o número e sim **turnos até o primeiro contato**, que deve ficar em
torno de 2–3 em qualquer formato. Validado em playtest no marco M3.

**Não existe "montar time" como entidade salva.** O jogador mantém um **acervo de
personagens**; na hora da partida, escolhe N deles conforme o formato. Isso mantém o acervo
como único lugar onde se investe esforço — nada de gerenciar times salvos que precisam ser
atualizados sempre que uma build muda.

---

## 4. Sistema de builds

### 4.1 Acervo, personagem e versões

O jogador não monta times — monta **personagens**, que ficam em um acervo permanente. Na
hora da partida, escolhe N do acervo conforme o formato (1 a 5).

Um **personagem** é uma identidade (nome, aparência) que contém até **duas versões**:

| Versão | Nível | Uso |
|---|---|---|
| **Lv50** | Fixo em 50 | Salas PvP de nível 50. |
| **Lv100** | Fixo em 100 | Salas PvP de nível 100. |

**As duas são opcionais individualmente, mas o personagem precisa ter pelo menos uma.** Só
se pode levar um personagem para uma sala Lv50 se ele tiver a versão Lv50 definida.

**As versões são totalmente independentes.** Compartilham apenas nome e aparência — cada uma
tem seus próprios 3 caminhos, sua própria distribuição de pontos, sua própria arma e sua
própria armadura. A razão é concreta: com 50 pontos, levar um caminho a 50 consome tudo; com
100 pontos, dá para ir 50/50. São problemas de otimização genuinamente diferentes, e amarrar
as versões forçaria o jogador a comprometer as duas builds para satisfazer as duas.

O custo aceito é que "personagem" vira quase só um rótulo — o que é adequado num jogo onde
o conteúdo é a build, não a ficção.

> Uma terceira versão, **PvE**, existia no design original e foi removida junto com o modo
> PvE (D6/D7). O modelo de dados deve prever a adição de novas versões sem migração — ou
> seja, versões são uma coleção indexada por nível, não dois campos fixos.

### 4.2 Estrutura de uma versão

Cada versão é definida por:

1. **Três caminhos de habilidade**, escolhidos de um catálogo. Editáveis.
2. **Distribuição de pontos** entre esses três caminhos (1 ponto por nível).
3. **Uma arma principal.**
4. **Uma armadura** (Pesada / Média / Leve) — define movimento.

Só arma principal, sem secundária: a especialização vem do caminho, não de trocar de
ferramenta no meio do combate.

**Consequência para a UI:** o editor de build edita *versões*, não personagens, e precisa
deixar óbvio qual versão está aberta e quais existem. Um seletor de aba (Lv50 / Lv100) com
indicação de "não criada" resolve, e é barato.

**Consequência para o simulador:** todo matchup declara o nível, e o `sim` só considera
personagens que tenham a versão correspondente. Comparar uma build Lv50 com uma Lv100 nunca
deve acontecer por acidente.

### 4.3 Caminhos

- Cada caminho vai de **1 a 100 pontos**.
- **Todo ponto concede um bônus de atributo** definido pelo caminho, sem exceção.
- **Além disso**, os pontos 1, 10, 20, 30, ..., 100 concedem uma habilidade — 11 por
  caminho em investimento total.

Os dois se somam: o ponto 10 dá atributo *e* habilidade. Nenhum ponto é gasto só em
habilidade, então o jogador nunca encontra um ponto que rendeu menos que o anterior — e a
progressão de atributos é perfeitamente linear em qualquer caminho.

- Nível máximo do personagem: **100**, logo **100 pontos totais** para distribuir.

### 4.4 A matemática que faz isso funcionar

Como só existem 100 pontos e cada caminho aceita 100, a build é uma decisão real de
alocação. Vale examinar o que cada extremo entrega:

**Em nível 100 (100 pontos):**

| Build | Distribuição | Habilidades obtidas |
|---|---|---|
| Especialista puro | 100 / 0 / 0 | 11 (até o tier 100) |
| Híbrido | 50 / 50 / 0 | 6 + 6 = 12 (até tier 50) |
| Generalista | 34 / 33 / 33 | 4 + 4 + 4 = 12 (até tier 30) |

**Em nível 50 (50 pontos):**

| Build | Distribuição | Habilidades obtidas |
|---|---|---|
| Especialista | 50 / 0 / 0 | 6 (até o tier 50) |
| Híbrido | 25 / 25 / 0 | 3 + 3 = 6 (até tier 20) |
| Generalista | 17 / 17 / 16 | 2 + 2 + 2 = 6 (até tier 10) |

**Princípio de design que decorre disso:** o generalista sempre tem *quantidade* igual ou
maior de habilidades. Portanto **as habilidades de tier profundo (50, 60, 80, 100) precisam
ser transformadoras, não incrementais.** Se o tier 100 for "+15% de dano", ninguém
especializa e o jogo colapsa em uma única build ótima. O tier 100 tem que mudar como a
unidade joga.

Esse é o principal eixo de balanceamento do jogo inteiro, e o simulador existe
primariamente para vigiá-lo.

### 4.5 Catálogo inicial — 8 caminhos

Sem combos explícitos: nenhum caminho "reconhece" outro. Toda sinergia é emergente e vem
da criatividade do jogador. Isso mantém o catálogo escalável — adicionar o 9º caminho não
exige revisar os 8 anteriores.

| # | Caminho | Identidade | Proficiências | Atributos por ponto |
|---|---|---|---|---|
| 1 | **Mago de Batalha** | Híbrido físico/mágico. Converte magia em dano de arma. | Espada, Tomo | SpATK, ATK |
| 2 | **Guardião** | Absorve dano, protege aliados, controla espaço com o corpo. | Lança, Escudo | HP, DEF |
| 3 | **Atirador** | Dano à distância, alcance estendido, punição de aproximação. | Arco, Besta | ATK, SPD |
| 4 | **Assassino** | Mobilidade, dano em alvos isolados, execução de feridos. | Adaga, Espada | ATK, SPD |
| 5 | **Piromante** | Dano mágico em área; ergue muros de fogo temporários que bloqueiam passagem e linha de tiro. | Tomo | SpATK |
| 6 | **Clérigo** | Cura, remoção de efeitos, escudos. | Cajado | HP, RES |
| 7 | **Tático** | Reposiciona aliados, manipula a barra de iniciativa, buffs. | Cajado, Adaga | SPD, RES |
| 8 | **Berserker** | Dano cresce conforme perde HP. Ofensa sem defesa. | Machado | ATK, HP |

**Exemplo de caminho detalhado — Mago de Batalha:**

```
  1: [SKILL] Lâmina Encantada — ganha proficiência em Espada. Seus ataques
             básicos com espada somam SpATK/4 ao dano.
2-9: +2 SpATK por ponto
 10: [SKILL] Lâmina Arcana (CD 3) — próximo ataque básico usa SpATK contra RES.
11-19: +2 SpATK, +1 ATK alternando
 20: [SKILL] Descarga (CD 4) — ataque corpo a corpo que também atinge as
             3 casas atrás do alvo com metade do dano mágico.
 30: [SKILL] Ressonância — enquanto tiver a espada equipada, +10% ATK e SpATK.
 ...
100: [SKILL] Convergência — seus ataques básicos calculam dano contra a MENOR
             entre DEF e RES do alvo, e ignoram bloqueio de linha.
```

Nota como o tier 100 muda a *identidade* da unidade em vez de somar um número — é a
aplicação prática do princípio da §4.4.

### 4.6 Armas

| Tipo | Classe | Alcance |
|---|---|---|
| Espada, Machado, Lança | Corpo a corpo | 1 (adjacente) |
| Adaga | Corpo a corpo | 1 |
| Arco, Besta | Longo | 2–3 em linha reta |
| Cajado | Longo | 2 em linha reta |
| Tomo | Longo | 2 em linha reta |

Cada arma tem **Might** (ATK ou SpATK flat) e possivelmente um efeito passivo.

**Sem triângulo de armas.** (D5.) Fire Emblem Heroes usa espada > machado > lança, mas isso
adicionaria uma camada de contra-jogo que independe da build — e neste jogo **toda vantagem
tem que vir dos caminhos**. Um jogador que perde porque escolheu machado contra lança perdeu
por uma regra que não tem nada a ver com a build que ele construiu. Se o meta acabar
dominado por um tipo de arma, a correção é uma habilidade de caminho (ex.: "+30% de dano
contra usuários de machado"), não uma regra universal.

**Proficiência vem exclusivamente dos caminhos.** Usar uma arma sem proficiência é
permitido, mas penalizado: **Might reduzido a 50% e nenhuma habilidade de caminho que
referencie a arma funciona.** Continua sendo uma escolha (uma build pode aceitar a
penalidade por um efeito passivo raro), mas com custo real.

### 4.7 Progressão

Não há progressão. **Toda sala PvP tem nível fixo — 50 ou 100** — e o jogador entra com
personagens do acervo que tenham a versão daquele nível. Builds são livremente editáveis a
qualquer momento fora de partida.

A ausência de grind é deliberada: sem progressão, a única variável entre dois jogadores é a
qualidade da build e a execução tática, que é exatamente o que o jogo se propõe a medir.

---

## 5. Arquitetura online

### 5.1 Modelo

**Servidor autoritativo com transmissão de eventos**, não lockstep.

Ainda que o determinismo permitisse lockstep (ambos clientes simulam e confiam um no
outro), autoridade de servidor é a escolha certa: impede que um cliente modificado envie
ações inválidas ou leia estado que não deveria ver.

```
Cliente A ──intent──▶ Servidor ──valida na engine──▶ novo estado
                          │
                          └──eventos──▶ Cliente A + Cliente B
```

- Cliente envia **intenções** (`{tipo: "mover", unidade: 3, para: [4,7]}`), nunca resultados.
- Servidor roda a mesma `engine` do cliente, valida, aplica, e transmite a **lista de
  eventos** resultante.
- Cliente anima os eventos. Como a engine é a mesma, o cliente pode prever localmente e
  reconciliar — sem popping visual em rede normal.

### 5.2 Protocolo

WebSocket, mensagens JSON no v1 (trocar por MessagePack só se o perfil mostrar necessidade
— o volume de mensagens em um jogo de turnos é baixíssimo).

Implementado: `create_room`, `join_room`, `leave_room`, `list_rooms`, `submit_intent`,
`resign`, `ping` do cliente; `hello`, `room_open`, `room_list`, `left_room`, `battle_start`,
`events`, `clock`, `battle_end`, `error`, `pong` do servidor.

**A sessão do Better Auth governa o socket.** O upgrade só acontece para quem tem cookie
válido, e uma sessão só pode ocupar um socket — reabrir a aba substitui a conexão anterior
em vez de criar duas identidades para o mesmo jogador, o que faria alguém parear consigo
mesmo.

### 5.2.1 Salas, não fila (D13)

A entrada no PvP é por **sala com código**, não por fila de pareamento.

A fila pressupõe população: sem ela, ela só emparelha quem já tinha combinado por fora e
entrou na mesma janela de tempo — uma sala com código sem o código. A sala torna isso
explícito, faz o teste com amigos funcionar sem coordenação de relógio, e não constrói um
sistema de matchmaking que precisaria ser desfeito quando o ranqueamento chegar (§9).

- O código tem 5 caracteres de um alfabeto sem `I`, `O`, `0` e `1`: ele vai ser ditado.
- **Formato e nível pertencem à sala.** Quem entra aceita as regras de quem abriu; o servidor
  ignora o formato que o cliente mandou no `join_room` e usa o da sala.
- Salas públicas aparecem em `list_rooms`; salas fechadas só por código.
- O anfitrião é o time 0 — quem esperou age primeiro em empate de iniciativa.

### 5.2.2 O turno é aberto

O `submit_intent` carrega uma **sequência de passos** e um sinalizador `end`. Com `end:
false` o passo é aplicado e a vez continua sendo da mesma unidade; o servidor devolve os
eventos e o saldo do turno (movimento e ações gastos, status ativos).

Isto não é conveniência de UI, é requisito de regra: o resultado de um passo muda o que é
legal no seguinte. A Disparada concede movimento; o Combo de Corte concede ações. Enquanto o
turno era uma intenção atômica com movimento antes das ações, essas habilidades eram
inexprimíveis — e de fato não funcionavam.

O cliente **não** calcula o saldo por conta própria: ele copia o que o servidor manda e roda
`legalMoves`/`remainingActions` da engine em cima. Contar o gasto dos dois lados é garantir
que um dos dois erre.

O relógio corre por turno, não por passo — senão dividir a jogada em mais passos compraria
tempo de graça.

### 5.3 Cronômetro

Partidas de 15–30 min em tempo real precisam de relógio, senão travam.

Modelo de xadrez — **45 s por turno + banco de 5 min por jogador**. Turnos normais são
rápidos, mas o jogador tem reserva para as decisões difíceis. Estourar o banco é derrota.

O cronômetro vive **no servidor**. Nunca no cliente.

### 5.4 Replays

Consequência gratuita do determinismo: `{builds, mapa, lista de ações}` reconstrói qualquer
partida byte a byte. Poucos KB. Habilita revisão de partida, compartilhamento de build e
reprodução exata de bugs reportados.

---

## 6. O simulador (pilar #3)

O `sim` não é ferramenta de debug — é uma das duas faces do produto. Com o PvE cortado, ele
também se torna o **único** consumidor da IA, e o único jeito de balancear o catálogo.

### 6.1 CLI

```bash
sim matchup --a acervo-a/ --b acervo-b/ --format 5v5 --level 50 --maps all --repeat 1000
sim sweep --path mago-de-batalha --range 0-100 --step 10 --level 100 --vs meta.json
sim meta --level 50 --population acervo/ --report csv
sim duel --a build-a.json --b build-b.json --level 50   # atalho para --format 1v1
```

**O formato padrão do simulador é 5v5**, igual ao canônico do jogo — balancear em 1v1 e
extrapolar para 5v5 daria resultados errados, porque metade das habilidades interessantes
(proteger aliado, área, reposicionamento, bloqueio de linha) só existe com time.

O modo `duel` (1v1) continua útil, mas como **ferramenta de diagnóstico**: quando o 5v5
mostra que uma build está forte demais, o 1v1 isola *qual* interação causa isso, sem o ruído
de posicionamento de time. Diagnóstico, não critério de balanceamento.

Saídas: taxa de vitória, turnos até a vitória, dano por turno, taxa de uso de cada
habilidade, HP restante, turnos até o primeiro contato. Como tudo é determinístico, "repetir
1000×" na verdade significa "variar posições iniciais, mapas e composição de time" — a
variação vem do cenário, não de dados.

### 6.2 Editor web (para os não-devs)

O requisito de que não-desenvolvedores ajudem a testar builds define a prioridade da UI:

- Editor visual de build: escolher 3 caminhos, arrastar pontos, ver os atributos e a lista
  de habilidades atualizarem em tempo real.
- Botão **"Simular contra…"** com um conjunto de builds de referência.
- Resultado legível: quem ganha, em quantos turnos, e uma linha do tempo dos eventos.
- **Compartilhar build por link** (build serializada na URL — quem recebe não precisa de
  permissão no acervo de quem mandou; a build entra como personagem novo no acervo dele).
- Sem instalação. É uma URL.

Isso transforma balanceamento em algo colaborativo em vez de um gargalo em uma pessoa.

**Conta é obrigatória (D14).** A primeira versão tinha um modo anônimo em `localStorage`
exatamente para reduzir o atrito deste requisito. Ele foi removido: o servidor é
autoritativo e valida cada build antes de gravar, e um acervo paralelo no navegador criava
duas verdades sobre o mesmo personagem — sendo que a que a pessoa editava era justamente a
que a validação nunca tinha visto. O cadastro é um custo real cobrado dos testadores, e o
preço de não pagá-lo era testar builds que o jogo não aceitaria.

---

## 7. Conteúdo como dados

O catálogo de caminhos vai crescer indefinidamente. Se cada caminho novo for código, o
projeto engessa por volta do 15º.

**Caminhos, habilidades, armas e mapas são dados declarativos.** A engine expõe um conjunto
fechado de *efeitos primitivos* (dano, mover, empurrar, curar, aplicar status, alterar
gauge, modificar terreno, modificar atributo) e uma habilidade é uma composição de
primitivas com alvo, condição e cooldown.

```jsonc
{
  "id": "descarga",
  "path": "mago-de-batalha",
  "tier": 20,
  "cooldown": 4,
  "target": { "shape": "adjacent", "filter": "enemy" },
  "effects": [
    { "op": "damage", "kind": "physical", "scale": 100 },
    { "op": "damage", "kind": "magical", "scale": 50,
      "area": { "shape": "behind-target", "size": 3 } }
  ]
}
```

Quando um caminho novo exigir uma primitiva que não existe, aí sim se escreve código — e
essa primitiva fica disponível para todos os caminhos futuros. É a diferença entre um
catálogo que acelera e um que desacelera.

---

## 8. Marcos de implementação

| Marco | Entrega | Prova o quê |
|---|---|---|
| **M0** | Monorepo + `engine`: grid, terreno, movimento, iniciativa, dano, habilidades, loop de batalha. Suíte de testes e prova de determinismo. | As regras são corretas e determinísticas. |
| **M1** | `content`: 8 caminhos completos, armas, armaduras, mapas. `sim`: IA + CLI. Primeira rodada de balanceamento. | O sistema de builds tem profundidade real e é balanceável. |
| **M2** | `client`: tabuleiro em PixiJS, hotseat local jogável até a vitória. | O combate é divertido de jogar, não só de simular. |
| **M3** | Editor de build + acervo + simulação no browser + link compartilhável. | Não-devs conseguem contribuir. **Marco crítico.** |
| **M4** | `server`: WebSocket, salas, PvP online autoritativo com cronômetro. | O jogo funciona em tempo real. |
| **M5** | Tauri: builds Windows e Linux. | Distribuição desktop. |

M3 é o ponto de inflexão do projeto: antes dele, uma pessoa testa builds; depois dele, todo
mundo testa. Vale chegar lá o mais rápido possível.

---

## 9. Decisões

### Fechadas

| ID | Questão | Decisão |
|---|---|---|
| **D1** | Doubling por SPD (FEH) junto com barra de iniciativa? | **Não.** Disponível como skill de caminho. |
| **D2** | Fórmula de dano. | **Subtração estilo FEH com percentuais aditivos:** `max(1, floor(ATK × Σ% / 100) + flat − DEF)`. |
| **D3** | Unidades bloqueiam linha de tiro? | **Sim**, com skill de caminho que ignora. |
| **D4** | Tamanho do time. | **1v1 até 5v5. Canônico: 5v5.** |
| **D5** | Triângulo de armas do FEH? | **Não.** Toda vantagem vem dos caminhos. |
| **D6** | Respec no PvE. | **Sem PvE.** Removido do escopo. |
| **D7** | Estrutura da campanha PvE. | **Sem PvE.** Removido do escopo. |
| **D8** | Dimensão do grid. | **Customizável por mapa, default 8×12.** |
| **D9** | Curva de atributos. | **Piso 1 (HP com escala própria); 1 ponto de atributo por nível, distribuído pelo jogador; mais os bônus dos caminhos.** Duas moedas separadas por nível. Constantes calibradas pelo `sim`. |
| **D10** | Times salvos ou acervo de personagens? | **Acervo.** O jogador monta personagens; escolhe N na hora da partida. |
| **D11** | As versões compartilham caminhos/arma/armadura? | **Totalmente independentes.** Só nome e aparência são compartilhados. |
| **D12** | Obstáculos destrutíveis? | **Sim, no v1.** Fixos e quebráveis. |
| — | Bônus de terreno? | **Não.** Só obstáculo e custo de movimento. |
| — | Versões por personagem. | **Lv50 e Lv100**, cada uma opcional, **mínimo uma**. |

### Adiadas

| Questão | Quando |
|---|---|
| Campanha PvE, progressão, economia | Depois do M5, se e quando fizer sentido |
| Mobile (Tauri v2 mobile ou Capacitor) | Depois do M5 |
| Ranqueamento, matchmaking, contas | Depois do M4 |

---

## 10. Riscos

**Explosão do espaço de balanceamento.** Com 8 caminhos escolhidos 3 a 3, são 56
combinações; com 20 caminhos, 1140. Balancear manualmente é impossível — daí o simulador
ser pilar e não acessório. *Mitigação:* nenhum caminho novo entra sem passar por um sweep
automatizado contra o meta atual.

**Frequência de turno multiplica tudo.** *Materializou-se e foi corrigido* — ver §3.4 e
BALANCE.md. Fica registrado como padrão a vigiar: qualquer efeito que conceda turnos
extras, ações extras ou aceleração de barra é multiplicativo sobre a build inteira, e
precisa de escrutínio maior que um bônus de dano do mesmo tamanho aparente.

**Escala da fórmula de dano.** A subtração de defesa pode degenerar em nível 100 — DEF vira
irrelevante ou todo mundo bate 1. *Mitigação:* as constantes de D9 são o controle, e o M1
mede isso em nível 50 **e** 100 antes de existir conteúdo demais para refazer. Métrica de
alerta: se a DEF mediana passar de ~60% do ATK mediano, ou ficar abaixo de ~20%, a curva
precisa de ajuste.

**Percentuais aditivos podem chegar a zero ou saturar.** Com soma, penalidades grandes podem
levar o multiplicador a 0% (dano sempre 1) e bônus empilhados crescem linearmente sem teto.
*Mitigação:* piso explícito em 0 no passo 2 (§3.5), piso de 1 no dano final, e vigilância do
teto via `sim` — se o topo do meta passar de ~+150%, os valores por habilidade estão altos
demais.

**Tier profundo irrelevante.** Se as habilidades de tier 50–100 não forem transformadoras,
especializar nunca vale a pena e o jogo colapsa em uma build ótima. *Mitigação:* regra
editorial — todo tier ≥50 tem que mudar *como a unidade joga*, nunca só um número. Isso
entra na revisão de cada caminho novo.

**Sem PvE, não há rampa de aprendizado.** O jogador novo cai direto no PvP contra builds
otimizadas, e 3 caminhos × 100 pontos × 8 opções é intimidante. *Mitigação:* builds
pré-montadas ("presets") prontas para uso, o simulador como sandbox de aprendizado, e
partidas contra a IA do `sim` como modo treino — a IA já existe por causa do simulador, então
expor isso é barato.

**Tauri v2 mobile é imaturo.** *Mitigação:* Capacitor como plano B, e mobile é pós-M5 —
haverá muito mais informação até lá.

---

## 11. Resumo das decisões fechadas

- Escopo: **PvP apenas.** Sem PvE, sem progressão, sem economia.
- Stack: **Bun / TypeScript / monorepo / Vite + React / Bun.serve + Postgres + Better Auth**
- Render do tabuleiro: **DOM + CSS** (desvio consciente do PixiJS previsto — ver §2.1)
- Infra: **Docker Compose** com Postgres, migração, servidor e cliente
- Combate: **determinístico, sem dados, só inteiros**
- Turnos: **barra de iniciativa por SPD comprimida** (estilo FFT), **sem doubling universal**
- Formato: **1v1 até 5v5; canônico e base de balanceamento é 5v5**
- Grid: **ortogonal, customizável por mapa, default 8×12**
- Terreno: **sem bônus de atributo** — planície, terreno difícil (custo 2), obstáculo fixo e
  obstáculo quebrável
- Alcance: **corpo a corpo adjacente; longo alcance em linha reta** (estilo FEH)
- Linha de tiro: **bloqueada por obstáculos e por unidades**
- Atributos: **HP, ATK, SpATK, DEF, RES, SPD** — sem MP
- Atributos: **piso 1; 1 ponto por nível distribuído pelo jogador; mais os caminhos**; HP com escala própria
- Duas moedas por nível: **1 ponto de caminho + 1 ponto de atributo**
- Dano: **`max(1, floor(ATK × Σ% / 100) + flat − DEF)`** — percentuais **aditivos**
- Recurso: **cooldown em turnos**
- Movimento: **da armadura** — Pesada 1, Média 2, Leve 3
- Acervo: **o jogador monta personagens, não times**; escolhe N na hora da partida
- Versões: **Lv50 e Lv100** por personagem, **independentes entre si**, mínimo uma
- Build: **3 caminhos + pontos de caminho (1/nível, máx 100) + pontos de atributo (1/nível) + 1 arma + 1 armadura**
- Caminhos: **1–100; atributo em todo ponto, habilidade em 1/10/20/…/100; 8 no catálogo inicial, expansível**
- Armas: **sem triângulo**; proficiência **exclusivamente dos caminhos**; sem proficiência
  custa 50% do Might
- PvP: **online tempo real, nível fixo 50 ou 100, servidor autoritativo via WebSocket**
- PvP: **entrada por sala com código**, não por fila; formato e nível pertencem à sala
- Turno: **aberto** — passos aplicados um a um, a vez passa quando o orçamento acaba
- Conta: **obrigatória**; o acervo mora só no servidor
- Conteúdo: **declarativo em dados, não em código**
