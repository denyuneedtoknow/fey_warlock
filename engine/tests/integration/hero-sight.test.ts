import { expect, test } from 'vitest'
import { prepareBattle } from '../../src/core'
import { relocate, seenByHeroes } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'

test('побаченого ворога пам’ятаємо після втрати видимості й не переносимо пам’ять у новий бій', () => {
  const map = newMap()
  place(map, 'A6', 'shyp')
  place(map, 'F1', 'archer')
  for (const hex of ['E1', 'D2', 'F2', 'A3', 'B3', 'C3', 'D3', 'F3', 'G3', 'H3', 'I3', 'J3', 'K3', 'L3'])
    paint(map, hex, 'house')
  const content = openMap(map).content
  const state = prepareBattle(content, [12, 8, 19])
  const enemy = state.units.archer_1
  expect(seenByHeroes(state, enemy)).toBe(false)
  expect(enemy.revealed).toBeUndefined()
  relocate(state, enemy, 'E2')
  relocate(state, enemy, 'E3')
  expect(seenByHeroes(state, enemy)).toBe(true)
  expect(enemy.revealed).toBe(true)
  relocate(state, enemy, 'E2')
  relocate(state, enemy, 'F1')
  expect(seenByHeroes(state, enemy)).toBe(false)
  expect(enemy.revealed).toBe(true)
  expect(prepareBattle(content, [12, 8, 19]).units.archer_1.revealed).toBeUndefined()
})
