import { expect, test } from 'vitest'
import { loadContent } from '../../src/content'
import { createBattle } from '../../src/core'
import { thugRoute } from '../../src/core/enemies/thug'

test('головоріз знаходить найкоротший доступний шлях до героя', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  const route = thugRoute(state, 'thug_1')!
  expect(['dionys_1', 'shyp_1']).toContain(route.targetId)
  expect(route.path.length).toBeGreaterThan(0)
  expect(route.path.every((hex) => !state.content.cells[hex].blocksMovement)).toBe(true)
  const destination = state.content.cells[route.path.at(-1)!]
  const target = state.content.cells[state.units[route.targetId].hex]
  expect(
    Math.max(
      Math.abs(destination.q - target.q),
      Math.abs(destination.r - target.r),
      Math.abs(destination.q + destination.r - target.q - target.r),
    ),
  ).toBe(1)
})

test('поруч із ціллю головоріз не рухається, вибулих героїв не обирає', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  state.units.thug_1.hex = 'C5'
  state.units.dionys_1.hp = 0
  expect(thugRoute(state, 'thug_1')).toEqual({ targetId: 'shyp_1', path: [] })
  state.units.shyp_1.hp = 0
  expect(thugRoute(state, 'thug_1')).toBeUndefined()
})
