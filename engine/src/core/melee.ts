import {
  dice, onField,
  type Battle,
  type Profile,
  type RollSpec,
  type Strike,
  type Unit,
  type Weapon,
} from '../contracts'
import { attackResult, resolveRoll } from './dice'
import { canSee } from './navigation'
import { direction, distance, neighbors, pushPath } from './hex'

export function meleeWeapon(profile: Profile): Weapon | undefined {
  const weapon =
    profile.actions?.bite ??
    profile.itemActions?.dagger_opportunity ??
    profile.attacks?.find((entry) => entry.kind === 'melee')
  if (weapon?.requiresItem && !Object.values(profile.inventory.equipped).includes(weapon.requiresItem))
    return
  return weapon
}

export function strikeInfo(
  state: Battle,
  attackerId: string,
  targetId: string,
  reaction: boolean,
  followUp?: 'hit' | 'miss',
): Strike | undefined {
  const {
    units,
    content: { cells, profiles, items, hexSizeFt },
  } = state
  const actor = units[attackerId],
    target = units[targetId]
  if (!actor || !target || !onField(actor) || !onField(target) || actor.side === target.side) return
  if (reaction ? !actor.reactionAvailable : !actor.actionAvailable && !followUp) return
  const profile = profiles[actor.profileId]
  const weapon = meleeWeapon(profile)
  const from = cells[actor.hex], to = cells[target.hex]
  const axis = direction(from,to)
  if (!weapon || axis < 0 || !canSee(state,actor.hex,target.hex)) return
  if (weapon.rangeFt < hexSizeFt) return
  const behind = axis === target.facing
  const sneak = behind && !reaction && profile.features?.sneak_attack?.attackCount === 2
  if (followUp && !sneak) return
  const bite = profile.actions?.bite
  const item = weapon.requiresItem ? items[weapon.requiresItem] : undefined
  const name =
    bite?.name ??
    profile.itemActions?.dagger_opportunity?.name ??
    item?.visibleName ??
    item?.name ??
    'Ближня атака'
  const attack: RollSpec = {
    die: 20,
    count: 1,
    mode: 'normal',
    bonuses: [
      { source: name, value: weapon.toHit - profile.proficiencyBonus },
      { source: 'Майстерність', value: profile.proficiencyBonus },
    ],
  }
  const [, count, sides, bonus] = /^(\d+)d(\d+)([+-]\d+)?$/.exec(weapon.damage) ?? []
  const die = dice.find((d) => d === Number(sides))
  if (!die) return
  const damage: RollSpec = {
    die,
    count: Number(count),
    mode: 'normal',
    bonuses: [{ source: name, value: Number(bonus ?? 0) }],
  }
  if (behind && followUp !== 'hit') damage.bonuses.push({ source: 'Зі спини', value: 2 })
  if (actor.rageTurns && profile.rage)
    damage.bonuses.push({ source: 'Лють', value: profile.rage.modifiers.attackDamage })
  return {
    attackerId,
    targetId,
    from: actor.hex,
    to: target.hex,
    name,
    attack,
    damage,
    direction: axis,
    reaction,
    sneak: sneak ? (followUp ? 2 : 1) : undefined,
    push: bite ? pushPath(state, target, axis, bite.pushHexes) : [],
    chance: Math.round((bite?.pushChance ?? 0) * 100),
  }
}

export function biteTargets(state: Battle) {
  const targets = new Map<string, Strike>()
  const actor = state.activeId && state.units[state.activeId]
  if (!actor || state.melee || state.cast || !state.content.profiles[actor.profileId].actions?.bite)
    return targets
  for (const id of Object.keys(state.units)) {
    const strike = strikeInfo(state, actor.instanceId, id, false)
    if (strike) targets.set(id, strike)
  }
  return targets
}

// Усі зміни нижче стосуються лише робочої копії поточної команди.
export function beginStrike(state: Battle, strike: Strike) {
  const actor = state.units[strike.attackerId]
  if (strike.reaction) actor.reactionAvailable = false
  else actor.actionAvailable = false
  actor.facing = strike.direction
  state.melee = { strike, step: 'attack', spec: strike.attack }
}

export function triggerRage(state: Battle, target: Unit) {
  const profile = state.content.profiles[target.profileId]
  const rage = profile.rage
  if (!rage || target.profileId !== 'thug' || target.rageTurns !== undefined || !target.hp) return
  if (profile.maxHp - target.hp <= profile.maxHp * rage.threshold) return
  target.rageTurns = rage.enemyPhases
  state.events.push({ kind: 'rage', actorId: target.instanceId, round: state.round })
}

function rescue(state: Battle, target: Unit) {
  const { cells, profiles } = state.content
  const units = Object.values(state.units)
  for (const dog of units) {
    const ability = profiles[dog.profileId].passives?.rescue
    if (
      !dog.hp ||
      ability?.targetId !== target.profileId ||
      (dog.rescuesUsed ?? 0) >= ability.usesPerEncounter
    )
      continue
    if (distance(cells[dog.hex], cells[target.hex]) !== 1) {
      const next = neighbors(cells[target.hex], cells).find(
        (cell) => cell.terrain === '.' && !units.some((u) => onField(u) && u.hex === cell.hex),
      )
      if (!next) continue
      dog.hex = next.hex
    }
    target.hp = ability.restoreHp
    dog.rescuesUsed = (dog.rescuesUsed ?? 0) + 1
    state.events.push({
      kind: 'rescue',
      actorId: dog.instanceId,
      targetId: target.instanceId,
      hex: dog.hex,
    })
    return
  }
}

export function resolveStrike(state: Battle, faces: number[]) {
  const melee = state.melee!
  const { step, strike, spec } = melee
  const { damage, targetId } = strike
  const target = state.units[targetId]
  const roll = resolveRoll(spec, faces)
  state.melee = undefined
  let pushedTo: string | undefined
  if (step === 'attack') {
    const hit = attackResult(roll, state.content.profiles[target.profileId].ac)
    state.lastRoll = { ...roll, hit }
    if (hit !== 'miss') {
      const spec = hit === 'critical' ? { ...damage, count: damage.count * 2 } : damage
      state.melee = { strike, step: 'damage', spec }
    }
  } else if (step === 'damage') {
    state.lastRoll = roll
    target.hp = Math.max(0, target.hp - roll.total)
    if (target.hp && strike.push.length) {
      state.melee = { strike, step: 'push', spec: { die: 100, count: 1, mode: 'normal', bonuses: [] } }
    }
  } else {
    state.lastRoll = roll
    if (roll.total <= strike.chance) {
      pushedTo = strike.push.at(-1)!
      target.hex = pushedTo
      if (strike.reaction) state.travel = undefined
    }
  }
  state.events.push({ kind: 'strike', melee, roll: state.lastRoll, hp: target.hp, pushedTo })
  if (strike.sneak === 1 && !state.melee && onField(target)) {
    const second = strikeInfo(state,strike.attackerId,targetId,false,step === 'attack' ? 'miss' : 'hit')
    if (second) beginStrike(state,second)
  }
  if (step !== 'damage') return
  triggerRage(state, target)
  if (target.hp) return
  if (strike.reaction) state.travel = undefined
  rescue(state, target)
  if (!Object.values(state.units).some((u) => u.side === target.side && onField(u))) {
    if (target.side === 'heroes') state.defeat = true
    else state.victory = true
    state.activeId = null
    state.enemyTarget = undefined
  }
}
