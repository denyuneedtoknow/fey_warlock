import { expect, test } from 'vitest'
import { view } from '../../src/app'
import { prepareBattle } from '../../src/core'
import { seenByHeroes } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'
import { foggedHexes } from '../../src/ui/fog'

test('затемнення відповідає спільному огляду й оновлюється за позицією героїв', () => {
  const map = newMap()
  place(map, 'A6', 'shyp')
  place(map, 'F1', 'archer')
  for (const hex of ['E1', 'D2', 'F2', 'A3', 'B3', 'C3', 'D3', 'F3', 'G3', 'H3', 'I3', 'J3', 'K3', 'L3'])
    paint(map, hex, 'house')
  const state = prepareBattle(openMap(map).content, [12, 8, 19])
  const enemy = state.units.archer_1
  expect(seenByHeroes(state, enemy)).toBe(false)
  expect(foggedHexes(view(state))).toContain('F1')
  const positions = new Map([['shyp_1', 'E2']])
  expect(foggedHexes(view(state), positions)).not.toContain('F1')
  state.units.shyp_1.hex = 'E2'
  expect(seenByHeroes(state, enemy)).toBe(true)
  expect(foggedHexes(view(state))).not.toContain('F1')
  state.units.shyp_1.hp = 0
  expect(seenByHeroes(state, enemy)).toBe(false)
  expect(foggedHexes(view(state))).toContain('F1')
})
