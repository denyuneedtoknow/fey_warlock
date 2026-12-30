import { expect, test } from 'vitest'
import { apply, createBattle } from '../../src/core'
import { advance } from '../../src/core/battle/initiative'
import { settle } from '../../src/core/battle/turns'
import { relocate } from '../../src/core/board/sight'
import { pushThrough, spotSpikes } from '../../src/core/combat/hazards'
import { newMap, openMap, paint, place } from '../../src/editor/model'

const cast = { type: 'growth' as const, actorId: 'dionys_1', target: 'F5', attemptId: 1, revision: 0 }

function ambush(profile = 'thug') {
  const map = newMap()
  place(map, 'B5', 'dionys')
  place(map, 'B7', 'shyp')
  place(map, 'J5', profile)
  for (const hex of ['I4', 'I5', 'I6']) paint(map, hex, 'house')
  return map
}

function roundOne(profile = 'thug') {
  const content = openMap(ambush(profile)).content
  const state = apply(createBattle(content, [20, 1, 10]), cast).state
  const enemy = state.units[profile + '_1']
  expect(state.spikes!.awareness[enemy.instanceId]).toBe('unknown')
  // Виходить із-за стіни вже після появи шипів.
  relocate(state, enemy, 'H4')
  return state
}

test.each([1, 20])('за наказом виходить з-за стіни, перевіряє шипи перед входом, d20 = %i', face => {
  const content = openMap(ambush()).content
  content.spawns[2].orders = [{ turn: 1, action: 'move', hex: 'B6' }]
  const state = apply(createBattle(content, [20, 1, 10]), cast).state
  const next = settle(advance(state), sides => sides === 20 ? face : 1)
  const moves = next.events.filter(e => e.kind === 'move')
  expect(moves[0]).toMatchObject({ from: 'J5', path: ['J6', 'J7', 'I7', 'H7'], costFt: 20 })
  expect(next.events[2]).toMatchObject({ kind: 'spotSpikes', success: face === 20 })
  expect(next.events.filter(e => e.kind === 'order')).toHaveLength(1)
  if (face === 1) {
    expect(moves[1]).toMatchObject({ from: 'H7', path: ['G7'], costFt: 10 })
    expect(next.units.thug_1.movementFt).toBe(15)
  } else {
    expect(moves[1].from).toBe('H7')
    expect(moves.flatMap(e => e.path).some(h => next.spikes!.hexes.includes(h))).toBe(false)
    expect(moves.reduce((sum, m) => sum + m.costFt!, 0)).toBeLessThanOrEqual(45)
  }
})

test.each([13, 14])('Головоріз перевіряє шипи перед кроком, d20 = %i', face => {
  const state = roundOne()
  const next = apply(state, { ...cast, type: 'endTurn', revision: 1 }, sides => sides === 20 ? face : 1).state
  expect(state.spikes!.awareness.thug_1).toBe('unknown')
  expect(next.spikes!.awareness.thug_1).toBe('known')
  expect(next.events.filter(e => e.kind === 'spotSpikes')).toMatchObject([{ dc: 14, success: face === 14 }])
  expect(next.events.filter(e => e.kind === 'thorns')).toHaveLength(face === 14 ? 0 : 1)
  if (face === 13) {
    const following = settle(advance(advance(next)))
    expect(following.units.thug_1.hex).toBe('H5')
    expect(following.events.at(-1)).toMatchObject({ kind: 'wait', reason: 'avoidingSpikes', round: 2 })
    expect(following.events.filter(e => e.kind === 'spotSpikes')).toHaveLength(1)
  }
})

test('один бачить край зони, другий за стіною. Заміна зони оновлює пам’ять обох', () => {
  const map = ambush()
  place(map, 'H4', 'thug')
  const content = openMap(map).content
  const state = apply(createBattle(content, [20, 1, 10, 5]), cast).state
  expect(state.spikes!.awareness).toEqual({ thug_1: 'unknown', thug_2: 'known' })
  const enemy = state.units.thug_1
  relocate(state, enemy, 'H7')
  expect(spotSpikes(state, enemy, 'G7', () => 14)).toBe(true)
  relocate(state, enemy, 'J5')
  expect(state.spikes!.awareness.thug_1).toBe('known')
  const next = advance(advance(advance(advance(state))))
  const replacement = apply(next, { ...cast, revision: 1 }).state
  expect(replacement.spikes!.awareness).toEqual({ thug_1: 'unknown', thug_2: 'known' })
})

test('провал зберігається під час перерваного кроку, поранення розкриває зону до її зникнення', () => {
  const state = roundOne('archer')
  const enemy = state.units.archer_1
  expect(spotSpikes(state, enemy, 'H5', () => 12)).toBe(false)
  expect(state.events.at(-1)).toMatchObject({ roll: { total: 13 }, success: false })
  expect(spotSpikes(state, enemy, 'H5')).toBeUndefined()
  pushThrough(state, enemy, ['H5', 'H4'], () => 1)
  expect(state.spikes!.awareness.archer_1).toBe('known')
  expect(spotSpikes(state, enemy, 'H5')).toBeUndefined()
  expect(state.events.filter(e => e.kind === 'spotSpikes')).toHaveLength(1)
})

test('невидимого Вбивцю поранено поштовхом без перевірки, шипи запам’ятовуються', () => {
  const state = roundOne('cautious_fighter')
  const enemy = state.units.cautious_fighter_1
  enemy.invisible = true
  pushThrough(state, enemy, ['H5'], sides => {
    expect(sides).toBe(4)
    return 2
  })
  expect(state.spikes!.awareness.cautious_fighter_1).toBe('known')
  expect(state.events.at(-1)).toMatchObject({ kind: 'thorns', visible: false })
})

test('невидимий ворог має власний кидок з Мудрістю та майстерністю проти складності заклинача', () => {
  const state = roundOne('archer')
  const enemy = state.units.archer_1
  enemy.invisible = true
  const profiles = structuredClone(state.content.profiles)
  state.content.profiles = profiles
  profiles.archer.proficientSkills = ['perception']
  profiles.dionys.spellcasting!.saveDc = 16
  expect(spotSpikes(state, enemy, 'H5', () => 13)).toBe(true)
  expect(state.events.at(-1)).toMatchObject({ kind: 'spotSpikes', visible: false, dc: 16, roll: { total: 16 } })
})

test.each([1, 20])('розлючений Головоріз продовжує рух попри шипи, d20 = %i', face => {
  const state = roundOne()
  state.units.thug_1.rageTurns = 1
  const next = settle(advance(state), sides => sides === 20 ? face : 1)
  expect(next.events.filter(e => e.kind === 'thorns').length).toBeGreaterThan(1)
  expect(next.events.filter(e => e.kind === 'spotSpikes')).toHaveLength(1)
})

test('Вбивця з 1 HP тікає через відомі шипи, гине на першому кроці й не встигає втекти', () => {
  const state = roundOne('cautious_fighter')
  const enemy = state.units.cautious_fighter_1
  relocate(state, enemy, 'F5')
  state.spikes!.awareness[enemy.instanceId] = 'known'
  enemy.hp = 1
  const next = settle(advance(state), () => 1)
  expect(next.events.filter(e => e.kind === 'move')).toMatchObject([{ costFt: 10 }])
  expect(next.events.filter(e => e.kind === 'thorns')).toHaveLength(1)
  expect(next.events.some(e => e.kind === 'escape')).toBe(false)
  expect(next.victory).toBe(true)
})
