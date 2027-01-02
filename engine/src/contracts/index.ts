import type terrainCatalog from '../../../content/terrain/catalog.json'

export type Hex = string
export type Side = 'heroes' | 'enemies'
export type Terrain = keyof typeof terrainCatalog.terrain
export type MapObjectId = keyof typeof terrainCatalog.objects
export type DecorationId = keyof typeof terrainCatalog.decorations
export interface Cell {
  hex: Hex
  q: number
  r: number
  terrain: Terrain
  object?: MapObjectId
  objectAnchor?: Hex
  decorations: DecorationId[]
  blocksMovement: boolean
  blocksSight: boolean
}
export interface BlastAction {
  name: string
  rangeFt: number
  toHit: number
  damage: string
  beams: number
  pushHexes: number
  requiresItem?: string
  maxPushesPerCast: number
}
export interface Weapon {
  rangeFt: number
  toHit: number
  toHitAbility?: string
  damage: string
  requiresItem?: string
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
  proficientSkills?: string[]
  proficientSaves?: string[]
  actions?: Record<string, { name: string }> & {
    eldritch_blast?: BlastAction
    spike_growth?: {
      name: string
      rangeFt: number
      radiusHexes: number
      slotCost: number
      enemyPhases: number
      enemyMoveCostMultiplier: number
      damage: string
      requiresItem?: string
    }
    misty_step?: { name: string; rangeFt: number; usesPerEncounter: number; requiresItem?: string }
    bite?: Weapon & { name: string; pushChance: number; pushHexes: number; knockdownOnCritical?: boolean }
    scent?: { name: string; rangeFt: number; requiresItem?: string }
    distract?: { name: string; rangeFt: number; requiresItem?: string }
  }
  itemActions?: Record<string, { name: string }> & {
    dagger_opportunity?: Weapon & { name: string; usableAsAction?: boolean }
  }
  attacks?: (Weapon & { id: string; kind: string; longRangeFt?: number })[]
  features?: {
    shadow_strike?: boolean
    dash?: { movementMultiplier: number; useOnOpening: boolean }
    sneak_attack?: { sector: string; attackCount: number }
    retreat?: { mode: string; successMin?: number }
    overwatch?: { trigger: string; cancelOn: string[] }
    close_range_penalty?: boolean
    flee?: { hpBelow: number }
  }
  rage?: {
    trigger: string
    comparison: string
    threshold: number
    enemyPhases: number
    modifiers: {
      attackDamage: number
      abilities: Record<string, number>
      rangedDisadvantageBeyondHexes: number
    }
  } | null
  passives?: Record<string, { name: string; targetId?: string }> & {
    rescue?: { name: string; targetId: string; restoreHp: number; usesPerEncounter: number }
  }
  spellcasting?: {
    saveDc: number
    pactSlots: number
    slotLevel: number
    requiresItem?: string
    ability: string
  }
}
export type EnemyOrder =
  | { turn: number; action: 'wait' }
  | { turn: number; action: 'search' }
  | { turn: number; action: 'route'; path: Hex[] }
  | { turn: number; action: 'move' | 'watch'; hex: Hex }

export interface Spawn {
  invisible?: boolean
  orders?: EnemyOrder[]
  portraitId?: string
  preferredTargetId?: string
  openingPath?: Hex[]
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
  traps?: { hex: Hex; hasScent: boolean }[]
  spawns: Spawn[]
}
export interface Unit extends Spawn {
  // Чи бачив цього ворога хоча б один герой у поточній сутичці.
  revealed?: boolean
  scentedEnemies?: string[]
  hp: number
  movementFt: number
  actionAvailable: boolean
  bonusActionAvailable: boolean
  slotsUsed?: number
  slotSpentThisTurn?: boolean
  mistyStepsUsed?: number
  reactionAvailable: boolean
  disengaged?: boolean
  provokedBy?: string
  rescuesUsed?: number
  rageTurns?: number
  prone?: boolean
  escaped?: boolean
  // Без targetId Стрілець стежить за самим гексом до своєї наступної активації.
  watch?: { targetId?: string; hex: Hex }
  turnNumber?: number
  dashed?: boolean
  retreatRolled?: boolean
  lastSeen?: Record<string, Hex>
  turnsWithoutSight?: number
  search?: { inspected: Hex[]; destination?: Hex }
}

export function onField(unit: Unit) {
  return unit.hp > 0 && !unit.escaped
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

export const dice = [4, 6, 8, 10, 12, 20, 100] as const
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
export interface PushPlan {
  push: Hex[]
  pushBlocked?: { kind: 'edge' } | { kind: 'obstacle' | 'occupied'; hex: Hex }
}
export interface Shot extends PushPlan {
  targetId: string
  targetProne?: boolean
  distance: number
  direction: number
  sector: 'front' | 'side' | 'rear'
  attack: RollSpec
  damage: RollSpec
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
export interface Attack {
  attackerId: string
  targetId: string
  from: Hex
  to: Hex
}
export interface Strike extends Attack {
  name: string
  reaction: boolean
  ranged?: boolean
  sneak?: 1 | 2
  fromShadow?: boolean
  direction: number
  attack: RollSpec
  damage: RollSpec
  push: Hex[]
  chance: number
  knockdownOnCritical?: boolean
}
export interface Melee extends SightChange {
  strike: Strike
  critical?: boolean
  step: 'attack' | 'damage' | 'push'
  spec: RollSpec
}
type SightChange = { sight?: [string[], string[]] }
export type RollDie = (sides: Die) => number
type CombatAction =
  | { kind: 'spotSpikes'; actorId: string; roll: Roll; dc: number; success: boolean }
  | { kind: 'thorns'; actorId: string; roll: Roll; hex: Hex; hp: number }
  | { kind: 'concentration'; actorId: string; roll: Roll; dc: number; success: boolean }
  | (Attack & { kind: 'blast'; damage: number })
  | (SightChange & {
      kind: 'mistyStep'
      actorId: string
      from: Hex
      to: Hex
      displaced?: { actorId: string; to: Hex }
    })
  | {
      kind: 'move'
      costFt?: number
      actorId: string
      from: Hex
      path: Hex[]
      dash?: boolean
      forced?: boolean
      // ID видимих ворогів на старті й після кожного кроку.
      sight?: string[][]
    }
  | (SightChange & {
      kind: 'strike'
      targetVisible?: boolean
      melee: Melee
      roll: Roll & { hit?: Hit }
      hp: number
      pushedTo?: Hex
      knockedDown?: boolean
    })
  | { kind: 'stand'; actorId: string; costFt: number }
  | (SightChange & { kind: 'rescue'; actorId: string; targetId: string; hex: Hex })
  | { kind: 'skip' | 'rage'; actorId: string; round: number }
  | {
      kind: 'wait'
      actorId: string
      round: number
      reason?: 'holdWatch' | 'avoidingSpikes' | 'outOfReach' | 'lostSight' | 'searching' | 'noRoute' | 'exploring' | 'searched'
      watchHex?: Hex
    }
  | { kind: 'search'; actorId: string; reason: 'alone' | 'timeout' | 'found' }
  | { kind: 'order'; actorId: string; from: Hex; order: EnemyOrder; failed?: boolean }
  | { kind: 'watch'; actorId: string; targetId?: string; from: Hex; hex: Hex; active: boolean }
  | { kind: 'retreat'; actorId: string; roll: Roll; success: boolean }
  | { kind: 'escape'; actorId: string; hex: Hex }
export type CombatEvent = CombatAction & {
  // false, якщо герої не бачили виконавця на початку події.
  visible?: boolean
}
export interface Battle extends Stamp {
  // Позначки між подіями однієї команди. Не потрапляють у журнал гравця.
  diagnostics?: {
    beforeEvent: number
    actorId: string
    hex: Hex
    reason: 'turn' | 'escape' | 'pursue' | 'rear' | 'lastSeen' | 'firingPosition' | 'explore' | 'holdWatch'
    round: number
    targetId?: string
    destination?: Hex
    provokedBy?: string
  }[]
  spikes?: {
    center: Hex
    hexes: Hex[]
    casterId: string
    expires: number
    awareness: Record<string, 'unknown' | 'missed' | 'known'>
  }
  foundTraps?: Hex[]
  events: CombatEvent[]
  melee?: Melee
  travel?: Hex[]
  pendingOrder?: EnemyOrder
  enemyTarget?: string
  retreatCheck?: { actorId: string; successMin: number }
  defeat?: boolean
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
    | { type: 'bite'; actorId: string; targetId: string; faces: number[] }
    | { type: 'dagger'; actorId: string; targetId: string; faces: number[] }
    | { type: 'growth'; actorId: string; target: Hex }
    | { type: 'scent'; actorId: string; faces: number[] }
    | { type: 'distract'; actorId: string; targetId: string }
    | { type: 'disengage'; actorId: string }
    | { type: 'retreatRoll'; actorId: string; face: number }
    | { type: 'meleeRoll'; actorId: string; faces: number[] }
    | { type: 'blast'; actorId: string; choice: BlastChoice }
    | { type: 'mistyStep'; actorId: string; target: Hex }
    | { type: 'face'; actorId: string; target: Hex }
    | { type: 'endTurn'; actorId: string }
    | { type: 'move'; actorId: string; path: Hex[] }
  )
export type Preview = { ok: true; path: Hex[]; costFt: number } | { ok: false; reason: string }
export type Result = { ok: true; state: Battle } | { ok: false; state: Battle; reason: string }
