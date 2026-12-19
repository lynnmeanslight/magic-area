# Magic Area V3

Draft three of 12 original heroes for turn-based rooftop battles. Play immediately against the local CPU or connect to Solana devnet for a MagicBlock Ephemeral Rollup match with VRF energy rolls. Win collectible hero cards and compete in sponsor-funded devnet USDC tournaments. All assets are test assets with no cash value.

## Play locally

Use Node 22.12+ or Node 24. From an existing checkout of main, run

```sh
git pull --ff-only origin main
npm ci
npm run dev
```

Open the Vite address. **Quick battle** starts free practice without a wallet, Rust toolchain or RPC. Cards and cups need a single V3 upgrade at your existing devnet address. [Upgrade the existing program](UPGRADE.md).

- Select a numbered lineup slot and then a replacement. The next slot becomes active automatically. Shuffle picks a balanced team. Inspect a portrait in **Hero intel** for its trait, moves and costs.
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

Every 100 XP gives a level. Finish five matches with a hero to earn a veteran badge. Select the XP badge for **Rewards** and spend stars to equip squad frames. All heroes and abilities are available from the start. Cosmetics never increase combat stats.

These rewards live in this browser. Clearing site data clears progress. Private mode can make it temporary. Reloading resets an active practice battle. A finished battle observed in the app awards local progress. Reopening a finished address or committing it again gives no extra award. Your own forfeit gives no reward. Stars and XP cannot be transferred or redeemed. These local rewards are separate from devnet cards and prize pools.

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

Use the same ER endpoint on both sides. Defaults are `https://api.devnet.solana.com` and `https://devnet-as.magicblock.app`. To override them, copy `.env.example` to `.env.local`, edit the public Vite settings and restart Vite. Never put secrets in Vite settings. The game has no backend, private orders, ranked matchmaking or automatic settlement service.

## Collectible hero cards

1. Win a competitive devnet match by knockout or points, against the CPU or a friend. Choose **Commit result** and wait for confirmation on Solana. Practice, V1 matches, draws, losses and forfeits are ineligible.
2. Choose **Claim hero card**, pick one of your three heroes and approve the mint. You can also paste the settled match address into **Cards → Check win** later. Winning by round 6 earns a foil. Later wins earn classic editions.
3. Open **Cards** to see holdings for the connected wallet. Select a hero to inspect the mint and match on Explorer, switch between editions, or send one to another wallet. Double-check the recipient. Transfers are permanent.

Each eligible match issues one SPL token with supply one, zero decimals and no remaining mint or freeze authority. The program records the original winner, match, hero and round on devnet. Magic Area renders that record with the game's art. External wallets may show only a token address because these editions have no Metaplex artwork metadata. Cards grant no combat advantage.

## Free-entry cups

The sponsor deposits the entire prize up front. No player pays a USDC entry fee or approves a token transfer to compete. You still need **devnet SOL for rent and fees**. Every economic action uses the wallet. The battle session key only signs rolls and turns.

1. **Sponsor** with a test wallet holding [Solana devnet USDC from Circle](https://faucet.circle.com/). The only accepted mint is `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU` with six decimals. Choose **Cups → Sponsor a cup**, an amount and a duration from five minutes to seven days. Funding locks the deposit in the cup's associated token account. The sponsor cannot cancel or enter with that wallet. Share the cup address.
2. **Compete** from a different wallet. Pick three heroes in the lobby, open **Cups**, select a cup and press **Enter free**. If your RPC restricts program listings, paste the address into **Tournament address** and press **Open**. The first 16 wallets each get one run against Hot Mess, Dr. Dumpster and Puffquake on Rival difficulty. The cup uses the sponsor's MagicBlock validator. Use the same ER endpoint. Resume from that cup after a reload.
3. **Post your win** before the countdown ends. Choose **Commit result**, wait for confirmation, then **Post cup score → Post winning score**. You can also return to the cup to post. A card claim is optional and independent. Leave time for settlement and both wallet approvals. Solana's clock determines the deadline. The fewest rounds wins, then the highest remaining HP, then the earlier entrant. Use Refresh for updated standings.
4. **Finalize the pool** after the deadline. Any connected wallet can submit the transaction and pays rent if the recipient needs a USDC account. The program sends the entire balance to the highest-scoring wallet, or refunds the sponsor when no win was posted. The vault closes and its rent returns to the sponsor. The public cup record remains.

This is a devnet MVP. One entry per wallet does not prevent someone using multiple wallets. The program relies on the selected rollup validator and committed match state. These test assets have no cash value. Do not use real funds.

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
npm run test:club
```

Set `CHROME_BIN` and `APP_URL` for Chromium or a different port. Browser tests cover desktop and phone gameplay. The wallet test injects a test wallet, verifies signed transactions and simulates RPC responses. LiteSVM executes the compiled program with seeded accounts. The club browser test signs and executes a mint, gift, deposit, entry, score, payout and refund in LiteSVM. Prize tests execute registration and the SDK delegation path with a test-only stub at the delegation program address. They inject settled match data in place of a live MagicBlock commit. The stub and its rebuild instructions are in `tests/stubs/`. Rust tests cover squad combinations, outgoing VRF and settlement instructions and callback checks. These local tests cannot establish live oracle availability, ER fee policy, or Phantom behavior.

When changing the combat rules, rebuild both binaries. Copy the tested program from `program/target/deploy/magic_area.so` to `program/prebuilt/magic_area.so` and repeat `npm test` before a release.

### Wire format

A casual match PDA uses the literal arena seed, host wallet and eight-byte nonce. The first 65 bytes are the host, guest (zero for CPU) and pending bit. The previous 43-byte board begins at byte 65. Result is at byte 86. V2 adds six roster IDs and a rule byte, two 40-byte grants (public key plus little-endian expiry) and the guest-ready byte for 196 bytes total.

Instructions are 0 create and delegate, 1 roll, 2 play, 3 settle, 4 forfeit, 5 replace session, 6 revoke, 7 guest join. V2 create carries a six-hero lineup and optional session public key. A zero key means manual signing. Roll callbacks validate the scoped VRF identity, pending flag and expected round. Settlement sends a MagicBlock commit and undelegation request.

V3 keeps that match layout. Byte 195 is 2 for a new forfeit. New instructions are 8 collect, 9 sponsor, 10 submit score, 11 finalize and 12 enter and delegate. Cup runs replace the eight-byte nonce with the 32-byte cup address. Registration and delegation are atomic. Each 642-byte cup stores its sponsor, nonce, validator, escrowed amount, deadline, entry count, payout flag and up to 16 wallet/score pairs. Scores use `(21 - round) * 1000 + remaining HP`. The card mint derives from `edition` and the match address. A 74-byte record derives from `art` and the mint.
