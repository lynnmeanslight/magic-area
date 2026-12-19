import {
  PublicKey,
  Keypair,
  Transaction,
  TransactionInstruction,
  Connection,
  ComputeBudgetProgram,
  SystemProgram,
  SYSVAR_SLOT_HASHES_PUBKEY,
} from '@solana/web3.js'
import {
  DELEGATION_PROGRAM_ID,
  MAGIC_CONTEXT_ID,
  MAGIC_PROGRAM_ID,
  delegateBufferPdaFromDelegatedAccountAndOwnerProgram,
  delegationRecordPdaFromDelegatedAccount,
  delegationMetadataPdaFromDelegatedAccount,
} from '@magicblock-labs/ephemeral-rollups-sdk'
import type { Move } from './game'

type Wallet = {
  connect: () => Promise<{ publicKey: PublicKey }>
  signTransaction: (tx: Transaction) => Promise<Transaction>
}
export async function connect() {
  const injected = window as Window & {
    phantom?: { solana?: Wallet }
    solana?: Wallet
    solflare?: Wallet
  }
  const wallet = injected.phantom?.solana ?? injected.solana ?? injected.solflare
  if (!wallet)
    throw Error(
      'No Solana wallet detected. Open in a browser with Phantom or Solflare and select Devnet.',
    )
  const { publicKey } = await wallet.connect()
  return { wallet, key: new PublicKey(publicKey) }
}
export type Player = Awaited<ReturnType<typeof connect>>
const queue = new PublicKey('5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc')
const vrf = new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz')
export const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
  pubkey,
  isWritable,
  isSigner,
})
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export function createIx(
  programId: PublicKey,
  host: PublicKey,
  guest: PublicKey,
  validator: PublicKey,
  nonce: Uint8Array,
  v2?: { roster: number[]; session: PublicKey; cup?: PublicKey },
) {
  const match = PublicKey.findProgramAddressSync(
    [Buffer.from('arena'), host.toBuffer(), v2?.cup?.toBuffer() ?? nonce],
    programId,
  )[0]
  const ix = new TransactionInstruction({
    programId,
    keys: [
      meta(host, true, true),
      meta(match, true),
      meta(programId),
      meta(delegateBufferPdaFromDelegatedAccountAndOwnerProgram(match, programId), true),
      meta(delegationRecordPdaFromDelegatedAccount(match), true),
      meta(delegationMetadataPdaFromDelegatedAccount(match), true),
      meta(DELEGATION_PROGRAM_ID),
      meta(SystemProgram.programId),
      ...(v2?.cup ? [meta(v2.cup, true)] : []),
    ],
    data: Buffer.from([
      v2?.cup ? 12 : 0,
      ...nonce,
      ...guest.toBytes(),
      ...validator.toBytes(),
      ...(v2 ? [...v2.roster, ...v2.session.toBytes()] : []),
    ]),
  })
  return { match, ix }
}
export function matchIx(programId: PublicKey, player: PublicKey, match: PublicKey, data: number[]) {
  const identity = PublicKey.findProgramAddressSync([Buffer.from('identity')], programId)[0]
  const extra =
    data[0] >= 5
      ? []
      : data[0] >= 3
        ? [meta(MAGIC_CONTEXT_ID, true), meta(MAGIC_PROGRAM_ID)]
        : [
            meta(identity),
            meta(queue, true),
            meta(SystemProgram.programId),
            meta(SYSVAR_SLOT_HASHES_PUBKEY),
            meta(vrf),
          ]
  return new TransactionInstruction({
    programId,
    keys: [meta(player, true, true), meta(match, true), ...extra],
    data: Buffer.from(data),
  })
}
const endpoint = import.meta.env?.VITE_ER_RPC || 'https://devnet-as.magicblock.app'
export const base = new Connection(
  import.meta.env?.VITE_SOLANA_RPC || 'https://api.devnet.solana.com',
  'confirmed',
)
const er = new Connection(endpoint, 'confirmed')
async function send(
  conn: Connection,
  p: Player,
  ix: TransactionInstruction,
  key?: Keypair,
  before: TransactionInstruction[] = [],
) {
  if (
    key &&
    (conn !== er || ![1, 2].includes(ix.data[0]) || !key.publicKey.equals(ix.keys[0].pubkey))
  )
    throw Error('Invalid session action.')
  const latest = await conn.getLatestBlockhash()
  const tx = new Transaction({ feePayer: key?.publicKey ?? p.key, ...latest }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 500000 }),
    ...before,
    ix,
  )
  if (key) tx.sign(key)
  const signed = key ? tx : await p.wallet.signTransaction(tx)
  const signature = await conn.sendRawTransaction(signed.serialize(), { skipPreflight: false })
  for (let i = 0; i < 45; i++) {
    const status = (await conn.getSignatureStatus(signature)).value
    if (status?.err) throw Error('Transaction failed: ' + JSON.stringify(status.err))
    if (status && status.confirmationStatus !== 'processed') return signature
    await wait(900)
  }
  throw Error('Confirmation timed out. Check your match before retrying. ' + signature)
}
export async function assertDevnet() {
  if (!(await base.getGenesisHash()).startsWith('EtWTRABZaYq6iMfeYKouRu166VU2xqa1'))
    throw Error('Expected Solana devnet.')
}
export async function transact(p: Player, instructions: TransactionInstruction[]) {
  await assertDevnet()
  if (!instructions.length) throw Error('No action selected.')
  return send(base, p, instructions[instructions.length - 1], undefined, instructions.slice(0, -1))
}
export async function validatorIdentity() {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getIdentity', params: [] }),
  })
  const { result } = await response.json()
  if (!result?.identity) throw Error('Could not identify the MagicBlock validator.')
  return new PublicKey(result.identity)
}
export async function openMatch(
  p: Player,
  id: string,
  opponent: string,
  resume: string,
  onAddress: (s: string) => void,
  roster: number[],
  useSession: boolean,
  cup?: { address: string; validator: string },
) {
  const program = new PublicKey(id)
  await assertDevnet()
  if (!(await base.getAccountInfo(program))?.executable)
    throw Error('Game program is not deployed on devnet at this address.')
  let match: PublicKey
  // Never persist a secret. A reload requires a fresh wallet grant to play silently.
  let key = !resume && useSession ? Keypair.generate() : undefined
  if (resume) {
    match = new PublicKey(resume)
  } else {
    const guest = opponent ? new PublicKey(opponent) : PublicKey.default
    if (guest.equals(p.key)) throw Error('Enter a different opponent wallet.')
    const validator = await validatorIdentity()
    if (cup && cup.validator !== validator.toBase58())
      throw Error('This cup uses another MagicBlock validator. Check your VITE_ER_RPC setting.')
    const init = createIx(
      program,
      p.key,
      guest,
      validator,
      crypto.getRandomValues(new Uint8Array(8)),
      {
        roster,
        session: key?.publicKey ?? PublicKey.default,
        cup: cup ? new PublicKey(cup.address) : undefined,
      },
    )
    match = init.match
    onAddress(match.toBase58())
    await send(base, p, init.ix)
  }
  async function read(conn = er) {
    const account = await conn.getAccountInfo(match)
    if (!account?.owner.equals(program) || ![108, 196].includes(account.data.length)) return null
    const bytes = account.data
    const host = new PublicKey(bytes.subarray(0, 32)),
      guest = new PublicKey(bytes.subarray(32, 64))
    if (!host.equals(p.key) && !guest.equals(p.key))
      throw Error('This wallet is not a player in this match.')
    const v2 = bytes.length === 196
    const offset = host.equals(p.key) ? 115 : 155
    const delegate = v2 ? new PublicKey(bytes.subarray(offset, offset + 32)) : PublicKey.default
    const expires = v2 ? Number(bytes.readBigInt64LE(offset + 32)) : 0
    return {
      v2,
      delegate,
      expires,
      ready: !v2 || !!bytes[195],
      settled: conn === base,
      side: host.equals(p.key) ? 0 : 1,
      bot: guest.equals(PublicKey.default),
      pending: !!bytes[64],
      board: new Uint8Array(bytes.subarray(65, v2 ? 115 : 108)),
    }
  }
  async function latest() {
    const state = await read()
    if (state && !state.board[21]) return state
    const baseState = await read(base)
    return baseState?.board[21] ? baseState : state
  }
  let state = await latest()
  for (let i = 0; !state && i < 20; i++) {
    await wait(1000)
    state = await read()
  }
  if (!state)
    throw Error('Waiting for delegation. Resume by match address on the same MagicBlock validator.')
  let current = state
  let manual = !current.v2 || !useSession
  const submit = (data: number[], signer?: Keypair) =>
    send(er, p, matchIx(program, signer?.publicKey ?? p.key, match, data), signer)
  const active = () =>
    !!key &&
    key.publicKey.equals(current.delegate) &&
    current.expires * 1000 > Date.now() &&
    !current.board[21]
  const action = async (data: number[]) => {
    if (manual) return submit(data)
    if (!active())
      throw Error('Session unavailable. Renew in Match details or select wallet signing.')
    try {
      return await submit(data, key)
    } catch (e) {
      throw Error(
        'Session action failed. Check Match details before retrying. ' +
          (e instanceof Error ? e.message : String(e)),
      )
    }
  }
  async function refresh() {
    const next = await latest()
    if (next) current = next
    return next
  }
  return {
    address: match.toBase58(),
    get state() {
      return current
    },
    active,
    get manual() {
      return manual
    },
    read: refresh,
    roll: () => action([1]),
    play: (round: number, q: Move[]) => action([2, round, ...q.flat()]),
    async authorize(join: boolean, enable: boolean) {
      const next = enable ? Keypair.generate() : undefined
      const pub = (next?.publicKey ?? PublicKey.default).toBytes()
      await submit(join ? [7, ...roster.slice(0, 3), ...pub] : enable ? [5, ...pub] : [6])
      key = next
      manual = !enable
      return refresh()
    },
    async settle(forfeit = false) {
      await submit([forfeit ? 4 : 3])
      key = undefined
      for (let i = 0; i < 40; i++) {
        await wait(1000)
        const result = await read(base)
        if (result?.board[21]) return result
      }
      throw Error(
        'Commit sent. Devnet settlement is still unconfirmed. Check the match address on Explorer.',
      )
    },
  }
}
export type Session = Awaited<ReturnType<typeof openMatch>>
