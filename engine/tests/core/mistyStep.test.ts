import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent, sources } from '../../src/content'
import type { Battle } from '../../src/contracts'
import { apply, createBattle, preview } from '../../src/core'
import { mistyStepInfo } from '../../src/core/spells/mistyStep'

const hero = 'dionys_1'
const archer = 'archer_1'
const start = () => createBattle(loadContent(), [20, 1, 1, 1, 1])
function step(state: Battle, target: string) {
  return {
    type: 'mistyStep' as const,
    actorId: hero,
    target,
    attemptId: state.attemptId,
    revision: state.revision,
  }
}

test('Крок обирає вільний видимий гекс до шести включно, навіть коли руху не лишилось', () => {
  const state = start()
  state.units[hero].movementFt = 0
  state.units.thug_1.hex = 'C5'
  const command = step(state, 'H5')
  expect(preview(state, command)).toEqual({ ok: true, path: [], costFt: 0 })
  for (const hex of ['B5', 'C5', 'C6', 'C4', 'I5', 'Z9']) {
    const result = apply(state, step(state, hex))
    expect(result.ok).toBe(false)
    expect(result.state).toBe(state)
  }
  const result = apply(state, command)
  expect(result.ok).toBe(true)
  expect(result.state.units[hero]).toEqual({
    ...state.units[hero],
    hex: 'H5',
    bonusActionAvailable: false,
    mistyStepsUsed: 1,
  })
  expect(result.state.units.thug_1.reactionAvailable).toBe(true)
  const enemies = ['thug_1', 'fighter_1', 'archer_1']
  expect(result.state.events).toEqual([
    { kind: 'mistyStep', actorId: hero, from: 'B5', to: 'H5', sight: [enemies, enemies] },
  ])
  expect(state.units[hero].hex).toBe('B5')
  expect(apply(result.state, command).ok).toBe(false)
  state.units[hero].hex = 'B4'
  expect(apply(state, step(state, 'G5')).ok).toBe(false)
})

test('Крок потребує свого ходу, бонусної дії та Печатки Пакту', () => {
  const state = start()
  const cmd = step(state, 'F5')
  expect(apply(state, { ...cmd, actorId: 'shyp_1' }).ok).toBe(false)
  state.units[hero].bonusActionAvailable = false
  expect(apply(state, cmd).ok).toBe(false)
  state.units[hero].bonusActionAvailable = true
  delete state.content.profiles.dionys.inventory.equipped.ring_r
  expect(mistyStepInfo(state)?.blocked).toContain('Печатка')
  expect(apply(state, cmd).ok).toBe(false)
  const invalid = structuredClone(sources)
  invalid.heroes.dionys.actions.misty_step.slotCost = 1
  expect(() => loadContent(invalid)).toThrow()
})

test('Крок перед Пострілом залишає дію, рух і слоти. Ліміт діє до нового бою', () => {
  const data = loadContent()
  data.spawns = data.spawns.filter((u) => [hero, archer].includes(u.instanceId))
  const rolls = [20, 1, 1, 1, 1, 1, 20, 1]
  const game = session(data, () => rolls.shift()!)
  expect(game.view.blast?.shots.size).toBe(0)
  expect(game.planMistyStep('D5')).toBeUndefined()
  game.cancel()
  expect(game.view.mistyStep?.remaining).toBe(1)
  expect(game.planMistyStep('D5')).toBeUndefined()
  expect(game.confirm()).toBeUndefined()
  expect(game.view.active).toMatchObject({
    hex: 'D5',
    actionAvailable: true,
    movementFt: 30,
    profile: { spellcasting: { pactSlots: 2 } },
  })
  expect(game.planMistyStep('B5')).toBeTruthy()
  expect(game.attack(archer)).toBeUndefined()
  expect(game.attack(archer)).toBeUndefined()
  game.endTurn()
  expect(game.view.round).toBe(2)
  expect(game.view.active?.bonusActionAvailable).toBe(true)
  expect(game.view.mistyStep?.remaining).toBe(0)
  expect(game.planMistyStep('B5')).toBeTruthy()
  game.reset()
  expect(game.view.mistyStep?.remaining).toBe(1)
  expect(game.planMistyStep('D5')).toBeUndefined()
})

test('Крок можна застосувати після обох променів, але не між ними чи під час кидків', () => {
  const rolls = [20, 1, 1, 1, 1, 15, 1, 1]
  const game = session(loadContent(), () => rolls.shift()!)
  game.attack('thug_1')
  expect(game.planMistyStep('D5')).toBeTruthy()
  game.damage()
  expect(game.planMistyStep('D5')).toBeTruthy()
  game.push(false)
  expect(game.planMistyStep('D5')).toBeTruthy()
  game.attack('thug_1')
  expect(game.planMistyStep('D5')).toBeUndefined()
  game.confirm()
  expect(game.view.active).toMatchObject({
    actionAvailable: false,
    bonusActionAvailable: false,
    hex: 'D5',
  })
})

test('Насторожі реагує лише на появу на позначці, втрата видимості залишає приціл на старті', () => {
  const state = start()
  state.units[archer].hex = 'H5'
  const hide = apply(state, step(state, 'B4')).state
  expect(hide.units[archer].watch).toEqual({ targetId: hero, hex: 'B5' })
  const hidden = apply(state, { ...step(state, 'B4'), type: 'move', path: ['B4'] }).state
  const across = apply(hidden, step(hidden, 'B6')).state
  expect(across.units[hero].hex).toBe('B6')
  expect(across.melee).toBeUndefined()
  expect(across.units[archer].reactionAvailable).toBe(true)
  const back = apply(hidden, step(hidden, 'B5')).state
  expect(back.melee?.strike).toMatchObject({ reaction: true, ranged: true, targetId: hero, to: 'B5' })
  expect(back.units[hero].mistyStepsUsed).toBe(1)
})
