import type { Cell, Hex } from '../contracts'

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
