// Read only. No secret keys, wallet connections or signing.
import { readFileSync } from 'node:fs'
import { Connection, PublicKey } from '@solana/web3.js'
import { DEVNET_PROGRAM_ID } from '../src/config.ts'

const target = new PublicKey(process.env.VITE_PROGRAM_ID || DEVNET_PROGRAM_ID)
const rpc = new Connection(
  process.env.VITE_SOLANA_RPC || 'https://api.devnet.solana.com',
  'confirmed',
)
const loader = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111')
const local = readFileSync(new URL('../program/prebuilt/magic_area.so', import.meta.url))

async function check() {
  if (!(await rpc.getGenesisHash()).startsWith('EtWTRABZaYq6iMfeYKouRu166VU2xqa1'))
    throw Error('Expected Solana devnet.')
  const program = await rpc.getAccountInfo(target)
  if (!program?.executable || !program.owner.equals(loader) || program.data.readUInt32LE(0) !== 2)
    throw Error('Expected an upgradeable loader program at ' + target.toBase58())
  const programData = new PublicKey(program.data.subarray(4, 36))
  const deployment = await rpc.getAccountInfo(programData)
  if (!deployment?.owner.equals(loader) || deployment.data.readUInt32LE(0) !== 3)
    throw Error('Invalid ProgramData account.')
  const data = deployment.data
  const authority = data[12] === 1 ? new PublicKey(data.subarray(13, 45)).toBase58() : null
  const executable = data.subarray(45)
  console.log('Devnet program', target.toBase58())
  console.log('Upgrade authority', authority ?? 'none (immutable)')
  console.log('Capacity', executable.length, 'bytes. V3 needs', local.length, 'bytes.')
  if (executable.length < local.length)
    console.log('Additional bytes required', local.length - executable.length)
  const current =
    executable.subarray(0, local.length).equals(local) &&
    executable.subarray(local.length).every((n) => n === 0)
  console.log(
    current
      ? 'V3 verified. Deployed code matches the checked-in binary.'
      : 'Deployed code differs from the checked-in V3 binary.',
  )
  if (process.argv.includes('--verify') && !current) process.exitCode = 1
  const expected = process.argv.find((x) => x.startsWith('--authority='))
  if (expected && expected.slice(12) !== authority)
    throw Error('The supplied address does not match the program upgrade authority.')
}
check().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
