import { onField,type Battle,type Hex,type Unit } from '../../contracts'
import { direction, neighbors } from '../board/hex'
import { canSee, destinations, pathCost } from '../board/navigation'
import { heroes, type Approach } from './targets'

export function fleeing(state: Battle, actor: Unit) {
  const flee = state.content.profiles[actor.profileId].features?.flee
  return !!flee && actor.hp > 0 && actor.hp < flee.hpBelow
}

export function atEdge(state: Battle, hex: Hex) {
  const {cells} = state.content
  return neighbors(cells[hex],cells).length < 6
}

export function escapePath(state: Battle, actor: Unit) {
  for (const {hex,path} of destinations(state,actor,true)) {
    if (atEdge(state,hex)) return path
  }
  return []
}

export function assassinRoute(state: Battle, actor: Unit): Approach | undefined {
  const {cells} = state.content
  for (const target of heroes(state,actor)) {
    const targetId = target.instanceId
    if (!canSee(state,actor.hex,target.hex)) {
      const last = actor.lastSeen?.[targetId]
      if (!last || last === actor.hex) continue
      for (const {hex,path} of destinations(state,actor)) {
        if (hex === last || (direction(cells[hex],cells[last]) >= 0 && Object.values(state.units).some(u=>onField(u) && u.hex===last)))
          return {targetId,path}
      }
      continue
    }

    // Шукаємо тил у межах поточного ходу. Якщо не дістаємося, досить
    // найближчого гекса, з якого можна вдарити цю саму ціль.
    let nearest: Approach | undefined
    for (const {hex,path} of destinations(state,actor)) {
      if (nearest && path.length * state.content.hexSizeFt > actor.movementFt) break
      const axis = direction(cells[hex],cells[target.hex])
      if (axis === -1) continue
      nearest ??= {targetId,path}
      if (pathCost(state, actor, path) > actor.movementFt) continue
      if (axis === target.facing) return {targetId,path}
    }
    if (nearest) return nearest
  }
}
