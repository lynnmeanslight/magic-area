export const names = [
  'Captain Cluck',
  'Broc Solid',
  'Hocus Purr',
  'Hot Mess',
  'Dr. Dumpster',
  'Puffquake',
  'Hare Trigger',
  'Croc Star',
  'DJ Bamboo',
  'El Fuego',
  'Boo Crew',
  'Sir Charge',
]
export const bio = [
  'Hit by lightning on his way across the road. Still won’t tell us why.',
  'Skipped leg day. Never skipped a serving of greens.',
  'Nine lives, one very expensive degree in the dark arts.',
  'Banished from the underworld for overcooking the soup.',
  'Awarded a PhD in Applied Garbage by the alley behind a university.',
  'A tiny fish with a huge mech and absolutely no chill.',
  'Got a speeding ticket on a treadmill.',
  'Banned from three mosh pits and one petting zoo.',
  'Dropped a beat so hard the hospital discharged him.',
  'Undefeated in the ring. Defeated by a glass of milk.',
  'Haunts only ships with a decent snack bar.',
  'Charges by the hour. Also through walls.',
]
export const hp = [100, 125, 90, 100, 90, 125]
export const role = [0, 1, 2, 0, 2, 1, 0, 1, 2, 0, 2, 1]
export const health = [...hp, 95, 120, 95, 105, 85, 130]
export const traits = [
  'Peck Attack deals 4 extra damage.',
  'Veggie Guard also gives Broc 8 armor.',
  'Purr Remedy adds 8 armor to its target.',
  'Single attacks deal 8 more to enemies at half HP or below.',
  'Trash Magic heals the doctor for 8 HP.',
  'Tank Drop grants Puffquake 12 armor.',
  'Adds 6 extra damage when continuing a combo.',
  'Snap Attack gives Croc 6 armor.',
  'Healing moves restore 4 extra HP to every living ally.',
  'Salsa Slam deals 6 extra damage.',
  'Deals 8 more damage to armored targets.',
  'Deals 6 more damage while armored.',
]
export const unit = (board: Board, slot: number) => board[43 + slot] ?? slot
export const starter = [0, 1, 2]
export function opponents(team: number[]) {
  const pool = names.map((_, i) => i).filter((i) => !team.includes(i))
  return [0, 1, 2].map((r) => {
    const options = pool.filter((i) => role[i] === r)
    return options[Math.floor(Math.random() * options.length)]
  })
}

export const roles = ['Striker', 'Tank', 'Support']
export const cost = [1, 2, 2, 3]
export const moves = [
  ['Peck Attack', 'Thundercluck', 'Egg Shield', 'Wing Storm'],
  ['Jab Salad', 'Broc Rocket', 'Veggie Guard', 'Stem Slam'],
  ['Paw Strike', 'Purr Remedy', 'Moon Hex', 'Nine Lives'],
  ['Hot Plate', 'Flambé', 'Pot Lid', 'Kitchen Fire'],
  ['Bin Juice', 'Junk Food', 'Trash Magic', 'Recycling Day'],
  ['Fin Slap', 'Blowfish', 'Bubble Wrap', 'Tank Drop'],
  ['Quick Kick', 'Dash Crash', 'Pit Stop', 'Lap Attack'],
  ['Snap Attack', 'Stage Dive', 'Bouncer', 'Mosh Pit'],
  ['Bass Drop', 'Remix', 'Mute Button', 'Encore'],
  ['Jalapeck', 'Salsa Slam', 'Foil Wrap', 'Heat Wave'],
  ['Boo!', 'Ship Shape', 'Soul Swipe', 'All Aboard'],
  ['Horn Jab', 'Steam Roll', 'Iron Hide', 'Full Charge'],
]
export const effects = [
  [
    'Deal 18 damage.',
    'Deal 34 damage.',
    'Give an ally 32 armor.',
    'Deal 21 damage to all enemies.',
  ],
  [
    'Deal 15 damage.',
    'Deal 24 damage and gain 10 armor.',
    'Give an ally 24 armor and heal 10 HP.',
    'Deal 48 damage.',
  ],
  [
    'Deal 14 damage.',
    'Restore 33 HP to a wounded ally.',
    'Strip all armor and deal 26 damage.',
    'Heal all allies 17 HP and give each 5 armor.',
  ],
]
export function friendly(i: number, k: number) {
  return role[i] === 2 ? k === 1 || k === 3 : k === 2
}
export function area(i: number, k: number) {
  return role[i] !== 1 && k === 3
}
export type Move = [number, number, number]
export type Board = Uint8Array
export function orders(b: Board, side: number) {
  const p = 23 + side * 10
  const out: Move[] = []
  for (let j = 1; j <= b[p]; j += 3) out.push([b[p + j], b[p + j + 1], b[p + j + 2]])
  return out
}
export function engine(bytes: BufferSource) {
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports as {
    memory: WebAssembly.Memory
    data: () => number
    run: (op: number, n: number) => number
  }
  const run = (op: number, b?: Board, args: number[] = []) => {
    if (args.length > 9) return null
    const data = new Uint8Array(wasm.memory.buffer, wasm.data(), 59)
    if (b) {
      if (b.length !== 43 && b.length !== 50) return null
      data.set(b)
      if (b.length === 43) data.set([0, 1, 2, 3, 4, 5, 0], 43)
    }
    data.set(args, 50)
    return wasm.run(op, args.length) ? data.slice(0, op === 4 ? 50 : (b?.length ?? 43)) : null
  }
  return {
    initial: () => run(0)!,
    draft: (ids: number[], rookie = false) => {
      if (ids.length !== 6 || ids.some((i) => !Number.isInteger(i) || i < 0 || i >= names.length))
        throw Error('Invalid hero')
      const state = run(4, undefined, [...ids, rookie ? 2 : 1])
      if (!state) throw Error('Choose three different heroes per team.')
      return state
    },
    roll: (b: Board) => run(1, b, Array.from(crypto.getRandomValues(new Uint8Array(2))))!,
    preview: (b: Board, q: Move[]) => run(2, b, q.flat()),
    bot: (b: Board) => run(3, b)!,
  }
}
export type Engine = ReturnType<typeof engine>
