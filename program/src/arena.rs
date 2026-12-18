//! V1 stays byte-for-byte compatible. V2 stores each match's own two grants
//! alongside its delegated state. No external token accounts or wallet secrets.
use crate::{game, Bad, Invalid};
use solana_program::{clock::Clock, program_error::ProgramError, pubkey::Pubkey, sysvar::Sysvar};

pub const V1: usize = 108;
pub const V2: usize = 196;
const GRANTS: usize = 115;
const READY: usize = 195;
const TTL: i64 = 30 * 60;

pub fn load(data: &[u8]) -> game::Board {
    let mut board = game::initial();
    if data.len() == V1 {
        board[..43].copy_from_slice(&data[65..]);
    } else {
        board.copy_from_slice(&data[65..GRANTS]);
    }
    board
}

pub fn save(data: &mut [u8], board: &game::Board) {
    if data.len() == V1 {
        data[65..].copy_from_slice(&board[..43]);
    } else {
        data[65..GRANTS].copy_from_slice(board);
    }
}

pub fn create(data: &mut [u8], ix: &[u8], host: &Pubkey) -> Result<(), ProgramError> {
    data[..32].copy_from_slice(host.as_ref());
    data[32..64].copy_from_slice(&ix[9..41]);
    if data.len() == V1 {
        save(data, &game::initial());
    } else {
        let board = game::draft(&ix[73..79], 1).ok_or(Bad)?;
        save(data, &board);
        data[READY] = u8::from(data[32..64] == [0; 32]);
        authorize(data, 0, &ix[79..111])?;
    }
    Ok(())
}

fn authorize(data: &mut [u8], side: u8, key: &[u8]) -> Result<(), ProgramError> {
    let slot = GRANTS + 40 * side as usize;
    let other = GRANTS + 40 * (1 - side) as usize;
    if key == [0; 32] {
        data[slot..slot + 40].fill(0);
        return Ok(());
    }
    if &data[..32] == key || &data[32..64] == key || &data[other..other + 32] == key {
        return Err(Bad);
    }
    let expires = Clock::get()?.unix_timestamp.checked_add(TTL).ok_or(Bad)?;
    data[slot..slot + 32].copy_from_slice(key);
    data[slot + 32..slot + 40].copy_from_slice(&expires.to_le_bytes());
    Ok(())
}

// None means the wallet instruction has already been applied.
pub fn resolve(
    data: &mut [u8],
    signer: &Pubkey,
    ix: &[u8],
    board: &game::Board,
) -> Result<Option<u8>, ProgramError> {
    let v2 = data.len() == V2;
    let cpu = data[32..64] == [0; 32];
    let side = if &data[..32] == signer.as_ref() {
        Some(0)
    } else if !cpu && &data[32..64] == signer.as_ref() {
        Some(1)
    } else {
        None
    };
    if v2 && board[21] == 0 {
        if let Some(owner) = side {
            match ix {
                [5, key @ ..] if key.len() == 32 && key != [0; 32] => {
                    authorize(data, owner, key)?;
                    return Ok(None);
                }
                [6] => {
                    authorize(data, owner, &[0; 32])?;
                    return Ok(None);
                }
                [7, rest @ ..] if owner == 1 && data[READY] == 0 && rest.len() == 35 => {
                    let mut ids = [0; 6];
                    ids[..3].copy_from_slice(&board[43..46]);
                    ids[3..].copy_from_slice(&rest[..3]);
                    let next = game::draft(&ids, 1).ok_or(Bad)?;
                    authorize(data, owner, &rest[3..])?;
                    save(data, &next);
                    data[READY] = 1;
                    return Ok(None);
                }
                _ => (),
            }
        }
    }
    if matches!(ix, [1] | [2, ..]) && v2 {
        if data[READY] != 1 || board[21] != 0 {
            return Err(Bad);
        }
        if side.is_none() && *signer != Pubkey::default() {
            for n in 0..=usize::from(!cpu) {
                let offset = GRANTS + n * 40;
                if &data[offset..offset + 32] == signer.as_ref() {
                    let until = i64::from_le_bytes(
                        data[offset + 32..offset + 40]
                            .try_into()
                            .map_err(|_| Invalid)?,
                    );
                    if Clock::get()?.unix_timestamp < until {
                        return Ok(Some(n as u8));
                    }
                }
            }
        }
    }
    side.map(Some).ok_or(Bad)
}
