// Fixed wire format shared by the Solana program and the practice WebAssembly module.
// 0..6 HP, 6..12 armor, 12..18 ultimate cooldowns, 18 round, 19 side,
// 20 shared roll, 21 result (1/2 win, 3 draw), 22 bot seed, 23..43 last two orders.
pub type Board = [u8; 43];
pub const HP: [u8; 6] = [100, 125, 90, 100, 90, 125];
pub const COST: [u8; 4] = [1, 2, 2, 3];
pub const ROLE: [usize; 6] = [0, 1, 2, 0, 2, 1];
pub fn initial() -> Board {
    let mut b = [0; 43];
    b[..6].copy_from_slice(&HP);
    b[18] = 1;
    b
}
pub fn roll(b: &mut Board, seed: u8, tactic: u8) -> bool {
    if b[20] != 0 || b[21] != 0 || b[19] != 0 {
        return false;
    }
    b[20] = 3 + seed % 3;
    b[22] = tactic;
    true
}
fn hit(b: &mut Board, i: usize, amount: u8) {
    let absorbed = b[i + 6].min(amount);
    b[i + 6] -= absorbed;
    b[i] = b[i].saturating_sub(amount - absorbed);
}
fn shield(b: &mut Board, i: usize, amount: u8) {
    b[i + 6] = (b[i + 6] + amount).min(40)
}
fn heal(b: &mut Board, i: usize, amount: u8) {
    b[i] = (b[i] + amount).min(HP[i])
}

fn resolve(b: &mut Board, moves: &[u8]) -> bool {
    if b[21] != 0 || b[20] == 0 || moves.is_empty() || moves.len() > 9 || moves.len() % 3 != 0 {
        return false;
    }
    let side = b[19] as usize;
    let first = side * 3;
    let other = 3 - first;
    let mut energy = b[20];
    let mut used = [false; 6];
    let log = 23 + side * 10;
    b[log] = moves.len() as u8;
    b[log + 1..log + 1 + moves.len()].copy_from_slice(moves);
    for m in moves.chunks_exact(3) {
        let (i, k, t) = (m[0] as usize, m[1] as usize, m[2] as usize);
        if i / 3 != side
            || k >= 4
            || t >= 6
            || b[i] == 0
            || b[t] == 0
            || used[i]
            || COST[k] > energy
            || (k == 3 && b[i + 12] > 0)
        {
            return false;
        }
        let role = ROLE[i];
        let friendly = matches!((role, k), (0, 2) | (1, 2) | (2, 1) | (2, 3));
        if (t / 3 == side) != friendly {
            return false;
        }
        used[i] = true;
        energy -= COST[k];
        match (role, k) {
            (_, 0) => hit(b, t, [18, 15, 14][role]),
            (0, 1) => hit(b, t, 34),
            (0, 2) => shield(b, t, 32),
            (0, 3) => {
                for j in other..other + 3 {
                    hit(b, j, 21)
                }
            }
            (1, 1) => {
                hit(b, t, 24);
                shield(b, i, 10)
            }
            (1, 2) => {
                shield(b, t, 24);
                heal(b, t, 10)
            }
            (1, 3) => hit(b, t, 48),
            (2, 1) => {
                if b[t] == HP[t] {
                    return false;
                }
                heal(b, t, 33)
            }
            (2, 2) => {
                b[t + 6] = 0;
                hit(b, t, 26)
            }
            (2, 3) => {
                for j in first..first + 3 {
                    if b[j] > 0 {
                        heal(b, j, 17);
                        shield(b, j, 5)
                    }
                }
            }
            _ => return false,
        }
        if k == 3 {
            b[i + 12] = 2
        }
    }
    for n in &mut b[first + 12..first + 15] {
        *n = n.saturating_sub(1)
    }
    if b[other..other + 3] == [0; 3] {
        b[21] = side as u8 + 1;
    } else if side == 1 && b[18] == 20 {
        let diff = b[..3].iter().map(|&h| h as i16).sum::<i16>()
            - b[3..6].iter().map(|&h| h as i16).sum::<i16>();
        b[21] = if diff > 0 {
            1
        } else if diff < 0 {
            2
        } else {
            3
        };
    } else {
        b[19] ^= 1;
        if side == 1 {
            b[18] += 1;
            b[20] = 0;
        }
    }
    true
}
pub fn play(b: &mut Board, moves: &[u8]) -> bool {
    let mut next = *b;
    if !resolve(&mut next, moves) {
        return false;
    }
    *b = next;
    true
}

// Bot plans in order, so a KO redirects later attacks and a heal never revives.
pub fn bot(b: &mut Board) -> bool {
    if b[19] != 1 || b[21] != 0 || b[20] == 0 {
        return false;
    }
    let mut moves = [0; 9];
    let mut len = 0;
    let mut preview = *b;
    let mut left = b[20];
    for pos in 0..3 {
        let i = 3 + (pos + b[22] as usize) % 3;
        if b[i] == 0 || left == 0 {
            continue;
        }
        let Some(mut t) = (0..3)
            .filter(|&j| preview[j] > 0)
            .min_by_key(|&j| preview[j] + preview[j + 6])
        else {
            break;
        };
        let mut k = if left >= 3 && b[i + 12] == 0 && i != 4 {
            3
        } else if left >= 2 {
            if i == 4 {
                2
            } else {
                1
            }
        } else {
            0
        };
        if i == 4 && left >= 2 && b[22] % 2 == 0 {
            if let Some(ally) = (3..6)
                .filter(|&j| preview[j] > 0 && HP[j] - preview[j] >= 30)
                .min_by_key(|&j| preview[j])
            {
                t = ally;
                k = 1
            }
        }
        moves[len..len + 3].copy_from_slice(&[i as u8, k as u8, t as u8]);
        len += 3;
        left -= COST[k];
        preview = *b;
        if !play(&mut preview, &moves[..len]) {
            return false;
        }
    }
    play(b, &moves[..len])
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn illegal_turn_is_atomic() {
        let mut b = initial();
        assert!(!play(&mut b, &[0, 0, 3]));
        assert!(roll(&mut b, 0, 1));
        assert!(!roll(&mut b, 2, 2));
        for m in [
            &[0, 1, 3, 1, 1, 3][..],
            &[0, 0, 3, 0, 0, 4],
            &[3, 0, 0],
            &[2, 1, 3],
            &[1, 3, 9],
            &[6, 1, 3],
            &[2, 1, 0],
            &[0, 9, 3],
            &[],
        ] {
            let orig = b;
            assert!(!play(&mut b, m));
            assert_eq!(b, orig)
        }
    }
    #[test]
    fn armor_cooldown_and_ko() {
        let mut b = initial();
        roll(&mut b, 2, 0);
        assert!(play(&mut b, &[0, 3, 3, 1, 2, 0]));
        assert_eq!(&b[3..6], &[79, 69, 104]);
        assert!(play(&mut b, &[5, 3, 0]));
        assert_eq!(b[0], 76);
        roll(&mut b, 0, 0);
        assert!(!play(&mut b, &[0, 3, 5]));
        b[3] = 10;
        assert!(!play(&mut b, &[0, 0, 3, 1, 0, 3]));
        assert!(play(&mut b, &[0, 0, 3]));
        assert_eq!(b[12], 0);
        assert!(!play(&mut b, &[3, 0, 0]));
        assert!(!play(&mut b, &[4, 1, 3]));
    }
    #[test]
    fn bot_finishes_matches() {
        for seed in 0u8..=255 {
            let mut b = initial();
            while b[21] == 0 {
                let tactic = seed.wrapping_add(b[18]);
                assert!(roll(&mut b, seed, tactic));
                let i = (0..3).find(|&i| b[i] > 0).unwrap();
                let t = (3..6).find(|&i| b[i] > 0).unwrap();
                assert!(play(&mut b, &[i as u8, 0, t as u8]));
                if b[21] == 0 {
                    assert!(bot(&mut b))
                }
            }
            assert!(b[18] <= 20);
            assert!(!play(&mut b, &[0, 0, 3]));
        }
    }
}
