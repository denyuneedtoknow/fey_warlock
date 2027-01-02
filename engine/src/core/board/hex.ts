import { onField } from '../../contracts'
import type { Battle, Cell, Hex, PushPlan, Unit } from '../../contracts'

// Осьові напрями від → за годинниковою стрілкою. Порядок визначає також
// вибір між маршрутами однакової вартості.
const steps = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const

export function direction(from: Cell, to: Cell): number {
  return steps.findIndex(([dq, dr]) => from.q + dq === to.q && from.r + dr === to.r)
}

export function neighbors(from: Cell, cells: Record<Hex, Cell>): Cell[] {
  const result: Cell[] = []
  for (const [dq, dr] of steps) {
    const r = from.r + dr
    const x = from.q + dq + Math.floor(r / 2)
    const hex = String.fromCharCode(65 + x) + (r + 1)
    if (cells[hex]) result.push(cells[hex])
  }
  return result
}

// Найближча вісь до променя між центрами. На межі секторів обираємо за годинниковою стрілкою.
export function facingToward(from: Cell, to: Cell): number {
  return nearestAxis(to.q - from.q, to.r - from.r)
}

function nearestAxis(x: number, y: number): number {
  if (x === 0 && y === 0) return -1
  const projections = [2 * x + y, x + 2 * y, y - x, -2 * x - y, -x - 2 * y, x - y]
  const max = Math.max(...projections)
  return projections.findIndex((v, i) => v === max && projections[(i + 1) % 6] !== max)
}

export function distance(from: Cell, to: Cell) {
  const x = to.q - from.q,
    y = to.r - from.r
  return Math.max(Math.abs(x), Math.abs(y), Math.abs(x + y))
}

export function visible(from: Cell, to: Cell, cells: Record<Hex, Cell>) {
  return visibleAcross(from, to, Object.values(cells))
}

export function sightObstacle(cell: Cell) {
  return cell.blocksSight || cell.blocksMovement
}

const visibleHexesAfterBlindSpot = 5

// Обрізаємо відрізок між центрами шістьма гранями кожної перешкоди.
// Дотик до вершини не блокує. Для повного перекриття ребра потрібні дві стіни.
export function visibleAcross(from: Cell, to: Cell, obstacles: readonly Cell[]) {
  const edges: [number, number][] = []
  for (const cell of obstacles) {
    if (!sightObstacle(cell)) continue
    if (!cell.blocksSight) {
      // Вогнище має ту саму дальню межу огляду, але залишає перший гекс видимим.
      const beyond = distance(cell, to)
      const blindSpot = beyond === 1 && cell.object !== 'campfire'
      if (!blindSpot && beyond <= 1 + visibleHexesAfterBlindSpot) continue
    }
    let start = 0,
      end = 1,
      alongEdge = false
    for (const [q, r] of steps) {
      const a = 2 * q + r,
        b = q + 2 * r
      const offset = a * (from.q - cell.q) + b * (from.r - cell.r)
      const delta = a * (to.q - from.q) + b * (to.r - from.r)
      if (delta > 0) end = Math.min(end, (1 - offset) / delta)
      else if (delta < 0) start = Math.max(start, (1 - offset) / delta)
      else if (offset > 1) {
        end = 0
        break
      } else if (offset === 1) alongEdge = true
    }
    if (end <= start) continue
    // Тінь низького укриття охоплює і промінь уздовж його ребра.
    if (!cell.blocksSight || !alongEdge || edges.some(([lo, hi]) => lo < end && hi > start)) return false
    edges.push([start, end])
  }
  return true
}

export function pushPlan(state: Battle, target: Unit, from: Cell, limit: number, ignore?: ReadonlySet<string>): PushPlan {
  const { cells } = state.content
  const origin = cells[target.hex]
  const length = distance(from, origin)
  const dq = origin.q - from.q, dr = origin.r - from.r
  let cell = origin
  const path: Hex[] = []
  for (let n = 1; n <= limit; n++) {
    // Цілимо в точку origin + n * (dq, dr) / length на продовженні променя.
    // Віднімаємо вже пройдений шлях. Множення на length дає змогу порівнювати напрями без похибки округлення.
    const axis = nearestAxis(
      n * dq - (cell.q - origin.q) * length,
      n * dr - (cell.r - origin.r) * length,
    )
    const next = neighbors(cell, cells).find((c) => direction(cell, c) === axis)
    if (!next) return path.length ? { push: path } : { push: path, pushBlocked: { kind: 'edge' } }
    const occupied = Object.values(state.units).some((u) => onField(u) && u.hex === next.hex && !ignore?.has(u.instanceId))
    if (next.blocksMovement || occupied) {
      if (path.length) break
      return { push: path, pushBlocked: { kind: occupied ? 'occupied' : 'obstacle', hex: next.hex } }
    }
    path.push(next.hex)
    cell = next
  }
  return { push: path }
}
