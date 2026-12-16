import { cost, orders, type Board, type Engine, type Move } from './game'

export type Frame = { move: Move; energy: number; before: Board; after: Board }

// Replay the orders stored in the new snapshot. Each prefix is evaluated from
// the original turn start so the engine enforces costs and cooldowns only once.
export function framesFor(game: Engine, previous: Board, confirmed: Board): Frame[] {
  if (!previous[20] || previous[21]) return []
  const frames: Frame[] = []
  let current = previous
  for (let side = previous[19]; side < 2; side++) {
    const moves = orders(confirmed, side)
    const start = current
    let energy = start[20]
    for (let index = 0; index < moves.length; index++) {
      const after = game.preview(start, moves.slice(0, index + 1))
      if (!after) return []
      frames.push({ move: moves[index], energy, before: current, after })
      energy -= cost[moves[index][1]]
      current = after
    }
    // A roll may already have supplied next round's energy and bot seed.
    // If polling missed too much history, just display the confirmed state.
    if (
      current.slice(0, 20).every((value, i) => value === confirmed[i]) &&
      current[21] === confirmed[21]
    )
      return frames
    if (current[21] || current[19] === side) break
  }
  return []
}
