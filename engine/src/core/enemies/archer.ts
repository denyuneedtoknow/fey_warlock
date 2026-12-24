import { recordEvent } from '../board/sight'
import { onField, type Battle, type Hex, type Profile, type Unit } from '../../contracts'
import { distance, facingToward } from '../board/hex'
import { canSee, destinations } from '../board/navigation'
import { heroes, type Approach } from './targets'

export function rangedWeapon(profile: Profile) {
  return profile.attacks?.find(
    (weapon) =>
      weapon.kind === 'ranged' &&
      (!weapon.requiresItem || Object.values(profile.inventory.equipped).includes(weapon.requiresItem)),
  )
}

export function threatened(state: Battle, actor: Unit, hex = actor.hex) {
  const { cells } = state.content
  return Object.values(state.units).some(
    (unit) => onField(unit) && unit.side !== actor.side && distance(cells[hex], cells[unit.hex]) === 1,
  )
}

function inRange(state: Battle, actor: Unit, from: Hex, to: Hex) {
  const weapon = rangedWeapon(state.content.profiles[actor.profileId])
  const { cells, hexSizeFt } = state.content
  return (
    weapon &&
    distance(cells[from], cells[to]) * hexSizeFt <= (weapon.longRangeFt ?? weapon.rangeFt) &&
    canSee(state, from, to)
  )
}

export function cancelWatch(state: Battle, actor: Unit) {
  if (!actor.watch) return
  recordEvent(state, {
    kind: 'watch',
    actorId: actor.instanceId,
    from: actor.hex,
    ...actor.watch,
    active: false,
  })
  actor.watch = undefined
}

export function watchHex(state: Battle, actor: Unit, hex: Hex) {
  if (actor.hex === hex || !actor.reactionAvailable || !inRange(state, actor, actor.hex, hex)) return false
  cancelWatch(state, actor)
  actor.watch = { hex }
  actor.facing = facingToward(state.content.cells[actor.hex], state.content.cells[hex])
  actor.actionAvailable = false
  recordEvent(state, { kind: 'watch', actorId: actor.instanceId, from: actor.hex, hex, active: true })
  return true
}

// Автоматичне стеження за героєм не змінює заданої точки засідки.
export function observeStep(state: Battle, hero: Unit, from: Hex) {
  const targetId = hero.instanceId
  for (const enemy of Object.values(state.units)) {
    if (enemy.side === hero.side || !onField(enemy)) continue
    if (
      !state.content.profiles[enemy.profileId].features?.overwatch ||
      (enemy.watch && !enemy.watch.targetId) ||
      enemy.lastSeen?.[targetId] !== from ||
      !enemy.reactionAvailable ||
      !heroes(state, enemy).includes(hero) ||
      !inRange(state, enemy, enemy.hex, from)
    )
      continue
    enemy.watch = { targetId, hex: from }
    recordEvent(state, {
      kind: 'watch',
      actorId: enemy.instanceId,
      from: enemy.hex,
      ...enemy.watch,
      active: true,
    })
  }
}

export function watchingArcher(state: Battle, hero: Unit) {
  return Object.values(state.units).find(
    (enemy) =>
      enemy.watch?.hex === hero.hex &&
      (!enemy.watch.targetId || enemy.watch.targetId === hero.instanceId) &&
      onField(enemy) &&
      enemy.reactionAvailable &&
      heroes(state, enemy).includes(hero) &&
      inRange(state, enemy, enemy.hex, hero.hex),
  )
}

export function archerRoute(state: Battle, actor: Unit): Approach | undefined {
  const targets = heroes(state, actor)
  const bow = rangedWeapon(state.content.profiles[actor.profileId])
  const adjacent = threatened(state, actor)
  if (actor.watch) {
    const watched = targets.find((u) => u.instanceId === actor.watch!.targetId)
    if (!bow || !watched || canSee(state, actor.hex, watched.hex)) cancelWatch(state, actor)
    else if (!adjacent) return
  }
  if (!bow) return
  const known = targets.flatMap((target) => {
    const targetId = target.instanceId
    const visible = canSee(state, actor.hex, target.hex)
    const hex = visible ? target.hex : actor.lastSeen?.[targetId]
    return hex && hex !== actor.hex ? [{ targetId, hex, visible }] : []
  })
  if (!known.length) return
  const visible = known.filter((t) => t.visible)
  // Після зриву прицілу шукаємо зниклого героя лише за останнім відомим гексом.
  // Не витрачаємо постріл на порожній гекс.
  for (const { hex, path } of destinations(state, actor)) {
    if (threatened(state, actor, hex)) continue
    if (!visible.length) {
      if (hex === known[0].hex) return { targetId: known[0].targetId, path }
      continue
    }
    if (path.length * state.content.hexSizeFt > actor.movementFt) break
    const target = visible.find((t) => inRange(state, actor, hex, t.hex))
    if (target) return { targetId: target.targetId, path }
  }
}

export function archerTarget(state: Battle, actor: Unit) {
  if (actor.watch) return
  const bow = rangedWeapon(state.content.profiles[actor.profileId])
  const { cells } = state.content
  return heroes(state, actor).find((target) =>
    bow
      ? inRange(state, actor, actor.hex, target.hex)
      : distance(cells[actor.hex], cells[target.hex]) === 1,
  )
}
