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
import { cost, friendly, moves, names, effects, role, type Move } from './game'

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
              Try this opening for just 3 energy.
            </div>
          </div>
          <div className="lesson">
            <IconArt i={0} k={0} />
            <div>
              <b>1. Land a hit</b>Pick Captain Cluck, then Peck Attack. Target Hot Mess to queue 18
              damage for 1 energy.
            </div>
          </div>
          <div className="lesson">
            <IconArt i={1} k={2} />
            <div>
              <b>2. Protect your striker</b>Use Broc Solid’s Veggie Guard on Captain Cluck. It gives
              him 24 armor and restores up to 10 HP for 2 energy.
            </div>
          </div>
          <div className="lesson">
            <ChevronsRight />
            <div>
              <b>3. End turn</b>Spend any leftover energy with Hocus Purr. Press End turn to resolve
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
              <b>3. Roll and play</b>The host presses Roll energy. MagicBlock VRF supplies each
              round’s roll. The host acts first. Sign each turn and wait for the rollup to confirm
              it.
            </div>
          </div>
          <div className="lesson">
            <Link />
            <div>
              <b>4. Save the result</b>Keep the match address to resume after a reload. At the end,
              press Commit result and wait for confirmation on devnet.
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
) {
  if (skill !== null) {
    const ally = friendly(hero, skill)
    return {
      label: 'Target',
      icon: Crosshair,
      text: effects[role[hero]][skill] + ' Tap a gold ' + (ally ? 'ally.' : 'rival.'),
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
  const suggest = (hero === 1 || hero === 2) && energy >= cost[2] ? 2 : 0
  const move = moves[hero][suggest]
  return {
    label: queue.length ? 'Combo' : 'Start',
    icon: BookOpen,
    text: names[hero] + ' · Try ' + move + ' for ' + cost[suggest] + ' energy.',
    suggest,
  }
}
