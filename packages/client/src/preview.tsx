/**
 * Harness de preview da tela de batalha.
 *
 * Só de desenvolvimento: entra por `preview.html`, não está em `rollupOptions.input` e
 * portanto não vai para o bundle de produção. Existe porque a batalha fica atrás de login e
 * de um acervo montado, e desenhar uma tela que não dá para abrir é desenhar no escuro.
 *
 * Duas coisas da tela nova são difíceis de alcançar mesmo com a batalha aberta: o duelo só
 * aparece quando alguém acerta alguém, e o modal de fim só aparece quando um time cai. Ficar
 * jogando três turnos para ver 1,1 s de animação é o mesmo problema do login, em escala menor —
 * então elas ganharam botão. A barra abaixo não faz parte da arena; ela flutua por cima.
 */

import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { PRESET_MAP, mapsForFormat } from '@bb/content'
import type { UnitSpec } from '@bb/engine'

import { BattleView } from './BattleView.js'
import { CombatCutIn } from './CombatCutIn.js'
import { VictoryModal, type Outcome } from './VictoryModal.js'
import type { Duel } from './battleFx.js'
import './styles.css'
import './preview.css'

const FORMAT = 3
const LEVEL = 100

/** Um time montado a partir dos presets, para o tabuleiro ter builds de verdade. */
function team(ids: readonly string[], side: string): UnitSpec[] {
  return ids.map((id, index) => {
    const preset = PRESET_MAP.get(id)
    const build = preset?.builds[LEVEL]
    if (!preset || !build) throw new Error(`preset ausente: ${id}`)
    return {
      characterId: `${side}-${id}`,
      name: preset.name,
      sprite: index === 0 ? 'mage' : index === 1 ? 'knight' : 'ranger',
      build,
    }
  })
}

const map = mapsForFormat(FORMAT)[0]
if (!map) throw new Error('sem mapa para o formato')

const DUEL: Duel = {
  id: 1,
  attacker: {
    unitId: 1,
    name: 'Espadachim',
    sprite: 'warrior',
    team: 0,
    hpFrom: 816,
    hpTo: 742,
    maxHp: 816,
  },
  defender: {
    unitId: 2,
    name: 'Lâmina Arcana',
    sprite: 'mage',
    team: 1,
    hpFrom: 604,
    hpTo: 172,
    maxHp: 604,
  },
  hits: [216, 216],
  kind: 'physical',
  skill: 'Combo de Corte',
  lethal: false,
}

/**
 * Abre uma das cenas direto pela URL: `?duel=1`, `?end=win|loss|draw`.
 *
 * Serve para capturar a tela sem ninguém para clicar — é assim que o duelo foi ajustado, com
 * `chromium --headless --screenshot` parando o relógio no meio da animação. Pelo botão a cena
 * fecha sozinha; pela URL ela reabre, senão a captura pega sempre a tela já vazia.
 */
function fromUrl(): { duel: boolean; end: Outcome | undefined } {
  const params = new URLSearchParams(window.location.search)
  const end = params.get('end')
  return {
    duel: params.get('duel') === '1',
    end: end === 'win' || end === 'loss' || end === 'draw' ? end : undefined,
  }
}

function Harness() {
  const [pinned] = useState(fromUrl)
  const [duel, setDuel] = useState(pinned.duel)
  const [end, setEnd] = useState<Outcome | undefined>(pinned.end)
  const [take, setTake] = useState(0)

  return (
    <div className="app">
      <BattleView
        map={map!}
        teams={[
          team(['pure-mage', 'pure-swordsman', 'tank-guardian'], 'a'),
          team(['magician-blade', 'spellblade', 'warden'], 'b'),
        ]}
        onExit={() => undefined}
      />

      {duel ? (
        <CombatCutIn
          key={take}
          duel={DUEL}
          onDone={() => (pinned.duel ? setTake((n) => n + 1) : setDuel(false))}
        />
      ) : null}

      {end ? (
        <VictoryModal
          outcome={end}
          title="Time Azul venceu."
          subtitle="Hotseat local · os dois times saíram do mesmo acervo."
          rows={[
            { label: 'Turnos', value: '7' },
            { label: 'Sobreviventes', value: '2 azul · 0 vermelho' },
            { label: 'Mais dano', value: 'Espadachim · 2140' },
          ]}
          onReview={() => (pinned.end ? undefined : setEnd(undefined))}
          onExit={() => (pinned.end ? undefined : setEnd(undefined))}
        />
      ) : null}

      <div className="preview-bar">
        <span>preview</span>
        <button onClick={() => setDuel(true)}>Duelo</button>
        <button onClick={() => setEnd('win')}>Vitória</button>
        <button onClick={() => setEnd('loss')}>Derrota</button>
        <button onClick={() => setEnd('draw')}>Empate</button>
      </div>
    </div>
  )
}

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  )
}
