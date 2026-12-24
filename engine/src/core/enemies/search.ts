import { recordEvent } from '../board/sight'
import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { distance, visibleAcross } from '../board/hex'
import { canSee, destinations } from '../board/navigation'
import { fleeing } from './assassin'
import { heroes } from './targets'

// Викликається один раз за активацію, навіть якщо реакція призупинить хід.
export function beginSearchTurn(state: Battle, actor: Unit) {
  const order = state.pendingOrder
  const units = Object.values(state.units)
  const contact = units.some((u) => u.side === 'heroes' && onField(u) && canSee(state, actor.hex, u.hex))
  actor.turnsWithoutSight = contact ? 0 : (actor.turnsWithoutSight ?? 0) + 1
  if (contact || fleeing(state, actor) || (order && order.action !== 'search')) {
    actor.search = undefined
    return
  }
  if (actor.search && !order) return

  const alone = !units.some((u) => u !== actor && u.side === actor.side && onField(u))
  if (!order && !alone && actor.turnsWithoutSight <= 2) return
  actor.search = { inspected: [] }
  if (!order)
    recordEvent(state, { kind: 'search', actorId: actor.instanceId, reason: alone ? 'alone' : 'timeout' })
}

export function inspect(state: Battle, actor: Unit) {
  if (!actor.search) return
  const inspected = new Set(actor.search.inspected)
  for (const cell of Object.values(state.content.cells)) {
    if (!cell.blocksMovement && !inspected.has(cell.hex) && canSee(state, actor.hex, cell.hex))
      inspected.add(cell.hex)
  }
  actor.search = { ...actor.search, inspected: [...inspected] }
}

// Під час пошуку на шляхи та оцінку огляду впливають лише мапа й союзники.
// Позиції прихованих героїв перевіряються на видимість уже під час руху.
export function searchPath(state: Battle, actor: Unit): Hex[] {
  if (!actor.search) return []
  const { cells } = state.content
  const options = [...destinations(state, actor)]
  const allies = new Set(
    Object.values(state.units)
      .filter((u) => u.side === actor.side && onField(u))
      .map((u) => u.hex),
  )
  for (const hero of heroes(state, actor)) {
    const last = actor.lastSeen?.[hero.instanceId]
    if (!last || last === actor.hex) continue
    const trail = options.find(({ hex }) =>
      allies.has(last) ? distance(cells[hex], cells[last]) === 1 : hex === last,
    )
    if (trail?.path.length) return trail.path
  }

  const inspected = new Set(actor.search.inspected)
  const terrain = Object.values(cells)
  const obstacles = terrain.filter((c) => c.blocksSight)
  const unknown = terrain.filter((c) => !c.blocksMovement && !inspected.has(c.hex))
  let best: Hex[] = []
  let score = 0
  // Обхід у ширину вже впорядковує рівноцінні позиції за довжиною шляху.
  for (const { hex, path } of options) {
    if (!path.length) continue
    let gain = 0
    for (const [i, cell] of unknown.entries()) {
      if (gain + unknown.length - i <= score) break
      if (visibleAcross(cells[hex], cell, obstacles)) gain++
    }
    if (gain > score) {
      best = path
      score = gain
      if (gain === unknown.length) break
    }
  }
  return best
}
