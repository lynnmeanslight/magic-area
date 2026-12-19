import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js'
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
} from '@solana/spl-token'
import { assertDevnet, base, meta, transact, validatorIdentity, type Player } from './devnet'

export const USDC = new PublicKey('4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU')
export const CAP = 16
const writable = (key: PublicKey) => meta(key, true)
const wallet = (key: PublicKey) => meta(key, true, true)
const token = meta(TOKEN_PROGRAM_ID)
const system = meta(SystemProgram.programId)
export const associated = (owner: PublicKey, mint = USDC) =>
  getAssociatedTokenAddressSync(mint, owner, true)
const derive = (program: PublicKey, prefix: string, ...seeds: Uint8Array[]) =>
  PublicKey.findProgramAddressSync([Buffer.from(prefix), ...seeds], program)[0]
export const runAddress = (id: PublicKey, cup: PublicKey, user: PublicKey) =>
  derive(id, 'arena', user.toBytes(), cup.toBytes())
export const edition = (id: PublicKey, battle: PublicKey) => derive(id, 'edition', battle.toBytes())
const artwork = (id: PublicKey, mint: PublicKey) => derive(id, 'art', mint.toBytes())
const ensureAccount = (payer: PublicKey, owner: PublicKey, mint = USDC) =>
  createAssociatedTokenAccountIdempotentInstruction(payer, associated(owner, mint), owner, mint)
export function parseAmount(input: string) {
  if (!/^\d{1,14}(\.\d{1,6})?$/.test(input))
    throw Error('Enter a positive USDC amount with up to six decimal places.')
  const [units, fraction = ''] = input.split('.')
  const n = BigInt(units) * 1000000n + BigInt(fraction.padEnd(6, '0'))
  if (n <= 0n || n > 18446744073709551615n) throw Error('Amount is outside the USDC token range.')
  return n
}
export function usdc(n: bigint) {
  return (
    String(n / 1000000n) +
    ('.' + String(n % 1000000n).padStart(6, '0')).replace(/0+$/, '').replace(/\.$/, '')
  )
}
export function sponsorInstructions(
  id: PublicKey,
  owner: PublicKey,
  value: bigint,
  seconds: number,
  validator: PublicKey,
  nonce: Uint8Array,
) {
  if (
    nonce.length !== 8 ||
    value <= 0n ||
    !Number.isInteger(seconds) ||
    seconds < 300 ||
    seconds > 604800
  )
    throw Error('Invalid competition settings.')
  const cup = derive(id, 'cup', owner.toBytes(), nonce)
  const data = Buffer.alloc(53)
  data[0] = 9
  data.set(nonce, 1)
  data.writeBigUInt64LE(value, 9)
  data.writeUInt32LE(seconds, 17)
  data.set(validator.toBytes(), 21)
  const fund = new TransactionInstruction({
    programId: id,
    data,
    keys: [
      wallet(owner),
      writable(cup),
      meta(USDC),
      writable(associated(owner)),
      writable(associated(cup)),
      token,
      system,
    ],
  })
  return { cup, instructions: [ensureAccount(owner, cup), fund] }
}
export function scoreInstruction(
  id: PublicKey,
  payer: PublicKey,
  cup: PublicKey,
  battle: PublicKey,
) {
  return new TransactionInstruction({
    programId: id,
    data: Buffer.from([10]),
    keys: [wallet(payer), writable(cup), meta(battle)],
  })
}
export function rewardInstructions(
  id: PublicKey,
  payer: PublicKey,
  cup: PublicKey,
  sponsor: PublicKey,
  recipient: PublicKey,
) {
  return [
    ensureAccount(payer, recipient),
    new TransactionInstruction({
      programId: id,
      data: Buffer.from([11]),
      keys: [
        wallet(payer),
        writable(cup),
        meta(USDC),
        writable(associated(cup)),
        writable(associated(recipient)),
        token,
        writable(sponsor),
      ],
    }),
  ]
}
export function collectInstruction(
  id: PublicKey,
  owner: PublicKey,
  battle: PublicKey,
  hero: number,
) {
  const mint = edition(id, battle)
  return new TransactionInstruction({
    programId: id,
    data: Buffer.from([8, hero]),
    keys: [
      wallet(owner),
      meta(battle),
      writable(mint),
      writable(artwork(id, mint)),
      writable(associated(owner, mint)),
      token,
      meta(ASSOCIATED_TOKEN_PROGRAM_ID),
      system,
    ],
  })
}
export type Standing = { player: string; points: number }
export type Cup = {
  address: string
  sponsor: string
  validator: string
  ends: number
  amount: bigint
  paid: boolean
  standings: Standing[]
}
export function decodeCup(id: PublicKey, key: PublicKey, data: Buffer): Cup {
  if (data.length !== 642 || data.toString('ascii', 0, 8) !== 'MACUP001' || data[96] > CAP)
    throw Error('Invalid tournament account.')
  const sponsor = new PublicKey(data.subarray(8, 40))
  if (!derive(id, 'cup', sponsor.toBytes(), data.subarray(40, 48)).equals(key))
    throw Error('Tournament address mismatch.')
  const standings = Array.from({ length: data[96] }, (_, i) => {
    const start = 98 + i * 34
    return {
      player: new PublicKey(data.subarray(start, start + 32)).toBase58(),
      points: data.readUInt16LE(start + 32),
    }
  }).sort((a, b) => b.points - a.points)
  return {
    address: key.toBase58(),
    sponsor: sponsor.toBase58(),
    validator: new PublicKey(data.subarray(48, 80)).toBase58(),
    ends: Number(data.readBigInt64LE(88)) * 1000,
    amount: data.readBigUInt64LE(80),
    paid: !!data[97],
    standings,
  }
}
export const beneficiary = (cup: Cup) =>
  cup.standings[0]?.points ? cup.standings[0].player : cup.sponsor
export async function listCups(program: string) {
  const id = new PublicKey(program)
  await assertDevnet()
  const accounts = await base.getProgramAccounts(id, { filters: [{ dataSize: 642 }] })
  return accounts
    .map(({ pubkey, account }) => decodeCup(id, pubkey, account.data))
    .sort((a, b) => Number(a.paid) - Number(b.paid) || b.ends - a.ends)
}
export async function loadCup(program: string, address: string) {
  await assertDevnet()
  const id = new PublicKey(program),
    key = new PublicKey(address)
  const account = await base.getAccountInfo(key)
  if (!account?.owner.equals(id)) throw Error('Tournament not found on devnet.')
  return decodeCup(id, key, account.data)
}
export async function sponsor(p: Player, program: string, value: string, duration: number) {
  const amount = parseAmount(value)
  const { cup, instructions } = sponsorInstructions(
    new PublicKey(program),
    p.key,
    amount,
    duration,
    await validatorIdentity(),
    crypto.getRandomValues(new Uint8Array(8)),
  )
  await assertDevnet()
  const account = await base.getAccountInfo(associated(p.key))
  if (!account?.owner.equals(TOKEN_PROGRAM_ID) || account.data.readBigUInt64LE(64) < amount)
    throw Error('Insufficient devnet USDC. Use the Circle testnet faucet first.')
  const signature = await transact(p, instructions)
  return { signature, address: cup.toBase58() }
}
export async function postScore(p: Player, program: string, cup: Cup) {
  const id = new PublicKey(program),
    key = new PublicKey(cup.address)
  const run = runAddress(id, key, p.key)
  await assertDevnet()
  const account = await base.getAccountInfo(run)
  if (!account?.owner.equals(id) || account.data.length !== 196)
    throw Error(
      'Resume your run and commit the result. Wait for devnet confirmation before posting.',
    )
  if (!isWin(account.data, p.key))
    throw Error('Only a winning run can post a score. Losses, draws and forfeits do not count.')
  return transact(p, [scoreInstruction(id, p.key, key, run)])
}
export async function pay(p: Player, program: string, cup: Cup) {
  // Fetch final standings before asking the wallet to create a recipient account.
  const final = await loadCup(program, cup.address)
  if (final.paid) throw Error('This cup has already paid out. Refresh to see the result.')
  return transact(
    p,
    rewardInstructions(
      new PublicKey(program),
      p.key,
      new PublicKey(final.address),
      new PublicKey(final.sponsor),
      new PublicKey(beneficiary(final)),
    ),
  )
}
function isWin(d: Buffer, owner: PublicKey) {
  const side = d[86] - 1
  if (
    ![0, 1].includes(side) ||
    !new PublicKey(d.subarray(side * 32, side * 32 + 32)).equals(owner) ||
    d[195] !== 1 ||
    d[64] ||
    d[114] !== 1 ||
    d[83] < 1 ||
    d[83] > 20
  )
    return false
  const hp = (n: number) => d.subarray(65 + n * 3, 68 + n * 3).reduce((a, b) => a + b, 0)
  const won = hp(side),
    lost = hp(1 - side)
  return won > 0 && (lost === 0 || (d[83] === 20 && d[84] === 1 && won > lost))
}
export async function claimable(program: string, owner: PublicKey, address: string) {
  const id = new PublicKey(program),
    battle = new PublicKey(address)
  await assertDevnet()
  const [acc, mint] = await base.getMultipleAccountsInfo([battle, edition(id, battle)])
  if (!acc?.owner.equals(id) || acc.data.length !== 196)
    throw Error('Commit a V2 or newer match to devnet before claiming a card.')
  const d = acc.data
  const side = d[86] - 1
  if (!isWin(d, owner))
    throw Error('Claim a card after winning by knockout or points. Forfeits do not count.')
  if (mint?.owner.equals(TOKEN_PROGRAM_ID))
    throw Error('This match already issued its card. Check your collection.')
  const start = 108 + side * 3
  return { address, team: [...d.subarray(start, start + 3)], round: d[83] }
}
export async function collect(p: Player, program: string, address: string, hero: number) {
  return transact(p, [
    collectInstruction(new PublicKey(program), p.key, new PublicKey(address), hero),
  ])
}
export type Card = {
  hero: number
  round: number
  mint: string
  battle: string
  ownerAccount: string
  winner: string
}
export async function collection(program: string, owner: PublicKey) {
  const id = new PublicKey(program)
  await assertDevnet()
  const result = await base.getTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID })
  const candidates = result.value.filter(
    ({ account }) => account.data.length === 165 && account.data.readBigUInt64LE(64) === 1n,
  )
  const cards: Card[] = []
  for (let start = 0; start < candidates.length; start += 80) {
    const batch = candidates.slice(start, start + 80)
    const mints = batch.map(({ account }) => new PublicKey(account.data.subarray(0, 32)))
    const records = await base.getMultipleAccountsInfo(mints.map((m) => artwork(id, m)))
    records.forEach((record, i) => {
      if (
        !record?.owner.equals(id) ||
        record.data.length !== 74 ||
        record.data.toString('ascii', 0, 8) !== 'MACARD01'
      )
        return
      const d = record.data,
        battle = new PublicKey(d.subarray(8, 40))
      if (!edition(id, battle).equals(mints[i])) return
      cards.push({
        hero: d[72],
        round: d[73],
        mint: mints[i].toBase58(),
        battle: battle.toBase58(),
        ownerAccount: batch[i].pubkey.toBase58(),
        winner: new PublicKey(d.subarray(40, 72)).toBase58(),
      })
    })
  }
  return cards
}
export function giftInstructions(
  owner: PublicKey,
  source: PublicKey,
  mint: PublicKey,
  to: PublicKey,
) {
  if (to.equals(owner) || to.equals(PublicKey.default) || !PublicKey.isOnCurve(to.toBytes()))
    throw Error('Enter another player’s wallet address.')
  return [
    ensureAccount(owner, to, mint),
    createTransferCheckedInstruction(source, mint, associated(to, mint), owner, 1n, 0),
  ]
}
export async function gift(p: Player, card: Card, address: string) {
  return transact(
    p,
    giftInstructions(
      p.key,
      new PublicKey(card.ownerAccount),
      new PublicKey(card.mint),
      new PublicKey(address),
    ),
  )
}
