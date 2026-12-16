import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { address, assertAccountExists, getTransactionDecoder, lamports } from '@solana/kit'
import { LiteSVM, FailedTransactionMetadata } from 'litesvm'
import { Keypair, PublicKey, Transaction } from '@solana/web3.js'
import { DEVNET_PROGRAM_ID } from '../src/config'
import { createIx, matchIx } from '../src/devnet'
import { engine } from '../src/game'
const path = process.env.MAGIC_AREA_SBF || 'program/prebuilt/magic_area.so'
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
test('compiled Solana program executes signed first turn and rejects duplicate and unauthorized actions', () => {
  const vm = new LiteSVM()
  const id = new PublicKey(DEVNET_PROGRAM_ID),
    host = Keypair.generate(),
    guest = Keypair.generate()
  const binary = readFileSync(path)
  // ELF64 e_flags identifies the sBPF version accepted by the loader.
  assert.equal(binary.readUInt32LE(48), 3, 'Expected sBPF v3. Rebuild with npm run sbf.')
  const programAddress = address(id.toBase58())
  vm.addProgram(programAddress, binary)
  const game = engine(readFileSync('public/game.wasm'))
  const { match } = createIx(id, host.publicKey, guest.publicKey, random(), new Uint8Array(8))
  const board = game.roll(game.initial())
  const matchAddress = address(match.toBase58())
  const data = Buffer.concat([
    host.publicKey.toBuffer(),
    guest.publicKey.toBuffer(),
    Buffer.from([0]),
    board,
  ])
  vm.setAccount({
    address: matchAddress,
    lamports: lamports(10000000n),
    programAddress,
    space: BigInt(data.byteLength),
    executable: false,
    data,
  })
  const act = (p: Keypair, data: number[]) => {
    const tx = new Transaction({
      feePayer: p.publicKey,
      recentBlockhash: vm.latestBlockhash(),
    }).add(matchIx(id, p.publicKey, match, data))
    tx.sign(p)
    return vm.sendTransaction(getTransactionDecoder().decode(tx.serialize()))
  }
  for (const p of [host, guest]) vm.airdrop(address(p.publicKey.toBase58()), lamports(1000000000n))
  assert.ok(act(guest, [2, 1, 0, 1, 3]) instanceof FailedTransactionMetadata)
  const result = act(host, [2, 1, 0, 1, 3])
  if (result instanceof FailedTransactionMetadata) assert.fail(result.toString())
  assert.ok(act(host, [2, 1, 0, 1, 4]) instanceof FailedTransactionMetadata)
  const account = vm.getAccount(matchAddress)
  assertAccountExists(account)
  assert.deepEqual(
    Array.from(account.data.slice(65)),
    Array.from(game.preview(board, [[0, 1, 3]])!),
  )
})
