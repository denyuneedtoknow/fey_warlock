import { onField, type Battle, type Cell, type Hex, type Preview, type Unit } from '../../contracts'
import { direction, neighbors } from './hex'
import { seenByHeroes } from './sight'

function occupancy(state: Battle) {
  return new Map(
    Object.values(state.units)
      .filter((unit) => unit.side === 'heroes' ? onField(unit) : seenByHeroes(state, unit))
      .map((unit) => [unit.hex, unit]),
  )
}

function blocked(cell: Cell, actor: Unit, occupant?: Unit): string | undefined {
  if (cell.blocksMovement) return 'Шлях перекрито перешкодою.'
  if (occupant && occupant.side !== actor.side) return 'Шлях перекрито ворогом.'
}

export function reachable(state: Battle): Map<Hex, Hex[]> {
  const paths = new Map<Hex, Hex[]>()
  if (!state.activeId || state.cast || state.melee) return paths
  const actor = state.units[state.activeId]
  if (!actor || actor.side !== 'heroes' || actor.hp <= 0) return paths

  const { cells, hexSizeFt } = state.content
  const occupied = occupancy(state)
  const seen = new Set([actor.hex])
  // Для героїв кожен крок має однакову ціну. FIFO обробляє позиції
  // у порядку зростання вартості, включно з проходом крізь союзника.
  const queue: { cell: Cell; path: Hex[] }[] = [{ cell: cells[actor.hex], path: [] }]
  for (const { cell, path } of queue) {
    if ((path.length + 1) * hexSizeFt > actor.movementFt) break
    for (const next of neighbors(cell, cells)) {
      const occupant = occupied.get(next.hex)
      if (seen.has(next.hex) || blocked(next, actor, occupant)) continue
      seen.add(next.hex)
      const route = [...path, next.hex]
      queue.push({ cell: next, path: route })
      if (!occupant) paths.set(next.hex, route)
    }
  }
  return paths
}

export function previewMove(state: Battle, actor: Unit, path: Hex[]): Preview {
  if (!Array.isArray(path) || !path.length) {
    return { ok: false, reason: 'Вибери гекс призначення.' }
  }
  const { cells, hexSizeFt } = state.content
  const costFt = path.length * hexSizeFt
  if (costFt > actor.movementFt) return { ok: false, reason: 'Бракує руху.' }

  const occupied = occupancy(state)
  const visited = new Set([actor.hex])
  let previous = cells[actor.hex]
  for (const hex of path) {
    if (typeof hex !== 'string' || !Object.hasOwn(cells, hex)) {
      return { ok: false, reason: 'Шлях виходить за межі поля.' }
    }
    if (visited.has(hex)) return { ok: false, reason: 'Шлях повторно проходить той самий гекс.' }
    const next = cells[hex]
    if (direction(previous, next) === -1)
      return { ok: false, reason: 'Можна ступити лише на сусідній гекс.' }
    const reason = blocked(next, actor, occupied.get(hex))
    if (reason) return { ok: false, reason }
    visited.add(hex)
    previous = next
  }
  if (occupied.has(previous.hex)) {
    return { ok: false, reason: 'Завершити рух на гексі союзника не можна.' }
  }
  return { ok: true, path: [...path], costFt }
}
