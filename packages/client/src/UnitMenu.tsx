/**
 * Menu de contexto de uma unidade: tudo o que está pesando nela, num clique com o botão
 * direito.
 *
 * O `title` da casa já mostrava atributos, mas um tooltip nativo é ruim exatamente onde mais
 * importa: aparece com atraso, some quando o mouse encosta em outra coisa, não dá para
 * comparar dois alvos, e não cabe uma lista de status com descrição. Numa decisão de turno o
 * jogador precisa **parar** e ler.
 *
 * Botão direito, e não clique normal, porque o clique esquerdo do tabuleiro já é a jogada:
 * mover e atacar são o gesto primário e não podem competir com "quero ver a ficha".
 */

import { useEffect, useRef } from 'react'

import { effectiveMove, effectiveStats, type BattleState, type UnitState } from '@bb/engine'

import { Sprite } from './sprites.js'
import { StatusList, statusesOf } from './statusUi.js'

export interface MenuAnchor {
  readonly unitId: number
  readonly x: number
  readonly y: number
}

interface UnitMenuProps {
  readonly state: BattleState
  readonly unit: UnitState
  readonly at: MenuAnchor
  readonly onClose: () => void
}

export function UnitMenu({ state, unit, at, onClose }: UnitMenuProps) {
  const box = useRef<HTMLDivElement>(null)
  const stats = effectiveStats(state, unit)
  const entries = statusesOf(state, unit)
  const ratio = unit.maxHp > 0 ? unit.hp / unit.maxHp : 0

  // Esc e clique fora fecham. As duas saídas existem porque as duas são tentadas: quem abriu
  // com o botão direito tenta o Esc, e quem abriu sem querer clica fora.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const onDown = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) onClose()
    }

    window.addEventListener('keydown', onKey)
    // `capture` para fechar antes de o clique virar jogada no tabuleiro.
    window.addEventListener('mousedown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onDown, true)
    }
  }, [onClose])

  // Preso à janela: aberto perto da borda direita, um menu de largura fixa sairia da tela. O
  // guarda de `window` existe para o menu poder ser renderizado fora do navegador — é assim
  // que o teste de fumaça o exercita sem DOM.
  const viewport =
    typeof window === 'undefined'
      ? { w: 1280, h: 800 }
      : { w: window.innerWidth, h: window.innerHeight }
  const left = Math.min(at.x, Math.max(8, viewport.w - 300))
  const top = Math.min(at.y, Math.max(8, viewport.h - 380))

  const cooldowns = Object.entries(unit.cooldowns)
    .map(([skillId, turns]) => {
      const skill = unit.build.skills.find((entry) => entry.id === skillId)
      return { name: skill?.name ?? skillId, turns }
    })
    .sort((a, b) => b.turns - a.turns)

  return (
    <div className="unit-menu" ref={box} style={{ left, top }} role="dialog">
      <div className="menu-head">
        <span className={`unit-chip team-${unit.team}`}>
          <Sprite id={unit.sprite} size={22} />
        </span>
        <div className="who">
          <strong>{unit.name}</strong>
          <span className="faint mono">
            {unit.hp}/{unit.maxHp} HP
          </span>
        </div>
        <button className="close" onClick={onClose} aria-label="Fechar">
          ×
        </button>
      </div>

      <div className="menu-hp">
        <i style={{ width: `${Math.max(0, ratio * 100)}%` }} />
      </div>

      <div className="menu-stats mono">
        <span>ATK {stats.atk}</span>
        <span>SpATK {stats.spatk}</span>
        <span>DEF {stats.def}</span>
        <span>RES {stats.res}</span>
        <span>SPD {stats.spd}</span>
        <span>Mov {effectiveMove(state, unit)}</span>
      </div>

      <p className="menu-gear faint">
        {unit.build.weapon.name}
        {unit.build.proficient ? '' : ' (sem proficiência)'} · alcance {unit.build.range} ·{' '}
        {unit.build.skills.length} habilidades
      </p>

      <h4>Buffs e debuffs</h4>
      <StatusList entries={entries} />

      {cooldowns.length > 0 ? (
        <>
          <h4>Em recarga</h4>
          <ul className="cd-list">
            {cooldowns.map((entry) => (
              <li key={entry.name}>
                <span className="nm">{entry.name}</span>
                <span className="turns">{entry.turns}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}
