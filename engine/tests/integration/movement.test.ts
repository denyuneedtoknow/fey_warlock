import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'

test('підтверджує тільки обраний маршрут і не повторює команду', () => {
  const game = session(loadContent())
  game.selectHero('shyp_1')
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
  expect(end.participants.filter((u) => u !== end.active)).toEqual(
    start.participants.filter((u) => u !== start.active),
  )
  game.confirm()
  expect(game.view).toBe(end)
})

test('вибір іншого героя або нової спроби скидає прогноз', () => {
  const game = session(loadContent())
  game.selectHero('shyp_1')
  game.plan('J5')
  game.selectHero('dionys_1')
  expect(game.path).toBeUndefined()
  expect(game.plan('C4')).toBeTruthy()
  game.plan('B4')
  game.confirm()
  game.selectHero('shyp_1')
  game.plan('D6')
  game.reset()
  expect(game.view.active).toBeUndefined()
  expect(game.path).toBeUndefined()
  expect(game.view.participants.map((u) => u.hex)).toEqual(['B5', 'C6', 'I5', 'H4', 'L5'])
})
