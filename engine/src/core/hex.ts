import { onField } from '../contracts'
import type { Battle, Cell, Hex, Unit } from '../contracts'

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
  const x = to.q - from.q,
    y = to.r - from.r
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

// Обрізаємо відрізок між центрами шістьма гранями кожної перешкоди.
// Дотик до вершини не блокує. На спільному ребрі потрібні дві стіни.
export function visible(from: Cell, to: Cell, cells: Record<Hex, Cell>) {
  const edges: [number, number][] = []
  for (const cell of Object.values(cells)) {
    if (cell.terrain === '.') continue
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
    if (!alongEdge || edges.some(([lo, hi]) => lo < end && hi > start)) return false
    edges.push([start, end])
  }
  return true
}

export function pushPath(state: Battle, target: Unit, axis: number, limit: number) {
  const { cells } = state.content
  let cell = cells[target.hex]
  const path: Hex[] = []
  for (let n = 0; n < limit; n++) {
    const next = neighbors(cell, cells).find((c) => direction(cell, c) === axis)
    if (
      !next ||
      next.terrain !== '.' ||
      Object.values(state.units).some((u) => onField(u) && u.hex === next.hex)
    )
      break
    path.push(next.hex)
    cell = next
  }
  return path
}
