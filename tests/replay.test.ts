import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine, orders, type Move } from '../src/game'
import { framesFor } from '../src/replay'

const game = engine(readFileSync('public/game.wasm'))

test('opening combo and reply replay in order from joint or separate snapshots', () => {
  const start = game.roll(game.initial())
  const original = start.slice()
  const combo: Move[] = [
    [0, 0, 3],
    [1, 2, 0],
  ]
  const host = game.preview(start, combo)!
  const guest = game.bot(host)
  const rolled = game.roll(guest)
  const reply = orders(guest, 1)
  const frames = framesFor(game, start, rolled)
  assert.deepEqual(
    frames.map((f) => f.move),
    [...combo, ...reply],
  )
  assert.equal(frames[0].after[3], 82)
  assert.equal(frames[1].after[6], 24)
  assert.equal(frames[1].energy, start[20] - 1)
  assert.equal(frames[2].energy, start[20])
  assert.deepEqual(frames.at(-1)!.after, guest)
  assert.deepEqual(framesFor(game, start, host), frames.slice(0, 2))
  assert.deepEqual(framesFor(game, host, guest), frames.slice(2))
  assert.deepEqual(framesFor(game, guest, rolled), [])
  assert.deepEqual(start, original)
})

test('a finishing blow stops the replay even if a prior round left orders behind', () => {
  const start = game.roll(game.initial())
  start.set([5, 0, 0], 3)
  start.set([3, 3, 0, 0], 33)
  const win = game.preview(start, [[0, 0, 3]])!
  const frames = framesFor(game, start, win)
  assert.equal(frames.length, 1)
  assert.equal(frames[0].after[21], 1)
  assert.deepEqual(framesFor(game, win, win), [])
})

test('missing or inconsistent history never produces a speculative animation', () => {
  const start = game.roll(game.initial())
  const host = game.preview(start, [[0, 3, 3]])!
  assert.deepEqual(Array.from(framesFor(game, start, host)[0].after.slice(3, 6)), [79, 69, 104])
  for (const byte of [0, 6, 12, 18, 19, 21, 24]) {
    const inconsistent = host.slice()
    inconsistent[byte]++
    assert.deepEqual(framesFor(game, start, inconsistent), [])
  }
})
