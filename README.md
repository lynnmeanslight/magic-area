# Magic Area V2

Draft three of 12 original heroes for turn-based rooftop battles. Play immediately against the local CPU or connect to Solana devnet for a MagicBlock Ephemeral Rollup match with VRF energy rolls.

## Play locally

Use Node 22.12+ or Node 24. From an existing checkout of main, run

```sh
git pull --ff-only origin main
npm ci
npm run dev
```

Open the Vite address. **Quick battle** starts free practice without a wallet, Rust toolchain or RPC. The deployed contract must be upgraded before creating V2 devnet matches. [Upgrade the existing program](UPGRADE.md).

- Select a numbered lineup slot and then a replacement. The next slot becomes active automatically. Shuffle picks a balanced team. Inspect a portrait in **Heroes** for its trait, moves and costs.
- Start on **Rookie**. That CPU spreads attacks in round one and sometimes later. **Rival** focuses damage and uses spare energy for stronger moves. Devnet CPU matches always use Rival.
- Pick an ally, choose a skill with a tap or keys 1–4, then pick a gold target. Numbers show the projected change to the target’s combined HP and armor, including queued moves. Press Escape to cancel, Backspace to undo or tap a queued ally to undo from that point.
- Both squads get the same 3–5 energy per round. Each living hero can act once. The host acts first. Spare energy expires. Armor persists up to 40. A fourth skill takes one full turn to recharge.
- Consecutive single-target attacks on the same rival add **6 damage** on the second hit and **12** on the third. Healing, guarding and team attacks break the chain. Individual traits apply on top. Try Peck Attack → Jab Salad → Paw Strike on one rival with the starter squad. Spend spare energy on stronger moves.
- **End turn** resolves your orders. Choose **Skip** to jump to the confirmed result. Reduced motion skips replay automatically. Review moves in **Battle log**. Knock out all three rivals or lead on total HP after round 20. A tie is a draw.
- **Guide** has a live practice tutorial. **Arena radio** plays three original tracks. Use the speaker for effects. Music starts on a battle interaction and pauses in hidden tabs.

### Progression and rewards

| Result                    |  XP | Stars |
| ------------------------- | --: | ----: |
| Finished loss or draw     |  25 |     5 |
| Win                       |  60 |    15 |
| First win of each UTC day |  60 |    30 |

Every 100 XP gives a level. Finish five matches with a hero to earn a veteran badge. In **Rewards**, spend stars to equip squad frames. All heroes and abilities are available from the start. Cosmetics never increase combat stats.

These rewards live in this browser. Clearing site data clears progress. Private mode can make it temporary. Reloading resets an active practice battle. A finished battle observed in the app awards local progress. Reopening a finished address or committing it again gives no extra award. Your own forfeit gives no reward. Stars and XP cannot be transferred or redeemed. There are no real-money payouts, tokens, entry fees or wagers.

For a portable practice demo with embedded art, music and game engine, run `npm run portable` and open `dist/Magic-Area.html`. For wallet play use localhost or a secure site. `npm run build` creates the static site.

## Devnet matches

1. Use a dedicated Phantom or Solflare test wallet with devnet SOL for rent and fees. Pick a squad, connect and verify the program ID in the wallet panel. The default is [CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK](https://explorer.solana.com/address/CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK?cluster=devnet).
2. Choose **CPU** or **Invite**. Invite takes a different player's public wallet address. Keep **Enable a 30-minute session** selected for fewer prompts. Approve **Create match**. This registers your temporary key and delegates the match atomically. Disable sessions to sign rolls and turns with your wallet.
3. Save the match address from **Match details**. For PvP, share it with your opponent. They draft their own team, connect the invited wallet, choose **Resume**, enter the match address, open it, and approve **Join with squad**. Each team's three heroes must be distinct. The two sides may share heroes.
4. Once both sides are ready, an active host session automatically requests the opening roll. With wallet signing, the host presses **Roll energy**. MagicBlock VRF supplies the roll and the CPU seed. Each subsequent round's request is part of the last turn. Wait for the oracle if the roll is pending.
5. Play your turns and use **Commit result** to sign settlement with the wallet. Either participant can settle. Wait for base-chain confirmation. **Forfeit & commit** awards the other side the win. Leaving for practice does not close an unsettled match. Keep the address to resume.

### Session scope

Magic Area implements match-specific session keys in its Solana program. The program checks the signer, side, instruction, match state and expiry on the MagicBlock rollup. Each new key is generated in memory in the current tab. The match stores only its public key and expiry. This implementation uses the MagicBlock ER and VRF SDKs and its own authorization record. It does not require a separate session-token program.

- A session can request an opening roll as host and submit legal moves for its player. It cannot settle, forfeit, change player permissions or move assets from your wallet. A compromised active key could choose your moves until expiry or revocation.
- For a new CPU match with a working session the expected signing requests are creation and settlement. Connecting, joining a PvP match, renewing, revoking and recovering from errors can add prompts. A failed key transaction does not silently switch to wallet signing.
- **Match details → Replace key** rotates your key. **Revoke and use wallet** clears the grant with a wallet signature. Reloading loses the local key but leaves its public grant valid until expiry or revocation. Resume with the same wallet and address, then choose **Enable session** to replace it. The previous tab loses access.
- The client sends roll and turn transactions to the ER with the temporary key as signer and fee payer. It assumes the validator accepts these transactions without prefunding the key. It never transfers SOL to session keys. If the selected endpoint rejects a session transaction, check the match state and choose wallet signing. Do not fund a temporary key.
- Old 108-byte matches retain their V1 rules and require wallet signatures. They can be resumed after upgrading. V2 sessions, traits and custom lineups require a new match.

Use the same ER endpoint on both sides. Defaults are `https://api.devnet.solana.com` and `https://devnet-as.magicblock.app`. To override them, copy `.env.example` to `.env.local`, edit the public Vite settings and restart Vite. Never put secrets in Vite settings. The game has no backend, private orders, ranked matchmaking, automatic timeout or onchain reward claims.

## Build and verification

The practice engine and program share `program/src/game.rs`. The client previews legal moves and reconstructs confirmed turns using the compiled WASM. The authoritative devnet board is read from the delegated account. Missing or inconsistent replay history skips directly to the confirmed state. Devnet failures never silently switch to practice.

Use stable Rust with the `wasm32-unknown-unknown` target and cargo-build-sbf with sBPF v3 support to rebuild. The checked-in program was built with cargo-build-sbf 4.6.0 and platform-tools v1.58.

```sh
npm ci
npm run wasm
cargo test --manifest-path program/Cargo.toml
npm run sbf
MAGIC_AREA_SBF=program/target/deploy/magic_area.so npm test
npm test
npm run build
# With Vite running in another terminal
npm run test:browser
npm run test:wallet
```

Set `CHROME_BIN` and `APP_URL` for Chromium or a different port. Browser tests cover desktop and phone gameplay. The wallet test injects a test wallet, verifies signed transactions and simulates RPC responses. LiteSVM executes the compiled program with seeded accounts. Rust tests cover squad combinations, outgoing VRF and settlement instructions and callback checks. These local tests cannot establish live oracle availability, ER fee policy, or Phantom behavior.

When changing the combat rules, rebuild both binaries. Copy the tested program from `program/target/deploy/magic_area.so` to `program/prebuilt/magic_area.so` and repeat `npm test` before a release.

### Wire format

A match PDA uses the literal arena seed, host wallet and eight-byte nonce. The first 65 bytes are the host, guest (zero for CPU) and pending bit. The previous 43-byte board begins at byte 65. Result is at byte 86. V2 adds six roster IDs and a rule byte, two 40-byte grants (public key plus little-endian expiry) and the guest-ready byte for 196 bytes total.

Instructions are 0 create and delegate, 1 roll, 2 play, 3 settle, 4 forfeit, 5 replace session, 6 revoke, 7 guest join. V2 create carries a six-hero lineup and optional session public key. A zero key means manual signing. Roll callbacks validate the scoped VRF identity, pending flag and expected round. Settlement sends a MagicBlock commit and undelegation request.
