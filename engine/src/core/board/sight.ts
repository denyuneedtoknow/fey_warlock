import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { distance } from './hex'
import { canSee } from './navigation'

// Видимість змінюється і коли рухається герой, і коли зміщується сам спостерігач.
// Телепортація має одну точку появи, а поштовх проходить кожен гекс.
export function relocate(state: Battle, mover: Unit, to: Hex) {
  const from = mover.hex
  mover.hex = to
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
        state.events.push({ kind: 'search', actorId: enemy.instanceId, reason: 'found' })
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
