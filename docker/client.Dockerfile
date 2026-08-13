# Cliente Build Battles.
#
# Build estático com Vite, servido por nginx. A URL do servidor entra em tempo de build
# porque o Vite a substitui no bundle — mudar de ambiente exige rebuild da imagem, o que é
# explícito e aceitável.

FROM oven/bun:1.3-alpine AS build
WORKDIR /app

# Todos os manifestos: o lockfile é do workspace inteiro (ver server.Dockerfile).
COPY package.json bun.lock bunfig.toml ./
COPY packages/engine/package.json   packages/engine/
COPY packages/content/package.json  packages/content/
COPY packages/sim/package.json      packages/sim/
COPY packages/db/package.json       packages/db/
COPY packages/server/package.json   packages/server/
COPY packages/client/package.json   packages/client/
RUN bun install --frozen-lockfile

COPY tsconfig.base.json tsconfig.json ./
COPY packages/engine   packages/engine
COPY packages/content  packages/content
# O simulador roda no navegador (research.md §6.2), então entra no bundle do cliente.
COPY packages/sim      packages/sim
COPY packages/client   packages/client

ARG VITE_SERVER_URL=http://localhost:3000
ENV VITE_SERVER_URL=$VITE_SERVER_URL
RUN cd packages/client && bunx vite build

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/packages/client/dist /usr/share/nginx/html
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
