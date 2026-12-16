import { useEffect, useState, useRef } from 'react'
import {
  Swords,
  Users,
  ScrollText,
  Volume2,
  VolumeX,
  Wallet,
  ChevronRight,
  ChevronsRight,
  RotateCcw,
  Undo2,
  MousePointer2,
  Gamepad2,
  CircleHelp,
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
  moves,
  names,
  orders,
  role,
  type Engine,
  type Board,
  type Move,
} from './game'
import { Fighter, IconArt, Portrait, Role, Versus } from './art'
import type { Session, Player } from './devnet'
import { DEVNET_PROGRAM_ID } from './config'

type Panel = 'Heroes' | 'Battle log' | 'How to play' | 'Devnet' | 'New battle' | 'Result' | 'Hero'
const nav = [
  ['Arena', Swords],
  ['Heroes', Users],
  ['Battle log', ScrollText],
] as const
const squad = (s: number) => [3 * s, 3 * s + 1, 3 * s + 2]
const describe = ([i, k, t]: Move) =>
  names[i] +
  ' used ' +
  moves[i][k] +
  ' → ' +
  (area(i, k) ? (friendly(i, k) ? 'all allies' : 'all enemies') : names[t])
let audio: AudioContext | undefined
function beep(freq: number) {
  try {
    audio ??= new AudioContext()
    const tone = audio.createOscillator(),
      volume = audio.createGain()
    tone.type = 'triangle'
    tone.frequency.value = freq
    tone.frequency.exponentialRampToValueAtTime(freq * 1.5, audio.currentTime + 0.09)
    volume.gain.setValueAtTime(0.12, audio.currentTime)
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.17)
    tone.connect(volume).connect(audio.destination)
    tone.start()
    tone.stop(audio.currentTime + 0.18)
  } catch {
    /* Audio is optional. */
  }
}
export default function App({ game }: { game: Engine }) {
  const [board, setBoard] = useState<Board>(() => game.roll(game.initial()))
  const [hero, setHero] = useState(0),
    [skill, setSkill] = useState<number | null>(null),
    [queue, setQueue] = useState<Move[]>([])
  const [panel, setPanel] = useState<Panel | null>(null),
    [view, setView] = useState(0)
  const [sound, setSound] = useState(true),
    [log, setLog] = useState<string[]>([]),
    [deltas, setDeltas] = useState<number[]>([])
  const [busy, setBusy] = useState(''),
    [warning, setWarning] = useState('')
  const [player, setPlayer] = useState<Player>(),
    [session, setSession] = useState<Session>()
  const [pending, setPending] = useState(false),
    [settled, setSettled] = useState(false)
  const [address, setAddress] = useState(''),
    [program, setProgram] = useState(import.meta.env.VITE_PROGRAM_ID?.trim() || DEVNET_PROGRAM_ID)
  const [mode, setMode] = useState<'CPU' | 'Invite' | 'Resume'>('CPU'),
    [guest, setGuest] = useState('')
  const lastMatch = useRef('')
  const dialog = useRef<HTMLDialogElement>(null)
  const side = session?.state.side ?? 0,
    bot = session?.state.bot ?? true
  const turn = board[18],
    energy = board[20],
    winner = board[21]
  const left = energy - queue.reduce((n, [, k]) => n + cost[k], 0)
  const playable = !busy && !winner && board[19] === side && energy > 0
  const used = (i: number) => queue.find((m) => m[0] === i)
  const needed = !busy && !!session && !winner && !energy && !pending && side === 0
  const canTarget = (t: number) =>
    playable && skill !== null && !!game.preview(board, [...queue, [hero, skill, t]])
  const mine = squad(side),
    theirs = squad(1 - side)
  function ping(f = 370) {
    if (sound) beep(f)
  }
  function clear() {
    setSkill(null)
    setQueue([])
    setWarning('')
  }
  function practice() {
    clear()
    setSession(undefined)
    setBoard(game.roll(game.initial()))
    setHero(0)
    setDeltas([])
    setLog([])
    setPending(false)
    setSettled(false)
    setPanel(null)
    ping()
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
      setView(i)
      setPanel('Hero')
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
        .map((move) => 'R' + round + ' · ' + describe(move))
        .reverse()
        .concat(old),
    )
  }
  function show(next: Board, prev: Board, team = side) {
    setBoard(next)
    setDeltas(hp.map((_, i) => next[i] - prev[i]))
    setHero(squad(team).find((i) => next[i]) ?? team * 3)
    if (next[21]) {
      setPanel('Result')
      ping(880)
    }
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
    const b = s.board
    setPending(s.pending)
    setSettled(s.settled)
    setWarning((w) => (w.startsWith('Rollup sync') ? '' : w))
    if (board.every((x, i) => x === b[i])) return
    if (board[20]) {
      if (board[19] === 0) record(turn, orders(b, 0))
      if (b[18] > turn || (b[21] && b[19] === 1)) record(turn, orders(b, 1))
    }
    clear()
    show(b, board)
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
      if (e.metaKey || e.altKey || e.ctrlKey || panel || busy) return
      if (e.key === 'Escape') setSkill(null)
      if (/^[1-4]$/.test(e.key)) choose(+e.key - 1)
      if (e.key === 'Backspace') undo()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function commit() {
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
      void request('Signing turn', async () => {
        await session.play(turn, queue)
        clear()
        const state = await session.read()
        if (state) synchronise(state)
      })
      return
    }
    clear()
    record(turn, queue)
    show(next, board)
    if (next[21]) return
    setBusy('Bot thinking')
    setTimeout(() => {
      const result = game.bot(next)
      record(turn, orders(result, 1))
      ping(150)
      show(result[21] ? result : game.roll(result), next)
      setBusy('')
    }, 1100)
  }
  function connect() {
    void request('Connecting', async () => setPlayer(await (await import('./devnet')).connect()))
  }
  function start() {
    void request('Opening match', async () => {
      const { openMatch } = await import('./devnet')
      const match = await openMatch(
        player!,
        program.trim(),
        mode === 'Invite' ? guest.trim() : '',
        mode === 'Resume' ? address.trim() : '',
        (a) => {
          lastMatch.current = a
          setAddress(a)
        },
      )
      clear()
      setLog([])
      setDeltas([])
      setSession(match)
      setAddress(match.address)
      setSettled(match.state.settled)
      setPending(match.state.pending)
      setBoard(match.state.board)
      setHero(squad(match.state.side).find((i) => match.state.board[i]) ?? 3 * match.state.side)
      setPanel(match.state.board[21] ? 'Result' : null)
    })
  }
  function settle() {
    if (!session) return
    void request('Committing to devnet', async () => {
      const result = await session.settle(!winner)
      setSettled(true)
      show(result.board, board)
    })
  }
  function open(p: Panel) {
    setWarning('')
    setPanel(p)
    ping()
  }
  const result = winner === 3 ? 'Draw!' : winner === side + 1 ? 'Victory!' : 'Defeat!'
  const title = winner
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
  const tip = winner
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
            ? effects[role[hero]][skill] +
              ' ' +
              (friendly(hero, skill) ? 'Select an ally.' : 'Select an enemy.')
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
          return (
            <Fighter
              key={i}
              i={i}
              health={board[i]}
              armor={board[i + 6]}
              ally={ally}
              active={playable && hero === i && !m}
              target={canTarget(i)}
              delta={deltas[i] ?? 0}
              order={m ? moves[i][m[1]] : ''}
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
            <Role i={i} /> · {hp[i]} HP<p>{bio[i]}</p>
          </div>
        </div>
        {moves[i].map((m, k) => (
          <div className="detail" key={k}>
            <IconArt i={i} k={k} />
            <div>
              <b>
                {m} <Zap size={14} fill="gold" />
                {cost[k]}
              </b>
              <br />
              {effects[role[i]][k]} {k === 3 ? 'Cooldown of one turn.' : ''}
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
          <p>Match address for your opponent or to resume</p>
          <code>{session.address}</code>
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
          <button className="secondary" disabled={!!busy} onClick={practice}>
            Return to practice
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
            {mode !== 'Resume' && (
              <p>
                Use a devnet wallet with test SOL for rent and fees. Sign creation, then roll and
                sign each turn.{' '}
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
              onClick={start}
            >
              {mode === 'Resume' ? 'Join match' : 'Create match'}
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
    <div className="app">
      <header>
        <div className="top">
          <div className="logo" aria-label="Magic Area">
            <img src="/bolt.svg" alt="" />
            <span>
              Magic <em>Area</em>
            </span>
          </div>
          <nav>
            {nav.map(([name, Icon]) => (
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
              aria-label="How to play"
              title="How to play"
              onClick={() => open('How to play')}
            >
              <CircleHelp />
            </button>
            <button
              aria-label={sound ? 'Mute' : 'Enable sound'}
              onClick={() => {
                if (!sound) beep(400)
                setSound(!sound)
              }}
            >
              {sound ? <Volume2 /> : <VolumeX />}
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
      <main>
        <div className="board">
          {team(true)}
          <div className="mid">
            <div className="turn">
              <div>
                <span />
                Round {String(turn).padStart(2, '0')}
                <span />
              </div>
              <strong>{title}</strong>
            </div>
            <Versus />
            <button className="mode" onClick={() => open('Devnet')}>
              {session ? <Link /> : <Gamepad2 />}
              {session ? 'Devnet' : 'Practice'}
            </button>
          </div>
          {team(false)}
        </div>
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
        </div>
        {!panel && warning && <p className="error">{warning}</p>}
      </main>
      <footer>
        <div className="tray">
          <div className="meter">
            <div className="energy">
              <Zap fill="currentColor" />
              Energy{' '}
              <b>
                {left}
                <small>/5</small>
              </b>
            </div>
            <div className="pips">
              {[0, 1, 2, 3, 4].map((j) => (
                <span key={j} className={j < left ? 'full' : ''} />
              ))}
            </div>
            <div className="under">{queue.length} / 3 moves queued</div>
          </div>
          <div className="skills">
            {moves[hero].map((m, k) => {
              const cooldown = k === 3 && !!board[hero + 12]
              const disabled = disabledSkill(k)
              return (
                <button
                  key={k}
                  className={'skill ' + (k === skill ? 'chosen' : '')}
                  aria-label={m + ' · ' + cost[k] + ' energy'}
                  aria-pressed={k === skill}
                  aria-disabled={disabled}
                  onClick={() => !disabled && choose(k)}
                >
                  <span className="iconWrap">
                    <IconArt i={hero} k={k} />
                    <span className="price">
                      <Zap fill="currentColor" />
                      {cost[k]}
                    </span>
                  </span>
                  <span className="skillName">{m}</span>
                  <span className="tooltip">
                    <b>
                      {names[hero]} · {m}
                    </b>
                    {effects[role[hero]][k]}
                    {cooldown ? ' On cooldown.' : k === 3 ? ' One turn cooldown.' : ''}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="end">
            <button
              className="primary"
              onClick={() => (winner ? open('Result') : commit())}
              disabled={(!winner && !needed && (!queue.length || !playable)) || !!busy}
            >
              {winner ? 'Results' : needed ? 'Roll energy' : 'End turn'}
              <ChevronsRight strokeWidth={3.5} />
            </button>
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
      <dialog
        ref={dialog}
        onCancel={() => setPanel(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setPanel(null)
        }}
      >
        <section>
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
          {panel === 'How to play' && (
            <>
              <p>
                Knock out all three rivals. After 20 rounds, the team with the most HP wins. Equal
                HP means a draw.
              </p>
              <ol>
                <li>
                  Pick a hero on the left. Hover over abilities for details or press 1–4 to select
                  one.
                </li>
                <li>
                  Choose a highlighted target. Each hero can act once. Click a queued hero to undo
                  from that move onward.
                </li>
                <li>
                  Both squads receive the same 3–5 energy each round. Unused energy expires. The
                  fourth ability needs one turn to recharge.
                </li>
                <li>
                  End your turn to play your moves in order. Armor absorbs damage first and caps at
                  40.
                </li>
              </ol>
              <p>
                In practice the bot responds automatically. For devnet matches, open the wallet
                menu.
              </p>
            </>
          )}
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
                      {describe(m)}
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
              <p>Restart this practice battle with full squads and a fresh energy roll?</p>
              <button className="primary" onClick={practice}>
                Restart battle
              </button>
            </>
          )}
          {panel === 'Result' && (
            <>
              <h3>
                Round {turn} · {session ? 'Devnet' : 'Practice'}
              </h3>
              <p>
                {winner === side + 1
                  ? 'Your squad takes the rooftop!'
                  : winner === 3
                    ? 'Both squads fought to a standstill.'
                    : 'Your squad needs a rematch.'}
              </p>
              {session && !settled ? (
                <button disabled={!!busy} className="primary" onClick={settle}>
                  Commit result
                </button>
              ) : (
                <>
                  {settled && <p>Result confirmed on devnet.</p>}
                  <button className="primary" onClick={practice}>
                    {session ? 'Back to practice' : 'Play again'}
                  </button>
                </>
              )}
              <button className="secondary" onClick={() => open('Battle log')}>
                Battle log
              </button>
            </>
          )}
          {busy && <p>{busy}…</p>}
          {warning && <p className="error">{warning}</p>}
        </section>
      </dialog>
    </div>
  )
}
