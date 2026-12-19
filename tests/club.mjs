// Chromium signs with a temporary wallet. All token transactions run on the
// shipped binary and SPL programs in LiteSVM. No live RPCs or test funds.
import { chromium } from 'playwright-core'
import { address, getTransactionDecoder } from '@solana/kit'
import { Keypair, Transaction } from '@solana/web3.js'
import { FailedTransactionMetadata } from 'litesvm'
import assert from 'node:assert/strict'
import { setup, id } from './prize-fixture.ts'
import { edition, associated } from '../src/prizes.ts'
const {
  vm,
  sponsor,
  alice,
  finish,
  validator,
  balance,
  advance,
  sign,
  instructions,
  cup: secondCup,
} = setup()
let wallet = sponsor
const user = sponsor.publicKey
const battle = Keypair.generate().publicKey
finish(battle, user)
const mint = edition(id, battle)
const timer = vm.getClock()
timer.unixTimestamp = BigInt(Math.floor(Date.now() / 1000))
vm.setClock(timer)
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
})
const page = await browser.newPage({
  reducedMotion: 'reduce',
  viewport: { width: 390, height: 844 },
})
const errors = [],
  submitted = []
let cup
function account(key) {
  const a = vm.getAccount(address(key))
  if (!a?.exists) return null
  return {
    owner: a.programAddress,
    lamports: Number(a.lamports),
    executable: a.executable,
    rentEpoch: 0,
    data: [Buffer.from(a.data).toString('base64'), 'base64'],
  }
}
const listed = (pubkeys) =>
  pubkeys
    .map((pubkey) => ({ pubkey: pubkey.toBase58(), account: account(pubkey.toBase58()) }))
    .filter((a) => a.account)
function rpc(method, params) {
  const context = { slot: 9 }
  switch (method) {
    case 'getGenesisHash':
      return 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG'
    case 'getIdentity':
      return { identity: validator.toBase58() }
    case 'getAccountInfo':
      return { context, value: account(params[0]) }
    case 'getMultipleAccounts':
      return { context, value: params[0].map(account) }
    case 'getTokenAccountsByOwner':
      return { context, value: listed([associated(user), associated(user, mint)]) }
    case 'getProgramAccounts':
      return cup ? listed([cup]) : []
    case 'getLatestBlockhash':
      vm.expireBlockhash()
      return { context, value: { blockhash: vm.latestBlockhash(), lastValidBlockHeight: 1000 } }
    case 'getSignatureStatuses':
      return {
        context,
        value: [{ slot: 9, err: null, confirmations: 1, confirmationStatus: 'confirmed' }],
      }
    case 'sendTransaction': {
      const raw = Buffer.from(params[0], 'base64')
      const tx = Transaction.from(raw)
      assert.ok(tx.verifySignatures())
      const ix = tx.instructions.at(-1)
      const outcome = vm.sendTransaction(getTransactionDecoder().decode(raw))
      if (outcome instanceof FailedTransactionMetadata) assert.fail(outcome.toString())
      const op = ix.programId.equals(id) ? ix.data[0] : 'gift'
      submitted.push(op)
      if (op === 9) cup = ix.keys[1].pubkey
      // Replace the delegated account with a simulated settled winning board.
      // Registration, posting, custody and payout execute in the real binary.
      if (op === 12) finish(ix.keys[1].pubkey, wallet.publicKey, 5, [...ix.data.subarray(73, 79)])
      return '1'.repeat(64)
    }
    default:
      throw Error('Unhandled RPC ' + method)
  }
}
try {
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.exposeFunction('approve', (bytes) => {
    const tx = Transaction.from(Buffer.from(bytes))
    tx.sign(wallet)
    return Array.from(tx.serialize())
  })
  await page.exposeFunction('walletKey', () => wallet.publicKey.toBase58())
  await page.addInitScript(() => {
    window.phantom = {
      solana: {
        connect: async () => ({ publicKey: await window.walletKey() }),
        signTransaction: async (tx) =>
          tx.constructor.from(
            new Uint8Array(
              await window.approve(Array.from(tx.serialize({ requireAllSignatures: false }))),
            ),
          ),
      },
    }
  })
  await page.route('**/*', async (route) => {
    const request = route.request()
    if (!request.url().startsWith('https://')) return route.continue()
    try {
      const { id, method, params } = request.postDataJSON()
      const result = rpc(method, params)
      await route.fulfill({ json: { jsonrpc: '2.0', id, result } })
    } catch (e) {
      errors.push(String(e))
      await route.abort()
    }
  })
  await page.goto(process.env.APP_URL || 'http://localhost:5173')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('Cards')
  await page.locator('.club .primary').click()
  await page.getByLabel('Winning match address').fill(battle.toBase58())
  await click('Check win')
  await page.locator('.chooseCard button').last().click()
  await page.locator('.club .primary').click()
  await page.locator('.editionDetail').waitFor()
  assert.equal(balance(user, mint), 1n)
  await page.getByLabel('Recipient wallet').fill(alice.publicKey.toBase58())
  await page.locator('.club .secondary').click()
  await page.getByText(/Card sent to/).waitFor()
  assert.equal(balance(alice.publicKey, mint), 1n)
  await click('Close')
  await click('Cups')
  await click('Sponsor a cup')
  await page.getByPlaceholder('e.g. 10.50').fill('1.25')
  await click('5 min')
  await click('Fund 1.25 USDC')
  await page.locator('.copyCup').waitFor()
  assert.equal(balance(cup), 1250000n)
  assert.equal(balance(user), 8750000n)
  await click('Close')
  advance()
  await page.clock.setFixedTime(new Date(Date.now() + 600000))
  await click('Cups')
  await page.locator('button.cupRow').click()
  await click('Finalize pool')
  await page.getByText(/Refunded to/).waitFor()
  assert.equal(balance(user), 10000000n)
  // A different wallet can enter a second funded cup without any USDC.
  sign(sponsor, instructions)
  cup = secondCup
  wallet = alice
  await page.reload()
  await click('Cups')
  await page.locator('button.cupRow').click()
  await page.locator('.club .primary').click()
  await click('Enter free · Start run')
  await click('Post cup score')
  await click('Post winning score')
  await page.getByText('Score posted. Check the standings after the deadline.').waitFor()
  advance()
  await page.clock.setFixedTime(new Date(Number(vm.getClock().unixTimestamp) * 1000 + 1000))
  await click('Finalize pool')
  await page.getByText(/Prize paid to/).waitFor()
  assert.equal(balance(alice.publicKey), 2500000n)
  assert.deepEqual(submitted, [8, 'gift', 9, 11, 12, 10, 11])
  assert.deepEqual(errors, [])
  console.log(
    'Mobile wallets minted and sent a foil, sponsored and entered cups, posted a score, and finalized both a payout and a refund in LiteSVM.',
  )
} catch (error) {
  console.error(errors, submitted, await page.locator('body').innerText())
  throw error
} finally {
  await browser.close()
}
