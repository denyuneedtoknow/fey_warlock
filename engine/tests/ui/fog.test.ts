import { expect, test } from 'vitest'
import { view } from '../../src/app'
import { prepareBattle } from '../../src/core'
import { seenByHeroes } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'
import { foggedHexes } from '../../src/ui/fog'

test('за низьким укриттям туман ховає ціль, доки один із героїв не зазирне збоку', () => {
  const map = newMap()
  place(map, 'A5', 'shyp')
  place(map, 'D5', 'thug')
  paint(map, 'C5', 'sea_buckthorn')
  const state = prepareBattle(openMap(map).content, [18, 8, 10])
  expect(seenByHeroes(state, state.units.thug_1)).toBe(false)
  const fog = foggedHexes(view(state))
  expect(fog).toContain('D5')
  expect(fog).not.toContain('I5')
  expect(fog).toContain('J5')
  state.units.shyp_1.hex = 'D6'
  expect(seenByHeroes(state, state.units.thug_1)).toBe(true)
  expect(foggedHexes(view(state))).not.toContain('D5')
})

test('крони дуба й сосни не приховують ворога від героїв і не створюють туману війни', () => {
  const map = newMap()
  paint(map, 'C3', 'coastal_pine')
  paint(map, 'D3', 'oak')
  place(map, 'A2', 'dionys')
  place(map, 'B2', 'shyp')
  place(map, 'C2', 'archer')
  const state = prepareBattle(openMap(map).content, [18, 8, 10])
  expect(seenByHeroes(state, state.units.archer_1)).toBe(true)
  expect(foggedHexes(view(state))).not.toContain('C2')
})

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
