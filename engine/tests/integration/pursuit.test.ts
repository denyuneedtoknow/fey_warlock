import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { apply, createBattle } from '../../src/core'
import { assassinRoute } from '../../src/core/enemies/assassin'
import { canSee } from '../../src/core/board/navigation'

const hero = 'dionys_1',
  dog = 'shyp_1',
  assassin = 'fighter_1',
  thug = 'thug_1',
  archer = 'archer_1'

function battle(faces: number[], data = loadContent()) {
  const game = session(data, (sides) => {
    const roll = faces.shift()
    if (!roll || roll > sides) throw Error('Неочікуваний кидок d' + sides)
    return roll
  })
  const fighter = () => game.view.participants.find((u) => u.instanceId === assassin)!
  const walk = (hex: string) => {
    expect(game.plan(hex)).toBeUndefined()
    expect(game.confirm()).toBeUndefined()
  }
  return { game, fighter, walk }
}

test('Солоний провулок: після поштовху на A4 Вбивця втрачає Шипа, але бачить Діоніса', () => {
  const rolls = [
    2,
    8,
    10,
    6,
    6, // ініціатива
    18,
    3,
    31,
    19,
    5,
    15,
    1,
    17,
    4, // Укус і три ворожі атаки
    5,
    18,
    6,
    8, // два промені й поштовх
    3,
    6,
    13,
    2, // промахи Шипа й Головоріза, постріл Стрільця
    16,
    4,
    9,
    17,
    10, // другий хід Діоніса
  ]
  const { game, fighter, walk } = battle(rolls)
  walk('H5')
  game.bite(thug)
  game.meleeRoll()
  game.meleeRoll()
  game.endTurn()
  expect(fighter().hex).toBe('C5')
  game.planMistyStep('F7')
  game.confirm()
  game.attack(assassin)
  game.attack(assassin)
  game.damage()
  const before = fighter()
  expect(game.push(true)).toBeUndefined()
  expect(before.hex).toBe('C5')
  expect(before.lastSeen).toBeUndefined()
  expect(game.view.events).toContainEqual(expect.objectContaining({ from: 'C5', path: ['B4', 'A4'], forced: true }))
  expect(fighter()).toMatchObject({ hex: 'A4', hp: 6, lastSeen: { [dog]: 'H5' } })
  walk('H8')
  expect(fighter().lastSeen).toEqual({ [dog]: 'H5' })

  game.endTurn()
  game.bite(thug)
  game.endTurn()
  expect(game.view.round).toBe(2)
  expect(game.view.events).toContainEqual(
    expect.objectContaining({
      kind: 'move',
      actorId: assassin,
      from: 'A4',
      path: ['B4', 'C5', 'D5', 'E5', 'F5', 'G5'],
    }),
  )
  expect(fighter().lastSeen).toBeUndefined()
  expect(fighter().movementFt).toBe(0)
  expect(game.view.events.at(-1)).toMatchObject({
    kind: 'wait',
    actorId: assassin,
    reason: 'outOfReach',
  })

  game.attack(thug)
  game.damage()
  game.push(true)
  expect(game.view.events).toContainEqual(expect.objectContaining({ from: 'I5', path: ['I4', 'I3'], forced: true }))
  game.attack(archer)
  game.damage()
  expect(rolls).toEqual([])
  // На G5 Вбивця тепер може реагувати на вихід Шипа, а згодом атакувати Діоніса.
  rolls.push(1, 13, 1, 80, 5, 1)
  game.endTurn()
  walk('I5')
  expect(game.view.events).toContainEqual(
    expect.objectContaining({
      kind: 'strike',
      melee: expect.objectContaining({
        strike: expect.objectContaining({ attackerId: assassin, reaction: true, targetId: dog }),
      }),
    }),
  )
  walk('I4')
  expect(game.bite(thug)).toBeUndefined()
  expect(game.meleeRoll()).toBeUndefined()
  expect(game.meleeRoll()).toBeUndefined()
  game.endTurn()
  expect(game.view.round).toBe(3)
  expect(fighter().hex).toBe('H7')
  const hit = game.view.events.at(-1)
  expect(hit).toMatchObject({
    kind: 'strike',
    melee: { strike: { attackerId: assassin, targetId: hero, reaction: false } },
  })
  expect(rolls).toEqual([])
})

test('поштовх Укусом також зберігає останній видимий гекс', () => {
  const data = loadContent()
  data.spawns[0].hex = 'F7'
  data.spawns[3].hex = 'C5'
  const { game, fighter } = battle([1, 20, 1, 1, 1, 17, 1, 1], data)
  expect(game.face('C5')).toBeUndefined()
  expect(game.bite(assassin)).toBeUndefined()
  game.meleeRoll()
  game.meleeRoll()
  expect(fighter()).toMatchObject({ hex: 'B3', lastSeen: { [hero]: 'F7' } })
  expect(fighter().lastSeen?.[dog]).toBeUndefined()
})

test('до повторного виявлення приховані позиції дають однаковий план пошуку', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  const actor = state.units[assassin]
  actor.hex = 'B3'
  actor.lastSeen = { [hero]: 'F7' }
  for (const hex of ['G7', 'H7', 'H8']) {
    state.units[hero].hex = hex
    expect(canSee(state, actor.hex, hex)).toBe(false)
    const plan = assassinRoute(state, actor)
    expect(plan).toEqual({ targetId: hero, path: ['B4', 'C5', 'D5', 'E5', 'E6', 'F7'] })
  }
})

test('перевіривши порожній гекс, Вбивця витрачає решту руху на видимого Шипа', () => {
  const data = loadContent()
  data.spawns = data.spawns.filter((u) => [hero, dog, assassin].includes(u.instanceId))
  data.spawns[0].hex = 'H8'
  data.spawns[1].hex = 'A4'
  data.spawns[2].hex = 'B3'
  const state = createBattle(data, [20, 1, 17])
  state.units[assassin].lastSeen = { [hero]: 'B2' }
  const next = apply(state, { type: 'endTurn', actorId: hero, attemptId: 1, revision: 0 }).state
  expect(next.units[assassin].lastSeen).toBeUndefined()
  expect(state.units[assassin].lastSeen).toEqual({ [hero]: 'B2' })
  expect(next.units[assassin].movementFt).toBe(20)
  expect(next.melee?.strike.targetId).toBe(dog)
})

test('без спостереження та сліду Вбивця з живим союзником спершу чекає', () => {
  const data = loadContent()
  data.spawns = data.spawns.filter((u) => [hero, assassin, archer].includes(u.instanceId))
  data.spawns[0].hex = 'H8'
  data.spawns[1].hex = 'B3'
  const { game, fighter } = battle([10, 20, 1], data)
  expect(fighter().hex).toBe('B3')
  expect(game.view.events).toEqual([{ kind: 'wait', actorId: assassin, round: 1, reason: 'lostSight', visible: false }])
})

test.each([archer, assassin])('зміщення %s за віз зберігає слід без позначки «Насторожі»', (id) => {
  const data = loadContent()
  data.spawns[0].hex = 'C7'
  data.spawns[0].facing = 4
  data.spawns.find(u => u.instanceId === id)!.hex = 'B4'
  const { game } = battle([20, 1, 1, 1, 1, 17, 1, 1], data)
  expect(game.attack(id)).toBeUndefined()
  expect(game.damage()).toBeUndefined()
  expect(game.push(true)).toBeUndefined()
  const enemy = game.view.participants.find((u) => u.instanceId === id)!
  expect(enemy).toMatchObject({ hex: 'B2', lastSeen: { [hero]: 'C7' }, visibleToHeroes: false })
  expect(enemy.watch).toBeUndefined()
  expect(enemy.reactionAvailable).toBe(true)
})

test('коли рух закінчився за укриттям, слід зберігається до наступного ходу', () => {
  const data = loadContent()
  data.spawns = data.spawns.filter((u) => [hero, assassin].includes(u.instanceId))
  data.spawns[0].hex = 'H7'
  data.spawns[1].hex = 'B3'
  data.profiles.cautious_fighter.speedFt = 5
  const state = createBattle(data, [20, 1])
  state.units[assassin].lastSeen = { [hero]: 'F7' }
  const next = apply(state, { type: 'endTurn', actorId: hero, attemptId: 1, revision: 0 }).state
  expect(next.units[assassin]).toMatchObject({ hex: 'B4', lastSeen: { [hero]: 'F7' } })
  expect(next.events.at(-1)).toMatchObject({ kind: 'wait', actorId: assassin, reason: 'searching' })
})
