import { expect, test, vi } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { createBattle } from '../../src/core'
import { strikeInfo } from '../../src/core/combat/melee'
import type { Content, Die } from '../../src/contracts'

const dog = 'shyp_1',
  thug = 'thug_1',
  hero = 'dionys_1'

function fight(faces: number[], setup?: (data: Content) => void) {
  const data = loadContent()
  data.spawns[2].hex = 'D6'
  setup?.(data)
  const roll = vi.fn((sides: Die) => {
    const value = faces.shift()
    if (!value || value > sides) throw new Error(`Неочікуваний кидок d${sides}`)
    return value
  })
  const game = session(data, roll)
  const unit = (id: string) => game.view.participants.find((u) => u.instanceId === id)!
  const move = (hex: string) => {
    expect(game.plan(hex)).toBeUndefined()
    expect(game.confirm()).toBeUndefined()
  }
  return { game, roll, unit, move }
}

const shypFirst = [10, 20, 15, 1, 1]

test.each([
  [33, 'F6'],
  [34, 'D6'],
])('Укус на межі AC, відштовхування за %i на d100', (face, hex) => {
  const { game, unit, roll } = fight([...shypFirst, 9, 4, face])
  expect(game.bite('archer_1')).toBeTruthy()
  expect(game.bite(hero)).toBeTruthy()
  expect(game.view.bites.get(thug)?.push).toEqual(['E6', 'F6'])
  expect(roll).toHaveBeenCalledTimes(5)
  game.bite(thug)
  expect(game.view.lastRoll).toMatchObject({ total: 12, hit: 'hit' })
  expect(game.endTurn()).toBeTruthy()
  expect(game.view.routes.size).toBe(0)
  expect(game.bite(thug)).toBeTruthy()
  game.meleeRoll()
  expect(unit(thug).hp).toBe(unit(thug).profile.maxHp - 5)
  expect(game.view.melee?.step).toBe('push')
  game.meleeRoll()
  expect(unit(thug)).toMatchObject({ hex, reactionAvailable: true })
  expect(unit(thug).prone).toBeFalsy()
  expect(unit(dog)).toMatchObject({ movementFt: 40, actionAvailable: false, reactionAvailable: true })
  expect(game.view.melee).toBeUndefined()
  expect(game.meleeRoll()).toBeTruthy()
  expect(game.disengage()).toBeTruthy()
  expect(roll.mock.calls.slice(5)).toEqual([[20], [6], [100]])
})

test.each([true, false])('критичний Укус збиває з ніг без d100, шлях перекрито — %s', (blocked) => {
  const { game, unit, roll } = fight([...shypFirst, 20, 2, 3, 1], (data) => {
    if (blocked) data.spawns[3].hex = 'E6'
  })
  game.bite(thug)
  expect(game.view.melee?.spec.count).toBe(2)
  game.meleeRoll()
  expect(game.view.melee).toBeUndefined()
  expect(game.view.events[0]).toMatchObject({ kind: 'strike', knockedDown: true })
  expect(unit(thug)).toMatchObject({ hp: 12, hex: 'D6', prone: true })
  expect(roll.mock.calls.slice(5)).toEqual([[20], [6], [6]])
  game.endTurn()
  expect(game.view.events[0]).toMatchObject({ kind: 'stand', actorId: thug, costFt: 15 })
  expect(unit(thug)).toMatchObject({ prone: false, movementFt: 15, actionAvailable: false })
  expect(game.view.events[1]).toMatchObject({ kind: 'strike', roll: { mode: 'normal' } })
})

test('лежачий Головоріз реагує з перешкодою, промінь враховує відстань до кожної цілі', () => {
  const { game, move } = fight([15, 20, 10, 1, 1, 20, 1, 1, 20, 1])
  game.bite(thug)
  game.meleeRoll()
  move('B6')
  expect(game.view.events[0]).toMatchObject({
    kind: 'strike', roll: { mode: 'disadvantage', hit: 'miss', kept: 1 },
  })
  game.endTurn()
  const shots = game.view.blast!.shots
  expect(shots.get(thug)?.attack.mode).toBe('disadvantage')
  expect(shots.get('fighter_1')?.attack.mode).toBe('normal')
  move('C6')
  expect(game.view.blast!.shots.get(thug)?.attack.mode).toBe('normal')
})

test('лежача ціль дає перевагу Укусу й удару кинджалом на сусідніх гексах', () => {
  const data = loadContent()
  data.spawns[2].hex = 'C5'
  const state = createBattle(data, shypFirst)
  state.units[thug].prone = true
  expect(strikeInfo(state, dog, thug, false)?.attack).toMatchObject({ count: 2, mode: 'advantage' })
  expect(strikeInfo(state, hero, thug, true)?.attack).toMatchObject({ count: 2, mode: 'advantage' })
})

test('критичний Укус у спину подвоює тільки кубики, смертельний не відкидає', () => {
  const { game, unit, roll } = fight([10, 20, 15, 20, 6, 6], (data) => {
    data.spawns[2].facing = 0
    data.profiles.thug.maxHp = 15
    data.spawns = data.spawns.slice(0, 3)
  })
  game.bite(thug)
  expect(game.view.melee?.spec.count).toBe(2)
  game.meleeRoll()
  expect(game.view.lastRoll?.total).toBe(15)
  expect(unit(thug)).toMatchObject({ hp: 0, hex: 'D6' })
  expect(unit(thug).prone).toBeFalsy()
  expect(game.view.events[0]).toMatchObject({ knockedDown: false })
  expect(game.view.victory).toBe(true)
  expect(game.view.active).toBeUndefined()
  expect(roll.mock.calls.slice(3)).toEqual([[20], [6], [6]])
})

test('промах витрачає дію і не потребує кидка шкоди', () => {
  const { game, unit } = fight([...shypFirst, 1])
  game.bite(thug)
  expect(game.view.lastRoll?.hit).toBe('miss')
  expect(game.view.melee).toBeUndefined()
  expect(unit(dog).actionAvailable).toBe(false)
  expect(unit(thug).hp).toBe(unit(thug).profile.maxHp)
})

test('перешкода зупиняє поштовх, кидок не потрібен за заблокованого першого гекса', () => {
  const { game, unit } = fight([...shypFirst, 10, 1, 1], (data) => {
    data.spawns[3].hex = 'F6'
  })
  expect(game.view.bites.get(thug)!.push).toEqual(['E6'])
  game.bite(thug)
  game.meleeRoll()
  game.meleeRoll()
  expect(unit(thug).hex).toBe('E6')
  const blocked = fight([...shypFirst, 10, 1], (data) => {
    data.spawns[3].hex = 'E6'
  })
  blocked.game.bite(thug)
  blocked.game.meleeRoll()
  expect(blocked.game.view.melee).toBeUndefined()
})

test('одна реакція на кілька виходів, на своєму ході Головоріз поновлює її та б’є дією', () => {
  const { game, unit, move, roll } = fight([...shypFirst, 1, 9, 3])
  game.plan('B6')
  expect(game.threats(game.path!).map((u) => u.instanceId)).toEqual([thug])
  game.cancel()
  expect(unit(thug).reactionAvailable).toBe(true)
  move('B6')
  expect(unit(thug)).toMatchObject({ reactionAvailable: false, actionAvailable: true })
  move('C6')
  move('B6')
  expect(roll).toHaveBeenCalledTimes(6)
  game.endTurn()
  expect(unit(thug)).toMatchObject({ reactionAvailable: true, actionAvailable: false })
  expect(unit(dog).hp).toBe(15)
  expect(game.view.active?.instanceId).toBe(hero)
})

test('Відхід захищає до кінця ходу без витрати реакції ворога', () => {
  const { game, unit, move, roll } = fight([...shypFirst])
  game.disengage()
  expect(game.threats(['B6'])).toEqual([])
  move('B6')
  expect(unit(dog)).toMatchObject({ actionAvailable: false, hp: 22, disengaged: true })
  expect(unit(thug).reactionAvailable).toBe(true)
  expect(roll).toHaveBeenCalledTimes(5)
})

test('смертельна реакція перериває маршрут до виходу, ходить наступний живий учасник', () => {
  const { game, unit, move } = fight([19, 20, 1, 1, 1, 19, 6], (data) => {
    data.profiles.shyp.maxHp = 1
  })
  move('A6')
  expect(unit(dog)).toMatchObject({ hp: 0, hex: 'C6', movementFt: 40 })
  expect(game.view.active?.instanceId).toBe(hero)
  expect(game.view.events.some((e) => e.kind === 'move')).toBe(false)
})

test('порятунок спрацьовує один раз, друге падіння Діоніса та загибель Шипа завершують бій', () => {
  const { game, unit } = fight([10, 5, 20, 19, 2, 19, 2, 19, 2], (data) => {
    data.spawns = data.spawns.filter((u) => u.side === 'heroes' || u.instanceId === thug)
    data.spawns[2].hex = 'B6'
    data.spawns[1].hex = 'J7'
    data.profiles.dionys.maxHp = 2
    data.profiles.shyp.maxHp = 2
  })
  expect(unit(hero).hp).toBe(1)
  expect(unit(dog)).toMatchObject({ hex: 'C5', rescuesUsed: 1, actionAvailable: true })
  expect(game.view.events.at(-1)?.kind).toBe('rescue')
  game.endTurn()
  game.endTurn()
  expect(unit(hero).hp).toBe(0)
  expect(game.view.active?.instanceId).toBe(dog)
  game.endTurn()
  expect(game.view.defeat).toBe(true)
  expect(game.view.active).toBeUndefined()
  expect(game.endTurn()).toBeTruthy()
})

test('Відволікти змушує переслідувати Шипа. Кинджал реагує до кроку, хід Головоріза відновлюється після кидка', () => {
  const { game, unit, move } = fight([...shypFirst, 1, 1, 1], (data) => {
    data.spawns[0].hex = 'D5'
  })
  expect(game.distract(thug)).toBeUndefined()
  expect(unit(thug)).toMatchObject({ provokedBy: dog, facing: 3 })
  expect(game.disengage()).toBeTruthy()
  move('A6')
  game.endTurn()
  expect(game.view.melee?.strike).toMatchObject({
    attackerId: hero,
    targetId: thug,
    reaction: true,
    name: 'Удар кинджалом',
  })
  expect(unit(hero)).toMatchObject({ actionAvailable: true, reactionAvailable: false })
  expect(game.endTurn()).toBeTruthy()
  game.meleeRoll()
  expect(game.view.active?.instanceId).toBe(hero)
  expect(unit(thug)).toMatchObject({ hex: 'B6', actionAvailable: false })
  expect(unit(thug).provokedBy).toBeUndefined()
  expect(unit(hero).reactionAvailable).toBe(true)
})

test.each([
  { face: 6, hp: 9, rage: undefined },
  { face: 7, hp: 8, rage: 2 },
])('Лють Головоріза за $hp HP після першого променя та тривалість бонусу', ({ face, hp, rage }) => {
  const { game, unit } = fight([20, 1, 15, 12, face, 10, 1, 15, 1, 15, 1, 15, 1], (data) => {
    data.spawns = data.spawns.filter((u) => u.side === 'heroes' || u.instanceId === thug)
    data.spawns[2].hex = 'I5'
  })
  game.attack(thug)
  game.damage()
  expect(unit(thug).hp).toBe(hp)
  expect(unit(thug).rageTurns).toBe(rage)
  game.push(false)
  game.attack(thug)
  game.damage()
  expect(unit(thug).hp).toBe(hp - 4)
  expect(unit(thug).rageTurns).toBe(2)
  game.push(false)
  for (const bonus of [true, true, false]) {
    game.endTurn()
    const damage = game.view.events.find((e) => e.kind === 'strike' && e.melee.step === 'damage')
    if (damage?.kind !== 'strike') throw new Error('Немає удару довбнею')
    expect(damage.roll.bonuses.some((b) => b.source === 'Лють')).toBe(bonus)
    game.endTurn()
  }
})
