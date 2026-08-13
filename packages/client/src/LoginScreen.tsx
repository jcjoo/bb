/**
 * Entrada do jogo.
 *
 * A conta deixou de ser opcional. O acervo mora no servidor, e o servidor é autoritativo —
 * ele valida cada build antes de gravar e é a única fonte para montar partida. Um acervo
 * paralelo no navegador significaria duas verdades sobre o mesmo personagem, e a que não
 * passou pela validação seria a que o jogador editou.
 *
 * A tela é a primeira coisa que se vê, então ela também explica o jogo em uma linha. Quem
 * chega por um link compartilhado precisa saber o que está criando conta para fazer.
 *
 * O fio de têmpera abaixo da marca é o único momento animado da casca inteira, e ele existe
 * porque diz a tese em um segundo: aço aquecendo de palha a azul é literalmente o que a trilha
 * de classe faz quando se investe nela.
 */

import { useState } from 'react'

import { ApiError, signIn, signUp } from './api.js'

interface LoginScreenProps {
  /** Recarrega a sessão. Chamado depois de entrar ou criar conta. */
  readonly onAuthenticated: () => void
  /** Nome da build que veio num link, se houver — vira a razão de criar a conta. */
  readonly pendingBuild?: string | undefined
}

export function LoginScreen({ onAuthenticated, pendingBuild }: LoginScreenProps) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(undefined)
    setBusy(true)
    try {
      if (mode === 'up') await signUp(name.trim(), email.trim(), password)
      else await signIn(email.trim(), password)
      onAuthenticated()
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : 'Não consegui falar com o servidor. Ele está no ar?',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="gate">
      <div className="gate-card">
        <div className="gate-mark">
          <span className="mark-glyph" aria-hidden="true" />
        </div>
        <h1 className="gate-title">Build Battles</h1>
        <p className="gate-tag">o combate é o teste, a build é o jogo</p>
        <div className="gate-temper" aria-hidden="true" />

        {pendingBuild ? (
          <div className="gate-pending">
            A build <strong>{pendingBuild}</strong> está esperando. Entre para guardá-la no seu
            acervo.
          </div>
        ) : null}

        <div className="gate-switch">
          <button
            className={mode === 'in' ? 'is-on' : ''}
            onClick={() => {
              setMode('in')
              setError(undefined)
            }}
          >
            Entrar
          </button>
          <button
            className={mode === 'up' ? 'is-on' : ''}
            onClick={() => {
              setMode('up')
              setError(undefined)
            }}
          >
            Criar conta
          </button>
        </div>

        <form className="gate-form" onSubmit={submit}>
          {mode === 'up' ? (
            <label className="field-set">
              <span>Nome</span>
              <input
                className="field"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="nickname"
                required
              />
            </label>
          ) : null}

          <label className="field-set">
            <span>E-mail</span>
            <input
              className="field"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </label>

          <label className="field-set">
            <span>Senha</span>
            <input
              className="field"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              minLength={8}
              required
            />
            {mode === 'up' ? <em>mínimo de 8 caracteres</em> : null}
          </label>

          {error ? <div className="errors">{error}</div> : null}

          <button className="btn is-steel btn-block" type="submit" disabled={busy}>
            {busy ? 'Um momento…' : mode === 'in' ? 'Entrar' : 'Criar conta e jogar'}
          </button>
        </form>

        <p className="gate-foot">
          Seus personagens ficam na conta, não no navegador: você monta numa máquina e joga em
          outra, e é a mesma build que entra na partida.
        </p>
      </div>
    </div>
  )
}
