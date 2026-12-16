import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { LiteSVM, FailedTransactionMetadata } from 'litesvm'
import { Keypair, Transaction } from '@solana/web3.js'
import { createIx, matchIx } from '../src/devnet'
import { engine } from '../src/game'
const path = 'program/target/deploy/magic_area.so'
const random = () => Keypair.generate().publicKey

test('match creation derives a different delegated account for each nonce', () => {
  const p = random(),
    h = random(),
    g = random(),
    v = random()
  const a = createIx(p, h, g, v, new Uint8Array(8)),
    b = createIx(p, h, g, v, new Uint8Array(8).fill(1))
  assert.ok(!a.match.equals(b.match))
  assert.equal(a.ix.data.length, 73)
  assert.ok(a.ix.keys[0].isSigner)
  assert.ok(a.ix.data.subarray(9, 41).equals(g.toBuffer()))
  assert.ok(a.ix.data.subarray(41).equals(v.toBuffer()))
})
test(
  'compiled Solana program executes signed first turn and rejects duplicate and unauthorized actions',
  { skip: !existsSync(path) },
  () => {
    const vm = new LiteSVM()
    const id = random(),
      host = Keypair.generate(),
      guest = Keypair.generate()
    vm.addProgramFromFile(id, path)
    const game = engine(readFileSync('public/game.wasm'))
    const { match } = createIx(id, host.publicKey, guest.publicKey, random(), new Uint8Array(8))
    const board = game.roll(game.initial())
    vm.setAccount(match, {
      lamports: 10000000,
      owner: id,
      executable: false,
      data: Buffer.concat([
        host.publicKey.toBuffer(),
        guest.publicKey.toBuffer(),
        Buffer.from([0]),
        board,
      ]),
    })
    const act = (p: Keypair, data: number[]) => {
      const tx = new Transaction({
        feePayer: p.publicKey,
        recentBlockhash: vm.latestBlockhash(),
      }).add(matchIx(id, p.publicKey, match, data))
      tx.sign(p)
      return vm.sendTransaction(tx)
    }
    for (const p of [host, guest]) vm.airdrop(p.publicKey, 1000000000n)
    assert.ok(act(guest, [2, 1, 0, 1, 3]) instanceof FailedTransactionMetadata)
    const result = act(host, [2, 1, 0, 1, 3])
    if (result instanceof FailedTransactionMetadata) assert.fail(result.toString())
    assert.ok(act(host, [2, 1, 0, 1, 4]) instanceof FailedTransactionMetadata)
    assert.deepEqual(
      Array.from(vm.getAccount(match)!.data.slice(65)),
      Array.from(game.preview(board, [[0, 1, 3]])!),
    )
  },
)
