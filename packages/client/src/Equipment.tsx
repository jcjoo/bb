/**
 * Escolha de arma.
 *
 * A armadura saiu do jogo, e com ela metade desta tela. O que sobrou ficou **mais** decisivo,
 * não menos: a arma passou a definir movimento, alcance, tipo de dano e a rolagem — quatro
 * eixos que antes estavam repartidos entre duas escolhas.
 *
 * **Só aparecem as armas que a build concede.** A versão anterior listava as quatro e marcava
 * as inválidas com "−50% rolagem", como se fosse uma opção com um custo. Não é: metade da
 * rolagem tira a build inteira dos alvos de golpes, e não existe build que queira isso.
 * Oferecer lado a lado com as válidas é oferecer uma armadilha, e uma tela que oferece
 * armadilhas ensina o jogador a desconfiar dela.
 *
 * O que ela faz em vez disso é dizer **como destravar as outras**: a arma vem da classe, e
 * misturar um ponto numa classe nova traz a arma dela junto.
 */

import { CATALOG, CLASSES } from '@bb/content'
import { allowedWeaponKinds, type BuildSpec, type WeaponDef, type WeaponKind } from '@bb/engine'

const DAMAGE_LABEL = { physical: 'físico', magical: 'mágico' } as const

/** Quais classes concedem cada tipo de arma. */
function grantedBy(kind: WeaponKind): string[] {
  return CLASSES.filter((klass) => klass.weapons.includes(kind)).map((klass) => klass.name)
}

interface EquipmentProps {
  readonly build: BuildSpec
  readonly onChange: (build: BuildSpec) => void
}

export function Equipment({ build, onChange }: EquipmentProps) {
  const unlocked = allowedWeaponKinds(build, CATALOG)
  const all = [...CATALOG.weapons.values()]
  const available = all.filter((weapon) => unlocked.has(weapon.kind))
  const locked = all.filter((weapon) => !unlocked.has(weapon.kind))

  return (
    <section className="plate">
      <div className="plate-head">
        <h2 className="plate-title">Arma</h2>
        <span className="plate-rule" />
        <span className="tally">
          <b>{available.length}</b> {available.length === 1 ? 'disponível' : 'disponíveis'}
        </span>
      </div>

      <div className="gear-grid">
        {available.map((weapon) => (
          <WeaponCard
            key={weapon.id}
            weapon={weapon}
            selected={build.weaponId === weapon.id}
            onSelect={() => onChange({ ...build, weaponId: weapon.id })}
          />
        ))}
      </div>

      {locked.length > 0 ? (
        <p className="plate-note locked-note" style={{ margin: '12px 0 0' }}>
          Trancadas:{' '}
          {locked.map((weapon, index) => (
            <span key={weapon.id}>
              {index > 0 ? ', ' : ''}
              <b>{weapon.name}</b> ({grantedBy(weapon.kind).join(' ou ') || 'nenhuma classe'})
            </span>
          ))}
          . Um ponto na classe já concede a arma dela.
        </p>
      ) : null}
    </section>
  )
}

function WeaponCard({
  weapon,
  selected,
  onSelect,
}: {
  readonly weapon: WeaponDef
  readonly selected: boolean
  readonly onSelect: () => void
}) {
  return (
    <button
      className={`gear ${selected ? 'is-on' : ''}`}
      onClick={onSelect}
      aria-pressed={selected}
      title={`Concedida por: ${grantedBy(weapon.kind).join(', ')}`}
    >
      <span className="gear-top">
        <span className="gear-name">{weapon.name}</span>
        <span className="gear-roll">{weapon.roll}%</span>
      </span>

      <span className="gear-stats">
        Mov {weapon.move} · alc {weapon.range}
        {weapon.range > 1 ? ' (reta)' : ''} · {DAMAGE_LABEL[weapon.damageKind]}
      </span>

      {weapon.stats ? (
        <span className="gear-mods">
          {Object.entries(weapon.stats).map(([stat, value]) => (
            <span key={stat} className={Number(value) < 0 ? 'neg' : 'pos'}>
              {Number(value) > 0 ? '+' : ''}
              {value} {stat.toUpperCase()}
            </span>
          ))}
        </span>
      ) : null}

      <span className="gear-from">{grantedBy(weapon.kind).join(' · ')}</span>
    </button>
  )
}
