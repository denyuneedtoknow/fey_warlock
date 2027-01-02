import { expect, test } from 'vitest'
import { session } from '../../src/app'
import type { EnemyOrder } from '../../src/contracts'
import { apply, prepareBattle, startBattle } from '../../src/core'
import { canSee } from '../../src/core/board/navigation'
import { relocate } from '../../src/core/board/sight'
import { beginSearchTurn, inspect, searchPath } from '../../src/core/enemies/search'
import { thugRoute } from '../../src/core/enemies/thug'
import { newMap, openMap, paint, place } from '../../src/editor/model'

function ambush(profile = 'archer', orders?: EnemyOrder[]) {
  const map = newMap()
  place(map, 'A6', 'shyp')
  const enemy = place(map, 'F1', profile)!
  if (orders) enemy.orders = orders
  for (const hex of ['E1', 'D2', 'F2', 'A3', 'B3', 'C3', 'D3', 'F3', 'G3', 'H3', 'I3', 'J3', 'K3', 'L3'])
    paint(map, hex, 'house')
  return map
}

function play(map: ReturnType<typeof newMap>, speed?: number) {
  const { content } = openMap(map)
  if (speed) content.profiles[map.enemies[0].profileId].speedFt = speed
  const faces = [12, 8, ...map.enemies.map(() => 19)]
  const game = session(content, () => faces.shift() ?? 1)
  const enemy = () => game.view.participants[2]
  const round = () => {
    game.endTurn()
    game.endTurn()
  }
  return { game, enemy, round }
}

test('Стрілець із F1 прикриває D5, за наказом на другий хід виходить на E3 і стріляє', () => {
  const map = ambush('archer', [
    { turn: 1, action: 'watch', hex: 'D5' },
    { turn: 2, action: 'search' },
  ])
  const state = prepareBattle(openMap(map).content, [12, 8, 19])
  for (const hero of map.heroes) expect(canSee(state, 'F1', hero.hex)).toBe(false)
  expect(canSee(state, 'F1', 'D5')).toBe(true)
  const { game, enemy, round } = play(map)
  expect(enemy().watch?.hex).toBe('D5')
  round()
  expect(game.view.events).toMatchObject([
    { kind: 'watch', active: false },
    { kind: 'order', order: { action: 'search' } },
    { kind: 'move', from: 'F1', path: ['E2', 'E3'] },
    { kind: 'search', reason: 'found' },
    { kind: 'strike', melee: { strike: { from: 'E3', ranged: true } } },
  ])
  expect(enemy()).toMatchObject({ movementFt: 20, actionAvailable: false })
  expect(enemy().search).toBeUndefined()
})

test('без наказів третій власний хід запускає пошук, останній ворог починає одразу', () => {
  const map = ambush()
  const partner = place(map, 'K1', 'thug')!
  partner.orders = [1, 2, 3].map((turn) => ({ turn, action: 'wait' }))
  const { game, enemy, round } = play(map)
  expect(enemy().hex).toBe('F1')
  round()
  expect(enemy().hex).toBe('F1')
  round()
  expect(game.view.events).toContainEqual({ kind: 'search', actorId: enemy().instanceId, reason: 'timeout', visible: false })
  expect(enemy().hex).toBe('E3')
  const solo = play(ambush())
  expect(solo.game.view.events[0]).toMatchObject({ kind: 'search', reason: 'alone' })
  expect(solo.enemy().hex).toBe('E3')
})

test('пошук пам’ятає огляд між ходами, новий наказ перериває його', () => {
  const map = ambush('archer', [
    { turn: 1, action: 'search' },
    { turn: 2, action: 'wait' },
  ])
  const { game, enemy, round } = play(map, 5)
  const previous = enemy()
  expect(previous.search?.inspected).toContain('F1')
  expect(previous.hex).toBe('E2')
  round()
  expect(enemy().hex).toBe('E2')
  expect(enemy().search).toBeUndefined()
  expect(previous.search?.inspected).toContain('F1')
  expect(game.view.events).toMatchObject([{ kind: 'order', order: { action: 'wait' } }])
  round()
  expect(enemy().hex).toBe('E3')
})

test('тривалий наказ веде пошук і наступного ходу, без нового наказу й поновлення руху', () => {
  const map = ambush('thug', [{ turn: 1, action: 'search' }])
  place(map, 'K1', 'archer')!.orders = [
    { turn: 1, action: 'wait' },
    { turn: 2, action: 'wait' },
  ]
  const { game, enemy, round } = play(map, 5)
  expect(enemy().hex).toBe('E2')
  expect(enemy().search).toBeDefined()
  round()
  expect(enemy().hex).toBe('E3')
  expect(enemy().search).toBeUndefined()
  expect(game.view.events.filter((e) => e.kind === 'order' && e.actorId === enemy().instanceId)).toHaveLength(
    0,
  )
})

test.each(['archer', 'thug', 'cautious_fighter'])(
  '%s обирає той самий маршрут незалежно від прихованих координат',
  (profile) => {
    const map = ambush(profile)
    const state = prepareBattle(openMap(map).content, [1, 1, 20])
    const actor = state.units[map.enemies[0].instanceId]
    const hero = state.units.dionys_1
    beginSearchTurn(state, actor)
    inspect(state, actor)
    const initial = searchPath(state, actor)
    expect(initial.length).toBeGreaterThan(1)
    for (const hex of ['A5', 'B5', 'K5', initial.at(-1)!]) {
      hero.hex = hex
      expect(canSee(state, actor.hex, hex)).toBe(false)
      expect(searchPath(state, actor)).toEqual(initial)
      if (profile === 'thug') expect(thugRoute(state, actor.instanceId)).toBeUndefined()
    }
  },
)

test('слід важливіший за огляд, а за однакового огляду перемагає коротший шлях', () => {
  const map = ambush()
  const state = prepareBattle(openMap(map).content, [1, 1, 20])
  const actor = state.units.archer_1
  beginSearchTurn(state, actor)
  actor.search!.inspected = Object.keys(state.content.cells).filter((hex) => hex !== 'B5')
  expect(searchPath(state, actor)).toEqual(['E2', 'E3'])
  actor.lastSeen = { dionys_1: 'G1' }
  expect(searchPath(state, actor)).toEqual(['G1'])
})

test('два накази без контакту зараховуються, але третій наказ має пріоритет над пошуком', () => {
  const map = ambush('archer', [
    { turn: 1, action: 'watch', hex: 'D5' },
    { turn: 2, action: 'wait' },
    { turn: 3, action: 'wait' },
  ])
  place(map, 'K1', 'thug')!.orders = [1, 2, 3, 4].map((turn) => ({ turn, action: 'wait' }))
  const { game, enemy, round } = play(map)
  round()
  expect(enemy().turnsWithoutSight).toBe(2)
  round()
  expect(enemy().hex).toBe('F1')
  expect(enemy().search).toBeUndefined()
  round()
  expect(game.view.events).toContainEqual({ kind: 'search', actorId: enemy().instanceId, reason: 'timeout', visible: false })
  expect(enemy().hex).toBe('E3')
})

test('повернення героя в поле зору навіть між ходами обнуляє відлік', () => {
  const map = ambush()
  place(map, 'K1', 'thug')
  const state = prepareBattle(openMap(map).content, [1, 1, 20, 5])
  const actor = state.units.archer_1
  actor.turnsWithoutSight = 2
  relocate(state, state.units.dionys_1, 'D5')
  relocate(state, state.units.dionys_1, 'B5')
  beginSearchTurn(state, actor)
  expect(actor.turnsWithoutSight).toBe(1)
  expect(actor.search).toBeUndefined()
  expect(actor.lastSeen?.dionys_1).toBe('D5')
})

test('після огляду всіх доступних проходів ворог не ходить по колу', () => {
  const map = ambush()
  paint(map, 'E3', 'house')
  const { game, enemy, round } = play(map)
  round()
  expect(game.view.events.at(-1)).toMatchObject({ kind: 'wait', reason: 'searched' })
  const end = enemy().hex
  round()
  expect(game.view.events).toMatchObject([{ kind: 'wait', reason: 'searched' }])
  expect(enemy().hex).toBe(end)
})

test('Головоріз пам’ятає позицію героя, але чекає через втрату видимості', () => {
  const map = ambush('thug')
  place(map, 'K1', 'archer')!.orders = [{ turn: 1, action: 'wait' }]
  const state = prepareBattle(openMap(map).content, [15, 9, 20, 1])
  state.units.thug_1.lastSeen = { dionys_1: 'D5' }
  const first = startBattle(state)
  expect(first.units.thug_1.lastSeen?.dionys_1).toBe('D5')
  expect(first.events).toContainEqual(expect.objectContaining({
    kind: 'wait', actorId: 'thug_1', reason: 'lostSight',
  }))
})

test('Стрілець тримає приціл два ходи, потім перевіряє останній гекс і знімає приціл першим кроком', () => {
  const map = ambush()
  place(map, 'K1', 'thug')!.orders = [1, 2, 3].map((turn) => ({ turn, action: 'wait' }))
  const { content } = openMap(map)
  const state = prepareBattle(content, [15, 9, 20, 1])
  const actor = state.units.archer_1
  actor.lastSeen = { dionys_1: 'D5' }
  actor.watch = { targetId: 'dionys_1', hex: 'D5' }
  const first = startBattle(state)
  expect(first.units.archer_1.watch?.hex).toBe('D5')
  const end = (state: typeof first) =>
    apply(state, {
      type: 'endTurn',
      actorId: state.activeId!,
      revision: state.revision,
      attemptId: state.attemptId,
    }).state
  const second = end(end(first))
  expect(second.units.archer_1.watch?.hex).toBe('D5')
  for (const turn of [first, second]) {
    expect(turn.events).toContainEqual(expect.objectContaining({
      kind: 'wait', actorId: 'archer_1', reason: 'holdWatch', watchHex: 'D5',
    }))
  }
  const third = end(end(second))
  const events = third.events.filter((e) => 'actorId' in e && e.actorId === 'archer_1')
  expect(events.map((e) => e.kind)).toEqual(['search', 'watch', 'move', 'search'])
  expect(events[1]).toMatchObject({ active: false, from: 'F1' })
  expect(third.units.archer_1.watch).toBeUndefined()
  expect(third.melee?.strike.from).toBe('E3')
})

test('останній Вбивця за 1 HP тікає попри наказ шукати', () => {
  const map = ambush('cautious_fighter', [{ turn: 1, action: 'search' }])
  const state = prepareBattle(openMap(map).content, [1, 1, 20])
  state.units.cautious_fighter_1.hp = 1
  const end = startBattle(state)
  expect(end.events).toMatchObject([{ kind: 'escape', hex: 'F1' }])
  expect(end.victory).toBe(true)
})

test('після загибелі союзника пошук починається без двох ходів очікування', () => {
  const map = ambush()
  place(map, 'K1', 'thug')
  const state = prepareBattle(openMap(map).content, [1, 1, 20, 2])
  state.units.thug_1.hp = 0
  const end = startBattle(state)
  expect(end.events[0]).toMatchObject({ kind: 'search', reason: 'alone' })
  expect(end.melee?.strike.from).toBe('E3')
})

test('коли героя вже видно, наказ пошуку не забирає атаку', () => {
  const map = ambush('archer', [{ turn: 1, action: 'search' }])
  place(map, 'D5', 'dionys')
  const { game, enemy } = play(map)
  expect(game.view.events).toMatchObject([
    { kind: 'order' },
    { kind: 'strike', melee: { strike: { from: 'F1' } } },
  ])
  expect(enemy().movementFt).toBe(30)
  expect(enemy().search).toBeUndefined()
})

test('Стрілець з H7 б’є кинджалом Шипа, який перекрив єдиний вихід G6', () => {
  const map = newMap()
  place(map, 'G6', 'shyp')
  place(map, 'H7', 'archer')!.orders = [{ turn: 1, action: 'search' }]
  for (const hex of ['G7', 'I7', 'H6', 'G8', 'H8']) paint(map, hex, 'house')
  const end = startBattle(prepareBattle(openMap(map).content, [1, 1, 20]))
  expect(end.units.archer_1.hex).toBe('H7')
  expect(end.melee?.strike).toMatchObject({ from: 'H7', targetId: 'shyp_1' })
  expect(end.melee?.strike.ranged).toBeFalsy()
})

test('під час пошуку ворог не проходить крізь союзників або прихованого героя', () => {
  const map = ambush('thug', [{ turn: 1, action: 'search' }])
  place(map, 'D4', 'archer')
  place(map, 'C4', 'dionys')
  place(map, 'E3', 'archer')
  const state = prepareBattle(openMap(map).content, [12, 8, 20, 1, 1])
  const actor = state.units.thug_1
  actor.lastSeen = { dionys_1: 'C4' }
  expect(canSee(state, 'E2', 'C4')).toBe(false)
  const end = startBattle(state)
  expect(end.units.thug_1.hex).not.toBe('D4')
  const path = end.events.flatMap(e => e.kind === 'move' && e.actorId === actor.instanceId ? e.path : [])
  for (const hex of ['D4', 'E3', 'C4']) expect(path).not.toContain(hex)
})
