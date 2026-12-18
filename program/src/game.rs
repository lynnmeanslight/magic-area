// Fixed wire format shared by the Solana program and the practice WebAssembly module.
// 0..6 HP, 6..12 armor, 12..18 ultimate cooldowns, 18 round, 19 side,
// 20 shared roll, 21 result (1/2 win, 3 draw), 22 bot seed, 23..43 last two orders.
// V2 adds six roster IDs and a rules byte. Mode 0 reproduces V1 exactly,
// 1 is the competitive game, 2 is the practice-only rookie CPU.
pub type Board = [u8; 50];
pub const HP: [u8; 6] = [100, 125, 90, 100, 90, 125];
pub const COST: [u8; 4] = [1, 2, 2, 3];
pub const ROLE: [usize; 12] = [0, 1, 2, 0, 2, 1, 0, 1, 2, 0, 2, 1];
pub const HEALTH: [u8; 12] = [100, 125, 90, 100, 90, 125, 95, 120, 95, 105, 85, 130];
pub fn draft(ids: &[u8], mode: u8) -> Option<Board> {
    if ids.len() != 6 || !(1..=2).contains(&mode) {
        return None;
    }
    let mut b = initial();
    for side in ids.chunks_exact(3) {
        if side[0] == side[1] || side[0] == side[2] || side[1] == side[2] {
            return None;
        }
    }
    for (i, &id) in ids.iter().enumerate() {
        b[i] = *HEALTH.get(id as usize)?;
    }
    b[43..49].copy_from_slice(ids);
    b[49] = mode;
    Some(b)
}
fn hero(b: &Board, i: usize) -> usize {
    b[43 + i] as usize
}
fn max_hp(b: &Board, i: usize) -> u8 {
    HEALTH[hero(b, i)]
}
pub fn initial() -> Board {
    let mut b = [0; 50];
    b[43..49].copy_from_slice(&[0, 1, 2, 3, 4, 5]);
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
    b[i] = (b[i] + amount).min(max_hp(b, i))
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
    let mut previous_target = None;
    let mut chain = 0;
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
        let id = hero(b, i);
        let role = ROLE[id];
        let friendly = matches!((role, k), (0, 2) | (1, 2) | (2, 1) | (2, 3));
        if (t / 3 == side) != friendly {
            return false;
        }
        used[i] = true;
        energy -= COST[k];
        let v2 = b[49] != 0;
        let single = !friendly && !(role == 0 && k == 3);
        chain = if v2 && single && previous_target == Some(t) {
            chain + 1
        } else {
            0
        };
        previous_target = if single { Some(t) } else { None };
        let mut bonus = chain * 6;
        if v2 && single {
            bonus += match id {
                0 if k == 0 => 4, // Cluck
                3 if b[t] <= max_hp(b, t) / 2 => 8,
                6 if chain > 0 => 6,
                9 if k == 1 => 6,
                10 if b[t + 6] > 0 => 8,
                11 if b[i + 6] > 0 => 6,
                _ => 0,
            };
        }
        match (role, k) {
            (_, 0) => hit(b, t, [18, 15, 14][role] + bonus),
            (0, 1) => hit(b, t, 34 + bonus),
            (0, 2) => shield(b, t, 32),
            (0, 3) => {
                for j in other..other + 3 {
                    hit(b, j, 21)
                }
            }
            (1, 1) => {
                hit(b, t, 24 + bonus);
                shield(b, i, 10)
            }
            (1, 2) => {
                shield(b, t, 24);
                heal(b, t, 10)
            }
            (1, 3) => hit(b, t, 48 + bonus),
            (2, 1) => {
                if b[t] == max_hp(b, t) {
                    return false;
                }
                heal(b, t, 33)
            }
            (2, 2) => {
                b[t + 6] = 0;
                hit(b, t, 26 + bonus)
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
        if v2 {
            match id {
                1 if k == 2 => shield(b, i, 8),
                2 if k == 1 => shield(b, t, 8),
                4 if k == 2 => heal(b, i, 8),
                5 if k == 3 => shield(b, i, 12),
                7 if k == 0 => shield(b, i, 6),
                8 if friendly => {
                    for j in first..first + 3 {
                        if b[j] > 0 {
                            heal(b, j, 4)
                        }
                    }
                }
                _ => (),
            }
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
    if b[49] != 0 {
        return rival(b);
    }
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

// Rookie spreads attacks in round one and in some later rounds. Rivals focus fire, heal a
// wounded teammate when possible and spend their remaining energy on ultimates.
fn rival(b: &mut Board) -> bool {
    if b[19] != 1 || b[21] != 0 || b[20] == 0 {
        return false;
    }
    let easy = b[49] == 2;
    let seed = b[22] as usize;
    let spread = easy && (b[18] == 1 || seed % 5 < 3);
    let mut q = [0; 9];
    let mut used = 0;
    let mut preview = *b;
    let mut energy = b[20];
    let mut alive = (3..6).filter(|&i| b[i] > 0).count();
    for n in 0..3 {
        let i = 3 + (seed + n) % 3;
        if b[i] == 0 || energy == 0 || preview[21] != 0 {
            continue;
        }
        let role = ROLE[hero(b, i)];
        let Some(mut t) = (0..3).filter(|&j| preview[j] > 0).min_by_key(|&j| {
            if spread {
                (j + seed + n) % 3
            } else {
                (preview[j] + preview[j + 6]) as usize
            }
        }) else {
            break;
        };
        let mut k = if spread {
            0
        } else if energy as usize >= alive + 2 && role != 2 && b[i + 12] == 0 {
            3
        } else if energy as usize > alive {
            if role == 2 {
                2
            } else {
                1
            }
        } else {
            0
        };
        if role == 2 && k == 2 && seed % 2 == 0 {
            if let Some(patient) = (3..6)
                .filter(|&j| preview[j] > 0 && max_hp(&preview, j) - preview[j] >= 30)
                .min_by_key(|&j| preview[j])
            {
                k = 1;
                t = patient;
            }
        }
        q[used..used + 3].copy_from_slice(&[i as u8, k as u8, t as u8]);
        used += 3;
        energy -= COST[k];
        alive -= 1;
        preview = *b;
        if !play(&mut preview, &q[..used]) {
            return false;
        }
    }
    if used == 0 {
        return false;
    }
    *b = preview;
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_lineups_can_play_to_completion() {
        for a in 0..12 {
            for b in 0..12 {
                for c in 0..12 {
                    for difficulty in 1..=2 {
                        let Some(mut state) = draft(&[a, b, c, c, b, a], difficulty) else {
                            assert!(a == b || a == c || b == c);
                            continue;
                        };
                        while state[21] == 0 {
                            let r = state[18];
                            assert!(r <= 20);
                            assert!(roll(&mut state, r + a, b * c + r));
                            let target = (3..6).find(|&i| state[i] > 0).unwrap() as u8;
                            let actor = (0..3).find(|&i| state[i] > 0).unwrap() as u8;
                            assert!(play(&mut state, &[actor, 0, target]));
                            if state[21] == 0 {
                                assert!(bot(&mut state));
                            }
                        }
                    }
                }
            }
        }
    }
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
