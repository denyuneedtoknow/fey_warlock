import { expect, test } from 'vitest'
import { prepareBattle } from '../../src/core'
import { distance } from '../../src/core/board/hex'
import { affordablePath, destinations, pathCost } from '../../src/core/board/navigation'
import { archerRoute } from '../../src/core/enemies/archer'
import { thugRoute } from '../../src/core/enemies/thug'
import { newMap, openMap, place } from '../../src/editor/model'

function field(profile = 'thug', center = 'F5') {
  const map = newMap()
  place(map, 'K5', 'dionys')
  place(map, 'K6', 'shyp')
  const { instanceId } = place(map, 'B5', profile)!
  const { content } = openMap(map)
  const state = prepareBattle(content, [20, 1, 1])
  const hexes = Object.values(content.cells)
    .filter(cell => distance(cell, content.cells[center]) <= 2)
    .map(cell => cell.hex)
  state.spikes = { center, hexes, casterId: 'dionys_1', expires: 3, awareness: { [instanceId]: 'known' } }
  return { state, actor: state.units[instanceId], hexes }
}

test('вхід у шипи коштує ворогу 10 футів, вихід 5, союзники проходять вільно', () => {
  const { state, actor } = field()
  const path = ['D5', 'C4']
  actor.hex = 'C5'
  expect(pathCost(state, actor, path)).toBe(15)
  expect(pathCost(state, state.units.shyp_1, path)).toBe(10)
  expect(pathCost(state, state.units.dionys_1, path)).toBe(10)
  actor.movementFt = 5
  expect(affordablePath(state, actor, path)).toEqual([])
  actor.movementFt = 10
  expect(affordablePath(state, actor, path)).toEqual(['D5'])
  actor.movementFt = 15
  expect(affordablePath(state, actor, path)).toEqual(path)
})

test('ІНТ 7 змушує йти в обхід, Лють і провокація окремо дозволяють прямий маршрут', () => {
  const { state, actor, hexes } = field()
  const route = () => thugRoute(state, actor.instanceId)!
  const crosses = () => route().path.some(hex => hexes.includes(hex))
  expect(crosses()).toBe(false)
  actor.rageTurns = 1
  expect(crosses()).toBe(true)
  actor.rageTurns = 0
  expect(crosses()).toBe(false)
  actor.provokedBy = 'shyp_1'
  expect(route().targetId).toBe('shyp_1')
  expect(crosses()).toBe(true)
})

test('без безпечного виходу Головоріз чекає, але атакує сусіда з місця', () => {
  const { state, actor } = field('thug', 'B5')
  expect(thugRoute(state, actor.instanceId)).toBeUndefined()
  state.units.shyp_1.hex = 'C5'
  expect(thugRoute(state, actor.instanceId)).toEqual({ targetId: 'shyp_1', path: [] })
})

test('Стрілець за провокації обирає постріл і не крокує в шипи', () => {
  const { state, actor, hexes } = field('archer')
  state.units.shyp_1.hex = 'I5'
  actor.provokedBy = 'shyp_1'
  expect(archerRoute(state, actor)).toEqual({ targetId: 'shyp_1', path: [] })
  expect([...destinations(state, actor)].some(p => p.path.some(h => hexes.includes(h)))).toBe(false)
})
