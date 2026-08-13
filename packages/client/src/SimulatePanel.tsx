/**
 * Simulação no navegador.
 *
 * Este painel é a razão de o projeto existir na web: um não-desenvolvedor abre um link,
 * monta uma build, aperta um botão e vê se ela presta — sem instalar nada, sem conta
 * (research.md §6.2, marco M3).
 *
 * O modo padrão é **contribuição marginal**: a build sob teste ocupa um slot num time de
 * baselines, contra um time só de baselines. É a única medição honesta para builds de
 * suporte e defesa — um time de cinco tanques perde sempre por não conseguir matar
 * ninguém, o que mede a composição e não a build. Ver BALANCE.md.
 */

import { useState } from 'react'

import { BASELINE_ID, CATALOG, PRESET_MAP, PRESETS, mapsForFormat } from '@bb/content'
import type { BuildSpec, Level } from '@bb/engine'
import { buildScenarios, marginalTeam, runMatchup, teamOf } from '@bb/sim'

interface SimulatePanelProps {
  readonly build: BuildSpec
  readonly name: string
}

interface Row {
  readonly id: string
  readonly name: string
  readonly winRate: number
  readonly avgTurns: number
}

const FORMAT = 5
const REPEAT = 12

export function SimulatePanel({ build, name }: SimulatePanelProps) {
  const [rows, setRows] = useState<Row[] | undefined>(undefined)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const level = build.level as Level
  const baseline = PRESET_MAP.get(BASELINE_ID)?.builds[level]

  const run = async () => {
    if (!baseline) {
      setError('Baseline indisponível para este nível.')
      return
    }
    setRunning(true)
    setError(undefined)
    setRows(undefined)

    // Cede um quadro para o React pintar o estado "rodando" antes de bloquear a thread:
    // a simulação é síncrona e leva alguns segundos.
    await new Promise((resolve) => setTimeout(resolve, 16))

    try {
      const maps = mapsForFormat(FORMAT)
      const out: Row[] = []

      // Referência: a própria build contra baseline puro. 50% = vale um slot médio.
      out.push({
        id: 'baseline',
        name: 'contra o time baseline',
        ...measure(build, baseline, maps, name),
      })

      for (const preset of PRESETS) {
        if (preset.id === BASELINE_ID) continue
        const opponent = preset.builds[level]
        if (!opponent) continue
        out.push({
          id: preset.id,
          name: `contra ${preset.name}`,
          ...measure(build, opponent, maps, name),
        })
      }

      setRows(out)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setRunning(false)
    }
  }

  function measure(
    tested: BuildSpec,
    opponent: BuildSpec,
    maps: ReturnType<typeof mapsForFormat>,
    label: string,
  ): { winRate: number; avgTurns: number } {
    if (!baseline) return { winRate: 0, avgTurns: 0 }
    const scenarios = buildScenarios(
      maps,
      marginalTeam(label, tested, 'baseline', baseline, FORMAT),
      teamOf('oponente', opponent, FORMAT),
      REPEAT,
    )
    const report = runMatchup(CATALOG, scenarios)
    return { winRate: report.winRateA, avgTurns: report.avgTurns }
  }

  return (
    <div className="plate">
      <div className="plate-head">
        <h2 className="plate-title">Simular</h2>
        <span className="plate-rule" />
        <button className="btn" onClick={run} disabled={running}>
          {running ? 'Simulando…' : 'Rodar simulação'}
        </button>
      </div>

      <p className="plate-note">
        Sua build ocupa 1 slot num time de {FORMAT}; o resto é baseline. {REPEAT} batalhas por
        oponente, variando mapa e lado. A marca no meio de cada barra é o alvo:{' '}
        <strong>50% = sua build vale um slot médio.</strong>
      </p>

      {error ? <div className="errors">{error}</div> : null}

      {rows ? (
        <table className="report">
          <thead>
            <tr>
              <th>Oponente</th>
              <th style={{ width: 150 }}>Vitória</th>
              <th style={{ textAlign: 'right', width: 62 }}>Turnos</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>
                  <div className="bar-row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                    <span className="meter-bar">
                      <i
                        style={{
                          width: `${Math.round(row.winRate * 100)}%`,
                          background:
                            row.winRate > 0.65
                              ? 'var(--s-hp)'
                              : row.winRate < 0.35
                                ? 'var(--hp-critical)'
                                : 'var(--steel-dim)',
                        }}
                      />
                    </span>
                    <span className="tabular" style={{ width: 42, textAlign: 'right' }}>
                      {(row.winRate * 100).toFixed(0)}%
                    </span>
                  </div>
                </td>
                <td className="tabular">{row.avgTurns.toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {!rows && !running ? (
        <p className="hint" style={{ margin: 0 }}>
          A simulação roda inteira no seu navegador — mesma engine da partida de verdade,
          determinística: rodar de novo com a mesma build dá exatamente o mesmo resultado.
        </p>
      ) : null}
    </div>
  )
}
