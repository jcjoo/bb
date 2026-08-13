/**
 * Raiz do cliente.
 *
 * Três telas: acervo (editor), batalha local (hotseat) e PvP online. A tela de acervo é a
 * principal — é onde o jogo realmente acontece, já que "o combate é o teste, a build é o
 * jogo" (research.md §1).
 *
 * Nada disso abre sem conta. O acervo vive no servidor, que valida cada build antes de
 * gravar; deixar editar sem sessão criaria personagens que só existem num navegador e que a
 * validação nunca viu.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'

import { CATALOG, mapsForFormat } from '@bb/content'
import type { BuildSpec, CharacterDef, Level, UnitSpec } from '@bb/engine'

import { BattleView } from './BattleView.js'
import { BuildEditor, StatsPanel } from './BuildEditor.js'
import { LoginScreen } from './LoginScreen.js'
import { routeToHash, useRoute } from './router.js'
import { OnlinePanel } from './OnlinePanel.js'
import { SimulatePanel } from './SimulatePanel.js'
import * as api from './api.js'
import { DEFAULT_SPRITE, SPRITES, Sprite } from './sprites.js'
import {
  LEVELS,
  buildShareUrl,
  emptyBuild,
  hasAnyVersion,
  isSaved,
  newCharacter,
  readSharedBuild,
} from './roster.js'


/** Build vinda de um link, guardada até haver conta onde gravá-la. */
type Shared = ReturnType<typeof readSharedBuild>

export function App() {
  const [route, navigate] = useRoute()
  const [session, setSession] = useState<'loading' | 'out' | api.ApiUser>('loading')
  const [roster, setRoster] = useState<CharacterDef[]>([])
  // O personagem aberto vem da URL, não de estado local: é o que faz F5 e o botão de voltar
  // do navegador continuarem no lugar em que a pessoa estava.
  const selectedId = route.name === 'build' ? route.characterId : undefined
  const setSelectedId = (id: string) => navigate({ name: 'build', characterId: id })
  const [level, setLevel] = useState<Level>(100)
  const [notice, setNotice] = useState<string | undefined>(undefined)

  // O link é lido uma vez, na montagem, e a URL é limpa — recarregar a página não deveria
  // criar o mesmo personagem de novo.
  const [shared, setShared] = useState<Shared>(() => {
    const found = readSharedBuild()
    if (found) window.history.replaceState({}, '', window.location.pathname)
    return found
  })

  const user = typeof session === 'object' ? session : undefined

  // --- sessão e sincronização ----------------------------------------------

  const refreshSession = useCallback(async () => {
    const found = await api.fetchMe()
    if (!found) {
      setSession('out')
      setRoster([])
      return
    }
    setSession(found)
    try {
      const remote = await api.fetchCharacters()
      setRoster(
        remote.map((entry) => ({
          id: entry.id,
          name: entry.name,
          sprite: entry.sprite,
          versions: entry.versions,
        })),
      )
    } catch {
      setNotice('Não consegui carregar o acervo do servidor.')
    }
  }, [])

  useEffect(() => {
    void refreshSession()
  }, [refreshSession])

  const persist = useCallback(
    async (next: CharacterDef[], changed?: CharacterDef) => {
      setRoster(next)
      if (!changed) return
      try {
        if (isSaved(changed)) {
          await api.updateCharacter(changed.id, changed.name, changed.versions, changed.sprite)
        } else {
          const created = await api.createCharacter(changed.name, changed.versions, changed.sprite)
          setRoster((previous) =>
            previous.map((entry) =>
              entry.id === changed.id ? { ...entry, id: created.id } : entry,
            ),
          )
          // O id local vira o do servidor, e a URL tem que acompanhar — senão a rota aponta
          // para um personagem que deixou de existir com aquele id.
          if (selectedId === changed.id) setSelectedId(created.id)
        }
        setNotice(undefined)
      } catch (error) {
        setNotice(
          error instanceof api.ApiError
            ? `Servidor recusou: ${error.message} ${error.details.join(' ')}`
            : 'Falha ao salvar no servidor.',
        )
      }
    },
    [],
  )

  // A build do link entra como personagem novo assim que existe conta — receber um link
  // nunca deveria sobrescrever o que a pessoa já tinha.
  useEffect(() => {
    if (!user || !shared) return
    const character: CharacterDef = {
      ...newCharacter(shared.name, shared.build.level),
      sprite: shared.sprite,
      versions: { [shared.build.level]: shared.build },
    }
    setSelectedId(character.id)
    setLevel(shared.build.level)
    setNotice(`Build "${shared.name}" carregada do link e salva no seu acervo.`)
    setShared(undefined)
    void persist([...roster, character], character)
    // Só quando a sessão ou o link mudam; incluir `roster` reexecutaria a cada edição.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, shared])

  const selected = roster.find((entry) => entry.id === selectedId)
  const build = selected?.versions[level]

  // --- ações do acervo ------------------------------------------------------

  const addCharacter = () => {
    const character = newCharacter(`Personagem ${roster.length + 1}`, level)
    void persist([...roster, character], character)
    setSelectedId(character.id)
  }

  const updateSelected = (mutate: (character: CharacterDef) => CharacterDef) => {
    if (!selected) return
    const updated = mutate(selected)
    void persist(
      roster.map((entry) => (entry.id === selected.id ? updated : entry)),
      updated,
    )
  }

  const removeSelected = async () => {
    if (!selected) return
    navigate({ name: 'roster' })
    setRoster(roster.filter((entry) => entry.id !== selected.id))
    if (!isSaved(selected)) return
    try {
      await api.deleteCharacter(selected.id)
    } catch {
      setNotice('Falha ao remover no servidor.')
    }
  }

  const setBuild = (next: BuildSpec) =>
    updateSelected((character) => ({
      ...character,
      versions: { ...character.versions, [level]: next },
    }))

  const toggleVersion = () =>
    updateSelected((character) => {
      const versions = { ...character.versions }
      if (versions[level]) {
        // research.md §4.1: pelo menos uma versão precisa existir, senão o personagem não
        // pode entrar em sala nenhuma.
        const remaining = LEVELS.filter((other) => other !== level && versions[other])
        if (remaining.length === 0) {
          setNotice('O personagem precisa de pelo menos uma versão.')
          return character
        }
        delete versions[level]
      } else {
        versions[level] = emptyBuild(level)
      }
      return { ...character, versions }
    })

  if (session === 'loading') {
    // Mesma moldura da entrada, e não a da casca: enquanto a sessão não responde ainda não se
    // sabe se haverá casca. Uma topbar vazia piscando antes do login é pior que fundo nenhum.
    return (
      <div className="gate">
        <p className="hint">Carregando…</p>
      </div>
    )
  }

  if (session === 'out') {
    return (
      <LoginScreen
        onAuthenticated={() => void refreshSession()}
        pendingBuild={shared?.name}
      />
    )
  }

  return (
    <div className="app">
      <header className="topbar">
        <a className="mark" href={routeToHash({ name: 'roster' })}>
          <span className="mark-glyph" aria-hidden="true" />
          <span className="mark-text">
            Build Battles<em>o combate é o teste, a build é o jogo</em>
          </span>
        </a>

        <nav className="nav">
          <a
            className={`nav-link ${route.name === 'roster' || route.name === 'build' ? 'is-on' : ''}`}
            href={routeToHash({ name: 'roster' })}
          >
            Acervo
          </a>
          <a
            className={`nav-link ${route.name === 'local' ? 'is-on' : ''}`}
            href={routeToHash({ name: 'local' })}
          >
            Treino
          </a>
          <a
            className={`nav-link ${route.name === 'online' ? 'is-on' : ''}`}
            href={routeToHash({ name: 'online' })}
          >
            Arena
          </a>
        </nav>

        <div className="rail-end">
          <span className="who">{session.name}</span>
          <button
            className="btn"
            onClick={async () => {
              await api.signOut()
              await refreshSession()
            }}
          >
            Sair
          </button>
        </div>
      </header>

      <main className="page">
        {/* O aviso é dispensável porque ele sobrevive à ação que o gerou: sem o botão, "Link da
            build copiado." fica na tela até a próxima gravação trocar o texto. */}
        {notice ? (
          <div className="notice">
            <span>{notice}</span>
            <button className="btn" onClick={() => setNotice(undefined)}>
              Dispensar
            </button>
          </div>
        ) : null}

        {route.name === 'roster' || route.name === 'build' ? (
          <div className="bench">
            {/* ------------------------------------------------------ acervo */}
            <aside className="bench-rail">
              <div className="plate roster">
                <div className="plate-head">
                  <h2 className="plate-title">Acervo</h2>
                  <span className="plate-rule" />
                  <span className="tally">
                    <b>{roster.length}</b>
                  </span>
                </div>

                <div className="roster-list">
                  {roster.map((character) => (
                    <RosterCard
                      key={character.id}
                      character={character}
                      active={character.id === selectedId}
                      onSelect={() => setSelectedId(character.id)}
                    />
                  ))}

                  {roster.length === 0 ? (
                    <p className="hint" style={{ margin: '4px 6px' }}>
                      Nenhum personagem ainda.
                    </p>
                  ) : null}
                </div>

                <button className="btn is-steel btn-block" onClick={addCharacter}>
                  Novo personagem
                </button>
              </div>
            </aside>

            {/* ----------------------------------------------------- edição */}
            <div className="bench-main">
              {selected ? (
                <>
                  <div className="plate char-head">
                    <span className="char-plate is-lg">
                      <Sprite id={selected.sprite} size={52} />
                    </span>

                    <div className="char-head-body">
                      <input
                        className="field name-field"
                        value={selected.name}
                        onChange={(event) =>
                          updateSelected((character) => ({
                            ...character,
                            name: event.target.value,
                          }))
                        }
                      />

                      <div className="skins">
                        {SPRITES.map((sprite) => (
                          <button
                            key={sprite.id}
                            className={`skin ${
                              (selected.sprite ?? DEFAULT_SPRITE) === sprite.id ? 'is-on' : ''
                            }`}
                            title={sprite.name}
                            onClick={() =>
                              updateSelected((character) => ({
                                ...character,
                                sprite: sprite.id,
                              }))
                            }
                          >
                            <Sprite id={sprite.id} size={28} />
                          </button>
                        ))}
                      </div>

                      {/* Havia um seletor de versão aqui, com uma aba por nível. Com o nível 50
                          removido sobrou uma aba só, e uma aba sozinha não é uma escolha — é um
                          rótulo com aparência de botão. O nível virou o rótulo que ele já era. */}
                      <div className="char-meta">
                        <span className="tag">Lv{level}</span>
                        <span>{build ? 'com build' : 'sem build'}</span>
                      </div>
                    </div>

                    <div className="char-actions">
                      {build ? (
                        <button
                          className="btn"
                          onClick={() => {
                            void navigator.clipboard.writeText(
                              buildShareUrl(build, selected.name, selected.sprite),
                            )
                            setNotice('Link da build copiado.')
                          }}
                        >
                          Copiar link
                        </button>
                      ) : null}
                      {build ? (
                        <button className="btn is-danger" onClick={toggleVersion}>
                          Apagar build
                        </button>
                      ) : null}
                      <button className="btn is-danger" onClick={() => void removeSelected()}>
                        Excluir
                      </button>
                    </div>
                  </div>

                  {build ? (
                    <>
                      <BuildEditor build={build} onChange={setBuild} />
                      <SimulatePanel build={build} name={selected.name} />
                    </>
                  ) : (
                    <div className="plate blank">
                      <p className="lead">Este personagem ainda não tem build.</p>
                      <p className="hint">
                        Uma build são {level} pontos repartidos entre até três classes, mais a
                        arma que elas concedem.
                      </p>
                      <button className="btn is-steel" onClick={toggleVersion}>
                        Criar build
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="plate blank">
                  <p className="lead">Selecione um personagem, ou crie um novo.</p>
                  <p className="hint">
                    O acervo é o único lugar onde se investe esforço: o time da partida é
                    montado na hora, a partir dele.
                  </p>
                  <button className="btn is-steel" onClick={addCharacter}>
                    Novo personagem
                  </button>
                </div>
              )}
            </div>

            {/* --------------------------------------------------- resultado */}
            <aside className="bench-sheet">{build ? <StatsPanel build={build} /> : null}</aside>
          </div>
        ) : null}

        {route.name === 'local' ? <LocalBattle roster={roster} level={level} /> : null}

        {route.name === 'online' ? <OnlinePanel roster={roster} level={level} /> : null}
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------------

/**
 * Entrada do acervo.
 *
 * Mostra o caminho dominante em vez de só o nome: no acervo, "Kenji" não diz nada e
 * "Kenji · Caminho da Espada 100" diz tudo. É a informação que distingue dois personagens
 * quando há uma dúzia deles.
 */
function RosterCard({
  character,
  active,
  onSelect,
}: {
  readonly character: CharacterDef
  readonly active: boolean
  readonly onSelect: () => void
}) {
  const summary = LEVELS.map((level) => character.versions[level]).find(Boolean)
  const main = summary?.classes.slice().sort((a, b) => b.points - a.points)[0]
  const klass = main ? CATALOG.classes.get(main.classId) : undefined
  const mixed = (summary?.classes.filter((entry) => entry.points > 0).length ?? 0) > 1
  const weapon = summary ? CATALOG.weapons.get(summary.weaponId) : undefined

  // As medalhas de nível saíram junto com o seletor de versão: com um nível só, todo cartão
  // mostrava a mesma medalha acesa, e uma marca que nunca varia não distingue nada.
  return (
    <button className={`char-card ${active ? 'is-on' : ''}`} onClick={onSelect}>
      <span className="char-plate">
        <Sprite id={character.sprite} size={30} />
      </span>

      <span className="char-id">
        <span className="char-name">{character.name}</span>
        <span className="char-line">
          {klass
            ? `${klass.name}${mixed ? ' +' : ''}${weapon ? ` · ${weapon.name}` : ''}`
            : 'sem build'}
        </span>
      </span>
    </button>
  )
}

/**
 * Hotseat local: os dois times saem do mesmo acervo.
 *
 * Serve para sentir o combate sem depender de servidor nem de outro jogador — e é o que
 * permite testar o tabuleiro antes de o PvP existir.
 */
function LocalBattle({ roster, level }: { readonly roster: readonly CharacterDef[]; readonly level: Level }) {
  const [format, setFormat] = useState(3)
  const [started, setStarted] = useState(false)

  const eligible = useMemo(
    () => roster.filter((character) => character.versions[level] !== undefined),
    [roster, level],
  )

  const map = mapsForFormat(format)[0]

  const teams = useMemo((): [UnitSpec[], UnitSpec[]] | undefined => {
    if (!map || eligible.length === 0) return undefined
    const pick = (offset: number): UnitSpec[] =>
      Array.from({ length: format }, (_, index) => {
        const character = eligible[(index + offset) % eligible.length]
        const build = character?.versions[level]
        if (!character || !build) throw new Error('build ausente')
        return {
          characterId: character.id,
          name: `${character.name} ${index + 1}`,
          sprite: character.sprite,
          build,
        }
      })
    return [pick(0), pick(1)]
  }, [eligible, format, level, map])

  if (started && map && teams) {
    return <BattleView map={map} teams={teams} onExit={() => setStarted(false)} />
  }

  return (
    <div className="plate" style={{ maxWidth: 560 }}>
      <div className="plate-head">
        <h2 className="plate-title">Treino</h2>
        <span className="plate-rule" />
        <span className="tally">
          <b>{eligible.length}</b> no acervo
        </span>
      </div>

      <p className="plate-note">
        Hotseat: os dois times saem do mesmo acervo, com deslocamento de um slot entre eles.
        Serve para sentir o combate sem depender de servidor nem de outro jogador.
      </p>

      <div className="bar-row" style={{ marginBottom: 14 }}>
        <label className="field-set">
          <span>Formato</span>
          <select
            className="field"
            value={format}
            onChange={(event) => setFormat(Number(event.target.value))}
          >
            {[1, 2, 3, 4, 5].map((size) => (
              <option key={size} value={size}>
                {size}v{size}
                {size === 5 ? ' (canônico)' : ''}
              </option>
            ))}
          </select>
        </label>

        <span className="hint">
          nível {level} · {map?.name ?? 'sem mapa'}
        </span>
      </div>

      {eligible.length === 0 ? (
        <div className="errors">
          Nenhum personagem com versão Lv{level}. Crie um no acervo primeiro.
        </div>
      ) : (
        <button className="btn is-steel" onClick={() => setStarted(true)}>
          Começar {format}v{format}
        </button>
      )}
    </div>
  )
}

export { CATALOG, hasAnyVersion }
