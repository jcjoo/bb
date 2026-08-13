# Servidor Build Battles.
#
# Bun executa TypeScript direto, então não há passo de build — o "artefato" é o código
# fonte mais as dependências. Isso mantém a imagem pequena e elimina a classe de bugs em
# que o build de produção diverge do que roda em desenvolvimento.
#
# Estágio único de propósito: o Bun instala dependências de workspace em
# `packages/<nome>/node_modules`, não só na raiz. Copiar apenas `/app/node_modules` de um
# estágio anterior deixa cada pacote sem as próprias dependências, e o erro só aparece em
# tempo de execução ("Cannot find package"). Instalar no mesmo estágio que roda evita isso.

FROM oven/bun:1.3-alpine
WORKDIR /app
ENV NODE_ENV=production

# Manifestos primeiro: a camada de instalação só invalida quando eles mudam, não a cada
# edição de código. Todos os workspaces entram — o lockfile é do repositório inteiro, e
# instalar com um subconjunto o invalidaria.
COPY package.json bun.lock bunfig.toml ./
COPY packages/engine/package.json   packages/engine/
COPY packages/content/package.json  packages/content/
COPY packages/sim/package.json      packages/sim/
COPY packages/db/package.json       packages/db/
COPY packages/server/package.json   packages/server/
COPY packages/client/package.json   packages/client/
RUN bun install --frozen-lockfile --production

COPY tsconfig.base.json tsconfig.json ./
COPY packages/engine   packages/engine
COPY packages/content  packages/content
COPY packages/sim      packages/sim
COPY packages/db       packages/db
COPY packages/server   packages/server

# Não roda como root: o processo só precisa ler o código e falar com o Postgres.
USER bun
EXPOSE 3000
CMD ["bun", "run", "packages/server/src/index.ts"]
