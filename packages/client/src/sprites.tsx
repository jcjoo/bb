/**
 * Sprites de personagem.
 *
 * SVG inline em vez de imagens: o mesmo desenho precisa ser legível a 34 px numa casa do
 * grid, a 22 px num swatch do editor e a 150 px no duelo em tela cheia. Vetor resolve os
 * três sem nenhum asset para carregar, versionar ou embutir em data URI.
 *
 * O desenho mudou de silhueta para **figura chibi colorida**. A versão anterior era uma
 * silhueta de duas cores que herdava a cor do time — funcionava, mas cabeça-de-alfinete não
 * é personagem, e a tela de batalha passou a mostrar o mesmo boneco a 150 px numa cut-in de
 * combate, onde uma silhueta chapada não sustenta o olhar. Agora a identidade de time vive
 * na **placa** atrás do boneco (moldura e brilho, em `styles.css`), e o boneco tem paleta
 * própria: aço, pele, couro, ouro. Assim os dois times mostram o mesmo desenho sem nenhuma
 * variante de arte, e o desenho pode ter tom.
 *
 * Cada figura é construída no mesmo esqueleto — sombra no chão, corpo entre y=32 e y=59,
 * cabeça grande centrada em (32, 21) — porque é isso que faz cinco arquétipos parecerem do
 * mesmo jogo. O contorno é um `stroke` no grupo inteiro em vez de caminho por caminho: um
 * atributo herdado custa menos que trinta repetidos, e some sozinho quando o desenho encolhe.
 *
 * A animação é uma só: um balanço de respiração de 1 px, em `styles.css`. "Mínimo" é o
 * requisito — sprite que gesticula no tabuleiro compete com o efeito do golpe, que é a
 * informação que importa.
 */

export interface SpriteDef {
  readonly id: string
  readonly name: string
  readonly Art: (props: { readonly size?: number }) => JSX.Element
}

// --- paleta compartilhada ---------------------------------------------------
//
// Cinco tons e cinco arquétipos: quem olha rápido separa as classes pela silhueta e pela
// cor do pano, não pelo tom do metal. Metal e pele são constantes de propósito.

const INK = '#171b25'
const STEEL = '#c8d1e2'
const STEEL_DARK = '#8d99b0'
const SKIN = '#f1c69d'
const SKIN_DARK = '#cf9a70'
const GOLD = '#f0c463'
const GOLD_DARK = '#b98f36'
const LEATHER = '#8b5d3c'
const LEATHER_DARK = '#5b3b26'
const FACE_SHADE = '#241f30'

/** Moldura comum: sombra no chão, contorno herdado e o gancho do balanço de respiração. */
function Figure({ size, children }: { readonly size: number; readonly children: React.ReactNode }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="sprite">
      <ellipse className="sprite-shadow" cx="32" cy="60" rx="13.5" ry="3" fill="#00000055" />
      <g
        className="sprite-body"
        stroke={INK}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {children}
      </g>
    </svg>
  )
}

// --- arquétipos -------------------------------------------------------------

function Warrior({ size = 64 }: { readonly size?: number }) {
  return (
    <Figure size={size}>
      {/* espada erguida, do lado de fora do corpo para a lâmina não sumir no peitoral */}
      <path d="M50 5.5 55.5 8 53 33.5 48 32z" fill={STEEL} />
      <path d="M52.6 7 50.8 32.8" fill="none" stroke={STEEL_DARK} strokeWidth="1.2" />
      <path d="M45 32h13.5v4H45z" fill={GOLD} />
      <path d="M50 36h4v7h-4z" fill={LEATHER_DARK} />
      <circle cx="52" cy="44.5" r="2.6" fill={GOLD} />

      {/* pernas e botas */}
      <path d="M24 47h7.5v12h-8.5z" fill={LEATHER_DARK} />
      <path d="M32.5 47H40v12h-7.5z" fill={LEATHER_DARK} />

      {/* saia de placas */}
      <path d="M21.5 42h21l2.5 9q-13 4.5-26 0z" fill="#3d5c8a" />

      {/* torso e peitoral */}
      <path d="M22.5 31.5h19l1.5 12q-10.5 4-22 0z" fill={STEEL} />
      <path d="M32 32.5v11" stroke={STEEL_DARK} strokeWidth="1.6" />
      <path d="M20 44.5q12 4 24 0" fill="none" stroke={GOLD_DARK} strokeWidth="1.6" />

      {/* ombreiras e o braço que segura a espada — sem ele o cabo flutua */}
      <path d="M16.5 32q5.5-4.5 10.5 0-4.5 7-11 3.5z" fill={STEEL_DARK} />
      <path d="M47.5 32q-5.5-4.5-10.5 0 4.5 7 11 3.5z" fill={STEEL_DARK} />
      <path d="M45.5 34.5 52 36v4.5l-6.5-2z" fill={SKIN} />

      {/* elmo */}
      <path d="M19 21a13 13 0 0 1 26 0v6.5a3.5 3.5 0 0 1-3.5 3.5h-19A3.5 3.5 0 0 1 19 27.5z" fill={STEEL} />
      <path d="M20.5 18.5h23v8h-23z" fill={FACE_SHADE} />
      <path d="M30 18.5h4v12.5h-4z" fill={STEEL} />
      <rect x="23.5" y="20.5" width="4.5" height="2.6" rx="1.1" fill={GOLD} stroke="none" />
      <rect x="36" y="20.5" width="4.5" height="2.6" rx="1.1" fill={GOLD} stroke="none" />

      {/* crista */}
      <path d="M28.5 10q0-11 9-10-5 5-4.5 12z" fill="#d3554a" />
    </Figure>
  )
}

function Mage({ size = 64 }: { readonly size?: number }) {
  return (
    <Figure size={size}>
      {/* cajado, atrás do manto */}
      <path d="M47 15v33" stroke={LEATHER} strokeWidth="4" />
      <circle cx="47" cy="12.5" r="5.5" fill="#8fd8f0" />
      <circle cx="45.4" cy="11" r="1.7" fill="#eafaff" stroke="none" />

      {/* manto */}
      <path d="M21 34h22l4.5 25q-14.5 4.5-31 0z" fill="#4a3d86" />
      <path d="M28 38l4 21 4-21z" fill="#6a5ab5" />
      <path d="M17 57.5q15 4.5 30 0" fill="none" stroke={GOLD_DARK} strokeWidth="1.8" />

      {/* mangas */}
      <path d="M18.5 35q4.5-3.5 8 0-2.5 8-9 5z" fill="#3d3270" />
      <path d="M45.5 35q-4.5-3.5-8 0 2.5 8 9 5z" fill="#3d3270" />

      {/* rosto na sombra do chapéu */}
      <path d="M23.5 20h17v10.5q0 6-8.5 6t-8.5-6z" fill={SKIN} />
      <path d="M23.5 20h17v7h-17z" fill={FACE_SHADE} />
      <rect x="26.5" y="22" width="4" height="2.6" rx="1.2" fill="#9be3ff" stroke="none" />
      <rect x="33.5" y="22" width="4" height="2.6" rx="1.2" fill="#9be3ff" stroke="none" />

      {/* chapéu: cone tombado e aba larga */}
      <path d="M32 1q-4 8-7.5 18h16Q36 9 32 1z" fill="#4a3d86" />
      <path d="M11 20.5q21-5 42 0-3 6-21 6t-21-6z" fill="#584a99" />
      <path d="M24 17.5h16l.8 3h-17.6z" fill={GOLD} />
    </Figure>
  )
}

function Ranger({ size = 64 }: { readonly size?: number }) {
  return (
    <Figure size={size}>
      {/* arco: os braços curvam, a corda é reta — sem a reta o conjunto vira um risco torto */}
      <path d="M48 10q10 21 0 42" fill="none" stroke={LEATHER} strokeWidth="3.2" />
      <path d="M48 10v42" fill="none" stroke="#efe9d8" strokeWidth="1.1" />

      {/* pernas */}
      <path d="M24 47h7.5v12h-8.5z" fill="#3b4a3a" />
      <path d="M32.5 47H40v12h-7.5z" fill="#3b4a3a" />

      {/* capa */}
      <path d="M20 33h24l2.5 20q-14 4-29 0z" fill="#3f6046" />

      {/* túnica */}
      <path d="M23.5 32h17l1.5 14q-10 3.5-20 0z" fill="#6b7f52" />
      <path d="M22.5 41h19" stroke={LEATHER_DARK} strokeWidth="3" />
      <path d="M24 32l16 9" stroke={LEATHER} strokeWidth="2.6" />

      {/* aljava */}
      <path d="M42 30h6v14h-6z" fill={LEATHER_DARK} />
      <path d="M43.5 26v5M45.5 25.5v5.5M47.5 26.5v4.5" stroke="#e6e2d4" strokeWidth="1.3" />

      {/* rosto e capuz */}
      <path d="M24 20h16v10q0 6-8 6t-8-6z" fill={SKIN} />
      <path d="M24 19.5h16v6.5H24z" fill={FACE_SHADE} />
      <rect x="26.5" y="21.5" width="4" height="2.6" rx="1.2" fill="#a8f0b8" stroke="none" />
      <rect x="33.5" y="21.5" width="4" height="2.6" rx="1.2" fill="#a8f0b8" stroke="none" />
      <path d="M18.5 24q0-16 13.5-16T45.5 24q0 3-2 3.5-2-9-11.5-9t-11.5 9q-2-.5-2-3.5z" fill="#37543e" />
      <path d="M18.5 24q-2 6 1 9l4-4z" fill="#2c4433" />
      <path d="M45.5 24q2 6-1 9l-4-4z" fill="#2c4433" />

      {/* pena no capuz */}
      <path d="M45 12q6-5 9-1-5 1-7 5z" fill="#c9d96a" />
    </Figure>
  )
}

function Knight({ size = 64 }: { readonly size?: number }) {
  return (
    <Figure size={size}>
      {/* lança */}
      <path d="M50 16v32" stroke={LEATHER_DARK} strokeWidth="3.4" />
      <path d="M50 4l4 10h-8z" fill={STEEL} />

      {/* pernas em placas */}
      <path d="M24 47h7.5v12h-8.5z" fill={STEEL_DARK} />
      <path d="M32.5 47H40v12h-7.5z" fill={STEEL_DARK} />

      {/* sobreveste */}
      <path d="M23 42h18l2 10q-11 3.5-22 0z" fill="#7a2f38" />

      {/* torso */}
      <path d="M22 31h20l1 13q-11 4-22 0z" fill={STEEL} />
      <path d="M32 32v12" stroke={STEEL_DARK} strokeWidth="1.6" />
      <path d="M21.5 37.5q10.5 3.5 21 0" fill="none" stroke={GOLD_DARK} strokeWidth="1.6" />

      {/* ombreiras pesadas */}
      <path d="M15 31.5q6-5.5 12 0-5 8.5-13 4.5z" fill={STEEL_DARK} />
      <path d="M49 31.5q-6-5.5-12 0 5 8.5 13 4.5z" fill={STEEL_DARK} />

      {/* elmo fechado */}
      <path d="M19.5 22a12.5 12.5 0 0 1 25 0v7a4 4 0 0 1-4 4h-17a4 4 0 0 1-4-4z" fill={STEEL} />
      <path d="M21 20h22v4H21zM21 26h22v3.5H21z" fill={FACE_SHADE} />
      <path d="M30.5 15.5h3V33h-3z" fill={STEEL_DARK} />
      <path d="M19.5 14.5q12.5-5 25 0l-1 4q-11.5-4-23 0z" fill={GOLD} />

      {/* escudo torre, na frente */}
      <path d="M9 29h15v14q0 8-7.5 11Q9 51 9 43z" fill="#8d2f34" />
      <path d="M9 29h15v4H9z" fill={GOLD} />
      <path d="M16.5 34v14M11.5 40h10" stroke={GOLD_DARK} strokeWidth="1.8" />
    </Figure>
  )
}

function Cleric({ size = 64 }: { readonly size?: number }) {
  return (
    <Figure size={size}>
      {/* halo */}
      <ellipse cx="32" cy="6" rx="9" ry="2.6" fill="none" stroke={GOLD} strokeWidth="2" />

      {/* hábito */}
      <path d="M21.5 34h21l4 25q-14.5 4.5-29 0z" fill="#e8e3d6" />
      <path d="M28.5 38h7l1 21h-9z" fill="#63a6c4" />
      <path d="M17 57.5q15 4.5 30 0" fill="none" stroke={GOLD_DARK} strokeWidth="1.8" />

      {/* mangas largas */}
      <path d="M19 35q4.5-3.5 8.5 0-3 9-10 5.5z" fill="#d5cfbe" />
      <path d="M45 35q-4.5-3.5-8.5 0 3 9 10 5.5z" fill="#d5cfbe" />

      {/* tomo aberto nas mãos */}
      <path d="M23.5 42h17v9h-17z" fill="#b8532f" />
      <path d="M25 43.5h6.5v6H25zM32.5 43.5H39v6h-6.5z" fill="#f5f0e2" />
      <path d="M32 42.5v9" stroke={GOLD_DARK} strokeWidth="1.4" />

      {/* rosto */}
      <path d="M24 18h16v11q0 6.5-8 6.5T24 29z" fill={SKIN} />
      <path d="M26 26.5q1.5 2 4 2M34 26.5q1.5 2 4 2" fill="none" stroke={SKIN_DARK} strokeWidth="1.2" />
      <rect x="26.5" y="22" width="4" height="2.6" rx="1.2" fill="#4c6f8a" stroke="none" />
      <rect x="33.5" y="22" width="4" height="2.6" rx="1.2" fill="#4c6f8a" stroke="none" />

      {/* véu */}
      <path d="M19.5 22q0-14 12.5-14T44.5 22v3q-2.5 1-4 0 0-9-8.5-9T23.5 25q-1.5 1-4 0z" fill="#e8e3d6" />
      <path d="M19.5 24q-1 8 2 12l3.5-5zM44.5 24q1 8-2 12l-3.5-5z" fill="#dcd6c6" />
      <path d="M28.5 9h7l.8 3h-8.6z" fill={GOLD} />
    </Figure>
  )
}

export const SPRITES: readonly SpriteDef[] = [
  { id: 'warrior', name: 'Guerreiro', Art: Warrior },
  { id: 'knight', name: 'Cavaleiro', Art: Knight },
  { id: 'mage', name: 'Mago', Art: Mage },
  { id: 'cleric', name: 'Clériga', Art: Cleric },
  { id: 'ranger', name: 'Patrulheiro', Art: Ranger },
]

export const DEFAULT_SPRITE = 'warrior'

export const SPRITE_MAP: ReadonlyMap<string, SpriteDef> = new Map(
  SPRITES.map((sprite) => [sprite.id, sprite]),
)

/**
 * Desenha um sprite por id. Um id desconhecido cai no padrão em vez de sumir: um sprite
 * removido do catálogo não deve apagar personagens já salvos com ele.
 */
export function Sprite({ id, size }: { readonly id: string | undefined; readonly size?: number }) {
  const found = SPRITE_MAP.get(id ?? DEFAULT_SPRITE) ?? SPRITE_MAP.get(DEFAULT_SPRITE)
  if (!found) return null
  const { Art } = found
  return <Art {...(size !== undefined ? { size } : {})} />
}

export function spriteName(id: string | undefined): string {
  return SPRITE_MAP.get(id ?? DEFAULT_SPRITE)?.name ?? 'Guerreiro'
}
