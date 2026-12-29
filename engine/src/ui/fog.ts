import { onField, type Cell, type Hex } from '../contracts'
import { visible } from '../core/board/hex'
import type { View } from '../app'

// Геометрія огляду та сама, що для виявлення ворогів. Прямо видимий
// хоча б одному активному герою гекс залишається світлим.
export function foggedHexes(view: View, positions?: ReadonlyMap<string, Hex>) {
  const cells = Object.fromEntries(view.cells.map((cell) => [cell.hex, cell])) as Record<Hex, Cell>
  const heroes = view.participants
    .filter((unit) => unit.side === 'heroes' && onField(unit))
    .map((unit) => cells[positions?.get(unit.instanceId) ?? unit.hex])
    .filter(Boolean)
  return view.cells.filter((cell) => !heroes.some((hero) => visible(hero, cell, cells))).map((cell) => cell.hex)
}
