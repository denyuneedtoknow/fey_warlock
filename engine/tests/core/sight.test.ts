import { expect, test } from 'vitest'
import { visible } from '../../src/core/board/hex'
import { growthInfo } from '../../src/core/spells/growth'
import { apply, blastInfo, createBattle, mistyStepInfo, preview, reachable } from '../../src/core'
import { seenByHeroes } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'

const actorId = 'dionys_1'
const archer = 'archer_1'

test('прихований ворог не змінює прогноз, але герой зупиняється перед ним без витрати зайвого руху', () => {
  const map = newMap()
  place(map, 'A5', 'shyp')
  place(map, 'D5', 'archer')
  paint(map, 'C5', 'house')
  const state = createBattle(openMap(map).content, [20, 10, 1])
  expect(seenByHeroes(state, state.units[archer])).toBe(false)

  const empty = structuredClone(state)
  delete empty.units[archer]
  expect(reachable(state)).toEqual(reachable(empty))
  expect(mistyStepInfo(state)?.targets).toEqual(mistyStepInfo(empty)?.targets)
  expect(mistyStepInfo(state)?.targets.has('D5')).toBe(false)
  expect(apply(state, { type: 'mistyStep', actorId, attemptId: 1, revision: 0, target: 'D5' }).ok).toBe(false)
  expect(reachable(state).has('D5')).toBe(true)
  const path = ['B4', 'C4', 'D5', 'E5']
  const command = { type: 'move' as const, actorId, attemptId: 1, revision: 0, path }
  expect(preview(state, command)).toEqual({ ok: true, path, costFt: 20 })

  const result = apply(state, command)
  expect(result.ok).toBe(true)
  expect(result.state.units[actorId]).toMatchObject({ hex: 'C4', movementFt: 20 })
  expect(result.state.units[archer]).toMatchObject({ hex: 'D5', revealed: true })
  expect(result.state.travel).toBeUndefined()
  expect(result.state.melee).toBeUndefined()
  expect(reachable(result.state).has('D5')).toBe(false)
  expect(mistyStepInfo(result.state)?.targets.has('D5')).toBe(false)
  expect(result.state.events[0]).toMatchObject({ kind: 'move', path: ['B4', 'C4'] })
  expect(state.units[archer].revealed).toBeUndefined()
})

test('короткий огляд через прохід відкриває портрет, навіть якщо після руху ворога вже не видно', () => {
  const map = newMap()
  place(map, 'A6', 'shyp')
  place(map, 'D1', 'archer')
  for (const column of 'ABCEFGHIJKL') paint(map, column + '3', 'house')
  const state = createBattle(openMap(map).content, [20, 10, 1])
  expect(state.units[archer].revealed).toBeUndefined()
  const path = ['C5', 'D5', 'E5', 'F5', 'G5', 'H5']
  const result = apply(state, { type: 'move', actorId, attemptId: 1, revision: 0, path })
  expect(result.ok).toBe(true)
  expect(result.state.events[0]).toMatchObject({
    kind: 'move',
    path,
    sight: [[], [], [archer], [], [], [], []],
  })
  expect(seenByHeroes(result.state, result.state.units[archer])).toBe(false)
  expect(result.state.units[archer].revealed).toBe(true)
  expect(result.state.events).toContainEqual(expect.objectContaining({ kind: 'watch', visible: false }))
})

test('Стрілець проходить повз вузьку щілину під час першого ходу з наказом', () => {
  const map = newMap()
  place(map, 'A6', 'shyp')
  const path = ['E1', 'F1', 'G1', 'H1', 'I1', 'J1']
  place(map, 'D1', 'archer')!.orders = [{ turn: 1, action: 'route', path }]
  for (const column of 'ABCEFGHIJKL') paint(map, column + '3', 'house')
  const state = createBattle(openMap(map).content, [10, 1, 20])
  expect(state.events[0]).toMatchObject({ kind: 'order', visible: false })
  expect(state.events[1]).toMatchObject({
    kind: 'move', actorId: archer, path, visible: false,
    sight: [[], [], [archer], [], [], [], []],
  })
  expect(state.units[archer]).toMatchObject({ revealed: true, hex: 'J1' })
  expect(seenByHeroes(state, state.units[archer])).toBe(false)
  expect(state.events.at(-1)).toMatchObject({ kind: 'wait', visible: false })
})

test('за парканом один сліпий гекс, потім п’ять видимих. Наступне укриття не подовжує огляд', () => {
  const map = newMap()
  place(map, 'L5', 'archer')
  paint(map, 'D5', 'fence')
  const line = () => {
    const { cells } = openMap(map).content
    return Object.values(cells).filter(c => c.r === 4 && visible(cells.B5, c, cells)).map(c => c.hex)
  }
  expect(line()).toEqual(['A5', 'B5', 'C5', 'D5', 'F5', 'G5', 'H5', 'I5', 'J5'])
  paint(map, 'G5', 'bramble')
  expect(line()).toEqual(['A5', 'B5', 'C5', 'D5', 'F5', 'G5', 'I5', 'J5'])
  paint(map, 'G5', 'house')
  expect(line()).toEqual(['A5', 'B5', 'C5', 'D5', 'F5'])
  paint(map, 'G5', 'erase')
  paint(map, 'D5', 'erase')
  expect(line()).toHaveLength(12)
})

test('Шип бачить ціль збоку, але Діоніс не може стріляти або чаклувати у сліпу зону', () => {
  const map = newMap()
  place(map, 'E6', 'shyp')
  place(map, 'E5', 'archer')
  paint(map, 'D5', 'broken_fence')
  const state = createBattle(openMap(map).content, [20, 10, 1])
  expect(seenByHeroes(state, state.units[archer])).toBe(true)
  expect(blastInfo(state)?.shots.has(archer)).toBe(false)
  expect(growthInfo(state)?.targets.has('E5')).toBe(false)
  expect(growthInfo(state)?.targets.has('F5')).toBe(true)
  state.units[archer].hex = 'F5'
  expect(blastInfo(state)?.shots.has(archer)).toBe(true)
  expect(mistyStepInfo(state)?.targets.has('E5')).toBe(false)
  expect(mistyStepInfo(state)?.targets.has('G5')).toBe(true)
})
