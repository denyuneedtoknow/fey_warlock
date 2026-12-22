import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { apply, createBattle, preview } from '../../src/core'
import { strikeInfo } from '../../src/core/combat/melee'
import { distance } from '../../src/core/board/hex'
import type { Battle, Content } from '../../src/contracts'

const hero = 'dionys_1',
  dog = 'shyp_1',
  archer = 'archer_1'

function arena(...ids: string[]) {
  const data = loadContent()
  data.spawns = data.spawns.filter((s) => ids.includes(s.instanceId))
  return data
}

function watchingFromH5(...ids: string[]) {
  const data = arena(...ids)
  data.spawns.find((u) => u.instanceId === archer)!.hex = 'H5'
  return data
}

function play(data: Content, rolls: number[]) {
  const game = session(data, (sides) => {
    const face = rolls.shift()
    if (!face || face > sides) throw Error('Неочікуваний кидок d' + sides)
    return face
  })
  const unit = (id: string) => game.view.participants.find((u) => u.instanceId === id)!
  const move = (hex: string) => {
    expect(game.plan(hex)).toBeUndefined()
    expect(game.confirm()).toBeUndefined()
  }
  return { game, unit, move }
}

test('Стрілець може відкрити бій, стріляє з місця перш за все по Діонісу', () => {
  const { game, unit } = play(watchingFromH5(hero, dog, archer), [18, 1, 20, 9, 4])
  expect(game.view.active?.instanceId).toBe(hero)
  expect(unit(archer)).toMatchObject({ hex: 'H5', actionAvailable: false, reactionAvailable: true })
  expect(unit(hero).hp).toBe(31)
  expect(game.view.events[0]).toMatchObject({
    kind: 'strike',
    melee: { strike: { ranged: true, name: 'Лук', reaction: false } },
    roll: { total: 14 },
  })
})

test('Насторожі зберігає B5 через раунд попри видимого Шипа й перериває транзит навіть із Відходом', () => {
  const data = watchingFromH5(hero, dog, archer)
  data.spawns[1].hex = 'F5'
  const { game, unit, move } = play(data, [20, 10, 1, 1])
  move('B4')
  expect(unit(archer).watch).toEqual({ targetId: hero, hex: 'B5' })
  game.endTurn()
  game.endTurn()
  expect(game.view.round).toBe(2)
  expect(unit(archer).watch?.hex).toBe('B5')
  expect(game.view.events.some((e) => e.kind === 'strike')).toBe(false)
  game.disengage()
  move('A6')
  expect(game.view.events.map((e) => e.kind)).toEqual(['move', 'strike', 'move'])
  expect(game.view.events[1]).toMatchObject({
    melee: { strike: { targetId: hero, to: 'B5', ranged: true, reaction: true } },
    roll: { hit: 'miss' },
  })
  expect(unit(hero).hex).toBe('A6')
  expect(unit(archer).watch).toBeUndefined()
  expect(unit(archer).reactionAvailable).toBe(false)
  move('B4')
  expect(unit(archer).watch).toBeUndefined()
})

test('інші учасники не зривають приціл транзитом, прихований рух не пересуває позначку', () => {
  const { game, unit, move } = play(watchingFromH5(hero, dog, archer), [20, 11, 1])
  move('B4')
  move('B3')
  expect(unit(archer).watch?.hex).toBe('B5')
  game.endTurn()
  move('B5')
  expect(unit(archer).watch).toEqual({ targetId: hero, hex: 'B5' })
  expect(unit(archer).reactionAvailable).toBe(true)
})

test('смертельний постріл Насторожі зупиняє рух саме на позначці', () => {
  const data = watchingFromH5(hero, archer)
  data.profiles.dionys.maxHp = 2
  const { game, unit, move } = play(data, [20, 1, 17, 4])
  move('B4')
  move('A6')
  expect(unit(hero)).toMatchObject({ hex: 'B5', hp: 0 })
  expect(game.view.defeat).toBe(true)
})

test('наведення не збиває приціл, підтверджений промах Потойбічним Пострілом збиває', () => {
  const data = watchingFromH5(hero, dog, archer)
  data.spawns[0].hex = 'D5'
  data.spawns[1].hex = 'B5'
  const { game, unit, move } = play(data, [10, 20, 1, 1])
  move('B4')
  game.endTurn()
  expect(game.view.blast?.shots.has(archer)).toBe(true)
  expect(unit(archer).watch?.targetId).toBe(dog)
  game.attack(archer)
  expect(game.view.lastRoll?.hit).toBe('miss')
  expect(unit(archer).watch).toBeUndefined()
  expect(unit(archer).reactionAvailable).toBe(true)
})

test.each(Array.from({ length: 20 }, (_, i) => i + 1))(
  'Відступ на %i, перевірка перед виходом, після руху один постріл без перешкоди',
  (face) => {
    const data = arena(dog, archer)
    data.spawns[0].hex = 'K5'
    const { game, unit } = play(data, [1, 20, face, ...(face < 11 ? [1] : []), 1])
    expect(game.view.events[0]).toMatchObject({
      kind: 'retreat',
      success: face >= 11,
      roll: { total: face },
    })
    if (face < 11) {
      expect(game.view.melee?.strike).toMatchObject({ attackerId: dog, to: 'L5', reaction: true })
      expect(unit(archer).hex).toBe('L5')
      expect(unit(dog).reactionAvailable).toBe(false)
      game.meleeRoll()
    }
    expect(unit(dog).reactionAvailable).toBe(true)
    expect(unit(archer).hex).toBe('L6')
    expect(distance(data.cells.K5, data.cells[unit(archer).hex])).toBe(2)
    expect(game.view.events.at(-1)).toMatchObject({
      kind: 'strike',
      melee: { strike: { ranged: true } },
      roll: { mode: 'normal' },
    })
  },
)

test('критичний Укус при виході змушує Стрільця підвестися до кроку й оплатити рух', () => {
  const data = arena(dog, archer)
  data.spawns[0].hex = 'K5'
  const { game, unit } = play(data, [1, 20, 10, 20, 2, 2, 1])
  game.meleeRoll()
  game.meleeRoll()
  expect(game.view.events.map(e => e.kind)).toEqual(['strike', 'stand', 'move', 'strike'])
  expect(game.view.events[0]).toMatchObject({ knockedDown: true })
  expect(unit(archer)).toMatchObject({ hex: 'L6', prone: false, movementFt: 10 })
})

test('смертельний удар кинджала до кроку скасовує Відступ і постріл', () => {
  const data = arena(hero, archer)
  data.spawns[0].hex = 'K5'
  data.profiles.archer.maxHp = 1
  const { game, unit } = play(data, [1, 20, 10, 18, 1])
  game.meleeRoll()
  game.meleeRoll()
  expect(unit(archer)).toMatchObject({ hex: 'L5', hp: 0 })
  expect(game.view.victory).toBe(true)
})

test('без шляху для Відступу використовує кинджал, без кинджала стріляє з перешкодою', () => {
  const data = arena(hero, archer)
  data.spawns[0].hex = 'K5'
  data.profiles.archer.speedFt = 0
  const stab = play(data, [1, 20, 9, 3])
  expect(stab.game.view.events[0]).toMatchObject({ melee: { strike: { name: 'Кинджал' } } })
  expect(stab.unit(hero).hp).toBe(32)
  delete data.profiles.archer.inventory.equipped.offhand
  const bow = play(data, [1, 20, 20, 1])
  expect(bow.game.view.events[0]).toMatchObject({
    melee: { strike: { name: 'Лук' } },
    roll: { mode: 'disadvantage', hit: 'miss' },
  })
})

test('без лука немає дальніх атак і позначки', () => {
  const data = watchingFromH5(hero, archer)
  delete data.profiles.archer.inventory.equipped.weapon
  const { game, unit, move } = play(data, [20, 1])
  move('B4')
  expect(unit(archer).watch).toBeUndefined()
  game.endTurn()
  expect(game.view.events[0]).toMatchObject({ kind: 'search', reason: 'alone' })
  expect(game.view.events.some((event) => event.kind === 'strike' || event.kind === 'watch')).toBe(false)
  expect(game.view.events.at(-1)?.kind).toBe('wait')
})

test('Лють від загибелі одного із двох союзників триває два ходи, штрафи не складаються', () => {
  const data = loadContent()
  data.spawns[4].hex = 'H5'
  const { game, unit } = play(data, [20, 1, 1, 1, 10, 20, 10, 10, 20, 10, 10, 9, 10, 3, 1, 1, 1])
  game.attack('thug_1')
  game.damage()
  expect(unit(archer).rageTurns).toBe(2)
  game.attack('fighter_1')
  game.damage()
  for (const turns of [1, 0, 0]) {
    game.endTurn()
    expect(unit(archer).rageTurns).toBe(turns)
    if (turns === 1) {
      expect(game.view.events[0]).toMatchObject({
        roll: { mode: 'disadvantage', kept: 9, total: 13, hit: 'miss' },
      })
    }
    game.endTurn()
  }
})

test('на двох гексах у люті +4 і 1d6+5, далі й за сусідства рівно два d20', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  state.units[archer].rageTurns = 2
  state.units[hero].hex = 'J5'
  const shot = () => strikeInfo(state, archer, hero, true, { ranged: true })!
  expect(shot().attack.count).toBe(1)
  expect(shot().attack.bonuses.reduce((n, b) => n + b.value, 0)).toBe(4)
  expect(shot().damage.bonuses.reduce((n, b) => n + b.value, 0)).toBe(5)
  state.units[hero].hex = 'I6'
  expect(shot().attack.mode).toBe('disadvantage')
  state.units[dog].hex = 'K5'
  expect(shot().attack.count).toBe(2)
})

test('провокація змушує Стрільця відійти та обрати Шипа', () => {
  const data = arena(hero, dog, archer)
  data.spawns[1].hex = 'K5'
  const { game } = play(data, [1, 20, 10, 11, 1])
  game.distract(archer)
  game.endTurn()
  expect(game.view.events.at(-1)).toMatchObject({
    kind: 'strike',
    melee: { strike: { targetId: dog, ranged: true } },
  })
})

test('очікування перевірки Відступу блокує сторонні команди й некоректні грані', () => {
  const data = arena(hero, archer)
  data.spawns[0].hex = 'K5'
  const state: Battle = createBattle(data, [1, 20])
  const check = { type: 'retreatRoll' as const, actorId: archer, attemptId: 1, revision: 0, face: 11 }
  expect(preview(state, { ...check, face: 21 }).ok).toBe(false)
  expect(preview(state, { ...check, actorId: hero }).ok).toBe(false)
  expect(preview(state, { ...check, type: 'endTurn', actorId: hero }).ok).toBe(false)
  expect(apply(state, check).state.melee?.strike.ranged).toBe(true)
  expect(state.units[archer].hex).toBe('L5')
})

test('один невдалий Відступ дає реакцію обом сусідам, після промахів рух триває', () => {
  const data = arena(hero, dog, archer)
  data.spawns[0].hex = 'K5'
  data.spawns[1].hex = 'K4'
  const { game, unit } = play(data, [10, 1, 20, 10, 1, 1, 1])
  expect(game.view.melee?.strike.attackerId).toBe(hero)
  game.meleeRoll()
  expect(game.view.melee?.strike.attackerId).toBe(dog)
  game.meleeRoll()
  expect(game.view.events.at(-1)).toMatchObject({
    kind: 'strike',
    melee: { strike: { ranged: true, targetId: hero } },
  })
  expect(unit(archer).hex).not.toBe('L5')
})

test('рух під час Відступу знімає позначку, Стрілець бачить лише Шипа', () => {
  const data = watchingFromH5(hero, dog, archer)
  data.spawns[1].hex = 'G5'
  const { game, unit, move } = play(data, [20, 1, 10, 11, 1])
  move('B4')
  expect(unit(archer).watch?.hex).toBe('B5')
  game.endTurn()
  expect(unit(archer).watch).toBeUndefined()
  expect(game.view.events.at(-1)).toMatchObject({ melee: { strike: { targetId: dog, ranged: true } } })
})

test('удар кинджалом витрачає спільну з Насторожі реакцію', () => {
  const data = watchingFromH5(hero, dog, archer)
  data.spawns[1].hex = 'G5'
  const { game, unit, move } = play(data, [20, 10, 1, 1])
  move('B4')
  game.endTurn()
  move('F5')
  expect(game.view.events[0]).toMatchObject({ kind: 'watch', active: false })
  expect(game.view.events[1]).toMatchObject({ melee: { strike: { reaction: true, name: 'Кинджал' } } })
  expect(unit(archer)).toMatchObject({ reactionAvailable: false, watch: undefined })
})

test('на 6 гексах лук стріляє звичайно, на 7–8 з перешкодою, далі недоступний', () => {
  const state = createBattle(arena(hero, archer), [20, 1])
  const shot = () => strikeInfo(state, archer, hero, true, { ranged: true })
  state.units[archer].hex = 'H5'
  expect(shot()?.attack).toMatchObject({ count: 1, mode: 'normal' })
  for (const hex of ['I5', 'J5']) {
    state.units[archer].hex = hex
    expect(shot()?.attack).toMatchObject({ count: 2, mode: 'disadvantage' })
  }
  state.units[archer].hex = 'K5'
  expect(shot()).toBeUndefined()
  const outOfRange = apply(state, {
    type: 'move',
    actorId: hero,
    attemptId: 1,
    revision: 0,
    path: ['B4'],
  })
  expect(outOfRange.ok).toBe(true)
  expect(outOfRange.state.units[archer].watch).toBeUndefined()
  state.units[archer].hex = 'J5'
  const watch = apply(state, {
    type: 'move',
    actorId: hero,
    attemptId: 1,
    revision: 0,
    path: ['B4'],
  }).state
  expect(watch.units[archer].watch?.hex).toBe('B5')
  const returned = apply(watch, {
    type: 'move',
    actorId: hero,
    attemptId: 1,
    revision: 1,
    path: ['B5'],
  }).state
  expect(returned.melee?.strike.attack.mode).toBe('disadvantage')
})
