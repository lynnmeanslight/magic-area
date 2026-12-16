export const names = [
  'Captain Cluck',
  'Broc Solid',
  'Hocus Purr',
  'Hot Mess',
  'Dr. Dumpster',
  'Puffquake',
]
export const bio = [
  'Hit by lightning on his way across the road. Still won’t tell us why.',
  'Skipped leg day. Never skipped a serving of greens.',
  'Nine lives, one very expensive degree in the dark arts.',
  'Banished from the underworld for overcooking the soup.',
  'Awarded a PhD in Applied Garbage by the alley behind a university.',
  'A tiny fish with a huge mech and absolutely no chill.',
]
export const hp = [100, 125, 90, 100, 90, 125]
export const role = [0, 1, 2, 0, 2, 1]
export const roles = ['Striker', 'Tank', 'Support']
export const cost = [1, 2, 2, 3]
export const moves = [
  ['Peck Attack', 'Thundercluck', 'Egg Shield', 'Wing Storm'],
  ['Jab Salad', 'Broc Rocket', 'Veggie Guard', 'Stem Slam'],
  ['Paw Strike', 'Purr Remedy', 'Moon Hex', 'Nine Lives'],
  ['Hot Plate', 'Flambé', 'Pot Lid', 'Kitchen Fire'],
  ['Bin Juice', 'Junk Food', 'Trash Magic', 'Recycling Day'],
  ['Fin Slap', 'Blowfish', 'Bubble Wrap', 'Tank Drop'],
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
    const data = new Uint8Array(wasm.memory.buffer, wasm.data(), 52)
    if (b) data.set(b)
    data.set(args, 43)
    return wasm.run(op, args.length) ? data.slice(0, 43) : null
  }
  return {
    initial: () => run(0)!,
    roll: (b: Board) => run(1, b, Array.from(crypto.getRandomValues(new Uint8Array(2))))!,
    preview: (b: Board, q: Move[]) => run(2, b, q.flat()),
    bot: (b: Board) => run(3, b)!,
  }
}
export type Engine = ReturnType<typeof engine>
