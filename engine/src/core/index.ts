import type { Battle, Cell, Command, Content, Hex, Preview, Result, Unit } from '../contracts'
import { direction, neighbors } from './hex'

export function createBattle(content: Content, attemptId = 1): Battle {
  const units: Record<string, Unit> = {}
  for (const spawn of content.spawns) {
    const profile = content.profiles[spawn.profileId]
    units[spawn.instanceId] = {
      ...spawn,
      hp: profile.maxHp,
      movementFt: profile.speedFt,
      actionAvailable: true,
    }
  }
  return { content, units, attemptId, revision: 0, activeId: null }
}

function occupancy(state: Battle) {
  return new Map(Object.values(state.units).map((unit) => [unit.hex, unit]))
}

function blocked(cell: Cell, actor: Unit, occupant?: Unit): string | undefined {
  if (cell.terrain !== '.') return 'Шлях перекрито перешкодою.'
  if (occupant && occupant.side !== actor.side) return 'Шлях перекрито ворогом.'
}

export function reachable(state: Battle): Map<Hex, Hex[]> {
  const paths = new Map<Hex, Hex[]>()
  if (!state.activeId) return paths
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

export function preview(state: Battle, command: Command): Preview {
  if (command.attemptId !== state.attemptId || command.revision !== state.revision) {
    return { ok: false, reason: 'Стан поля змінився. Повтори вибір.' }
  }
  const actor = state.units[command.actorId]
  if (!actor || actor.side !== 'heroes' || actor.hp <= 0) {
    return { ok: false, reason: 'Вибери активного героя.' }
  }
  if (command.type === 'selectHero') return { ok: true, path: [], costFt: 0 }
  if (state.activeId !== actor.instanceId) {
    return { ok: false, reason: 'Спочатку вибери цього героя.' }
  }
  const { path } = command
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

export function apply(state: Battle, command: Command): Result {
  const plan = preview(state, command)
  if (!plan.ok) return { ok: false, state, reason: plan.reason }

  const { actorId } = command
  const next = { ...state, revision: state.revision + 1, activeId: actorId }
  if (command.type === 'move') {
    const actor = state.units[actorId]
    const { cells } = state.content
    const hex = plan.path.at(-1)!
    const previous = plan.path.at(-2) ?? actor.hex
    const moved = {
      ...actor,
      hex,
      facing: direction(cells[previous], cells[hex]),
      movementFt: actor.movementFt - plan.costFt,
    }
    next.units = { ...state.units, [actorId]: moved }
  }
  return { ok: true, state: next }
}
