import { onField, type Battle, type Hex, type Unit } from '../contracts'
import { neighbors, visible } from './hex'

export type Destination = { hex: Hex; path: Hex[] }
export type Approach = { targetId: string; path: Hex[] }

export function heroes(state: Battle, actor: Unit) {
  const alive = Object.values(state.units).filter((u) => u.side === 'heroes' && onField(u))
  const forced = alive.find((u) => u.instanceId === actor.provokedBy)
  if (forced) return [forced]
  return alive.sort((a,b) => Number(b.instanceId === actor.preferredTargetId) - Number(a.instanceId === actor.preferredTargetId))
}

export function canSee(state: Battle, from: Hex, to: Hex) {
  const {cells} = state.content
  return visible(cells[from],cells[to],cells)
}

// Пошук у ширину. Крізь союзника можна пройти, але завершити рух там не можна.
export function* destinations(state: Battle, actor: Unit, fleeing = false): Generator<Destination> {
  const {cells} = state.content
  const occupied = new Map(Object.values(state.units).filter(onField).map((u)=>[u.hex,u]))
  const queue: Destination[] = [{hex:actor.hex,path:[]}]
  const seen = new Set([actor.hex])
  for (const position of queue) {
    if (position.hex === actor.hex || !occupied.has(position.hex)) yield position
    const options = neighbors(cells[position.hex],cells)
    const preferred = state.round === 1 ? actor.openingPath?.[position.path.length] : undefined
    if (fleeing) {
      const lateral = (hex: Hex) => Math.abs(hex.charCodeAt(0) - actor.hex.charCodeAt(0))
      options.sort((a,b) => lateral(a.hex)-lateral(b.hex))
    } else if (preferred) options.sort((a,b) => Number(b.hex === preferred)-Number(a.hex === preferred))
    for (const cell of options) {
      if (seen.has(cell.hex) || cell.terrain !== '.') continue
      const occupant = occupied.get(cell.hex)
      if (occupant && occupant.side !== actor.side) continue
      seen.add(cell.hex)
      queue.push({hex:cell.hex,path:[...position.path,cell.hex]})
    }
  }
}

export function affordablePath(state: Battle, actor: Unit, path: Hex[]) {
  const steps = path.slice(0, Math.floor(actor.movementFt / stepCost(state, actor)))
  while (steps.length && Object.values(state.units).some(u=>onField(u) && u.hex===steps.at(-1))) steps.pop()
  return steps
}

export function stepCost(state: Battle, actor: Unit) {
  return state.content.hexSizeFt * (actor.prone ? 2 : 1)
}
