import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { area, friendly, role, hp, unit, moves } from './game'
import type { Frame } from './replay'
import { IconArt, Portrait } from './art'
import type { Cue } from './music'

export function useReplay(ping: (cue: Cue) => void) {
  const [frames, setFrames] = useState<Frame[]>([])
  const [impact, setImpact] = useState(false)
  const finish = useRef<(() => void) | null>(null)
  const sound = useRef(ping)
  sound.current = ping
  const frame = frames[0]
  function skip() {
    setFrames([])
    setImpact(false)
    finish.current?.()
    finish.current = null
  }
  function start(plan: Frame[], done: (animated: boolean) => void) {
    if (!plan.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      done(false)
      return
    }
    finish.current = () => done(true)
    setFrames(plan)
  }
  useEffect(() => {
    if (!frame) return
    const [i, k] = frame.move
    const intro = k === 3 ? 460 : 0
    const hit = window.setTimeout(() => {
      setImpact(true)
      sound.current(friendly(unit(frame.before, i), k) ? 'guard' : 'impact')
    }, 245 + intro)
    const advance = window.setTimeout(() => {
      if (frames.length === 1) skip()
      else {
        setFrames(frames.slice(1))
        setImpact(false)
      }
    }, 610 + intro)
    return () => {
      clearTimeout(hit)
      clearTimeout(advance)
    }
  }, [frames])
  return { start, skip, frame, impact, remaining: frames.length }
}

const cries = [
  ['Slash!', 'Zap!', 'Guard!', 'Woosh!'],
  ['Pow!', 'Bonk!', 'Guard!', 'Slam!'],
  ['Bap!', 'Heal!', 'Hex!', 'Purr!'],
]
type Point = { x: number; y: number }
type Flight = { path: string; to: Point }
function flight(from: Point, to: Point, width: number): Flight {
  const same = Math.abs(from.x - to.x) < width / 4
  const cx = (from.x + to.x) / 2 + (same ? (from.x < width / 2 ? 1 : -1) * 90 : 0)
  const cy = (from.y + to.y) / 2 - (same ? 42 : 64)
  return {
    to,
    path: 'M ' + from.x + ' ' + from.y + ' Q ' + cx + ' ' + cy + ' ' + to.x + ' ' + to.y,
  }
}
export function Combat({ frame }: { frame: Frame }) {
  const [slot, k, target] = frame.move
  const i = unit(frame.before, slot)
  const help = friendly(i, k)
  const root = useRef<HTMLDivElement>(null)
  const [paths, setPaths] = useState<Flight[]>([])
  useLayoutEffect(() => {
    const layer = root.current!
    const board = layer.parentElement!
    function measure() {
      const bounds = layer.getBoundingClientRect()
      function point(id: number) {
        const box = board.querySelector('[data-fighter="' + id + '"]')!.getBoundingClientRect()
        return {
          x: box.left - bounds.left + box.width / 2,
          y: box.top - bounds.top + box.height / 2,
        }
      }
      const from = point(slot)
      const targets = area(i, k)
        ? hp
            .map((_, n) => n)
            .filter((n) => frame.before[n] && Math.floor(n / 3) === Math.floor(target / 3))
        : [target]
      setPaths(targets.map((n) => flight(from, point(n), bounds.width)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(board)
    return () => observer.disconnect()
  }, [frame])
  return (
    <div
      ref={root}
      className={'combat ' + (help ? 'healing ' : '') + (k === 3 ? 'ultimate' : '')}
      aria-hidden="true"
    >
      {k === 3 && (
        <div className="cutIn">
          <Portrait i={i} />
          <div>
            Ultimate<strong>{moves[i][k]}</strong>
          </div>
        </div>
      )}
      {paths.map(({ path, to }, j) => (
        <div key={j}>
          <svg className="trail">
            <path d={path} pathLength={1} />
          </svg>
          <div className="missile" style={{ offsetPath: 'path("' + path + '")' }}>
            <IconArt i={i} k={k} />
          </div>
          <div className="burst" style={{ left: to.x, top: to.y }}>
            {Array.from({ length: 9 }, (_, n) => (
              <i key={n} style={{ '--angle': n * 40 + 'deg' } as CSSProperties} />
            ))}
            <strong>{frame.combo > 1 ? frame.combo + '× combo!' : cries[role[i]][k]}</strong>
          </div>
        </div>
      ))}
    </div>
  )
}
export function Celebration() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 30 }, (_, n) => (
        <i
          key={n}
          style={{
            left: ((n * 37) % 100) + '%',
            animationDelay: ((n * 79) % 700) + 'ms',
            animationDuration: 1100 + ((n * 31) % 800) + 'ms',
          }}
        />
      ))}
    </div>
  )
}
