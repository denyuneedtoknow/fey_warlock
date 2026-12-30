import { expect, test } from 'vitest'
import ambush from '../../../content/encounters/scripted_ambush.json'
import { session } from '../../src/app'
import type { EnemyOrder } from '../../src/contracts'
import { newMap, openMap, paint, place } from '../../src/editor/model'
import { canSee } from '../../src/core/board/navigation'
import { prepareBattle } from '../../src/core'

function arena(profile: string, hex: string, ...orders: EnemyOrder[]) {
  const map = newMap()
  place(map, hex, profile)!.orders = orders
  return map
}

function play(map: ReturnType<typeof newMap>) {
  const { content } = openMap(map)
  const faces = [12, 8, ...map.enemies.map(() => 19)]
  const game = session(content, () => faces.shift() ?? 1)
  const enemy = () => game.view.participants[2]
  return { game, enemy }
}

test('Вбивця чекає перший хід, виходить з-за воза на другому і завершує атаку сам', () => {
  const map = arena(
    'cautious_fighter',
    'C2',
    { turn: 1, action: 'wait' },
    { turn: 2, action: 'move', hex: 'B3' },
  )
  for (const hex of ['C3', 'D3', 'E3', 'F3']) paint(map, hex, 'barrels')
  const start = prepareBattle(openMap(map).content, [12, 8, 19])
  for (const hero of map.heroes) expect(canSee(start, 'C2', hero.hex)).toBe(false)
  const { game, enemy } = play(map)
  expect(enemy().hex).toBe('C2')
  expect(game.view.events).toMatchObject([{ kind: 'order', order: { action: 'wait' } }])
  game.endTurn()
  game.endTurn()
  expect(game.view.round).toBe(2)
  expect(game.view.events).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ kind: 'move', from: 'C2' }),
      expect.objectContaining({ kind: 'move', from: 'B3' }),
      expect.objectContaining({ kind: 'strike' }),
    ]),
  )
  expect(enemy().movementFt).toBeGreaterThanOrEqual(0)
  game.endTurn()
  game.endTurn()
  expect(game.view.events.some((e) => e.kind === 'order')).toBe(false)
  expect(game.view.events.some((e) => e.kind === 'strike')).toBe(true)
})

test('Стрілець виходить на заданий гекс навіть коли ціль видно раніше, далі стріляє', () => {
  const map = arena('archer', 'K5', { turn: 1, action: 'move', hex: 'G5' })
  const { game, enemy } = play(map)
  expect(enemy()).toMatchObject({ hex: 'G5', movementFt: 10, actionAvailable: false })
  expect(game.view.events.at(-1)).toMatchObject({ kind: 'strike', melee: { strike: { from: 'G5' } } })
})

test('кожен зі Стрільців прикриває гекс і реагує на транзит будь-якого героя один раз', () => {
  const map = arena('archer', 'H5', { turn: 1, action: 'watch', hex: 'C5' })
  place(map, 'H6', 'archer')!.orders = [{ turn: 1, action: 'watch', hex: 'C5' }]
  const { game } = play(map)
  expect(game.view.events.map((e) => e.kind)).toEqual(['watch', 'watch'])
  expect(game.plan('D5')).toBeUndefined()
  expect(game.confirm()).toBeUndefined()
  expect(game.view.events.map((e) => e.kind)).toEqual(['move', 'strike', 'strike', 'move'])
  expect(game.view.active?.hex).toBe('D5')
  for (const u of game.view.participants.slice(2)) {
    expect(u.watch).toBeUndefined()
    expect(u.reactionAvailable).toBe(false)
  }
})

test('приціл спливає на наступному власному ході, після чого повертається ШІ', () => {
  const map = arena('archer', 'H5', { turn: 1, action: 'watch', hex: 'F5' })
  const { game, enemy } = play(map)
  expect(enemy().watch).toEqual({ hex: 'F5' })
  game.endTurn()
  game.endTurn()
  expect(enemy().watch).toBeUndefined()
  expect(game.view.events).toMatchObject([{ kind: 'watch', active: false }, { kind: 'strike' }])
})

test('звичайна втрата видимості не пересуває заданий приціл, промах по Стрільцю скасовує його', () => {
  const map = arena('archer', 'H5', { turn: 1, action: 'watch', hex: 'F5' })
  paint(map, 'C4', 'cart')
  const { game, enemy } = play(map)
  game.plan('B4')
  game.confirm()
  expect(enemy().watch).toEqual({ hex: 'F5' })
  game.plan('B5')
  game.confirm()
  game.attack(enemy().instanceId)
  expect(enemy().watch).toBeUndefined()
})

test.each(['watch', 'move'] as const)('нездійсненний наказ %s повертає керування ШІ', (action) => {
  const map = arena('archer', 'H5', { turn: 1, action, hex: action === 'move' ? 'B5' : 'H5' })
  const { game } = play(map)
  expect(game.view.events).toMatchObject([{ kind: 'order', failed: true }, { kind: 'strike' }])
})

test('Відступ і реакція не повторюють наказ під час відновлення руху', () => {
  const map = arena('archer', 'C5', { turn: 1, action: 'move', hex: 'G5' })
  place(map, 'A8', 'shyp')
  const { game, enemy } = play(map)
  expect(game.view.melee?.strike.reaction).toBe(true)
  expect(game.view.events.filter((e) => e.kind === 'order')).toHaveLength(1)
  game.meleeRoll()
  expect(game.view.events.some((e) => e.kind === 'order')).toBe(false)
  expect(enemy().hex).toBe('G5')
  expect(game.view.events.some((e) => e.kind === 'strike' && !e.melee.strike.reaction)).toBe(true)
})

test('засідка за бочками розділяє накази двох Стрільців і двох Вбивць', () => {
  const { content } = openMap(ambush)
  const state = prepareBattle(content, [12, 8, 20, 19, 18, 3, 1])
  expect(canSee(state, 'G7', 'F5')).toBe(false)
  expect(canSee(state, 'L5', 'F5')).toBe(true)
  const rolls = [12, 8, 20, 19, 18, 3, 1]
  const game = session(content, () => rolls.shift() ?? 1)
  const actor = (id: string) => game.view.participants.find((p) => p.instanceId === id)!
  expect(actor('archer_1').watch?.hex).toBe('F5')
  expect(actor('archer_2').hex).toBe('H5')
  expect(actor('fighter_2').hex).toBe('C2')
  expect(game.view.events).toContainEqual(
    expect.objectContaining({ kind: 'move', actorId: 'archer_2', from: 'G7' }),
  )
  expect(game.view.events.some((e) => e.kind === 'strike' && e.melee.strike.attackerId === 'archer_2')).toBe(
    true,
  )
})

test('на довгому шляху Головоріз не отримує ще один Ривок після наказу', () => {
  const map = arena('thug', 'L5', { turn: 1, action: 'move', hex: 'K5' })
  place(map, 'A1', 'shyp')
  place(map, 'A5', 'dionys')
  const { game, enemy } = play(map)
  const moved = game.view.events.reduce((n, e) => (e.kind === 'move' ? n + e.path.length : n), 0)
  expect(moved).toBe(Math.floor((enemy().profile.speedFt * 1.5) / 5))
  expect(enemy().movementFt).toBeGreaterThanOrEqual(0)
})

test('без наказів обоє за укриттям пояснюють у журналі втрату видимості', () => {
  const { content } = openMap(ambush)
  for (const spawn of content.spawns) delete spawn.orders
  const rolls = [12, 8, 20, 19, 18, 3, 1]
  const game = session(content, () => rolls.shift() ?? 1)
  expect(game.view.events.slice(0, 2)).toMatchObject([
    { kind: 'wait', actorId: 'archer_2', reason: 'lostSight' },
    { kind: 'wait', actorId: 'fighter_2', reason: 'lostSight' },
  ])
})

test('Стрілець на другому ході виконує заданий обхід без скорочень і стріляє', () => {
  const path = ['F5', 'F4', 'E4', 'E5']
  const map = arena('archer', 'G5', { turn: 1, action: 'wait' }, { turn: 2, action: 'route', path })
  const { game, enemy } = play(map)
  expect(enemy().hex).toBe('G5')
  game.endTurn()
  game.endTurn()
  expect(game.view.events).toMatchObject([
    { kind: 'order', order: { turn: 2, action: 'route' } },
    { kind: 'move', from: 'G5', path },
    { kind: 'strike', melee: { strike: { from: 'E5' } } },
  ])
  expect(enemy().movementFt).toBe(10)
})

test('прихований Вбивця виходить за наказом і далі шукає тил сам', () => {
  const map = arena('cautious_fighter', 'C2', { turn: 1, action: 'route', path: ['B2', 'B3'] })
  for (const hex of ['C3', 'D3', 'E3', 'F3']) paint(map, hex, 'barrels')
  const { game } = play(map)
  expect(game.view.events[1]).toMatchObject({ kind: 'move', from: 'C2', path: ['B2', 'B3'] })
  expect(game.view.events[2]).toMatchObject({ kind: 'move', from: 'B3' })
  expect(game.view.events[3]).toMatchObject({ kind: 'strike' })
})

test('перекритий шлях зупиняється перед героєм, далі керування отримує ШІ', () => {
  const map = arena('archer', 'G5', { turn: 1, action: 'route', path: ['F5', 'E5', 'D5'] })
  place(map, 'E5', 'dionys')
  const { game } = play(map)
  expect(game.view.events[0]).toMatchObject({ kind: 'order', failed: true })
  expect(game.view.events[1]).toMatchObject({ kind: 'move', from: 'G5', path: ['F5'] })
  expect(game.view.events[2]).toMatchObject({ kind: 'retreat' })
  expect(game.view.melee?.strike).toMatchObject({ reaction: true, attackerId: 'dionys_1' })
  game.meleeRoll()
  expect(game.view.events.some((e) => e.kind === 'order')).toBe(false)
  expect(game.view.events.some((e) => e.kind === 'strike' && !e.melee.strike.reaction)).toBe(true)
})

test('на пізнішому ході не можна перестрибнути до віддаленого першого кроку', () => {
  const map = arena(
    'archer',
    'H5',
    { turn: 1, action: 'wait' },
    { turn: 2, action: 'route', path: ['B4', 'A4'] },
  )
  const { game, enemy } = play(map)
  game.endTurn()
  game.endTurn()
  expect(game.view.events[0]).toMatchObject({ kind: 'order', failed: true })
  expect(enemy().hex).toBe('H5')
  expect(game.view.events[1]).toMatchObject({ kind: 'strike' })
})

test('маршрут переривається перед союзником, Стрілець може стріляти через нього', () => {
  const map = arena('archer', 'G5', { turn: 1, action: 'route', path: ['F5', 'E5', 'D5'] })
  place(map, 'E5', 'thug')!.orders = [{ turn: 1, action: 'wait' }]
  const { game, enemy } = play(map)
  expect(game.view.events[0]).toMatchObject({ kind: 'order', failed: true })
  expect(game.view.events[1]).toMatchObject({ kind: 'move', from: 'G5', path: ['F5'], costFt: 5 })
  expect(enemy().hex).toBe('F5')
  expect(game.view.events[2]).toMatchObject({ kind: 'strike', melee: { strike: { from: 'F5', ranged: true } } })
})

test('союзник у вузькому проході блокує наказ на вихід і звичайне переслідування', () => {
  const map = arena('thug', 'G5', { turn: 1, action: 'move', hex: 'D5' })
  place(map, 'F5', 'cautious_fighter')!.orders = [{ turn: 1, action: 'wait' }]
  for (const hex of ['F4', 'G4', 'H5', 'G6', 'F6']) paint(map, hex, 'house')
  const { game, enemy } = play(map)
  expect(game.view.events).toContainEqual(expect.objectContaining({
    kind: 'order', actorId: enemy().instanceId, failed: true,
  }))
  expect(enemy()).toMatchObject({ hex: 'G5', movementFt: 30 })
  expect(game.view.events.some(e => e.kind === 'move')).toBe(false)
  expect(game.view.events).toContainEqual(expect.objectContaining({ kind: 'wait', reason: 'noRoute' }))
})
