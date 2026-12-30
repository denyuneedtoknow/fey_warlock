import { expect, test, vi } from 'vitest'
import { loadContent } from '../../src/content'
import { session } from '../../src/app'
import { createBattle, apply } from '../../src/core'
import { facingToward } from '../../src/core/board/hex'

const content = loadContent()
const d = 'dionys_1',
  dog = 'shyp_1',
  thug = 'thug_1',
  fighter = 'fighter_1',
  archer = 'archer_1'

test('всі учасники кидають один раз, черга зберігається через межу раунду', () => {
  const rolls = [10, 2, 19, 7, 1, 1, 1, 1, 1, 20, 1, 1, 1, 1]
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
  expect(game.view.participants.find((u) => u.instanceId === fighter)).toMatchObject({
    hex: 'D7',
    movementFt: 0,
    actionAvailable: true,
  })
  const detour = game.view.events.flatMap(e => e.kind === 'move' && e.actorId === fighter ? e.path : [])
  expect(detour).toHaveLength(6)
  expect(detour).not.toContain('D5')
  expect(game.view.events.some(e => e.kind === 'strike')).toBe(false)
  game.endTurn()
  expect(game.view.skipped).toEqual([])
  expect(game.view.events[0]).toMatchObject({ kind: 'move', actorId: archer, path: ['K6'] })
  expect(game.view.events[1]).toMatchObject({
    kind: 'strike',
    melee: { strike: { attackerId: archer, ranged: true, targetId: dog } },
    roll: { mode: 'disadvantage' },
  })
  expect(game.view).toMatchObject({ round: 2, order, active: { instanceId: d } })
  expect(die).toHaveBeenCalledTimes(9)
  game.reset()
  expect(die).toHaveBeenCalledTimes(14)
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

test('до початку бою кинуто тільки ініціативу, а після повтору бій знову чекає', () => {
  const faces = [2, 5, 13, 19, 2, 11, 4, 13, 5, 20, 1, 1, 1, 1]
  const roll = vi.fn(() => faces.shift()!)
  const game = session(content, roll, { waitForStart: true })
  const original = game.view
  expect(roll).toHaveBeenCalledTimes(5)
  expect(original.active).toBeUndefined()
  expect(original.events).toEqual([])
  expect(original.order.map((e) => e.actorId)).toEqual([fighter, thug, dog, archer, d])
  expect(original.participants.map((u) => u.hex)).toEqual(['B5', 'C6', 'I5', 'H4', 'L5'])
  expect(game.endTurn()).toBeTruthy()
  expect(game.plan('B4')).toBeTruthy()
  game.begin()
  expect(game.view.order).toBe(original.order)
  expect(game.view.active?.instanceId).toBe(dog)
  expect(game.view.participants.slice(0, 2).map((u) => u.hp)).toEqual([32, 15])
  expect(original.participants.slice(0, 2).map((u) => u.hp)).toEqual([38, 22])
  const started = game.view
  game.begin()
  expect(game.view).toBe(started)
  expect(roll).toHaveBeenCalledTimes(9)
  game.reset()
  expect(game.view.attemptId).toBe(2)
  expect(game.view.active).toBeUndefined()
  expect(game.view.participants.map((u) => u.hex)).toEqual(['B5', 'C6', 'I5', 'H4', 'L5'])
  expect(game.view.order[0].actorId).toBe(d)
  expect(roll).toHaveBeenCalledTimes(14)
  game.begin()
  expect(game.view.active?.instanceId).toBe(d)
  expect(roll).toHaveBeenCalledTimes(14)
})
