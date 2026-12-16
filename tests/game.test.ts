import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine, cost, friendly, hp, orders, type Move } from '../src/game'

const game = engine(readFileSync('public/game.wasm'))
test('all 24 skills agree with the practice engine about cost and legal targets', () => {
  for (let i = 0; i < 6; i++) {
    for (let k = 0; k < 4; k++) {
      const b = game.initial()
      b[19] = Math.floor(i / 3)
      b[20] = cost[k]
      b[0]--
      b[3]--
      const friend = i < 3 ? 0 : 3,
        enemy = 3 - friend
      const move: Move = [i, k, friendly(i, k) ? friend : enemy]
      const next = game.preview(b, [move])
      assert.ok(next)
      assert.deepEqual(orders(next, b[19]), [move])
      assert.equal(game.preview(b, [[i, k, 3 - move[2]]]), null)
      b[20]--
      assert.equal(game.preview(b, [move]), null)
    }
  }
})
test('a practice match can finish and cannot be replayed after the result', () => {
  let b = game.roll(game.initial())
  assert.deepEqual(Array.from(b.slice(0, 6)), hp)
  for (let r = 1; r <= 20; r++) {
    assert.equal(b[18], r)
    assert.ok(b[20] >= 3 && b[20] <= 5)
    const t = [4, 3, 5].find((i) => b[i])!
    const i = [0, 1, 2].find((i) => b[i])!
    b = game.preview(b, [[i, 0, t]])!
    if (!b[21]) b = game.bot(b)
    if (b[21]) break
    b = game.roll(b)
  }
  assert.ok(b[21])
  assert.equal(game.preview(b, [[0, 0, 3]]), null)
})
