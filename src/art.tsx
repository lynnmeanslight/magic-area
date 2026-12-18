import { role, roles, names, health as maxHP } from './game'
import {
  Swords,
  Shield,
  HeartPlus,
  Heart,
  ShieldCheck,
  Skull,
  Check,
  ChevronRight,
  Crosshair,
} from 'lucide-react'
export function Portrait({ i }: { i: number }) {
  return (
    <span
      className={'portrait' + (i >= 6 ? ' rookie' : '')}
      style={{ backgroundPosition: (i % 3) * 50 + '% ' + (i % 6 < 3 ? '0%' : '100%') }}
    />
  )
}
export function IconArt({ i, k }: { i: number; k: number }) {
  return (
    <span
      className="iconArt"
      style={{ backgroundPosition: (k * 100) / 3 + '% ' + role[i] * 50 + '%' }}
    />
  )
}
export function Role({ i }: { i: number }) {
  const Icon = [Swords, Shield, HeartPlus][role[i]]
  return (
    <span className={'role r' + role[i]}>
      <Icon size={15} strokeWidth={2.8} />
      {roles[role[i]]}
    </span>
  )
}
export function Fighter({
  i,
  slot,
  forecast,
  health,
  armor,
  ally,
  active,
  target,
  order,
  delta,
  casting,
  armorDelta,
  press,
}: {
  i: number
  slot: number
  forecast?: string
  health: number
  armor: number
  ally: boolean
  active: boolean
  target: boolean
  order: string
  delta: number
  casting: boolean
  armorDelta: number
  press: () => void
}) {
  return (
    <button
      className={
        'fighter ' +
        (ally ? 'ally ' : 'foe ') +
        (active ? 'active ' : '') +
        (target ? 'target ' : '') +
        (casting ? 'casting ' : '') +
        (delta < 0 || armorDelta < 0 ? 'struck ' : delta > 0 || armorDelta > 0 ? 'restored ' : '') +
        (health ? '' : 'ko ')
      }
      data-fighter={slot}
      disabled={!health}
      onClick={press}
      aria-pressed={active}
      aria-label={
        (target ? 'Target ' : '') +
        names[i] +
        ', ' +
        health +
        ' HP' +
        (order ? ', ' + order : '') +
        (forecast ? ', ' + forecast : '')
      }
    >
      <span className="frame">
        <span className="panel">
          <Portrait i={i} />
          <span className="stats">
            <span className="name">{names[i]}</span>
            <span className="sub">
              {order ? (
                <span className="order">
                  <Check size={14} strokeWidth={4} />
                  {order}
                </span>
              ) : (
                <Role i={i} />
              )}
              {armor > 0 && (
                <span className="armor">
                  <ShieldCheck size={14} />
                  {armor}
                </span>
              )}
            </span>
            <span className="bar">
              <span style={{ width: (health / maxHP[i]) * 100 + '%' }} />
              <b>
                <Heart size={13} fill="currentColor" />
                {health} / {maxHP[i]}
              </b>
            </span>
          </span>
        </span>
      </span>
      {forecast && <span className="forecast">{forecast}</span>}
      {active && (
        <span className="pointer">
          <ChevronRight size={32} strokeWidth={4} />
        </span>
      )}
      {target && (
        <span className="reticle">
          <Crosshair />
        </span>
      )}
      {!health && (
        <span className="dead">
          <Skull /> K.O.
        </span>
      )}
      {armorDelta !== 0 && (
        <span className="armorFx">
          <ShieldCheck size={20} /> {armorDelta > 0 ? '+' : ''}
          {armorDelta}
        </span>
      )}
      {delta !== 0 && (
        <span key={health} className={'damage ' + (delta > 0 ? 'positive' : '')}>
          {delta > 0 ? '+' : ''}
          {delta}
        </span>
      )}
    </button>
  )
}
export function Versus() {
  return (
    <div className="versus" aria-hidden="true">
      <svg viewBox="0 0 220 190">
        <path
          fill="#090716"
          stroke="#090716"
          strokeWidth="11"
          d="M15 46L82 70 67 12 105 59 137 4 136 57 208 26 153 82 198 86 153 106 195 141 128 118 129 171 98 133 64 186 73 127 14 161 51 113 2 110 57 93Z"
        />
        <path
          fill="#ff542c"
          d="M30 53L82 70 67 12 105 59 137 4 136 57 208 26 153 82 198 86 153 106 195 141 128 118 129 171 98 133 64 186 73 127 14 161 51 113 2 110 57 93Z"
        />
        <path
          fill="#ffd21e"
          d="M46 68L96 85 79 40 112 76 129 37 125 79 183 42 143 91 176 110 123 109 123 142 100 118 75 157 81 109 38 138 70 101 36 103 71 91Z"
        />
      </svg>
      <span>VS</span>
    </div>
  )
}
