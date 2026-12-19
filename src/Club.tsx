import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Check,
  RefreshCw,
  Copy,
  Wallet,
  Trophy,
  ArrowRight,
  LockKeyhole,
  Swords,
  Layers,
  Sparkles,
} from 'lucide-react'
import { Portrait, Role } from './art'
import { names, traits } from './game'
import type { Player } from './devnet'
import {
  CAP,
  USDC,
  beneficiary,
  claimable,
  collect,
  collection,
  gift,
  listCups,
  loadCup,
  parseAmount,
  pay,
  postScore,
  runAddress,
  sponsor,
  usdc,
  type Card,
  type Cup,
} from './prizes'
import { PublicKey } from '@solana/web3.js'
import './club.css'

type Props = {
  tab: 'Cards' | 'Cups'
  program: string
  player?: Player
  connect: () => void
  team: number[]
  busy: boolean
  fast: boolean
  setFast: (v: boolean) => void
  play: (cup: Cup, resume: string) => void
  match?: string
  cup?: Cup
}
const short = (s: string) => s.slice(0, 5) + '…' + s.slice(-4)
const explorer = (key: string, kind = 'address') =>
  'https://explorer.solana.com/' + kind + '/' + key + '?cluster=devnet'
type Win = Awaited<ReturnType<typeof claimable>>
function TradingCard({ hero, round, owned }: { hero: number; round?: number; owned?: boolean }) {
  const foil = round !== undefined && round <= 6
  return (
    <div className={'tradingCard ' + (foil ? 'foil' : '') + (owned ? ' owned' : '')}>
      <Portrait i={hero} />
      <span className="cardNo">MA · {String(hero + 1).padStart(2, '0')}</span>
      {owned ? (
        <span className="stamp">
          <Check />
        </span>
      ) : (
        !round && (
          <span className="stamp">
            <LockKeyhole />
          </span>
        )
      )}
      <div>
        <strong>{names[hero]}</strong>
        <Role i={hero} />
      </div>
      {foil && <span className="foilTag">Foil</span>}
    </div>
  )
}
function countdown(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}
export default function Club({
  tab,
  program,
  player,
  connect,
  busy,
  team,
  fast,
  setFast,
  play,
  match,
  cup,
}: Props) {
  const user = player?.key.toBase58()
  const [now, setNow] = useState(Date.now)
  const [working, setWorking] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [receipt, setReceipt] = useState('')
  const [cards, setCards] = useState<Card[]>([])
  const [view, setView] = useState<Card>()
  const [lookup, setLookup] = useState(tab === 'Cards' ? (match ?? '') : '')
  const [win, setWin] = useState<Win>()
  const [pick, setPick] = useState(0)
  const [recipient, setRecipient] = useState('')
  const [cups, setCups] = useState<Cup[]>([])
  const [current, setCurrent] = useState<Cup | undefined>(cup)
  const [funding, setFunding] = useState(false)
  const [deposit, setDeposit] = useState('')
  const [duration, setDuration] = useState(3600)
  const [copy, setCopy] = useState(false)
  const disabled = busy || !!working
  const editions = new Set(cards.map((c) => c.hero))
  const entry = current?.standings.find((s) => s.player === user)
  const receiving = current ? beneficiary(current) : ''
  const over = !!current && current.ends <= now
  const own = current && current.sponsor === user
  const run =
    current && player
      ? runAddress(new PublicKey(program), new PublicKey(current.address), player.key).toBase58()
      : ''
  function clear() {
    setError('')
    setNotice('')
    setReceipt('')
    setRecipient('')
    setCopy(false)
  }
  async function task(title: string, action: () => Promise<void>) {
    clear()
    setWorking(title)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setWorking('')
    }
  }
  function refresh() {
    void task('Checking Solana devnet', async () => {
      if (tab === 'Cards') {
        if (player) setCards(await collection(program, player.key))
      } else if (current) setCurrent(await loadCup(program, current.address))
      else setCups(await listCups(program))
    })
  }
  function checkWin(address: string) {
    if (!player) return
    void task('Checking settled result', async () => {
      setWin(undefined)
      const result = await claimable(program, player.key, address.trim())
      setWin(result)
      setPick(result.team[0])
    })
  }
  useEffect(() => {
    if (tab === 'Cards' && match && player) checkWin(match)
    else if (player || tab === 'Cups') refresh()
  }, [user])
  useEffect(() => {
    if (tab !== 'Cups') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [tab])
  function back() {
    clear()
    setView(undefined)
    setWin(undefined)
    setCurrent(undefined)
    setFunding(false)
    setLookup('')
    if (tab === 'Cups')
      void task('Finding tournaments', async () => setCups(await listCups(program)))
    else if (player) refresh()
  }
  const connectButton = (
    <button className="primary" disabled={disabled} onClick={connect}>
      <Wallet />
      Connect wallet
    </button>
  )
  const cupTitle = (c: Cup) => (
    <>
      <span className="cupIcon">
        <Trophy />
      </span>
      <span>
        <strong>{usdc(c.amount)} USDC</strong>
        <small>
          Devnet · {c.standings.length}/{CAP} entered · {short(c.address)}
        </small>
      </span>
      <b>{c.paid ? 'Closed' : c.ends <= now ? 'Payable' : countdown(c.ends - now)}</b>
    </>
  )
  const list = (
    <>
      <div className="eventSplash">
        <div>
          <div className="eyebrow">
            <Swords />
            Free entry · One run
          </div>
          <h3>Beat the rooftop trio</h3>
          <p>Win in the fewest rounds. Remaining HP breaks ties, then entry order.</p>
        </div>
        <div className="opponents">
          {[3, 4, 5].map((i) => (
            <Portrait i={i} key={i} />
          ))}
        </div>
      </div>
      <div className="clubBar">
        <strong>Prize pools</strong>
        <button
          disabled={disabled}
          onClick={() => {
            clear()
            setFunding(true)
          }}
        >
          Sponsor a cup <ArrowRight size={16} />
        </button>
      </div>
      {!cups.length && !working && !error && (
        <p>No tournaments listed. Sponsor the first one or open a cup by address.</p>
      )}
      {cups.map((c) => (
        <button
          key={c.address}
          disabled={disabled}
          className="cupRow"
          onClick={() => {
            clear()
            setCurrent(c)
          }}
        >
          {cupTitle(c)}
        </button>
      ))}
      <div className="lookup">
        <input
          placeholder="Tournament address"
          aria-label="Tournament address"
          value={lookup}
          onChange={(e) => setLookup(e.target.value)}
        />
        <button
          disabled={disabled || !lookup.trim()}
          onClick={() =>
            void task('Opening cup', async () => setCurrent(await loadCup(program, lookup.trim())))
          }
        >
          Open
        </button>
      </div>
    </>
  )
  const fund = (
    <>
      <h3>Fund a free tournament</h3>
      <p>
        Deposit devnet USDC now. The best posted win takes the pool. If no win is posted, the pool
        returns to your wallet when finalized. Sponsors cannot compete or cancel a funded cup.
      </p>
      <label>
        Prize · Test USDC
        <input
          placeholder="e.g. 10.50"
          inputMode="decimal"
          value={deposit}
          onChange={(e) => setDeposit(e.target.value)}
        />
      </label>
      <div className="durations">
        {[
          [300, '5 min'],
          [3600, '1 hour'],
          [86400, '1 day'],
          [604800, '7 days'],
        ].map(([seconds, label]) => (
          <button
            key={seconds}
            aria-pressed={duration === seconds}
            onClick={() => setDuration(Number(seconds))}
          >
            {label}
          </button>
        ))}
      </div>
      <p>
        Test SOL covers rent and fees. Use the{' '}
        <a href="https://faucet.circle.com/" target="_blank" rel="noreferrer">
          Circle faucet
        </a>{' '}
        for Solana devnet USDC.
      </p>
      <div className="smallInfo">
        Mint ·{' '}
        <a href={explorer(USDC.toBase58())} target="_blank" rel="noreferrer">
          {short(USDC.toBase58())}
        </a>{' '}
        · Program ·{' '}
        <a href={explorer(program)} target="_blank" rel="noreferrer">
          {short(program)}
        </a>
      </div>
      {player ? (
        <button
          className="primary"
          disabled={disabled || !deposit}
          onClick={() =>
            void task('Funding prize vault', async () => {
              parseAmount(deposit)
              const result = await sponsor(player, program, deposit, duration)
              setReceipt(result.signature)
              setNotice('Funded cup · ' + result.address)
              setFunding(false)
              setDeposit('')
              setLookup(result.address)
              const c = await loadCup(program, result.address)
              setCurrent(c)
              setLookup('')
            })
          }
        >
          Fund {deposit || 'pool'} USDC
        </button>
      ) : (
        connectButton
      )}
    </>
  )
  const detail = current && (
    <>
      <div className="cupRow">{cupTitle(current)}</div>
      <button
        className="copyCup"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(current.address)
            setCopy(true)
          } catch {
            setError('Copy the address below manually.')
          }
        }}
      >
        <Copy size={15} />
        {copy ? 'Copied' : 'Copy cup address'}
      </button>
      <code>{current.address}</code>
      <p>
        Ends {new Date(current.ends).toLocaleString()}. Beat Hot Mess, Dr. Dumpster and Puffquake.
        Commit the win and post your score before time runs out.
      </p>
      <div className="clubBar">
        <strong>Standings</strong>
        <span>Fewest rounds · Highest HP</span>
      </div>
      {!current.standings.length && <p>All 16 places are open.</p>}
      <div className="standings">
        {current.standings.map((s, i) => (
          <div key={s.player}>
            <b>{s.points ? '#' + (i + 1) : '–'}</b>
            <a href={explorer(s.player)} target="_blank" rel="noreferrer">
              {short(s.player)}
            </a>
            {s.player === user ? 'You' : ''}
            <span>
              {s.points
                ? 'R' + (21 - Math.floor(s.points / 1000)) + ' · ' + (s.points % 1000) + ' HP'
                : 'No score'}
            </span>
          </div>
        ))}
      </div>
      {current.paid ? (
        <p>
          {current.standings[0]?.points ? 'Prize paid to ' : 'Refunded to '}
          {short(receiving)}
        </p>
      ) : over ? (
        <>
          <p>
            {current.standings[0]?.points ? 'Winner' : 'No scores. Refund to sponsor'} ·{' '}
            {short(receiving)}. Anyone can finalize. The program fixes the recipient.
          </p>
          {player ? (
            <button
              className="primary"
              disabled={disabled}
              onClick={() =>
                void task('Finalizing pool', async () => {
                  setReceipt(await pay(player, program, current))
                  setNotice('Payout confirmed.')
                  setCurrent(await loadCup(program, current.address))
                })
              }
            >
              Finalize pool
            </button>
          ) : (
            connectButton
          )}
        </>
      ) : own ? (
        <p>You sponsored this tournament. Share its address with players.</p>
      ) : !player ? (
        connectButton
      ) : entry ? (
        <>
          {entry.points ? (
            <p>Score posted. Check the standings after the deadline.</p>
          ) : (
            <>
              <p>
                Complete your single run and commit the result first. Posting a win requires a
                wallet signature.
              </p>
              <button
                className="primary"
                disabled={disabled}
                onClick={() =>
                  void task('Posting score', async () => {
                    setReceipt(await postScore(player, program, current))
                    setNotice('Score posted.')
                    setCurrent(await loadCup(program, current.address))
                  })
                }
              >
                Post winning score
              </button>
              {!match && (
                <button
                  className="secondary"
                  disabled={disabled}
                  onClick={() => play(current, run)}
                >
                  Resume run
                </button>
              )}
            </>
          )}
        </>
      ) : current.standings.length >= CAP ? (
        <p>Registration is full.</p>
      ) : match ? (
        <p>Return to the squad picker to enter.</p>
      ) : (
        <>
          <p>{team.map((i) => names[i]).join(' · ')}</p>
          <label className="sessionOption">
            <input type="checkbox" checked={fast} onChange={(e) => setFast(e.target.checked)} />{' '}
            30-minute session for rolls and turns only
          </label>
          <button disabled={disabled} className="primary" onClick={() => play(current, '')}>
            Enter free · Start run
          </button>
        </>
      )}
    </>
  )
  const album = (
    <>
      <div className="clubBar">
        <strong>
          <Layers /> {editions.size} / 12 heroes
        </strong>
        <span>{cards.length} cards held</span>
      </div>
      <p>
        Win on devnet and commit the result. Pick one hero from your winning team. Win by round 6 to
        earn a foil. Cards are transferable and give no battle advantage.
      </p>
      {player ? (
        <div className="lookup">
          <input
            value={lookup}
            aria-label="Winning match address"
            placeholder="Winning match address"
            onChange={(e) => setLookup(e.target.value)}
          />
          <button disabled={disabled || !lookup.trim()} onClick={() => checkWin(lookup)}>
            Check win
          </button>
        </div>
      ) : (
        connectButton
      )}
      <div className="albumGrid">
        {names.map((name, i) => {
          const owned = cards.filter((c) => c.hero === i)
          return (
            <button
              disabled={!owned.length || disabled}
              key={name}
              onClick={() => {
                clear()
                setView(owned[0])
              }}
            >
              <TradingCard hero={i} round={owned[0]?.round} owned={!!owned.length} />
            </button>
          )
        })}
      </div>
    </>
  )
  const mint = win && player && (
    <>
      <div className="eyebrow">
        <Sparkles />
        Round {win.round} · {win.round <= 6 ? 'Foil' : 'Classic'} edition
      </div>
      <h3>Choose one champion</h3>
      <div className="chooseCard">
        {win.team.map((i) => (
          <button key={i} aria-pressed={i === pick} disabled={disabled} onClick={() => setPick(i)}>
            <TradingCard hero={i} round={win.round} />
          </button>
        ))}
      </div>
      <p>
        One card per match. Your wallet pays devnet SOL rent and fees. This choice is permanent.
      </p>
      <button
        disabled={disabled}
        className="primary"
        onClick={() =>
          void task('Minting card', async () => {
            setReceipt(await collect(player, program, win.address, pick))
            setNotice(names[pick] + ' minted.')
            setWin(undefined)
            setLookup('')
            const owned = await collection(program, player.key)
            setCards(owned)
            setView(owned.find((c) => c.battle === win.address))
          })
        }
      >
        Mint {names[pick]}
      </button>
    </>
  )
  const card = view && player && (
    <>
      <div className="editionDetail">
        <TradingCard hero={view.hero} round={view.round} owned />
        <div>
          <h3>{names[view.hero]}</h3>
          <p>{traits[view.hero]}</p>
          <p>Round {view.round} · Supply 1</p>
          <a href={explorer(view.mint)} target="_blank" rel="noreferrer">
            Mint {short(view.mint)}
          </a>
          <br />
          <a href={explorer(view.battle)} target="_blank" rel="noreferrer">
            Match {short(view.battle)}
          </a>
        </div>
      </div>
      {cards.filter((c) => c.hero === view.hero).length > 1 && (
        <div className="durations">
          {cards
            .filter((c) => c.hero === view.hero)
            .map((c) => (
              <button
                key={c.mint}
                aria-pressed={c === view}
                disabled={disabled}
                onClick={() => {
                  clear()
                  setView(c)
                }}
              >
                {short(c.mint)}
              </button>
            ))}
        </div>
      )}
      <label>
        Give this edition to another player
        <input
          aria-label="Recipient wallet"
          placeholder="Recipient wallet address"
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
        />
      </label>
      <p>
        Transfers are permanent. Check the address in your wallet. You pay the recipient’s token
        account rent if needed.
      </p>
      <button
        className="secondary"
        disabled={disabled || !recipient.trim()}
        onClick={() =>
          void task('Sending card', async () => {
            setReceipt(await gift(player, view, recipient.trim()))
            setNotice('Card sent to ' + short(recipient.trim()))
            setCards(cards.filter((c) => c.mint !== view.mint))
            setView(undefined)
            setRecipient('')
          })
        }
      >
        Send {names[view.hero]}
      </button>
    </>
  )
  return (
    <div className="club">
      <div className="clubBar">
        {view || win || funding || current ? (
          <button onClick={back} disabled={disabled}>
            <ArrowLeft size={16} />
            All {tab}
          </button>
        ) : (
          <span>Solana devnet</span>
        )}
        <span>
          {user ? short(user) : 'Guest'}
          {!win && !view && !funding && (
            <button aria-label="Refresh" disabled={disabled} onClick={refresh}>
              <RefreshCw size={16} />
            </button>
          )}
        </span>
      </div>
      <div className="smallInfo">
        Test assets only · No cash value · Devnet SOL covers fees and rent
      </div>
      {working && <p role="status">{working}…</p>}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {(notice || receipt) && (
        <div className="success" role="status">
          {notice}{' '}
          {receipt && (
            <a href={explorer(receipt, 'tx')} target="_blank" rel="noreferrer">
              View transaction
            </a>
          )}
        </div>
      )}
      {tab === 'Cards' ? mint || card || album : funding ? fund : detail || list}
    </div>
  )
}
