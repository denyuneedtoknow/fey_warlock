import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { newMap, openMap, paint, place } from '../../src/editor/model'

test('поштовх за укриття зберігає приховану шкоду, координати й загибель від шипів тільки в копії QA', () => {
  const map = newMap()
  place(map, 'E1', 'dionys')
  place(map, 'A1', 'shyp')
  place(map, 'E4', 'thug')!.facing = 1
  paint(map, 'H5', 'campfire')
  for (const hex of ['B1', 'A2', 'F3', 'F4', 'E5']) paint(map, hex, 'house')
  const data = openMap(map).content
  const rolls = [20, 2, 10, 18, 10, 11, 4, 4]
  const game = session(data, () => rolls.shift() ?? 1, { waitForStart: true })
  expect(game.qaLog()).toBeUndefined()
  game.begin()
  expect(game.growth('E4')).toBeUndefined()
  game.endTurn()
  game.endTurn()
  expect(game.attack('thug_1')).toBeUndefined()
  expect(game.damage()).toBeUndefined()
  expect(game.qaLog()).toBeUndefined()
  expect(game.push(true)).toBeUndefined()
  expect(game.view.victory).toBe(true)
  const text = game.qaLog()!
  expect(text).toContain('campfires H5\n')
  expect(text).toContain('R1 turn dionys_1@E1')
  expect(text).toContain('thug_1 wait avoidingSpikes')
  expect(text).toContain('R2 turn dionys_1@E1')
  expect(text).toContain('STR 1d20[11]+2(Сила)=13 DC14 fail')
  expect(text).toContain('thug_1 forced E4>F5*')
  expect(text).toContain('hidden thug_1 thorns F5 2d4[4,4]=8 HP=0')
  expect(text).toContain('R2 victory')
  expect(text).toContain('thug_1@F5 HP=0')
  expect(game.qaLog()).toBe(text)
  game.reset()
  expect(game.qaLog()).toBeUndefined()
})

test('перший автоматичний хід, наказ та план не губляться, нова спроба починає власний журнал', () => {
  const map = newMap()
  place(map, 'A8', 'shyp')
  place(map, 'E5', 'thug')!.orders = [{ turn: 1, action: 'wait' }]
  const data = openMap(map).content
  data.profiles.dionys.maxHp = data.profiles.shyp.maxHp = 1
  const initiative = [10, 1, 20]
  const game = session(data, sides => initiative.shift() ?? (sides === 20 ? 20 : 1))
  for (const attempt of [1, 2]) {
    for (let i = 0; i < 12 && !game.view.defeat; i++) game.endTurn()
    expect(game.view.defeat).toBe(true)
    const text = game.qaLog()!
    expect(text).toContain('attempt ' + attempt)
    expect(text).toContain('R1 turn thug_1@E5\nthug_1 order #1 wait')
    expect(text.match(/order #1 wait/g)).toHaveLength(1)
    expect(text).toContain('AI thug_1@E5 pursue')
    expect(text).toContain('thug_1 move')
    expect(text).toContain('1d20[20]')
    expect(text).toContain('rescue')
    expect(text).toContain('defeat')
    if (attempt === 1) {
      initiative.push(10, 1, 20)
      game.reset()
    }
  }
})

test('невдалий Відступ і реакція героя всередині автоходу фіксуються рівно один раз', () => {
  const map = newMap()
  place(map, 'A8', 'shyp')
  place(map, 'C5', 'archer')
  const data = openMap(map).content
  data.profiles.archer.maxHp = 1
  const rolls = [10, 1, 20, 6, 17, 3]
  const game = session(data, () => rolls.shift()!)
  expect(game.qaLog()).toBeUndefined()
  expect(game.meleeRoll()).toBeUndefined()
  expect(game.meleeRoll()).toBeUndefined()
  const text = game.qaLog()!
  expect(text.match(/retreat 1d20\[6\]=6 exposed/g)).toHaveLength(1)
  expect(text.match(/opportunityReaction attack/g)).toHaveLength(1)
  expect(text).toContain('opportunityReaction damage')
  expect(text).not.toContain('archer_1 move')
  expect(text).toContain('R1 victory')
})
