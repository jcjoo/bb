/**
 * Harness de preview do editor de build.
 *
 * Só de desenvolvimento: entra por `forge.html`, não está em `rollupOptions.input` e portanto
 * não vai para o bundle de produção. É o irmão de `preview.tsx`, e existe pelo mesmo motivo —
 * **o editor fica atrás de login e de um acervo montado no servidor.** Desenhar uma tela que
 * só abre depois de subir Postgres, criar conta e salvar um personagem é desenhar no escuro, e
 * foi assim que a régua de atributo passou meses medindo errado sem ninguém ver.
 *
 * Ele monta o `BuildEditor` e a `StatsPanel` contra uma build de verdade, com o mesmo catálogo
 * do jogo. O que ele *não* tem é servidor: nada aqui grava, e é por isso que ele não substitui
 * a tela real — substitui o ciclo de olhar para ela.
 */

import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'

import { PRESET_MAP } from '@bb/content'
import type { BuildSpec } from '@bb/engine'

import { BuildEditor, StatsPanel } from './BuildEditor.js'
import './styles.css'

const PRESETS = [
  'guerreiro-linha',
  'arqueiro-puro',
  'mago-puro',
  'guerreiro-arqueiro',
  'mago-guerreiro',
] as const

function Forge() {
  const [presetId, setPresetId] = useState<string>('guerreiro-linha')
  const [build, setBuild] = useState<BuildSpec>(
    () => PRESET_MAP.get('guerreiro-linha')?.builds[100] as BuildSpec,
  )

  const load = (id: string) => {
    const next = PRESET_MAP.get(id)?.builds[100]
    if (!next) return
    setPresetId(id)
    setBuild(next)
  }

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-text">
            Build Battles<em>preview do editor — sem servidor</em>
          </span>
        </a>
        <nav className="tabs">
          {PRESETS.map((id) => (
            <a
              key={id}
              className={presetId === id ? 'active' : ''}
              href="#"
              onClick={(event) => {
                event.preventDefault()
                load(id)
              }}
            >
              {PRESET_MAP.get(id)?.name ?? id}
            </a>
          ))}
        </nav>
      </header>

      <main className="page">
        <div className="cols editor">
          <aside />
          <div>
            <BuildEditor build={build} onChange={setBuild} />
          </div>
          <aside>
            <StatsPanel build={build} />
          </aside>
        </div>
      </main>
    </div>
  )
}

const root = document.getElementById('root')
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Forge />
    </StrictMode>,
  )
}
