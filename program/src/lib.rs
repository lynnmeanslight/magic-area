#![allow(unexpected_cfgs)]
mod arena;
mod game;
mod prizes;
use ephemeral_rollups_sdk::{
    consts::*,
    cpi::{delegate_account, undelegate_account, DelegateAccounts, DelegateConfig},
    ephem::{FoldableIntentBuilder, MagicIntentBundleBuilder},
};
use ephemeral_vrf_sdk::{
    consts::{DEFAULT_EPHEMERAL_QUEUE, IDENTITY, VRF_PROGRAM_ID},
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};
use solana_program::{
    account_info::AccountInfo, entrypoint, program::invoke_signed, program_error::ProgramError,
    pubkey::Pubkey,
};
use solana_system_interface::program::ID as SYSTEM;
use ProgramError::{InvalidAccountData as Invalid, InvalidArgument as Bad};
type Result = std::result::Result<(), ProgramError>;
entrypoint!(process_instruction);

// Match account = two public keys (zero CPU), pending bit, game::Board.
#[cfg(test)]
const SIZE: usize = arena::V1;
fn process_instruction(id: &Pubkey, a: &[AccountInfo], ix: &[u8]) -> Result {
    if ix.starts_with(&EXTERNAL_UNDELEGATE_DISCRIMINATOR) {
        let [pda, buffer, payer, system, ..] = a else {
            return Err(Bad);
        };
        if *system.key != SYSTEM || !buffer.is_signer {
            return Err(Bad);
        }
        return undelegate_account(
            pda,
            id,
            buffer,
            payer,
            system,
            borsh::from_slice(&ix[8..]).map_err(|_| Bad)?,
        );
    }
    let [signer, pda, extra @ ..] = a else {
        return Err(Bad);
    };
    if !signer.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    match ix {
        [8, hero] => return prizes::collect(id, a, *hero),
        [9, ..] => return prizes::sponsor(id, a, ix),
        [10] => return prizes::submit(id, a),
        [11] => return prizes::finalize(id, a),
        _ => (),
    }
    if matches!(ix.first(), Some(0 | 12)) {
        let (extra, seed) = if ix[0] == 12 {
            let (pool, accounts) = extra.split_last().ok_or(Bad)?;
            prizes::enter(id, pool, signer.key, ix)?;
            (accounts, pool.key.as_ref())
        } else {
            (extra, ix.get(1..9).ok_or(Bad)?)
        };
        // Create and delegate atomically. Nonce permits concurrent matches.
        let [owner_program, buffer, delegation_record, delegation_metadata, delegation_program, system_program] =
            extra
        else {
            return Err(Bad);
        };
        let size = if ix.len() == 111 {
            arena::V2
        } else {
            arena::V1
        };
        if !matches!(ix.len(), 73 | 111)
            || id != owner_program.key
            || *system_program.key != SYSTEM
            || *delegation_program.key != ephemeral_rollups_sdk::id()
            || ix[9..41] == signer.key.to_bytes()
        {
            return Err(Bad);
        }
        let seeds: &[&[u8]] = &[b"arena", signer.key.as_ref(), seed];
        let (key, bump) = Pubkey::find_program_address(seeds, id);
        if key != *pda.key {
            return Err(ProgramError::InvalidSeeds);
        }
        prizes::create(
            signer,
            pda,
            system_program,
            id,
            size,
            &[seeds[0], seeds[1], seeds[2], &[bump]],
        )?;
        {
            let mut d = pda.try_borrow_mut_data()?;
            arena::create(&mut d, ix, signer.key)?;
        }
        return delegate_account(
            DelegateAccounts {
                payer: signer,
                pda,
                owner_program,
                buffer,
                delegation_record,
                delegation_metadata,
                delegation_program,
                system_program,
            },
            seeds,
            DelegateConfig {
                validator: Some(Pubkey::new_from_array(ix[41..73].try_into().unwrap())),
                commit_frequency_ms: 60_000,
            },
        );
    }
    if pda.owner != id || !matches!(pda.data_len(), arena::V1 | arena::V2) {
        return Err(Invalid);
    }
    let mut d = pda.try_borrow_mut_data()?;
    let board = &mut arena::load(&d);
    if ix.len() == 40 && ix.starts_with(b"Energy!") {
        let identity = Pubkey::find_program_address(&[IDENTITY, id.as_ref()], &VRF_PROGRAM_ID).0;
        if identity != *signer.key
            || ix[7] != board[18]
            || d[64] != 1
            || !game::roll(board, ix[8], ix[9])
        {
            return Err(Bad);
        }
        d[64] = 0;
        arena::save(&mut d, board);
        return Ok(());
    }
    let cpu = d[32..64] == [0; 32];
    let Some(side) = arena::resolve(&mut d, signer.key, ix, board)? else {
        return Ok(());
    };
    match ix {
        [1] if board[20] == 0 && d[64] == 0 && board[21] == 0 && side == 0 => {}
        [2, round, moves @ ..] if board[18] == *round && board[19] == side => {
            if !game::play(board, moves) {
                return Err(Bad);
            }
            if cpu && board[21] == 0 && !game::bot(board) {
                return Err(Bad);
            }
            arena::save(&mut d, board);
            if board[21] != 0 || board[19] == 1 {
                return Ok(());
            }
        }
        [3] | [4] => {
            let [context, magic] = extra else {
                return Err(Bad);
            };
            if *context.key != MAGIC_CONTEXT_ID || *magic.key != MAGIC_PROGRAM_ID {
                return Err(Bad);
            }
            if board[21] == 0 {
                if ix[0] != 4 {
                    return Err(Bad);
                }
                board[21] = 2 - side;
                if d.len() == arena::V2 {
                    d[195] = 2;
                } // Forfeits are ineligible for cards.
            }
            arena::save(&mut d, board);
            drop(d);
            return MagicIntentBundleBuilder::new(signer.clone(), context.clone(), magic.clone())
                .commit_and_undelegate(&[pda.clone()])
                .build_and_invoke();
        }
        _ => return Err(Bad),
    }
    // A pending request freezes play. The discriminator binds a callback to this round.
    d[64] = 1;
    let round = board[18];
    drop(d);
    let [identity, queue, system, hashes, vrf] = extra else {
        return Err(Bad);
    };
    let (program_identity, bump) = Pubkey::find_program_address(&[IDENTITY], id);
    if *queue.key != DEFAULT_EPHEMERAL_QUEUE
        || *identity.key != program_identity
        || *vrf.key != VRF_PROGRAM_ID
        || *system.key != SYSTEM
        || *hashes.key != solana_program::sysvar::slot_hashes::ID
    {
        return Err(Bad);
    }
    let mut seed = pda.key.to_bytes();
    seed[0] ^= round;
    let ask = create_request_randomness_ix_const(
        RequestRandomnessParams {
            payer: *signer.key,
            oracle_queue: *queue.key,
            callback_program_id: *id,
            callback_discriminator: [&b"Energy!"[..], &[round]].concat(),
            accounts_metas: Some(vec![SerializableAccountMeta {
                pubkey: *pda.key,
                is_signer: false,
                is_writable: true,
            }]),
            caller_seed: seed,
            callback_args: None,
        },
        program_identity,
    );
    invoke_signed(
        &ask,
        &[
            signer.clone(),
            identity.clone(),
            queue.clone(),
            system.clone(),
            hashes.clone(),
            vrf.clone(),
        ],
        &[&[IDENTITY, &[bump]]],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn authenticated_callback_and_turn() {
        let id = Pubkey::new_unique();
        let player = Pubkey::new_unique();
        let opponent = Pubkey::new_unique();
        let vrf = Pubkey::find_program_address(&[IDENTITY, id.as_ref()], &VRF_PROGRAM_ID).0;
        let mut data = [0; SIZE];
        data[..32].copy_from_slice(player.as_ref());
        data[32..64].copy_from_slice(opponent.as_ref());
        data[64] = 1;
        data[65..].copy_from_slice(&game::initial()[..43]);
        let key = Pubkey::new_unique();
        let mut call = |who: &Pubkey, signed, ix: &[u8]| {
            let (mut a, mut b) = (1, 1);
            process_instruction(
                &id,
                &[
                    AccountInfo::new(who, signed, true, &mut a, &mut [], &SYSTEM, false),
                    AccountInfo::new(&key, false, true, &mut b, &mut data, &id, false),
                ],
                ix,
            )
        };
        let mut cb = [0; 40];
        cb[..8].copy_from_slice(b"Energy!\x01");
        assert!(call(&player, true, &cb).is_err());
        assert!(call(&vrf, false, &cb).is_err());
        assert!(call(&vrf, true, &cb).is_ok());
        assert!(call(&vrf, true, &cb).is_err());
        let action = [2, 1, 0, 1, 3];
        assert!(call(&opponent, true, &action).is_err());
        assert!(call(&player, true, &action).is_ok());
        assert!(call(&player, true, &action).is_err());
        assert_eq!(data[68], 66)
    }
}

#[cfg(test)]
mod integration_tests {
    use super::*;
    use ephemeral_vrf_sdk::types::RequestRandomness;
    use solana_program::{
        instruction::Instruction,
        program_stubs::{set_syscall_stubs, SyscallStubs},
    };
    use std::sync::{Arc, Mutex};

    struct Capture(Arc<Mutex<Vec<Instruction>>>);
    impl SyscallStubs for Capture {
        fn sol_get_clock_sysvar(&self, address: *mut u8) -> u64 {
            // Sysvar::get supplies a writable buffer for one Clock.
            unsafe {
                address
                    .cast::<solana_program::clock::Clock>()
                    .write_unaligned(solana_program::clock::Clock {
                        unix_timestamp: 1000,
                        ..Default::default()
                    })
            }
            0
        }
        fn sol_invoke_signed(
            &self,
            ix: &Instruction,
            _: &[AccountInfo],
            seeds: &[&[&[u8]]],
        ) -> Result {
            if ix.program_id == VRF_PROGRAM_ID {
                assert_eq!(seeds[0][0], IDENTITY)
            }
            self.0.lock().unwrap().push(ix.clone());
            Ok(())
        }
    }
    #[test]
    fn rollup_requests_scoped_vrf_and_commits_terminal_match() {
        let instructions = Arc::new(Mutex::new(Vec::new()));
        let old = set_syscall_stubs(Box::new(Capture(instructions.clone())));
        let id = Pubkey::new_unique();
        let host = Pubkey::new_unique();
        let key = Pubkey::new_unique();
        let identity = Pubkey::find_program_address(&[IDENTITY], &id).0;
        let session = Pubkey::new_unique();
        let mut data = [0; arena::V2];
        let mut ix = [0; 111];
        ix[73..79].copy_from_slice(&[8, 7, 6, 3, 4, 5]);
        ix[79..111].copy_from_slice(session.as_ref());
        arena::create(&mut data, &ix, &host).unwrap();
        assert_eq!(&data[65..71], &[95, 120, 95, 100, 90, 125]);
        assert_eq!(data[195], 1);
        assert_eq!(i64::from_le_bytes(data[147..155].try_into().unwrap()), 2800);
        let mut balances = [1; 10];
        let mut funds = balances.iter_mut();
        let owner = SYSTEM;
        let account = |address, lamports| {
            AccountInfo::new(address, false, true, lamports, &mut [], &owner, false)
        };
        let signer = AccountInfo::new(
            &host,
            true,
            true,
            funds.next().unwrap(),
            &mut [],
            &owner,
            false,
        );
        let pda = AccountInfo::new(
            &key,
            false,
            true,
            funds.next().unwrap(),
            &mut data,
            &id,
            false,
        );
        let vrf_accounts = [
            AccountInfo::new(
                &session,
                true,
                true,
                funds.next().unwrap(),
                &mut [],
                &owner,
                false,
            ),
            pda.clone(),
            account(&identity, funds.next().unwrap()),
            account(&DEFAULT_EPHEMERAL_QUEUE, funds.next().unwrap()),
            account(&SYSTEM, funds.next().unwrap()),
            account(
                &solana_program::sysvar::slot_hashes::ID,
                funds.next().unwrap(),
            ),
            account(&VRF_PROGRAM_ID, funds.next().unwrap()),
        ];
        process_instruction(&id, &vrf_accounts, &[1]).unwrap();
        assert!(process_instruction(&id, &vrf_accounts, &[1]).is_err());
        let close = [
            signer,
            pda,
            account(&MAGIC_CONTEXT_ID, funds.next().unwrap()),
            account(&MAGIC_PROGRAM_ID, funds.next().unwrap()),
        ];
        assert!(process_instruction(&id, &close, &[3]).is_err());
        process_instruction(&id, &close, &[4]).unwrap();
        set_syscall_stubs(old);
        let sent = instructions.lock().unwrap();
        assert_eq!(sent.len(), 2);
        assert_eq!(sent[0].program_id, VRF_PROGRAM_ID);
        assert_eq!(sent[0].accounts[0].pubkey, session);
        assert_eq!(sent[0].data[0], 10);
        let request: RequestRandomness = borsh::from_slice(&sent[0].data[8..]).unwrap();
        assert_eq!(request.callback_program_id, id);
        assert_eq!(request.callback_discriminator, b"Energy!\x01");
        assert_eq!(request.callback_accounts_metas[0].pubkey, key);
        assert_eq!(sent[1].program_id, MAGIC_PROGRAM_ID);
        assert!(sent[1]
            .accounts
            .iter()
            .any(|a| a.pubkey == key && a.is_writable));
    }
}
