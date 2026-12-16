import {
  PublicKey,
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
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({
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
) {
  const match = PublicKey.findProgramAddressSync(
    [Buffer.from('arena'), host.toBuffer(), nonce],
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
    ],
    data: Buffer.from([0, ...nonce, ...guest.toBytes(), ...validator.toBytes()]),
  })
  return { match, ix }
}
export function matchIx(programId: PublicKey, player: PublicKey, match: PublicKey, data: number[]) {
  const identity = PublicKey.findProgramAddressSync([Buffer.from('identity')], programId)[0]
  const extra =
    data[0] >= 3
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
const base = new Connection(
  import.meta.env?.VITE_SOLANA_RPC || 'https://api.devnet.solana.com',
  'confirmed',
)
const er = new Connection(endpoint, 'confirmed')
async function send(conn: Connection, p: Player, ix: TransactionInstruction) {
  const latest = await conn.getLatestBlockhash()
  const tx = new Transaction({ feePayer: p.key, ...latest }).add(
    ComputeBudgetProgram.setComputeUnitLimit({ units: 500000 }),
    ix,
  )
  const signed = await p.wallet.signTransaction(tx)
  const signature = await conn.sendRawTransaction(signed.serialize(), { skipPreflight: false })
  for (let i = 0; i < 45; i++) {
    const status = (await conn.getSignatureStatus(signature)).value
    if (status?.err) throw Error('Transaction failed: ' + JSON.stringify(status.err))
    if (status && status.confirmationStatus !== 'processed') return signature
    await wait(900)
  }
  throw Error('Confirmation timed out. Check your match before retrying. ' + signature)
}
export async function openMatch(
  p: Player,
  id: string,
  opponent: string,
  resume: string,
  onAddress: (s: string) => void,
) {
  const program = new PublicKey(id)
  if (!(await base.getGenesisHash()).startsWith('EtWTRABZaYq6iMfeYKouRu166VU2xqa1'))
    throw Error('Expected Solana devnet.')
  if (!(await base.getAccountInfo(program))?.executable)
    throw Error('Game program is not deployed on devnet at this address.')
  let match: PublicKey
  if (resume) {
    match = new PublicKey(resume)
  } else {
    const guest = opponent ? new PublicKey(opponent) : PublicKey.default
    if (guest.equals(p.key)) throw Error('Enter a different opponent wallet.')
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getIdentity', params: [] }),
    })
    const { result } = await response.json()
    if (!result?.identity) throw Error('Could not identify the MagicBlock validator.')
    const init = createIx(
      program,
      p.key,
      guest,
      new PublicKey(result.identity),
      crypto.getRandomValues(new Uint8Array(8)),
    )
    match = init.match
    onAddress(match.toBase58())
    await send(base, p, init.ix)
  }
  async function read(conn = er) {
    const account = await conn.getAccountInfo(match)
    if (!account?.owner.equals(program) || account.data.length !== 108) return null
    const bytes = account.data
    const host = new PublicKey(bytes.subarray(0, 32)),
      guest = new PublicKey(bytes.subarray(32, 64))
    if (!host.equals(p.key) && !guest.equals(p.key))
      throw Error('This wallet is not a player in this match.')
    return {
      settled: conn === base,
      side: host.equals(p.key) ? 0 : 1,
      bot: guest.equals(PublicKey.default),
      pending: !!bytes[64],
      board: new Uint8Array(bytes.subarray(65)),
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
  const submit = (data: number[]) => send(er, p, matchIx(program, p.key, match, data))
  return {
    address: match.toBase58(),
    state,
    read: latest,
    roll: () => submit([1]),
    play: (round: number, q: Move[]) => submit([2, round, ...q.flat()]),
    async settle(forfeit = false) {
      await submit([forfeit ? 4 : 3])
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
