# Upgrade Magic Area V3 on Solana devnet

The existing program address is `CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK`. Keep that address. V3 adds card minting and tournament instructions. One in-place upgrade covers both. Existing 108-byte and 196-byte matches retain their rules and need no migration. Start a new run from Cups to compete.

### 1. Pull and check the release

Run these commands in the project root on main with Node 22.12+ or 24 and a recent Solana CLI. They assume your default CLI wallet is the upgrade authority and fee payer. Use devnet only.

```sh
git pull --ff-only origin main
npm ci
npm test
PROGRAM_ID=CvT5uAYfJP73csxanhR3bnhpnJQPf6FRwh4o7q3mfDkK
solana address
solana balance --url devnet
solana program show --url devnet "$PROGRAM_ID"
VITE_PROGRAM_ID="$PROGRAM_ID" npm run check:devnet -- --authority="$(solana address)"
```

The last command is read-only. It checks the genesis hash and upgradeable loader, compares the authority to your supplied public address, and compares the deployed bytes with `program/prebuilt/magic_area.so`. It reads exported shell variables `VITE_PROGRAM_ID` and `VITE_SOLANA_RPC` if set. Vite's .env files are separate.

- If the program already matches, skip deployment.
- Confirm **Authority** matches the wallet you intend to use. A mismatch requires the current upgrade authority. If the program is immutable, it cannot be upgraded at this address.
- If you use a different local authority file, use `solana-keygen pubkey /path/to/authority.json` to check its public address and pass `--upgrade-authority /path/to/authority.json` to the deploy command. The CLI fee payer must have sufficient devnet SOL to write the temporary buffer and pay fees. Keep wallet files and seed phrases private.
- The program ID is a public address. A wallet file identifies the signer. Do not generate a new program keypair for this upgrade.

### 2. Upgrade in place

Use the checked-in sBPF v3 program. It is ready to deploy without Rust or a local build. An old file under `program/target/deploy` may contain a previous release.

```sh
solana program deploy --url devnet --program-id "$PROGRAM_ID" program/prebuilt/magic_area.so
```

If the CLI reports insufficient program space, check the additional byte count printed in step 1. Recent CLI versions can extend the account during deployment. If manual extension is necessary, run `solana program extend --help` for your CLI version, then `solana program extend "$PROGRAM_ID" ADDITIONAL_BYTES --url devnet` with the shortfall in bytes. This uses additional devnet rent. Retry deployment after checking the capacity.

If deployment fails after writing a buffer, check `solana program show --buffers --url devnet`. Follow the CLI's recovery instructions privately. Only close a buffer after confirming its address, authority and that it is no longer needed. Never close the deployed program or send recovery phrases to anyone.

### 3. Verify and play

```sh
solana program show --url devnet "$PROGRAM_ID"
VITE_PROGRAM_ID="$PROGRAM_ID" npm run check:devnet -- --verify
npm run dev
```

The verification command exits with an error if the deployed bytes differ. Allow time for confirmation and RPC propagation. Verify the app's program ID in the wallet menu. Remove stale overrides in .env.local if necessary.

1. Connect a test wallet with devnet SOL. Leave **Enable a 30-minute session** on, select CPU and create a match. Keep the address from **Match details**.
2. Confirm the match is delegated and that the host requests VRF automatically. After the callback expect 3–5 energy. Play several turns. Check that the wallet does not ask for each turn.
3. Check **Match details** for expiry. To test recovery, reload, use **Resume** with the same address and wallet, then sign **Enable session**. Test revocation by choosing **Revoke and use wallet**.
4. Finish a new match and sign **Commit result**. Check confirmation and inspect the account with `solana account --url devnet MATCH_PUBLIC_ADDRESS`. Expect ownership by the game program and 196 bytes of V2 data. The rollup must also see the upgraded program for new code to take effect.
5. Optionally test a friend match. Each wallet selects a team. The guest joins through **Resume** and locks a lineup before the opening roll. Both clients must use the same MagicBlock endpoint.

### 4. Test cards and a cup

1. Win a devnet match, commit it and choose **Claim hero card**. Confirm that the edition appears under **Cards** after a refresh.
2. Use [Circle’s faucet](https://faucet.circle.com/) to get Solana devnet USDC. In **Cups → Sponsor a cup**, fund a small pool. Allow an hour for the first trial. Copy the cup address.
3. Use a second devnet wallet with test SOL on the same MagicBlock endpoint. Choose a squad, open the cup and enter free. Commit a victory and post the score before the deadline.
4. After the deadline, open the cup and choose **Finalize pool**. Check the winner's USDC balance. If no win was posted, check the sponsor's refund. See the [tournament rules](README.md#free-entry-cups).

Test tokens have no cash value. Deploying the program does not create or fund a cup.

The preflight verifies the base-chain binary. Live rollup execution, VRF callbacks and settlement require the separate gameplay checks above.
