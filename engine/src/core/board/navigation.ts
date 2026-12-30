import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { rangedWeapon } from '../enemies/targets'
import { neighbors, visible } from './hex'

export type Destination = { hex: Hex; path: Hex[] }

export function canSee(state: Battle, from: Hex, to: Hex) {
  const { cells } = state.content
  return visible(cells[from], cells[to], cells)
}

// Під час пошуку ворог будує маршрут без знання прихованих позицій героїв.
// Для фактичного руху завжди перевіряємо всіх учасників на полі.
export function occupiedHexes(state: Battle, side?: Unit['side']) {
  return new Set(
    Object.values(state.units)
      .filter((u) => onField(u) && (!side || u.side === side))
      .map((u) => u.hex),
  )
}

// D015 і D035. ІНТ та озброєння впливають на рішення, але не на ціну кроку.
export function avoidsSpikes(state: Battle, actor: Unit) {
  if (state.spikes?.awareness[actor.instanceId] !== 'known') return false
  const profile = state.content.profiles[actor.profileId]
  if (rangedWeapon(profile)) return true
  const forced = actor.provokedBy && state.units[actor.provokedBy]
  if (forced && onField(forced)) return false
  const modifier = actor.rageTurns ? profile.rage?.modifiers.abilities.int ?? 0 : 0
  return profile.abilities.int + modifier >= 7
}

// Пошук у ширину обминає всіх відомих учасників обох сторін.
export function* destinations(state: Battle, actor: Unit, fleeing = false): Generator<Destination> {
  const { cells } = state.content
  const occupied = occupiedHexes(state, actor.search ? actor.side : undefined)
  const avoid = !fleeing && avoidsSpikes(state, actor) ? new Set(state.spikes?.hexes) : undefined
  const queue: Destination[] = [{ hex: actor.hex, path: [] }]
  const seen = new Set([actor.hex])
  for (const position of queue) {
    yield position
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
      if (occupied.has(cell.hex)) continue
      seen.add(cell.hex)
      queue.push({ hex: cell.hex, path: [...position.path, cell.hex] })
    }
  }
}

export function affordablePath(state: Battle, actor: Unit, path: Hex[]) {
  const occupied = occupiedHexes(state)
  const steps: Hex[] = []
  let remaining = actor.movementFt
  for (const hex of path) {
    if (occupied.has(hex)) break
    remaining -= stepCost(state, actor, hex)
    if (remaining < 0) break
    steps.push(hex)
  }
  return steps
}

export function pathCost(state: Battle, actor: Unit, path: Hex[]) {
  // Для вибору цілі та Ривка оцінюємо лише відому місцевість.
  // affordablePath завжди обмежує фактичний рух за реальною ціною.
  if (state.spikes && state.spikes.awareness[actor.instanceId] !== 'known')
    return path.length * stepCost(state, actor)
  return path.reduce((sum, hex) => sum + stepCost(state, actor, hex), 0)
}

export function stepCost(state: Battle, actor: Unit, to?: Hex) {
  const base = state.content.hexSizeFt * (actor.prone ? 2 : 1)
  if (actor.side !== 'enemies' || !to || !state.spikes?.hexes.includes(to)) return base
  const caster = state.units[state.spikes.casterId]
  return base * state.content.profiles[caster.profileId].actions!.spike_growth!.enemyMoveCostMultiplier
}
