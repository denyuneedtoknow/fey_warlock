import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'

test('підтверджує тільки обраний маршрут і не повторює команду', () => {
  const game = session(loadContent(), (sides) => Math.min(sides, 10))
  const start = game.view
  game.plan('J5')
  expect(game.path).toEqual(['D6', 'E6', 'F6', 'G6', 'H6', 'I6', 'J5'])
  game.cancel()
  expect(game.view).toBe(start)
  expect(game.path).toBeUndefined()
  game.plan('J5')
  game.confirm()
  expect(game.view.active).toMatchObject({ hex: 'J5', movementFt: 5, actionAvailable: true })
  game.plan('J6')
  game.confirm()
  const end = game.view
  expect(end.active).toMatchObject({ hex: 'J6', movementFt: 0, actionAvailable: true })
  expect(end.routes.size).toBe(0)
  expect(end.active!.hp).toBe(start.active!.hp - 8)
  expect(end.participants.find((u) => u.profileId === 'thug')).toMatchObject({
    reactionAvailable: false,
    actionAvailable: true,
  })
  expect(end.participants.filter((u) => u !== end.active && u.profileId !== 'thug')).toEqual(
    start.participants.filter((u) => u !== start.active && u.profileId !== 'thug'),
  )
  game.confirm()
  expect(game.view).toBe(end)
})

test('початок іншого ходу або нової спроби скидає прогноз', () => {
  const game = session(loadContent(), (sides) => Math.min(sides, 10))
  game.plan('J5')
  game.endTurn()
  expect(game.path).toBeUndefined()
  expect(game.plan('C4')).toBeTruthy()
  game.plan('B4')
  game.confirm()
  game.endTurn()
  game.plan('D6')
  game.reset()
  expect(game.view.active?.instanceId).toBe('shyp_1')
  expect(game.path).toBeUndefined()
  expect(game.view.participants.map((u) => u.hex)).toEqual(['B5', 'C6', 'I5', 'H4', 'L5'])
})
