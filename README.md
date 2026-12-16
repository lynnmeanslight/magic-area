# Magic Area

A six-hero, turn-based 3v3 rooftop brawl. Captain Cluck, Broc Solid and Hocus Purr face Hot Mess, Dr. Dumpster and Puffquake. Both fixed squads have a striker, a tank and a support. The two teams share role mechanics with different names and artwork.

## Play now

Use Node 22.12+ or Node 24. The browser engine is checked in, so practice does not require Rust, a wallet or an RPC.

```sh
npm ci
npm run dev
```

Open the Vite address. Click an ally, select an ability (or use 1–4), then pick a highlighted target. Queue up to one move per living hero, then press **End turn**. Click a queued ally to undo from that point. Escape cancels targeting. Backspace removes the last move. Use the Heroes tab for ability details and Battle log for recent moves.

- Both sides receive the same 3–5 energy each round. It expires after the round. The host acts first.
- Armor persists up to 40 and absorbs damage before HP. The fourth ability has one full turn of cooldown. Knockouts are permanent.
- Eliminate the other squad or finish round 20 with more total HP. Equal HP at the limit is a draw.
- Practice uses browser randomness and a local CPU. Reloading resets practice. The web app never changes a failed devnet match into practice automatically.

For a portable practice demo, run `npm run portable` and open `dist/Magic-Area.html` in a browser. For wallet play use the web app on localhost or a secure origin. `npm run build` creates the regular static site in `dist`.

## Solana devnet

**Deployment is required.** No public program ID is bundled. The Solana program and client were built and tested locally. Live MagicBlock validator compatibility, VRF fulfillment, wallet signing, and settlement still require an end-to-end devnet check. Use test SOL only.

### Build and deploy

Install stable Rust, cargo-build-sbf (tested with 4.6.0 and platform-tools v1.58), and the Solana CLI. A local deployer with enough devnet SOL for program rent and fees is required. Keep all private keys out of the repository and browser configuration.

```sh
rustup target add wasm32-unknown-unknown
npm run wasm
npm run sbf
cargo test --manifest-path program/Cargo.toml
npm test
solana balance --url devnet
solana program deploy --url devnet --program-id program/target/deploy/magic_area-keypair.json program/target/deploy/magic_area.so
```

The first SBF build generates a local program keypair. Back it up securely before cleaning the target directory. The program uses its runtime ID to derive match and VRF identity addresses. No source edit is needed on redeploy.

Copy `.env.example` to `.env.local` and set `VITE_PROGRAM_ID` to the **public** program ID printed by the CLI, or enter the ID in the wallet dialog. Restart Vite after environment edits. The default base RPC is `https://api.devnet.solana.com`. The default regional MagicBlock RPC is `https://devnet-as.magicblock.app`. Both players must use the same ER endpoint. The client obtains its validator identity via getIdentity. VITE variables are public.

### Live smoke test

1. Open **Connect wallet** in a browser with an injected Phantom or Solflare wallet selected for devnet. Use a dedicated test wallet with devnet SOL. Start with **CPU**. Approve match creation on Solana and record the match address from the wallet menu.
2. Check that the account is delegated on the base chain and available on the ER. Press **Roll energy** to sign the initial VRF request on the ER. The board should wait for a callback, then display 3–5 energy. A stalled callback never falls back to client randomness.
3. Queue a legal turn and sign it. The program resolves the CPU response, then requests the next round's randomness unless the match is over. Verify HP and round changes in the ER account.
4. On completion press **Commit result**. Alternatively use **Forfeit & commit** from the wallet menu. Wait for the devnet confirmation. Verify the base account is owned by the deployed game program, is 108 bytes long and has a nonzero result at byte 86.
5. For two wallets, choose **Invite** and enter the opponent's public key. Share the match address with that player. They choose **Resume** with the same program and match address. The host rolls and plays first. The guest signs the second turn, triggering the next round's VRF request. Either player can finalize the completed result. Resume also reconnects after refresh.

There is no automated timeout, private order flow, session key, matchmaking, token reward or wager. Each user signs their transactions. Do not expect sponsored fees. The battle log is local to the current page. Starting practice leaves a delegated match open unless it was settled. Keep its address to resume.

## How it works

- `program/src/game.rs` contains the combat rules. `program/src/practice.rs` exposes the same rules to WebAssembly for previews and practice. Rebuild `public/game.wasm` with `npm run wasm` after rules changes.
- `program/src/lib.rs` creates the PDA from the literal arena seed, host key and eight-byte nonce. It delegates atomically through ephemeral-rollups-sdk. The account holds two 32-byte keys (zero guest means CPU), one pending flag and a 43-byte game board.
- The ephemeral-vrf-sdk request uses the default ephemeral queue and a scoped callback signer. A pending bit and round discriminator prevent duplicate or stale callbacks. One byte supplies the energy roll and another seeds the CPU strategy. The program signs a MagicBlock commit and undelegation request at settlement and handles the delegation program's restore instruction.
- `src/devnet.ts` builds and sends transactions. `src/App.tsx` polls for authoritative board updates. The initial roll uses instruction 1, turn submission uses 2 plus the round and actor/skill/target triples, settlement uses 3 and forfeit uses 4.

## Verification

```sh
npm run sbf
cargo test --manifest-path program/Cargo.toml
npm test
npm run build
# With Vite running in another terminal
npm run test:browser
```

The SBF build targets v0 for LiteSVM compatibility. The VM test loads the compiled program and a pre-seeded game account. It skips when the binary is missing. Rust tests include captured outgoing CPI instructions and callback authorization. They do not run the actual oracle or rollup. Browser tests play through matches at desktop and phone sizes using Chromium. Set CHROME_BIN and APP_URL if needed.
