import { lazy, Suspense, useEffect, useState, useRef, type CSSProperties } from 'react'
import {
  Swords,
  Users,
  ScrollText,
  Layers,
  Trophy,
  BookOpen,
  FastForward,
  Wallet,
  ChevronRight,
  ChevronsRight,
  RotateCcw,
  Undo2,
  MousePointer2,
  Gamepad2,
  Zap,
  X,
  Bot,
  UserRound,
  Crosshair,
  Link,
  LoaderCircle,
  Check,
} from 'lucide-react'
import {
  area,
  bio,
  cost,
  effects,
  friendly,
  hp,
  health,
  traits,
  unit,
  opponents,
  moves,
  names,
  role,
  type Engine,
  type Board,
  type Move,
} from './game'
import { Fighter, IconArt, Portrait, Role, Versus } from './art'
import type { Session, Player } from './devnet'
import { DEVNET_PROGRAM_ID } from './config'
import { MusicButton, useAudio } from './music'
import { Guide, coachStep } from './Guide'
import { Combat, Celebration, useReplay } from './Combat'
import { framesFor } from './replay'
import './experience.css'
import { Draft, Rewards } from './Draft'
import { award, equip, frames, level, loadProfile, saveProfile, type Loot } from './progress'
import './v2.css'

import type { Cup } from './prizes'
const Club = lazy(() => import('./Club'))
type Panel =
  | 'Cards'
  | 'Cups'
  | 'Rewards'
  | 'Arena radio'
  | 'Heroes'
  | 'Battle log'
  | 'How to play'
  | 'Devnet'
  | 'New battle'
  | 'Result'
  | 'Hero'
const nav = [
  ['Arena', Swords],
  ['Heroes', Users],
  ['Battle log', ScrollText],
] as const
const lobbyNav = [
  ['Arena', Swords],
  ['Cards', Layers],
  ['Cups', Trophy],
] as const
const squad = (s: number) => [3 * s, 3 * s + 1, 3 * s + 2]
const describe = (board: Board, [slot, k, t]: Move) => {
  const i = unit(board, slot)
  return (
    names[i] +
    ' used ' +
    moves[i][k] +
    ' → ' +
    (area(i, k) ? (friendly(i, k) ? 'all allies' : 'all enemies') : names[unit(board, t)])
  )
}
export default function App({ game }: { game: Engine }) {
  const [profile, setProfile] = useState(loadProfile)
  const [saved, setSaved] = useState(true)
  const [loot, setLoot] = useState<Loot>()
  const [lobby, setLobby] = useState(true)
  const [rookie, setRookie] = useState(true)
  const [fast, setFast] = useState(true)
  const [cup, setCup] = useState<Cup>()
  const [matchInfo, setMatchInfo] = useState<Session['state']>()
  const autoRoll = useRef('')
  useEffect(() => {
    setSaved(saveProfile(profile))
  }, [profile])
  function newBoard() {
    return game.roll(game.draft([...profile.team, ...opponents(profile.team)], rookie))
  }
  const [board, setBoard] = useState<Board>(newBoard)
  const [hero, setHero] = useState(0),
    [skill, setSkill] = useState<number | null>(null),
    [queue, setQueue] = useState<Move[]>([])
  const [panel, setPanel] = useState<Panel | null>(null),
    [view, setView] = useState(0)
  const music = useAudio()
  const { ping } = music
  const replay = useReplay(ping)
  const { frame, impact } = replay
  const [coach, setCoach] = useState(false)
  const [log, setLog] = useState<string[]>([]),
    [deltas, setDeltas] = useState<number[]>([])
  const [requestStatus, setBusy] = useState(''),
    [warning, setWarning] = useState('')
  const [player, setPlayer] = useState<Player>(),
    [session, setSession] = useState<Session>()
  const [pending, setPending] = useState(false),
    [settled, setSettled] = useState(false)
  const [address, setAddress] = useState(''),
    [program, setProgram] = useState(import.meta.env.VITE_PROGRAM_ID?.trim() || DEVNET_PROGRAM_ID)
  const [mode, setMode] = useState<'CPU' | 'Invite' | 'Resume'>('CPU'),
    [guest, setGuest] = useState('')
  const [copied, setCopied] = useState(false)
  const lastMatch = useRef('')
  const dialog = useRef<HTMLDialogElement>(null)
  const side = session?.state.side ?? 0,
    bot = session?.state.bot ?? true
  const skillText = (id: number, k: number) => {
    const base = effects[role[id]][k]
    if (!lobby && !board[49]) return base
    if (id === 0 && k === 0) return 'Deal 22 damage.'
    if (id === 9 && k === 1) return 'Deal 40 damage.'
    return base
  }
  const busy = frame ? 'Resolving' : requestStatus
  const shown = frame ? (impact ? frame.after : frame.before) : board
  const turn = board[18],
    energy = board[20],
    winner = board[21]
  const left = energy - queue.reduce((n, [, k]) => n + cost[k], 0)
  const playable = !lobby && !busy && !winner && board[19] === side && energy > 0
  const used = (i: number) => queue.find((m) => m[0] === i)
  const waitingGuest = !!session && !winner && !matchInfo?.ready
  const needsGrant = !!session && !session.manual && !session.active() && !winner
  const needed = !waitingGuest && !busy && !!session && !winner && !energy && !pending && side === 0
  const canTarget = (t: number) =>
    playable && skill !== null && !!game.preview(board, [...queue, [hero, skill, t]])
  const mine = squad(side),
    theirs = squad(1 - side)
  const fighter = unit(board, hero)
  const free = mine.filter((i) => board[i] && !used(i)).length
  const lesson =
    coach && playable ? coachStep(fighter, skill, queue, left, !disabledSkill(0), free) : null
  const displayedHero = unit(board, frame?.move[0] ?? hero)
  const queued = queue.length ? (game.preview(board, queue) ?? board) : board
  const displayedEnergy = frame ? frame.energy - (impact ? cost[frame.move[1]] : 0) : left
  function teach() {
    if (lobby) practice()
    setPanel(null)
    setCoach(true)
  }
  function clear() {
    setCoach(false)
    setSkill(null)
    setQueue([])
    setWarning('')
  }
  function practice() {
    clear()
    setSession(undefined)
    setCup(undefined)
    setMatchInfo(undefined)
    setLoot(undefined)
    autoRoll.current = ''
    setLobby(false)
    music.unlock()
    setBoard(newBoard())
    setHero(0)
    setDeltas([])
    setLog([])
    setPending(false)
    setSettled(false)
    setPanel(null)
    ping()
  }
  function home() {
    clear()
    setSession(undefined)
    setCup(undefined)
    setMatchInfo(undefined)
    setLog([])
    setPanel(null)
    setLobby(true)
  }
  function inspect(i: number) {
    setView(i)
    setPanel('Hero')
  }
  function pick(i: number) {
    if (skill !== null && canTarget(i)) {
      const q: Move[] = [...queue, [hero, skill, i]]
      setQueue(q)
      setSkill(null)
      ping(630)
      const next = mine.find((j) => board[j] && !q.some((m) => m[0] === j))
      if (next !== undefined) setHero(next)
    } else if (skill !== null) {
      setSkill(null)
      if (!mine.includes(i) || used(i)) return
      setHero(i)
    } else if (playable && mine.includes(i)) {
      if (used(i)) {
        // Also discard later moves, which may depend on this one.
        setQueue(
          queue.slice(
            0,
            queue.findIndex((m) => m[0] === i),
          ),
        )
      }
      setHero(i)
      ping()
    } else {
      inspect(unit(board, i))
    }
  }
  function disabledSkill(k: number) {
    return (
      !playable ||
      !!used(hero) ||
      left < cost[k] ||
      (k === 3 && !!board[hero + 12]) ||
      ![0, 1, 2, 3, 4, 5].some((t) => game.preview(board, [...queue, [hero, k, t]]))
    )
  }
  function choose(k: number) {
    if (disabledSkill(k)) return
    music.unlock()
    setSkill(skill === k ? null : k)
    ping(490)
  }
  function undo() {
    if (!queue.length || !playable) return
    setHero(queue.at(-1)![0])
    setQueue(queue.slice(0, -1))
    setSkill(null)
    ping(260)
  }
  function record(round: number, m: Move[]) {
    setLog((old) =>
      m
        .map((move) => 'R' + round + ' · ' + describe(board, move))
        .reverse()
        .concat(old),
    )
  }
  function show(next: Board, reward = true) {
    const plan = framesFor(game, board, next)
    if (plan.length)
      record(
        turn,
        plan.map((f) => f.move),
      )
    setBoard(next)
    setDeltas([])
    setHero(squad(side).find((i) => next[i]) ?? side * 3)
    replay.start(plan, (animated) => {
      if (!animated) {
        setDeltas(hp.map((_, i) => next[i] - board[i]))
      }
      if (next[21]) {
        if (reward && !board[21]) {
          const result = award(
            profile,
            mine.map((slot) => unit(next, slot)),
            next[21] === side + 1,
            session?.address ?? '',
          )
          setProfile(result.profile)
          setLoot(result.loot)
        }
        setPanel('Result')
        ping(next[21] === 3 ? 520 : next[21] === side + 1 ? 'victory' : 'defeat')
      }
    })
  }
  async function request(text: string, fn: () => Promise<void>) {
    setBusy(text)
    setWarning('')
    try {
      await fn()
    } catch (e) {
      setWarning(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy('')
    }
  }
  function synchronise(s: Session['state']) {
    setMatchInfo(s)
    const b = s.board
    setPending(s.pending)
    setSettled(s.settled)
    setWarning((w) => (w.startsWith('Rollup sync') ? '' : w))
    if (board.every((x, i) => x === b[i])) return
    clear()
    show(b)
  }
  useEffect(() => {
    if (!session || settled || busy) return
    let cancelled = false
    let timer: number
    async function poll() {
      try {
        const state = await session!.read()
        if (!cancelled && state) synchronise(state)
      } catch {
        if (!cancelled) setWarning('Rollup sync failed. Retrying…')
      }
      if (!cancelled) timer = window.setTimeout(poll, 1800)
    }
    timer = window.setTimeout(poll, 800)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [session, busy, board, settled])
  useEffect(() => {
    if (panel) dialog.current?.showModal()
    else dialog.current?.close()
  }, [panel])
  useEffect(() => {
    if (!deltas.length) return
    const t = setTimeout(() => setDeltas([]), 1050)
    return () => clearTimeout(t)
  }, [deltas])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (lobby || e.metaKey || e.altKey || e.ctrlKey || panel || busy) return
      if (e.key === 'Escape') setSkill(null)
      if (/^[1-4]$/.test(e.key)) choose(+e.key - 1)
      if (e.key === 'Backspace') undo()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function grant(join: boolean, enable: boolean) {
    if (!session) return
    void request('Confirm in wallet', async () => {
      const state = await session.authorize(join, enable)
      if (state) synchronise(state)
      autoRoll.current = ''
      setPanel(null)
    })
  }
  useEffect(() => {
    if (!needed || !session?.active() || autoRoll.current === session.address) return
    autoRoll.current = session.address
    commit()
  }, [needed, session, matchInfo])
  function commit() {
    if (waitingGuest || needsGrant) {
      open('Devnet')
      return
    }
    if (needed && session) {
      void request('Requesting VRF', async () => {
        await session.roll()
        setPending(true)
      })
      return
    }
    if (!queue.length || !playable) return
    const next = game.preview(board, queue)
    if (!next) return
    ping(200)
    if (session) {
      void request(session.active() ? 'Sending turn' : 'Confirm in wallet', async () => {
        await session.play(turn, queue)
        clear()
        const state = await session.read()
        if (state) synchronise(state)
      })
      return
    }
    clear()
    if (next[21]) {
      show(next)
      return
    }
    const result = game.bot(next)
    show(result[21] ? result : game.roll(result))
  }
  function connect() {
    void request('Connecting', async () => setPlayer(await (await import('./devnet')).connect()))
  }
  function start(tournament?: Cup, resumeRun = '') {
    void request('Opening match', async () => {
      const { openMatch } = await import('./devnet')
      const match = await openMatch(
        player!,
        program.trim(),
        !tournament && mode === 'Invite' ? guest.trim() : '',
        tournament ? resumeRun : mode === 'Resume' ? address.trim() : '',
        (a) => {
          lastMatch.current = a
          setAddress(a)
        },
        [...profile.team, ...(tournament ? [3, 4, 5] : opponents(profile.team))],
        fast,
        tournament,
      )
      clear()
      setLog([])
      setDeltas([])
      autoRoll.current = ''
      setLobby(false)
      setLoot(undefined)
      setCopied(false)
      setCup(tournament)
      setSession(match)
      setMatchInfo(match.state)
      setAddress(match.address)
      setSettled(match.state.settled)
      setPending(match.state.pending)
      setBoard(match.state.board)
      setHero(squad(match.state.side).find((i) => match.state.board[i]) ?? 3 * match.state.side)
      setPanel(
        match.state.board[21]
          ? 'Result'
          : !match.state.ready || (!match.manual && !match.active())
            ? 'Devnet'
            : null,
      )
    })
  }
  function settle() {
    if (!session) return
    void request('Committing to devnet', async () => {
      const result = await session.settle(!winner)
      setSettled(true)
      show(result.board, false)
    })
  }
  function open(p: Panel) {
    setWarning('')
    setPanel(p)
    ping()
  }
  const result = winner === 3 ? 'Draw!' : winner === side + 1 ? 'Victory!' : 'Defeat!'
  const title = waitingGuest
    ? 'Invite'
    : frame
      ? mine.includes(frame.move[0])
        ? 'Your move'
        : bot
          ? 'Bot move'
          : 'Rival move'
      : winner
        ? result
        : busy ||
          (!energy
            ? pending
              ? 'Rolling energy'
              : needed
                ? 'Roll energy'
                : 'Waiting'
            : playable
              ? 'Your turn'
              : 'Rival’s turn')
  const tip = waitingGuest
    ? side === 0
      ? 'Share your match address with your rival.'
      : 'Lock your squad to join the battle.'
    : needsGrant
      ? 'Renew your session or switch to wallet signing in Match details.'
      : frame
        ? describe(board, frame.move)
        : winner
          ? 'Battle complete'
          : busy
            ? busy + '…'
            : !energy
              ? pending
                ? 'Waiting for MagicBlock VRF…'
                : needed
                  ? 'Request the first energy roll'
                  : 'Waiting for the host to roll'
              : !playable
                ? 'Waiting for your opponent…'
                : skill !== null
                  ? skillText(fighter, skill) +
                    ' ' +
                    (friendly(fighter, skill) ? 'Select an ally.' : 'Select an enemy.')
                  : !left || mine.every((i) => !board[i] || used(i))
                    ? 'Ready! End your turn to resolve your moves.'
                    : queue.length
                      ? 'Choose another ability or end your turn'
                      : 'Select an ability, then choose a target'
  function team(ally: boolean) {
    return (
      <div className={'team ' + (ally ? 'home' : 'away')}>
        <div className="teamHead">
          {ally ? <UserRound fill="currentColor" /> : bot ? <Bot /> : <UserRound />}
          {ally ? 'Your squad' : bot ? 'Bot squad' : 'Rival squad'}
          <span />
        </div>
        {(ally ? mine : theirs).map((i) => {
          const m = used(i)
          const id = unit(board, i)
          const preview =
            playable && skill !== null ? game.preview(board, [...queue, [hero, skill, i]]) : null
          const change = preview ? preview[i] + preview[i + 6] - (queued[i] + queued[i + 6]) : 0
          const forecast = preview
            ? !preview[i]
              ? 'K.O.'
              : change === 0
                ? 'Full'
                : (change > 0 ? '+' : '') + change
            : undefined
          return (
            <Fighter
              key={i}
              i={id}
              slot={i}
              forecast={forecast}
              health={shown[i]}
              casting={frame?.move[0] === i}
              armorDelta={frame && impact ? frame.after[i + 6] - frame.before[i + 6] : 0}
              armor={shown[i + 6]}
              ally={ally}
              active={playable && hero === i && !m}
              target={canTarget(i)}
              delta={frame && impact ? frame.after[i] - frame.before[i] : (deltas[i] ?? 0)}
              order={m ? moves[id][m[1]] : ''}
              press={() => pick(i)}
            />
          )
        })}
      </div>
    )
  }
  function details(i: number) {
    return (
      <>
        <div className="profile">
          <Portrait i={i} />
          <div>
            <h3>{names[i]}</h3>
            <Role i={i} /> · {health[i]} HP<p>{bio[i]}</p>
          </div>
        </div>
        {lobby || board[49] === 1 || board[49] === 2 ? (
          <p className="passive">Trait · {traits[i]}</p>
        ) : null}
        {moves[i].map((m, k) => (
          <div className="detail" key={k}>
            <IconArt i={i} k={k} />
            <div>
              <b>
                {m} <Zap size={14} fill="gold" />
                {cost[k]}
              </b>
              <br />
              {skillText(i, k)} {k === 3 ? 'Cooldown of one turn.' : ''}
            </div>
          </div>
        ))}
      </>
    )
  }
  function network() {
    if (session)
      return (
        <>
          <p>MagicBlock Ephemeral Rollup · Solana devnet</p>
          {cup && (
            <p>
              Free entry · Commit and post before {new Date(cup.ends).toLocaleString()}. Cup{' '}
              {cup.address.slice(0, 7)}…
            </p>
          )}
          <p>Match address for your opponent or to resume</p>
          <code>{session.address}</code>
          <button
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(session.address)
                setCopied(true)
              } catch {
                setWarning('Select the match address above to copy it.')
              }
            }}
          >
            {copied ? 'Address copied' : 'Copy match address'}
          </button>
          {matchInfo?.v2 && !winner && (
            <>
              <p>
                Sessions last 30 minutes and can only roll energy and play turns here. Closing this
                tab clears the key.
              </p>
              {waitingGuest && side === 0 && (
                <p>Waiting for your rival to join with their lineup.</p>
              )}
              {waitingGuest && side === 1 ? (
                <>
                  <p>{profile.team.map((i) => names[i]).join(' · ')}</p>
                  <button className="primary" disabled={!!busy} onClick={() => grant(true, fast)}>
                    Join with squad
                  </button>
                </>
              ) : (
                <>
                  <p>
                    {session.active()
                      ? 'Session active until ' +
                        new Date(matchInfo.expires * 1000).toLocaleTimeString()
                      : session.manual
                        ? 'Wallet signs each turn.'
                        : 'Session expired or unavailable.'}
                  </p>
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={() => grant(false, true)}
                  >
                    {session.active() ? 'Replace key' : 'Enable session'}
                  </button>
                  {(matchInfo.expires > 0 || !session.manual) && (
                    <button
                      className="secondary"
                      disabled={!!busy}
                      onClick={() => grant(false, false)}
                    >
                      Revoke and use wallet
                    </button>
                  )}
                </>
              )}
            </>
          )}
          {!matchInfo?.v2 && <p>Legacy match · Wallet signatures required.</p>}
          <p>
            {settled
              ? 'Confirmed on devnet.'
              : pending
                ? 'VRF requested.'
                : energy
                  ? 'VRF energy · ' + energy
                  : 'Waiting for the opening roll.'}
          </p>
          {!settled && (
            <button className="secondary" disabled={!!busy} onClick={settle}>
              {winner ? 'Commit result' : 'Forfeit & commit'}
            </button>
          )}
          <button className="secondary" disabled={!!busy} onClick={home}>
            Return to squad picker
          </button>
        </>
      )
    return (
      <>
        <p>
          Play on Solana devnet using MagicBlock Ephemeral Rollups and VRF. Practice uses local
          randomness and needs no wallet. Only sign for a program ID you trust.
        </p>
        {!player ? (
          <button disabled={!!busy} className="primary" onClick={connect}>
            <Wallet /> Connect wallet
          </button>
        ) : (
          <>
            <code>{player.key.toBase58()}</code>
            <label>
              Deployed devnet program ID
              <input
                value={program}
                placeholder="Game program public key"
                onChange={(e) => setProgram(e.target.value)}
              />
            </label>
            {/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(program.trim()) && (
              <a
                href={`https://explorer.solana.com/address/${program.trim()}?cluster=devnet`}
                target="_blank"
                rel="noopener noreferrer"
              >
                View program on Solana Explorer
              </a>
            )}
            <div className="modes">
              {(['CPU', 'Invite', 'Resume'] as const).map((m) => (
                <button key={m} className={mode === m ? 'selected' : ''} onClick={() => setMode(m)}>
                  {m}
                </button>
              ))}
            </div>
            {mode === 'Invite' && (
              <label>
                Opponent wallet
                <input value={guest} onChange={(e) => setGuest(e.target.value)} />
              </label>
            )}
            {mode === 'Resume' && (
              <label>
                Match address
                <input value={address} onChange={(e) => setAddress(e.target.value)} />
              </label>
            )}
            <p>Squad · {profile.team.map((i) => names[i]).join(' · ')}</p>
            <label className="sessionOption">
              <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />{' '}
              Enable a 30-minute session
            </label>
            <p>
              {fast
                ? 'Approve rolls and turns for this match only. The key stays in this tab. After a reload you can renew with your wallet.'
                : 'Your wallet signs each roll and turn.'}{' '}
              Settlement and forfeits always require your wallet.
            </p>
            {mode !== 'Resume' && (
              <p>
                Use test SOL for rent and fees. Cards and cups require the V3 program.{' '}
                {mode === 'Invite' ? 'Share the match address from this menu after creation.' : ''}
              </p>
            )}
            <button
              className="primary"
              disabled={
                !!busy ||
                !program.trim() ||
                (mode === 'Invite' && !guest.trim()) ||
                (mode === 'Resume' && !address.trim())
              }
              onClick={() => start()}
            >
              {mode === 'Resume' ? 'Open match' : 'Create match'}
            </button>
            {lastMatch.current && <code>Last attempted address · {lastMatch.current}</code>}
            <button className="secondary" onClick={() => setPlayer(undefined)} disabled={!!busy}>
              Forget wallet
            </button>
          </>
        )}
      </>
    )
  }
  return (
    <div className="app" style={{ '--squad': frames[profile.frame].color } as CSSProperties}>
      {music.player}
      <header>
        <div className="top">
          <div className="logo" aria-label="Magic Area">
            <img src="/bolt.svg" alt="" />
            <span>
              Magic <em>Area</em>
            </span>
          </div>
          <nav>
            {(lobby ? lobbyNav : nav).map(([name, Icon]) => (
              <button
                key={name}
                className={(panel ?? 'Arena') === name ? 'current' : ''}
                onClick={() => (name === 'Arena' ? setPanel(null) : open(name))}
              >
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="tools">
            <button
              className="help"
              aria-label="How to play"
              title="How to play"
              onClick={() => open('How to play')}
            >
              <BookOpen />
              <span>Guide</span>
            </button>
            <MusicButton playing={music.playing} open={() => open('Arena radio')} />
            <button
              aria-label={music.effectLabel}
              title={music.effectLabel}
              onClick={music.toggleEffects}
            >
              {music.effectIcon}
            </button>
            <button className="wallet" onClick={() => open('Devnet')}>
              <Wallet />
              <span>
                {player
                  ? player.key.toBase58().slice(0, 4) + '…' + player.key.toBase58().slice(-4)
                  : 'Connect wallet'}
              </span>
            </button>
          </div>
        </div>
      </header>
      {lobby ? (
        <Draft
          profile={profile}
          select={(team) => {
            setProfile({ ...profile, team })
            ping()
          }}
          play={practice}
          inspect={inspect}
          rookie={rookie}
          difficulty={setRookie}
          rewards={() => open('Rewards')}
          heroes={() => open('Heroes')}
        />
      ) : (
        <>
          <main onClickCapture={music.unlock}>
            <div className={'board ' + (frame ? 'inMotion' : '')}>
              {frame && <Combat key={replay.remaining} frame={frame} />}
              {team(true)}
              <div className="mid">
                <div className="turn" key={shown[18]}>
                  <div>
                    <span />
                    Round {String(shown[18]).padStart(2, '0')}
                    <span />
                  </div>
                  <strong>{title}</strong>
                </div>
                <Versus />
                <button className="mode" onClick={() => open('Devnet')}>
                  {session ? <Link /> : <Gamepad2 />}
                  {session
                    ? session.active()
                      ? 'Session'
                      : 'Devnet'
                    : rookie
                      ? 'Rookie'
                      : 'Rival'}
                </button>
              </div>
              {team(false)}
            </div>
            {lesson ? (
              <div className="hint coaching" aria-live="polite">
                <b>
                  <lesson.icon size={16} />
                  {lesson.label}
                </b>
                <span>{lesson.text}</span>
                <button
                  aria-label="Exit tutorial"
                  title="Exit tutorial"
                  onClick={() => setCoach(false)}
                >
                  <X size={16} />
                </button>
              </div>
            ) : (
              <div className="hint" aria-live="polite">
                {busy ? (
                  <LoaderCircle className="spinner" />
                ) : skill === null ? (
                  <MousePointer2 fill="currentColor" />
                ) : (
                  <Crosshair />
                )}
                {tip}
                {skill !== null && (
                  <button onClick={() => setSkill(null)} aria-label="Cancel ability">
                    <X size={16} />
                  </button>
                )}
                {!session && turn === 1 && playable && !queue.length && skill === null && (
                  <button className="teach" onClick={teach}>
                    <BookOpen size={15} />
                    Tutorial
                  </button>
                )}
              </div>
            )}
            {!panel && warning && <p className="error">{warning}</p>}
          </main>
          <footer onClickCapture={music.unlock}>
            <div className="tray">
              <div className="meter">
                <div className="energy">
                  <Zap fill="currentColor" />
                  Energy{' '}
                  <b>
                    {displayedEnergy}
                    <small>/5</small>
                  </b>
                </div>
                <div className="pips">
                  {[0, 1, 2, 3, 4].map((j) => (
                    <span key={j} className={j < displayedEnergy ? 'full' : ''} />
                  ))}
                </div>
                <div className="under">
                  {frame ? names[displayedHero] : queue.length + ' / 3 moves queued'}
                </div>
              </div>
              <div className={'skills' + (lesson || frame ? ' hideTips' : '')}>
                {moves[displayedHero].map((m, k) => {
                  const cooldown = k === 3 && !!shown[(frame?.move[0] ?? hero) + 12]
                  const disabled = disabledSkill(k)
                  return (
                    <button
                      key={k}
                      className={
                        'skill ' +
                        (k === (frame ? frame.move[1] : skill) ? 'chosen' : '') +
                        (lesson?.suggest === k ? ' suggested' : '')
                      }
                      aria-label={m + ' · ' + cost[k] + ' energy'}
                      aria-pressed={k === skill}
                      aria-disabled={disabled}
                      onClick={() => !disabled && choose(k)}
                    >
                      <span className="iconWrap">
                        <IconArt i={displayedHero} k={k} />
                        <span className="price">
                          <Zap fill="currentColor" />
                          {cost[k]}
                        </span>
                      </span>
                      <span className="skillName">{m}</span>
                      <span className="tooltip">
                        <b>
                          {names[displayedHero]} · {m}
                        </b>
                        {skillText(displayedHero, k)}
                        {cooldown ? ' On cooldown.' : k === 3 ? ' One turn cooldown.' : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
              <div className="end">
                {frame ? (
                  <button className="primary" onClick={replay.skip}>
                    Skip
                    <FastForward />
                  </button>
                ) : (
                  <button
                    className={'primary' + (lesson?.end ? ' suggested' : '')}
                    onClick={() => (winner ? open('Result') : commit())}
                    disabled={
                      (!waitingGuest &&
                        !needsGrant &&
                        !winner &&
                        !needed &&
                        (!queue.length || !playable)) ||
                      !!busy
                    }
                  >
                    {waitingGuest || needsGrant
                      ? 'Match'
                      : winner
                        ? 'Results'
                        : needed
                          ? 'Roll energy'
                          : 'End turn'}
                    <ChevronsRight strokeWidth={3.5} />
                  </button>
                )}
                {queue.length ? (
                  <button className="under undo" onClick={undo} disabled={!!busy}>
                    <Undo2 /> Undo move
                  </button>
                ) : (
                  <button
                    className="under"
                    disabled={!!busy}
                    onClick={() => open(session ? 'Devnet' : 'New battle')}
                  >
                    <RotateCcw />
                    {session ? 'Match details' : 'New battle'}
                  </button>
                )}
              </div>
            </div>
          </footer>
        </>
      )}
      <dialog
        ref={dialog}
        className={panel === 'Cards' || panel === 'Cups' ? 'clubDialog' : ''}
        onCancel={() => setPanel(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setPanel(null)
        }}
      >
        <section key={panel}>
          {panel === 'Result' && winner === side + 1 && <Celebration />}
          <button className="close" aria-label="Close" onClick={() => setPanel(null)}>
            <X />
          </button>
          <h2>
            {panel === 'Result'
              ? result
              : panel === 'Devnet'
                ? 'Solana devnet'
                : panel === 'Hero'
                  ? 'Hero intel'
                  : panel}
          </h2>
          {(panel === 'Cards' || panel === 'Cups') && (
            <Suspense fallback={<p>Opening {panel}…</p>}>
              <Club
                tab={panel}
                program={program.trim()}
                player={player}
                connect={connect}
                busy={!!busy}
                team={profile.team}
                fast={fast}
                setFast={setFast}
                play={start}
                match={session?.address}
                cup={cup}
              />
            </Suspense>
          )}
          {panel === 'How to play' && (
            <Guide
              canCoach={lobby || (!session && playable)}
              onCoach={teach}
              onWallet={() => open('Devnet')}
            />
          )}
          {panel === 'Rewards' && (
            <Rewards p={profile} saved={saved} choose={(i) => setProfile(equip(profile, i))} />
          )}
          {panel === 'Arena radio' && music.controls}
          {panel === 'Heroes' && (
            <div className="gallery">
              {names.map((n, i) => (
                <button
                  key={i}
                  onClick={() => {
                    setView(i)
                    setPanel('Hero')
                  }}
                >
                  <Portrait i={i} />
                  <strong>{n}</strong>
                  <Role i={i} />
                  {profile.mastery[i] >= 5 && <span>★ Veteran</span>}
                </button>
              ))}
            </div>
          )}
          {panel === 'Hero' && (
            <>
              {details(view)}
              <button className="secondary" onClick={() => setPanel('Heroes')}>
                All heroes <ChevronRight />
              </button>
            </>
          )}
          {panel === 'Battle log' && (
            <>
              {queue.length > 0 && (
                <>
                  <h3>Queued</h3>
                  {queue.map((m, i) => (
                    <p key={i}>
                      <Check size={14} />
                      {describe(board, m)}
                    </p>
                  ))}
                </>
              )}
              <h3>Recent moves</h3>
              {!log.length && <p>No moves resolved yet. End a turn to see the action here.</p>}
              {log.map((line, i) => (
                <div className="log" key={i}>
                  {line}
                </div>
              ))}
            </>
          )}
          {panel === 'Devnet' && network()}
          {panel === 'New battle' && (
            <>
              <button className="secondary" onClick={home}>
                Change squad
              </button>
              <p>Restart this practice battle with full squads and a fresh energy roll?</p>
              <button className="primary" onClick={practice}>
                Restart battle
              </button>
            </>
          )}
          {panel === 'Result' && (
            <>
              <h3>
                Round {turn} ·{' '}
                {session ? (session.active() ? 'Session' : 'Devnet') : rookie ? 'Rookie' : 'Rival'}
              </h3>
              <p>
                {winner === side + 1
                  ? 'Your squad takes the rooftop!'
                  : winner === 3
                    ? 'Both squads fought to a standstill.'
                    : 'Your squad needs a rematch.'}
              </p>
              {loot && (
                <div className="loot">
                  <b>+{loot.xp} XP</b> <b>+{loot.stars} ★</b> {loot.levelUp ? 'Level up! ' : ''}Lv.{' '}
                  {level(profile.xp)}
                  <div className="xpBar">
                    <i style={{ width: (profile.xp % 100) + '%' }} />
                  </div>
                  {loot.daily && <small>Daily win bonus included · +15 ★</small>}
                </div>
              )}
              {session && !settled ? (
                <button disabled={!!busy} className="primary" onClick={settle}>
                  Commit result
                </button>
              ) : (
                <>
                  {settled && <p>Result confirmed on devnet.</p>}
                  {settled && winner === side + 1 && session?.state.v2 && (
                    <>
                      {cup && (
                        <button className="primary" onClick={() => open('Cups')}>
                          <Trophy /> Post cup score
                        </button>
                      )}
                      <button className="secondary" onClick={() => open('Cards')}>
                        <Layers /> Claim hero card
                      </button>
                    </>
                  )}
                  <button className="primary" onClick={practice}>
                    {session ? 'Back to practice' : 'Play again'}
                  </button>
                </>
              )}
              {!session && rookie && winner === 1 && (
                <button
                  className="secondary"
                  onClick={() => {
                    setRookie(false)
                    home()
                  }}
                >
                  Try Rival difficulty
                </button>
              )}
              <button className="secondary" onClick={home} disabled={!!busy}>
                {session && !settled ? 'Leave without committing' : 'Change squad'}
              </button>
              <button className="secondary" onClick={() => open('Battle log')}>
                Battle log
              </button>
            </>
          )}
          {requestStatus && <p>{requestStatus}…</p>}
          {warning && <p className="error">{warning}</p>}
        </section>
      </dialog>
    </div>
  )
}
