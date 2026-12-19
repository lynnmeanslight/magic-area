import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { address, assertAccountExists, lamports, getTransactionDecoder } from '@solana/kit'
import { LiteSVM, FailedTransactionMetadata } from 'litesvm'
import {
  Keypair,
  PublicKey,
  Transaction,
  ComputeBudgetProgram,
  type TransactionInstruction,
} from '@solana/web3.js'
import { MintLayout, AccountLayout, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { DELEGATION_PROGRAM_ID } from '@magicblock-labs/ephemeral-rollups-sdk'
import { engine } from '../src/game'
import { DEVNET_PROGRAM_ID } from '../src/config'
import { USDC, associated, sponsorInstructions } from '../src/prizes'
export const id = new PublicKey(DEVNET_PROGRAM_ID)
const binary = readFileSync(process.env.MAGIC_AREA_SBF || 'program/prebuilt/magic_area.so')
const game = engine(readFileSync('public/game.wasm'))
const addr = (p: PublicKey) => address(p.toBase58())
export function setup() {
  const vm = new LiteSVM()
  vm.addProgram(addr(id), binary)
  vm.addProgram(addr(DELEGATION_PROGRAM_ID), readFileSync('tests/stubs/delegation.so'))
  const sponsor = Keypair.generate(),
    alice = Keypair.generate(),
    bob = Keypair.generate()
  const validator = Keypair.generate().publicKey
  for (const p of [sponsor, alice, bob]) vm.airdrop(addr(p.publicKey), lamports(2000000000n))
  function set(key: PublicKey, owner: PublicKey, data: Buffer) {
    vm.setAccount({
      address: addr(key),
      programAddress: addr(owner),
      data,
      space: BigInt(data.length),
      lamports: lamports(20000000n),
      executable: false,
    })
  }
  function read(key: PublicKey) {
    const acc = vm.getAccount(addr(key))
    assertAccountExists(acc)
    return Buffer.from(acc.data)
  }
  function sign(payer: Keypair, ix: TransactionInstruction[], success = true) {
    vm.expireBlockhash()
    const tx = new Transaction({
      feePayer: payer.publicKey,
      recentBlockhash: vm.latestBlockhash(),
    }).add(ComputeBudgetProgram.setComputeUnitLimit({ units: 500000 }), ...ix)
    tx.sign(payer)
    const result = vm.sendTransaction(getTransactionDecoder().decode(tx.serialize()))
    if (success && result instanceof FailedTransactionMetadata) assert.fail(result.toString())
    if (!success) assert.ok(result instanceof FailedTransactionMetadata)
  }
  const mint = Buffer.alloc(MintLayout.span)
  mint[44] = 6
  mint[45] = 1
  mint.writeBigUInt64LE(10000000n, 36)
  set(USDC, TOKEN_PROGRAM_ID, mint)
  const funds = Buffer.alloc(AccountLayout.span)
  funds.set(USDC.toBytes())
  funds.set(sponsor.publicKey.toBytes(), 32)
  funds.writeBigUInt64LE(10000000n, 64)
  funds[108] = 1
  set(associated(sponsor.publicKey), TOKEN_PROGRAM_ID, funds)
  const { cup, instructions } = sponsorInstructions(
    id,
    sponsor.publicKey,
    2500000n,
    600,
    validator,
    new Uint8Array(8),
  )
  function finish(key: PublicKey, player: PublicKey, round = 5, roster = [6, 7, 8, 3, 4, 5]) {
    const data = Buffer.alloc(196)
    data.set(player.toBytes())
    const b = game.draft(roster)
    b.fill(0, 3, 6)
    b[21] = 1
    b[18] = round
    data.set(b, 65)
    data[195] = 1
    set(key, id, data)
  }
  function advance() {
    const c = vm.getClock()
    c.unixTimestamp += 600n
    vm.setClock(c)
  }
  const balance = (wallet: PublicKey, mint = USDC) =>
    AccountLayout.decode(read(associated(wallet, mint))).amount
  return {
    vm,
    sponsor,
    alice,
    bob,
    validator,
    set,
    read,
    sign,
    cup,
    instructions,
    finish,
    advance,
    balance,
  }
}
