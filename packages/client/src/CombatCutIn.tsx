/**
 * O duelo: um golpe visto de perto.
 *
 * É o corte de câmera do Fire Emblem Heroes — cenário, os dois personagens frente a frente,
 * quem ataca avança, quem leva recua, o número sai e a barra de vida cai. O que ele acrescenta
 * ao tabuleiro não é espetáculo: é **escala**. Numa casa de 52 px o sprite tem o tamanho de
 * um ícone e a barra de HP tem 3 px de altura; aqui os dois personagens têm 150 px e a barra
 * é a informação principal da tela. A pergunta "ele aguenta mais um?" se responde de relance.
 *
 * Três regras seguram o custo disso, e todas as três são sobre não roubar o tempo do jogador:
 *
 * 1. **Só passo com dano entre dois.** Cura e buff resolvem no tabuleiro e ficam lá.
 * 2. **Um clique pula.** Qualquer tecla também. A cena nunca é uma parede.
 * 3. **Dá para desligar** no rodapé, e quem pediu menos movimento ao sistema já entra com ela
 *    desligada.
 *
 * O ritmo é curto de propósito: ~1,1 s para um golpe, +280 ms por golpe extra de um combo.
 * O suficiente para ler dois números e uma barra, e nada além disso.
 */

import { useEffect, useState } from 'react'

import { Sprite } from './sprites.js'
import type { Duel } from './battleFx.js'

/** Entrada dos lutadores. */
const ENTER_MS = 240
/** Intervalo entre os golpes de um combo. */
const HIT_MS = 280
/** Quanto o resultado fica parado na tela antes de sair. */
const HOLD_MS = 380
/** Fade de saída. */
const LEAVE_MS = 200

interface CombatCutInProps {
  readonly duel: Duel
  readonly onDone: () => void
}

export function CombatCutIn({ duel, onDone }: CombatCutInProps) {
  /** Quantos golpes já bateram. Zero é a pose inicial, antes do primeiro impacto. */
  const [landed, setLanded] = useState(0)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = []

    duel.hits.forEach((_, index) => {
      timers.push(setTimeout(() => setLanded(index + 1), ENTER_MS + index * HIT_MS))
    })

    const total = ENTER_MS + duel.hits.length * HIT_MS + HOLD_MS
    timers.push(setTimeout(() => setLeaving(true), total))
    timers.push(setTimeout(onDone, total + LEAVE_MS))

    return () => {
      for (const timer of timers) clearTimeout(timer)
    }
  }, [duel, onDone])

  // Pular é a válvula que torna a cena aceitável a cada golpe. Vale clique e vale tecla,
  // porque quem está no meio de um combo tem a mão no teclado, não no mouse.
  useEffect(() => {
    const skip = () => onDone()
    window.addEventListener('keydown', skip)
    return () => window.removeEventListener('keydown', skip)
  }, [onDone])

  const dealt = duel.hits.slice(0, landed).reduce((a, b) => a + b, 0)
  const defenderHp = Math.max(0, duel.defender.hpFrom - dealt)
  // O revide chega junto com o último golpe: antes disso o atacante ainda está inteiro.
  const attackerHp = landed >= duel.hits.length ? duel.attacker.hpTo : duel.attacker.hpFrom
  const down = duel.lethal && defenderHp <= 0

  return (
    <div
      className={`duel ${leaving ? 'leaving' : ''}`}
      onClick={onDone}
      role="presentation"
    >
      <Backdrop />

      <div className="duel-scene">
        <div className="duel-plates">
          <Plate side={duel.attacker} hp={attackerHp} align="left" />
          <span className="duel-versus">{duel.kind === 'magical' ? 'mágico' : 'físico'}</span>
          <Plate side={duel.defender} hp={defenderHp} align="right" />
        </div>

        {duel.skill ? <div className="duel-skill">{duel.skill}</div> : null}

        <div className="duel-stage">
          {/* `key` no golpe: sem remontar o nó, a segunda arremetida de um combo não
              reinicia o keyframe e o combo inteiro pisca uma vez só. */}
          <div key={`a${landed}`} className={`duel-fighter attacker ${landed > 0 ? 'strike' : ''}`}>
            <Fighter side={duel.attacker} />
          </div>

          <div
            key={`d${landed}`}
            className={`duel-fighter defender ${landed > 0 ? 'recoil' : ''} ${down ? 'down' : ''}`}
          >
            <Fighter side={duel.defender} />
            {landed > 0 ? (
              <span className="duel-pop">−{duel.hits[landed - 1]}</span>
            ) : null}
          </div>

          {landed > 0 ? <span key={`f${landed}`} className="duel-impact" /> : null}
        </div>

        {down ? <div className="duel-fell">{duel.defender.name} caiu</div> : null}
      </div>

      <p className="duel-skip faint">clique para pular</p>
    </div>
  )
}

// ---------------------------------------------------------------------------

/** Nome, time e a barra de vida — a barra é o que a cena veio mostrar. */
function Plate({
  side,
  hp,
  align,
}: {
  readonly side: Duel['attacker']
  readonly hp: number
  readonly align: 'left' | 'right'
}) {
  const ratio = side.maxHp > 0 ? hp / side.maxHp : 0
  const color = ratio > 0.5 ? 'var(--hp)' : ratio > 0.25 ? 'var(--hp-low)' : 'var(--hp-critical)'

  return (
    <div className={`duel-plate team-${side.team} ${align}`}>
      {/* Nome e número na mesma linha, barra embaixo ocupando a largura toda. O lado direito
          inverte a linha, não a grade: assim os dois blocos abraçam o centro da tela e as
          duas barras continuam começando pela borda de fora, que é de onde o olho parte. */}
      <div className="duel-line">
        <span className="duel-name">{side.name}</span>
        <span className="duel-hp mono">
          {hp}
          <em>/{side.maxHp}</em>
        </span>
      </div>
      <span className="duel-bar">
        <i style={{ width: `${Math.max(0, ratio * 100)}%`, background: color }} />
      </span>
    </div>
  )
}

function Fighter({ side }: { readonly side: Duel['attacker'] }) {
  return (
    <span className={`duel-token team-${side.team}`}>
      <Sprite id={side.sprite} size={150} />
    </span>
  )
}

/**
 * O cenário.
 *
 * Desenhado, não fotografado: uma clareira em silhueta, em três planos, feita de gradientes e
 * três caminhos de SVG. Um asset de fundo seria mais bonito e traria consigo peso de download,
 * licença e um segundo lugar onde a paleta do jogo pode divergir — para um plano de fundo que
 * fica 1,1 s na tela e vive atrás de dois personagens, não paga.
 *
 * O número que importa aqui é o **66**: a linha do horizonte fica a 66% da altura, e a cena
 * inteira é posicionada por ela (`bottom: 34%` em `styles.css`). Sem essa âncora os dois
 * lutadores ficam pendurados no céu — que foi exatamente o que aconteceu na primeira versão,
 * com o chão desenhado no rodapé e os personagens no meio da tela.
 */
function Backdrop() {
  return (
    <div className="duel-backdrop" aria-hidden="true">
      <svg viewBox="0 0 400 300" preserveAspectRatio="none">
        {/* morros distantes, apoiados no horizonte (y = 198) */}
        <path d="M0 150 62 104 112 140 172 92 236 138 296 100 352 136 400 108v90H0z" fill="#2a3b52" />
        {/* segunda linha de morros, mais perto e mais escura */}
        <path d="M0 172 46 138 92 168 140 130 190 166 244 132 296 170 348 140 400 168v30H0z" fill="#1e2c3e" />
        {/* linha das árvores */}
        <path
          d="M0 186 20 160 38 184 58 152 78 182 100 158 120 188 144 154 168 186 192 152 216 184 240 158 264 188 288 158 312 184 338 154 362 186 400 160v38H0z"
          fill="#131d29"
        />
        {/* chão */}
        <path d="M0 198h400v102H0z" fill="#141b22" />
      </svg>
      {/* A clareira é um brilho em CSS, não uma elipse no SVG: com `preserveAspectRatio="none"`
          a elipse esticava para a largura da janela e virava um borrão claro atravessado no
          chão. Gradiente radial escala sem deformar. */}
      <span className="duel-clearing" />
      <span className="duel-mist" />
      <span className="duel-vignette" />
    </div>
  )
}
