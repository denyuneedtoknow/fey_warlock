import { expect, test, vi } from 'vitest'
import { loadContent } from '../../src/content'
import { session } from '../../src/app'
import { createBattle, apply } from '../../src/core'
import { facingToward } from '../../src/core/hex'

const content = loadContent()
const d = 'dionys_1',
  dog = 'shyp_1',
  thug = 'thug_1',
  fighter = 'fighter_1',
  archer = 'archer_1'

test('всі учасники кидають один раз, черга зберігається через межу раунду', () => {
  const rolls = [10, 2, 19, 7, 1, 1, 1, 1, 20, 1, 1, 1, 1]
  const die = vi.fn(() => rolls.shift()!)
  const game = session(content, die)
  const order = game.view.order
  expect(order.map(({ actorId, roll, modifier, total }) => [actorId, roll, modifier, total])).toEqual([
    [thug, 19, 1, 20],
    [d, 10, 1, 11],
    [fighter, 7, 2, 9],
    [dog, 2, 3, 5],
    [archer, 1, 3, 4],
  ])
  expect(game.view.skipped).toEqual([])
  expect(game.view.participants.find((u) => u.instanceId === thug)).toMatchObject({
    hex: 'D5',
    movementFt: 20,
    actionAvailable: false,
  })
  expect(game.view.events[0]).toMatchObject({
    kind: 'move',
    dash: true,
    path: ['H5', 'G5', 'F5', 'E5', 'D5'],
  })
  expect(game.view.active?.instanceId).toBe(d)
  game.endTurn()
  expect(game.view.active?.instanceId).toBe(dog)
  expect(game.view.skipped).toEqual([])
  expect(game.view.participants.find(u=>u.instanceId===fighter)).toMatchObject({hex:'C5',actionAvailable:false})
  game.endTurn()
  expect(game.view.skipped).toEqual([{ actorId: archer, round: 1 }])
  expect(game.view).toMatchObject({ round: 2, order, active: { instanceId: d } })
  expect(die).toHaveBeenCalledTimes(8)
  game.reset()
  expect(die).toHaveBeenCalledTimes(13)
  expect(game.view.round).toBe(1)
  expect(game.view.order[0]).toMatchObject({ actorId: d, roll: 20 })
})

test('за однакової суми переважає Спритність, за рівної Спритності — порядок сценарію', () => {
  const data = structuredClone(content)
  data.profiles.thug.abilities.dex = 13
  data.profiles.archer.abilities.dex = 9
  const state = createBattle(data, [10, 8, 10, 9, 12])
  expect(state.order.map((e) => e.actorId)).toEqual([dog, fighter, d, thug, archer])
  expect(state.order[4]).toMatchObject({ modifier: -1, total: 11 })
})

test('не приймає неповні або некоректні кидки', () => {
  for (const rolls of [[10], [0, 1, 1, 1, 1], [1, 1, 1, 21, 1], [1, 1.5, 1, 1, 1]]) {
    expect(() => createBattle(content, rolls)).toThrow()
  }
})

test('поворот доступний лише активному герою, не витрачає ресурсів і працює на зайнятий гекс', () => {
  const state = createBattle(content, [20, 1, 1, 1, 1])
  state.units[d].movementFt = 0
  const cmd = { type: 'face' as const, actorId: d, attemptId: 1, revision: 0, target: 'A4' }
  for (const change of [{ target: 'B5' }, { target: 'X1' }, { actorId: dog }]) {
    expect(apply(state, { ...cmd, ...change })).toMatchObject({ ok: false, state })
  }
  const result = apply(state, cmd)
  expect(result.ok).toBe(true)
  expect(result.state.units[d]).toEqual({ ...state.units[d], facing: 4 })
  expect(apply(result.state, cmd).ok).toBe(false)
  const far = apply(result.state, { ...cmd, revision: 1, target: 'L5' })
  expect(far.ok).toBe(true)
  expect(far.state.units[d]).toEqual({ ...state.units[d], facing: 0 })
})

test('обирає найближчий з шести напрямів та розрізняє межі секторів', () => {
  const { cells } = content
  const face = (to: string) => facingToward(cells.B5, cells[to])
  expect(['C5', 'B6', 'A6', 'A5', 'A4', 'B4'].map(face)).toEqual([0, 1, 2, 3, 4, 5])
  expect(face('C6')).toBe(1)
  expect(face('C4')).toBe(0)
  expect(face('D1')).toBe(5)
})
