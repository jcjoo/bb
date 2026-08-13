-- Aparência do personagem.
--
-- Fica no personagem e não na versão porque, por D11 (research.md §4.1), as versões Lv50 e
-- Lv100 compartilham exatamente duas coisas: nome e aparência. Todo o resto — caminhos,
-- pontos, arma, armadura — é independente entre elas.
--
-- Com DEFAULT, personagens já criados ganham o sprite padrão em vez de virarem inválidos.

ALTER TABLE character
  ADD COLUMN IF NOT EXISTS sprite TEXT NOT NULL DEFAULT 'warrior';
