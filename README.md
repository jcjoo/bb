# Build Battles

Jogo de batalha tática em grid onde o conteúdo principal não é o combate, mas a
**construção do personagem**. Você escolhe uma classe, sobe a trilha dela até o ponto 100,
distribui os ganhos de atributo, escolhe arma e testa o resultado contra outros jogadores.

> *"O combate é o teste, a build é o jogo."*

O design completo está em [`research.md`](research.md). As medições de balanceamento e o
que elas revelaram estão em [`BALANCE.md`](BALANCE.md).

O catálogo de progressão são as **classes** — a regra, as convenções de escrita e as questões
abertas de balanceamento estão em [`docs/classes/`](docs/classes/README.md). A primeira escrita
é o [**Guerreiro**](docs/classes/Guerreiro.md).

> **Estado:** as classes substituíram os 22 Caminhos, que saíram do catálogo e do código.
> `PATHS` está vazio, e nenhuma build resolve até a primeira classe ser implementada — o motor,
> as armas, os mapas e os status continuam de pé. `research.md` e `BALANCE.md` ainda descrevem o
> desenho de três caminhos com armadura e nível 50, e estão desatualizados nesses pontos.

---

## Subir tudo

```bash
cp .env.example .env
# Gere a chave obrigatória e cole em BETTER_AUTH_SECRET:
openssl rand -base64 32

docker compose up --build
```

- Cliente: <http://localhost:8080>
- Servidor: <http://localhost:3000>

O serviço `migrate` roda uma vez e sai; o servidor só sobe depois que ele termina com
sucesso. Isso evita a corrida clássica de subir a aplicação contra um banco sem schema —
`depends_on: service_healthy` garante que o Postgres aceita conexões, não que as tabelas
existem.

## Desenvolvimento local

```bash
bun install
docker compose up -d postgres          # só o banco
export DATABASE_URL=postgres://buildbattles:buildbattles@localhost:5432/buildbattles
bun run migrate

bun run dev:server                     # :3000
bun run dev:client                     # :5173
```

A tela de batalha fica atrás de login e de um acervo montado. Para trabalhar nela sem esse
caminho todo, o servidor de desenvolvimento serve um harness com builds de referência em
<http://localhost:5173/preview.html> — ele não entra no build de produção.

Duas cenas da batalha só aparecem quando o jogo as provoca, e o harness tem atalho para elas:

| URL | O que abre |
| --- | --- |
| `preview.html` | a arena, com botões para as cenas abaixo |
| `preview.html?duel=1` | o duelo em close-up, em laço (para capturar a tela) |
| `preview.html?end=win\|loss\|draw` | o modal de fim de partida |

Comandos úteis:

```bash
bun test           # suíte da engine e do cliente (175 testes)
bun run typecheck  # núcleo + cliente
bun run sim        # simulador de builds — veja abaixo
```

---

## Estrutura

```
packages/
├── engine/    regras puras — zero dependências, zero I/O, determinística
├── content/   caminhos, habilidades, armas, mapas, presets — dados declarativos
├── sim/       IA de referência e CLI de simulação em massa
├── db/        Postgres: schema, migrações, acervo, replays
├── server/    Bun.serve — Better Auth + API REST + WebSocket autoritativo
└── client/    React + Vite — editor de build, batalha local, PvP online
```

A **engine** é o ativo central. Roda no navegador, no Node/Bun e no servidor, sem nenhuma
dependência externa. É o mesmo código dos dois lados da rede, o que torna impossível uma
dessincronização entre cliente e servidor — há um teste que falha se alguém importar
qualquer coisa de fora dela.

Ela também é **estritamente determinística**: sem `Math.random`, sem `Date.now`, sem ponto
flutuante em cálculo de dano, com desempate canônico em toda coleção. Há testes que
verificam cada uma dessas propriedades, incluindo um que roda a mesma batalha 5v5 várias
vezes e compara o log de eventos inteiro.

---

## O simulador

Com 3 caminhos escolhidos 3 a 3 há uma combinação só, e o que varia é a distribuição de
pontos; com os 22 arcanos serão 1540. Balancear isso à mão é impossível, então o simulador é
pilar do projeto e não acessório.

```bash
bun run sim presets                                        # builds de referência
bun run sim matchup --a pure-mage --b pure-swordsman       # confronto direto
bun run sim meta --level 50 --repeat 24                    # foto do meta
bun run sim sweep --path mage --step 10                    # curva de investimento
bun run sim inspect --a X --b Y                            # uma batalha, log completo
```

O formato padrão é **5v5**, o canônico do jogo. O `duel` (1v1) existe como ferramenta de
diagnóstico, não como critério: balancear em 1v1 e extrapolar daria resultado errado,
porque metade das habilidades interessantes — proteger aliado, área, reposicionamento,
bloqueio de linha — só existe com time.

O `meta` mede **contribuição marginal** por padrão: a build ocupa um slot num time de
baselines, contra um time só de baselines. 50% significa que ela vale exatamente um slot
médio. É a única medição honesta para suporte e defesa — um time de cinco tanques perde
sempre por não conseguir matar ninguém, o que mede a composição e não a build.

O mesmo simulador roda **no navegador**, no editor de build. É o que permite alguém que não
programa abrir um link, montar uma build e descobrir se ela presta.

---

## Regras em uma página

| | |
|---|---|
| **Grid** | Ortogonal, sem diagonal. Dimensão por mapa; 8×12 no formato canônico. |
| **Movimento** | Da armadura: Pesada 1, Média 2, Leve 3. Nunca de atributo. |
| **Terreno** | Sem bônus. Planície (custo 1), difícil (custo 2), obstáculo fixo e quebrável. |
| **Alcance** | Corpo a corpo nas 4 adjacentes; longo alcance só em linha reta. |
| **Linha de tiro** | Bloqueada por obstáculos **e por unidades**. |
| **Turnos** | Barra de iniciativa por SPD, com taxa comprimida. Sem doubling universal. Anda-se (opcional) e depois age-se: **a ação fecha o movimento que sobrou**. |
| **Atributos** | HP, ATK, SpATK, DEF, RES, SPD. Piso 1; o resto você distribui. Sem MP — habilidades usam recarga em turnos. |
| **Dano** | `max(1, floor(ATK × Σ% / 100) + flat − DEF)`. Percentuais **somados**, nunca multiplicados. |
| **Build** | 3 caminhos + 1 arma + 1 armadura. Cada nível dá **duas** moedas: 1 ponto de caminho e 1 ponto de atributo. |
| **Caminhos** | 1 a 100 pontos. **Todo ponto dá algo**: ou uma habilidade, ou 1 ponto de atributo. Os tiers são livres — cada caminho escolhe o próprio ritmo. |
| **Armas** | Uma por tipo, cada uma destravada por uma habilidade de caminho. A arma é consequência da build, não escolha paralela. |
| **Armaduras** | Pesada Mov 1 / +18 DEF / +6 RES / −6 SPD · Média Mov 2 / +10 / +10 / 0 · Leve Mov 3 / +4 DEF / +8 RES / +6 SPD |
| **Sprites** | Três arquétipos (Guerreiro, Mago, Patrulheiro), em SVG inline. |
| **Personagens** | Versões Lv50 e Lv100 **independentes**, mínimo uma. Não se salvam times: escolhe-se N do acervo na hora. |

Três decisões que carregam mais peso do que parecem:

**Percentuais aditivos.** Dez bônus de +20% valem ×3,00, não ×6,19. Num jogo cuja premissa é
empilhar efeitos de build, a multiplicação faria a build ótima ser sempre "empilhe
percentuais" e tornaria impossível avaliar uma habilidade isoladamente — o valor dela
dependeria de quantas outras você tem.

**Velocidade comprimida.** Frequência de turno multiplica *tudo* o que a unidade faz. A
primeira medição do simulador mostrou 3,07x de razão de SPD entre builds e um meta com 100%
de espalhamento. A barra passou a acumular a uma taxa comprimida, e 3x de SPD virou ~1,6x de
turnos.

**Cada atributo tem seu próprio valor por ponto.** HP vale 16, DEF e RES valem 2, o resto
vale 1. Não é arbitrário: com dano por subtração, um ponto de HP e um de DEF compram a mesma
coisa — golpes sobrevividos — em quantidades trinta vezes diferentes. Com tudo valendo 1,
DEF e RES eram atributos que o jogo oferecia e punia. Ver [`BALANCE.md`](BALANCE.md).

---

## Conta e acervo

O acervo funciona em dois modos, e a escolha é do jogador:

- **Anônimo** — tudo em `localStorage`. O editor e o simulador funcionam por completo. Zero
  atrito: abre o link, monta a build, simula.
- **Logado** — acervo no Postgres, validado pelo servidor a cada gravação.

Só o **PvP online exige conta**, porque só ele precisa de identidade. Builds são
compartilháveis por link em qualquer um dos modos — o link *é* a build, sem encurtador e sem
servidor.

## Servidor

Um único `Bun.serve` atende as rotas do Better Auth, a API REST do acervo e o WebSocket das
partidas. Unificar é o que permite a sessão do cookie governar também o WebSocket: o upgrade
só acontece para quem tem sessão válida.

O servidor é **autoritativo**. O cliente envia intenções (`{mover para X, atacar Y}`), nunca
resultados; o servidor roda a mesma engine, valida, aplica e transmite os eventos. Um
cliente modificado consegue, no máximo, receber um erro.

O relógio segue o modelo de xadrez — 45 s por turno mais um banco de 5 min por jogador — e
vive no servidor, nunca no cliente.

Replays são consequência gratuita do determinismo: `{times iniciais, lista de intenções}`
reconstrói a partida inteira em poucos KB.

---

## Estado do projeto

Funcionando: engine testada, catálogo de 3 caminhos (o arcano I e dois de apoio ao
teste), simulador (CLI e navegador), editor de
build, batalha local hotseat, PvP online autoritativo com relógio e replays, contas,
persistência e a stack completa em Docker.

Pendente: pacote desktop com Tauri, campanha PvE (adiada por decisão de escopo) e a segunda
rodada de balanceamento. Os sistemas estão calibrados — golpes para derrubar, razão
defesa/ataque e compressão de velocidade dentro das faixas alvo — mas o meta de conteúdo
ainda concentra: builds resistentes dominam porque sobrevivência tem retorno crescente e
dano tem retorno linear. Os quatro achados abertos, com as saídas possíveis para cada um,
estão em [`BALANCE.md`](BALANCE.md).
