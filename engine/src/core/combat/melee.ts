import {
  dice,
  onField,
  type Battle,
  type Hex,
  type Profile,
  type RollSpec,
  type Strike,
  type Unit,
  type Weapon,
} from '../../contracts'
import { direction, distance, facingToward, neighbors, pushPlan } from '../board/hex'
import { canSee } from '../board/navigation'
import { pushThrough, recordEvent, relocate, revealEnemies, seenByHeroes, visibleEnemyIds } from '../board/sight'
import { cancelWatch, rangedWeapon, threatened } from '../enemies/archer'
import { attackDice, attackResult, resolveRoll } from './dice'

export function meleeWeapon(profile: Profile): Weapon | undefined {
  const weapon =
    profile.actions?.bite ??
    profile.itemActions?.dagger_opportunity ??
    profile.attacks?.find((entry) => entry.kind === 'melee')
  if (weapon?.requiresItem && !Object.values(profile.inventory.equipped).includes(weapon.requiresItem))
    return
  return weapon
}

export function daggerAction(profile: Profile) {
  const dagger = profile.itemActions?.dagger_opportunity
  return dagger?.usableAsAction && dagger === meleeWeapon(profile) ? dagger : undefined
}

export function strikeInfo(
  state: Battle,
  attackerId: string,
  targetId: string,
  reaction: boolean,
  { ranged, followUp }: { ranged?: boolean; followUp?: 'hit' | 'miss' } = {},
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
  const bow = ranged ? rangedWeapon(profile) : undefined
  const weapon = ranged ? bow : meleeWeapon(profile)
  const from = cells[actor.hex],
    to = cells[target.hex]
  const axis = ranged ? facingToward(from, to) : direction(from, to)
  const steps = distance(from, to)
  if (!weapon || axis < 0 || !canSee(state, actor.hex, target.hex)) return
  if (actor.side === 'heroes' && !seenByHeroes(state, target)) return
  if ((bow?.longRangeFt ?? weapon.rangeFt) < steps * hexSizeFt) return
  const rage = actor.rageTurns ? profile.rage?.modifiers : undefined
  const penalty =
    ranged &&
    ((profile.features?.close_range_penalty && threatened(state, actor)) ||
      (rage && steps > rage.rangedDisadvantageBeyondHexes) ||
      steps * hexSizeFt > weapon.rangeFt)
  const behind = axis === target.facing
  const sneak = behind && !reaction && profile.features?.sneak_attack?.attackCount === 2
  if (followUp && !sneak) return
  const bite = profile.actions?.bite
  const dagger = profile.itemActions?.dagger_opportunity
  if (weapon === dagger && !reaction && !dagger.usableAsAction) return
  const item = weapon.requiresItem ? items[weapon.requiresItem] : undefined
  const name =
    bite?.name ??
    dagger?.name ??
    item?.visibleName ??
    item?.name ??
    'Ближня атака'
  const modifierSource = weapon === dagger ? 'Спритність' : name
  const attack: RollSpec = {
    ...attackDice(actor, target, steps, penalty),
    bonuses: [
      { source: modifierSource, value: weapon.toHit - profile.proficiencyBonus },
      { source: 'Майстерність', value: profile.proficiencyBonus },
    ],
  }
  if (rage && weapon.toHitAbility) {
    const score = profile.abilities[weapon.toHitAbility]
    const change = rage.abilities[weapon.toHitAbility] ?? 0
    const delta = Math.floor((score + change) / 2) - Math.floor(score / 2)
    if (delta) attack.bonuses.push({ source: 'Лють', value: delta })
  }
  const [, count, sides, bonus] = /^(\d+)d(\d+)([+-]\d+)?$/.exec(weapon.damage) ?? []
  const die = dice.find((d) => d === Number(sides))
  if (!die) return
  const damage: RollSpec = {
    die,
    count: Number(count),
    mode: 'normal',
    bonuses: [{ source: modifierSource, value: Number(bonus ?? 0) }],
  }
  if (behind && followUp !== 'hit') damage.bonuses.push({ source: 'Зі спини', value: 2 })
  if (rage) damage.bonuses.push({ source: 'Лють', value: rage.attackDamage })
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
    ranged,
    sneak: sneak ? (followUp ? 2 : 1) : undefined,
    push: bite ? pushPlan(state, target, from, bite.pushHexes,
      actor.side === 'heroes' ? new Set(Object.values(state.units)
        .filter((u) => u.side === 'enemies' && !seenByHeroes(state, u))
        .map((u) => u.instanceId)) : undefined).push : [],
    chance: Math.round((bite?.pushChance ?? 0) * 100),
    knockdownOnCritical: bite?.knockdownOnCritical,
  }
}

export function meleeTargets(state: Battle, action: 'bite' | 'dagger') {
  const targets = new Map<string, Strike>()
  const actor = state.activeId && state.units[state.activeId]
  if (!actor || actor.side !== 'heroes' || state.melee || state.cast || !actor.actionAvailable) return targets
  const profile = state.content.profiles[actor.profileId]
  if (!(action === 'bite' ? profile.actions?.bite : daggerAction(profile))) return targets
  for (const id of Object.keys(state.units)) {
    const strike = strikeInfo(state, actor.instanceId, id, false)
    if (strike) targets.set(id, strike)
  }
  return targets
}

// Усі зміни нижче стосуються лише робочої копії поточної команди.
export function beginStrike(state: Battle, strike: Strike) {
  const actor = state.units[strike.attackerId]
  const before = visibleEnemyIds(state)
  if (state.content.profiles[actor.profileId].features?.shadow_strike && !actor.revealed) {
    // Першу спробу атаки видно ще до кидка, зокрема під час реакції.
    actor.revealed = true
    strike = { ...strike, fromShadow: true }
  }
  cancelWatch(state, state.units[strike.targetId])
  if (strike.reaction) {
    actor.reactionAvailable = false
    if (strike.ranged) actor.watch = undefined
    else cancelWatch(state, actor)
  } else actor.actionAvailable = false
  actor.facing = strike.direction
  state.melee = { strike, step: 'attack', spec: strike.attack }
  const after = revealEnemies(state)
  if (after.length > before.length) state.melee.sight = [before, after]
}

export function triggerRage(state: Battle, target: Unit) {
  const units = Object.values(state.units)
  for (const unit of units) {
    const profile = state.content.profiles[unit.profileId]
    const rage = profile.rage
    if (!rage || unit.rageTurns !== undefined || !onField(unit)) continue
    let fraction: number
    if (rage.trigger === 'allies_dead') {
      if (target.hp || unit.side !== target.side) continue
      const allies = units.filter((other) => other !== unit && other.side === unit.side)
      if (!allies.length) continue
      fraction = allies.filter((other) => !other.hp).length / allies.length
    } else {
      if (unit !== target) continue
      fraction = (profile.maxHp - unit.hp) / profile.maxHp
    }
    if (rage.comparison === 'gte' ? fraction < rage.threshold : fraction <= rage.threshold) continue
    unit.rageTurns = rage.enemyPhases
    recordEvent(state, { kind: 'rage', actorId: unit.instanceId, round: state.round })
  }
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
    const before = visibleEnemyIds(state)
    if (distance(cells[dog.hex], cells[target.hex]) !== 1) {
      const next = neighbors(cells[target.hex], cells).find(
        (cell) => !cell.blocksMovement && !units.some((u) => onField(u) && u.hex === cell.hex),
      )
      if (!next) continue
      relocate(state, dog, next.hex)
    }
    target.hp = ability.restoreHp
    dog.rescuesUsed = (dog.rescuesUsed ?? 0) + 1
    recordEvent(state, {
      kind: 'rescue',
      sight: [before, revealEnemies(state)],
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
  const attacker = state.units[strike.attackerId]
  const visible = attacker.side === 'heroes' || seenByHeroes(state, attacker)
  const targetVisible = target.side === 'heroes' || seenByHeroes(state, target)
  const roll = resolveRoll(spec, faces)
  const before = step === 'damage' && roll.total >= target.hp ? visibleEnemyIds(state) : undefined
  state.melee = undefined
  let pushPath: Hex[] = []
  let knockedDown = false
  if (step === 'attack') {
    const hit = attackResult(roll, state.content.profiles[target.profileId].ac)
    state.lastRoll = { ...roll, hit }
    if (hit !== 'miss') {
      const spec = hit === 'critical' ? { ...damage, count: damage.count * 2 } : damage
      state.melee = { strike, step: 'damage', spec, critical: hit === 'critical' }
    }
  } else if (step === 'damage') {
    state.lastRoll = roll
    target.hp = Math.max(0, target.hp - roll.total)
    if (target.hp && melee.critical && strike.knockdownOnCritical) {
      knockedDown = !target.prone
      target.prone = true
    } else if (target.hp && strike.push.length) {
      state.melee = { strike, step: 'push', spec: { die: 100, count: 1, mode: 'normal', bonuses: [] } }
    }
  } else {
    state.lastRoll = roll
    if (roll.total <= strike.chance) {
      pushPath = pushPlan(state, target, state.content.cells[strike.from], strike.push.length).push
      if (pushPath.length && strike.reaction) {
        state.travel = undefined
        if (target.profileId === 'archer') state.enemyTarget = undefined
      }
    }
  }
  state.events.push({
    kind: 'strike',
    melee,
    roll: state.lastRoll,
    hp: target.hp,
    pushedTo: pushPath.at(-1),
    knockedDown,
    visible,
    targetVisible,
    sight: before && [before, visibleEnemyIds(state)],
  })
  if (pushPath.length) pushThrough(state, target, pushPath)
  if (strike.sneak === 1 && !state.melee && onField(target)) {
    const second = strikeInfo(state, strike.attackerId, targetId, false, {
      followUp: step === 'attack' ? 'miss' : 'hit',
    })
    if (second) beginStrike(state, second)
  }
  if (step !== 'damage') return
  triggerRage(state, target)
  if (target.hp) return
  if (strike.reaction) state.travel = undefined
  rescue(state, target)
  for (const unit of Object.values(state.units)) {
    if (unit.watch?.targetId === targetId && (!target.hp || target.hex === unit.watch.hex))
      cancelWatch(state, unit)
  }
  if (!Object.values(state.units).some((u) => u.side === target.side && onField(u))) {
    if (target.side === 'heroes') state.defeat = true
    else state.victory = true
    state.activeId = null
    state.enemyTarget = undefined
  }
}
