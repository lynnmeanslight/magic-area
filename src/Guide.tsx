import { useState } from 'react'
import {
  BookOpen,
  Swords,
  Gamepad2,
  Zap,
  Users,
  ShieldCheck,
  Wallet,
  Crosshair,
  MousePointer2,
  Check,
  Link,
  ChevronsRight,
} from 'lucide-react'
import { Portrait, IconArt } from './art'
import { cost, friendly, moves, names, role, type Move } from './game'

const topics = ['First turn', 'Tactics', 'Devnet']
export function Guide({
  canCoach,
  onCoach,
  onWallet,
}: {
  canCoach: boolean
  onCoach: () => void
  onWallet: () => void
}) {
  const [topic, setTopic] = useState(0)
  return (
    <div className="guide">
      <div className="guideTabs">
        {topics.map((name, i) => (
          <button key={name} aria-pressed={topic === i} onClick={() => setTopic(i)}>
            {name}
          </button>
        ))}
      </div>
      {topic === 0 && (
        <>
          <div className="lesson">
            <Portrait i={0} />
            <div>
              <h3>First day on the roof?</h3>Knock out all three rivals. Your squad is on the left.
              Choose Quick battle for practice. Try this opening with the starter squad.
            </div>
          </div>
          <div className="lesson">
            <IconArt i={0} k={0} />
            <div>
              <b>1. Land a hit</b>Use Captain Cluck’s Peck Attack on a rival. Target a hero with low
              HP.
            </div>
          </div>
          <div className="lesson">
            <IconArt i={1} k={0} />
            <div>
              <b>2. Chain your hits</b>Use Broc’s Jab Salad on the same rival for 6 extra damage. A
              third consecutive single hit adds 12.
            </div>
          </div>
          <div className="lesson">
            <ChevronsRight />
            <div>
              <b>3. End turn</b>Add Hocus Purr’s Paw Strike or Moon Hex. Press End turn to resolve
              moves in order, then watch the other squad respond.
            </div>
          </div>
          {canCoach ? (
            <button className="primary" onClick={onCoach}>
              <Gamepad2 /> Guide my turn
            </button>
          ) : (
            <p>Open this guide during your turn in practice for live tips.</p>
          )}
        </>
      )}
      {topic === 1 && (
        <>
          <div className="lesson">
            <Zap />
            <div>
              <b>Budget your energy</b>Each squad gets the same roll of 3–5 energy per round.
              Leftovers expire. Each living hero can act once.
            </div>
          </div>
          <div className="lesson">
            <Crosshair />
            <div>
              <b>Read the highlights</b>Gold outlines show legal targets after queued moves. For a
              team move, tap any highlighted hero. A dim ability lacks energy, a valid target or a
              ready hero. The fourth move also needs a turn to recharge.
            </div>
          </div>
          <div className="lesson">
            <ShieldCheck />
            <div>
              <b>Break their guard</b>Armor absorbs damage first and stacks to 40. Use Moon Hex to
              strip armor before a big hit. Healing can’t revive a fallen hero.
            </div>
          </div>
          <div className="lesson">
            <MousePointer2 />
            <div>
              <b>Change your plan</b>Use 1–4 to pick a move, Esc to cancel targeting and Backspace
              to undo. Tapping a queued ally clears that move and any after it.
            </div>
          </div>
          <div className="lesson">
            <Swords />
            <div>
              <b>Win on points</b>After round 20, the most remaining HP wins. Equal HP is a draw.
              Check Battle log for move order.
            </div>
          </div>
        </>
      )}
      {topic === 2 && (
        <>
          <div className="lesson">
            <Wallet />
            <div>
              <b>1. Connect on Solana devnet</b>Use a test wallet with devnet SOL in Phantom or
              Solflare. Check the program address before signing. Never share your recovery phrase.
            </div>
          </div>
          <div className="lesson">
            <Users />
            <div>
              <b>2. Pick your opponent</b>Choose CPU or enter a friend’s public wallet address under
              Invite. Approve Create match. Share the match address from Match details so your
              friend can join using Resume.
            </div>
          </div>
          <div className="lesson">
            <Zap />
            <div>
              <b>3. Roll and play</b>A guest locks their lineup before the first roll. A 30-minute
              session key signs rolls and turns on the MagicBlock rollup. VRF determines the energy
              roll. Renew or revoke the key in Match details.
            </div>
          </div>
          <div className="lesson">
            <Link />
            <div>
              <b>4. Save the result</b>Keep the match address to resume after a reload. At the end,
              press Commit result and wait for confirmation on devnet.
            </div>
          </div>
          <div className="lesson">
            <Swords />
            <div>
              <b>5. Collect a champion</b>After a knockout or points win, claim one hero from your
              squad. Win by round six for a foil. Use Cards to view or send editions.
            </div>
          </div>
          <div className="lesson">
            <Users />
            <div>
              <b>6. Enter a free cup</b>Open Cups in the lobby. Play one CPU run, commit the win and
              post it before time runs out. Anyone can finalize the prize after the deadline. Devnet
              USDC has no cash value.
            </div>
          </div>
          <button className="secondary" onClick={onWallet}>
            Open wallet menu
          </button>
        </>
      )}
    </div>
  )
}

// Follow the player's actual selection. Other legal moves are always available.
export function coachStep(
  hero: number,
  skill: number | null,
  queue: Move[],
  energy: number,
  ready: boolean,
  free: number,
) {
  if (skill !== null) {
    const ally = friendly(hero, skill)
    return {
      label: 'Target',
      icon: Crosshair,
      text: ally
        ? 'Pick a highlighted teammate.'
        : queue.length
          ? 'Hit the same rival again to build a combo.'
          : 'Pick a rival. The number previews HP and armor loss.',
    }
  }
  if (!ready) {
    return {
      label: 'Resolve',
      icon: Check,
      text: 'Press End turn to play your moves in order.',
      end: true,
    }
  }
  const suggest = energy > free ? (role[hero] === 2 ? 2 : 1) : 0
  const move = moves[hero][suggest]
  return {
    label: queue.length ? 'Combo' : 'Start',
    icon: BookOpen,
    text: names[hero] + ' · Try ' + move + ' for ' + cost[suggest] + ' energy.',
    suggest,
  }
}
