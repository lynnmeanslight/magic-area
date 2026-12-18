import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { address, assertAccountExists, lamports, getTransactionDecoder } from '@solana/kit'
import { LiteSVM, FailedTransactionMetadata } from 'litesvm'
import { Keypair, PublicKey, Transaction, Connection } from '@solana/web3.js'
import { engine } from '../src/game'
import { createIx, matchIx, openMatch } from '../src/devnet'
import { DEVNET_PROGRAM_ID } from '../src/config'

const id = new PublicKey(DEVNET_PROGRAM_ID)
const game = engine(readFileSync('public/game.wasm'))
const binary = readFileSync(process.env.MAGIC_AREA_SBF || 'program/prebuilt/magic_area.so')
const lineup = [6, 7, 10, 3, 4, 5]
const publicBytes = (p: Keypair) => Array.from(p.publicKey.toBytes())
const host = Keypair.generate(),
  guest = Keypair.generate(),
  key = Keypair.generate(),
  replacement = Keypair.generate()
function fixture(ready = true) {
  const vm = new LiteSVM()
  vm.addProgram(address(DEVNET_PROGRAM_ID), binary)
  for (const p of [host, guest, key, replacement])
    vm.airdrop(address(p.publicKey.toBase58()), lamports(100000000n))
  const match = Keypair.generate().publicKey
  const data = Buffer.alloc(196)
  host.publicKey.toBuffer().copy(data)
  guest.publicKey.toBuffer().copy(data, 32)
  const initial = game.draft(lineup)
  const board = ready ? game.roll(initial) : initial
  data.set(board, 65)
  data[195] = Number(ready)
  const seed = (pub: PublicKey) =>
    vm.setAccount({
      address: address(pub.toBase58()),
      lamports: lamports(10000000n),
      programAddress: address(DEVNET_PROGRAM_ID),
      space: 196n,
      executable: false,
      data,
    })
  seed(match)
  function act(p: Keypair, bytes: number[], target = match) {
    vm.expireBlockhash()
    const tx = new Transaction({
      feePayer: p.publicKey,
      recentBlockhash: vm.latestBlockhash(),
    }).add(matchIx(id, p.publicKey, target, bytes))
    tx.sign(p)
    return vm.sendTransaction(getTransactionDecoder().decode(tx.serialize()))
  }
  function bytes() {
    const account = vm.getAccount(address(match.toBase58()))
    assertAccountExists(account)
    return Buffer.from(account.data)
  }
  return { vm, act, board, bytes, seed }
}
function ok(result: ReturnType<ReturnType<typeof fixture>['act']>) {
  if (result instanceof FailedTransactionMetadata) assert.fail(result.toString())
}
const turn = [2, 1, 0, 0, 3, 1, 0, 3, 2, 0, 3]
test('signed V2 turns match WASM and grants cannot authorize other matches, owners, forfeits, or replays', () => {
  const { vm, act, board, bytes, seed } = fixture()
  const second = Keypair.generate().publicKey
  seed(second)
  ok(act(host, [5, ...publicBytes(key)]))
  assert.equal(bytes().readBigInt64LE(147), vm.getClock().unixTimestamp + 1800n)
  for (const opcode of [
    [3],
    [4],
    [5, ...publicBytes(replacement)],
    [6],
    [7, 1, 2, 3, ...publicBytes(replacement)],
  ])
    assert.ok(act(key, opcode) instanceof FailedTransactionMetadata)
  assert.ok(act(guest, [5, ...publicBytes(key)]) instanceof FailedTransactionMetadata)
  assert.ok(act(key, turn, second) instanceof FailedTransactionMetadata)
  assert.ok(act(key, [2, 1, 3, 0, 0]) instanceof FailedTransactionMetadata)
  ok(act(key, turn))
  const expected = game.preview(board, [
    [0, 0, 3],
    [1, 0, 3],
    [2, 0, 3],
  ])!
  assert.deepEqual([...bytes().subarray(65, 115)], [...expected])
  assert.ok(act(key, turn) instanceof FailedTransactionMetadata)
})
test('replacement, revocation and exact expiry disable old keys and retain wallet access', () => {
  const { vm, act, bytes } = fixture()
  ok(act(host, [5, ...publicBytes(key)]))
  ok(act(host, [5, ...publicBytes(replacement)]))
  assert.ok(act(key, turn) instanceof FailedTransactionMetadata)
  ok(act(host, [6]))
  assert.ok(
    bytes()
      .subarray(115, 155)
      .every((x) => x === 0),
  )
  assert.ok(act(replacement, turn) instanceof FailedTransactionMetadata)
  ok(act(host, [5, ...publicBytes(key)]))
  const clock = vm.getClock()
  clock.unixTimestamp = bytes().readBigInt64LE(147)
  vm.setClock(clock)
  assert.ok(act(key, turn) instanceof FailedTransactionMetadata)
  ok(act(host, turn))
})
test('the invited wallet alone can lock a valid squad and a separate session once', () => {
  const { act, bytes } = fixture(false)
  const join = [7, 8, 9, 11, ...publicBytes(key)]
  assert.ok(act(host, join) instanceof FailedTransactionMetadata)
  assert.ok(act(guest, [7, 0, 0, 1, ...publicBytes(key)]) instanceof FailedTransactionMetadata)
  assert.ok(act(guest, [7, 0, 1, 12, ...publicBytes(key)]) instanceof FailedTransactionMetadata)
  ok(act(guest, join))
  assert.equal(bytes()[195], 1)
  assert.deepEqual([...bytes().subarray(65, 115)], [...game.draft([6, 7, 10, 8, 9, 11])])
  assert.deepEqual([...bytes().subarray(155, 187)], publicBytes(key))
  assert.ok(act(guest, join) instanceof FailedTransactionMetadata)
})

test('CPU match client requests wallet signatures only at creation and settlement', async (t) => {
  const validator = Keypair.generate().publicKey
  const blockhash = Keypair.generate().publicKey.toBase58()
  const approvals: number[] = [],
    sent: number[] = []
  let match: PublicKey, delegate: PublicKey
  const data = Buffer.alloc(196)
  t.mock.method(
    Connection.prototype,
    'getGenesisHash',
    async () => 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1',
  )
  t.mock.method(Connection.prototype, 'getLatestBlockhash', async () => ({
    blockhash,
    lastValidBlockHeight: 999,
  }))
  t.mock.method(Connection.prototype, 'getAccountInfo', async (pk: PublicKey) => {
    if (pk.equals(id)) return { executable: true }
    assert.ok(pk.equals(match))
    return { owner: id, data }
  })
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(JSON.stringify({ result: { identity: validator.toBase58() } })),
  )
  t.mock.method(Connection.prototype, 'getSignatureStatus', async () => ({
    value: { confirmationStatus: 'confirmed' },
  }))
  t.mock.method(Connection.prototype, 'sendRawTransaction', async (raw: Buffer) => {
    const tx = Transaction.from(raw)
    assert.ok(tx.verifySignatures())
    const ix = tx.instructions[1]
    assert.ok(ix.programId.equals(id))
    const op = ix.data[0]
    sent.push(op)
    if (op === 0) {
      assert.equal(ix.data.length, 111)
      match = ix.keys[1].pubkey
      delegate = new PublicKey(ix.data.subarray(79))
      assert.ok(!delegate.equals(host.publicKey))
      assert.deepEqual([...ix.data.subarray(73, 79)], lineup)
      data.set(host.publicKey.toBytes())
      data.set(game.draft(lineup), 65)
      data.set(delegate.toBytes(), 115)
      data.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000) + 1800), 147)
      data[195] = 1
    }
    if (op === 3) data[86] = 1
    const signer = op === 1 || op === 2 ? delegate! : host.publicKey
    assert.ok(tx.feePayer?.equals(signer) && ix.keys[0].pubkey.equals(signer))
    return 'test'
  })
  const player = {
    key: host.publicKey,
    wallet: {
      connect: async () => ({ publicKey: host.publicKey }),
      signTransaction: async (tx: Transaction) => {
        approvals.push(tx.instructions[1].data[0])
        tx.sign(host)
        return tx
      },
    },
  }
  const session = await openMatch(player, DEVNET_PROGRAM_ID, '', '', () => {}, lineup, true)
  await session.roll()
  for (let r = 1; r <= 8; r++) await session.play(r, [[0, 0, 3]])
  const resumed = await openMatch(
    player,
    DEVNET_PROGRAM_ID,
    '',
    session.address,
    () => {},
    lineup,
    true,
  )
  await assert.rejects(resumed.play(9, [[0, 0, 3]]), /Session unavailable/)
  await session.settle()
  assert.deepEqual(approvals, [0, 3])
  assert.deepEqual(sent, [0, 1, ...Array(8).fill(2), 3])
})
