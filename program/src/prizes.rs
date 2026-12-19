//! Base-chain collectibles and time-limited, sponsor-funded CPU tournaments.
//! No local scores or wallet-supplied winners are trusted.
use crate::{arena, Bad, Invalid, Result, SYSTEM};
use solana_program::{
    account_info::AccountInfo,
    clock::Clock,
    program::{invoke, invoke_signed},
    program_pack::Pack,
    pubkey::Pubkey,
    sysvar::{rent::Rent, Sysvar},
};
use solana_system_interface::instruction as system;
use spl_associated_token_account_interface::{
    address::get_associated_token_address as ata,
    instruction::create_associated_token_account_idempotent, program::ID as ATA,
};
use spl_token_interface::{
    instruction as token,
    state::{Account, Mint},
    ID as TOKEN,
};

const USDC: Pubkey = Pubkey::from_str_const("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU");
const CAP: usize = 16;
const HEADER: usize = 98;
const ENTRY: usize = 34;
const SIZE: usize = HEADER + ENTRY * CAP;
const TAG: &[u8; 8] = b"MACUP001";

// PDA creation also handles addresses that received SOL before initialization.
pub fn create<'a>(
    payer: &AccountInfo<'a>,
    pda: &AccountInfo<'a>,
    sys: &AccountInfo<'a>,
    owner: &Pubkey,
    size: usize,
    seeds: &[&[u8]],
) -> Result {
    if *sys.key != SYSTEM || pda.owner != &SYSTEM || !pda.data_is_empty() {
        return Err(Bad);
    }
    let rent = Rent::get()?.minimum_balance(size);
    let accounts = &[payer.clone(), pda.clone(), sys.clone()];
    if pda.lamports() == 0 {
        return invoke_signed(
            &system::create_account(payer.key, pda.key, rent, size as u64, owner),
            accounts,
            &[seeds],
        );
    }
    if pda.lamports() < rent {
        invoke(
            &system::transfer(payer.key, pda.key, rent - pda.lamports()),
            accounts,
        )?;
    }
    invoke_signed(&system::allocate(pda.key, size as u64), accounts, &[seeds])?;
    invoke_signed(&system::assign(pda.key, owner), accounts, &[seeds])
}

fn cup(id: &Pubkey, account: &AccountInfo) -> Result {
    if account.owner != id || account.data_len() != SIZE || &account.try_borrow_data()?[..8] != TAG
    {
        return Err(Invalid);
    }
    Ok(())
}
fn deadline(d: &[u8]) -> i64 {
    i64::from_le_bytes(d[88..96].try_into().unwrap())
}
fn amount(d: &[u8]) -> u64 {
    u64::from_le_bytes(d[80..88].try_into().unwrap())
}
fn entries(d: &[u8]) -> impl Iterator<Item = &[u8]> {
    d[HEADER..].chunks_exact(ENTRY).take(d[96] as usize)
}
fn points(row: &[u8]) -> u16 {
    u16::from_le_bytes([row[32], row[33]])
}
fn leader(d: &[u8]) -> Pubkey {
    // Earlier entrant wins an exact tie. With no valid win, refund the sponsor.
    let mut recipient = &d[8..40];
    let mut best = 0;
    for row in entries(d) {
        if points(row) > best {
            best = points(row);
            recipient = &row[..32];
        }
    }
    Pubkey::new_from_array(recipient.try_into().unwrap())
}
fn verify_token(
    a: &AccountInfo,
    owner: &Pubkey,
) -> std::result::Result<Account, solana_program::program_error::ProgramError> {
    if a.owner != &TOKEN || *a.key != ata(owner, &USDC) {
        return Err(Bad);
    }
    let state = Account::unpack(&a.try_borrow_data()?)?;
    if state.owner != *owner || state.mint != USDC {
        return Err(Bad);
    }
    Ok(state)
}
fn usdc(mint: &AccountInfo, program: &AccountInfo) -> Result {
    if *program.key != TOKEN
        || *mint.key != USDC
        || mint.owner != &TOKEN
        || Mint::unpack(&mint.try_borrow_data()?)?.decimals != 6
    {
        return Err(Bad);
    }
    Ok(())
}

// The client creates the canonical vault ATA in the same transaction.
pub fn sponsor(id: &Pubkey, a: &[AccountInfo], ix: &[u8]) -> Result {
    let [payer, pool, mint, source, vault, program, sys] = a else {
        return Err(Bad);
    };
    if ix.len() != 53 {
        return Err(Bad);
    }
    let value = u64::from_le_bytes(ix[9..17].try_into().unwrap());
    let duration = u32::from_le_bytes(ix[17..21].try_into().unwrap());
    if value == 0 || !(300..=604800).contains(&duration) || ix[21..] == [0; 32] {
        return Err(Bad);
    }
    let nonce = &ix[1..9];
    let (key, bump) = Pubkey::find_program_address(&[b"cup", payer.key.as_ref(), nonce], id);
    if key != *pool.key {
        return Err(Bad);
    }
    usdc(mint, program)?;
    verify_token(source, payer.key)?;
    let account = verify_token(vault, pool.key)?;
    if account.delegate.is_some() || account.close_authority.is_some() {
        return Err(Bad);
    }
    create(
        payer,
        pool,
        sys,
        id,
        SIZE,
        &[b"cup", payer.key.as_ref(), nonce, &[bump]],
    )?;
    let ends = Clock::get()?
        .unix_timestamp
        .checked_add(duration as i64)
        .ok_or(Bad)?;
    {
        let mut d = pool.try_borrow_mut_data()?;
        d[..8].copy_from_slice(TAG);
        d[8..40].copy_from_slice(payer.key.as_ref());
        d[40..48].copy_from_slice(nonce);
        d[48..80].copy_from_slice(&ix[21..]);
        d[80..88].copy_from_slice(&value.to_le_bytes());
        d[88..96].copy_from_slice(&ends.to_le_bytes());
    }
    invoke(
        &token::transfer_checked(
            &TOKEN,
            source.key,
            &USDC,
            vault.key,
            payer.key,
            &[],
            value,
            6,
        )?,
        &[
            source.clone(),
            mint.clone(),
            vault.clone(),
            payer.clone(),
            program.clone(),
        ],
    )
}

// Called atomically with match creation and delegation. There is no token account
// in this instruction. The 32-byte cup seed cannot be used in a casual match.
pub fn enter(id: &Pubkey, pool: &AccountInfo, player: &Pubkey, ix: &[u8]) -> Result {
    cup(id, pool)?;
    let mut d = pool.try_borrow_mut_data()?;
    register(&mut d, player, ix, Clock::get()?.unix_timestamp)
}

fn register(d: &mut [u8], player: &Pubkey, ix: &[u8], now: i64) -> Result {
    let n = d[96] as usize;
    if ix.len() != 111
        || ix[9..41] != [0; 32]
        || ix[41..73] != d[48..80]
        || ix[76..79] != [3, 4, 5]
        || d[97] != 0
        || now >= deadline(d)
        || n >= CAP
        || &d[8..40] == player.as_ref()
        || entries(d).any(|r| &r[..32] == player.as_ref())
    {
        return Err(Bad);
    }
    let at = HEADER + n * ENTRY;
    d[at..at + 32].copy_from_slice(player.as_ref());
    d[96] += 1;
    Ok(())
}

fn victory(
    id: &Pubkey,
    battle: &AccountInfo,
) -> std::result::Result<
    ([u8; 32], crate::game::Board, usize),
    solana_program::program_error::ProgramError,
> {
    if battle.owner != id || battle.data_len() != arena::V2 {
        return Err(Invalid);
    }
    let d = battle.try_borrow_data()?;
    let b = arena::load(&d);
    if d[64] != 0
        || d[195] != 1
        || b[49] != 1
        || !matches!(b[21], 1 | 2)
        || !(1..=20).contains(&b[18])
    {
        return Err(Bad);
    }
    let side = (b[21] - 1) as usize;
    let hp = |n: usize| b[n * 3..n * 3 + 3].iter().map(|x| *x as u16).sum::<u16>();
    let won = hp(side);
    let lost = hp(1 - side);
    if won == 0 || (lost > 0 && !(b[18] == 20 && b[19] == 1 && won > lost)) {
        return Err(Bad);
    }
    let wallet: [u8; 32] = d[side * 32..side * 32 + 32].try_into().unwrap();
    if wallet == [0; 32] {
        return Err(Bad);
    }
    Ok((wallet, b, side))
}

pub fn submit(id: &Pubkey, a: &[AccountInfo]) -> Result {
    let [_, pool, battle] = a else {
        return Err(Bad);
    };
    cup(id, pool)?;
    let (wallet, b, side) = victory(id, battle)?;
    let expected = Pubkey::find_program_address(&[b"arena", &wallet, pool.key.as_ref()], id).0;
    if *battle.key != expected
        || side != 0
        || battle.try_borrow_data()?[32..64] != [0; 32]
        || b[46..49] != [3, 4, 5]
    {
        return Err(Bad);
    }
    let mut d = pool.try_borrow_mut_data()?;
    if d[97] != 0 || Clock::get()?.unix_timestamp >= deadline(&d) {
        return Err(Bad);
    }
    let n = d[96] as usize;
    let row = d[HEADER..]
        .chunks_exact_mut(ENTRY)
        .take(n)
        .find(|r| r[..32] == wallet)
        .ok_or(Bad)?;
    if points(row) != 0 {
        return Err(Bad);
    }
    let score = (21 - b[18] as u16) * 1000 + b[..3].iter().map(|x| *x as u16).sum::<u16>();
    row[32..].copy_from_slice(&score.to_le_bytes());
    Ok(())
}

pub fn finalize(id: &Pubkey, a: &[AccountInfo]) -> Result {
    let [_, pool, mint, vault, destination, program, sponsor] = a else {
        return Err(Bad);
    };
    cup(id, pool)?;
    usdc(mint, program)?;
    let mut d = pool.try_borrow_mut_data()?;
    if d[97] != 0
        || Clock::get()?.unix_timestamp < deadline(&d)
        || &d[8..40] != sponsor.key.as_ref()
    {
        return Err(Bad);
    }
    let nonce: [u8; 8] = d[40..48].try_into().unwrap();
    let (key, bump) = Pubkey::find_program_address(&[b"cup", sponsor.key.as_ref(), &nonce], id);
    if key != *pool.key {
        return Err(Bad);
    }
    let balance = verify_token(vault, pool.key)?.amount;
    if balance < amount(&d) {
        return Err(Bad);
    }
    verify_token(destination, &leader(&d))?;
    d[97] = 1;
    drop(d);
    let seeds: &[&[u8]] = &[b"cup", sponsor.key.as_ref(), &nonce, &[bump]];
    invoke_signed(
        &token::transfer_checked(
            &TOKEN,
            vault.key,
            &USDC,
            destination.key,
            pool.key,
            &[],
            balance,
            6,
        )?,
        &[
            vault.clone(),
            mint.clone(),
            destination.clone(),
            pool.clone(),
            program.clone(),
        ],
        &[seeds],
    )?;
    invoke_signed(
        &token::close_account(&TOKEN, vault.key, sponsor.key, pool.key, &[])?,
        &[
            vault.clone(),
            sponsor.clone(),
            pool.clone(),
            program.clone(),
        ],
        &[seeds],
    )
}

// One unique, transferable, zero-decimal SPL mint per win. The mint authority
// is removed in the same transaction. A separate PDA records immutable artwork.
pub fn collect(id: &Pubkey, a: &[AccountInfo], hero: u8) -> Result {
    let [winner, battle, mint, art, to, program, associated, sys] = a else {
        return Err(Bad);
    };
    let (wallet, b, side) = victory(id, battle)?;
    if winner.key.to_bytes() != wallet
        || !b[43 + side * 3..46 + side * 3].contains(&hero)
        || *program.key != TOKEN
        || *associated.key != ATA
        || *to.key != ata(winner.key, mint.key)
    {
        return Err(Bad);
    }
    let (expected, bump) = Pubkey::find_program_address(&[b"edition", battle.key.as_ref()], id);
    let (record, rb) = Pubkey::find_program_address(&[b"art", mint.key.as_ref()], id);
    if expected != *mint.key || record != *art.key {
        return Err(Bad);
    }
    let seeds: &[&[u8]] = &[b"art", mint.key.as_ref(), &[rb]];
    create(
        winner,
        mint,
        sys,
        &TOKEN,
        Mint::LEN,
        &[b"edition", battle.key.as_ref(), &[bump]],
    )?;
    create(winner, art, sys, id, 74, seeds)?;
    {
        let mut d = art.try_borrow_mut_data()?;
        d[..8].copy_from_slice(b"MACARD01");
        d[8..40].copy_from_slice(battle.key.as_ref());
        d[40..72].copy_from_slice(&wallet);
        d[72] = hero;
        d[73] = b[18];
    }
    invoke(
        &token::initialize_mint2(&TOKEN, mint.key, art.key, None, 0)?,
        &[mint.clone(), program.clone()],
    )?;
    invoke(
        &create_associated_token_account_idempotent(winner.key, winner.key, mint.key, &TOKEN),
        &[
            winner.clone(),
            to.clone(),
            winner.clone(),
            mint.clone(),
            sys.clone(),
            program.clone(),
            associated.clone(),
        ],
    )?;
    invoke_signed(
        &token::mint_to_checked(&TOKEN, mint.key, to.key, art.key, &[], 1, 0)?,
        &[mint.clone(), to.clone(), art.clone(), program.clone()],
        &[seeds],
    )?;
    invoke_signed(
        &token::set_authority(
            &TOKEN,
            mint.key,
            None,
            token::AuthorityType::MintTokens,
            art.key,
            &[],
        )?,
        &[mint.clone(), art.clone(), program.clone()],
        &[seeds],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entry_constraints_and_stable_ranking() {
        let sponsor = Pubkey::new_unique();
        let first = Pubkey::new_unique();
        let mut d = [0; SIZE];
        d[8..40].copy_from_slice(sponsor.as_ref());
        d[48..80].copy_from_slice(Pubkey::new_unique().as_ref());
        d[88..96].copy_from_slice(&1000_i64.to_le_bytes());
        let mut ix = [0; 111];
        ix[0] = 12;
        ix[41..73].copy_from_slice(&d[48..80]);
        ix[76..79].copy_from_slice(&[3, 4, 5]);
        for i in [9, 41, 76] {
            ix[i] ^= 1;
            assert!(register(&mut d, &first, &ix, 999).is_err());
            ix[i] ^= 1;
        }
        assert!(register(&mut d, &sponsor, &ix, 999).is_err());
        assert!(register(&mut d, &first, &ix, 1000).is_err());
        register(&mut d, &first, &ix, 999).unwrap();
        assert!(register(&mut d, &first, &ix, 999).is_err());
        for _ in 1..CAP {
            register(&mut d, &Pubkey::new_unique(), &ix, 999).unwrap();
        }
        assert!(register(&mut d, &Pubkey::new_unique(), &ix, 999).is_err());
        assert_eq!(leader(&d), sponsor);
        for row in d[HEADER..].chunks_exact_mut(ENTRY) {
            row[32..].copy_from_slice(&16100_u16.to_le_bytes());
        }
        assert_eq!(leader(&d), first);
    }
}
