import { useState } from 'react'
import {
  Star,
  Check,
  Shuffle,
  Trophy,
  ArrowRight,
  Swords,
  Medal,
  Sparkles,
  Info,
  ShieldCheck,
  Crosshair,
} from 'lucide-react'
import { Portrait, Role } from './art'
import { names, traits, health, role, starter } from './game'
import { frames, today, level, type Profile } from './progress'

export function Draft({
  profile,
  select,
  play,
  rookie,
  difficulty,
  inspect,
  rewards,
  heroes,
}: {
  profile: Profile
  select: (team: number[]) => void
  play: () => void
  rookie: boolean
  difficulty: (easy: boolean) => void
  inspect: (i: number) => void
  rewards: () => void
  heroes: () => void
}) {
  const [slot, setSlot] = useState(0)
  const [focus, setFocus] = useState(profile.team[0])
  const team = profile.team
  function choose(i: number) {
    const found = team.indexOf(i)
    setFocus(i)
    if (found >= 0) {
      setSlot(found)
      return
    }
    select(team.map((old, n) => (n === slot ? i : old)))
    setSlot((slot + 1) % 3)
  }
  function shuffle() {
    const next = [0, 1, 2].map((r) => {
      const pool = role.flatMap((x, i) => (x === r && i !== team[r] ? [i] : []))
      return pool[Math.floor(Math.random() * pool.length)]
    })
    select(next)
    setSlot(0)
    setFocus(next[0])
  }
  return (
    <main className="draft">
      <div className="draftWrap">
        <div className="draftHead">
          <div>
            <div className="eyebrow">
              <Swords /> 3v3 · Rooftop rumble
            </div>
            <h1>
              Pick your <em>squad</em>
            </h1>
          </div>
          <button className="profileBtn" onClick={rewards} aria-label="Player rewards">
            <Medal />
            <div>
              <strong>LV. {level(profile.xp)}</strong> {profile.xp % 100} / 100 XP
              <div className="xpBar">
                <i style={{ width: (profile.xp % 100) + '%' }} />
              </div>
            </div>
            <span>
              <Star fill="currentColor" /> {profile.stars}
            </span>
          </button>
        </div>
        <div className="draftBody">
          <div className="roster">
            {names.map((name, i) => {
              const n = team.indexOf(i)
              return (
                <button
                  key={name}
                  className={'pick' + (n >= 0 ? ' picked' : '') + (n === slot ? ' replacing' : '')}
                  onClick={() => choose(i)}
                  aria-pressed={n >= 0}
                  aria-label={'Pick ' + name}
                  title={traits[i]}
                >
                  <Portrait i={i} />
                  <b>{name}</b>
                  <span className={'mark r' + role[i]}>
                    {role[i] === 0 ? <Swords /> : role[i] === 1 ? <ShieldCheck /> : <Sparkles />}
                  </span>
                  {n >= 0 && (
                    <span className="number">
                      <Check />
                      {n + 1}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          <div className="lineup">
            <div className="lineHead">
              <h2>Your lineup</h2>
              <button title="Shuffle squad" aria-label="Shuffle squad" onClick={shuffle}>
                <Shuffle />
                Shuffle
              </button>
            </div>
            <div className="slots">
              {team.map((i, n) => (
                <button
                  key={n}
                  aria-label={'Slot ' + (n + 1) + ' ' + names[i]}
                  aria-pressed={slot === n}
                  onClick={() => choose(i)}
                >
                  <Portrait i={i} />
                  <b>{n + 1}</b>
                </button>
              ))}
            </div>
            <p className="replaceTip">Select a hero to replace slot {slot + 1}.</p>
            <button className="scout" onClick={() => inspect(focus)}>
              <span>
                <strong>{names[focus]}</strong> <Role i={focus} /> · {health[focus]} HP
              </span>
              <Info />
              <span>{traits[focus]}</span>
            </button>
            <div className="difficulty">
              <button aria-pressed={rookie} onClick={() => difficulty(true)}>
                <ShieldCheck /> Rookie
              </button>
              <button aria-pressed={!rookie} onClick={() => difficulty(false)}>
                <Crosshair /> Rival
              </button>
            </div>
            <button className="primary battleBtn" onClick={play}>
              Quick battle <ArrowRight />
            </button>
            <div className="guestNote">Practice vs CPU · No wallet needed</div>
          </div>
        </div>
        <div className="dailyStrip">
          <button onClick={rewards}>
            <Trophy /> {profile.daily === today() ? 'Daily win complete' : 'First win today'}{' '}
            <span>
              +15 <Star fill="currentColor" />
            </span>
          </button>
          <button onClick={heroes}>
            <Info size={16} />
            Hero intel
          </button>
          <button
            onClick={() => {
              select(starter)
              setSlot(0)
              setFocus(0)
            }}
          >
            Starter squad
          </button>
        </div>
      </div>
    </main>
  )
}

export function Rewards({
  p,
  choose,
  saved,
}: {
  p: Profile
  choose: (i: number) => void
  saved: boolean
}) {
  return (
    <div className="rewards">
      <h3>
        Level {level(p.xp)} · {p.stars} stars
      </h3>
      <div className="xpBar">
        <i style={{ width: (p.xp % 100) + '%' }} />
      </div>
      <p>
        {p.xp % 100} / 100 XP · {p.played} matches · {p.wins} wins
      </p>
      <p>
        Finish a match for 25 XP and 5 stars. Winners get 60 XP and 15 stars instead. The first win
        each UTC day earns 15 extra stars. {p.daily === today() ? 'Daily bonus collected!' : ''}
      </p>
      <h3>Squad frames</h3>
      {frames.map((f, i) => {
        const owned = p.owned.includes(i)
        return (
          <button
            key={i}
            className="frameBuy"
            disabled={i === p.frame || (!owned && p.stars < f.cost)}
            onClick={() => choose(i)}
          >
            <span style={{ color: f.color }}>
              <ShieldCheck /> {f.name}
            </span>
            {i === p.frame ? 'Equipped' : owned ? 'Equip' : 'Unlock · ' + f.cost + ' ★'}
          </button>
        )
      })}
      <h3>Hero mastery</h3>
      <p>Earn one mark per finished match with a hero. Five marks earn a veteran badge.</p>
      <div className="mastery">
        {names.map((name, i) => (
          <div key={i} title={name}>
            <Portrait i={i} />
            {p.mastery[i] >= 5 ? '★ ' : ''}
            {p.mastery[i]}
          </div>
        ))}
      </div>
      <p>
        {saved ? 'Saved in this browser.' : 'Storage unavailable. Progress lasts for this visit.'}{' '}
        Stars unlock cosmetics only and have no cash value.
      </p>
    </div>
  )
}
