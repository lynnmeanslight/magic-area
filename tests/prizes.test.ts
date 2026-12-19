import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Keypair, PublicKey } from '@solana/web3.js'
import { MintLayout, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { createIx } from '../src/devnet'
import {
  collectInstruction,
  edition,
  associated,
  scoreInstruction,
  rewardInstructions,
  runAddress,
  decodeCup,
  beneficiary,
  parseAmount,
  usdc,
  giftInstructions,
} from '../src/prizes'
import { id, setup } from './prize-fixture'
const entry = (
  player: Keypair,
  validator: PublicKey,
  cup?: PublicKey,
  roster = [6, 7, 8, 3, 4, 5],
) =>
  createIx(id, player.publicKey, PublicKey.default, validator, new Uint8Array(8), {
    roster,
    session: Keypair.generate().publicKey,
    cup,
  })
test('session match and cup entry reach delegation, invalid and repeated entries roll back', () => {
  const { alice, bob, sponsor, validator, cup, instructions, sign, read } = setup()
  sign(alice, [entry(alice, validator).ix])
  sign(sponsor, instructions)
  sign(sponsor, [entry(sponsor, validator, cup).ix], false)
  sign(bob, [entry(bob, validator, cup, [0, 1, 2, 4, 3, 5]).ix], false)
  sign(alice, [entry(alice, bob.publicKey, cup).ix], false)
  assert.equal(read(cup)[96], 0)
  sign(alice, [entry(alice, validator, cup).ix])
  sign(alice, [entry(alice, validator, cup).ix], false)
  sign(bob, [entry(bob, validator, cup).ix])
  assert.deepEqual(
    decodeCup(id, cup, read(cup)).standings.map((s) => s.player),
    [alice.publicKey.toBase58(), bob.publicKey.toBase58()],
  )
})
test('collectible is one per winning match with revoked authorities, sendable using SPL Token', () => {
  const { alice, bob, set, read, finish, sign, balance } = setup()
  const battle = Keypair.generate().publicKey
  finish(battle, alice.publicKey)
  const collect = (p: Keypair, hero: number, success = false) =>
    sign(p, [collectInstruction(id, p.publicKey, battle, hero)], success)
  collect(bob, 6)
  collect(alice, 3)
  const data = read(battle)
  data[195] = 2
  set(battle, id, data)
  collect(alice, 6)
  data[195] = 1
  data[86] = 0
  set(battle, id, data)
  collect(alice, 6)
  finish(battle, alice.publicKey)
  collect(alice, 6, true)
  const mint = edition(id, battle)
  const info = MintLayout.decode(read(mint))
  assert.equal(info.mintAuthorityOption, 0)
  assert.equal(info.freezeAuthorityOption, 0)
  assert.equal(info.decimals, 0)
  assert.equal(info.supply, 1n)
  assert.equal(balance(alice.publicKey, mint), 1n)
  sign(
    alice,
    giftInstructions(alice.publicKey, associated(alice.publicKey, mint), mint, bob.publicKey),
  )
  assert.equal(balance(alice.publicKey, mint), 0n)
  assert.equal(balance(bob.publicKey, mint), 1n)
  collect(alice, 7)
})
test('funded cup accepts only bound wins, pays the top wallet once after the deadline', () => {
  const {
    sponsor,
    alice,
    bob,
    validator,
    cup,
    instructions,
    read,
    finish,
    sign,
    advance,
    balance,
  } = setup()
  sign(sponsor, instructions)
  assert.equal(balance(sponsor.publicKey), 7500000n)
  assert.equal(balance(cup), 2500000n)
  const player = alice.publicKey
  const run = runAddress(id, cup, player)
  const { match, ix } = entry(alice, validator, cup)
  assert.ok(match.equals(run) && ix.data[0] === 12)
  assert.ok(!ix.keys.some((k) => k.pubkey.equals(TOKEN_PROGRAM_ID)))
  sign(alice, [ix])
  sign(bob, [entry(bob, validator, cup).ix])
  const submit = (key: PublicKey, success = false) =>
    sign(alice, [scoreInstruction(id, player, cup, key)], success)
  submit(run) // Still delegated.
  finish(run, player)
  const unrelated = Keypair.generate().publicKey
  finish(unrelated, player)
  submit(unrelated)
  submit(run, true)
  submit(run)
  const faster = runAddress(id, cup, bob.publicKey)
  finish(faster, bob.publicKey, 4)
  submit(faster, true)
  const ranked = decodeCup(id, cup, read(cup))
  assert.equal(beneficiary(ranked), bob.publicKey.toBase58())
  const claim = (target: PublicKey, success = false) =>
    sign(alice, rewardInstructions(id, player, cup, sponsor.publicKey, target), success)
  claim(bob.publicKey)
  advance()
  claim(alice.publicKey)
  claim(sponsor.publicKey)
  claim(bob.publicKey, true)
  assert.equal(balance(bob.publicKey), 2500000n)
  assert.ok(decodeCup(id, cup, read(cup)).paid)
  claim(bob.publicKey)
})
test('no posted scores returns the escrow to sponsor and rejects late results', () => {
  const { sponsor, alice, cup, instructions, sign, advance, balance, finish, validator } = setup()
  sign(sponsor, instructions)
  sign(alice, [entry(alice, validator, cup).ix])
  const battle = runAddress(id, cup, alice.publicKey)
  finish(battle, alice.publicKey)
  advance()
  sign(alice, [scoreInstruction(id, alice.publicKey, cup, battle)], false)
  sign(
    alice,
    rewardInstructions(id, alice.publicKey, cup, sponsor.publicKey, alice.publicKey),
    false,
  )
  sign(alice, rewardInstructions(id, alice.publicKey, cup, sponsor.publicKey, sponsor.publicKey))
  assert.equal(balance(sponsor.publicKey), 10000000n)
})
test('funding rejects another mint, insufficient funds and excess decimal places', () => {
  const { sponsor, sign, instructions, balance } = setup()
  instructions[1].data.writeBigUInt64LE(11000000n, 9)
  sign(sponsor, instructions, false)
  instructions[1].data.writeBigUInt64LE(1000000n, 9)
  instructions[1].keys[2].pubkey = sponsor.publicKey
  sign(sponsor, instructions, false)
  assert.equal(balance(sponsor.publicKey), 10000000n)
  for (const s of ['', '0', '1.0000001', '1e5', '-1', '1000000000000000'])
    assert.throws(() => parseAmount(s))
  assert.equal(usdc(parseAmount('120.000001')), '120.000001')
})
