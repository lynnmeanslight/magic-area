import { names, starter } from './game'

export const frames = [
  { name: 'Classic', cost: 0, color: '#55e8ff' },
  { name: 'Solar flare', cost: 30, color: '#ffb027' },
  { name: 'Toxic blast', cost: 60, color: '#abff35' },
  { name: 'Candy riot', cost: 90, color: '#ff64cd' },
]
export const fresh = () => ({
  xp: 0,
  stars: 0,
  played: 0,
  wins: 0,
  daily: '',
  owned: [0],
  frame: 0,
  team: starter,
  mastery: names.map(() => 0),
  claimed: [] as string[],
})
export type Profile = ReturnType<typeof fresh>
const storageKey = 'arena.profile.v2'
export function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    const valid = (v: number) => Number.isSafeInteger(v) && v >= 0
    if (
      p &&
      [p.xp, p.stars, p.played, p.wins, p.frame].every(valid) &&
      Array.isArray(p.team) &&
      p.team.length === 3 &&
      new Set(p.team).size === 3 &&
      p.team.every((id: number) => valid(id) && names[id]) &&
      Array.isArray(p.mastery) &&
      p.mastery.length === names.length &&
      p.mastery.every(valid) &&
      Array.isArray(p.owned) &&
      p.owned.every((i: number) => valid(i) && frames[i]) &&
      p.owned.includes(p.frame) &&
      Array.isArray(p.claimed) &&
      typeof p.daily === 'string'
    )
      return p
  } catch {
    /* Progress still works during the current visit. */
  }
  return fresh()
}
export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(p))
    return true
  } catch {
    return false
  }
}
export function equip(p: Profile, index: number) {
  const item = frames[index]
  if (!item) return p
  if (p.owned.includes(index)) return { ...p, frame: index }
  if (p.stars < item.cost) return p
  return { ...p, frame: index, stars: p.stars - item.cost, owned: [...p.owned, index] }
}
export const today = () => new Date().toISOString().slice(0, 10)
export const level = (xp: number) => 1 + Math.floor(xp / 100)
export type Loot = { xp: number; stars: number; daily: boolean; levelUp: boolean }
export function award(
  p: Profile,
  ids: number[],
  win: boolean,
  match: string,
  date = today(),
): { profile: Profile; loot?: Loot } {
  if (match && p.claimed.includes(match)) return { profile: p }
  const daily = win && p.daily !== date
  const xp = win ? 60 : 25,
    stars = (win ? 15 : 5) + (daily ? 15 : 0)
  const profile = {
    ...p,
    xp: p.xp + xp,
    stars: p.stars + stars,
    wins: p.wins + Number(win),
    played: p.played + 1,
    daily: daily ? date : p.daily,
    claimed: match ? [...p.claimed, match] : p.claimed,
    mastery: p.mastery.map((n, i) => n + Number(ids.includes(i))),
  }
  return { profile, loot: { xp, stars, daily, levelUp: level(profile.xp) > level(p.xp) } }
}
