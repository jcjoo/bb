-- Consolidação do catálogo de armas.
--
-- Dezesseis variantes viraram oito, uma por tipo. As builds já gravadas apontam para ids
-- que não existem mais, e `resolveBuild` lança ao encontrá-los — o que aparecia para o
-- jogador como "Arma desconhecida: iron-sword" no meio de uma batalha.
--
-- A leitura já migra em memória (ver migrate-hook.ts), mas reescrever aqui é o que impede
-- o problema de voltar em qualquer caminho que leia o JSONB sem passar por aquele gancho.

UPDATE character_version
SET build = jsonb_set(
      build,
      '{weaponId}',
      to_jsonb(
        CASE build->>'weaponId'
          WHEN 'iron-sword'      THEN 'sword'
          WHEN 'runic-sword'     THEN 'sword'
          WHEN 'great-axe'       THEN 'axe'
          WHEN 'war-axe'         THEN 'axe'
          WHEN 'iron-lance'      THEN 'lance'
          WHEN 'bulwark-lance'   THEN 'lance'
          WHEN 'swift-dagger'    THEN 'dagger'
          WHEN 'venom-dagger'    THEN 'dagger'
          WHEN 'short-bow'       THEN 'bow'
          WHEN 'long-bow'        THEN 'bow'
          WHEN 'heavy-crossbow'  THEN 'crossbow'
          WHEN 'flame-tome'      THEN 'tome'
          WHEN 'arc-tome'        THEN 'tome'
          WHEN 'far-tome'        THEN 'tome'
          WHEN 'mend-staff'      THEN 'staff'
          WHEN 'command-staff'   THEN 'staff'
          ELSE build->>'weaponId'
        END
      )
    )
WHERE build->>'weaponId' IN (
  'iron-sword','runic-sword','great-axe','war-axe','iron-lance','bulwark-lance',
  'swift-dagger','venom-dagger','short-bow','long-bow','heavy-crossbow',
  'flame-tome','arc-tome','far-tome','mend-staff','command-staff'
);
