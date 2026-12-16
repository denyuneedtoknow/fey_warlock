export type Hex = string
export type Side = 'heroes' | 'enemies'
export type Terrain = '.' | '#' | 'W' | 'T' | 'B'
export interface Cell {
  hex: Hex
  q: number
  r: number
  terrain: Terrain
}
export interface BlastAction {
  name: string
  rangeFt: number
  toHit: number
  damage: string
  beams: number
  pushHexes: number
  maxPushesPerCast: number
}
export interface Profile {
  id: string
  name: string
  symbol: string
  ac: number
  maxHp: number
  speedFt: number
  abilities: Record<string, number>
  inventory: {
    equipped: Record<string, string>
    backpack: Record<string, number>
    coins?: { gold: number; silver: number; copper: number }
  }
  proficiencyBonus: number
  proficientSaves?: string[]
  actions?: Record<string, { name: string }> & { eldritch_blast?: BlastAction }
  itemActions?: Record<string, { name: string }>
  passives?: Record<string, { name: string; targetId?: string }>
  spellcasting?: {
    saveDc: number
    pactSlots: number
    slotLevel: number
    requiresItem?: string
    ability: string
  }
}
export interface Spawn {
  instanceId: string
  profileId: string
  side: Side
  hex: Hex
  facing: number
}
export interface Content {
  id: string
  name: string
  hexSizeFt: number
  cells: Record<Hex, Cell>
  profiles: Record<string, Profile>
  items: Record<
    string,
    {
      name: string
      visibleName?: string
      baseAc?: number
      acBonus?: number
      saveBonus?: number
      spellAttackBonus?: number
    }
  >
  spawns: Spawn[]
}
export interface Unit extends Spawn {
  hp: number
  movementFt: number
  actionAvailable: boolean
}
export interface Stamp {
  attemptId: number
  revision: number
}
export interface Initiative {
  actorId: string
  roll: number
  modifier: number
  total: number
}

export const dice = [4, 6, 8, 10, 12, 20] as const
export type Die = (typeof dice)[number]
export type RollMode = 'normal' | 'advantage' | 'disadvantage'
export interface RollSpec {
  die: Die
  count: number
  mode: RollMode
  bonuses: { source: string; value: number }[]
}
export interface Roll extends RollSpec {
  faces: number[]
  kept: number
  total: number
}
export type Hit = 'miss' | 'hit' | 'critical'
export interface Shot {
  targetId: string
  distance: number
  direction: number
  sector: 'front' | 'side' | 'rear'
  attack: RollSpec
  damage: RollSpec
  push: Hex[]
  pushDc: number
}
export interface Cast {
  beam: number
  pushesLeft: number
  rearHits: string[]
  pending?: { step: 'damage'; shot: Shot; critical: boolean } | { step: 'push'; shot: Shot }
}
export type BlastChoice =
  | { step: 'attack'; targetId: string; faces: number[] }
  | { step: 'damage'; faces: number[] }
  | { step: 'push'; accept: true; faces: number[] }
  | { step: 'push'; accept: false }
  | { step: 'skip' }
export interface Battle extends Stamp {
  cast?: Cast
  lastRoll?: Roll & { hit?: Hit; save?: { dc: number; passed: boolean; targetId: string } }
  victory?: boolean
  order: Initiative[]
  round: number
  skipped: { actorId: string; round: number }[]
  content: Content
  units: Record<string, Unit>
  activeId: string | null
}
export type Command = Stamp &
  (
    | { type: 'blast'; actorId: string; choice: BlastChoice }
    | { type: 'face'; actorId: string; target: Hex }
    | { type: 'endTurn'; actorId: string }
    | { type: 'move'; actorId: string; path: Hex[] }
  )
export type Preview = { ok: true; path: Hex[]; costFt: number } | { ok: false; reason: string }
export type Result = { ok: true; state: Battle } | { ok: false; state: Battle; reason: string }
