import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine, friendly, health, names, type Move } from '../src/game'
import { framesFor } from '../src/replay'
import { fresh, award, equip, level } from '../src/progress'

const game = engine(readFileSync('public/game.wasm'))

test('all 12 heroes can play each ability on either side, with HP bound to the draft', () => {
  for (let id = 0; id < names.length; id++) {
    const three = [id, (id + 1) % 12, (id + 2) % 12]
    const b = game.draft([...three, ...three])
    assert.equal(b[0], health[id])
    assert.equal(b[3], health[id])
    b[20] = 5
    b[0]--
    b[3]--
    for (const side of [0, 1]) {
      b[19] = side
      for (let k = 0; k < 4; k++) {
        const t = friendly(id, k) ? side * 3 : 3 - side * 3
        assert.ok(game.preview(b, [[side * 3, k, t]]))
        assert.equal(game.preview(b, [[side * 3, k, 3 - t]]), null)
      }
    }
  }
  assert.throws(() => game.draft([0, 0, 1, 3, 4, 5]))
  assert.throws(() => game.draft([0, 1, 12, 3, 4, 5]))
})
test('combo bonuses, role traits and defensive interruptions use the same rules as playback', () => {
  const b = game.roll(game.draft([0, 7, 6, 11, 10, 9]))
  const moves: Move[] = [
    [0, 0, 3],
    [1, 0, 3],
    [2, 0, 3],
  ]
  const after = game.preview(b, moves)!
  assert.equal(after[3], 130 - 22 - (15 + 6) - (18 + 12 + 6))
  assert.equal(after[7], 6)
  assert.deepEqual(
    framesFor(game, b, after).map((f) => f.combo),
    [1, 2, 3],
  )
  b[20] = 5
  const guard = game.preview(b, [moves[0], [1, 2, 2], moves[2]])!
  assert.equal(guard[8], 24)
  assert.equal(guard[3], 130 - 22 - 18)
  assert.deepEqual(
    framesFor(game, b, guard).map((f) => f.combo),
    [1, 0, 1],
  )
})
test('daily bonus, mastery, unique match IDs and cosmetic purchases are local', () => {
  const team = [0, 7, 6]
  const first = award(fresh(), team, true, 'match1', '2026-12-18')
  assert.equal(first.profile.stars, 30)
  assert.equal(award(first.profile, team, true, 'match1', '2026-12-19').loot, undefined)
  const second = award(first.profile, team, true, 'match2', '2026-12-18')
  assert.equal(second.profile.stars, 45)
  assert.equal(second.loot?.levelUp, true)
  assert.equal(level(second.profile.xp), 2)
  assert.equal(equip(second.profile, 3).frame, 0)
  const bought = equip(second.profile, 1)
  assert.equal(bought.frame, 1)
  assert.equal(equip(bought, 1).stars, 15)
  const third = award(bought, team, false, '', '2026-12-19')
  assert.equal(third.loot?.stars, 5)
  const fourth = award(third.profile, team, true, '', '2026-12-19')
  assert.equal(fourth.loot?.daily, true)
  assert.equal(fourth.profile.mastery[7], 4)
  assert.equal(fourth.profile.mastery[8], 0)
})
