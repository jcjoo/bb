-- ---------------------------------------------------------------------------
-- Build Battles — schema inicial
--
-- Duas metades com donos diferentes:
--
--   1. Tabelas do Better Auth (user, session, account, verification). Os nomes e colunas
--      são ditados pela biblioteca — não renomear, não "melhorar". Alterar qualquer coisa
--      aqui quebra o adapter silenciosamente, no login, em produção.
--
--   2. Tabelas do jogo (character, character_version, replay). Essas são nossas.
--
-- A separação importa porque a metade 1 é contrato externo e a metade 2 evolui com o jogo.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- --------------------------------------------------------------- Better Auth

CREATE TABLE IF NOT EXISTS "user" (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  email          TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
  image          TEXT,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "session" (
  id          TEXT PRIMARY KEY,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  token       TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId"    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS session_user_idx ON "session"("userId");
CREATE INDEX IF NOT EXISTS session_token_idx ON "session"(token);

CREATE TABLE IF NOT EXISTS "account" (
  id                      TEXT PRIMARY KEY,
  "accountId"             TEXT NOT NULL,
  "providerId"            TEXT NOT NULL,
  "userId"                TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken"           TEXT,
  "refreshToken"          TEXT,
  "idToken"               TEXT,
  "accessTokenExpiresAt"  TIMESTAMPTZ,
  "refreshTokenExpiresAt" TIMESTAMPTZ,
  scope                   TEXT,
  password                TEXT,
  "createdAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS account_user_idx ON "account"("userId");

CREATE TABLE IF NOT EXISTS "verification" (
  id          TEXT PRIMARY KEY,
  identifier  TEXT NOT NULL,
  value       TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS verification_identifier_idx ON "verification"(identifier);

-- ---------------------------------------------------------------------- jogo

-- O acervo: o jogador monta personagens, não times (research.md §3.9, D10).
CREATE TABLE IF NOT EXISTS character (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS character_user_idx ON character(user_id);

-- Versões são uma coleção indexada por nível, não colunas fixas (research.md §4.1).
-- Foi escolha explícita de modelagem: adicionar uma versão nova — a PvE adiada, por
-- exemplo — vira uma linha, não uma migração de schema.
CREATE TABLE IF NOT EXISTS character_version (
  character_id UUID NOT NULL REFERENCES character(id) ON DELETE CASCADE,
  level        SMALLINT NOT NULL,
  -- A BuildSpec inteira. O servidor valida contra o catálogo antes de gravar, então o
  -- JSON é sempre uma build válida no momento da escrita.
  build        JSONB NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (character_id, level),
  CONSTRAINT character_version_level_valid CHECK (level IN (50, 100))
);

-- Replays: consequência gratuita do determinismo (research.md §5.4). Estado inicial mais
-- lista de ações reconstrói a partida inteira, então cada linha custa poucos KB.
CREATE TABLE IF NOT EXISTS replay (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  map_id       TEXT NOT NULL,
  format       SMALLINT NOT NULL,
  level        SMALLINT NOT NULL,
  player_a     TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  player_b     TEXT REFERENCES "user"(id) ON DELETE SET NULL,
  winner       SMALLINT,
  turns        INTEGER NOT NULL DEFAULT 0,
  -- [[UnitSpec], [UnitSpec]] — os times como estavam no início.
  teams        JSONB NOT NULL,
  -- TurnIntent[] em ordem. Reproduzir isto na engine devolve a partida byte a byte.
  intents      JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS replay_player_a_idx ON replay(player_a);
CREATE INDEX IF NOT EXISTS replay_player_b_idx ON replay(player_b);
CREATE INDEX IF NOT EXISTS replay_created_idx ON replay(created_at DESC);
