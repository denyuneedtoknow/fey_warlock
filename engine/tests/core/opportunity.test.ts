import { expect, test } from 'vitest'
import { loadContent } from '../../src/content'
import { settle } from '../../src/core/battle/turns'
import { apply, createBattle } from '../../src/core'
import { opportunityAttackers } from '../../src/core/combat/opportunity'

test('сусідство саме по собі не провокує атаку, вихід провокує до кроку', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  state.units.thug_1.hex = 'D5'
  expect(opportunityAttackers(state, 'dionys_1', 'B5', 'C5')).toEqual([])
  expect(opportunityAttackers(state, 'dionys_1', 'C5', 'C4')).toEqual([])
  expect(opportunityAttackers(state, 'dionys_1', 'C5', 'B5')).toEqual(['thug_1'])
  state.units.thug_1.hp = 0
  expect(opportunityAttackers(state, 'dionys_1', 'C5', 'B5')).toEqual([])
})

test('примусовий поштовх від Укусу припиняє старий маршрут до кроку й не запускає нової реакції', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  state.units.shyp_1.hex = 'C6'
  state.units.thug_1.hex = 'D6'
  state.activeId = 'thug_1'
  state.enemyTarget = 'dionys_1'
  state.travel = ['D5', 'D4']
  // D5 ще сусідній із C6. Перехід D5 → D4 перетинає межу досяжності.
  let turn = settle(state)
  expect(turn.units.thug_1.hex).toBe('D5')
  expect(turn.melee?.strike).toMatchObject({ attackerId: 'shyp_1', reaction: true })
  expect(turn.units.shyp_1).toMatchObject({ actionAvailable: true, reactionAvailable: false })
  const end = turn.melee!.strike.push.at(-1)!
  expect(end).toBeTruthy()
  for (const face of [12, 2, 33]) {
    const choice = {
      type: 'meleeRoll' as const,
      actorId: 'shyp_1',
      faces: [face],
      attemptId: 1,
      revision: turn.revision,
    }
    expect(apply(turn, { ...choice, actorId: 'dionys_1' }).ok).toBe(false)
    const result = apply(turn, choice)
    expect(result.ok).toBe(true)
    turn = result.state
    expect(apply(turn, choice).ok).toBe(false)
  }
  expect(turn.units.thug_1.hex).toBe(end)
  expect(turn.travel).toBeUndefined()
  expect(turn.melee).toBeUndefined()
  expect(turn.units.dionys_1.reactionAvailable).toBe(true)
})

test('відсутність спорядженого кинджала або довбні не дозволяє реакцію', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  state.units.thug_1.hex = 'C5'
  expect(opportunityAttackers(state, 'dionys_1', 'B5', 'A5')).toEqual(['thug_1'])
  expect(opportunityAttackers(state, 'thug_1', 'C5', 'D5')).toEqual(['dionys_1'])
  delete state.content.profiles.dionys.inventory.equipped.offhand
  delete state.content.profiles.thug.inventory.equipped.weapon
  expect(opportunityAttackers(state, 'dionys_1', 'B5', 'A5')).toEqual([])
  expect(opportunityAttackers(state, 'thug_1', 'C5', 'D5')).toEqual([])
})

test('два супротивники реагують на один вихід за ініціативою, дія та стан до команди зберігаються', () => {
  let state = createBattle(loadContent(), [20, 1, 10, 14, 1])
  state.units.thug_1.hex = 'C5'
  state.units.fighter_1.hex = 'B6'
  const initial = structuredClone(state)
  const pending = apply(state, {
    type: 'move',
    actorId: 'dionys_1',
    path: ['A5'],
    attemptId: 1,
    revision: 0,
  })
  expect(state).toEqual(initial)
  state = pending.state
  for (const id of ['fighter_1', 'thug_1']) {
    expect(state.units.dionys_1.hex).toBe('B5')
    expect(state.melee?.strike.attackerId).toBe(id)
    expect(state.units[id]).toMatchObject({ reactionAvailable: false, actionAvailable: true })
    state = apply(state, {
      type: 'meleeRoll',
      actorId: id,
      faces: [1],
      attemptId: 1,
      revision: state.revision,
    }).state
  }
  expect(state.units.dionys_1.hex).toBe('A5')
  expect(state.melee).toBeUndefined()
})
