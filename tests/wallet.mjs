// Local integration test. Fake the wallet and RPCs, keep the client, signatures,
// and the CPU engine real. No private keys or external services are needed.
import { chromium } from 'playwright-core'
import { Keypair, Transaction, PublicKey } from '@solana/web3.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { engine } from '../src/game.ts'
import { DEVNET_PROGRAM_ID } from '../src/config.ts'

const game = engine(readFileSync('public/game.wasm'))
const wallet = Keypair.generate()
const validator = Keypair.generate().publicKey.toBase58()
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
})
const page = await browser.newPage({ reducedMotion: 'reduce' })
const approvals = [],
  submitted = [],
  errors = []
const data = Buffer.alloc(196)
const base = 'https://api.devnet.solana.com'
let session,
  match,
  settled = false,
  board

function fakeRpc(url, method, params) {
  const context = { slot: 44 }
  if (method === 'getGenesisHash') return 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
  if (method === 'getIdentity') return { identity: validator }
  if (method === 'getLatestBlockhash')
    return {
      context,
      value: { blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 400 },
    }
  if (method === 'getSignatureStatuses')
    return {
      context,
      value: [{ slot: 44, confirmations: 1, err: null, confirmationStatus: 'confirmed' }],
    }
  if (method === 'getAccountInfo') {
    const program = params[0] === DEVNET_PROGRAM_ID
    if (!program) {
      assert.equal(params[0], match)
      if (url.startsWith(base) && !settled) return { context, value: null }
    }
    return {
      context,
      value: {
        executable: program,
        owner: DEVNET_PROGRAM_ID,
        lamports: 2000000,
        data: [data.toString('base64'), 'base64'],
        rentEpoch: 0,
      },
    }
  }
  if (method === 'sendTransaction') {
    const tx = Transaction.from(Buffer.from(params[0], 'base64'))
    assert.ok(tx.verifySignatures())
    const ix = tx.instructions[1]
    assert.equal(ix.programId.toBase58(), DEVNET_PROGRAM_ID)
    const op = ix.data[0]
    submitted.push(op)
    assert.equal(url.startsWith(base), op === 0)
    if (op === 0) {
      match = ix.keys[1].pubkey.toBase58()
      data.set(wallet.publicKey.toBytes())
      board = game.draft([...ix.data.subarray(73, 79)])
      session = new PublicKey(ix.data.subarray(79))
      assert.ok(!session.equals(wallet.publicKey))
      data.set(session.toBytes(), 115)
      data.writeBigInt64LE(BigInt(Math.floor(Date.now() / 1000) + 1800), 147)
      data[195] = 1
    } else if (op === 1) {
      board = game.roll(board)
    } else if (op === 2) {
      assert.equal(ix.data[1], board[18])
      const q = []
      for (let i = 2; i < ix.data.length; i += 3) q.push([...ix.data.subarray(i, i + 3)])
      board = game.preview(board, q)
      if (!board[21]) board = game.bot(board)
      if (!board[21]) board = game.roll(board)
    } else if (op === 3) {
      assert.ok(board[21])
      settled = true
    } else assert.fail('Unexpected instruction ' + op)
    assert.ok(tx.feePayer.equals(op === 0 || op === 3 ? wallet.publicKey : session))
    data.set(board, 65)
    return '1'.repeat(64)
  }
  throw Error('Unhandled request ' + method)
}

try {
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.exposeFunction('approve', (bytes) => {
    const tx = Transaction.from(Buffer.from(bytes))
    approvals.push(tx.instructions[1].data[0])
    tx.sign(wallet)
    return Array.from(tx.serialize())
  })
  await page.addInitScript((key) => {
    window.phantom = {
      solana: {
        connect: async () => ({ publicKey: key }),
        signTransaction: async (tx) => {
          const bytes = await window.approve(
            Array.from(tx.serialize({ requireAllSignatures: false })),
          )
          return tx.constructor.from(new Uint8Array(bytes))
        },
      },
    }
  }, wallet.publicKey.toBase58())
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = request.url()
    if (!url.startsWith('https://')) return route.continue()
    try {
      const { id, method, params } = request.postDataJSON()
      const result = fakeRpc(url, method, params)
      await route.fulfill({ json: { jsonrpc: '2.0', id, result } })
    } catch (error) {
      errors.push(String(error))
      await route.abort()
    }
  })
  await page.goto(process.env.APP_URL || 'http://localhost:5173')
  await page.locator('.wallet').click()
  await page.getByRole('dialog').getByRole('button', { name: 'Connect wallet' }).click()
  await page.getByRole('button', { name: 'Create match' }).click()
  await page.getByText('Your turn', { exact: true }).waitFor()
  assert.deepEqual(approvals, [0])
  assert.deepEqual(submitted, [0, 1])
  for (let round = 1; round <= 20; round++) {
    await page.locator('.skill').first().click()
    await page.locator('.foe.target').first().click()
    await page.locator('.end .primary').click()
    await page.waitForFunction(
      (r) =>
        document.querySelector('dialog[open]') ||
        +document.querySelector('.turn div').textContent.slice(-2) > r,
      round,
    )
    if (await page.locator('dialog[open]').count()) break
  }
  assert.equal(approvals.length, 1)
  await page.getByRole('button', { name: 'Commit result' }).click()
  await page.getByText('Result confirmed on devnet.').waitFor()
  assert.deepEqual(approvals, [0, 3])
  assert.ok(settled)
  assert.deepEqual(errors, [])
  console.log(
    'Mock devnet battle',
    submitted.length - 3,
    'rounds, wallet approvals',
    approvals.length,
  )
} catch (error) {
  console.error(errors, submitted, await page.locator('body').innerText())
  throw error
} finally {
  await browser.close()
}
