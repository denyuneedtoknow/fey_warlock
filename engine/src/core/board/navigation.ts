import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { rangedWeapon } from '../enemies/targets'
import { neighbors, visible } from './hex'

export type Destination = { hex: Hex; path: Hex[] }

export function canSee(state: Battle, from: Hex, to: Hex) {
  const { cells } = state.content
  return visible(cells[from], cells[to], cells)
}

function knownOccupants(state: Battle, actor: Unit) {
  return Object.values(state.units).filter((u) => onField(u) && (!actor.search || u.side === actor.side))
}

// D015 і D035. ІНТ та озброєння впливають на рішення, але не на ціну кроку.
function avoidsSpikes(state: Battle, actor: Unit) {
  if (!state.spikes || actor.side !== 'enemies') return false
  const profile = state.content.profiles[actor.profileId]
  if (rangedWeapon(profile)) return true
  const forced = actor.provokedBy && state.units[actor.provokedBy]
  if (forced && onField(forced)) return false
  const modifier = actor.rageTurns ? profile.rage?.modifiers.abilities.int ?? 0 : 0
  return profile.abilities.int + modifier >= 7
}

// Пошук у ширину. Крізь союзника можна пройти, але завершити рух там не можна.
export function* destinations(state: Battle, actor: Unit, fleeing = false): Generator<Destination> {
  const { cells } = state.content
  const occupied = new Map(knownOccupants(state, actor).map((u) => [u.hex, u]))
  const avoid = avoidsSpikes(state, actor) ? new Set(state.spikes?.hexes) : undefined
  const queue: Destination[] = [{ hex: actor.hex, path: [] }]
  const seen = new Set([actor.hex])
  for (const position of queue) {
    if (position.hex === actor.hex || !occupied.has(position.hex)) yield position
    // Навіть вихід із шипів завдає шкоди. З місця можна атакувати.
    if (avoid?.has(position.hex)) continue
    const options = neighbors(cells[position.hex], cells)
    const preferred = state.round === 1 ? actor.openingPath?.[position.path.length] : undefined
    if (fleeing) {
      const lateral = (hex: Hex) => Math.abs(hex.charCodeAt(0) - actor.hex.charCodeAt(0))
      options.sort((a, b) => lateral(a.hex) - lateral(b.hex))
    } else if (preferred) options.sort((a, b) => Number(b.hex === preferred) - Number(a.hex === preferred))
    for (const cell of options) {
      if (seen.has(cell.hex) || cell.blocksMovement || avoid?.has(cell.hex)) continue
      const occupant = occupied.get(cell.hex)
      if (occupant && occupant.side !== actor.side) continue
      seen.add(cell.hex)
      queue.push({ hex: cell.hex, path: [...position.path, cell.hex] })
    }
  }
}

export function affordablePath(state: Battle, actor: Unit, path: Hex[]) {
  const steps: Hex[] = []
  let remaining = actor.movementFt
  for (const hex of path) {
    remaining -= stepCost(state, actor, hex)
    if (remaining < 0) break
    steps.push(hex)
  }
  const occupied = knownOccupants(state, actor)
  while (steps.length && occupied.some((u) => u.hex === steps.at(-1))) steps.pop()
  return steps
}

export function pathCost(state: Battle, actor: Unit, path: Hex[]) {
  return path.reduce((sum, hex) => sum + stepCost(state, actor, hex), 0)
}

export function stepCost(state: Battle, actor: Unit, to?: Hex) {
  const base = state.content.hexSizeFt * (actor.prone ? 2 : 1)
  if (actor.side !== 'enemies' || !to || !state.spikes?.hexes.includes(to)) return base
  const caster = state.units[state.spikes.casterId]
  return base * state.content.profiles[caster.profileId].actions!.spike_growth!.enemyMoveCostMultiplier
}
