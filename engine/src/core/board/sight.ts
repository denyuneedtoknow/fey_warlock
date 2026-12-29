import { onField, type Battle, type CombatEvent, type Hex, type Unit } from '../../contracts'
import { distance, facingToward } from './hex'
import { canSee } from './navigation'

export function seenByHeroes(state: Battle, enemy: Unit) {
  if (enemy.side !== 'enemies' || !onField(enemy)) return false
  const { cells, profiles } = state.content
  const concealed = !enemy.revealed && profiles[enemy.profileId].features?.shadow_strike
  return Object.values(state.units).some((hero) => {
    if (hero.side !== 'heroes' || !onField(hero) || !canSee(state, hero.hex, enemy.hex)) return false
    if (!concealed) return true
    // Той самий герой повинен бачити гекс і дивитися в його бік.
    const sector = (facingToward(cells[hero.hex], cells[enemy.hex]) - hero.facing + 6) % 6
    return sector === 5 || sector === 0 || sector === 1
  })
}

export function visibleEnemyIds(state: Battle) {
  return Object.values(state.units)
    .filter((unit) => seenByHeroes(state, unit))
    .map((unit) => unit.instanceId)
}

export function revealEnemies(state: Battle) {
  const visible = visibleEnemyIds(state)
  for (const id of visible) state.units[id].revealed = true
  return visible
}

// До кінця автоходу ворог може кілька разів зникнути й знову вийти з укриття.
export function recordEvent(state: Battle, event: CombatEvent & { actorId: string }) {
  const actor = state.units[event.actorId]
  if (actor.side === 'enemies' && !seenByHeroes(state, actor)) event.visible = false
  state.events.push(event)
}

export function pushThrough(state: Battle, mover: Unit, path: Hex[]) {
  if (!path.length) return
  const sight = [visibleEnemyIds(state)]
  recordEvent(state, { kind: 'move', actorId: mover.instanceId, from: mover.hex, path, forced: true, sight })
  for (const hex of path) sight.push(relocate(state, mover, hex))
}

// Видимість змінюється і коли рухається герой, і коли зміщується сам спостерігач.
// Телепортація має одну точку появи, а поштовх проходить кожен гекс.
export function relocate(state: Battle, mover: Unit, to: Hex) {
  const from = mover.hex
  mover.hex = to
  const visible = revealEnemies(state)
  for (const other of Object.values(state.units)) {
    if (other.side === mover.side || !onField(other)) continue
    const enemy = mover.side === 'enemies' ? mover : other
    const hero = mover.side === 'heroes' ? mover : other
    const id = hero.instanceId
    const last = enemy.lastSeen?.[id]
    if (canSee(state, enemy.hex, hero.hex)) {
      if (enemy.turnsWithoutSight) enemy.turnsWithoutSight = 0
      if (enemy.search) {
        enemy.search = undefined
        recordEvent(state, { kind: 'search', actorId: enemy.instanceId, reason: 'found' })
      }
      if (last) forgetPosition(enemy, id)
      continue
    }
    const observerFrom = mover === enemy ? from : enemy.hex
    const heroFrom = mover === hero ? from : hero.hex
    if (canSee(state, observerFrom, heroFrom)) {
      enemy.lastSeen = { ...enemy.lastSeen, [id]: heroFrom }
    } else if (last && inspected(state, enemy, last)) {
      forgetPosition(enemy, id)
    }
  }
  return visible
}

// Зайняту позицію можна перевірити із сусіднього гекса.
function inspected(state: Battle, enemy: Unit, last: Hex) {
  const { cells } = state.content
  return (
    enemy.hex === last ||
    (distance(cells[enemy.hex], cells[last]) === 1 &&
      Object.values(state.units).some((u) => onField(u) && u.hex === last))
  )
}

function forgetPosition(enemy: Unit, targetId: string) {
  const memory = { ...enemy.lastSeen }
  delete memory[targetId]
  enemy.lastSeen = Object.keys(memory).length ? memory : undefined
}
