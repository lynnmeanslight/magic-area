# Magic Area

A six-hero, turn-based 3v3 rooftop brawl. Captain Cluck, Broc Solid and Hocus Purr face Hot Mess, Dr. Dumpster and Puffquake. Both fixed squads have a striker, a tank and a support. The two teams share role mechanics with different names and artwork.

## Play now

Use Node 22.12+ or Node 24. The browser engine is checked in, so practice does not require Rust, a wallet or an RPC.

```sh
npm ci
npm run dev
```

Open the Vite address. Select **Tutorial** for step-by-step tips in practice. The **Guide** (book icon) opens the first-turn walkthrough, battle tactics and devnet instructions. Choose **Guide my turn** there to bring back live tips during a practice turn.

### Try your first combo

1. Choose **Captain Cluck → Peck Attack → Hot Mess**. The attack costs 1 energy and queues 18 damage.
2. Choose **Broc Solid → Veggie Guard → Captain Cluck**. For 2 energy you give him 24 armor and heal up to 10 HP.
3. If you have energy left, use **Hocus Purr** to follow up with **Paw Strike** for 1 energy or **Moon Hex** for 2. Select a highlighted rival.
4. Press **End turn**. Watch the moves play out or choose **Skip** to jump to the confirmed board. The **Battle log** keeps the move order. With reduced motion enabled on your device, results appear immediately.

You can queue one move per living hero. Click a queued ally to undo from that point. Use keys 1–4 to select an ability, Escape to cancel targeting and Backspace to undo. Open **Heroes** for ability details.

- Both sides receive the same 3–5 energy each round. It expires after the round. The host acts first.
- Armor persists up to 40 and absorbs damage before HP. The fourth ability has one full turn of cooldown. Knockouts are permanent.
- Eliminate the other squad or finish round 20 with more total HP. Equal HP at the limit is a draw.
- Practice uses browser randomness and a local CPU. Reloading resets practice. The web app never changes a failed devnet match into practice automatically.

### Music and sound

The first battle interaction starts the original soundtrack. Open **Arena radio** (music note or moving bars) to play or pause, change volume, or switch tracks. The playlist cycles through _Neon Overdrive_ (synthwave), _Sidewalk Shuffle_ (electro funk) and _Pixel Rush_ (chiptune). Music pauses in hidden tabs. The speaker button toggles sound effects separately. The browser remembers your choices when local storage is available.

For a portable practice demo with all three tracks included, run `npm run portable` and open `dist/Magic-Area.html` in a browser. For wallet play use the web app on localhost or a secure origin. `npm run build` creates the regular static site in `dist`.

## Solana devnet

The wallet dialog defaults to [`CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK`](https://explorer.solana.com/address/CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK?cluster=devnet). To play using that deployment, run `npm run dev`, connect a wallet with devnet SOL, choose **CPU** and click **Create match**. The host signs **Roll energy** after delegation. No environment file or new deployment is required for this address.

To check the program account from the Solana CLI, run `solana program show --url devnet CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK`. Live VRF requests and settlement require a match on devnet. Use test SOL only.

### Optional deployment to a different program ID

Use the Solana CLI 4.0+ and a dedicated devnet wallet with enough test SOL for rent and fees. The default CLI wallet pays for deployment. The program keypair determines the program address. Keep both private.

If you already have `program/target/deploy/magic_area-keypair.json`, reuse it. For a **first deployment only**, create a program keypair if one does not exist.

```sh
mkdir -p program/target/deploy
solana-keygen new --outfile program/target/deploy/magic_area-keypair.json
```

From the repository root, deploy the checked-in v3 binary. This works even if an older v0 binary is still in your ignored `target` directory.

```sh
solana balance --url devnet
solana program deploy --url devnet \
  --program-id program/target/deploy/magic_area-keypair.json \
  program/prebuilt/magic_area.so
```

Back up the program keypair securely before cleaning the target directory. Never share the recovery phrase printed by the CLI. The program uses its runtime ID to derive match and VRF identity addresses.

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

## Build from source and verify

For a local build, use stable Rust and cargo-build-sbf 4.2+ with sBPF v3 support. The prebuilt program was compiled with cargo-build-sbf 4.6.0 and platform-tools v1.58. To deploy your own build, use `program/target/deploy/magic_area.so` in the deploy command above. When changing combat rules, also install the `wasm32-unknown-unknown` Rust target and run `npm run wasm`.

```sh
npm ci
npm run sbf
cargo test --manifest-path program/Cargo.toml
npm test
MAGIC_AREA_SBF=program/target/deploy/magic_area.so npm test
npm run build
# With Vite running in another terminal
npm run test:browser
```

The VM test checks the ELF version and executes a signed turn against a pre-seeded game account. It loads `program/prebuilt/magic_area.so` by default. Set `MAGIC_AREA_SBF` to test a fresh build. When releasing program changes, copy the tested binary to `program/prebuilt/magic_area.so` and rerun `npm test` before committing. Rust tests include captured outgoing CPI instructions and callback authorization. They do not run the actual oracle or rollup. Browser tests cover the tutorial, replay, audio controls and full matches at desktop and phone sizes using Chromium. Set CHROME_BIN and APP_URL if needed.
