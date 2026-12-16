export type Hex = string
export type Side = 'heroes' | 'enemies'
export type Terrain = '.' | '#' | 'W' | 'T' | 'B'
export interface Cell {
  hex: Hex
  q: number
  r: number
  terrain: Terrain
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
  actions?: Record<string, { name: string }>
  itemActions?: Record<string, { name: string }>
  passives?: Record<string, { name: string; targetId?: string }>
  spellcasting?: { pactSlots: number; slotLevel: number }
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
  items: Record<string, { name: string; baseAc?: number; acBonus?: number; saveBonus?: number }>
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
export interface Battle extends Stamp {
  content: Content
  units: Record<string, Unit>
  activeId: string | null
}
export type Command = Stamp &
  ({ type: 'selectHero'; actorId: string } | { type: 'move'; actorId: string; path: Hex[] })
export type Preview = { ok: true; path: Hex[]; costFt: number } | { ok: false; reason: string }
export type Result = { ok: true; state: Battle } | { ok: false; state: Battle; reason: string }
