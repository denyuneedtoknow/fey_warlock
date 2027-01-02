import { draftOrder, orderError, removeOrder, saveOrder } from '../../src/editor/orders'
import { expect, test } from 'vitest'
import { sources } from '../../src/content'
import { History, newMap, openMap, overlay, paint, place, previewSight, routeStep } from '../../src/editor/model'
import { session } from '../../src/app'

test('на мапі можна змінити ліхтар, зберігши решту будинків і скасувавши зміну', () => {
  const { encounter, content } = openMap(sources.street_ambush)
  const lit = (cells: typeof content.cells) =>
    Object.values(cells)
      .filter((c) => c.decorations.includes('lantern'))
      .map((c) => c.hex)
  expect(lit(content.cells)).toEqual(['B1', 'F1', 'J1', 'A2', 'K2', 'A7', 'L7', 'K8'])
  const history = new History(encounter)
  history.begin()
  paint(history.current, 'B1', 'house')
  paint(history.current, 'C1', 'litHouse')
  paint(history.current, 'C1', 'litHouse')
  expect(history.commit()).toBe(true)
  expect(history.current.map.objects).toEqual(sources.street_ambush.map.objects)
  const saved = openMap(JSON.parse(JSON.stringify(history.current)))
  expect(lit(saved.content.cells)).toEqual(['C1', 'F1', 'J1', 'A2', 'K2', 'A7', 'L7', 'K8'])
  history.step(false)
  expect(history.current).toEqual(sources.street_ambush)
  history.step(true)
  expect(history.current).toEqual(saved.encounter)
})

test('вибір пензля визначає ліхтар незалежно від гекса, заміна будинку видаляє ліхтар', () => {
  const map = newMap()
  place(map, 'K5', 'archer')
  paint(map, 'B1', 'house')
  paint(map, 'A1', 'litHouse')
  const { content } = openMap(map)
  const cells = session(content, () => 10).view.cells
  expect(cells.find((c) => c.hex === 'A1')).toMatchObject({
    terrain: '.',
    object: 'house',
    decorations: ['grass', 'lantern'],
  })
  expect(cells.find((c) => c.hex === 'B1')?.decorations).not.toContain('lantern')
  paint(map, 'A1', 'barrels')
  expect(map.map.decorations.some((d) => d.id === 'lantern')).toBe(false)
  paint(map, 'B1', 'litHouse')
  paint(map, 'B1', 'erase')
  expect(map.map.decorations.some((d) => d.id === 'lantern')).toBe(false)
  const restored = openMap(map).content.cells
  expect(restored.B1.object).toBeUndefined()
  expect(restored.A1.decorations).toEqual(['grass'])
})

test('імпорт відхиляє дубльовані ліхтарі й ліхтарі поза будинками', () => {
  const map = newMap()
  paint(map, 'A1', 'house')
  for (const lamps of [['A1', 'A1'], ['A2'], ['Z9']]) {
    map.map.decorations = lamps.map((hex) => ({ id: 'lantern', hex }))
    expect(() => openMap(map, true)).toThrow(/map\.decorations/)
  }
})

test('локальна чернетка без ворогів зберігається, але ще не готова для бою', () => {
  const map = newMap()
  expect(openMap(map, true).encounter.map.terrain).toEqual(Array(8).fill('............'))
  expect(() => openMap(map)).toThrow()
  place(map, 'K5', 'archer')
  expect(openMap(map).content.id).toBe(map.id)
})

test('один мазок можна скасувати разом зі змінами маршрутів і повторити', () => {
  const history = new History(openMap(sources.street_ambush).encounter)
  history.begin()
  for (const hex of ['F5', 'G5', 'H5', 'I5']) paint(history.current, hex, 'house')
  history.commit()
  expect(history.current.map.objects.filter((o) => o.hex.endsWith('5')).map((o) => o.hex)).toEqual([
    'F5',
    'G5',
    'H5',
  ])
  expect(history.current.enemies[0].openingPath).toBeUndefined()
  expect(history.current.enemies[1].openingPath).toBeDefined()
  history.step(false)
  expect(history.canUndo).toBe(false)
  expect(history.current).toEqual(sources.street_ambush)
  history.step(true)
  expect(history.current.map.objects.filter((o) => o.hex.endsWith('5')).map((o) => o.hex)).toEqual([
    'F5',
    'G5',
    'H5',
  ])
  history.step(false)
  history.begin()
  paint(history.current, 'B5', 'cart')
  expect(history.commit()).toBe(false)
  expect(history.canRedo).toBe(true)
  history.begin()
  paint(history.current, 'D6', 'barrels')
  history.commit()
  expect(history.canRedo).toBe(false)
})

test('герої пересуваються, копії ворогів отримують окремі ходи, бій ізольовано від мапи', () => {
  const map = newMap()
  place(map, 'A5', 'dionys')
  expect(place(map, 'A5', 'archer')).toBeUndefined()
  paint(map, 'G5', 'bales')
  expect(place(map, 'G5', 'thug')).toBeUndefined()
  for (const hex of ['F3', 'F5', 'F7']) place(map, hex, 'thug')
  for (const hex of ['K4', 'K6']) place(map, hex, 'archer')
  const before = structuredClone(map)
  const { content, encounter } = openMap(JSON.parse(JSON.stringify(map)))
  expect(encounter).toEqual(before)
  const app = session(content, (sides) => sides / 2, { waitForStart: true })
  expect(new Set(app.view.order.map((u) => u.actorId)).size).toBe(7)
  app.begin()
  app.endTurn()
  expect(map).toEqual(before)
  expect(encounter).toEqual(before)
  expect(sources.street_ambush.heroes[0].hex).toBe('B5')
})

test('маршрут у наказі перевіряє сусідство, перешкоди і швидкість', () => {
  const map = newMap()
  const unit = place(map, 'K5', 'archer')!
  paint(map, 'K4', 'barrels')
  const { content } = openMap(map)
  const draft = draftOrder(unit)
  draft.action = 'route'
  const pick = (hex: string) => routeStep(content, unit, draft, hex)
  expect(pick('I5')).toBeTruthy()
  expect(pick('K4')).toBeTruthy()
  for (const hex of ['J5', 'I5', 'H5', 'G5', 'F5', 'E5']) expect(pick(hex)).toBeUndefined()
  expect(pick('D5')).toContain('руху')
  pick('I5')
  expect(draft.path).toEqual(['J5', 'I5'])
  expect(unit.orders).toBeUndefined()
  saveOrder(unit, draft)
  expect(paint(map, 'J5', 'house')).toContain('наказ')
  expect(place(map, 'A2', unit.profileId, unit)).toBeUndefined()
  const copy = openMap(JSON.parse(JSON.stringify(map)))
  expect(copy.content.spawns[2].orders).toEqual([{ action: 'route', turn: 1, path: ['J5', 'I5'] }])
  const edit = draftOrder(unit, unit.orders![0])
  routeStep(content, unit, edit, 'K5')
  expect(orderError(unit, edit)).toBeTruthy()
  expect(unit.orders).toEqual(copy.content.spawns[2].orders)
})

test.each([
  { turn: 1, action: 'route', path: [] },
  { turn: 1, action: 'route', path: ['A3'] },
  { turn: 2, action: 'route', path: ['E5', 'H4'] },
  { turn: 2, action: 'route', path: ['F5', 'E5', 'F5'] },
  { turn: 2, action: 'route', path: ['F4', 'F5'] },
  { turn: 2, action: 'route', path: ['F5'], hex: 'F5' },
  { turn: 2, action: 'route', path: ['K5', 'J5', 'I5', 'H5', 'G5', 'F5', 'E5'] },
  { turn: 2, action: 'move', hex: 'F5', path: ['F5'] },
])('не імпортує некоректний маршрут %j', (order) => {
  const map = newMap()
  paint(map, 'F4', 'barrels')
  Object.assign(place(map, 'H5', 'archer')!, { orders: [order] })
  expect(() => openMap(map)).toThrow()
})

test('видимість, звичайний рух і дальність пострілу перевіряються окремо', () => {
  const map = newMap()
  place(map, 'L5', 'archer')
  const hero = map.heroes[0]
  const { content } = openMap(map)
  expect(overlay(content, hero, 'sight').has('L5')).toBe(true)
  expect(overlay(content, hero, 'attack').has('L5')).toBe(false)
  expect(overlay(content, hero, 'attack').has('J5')).toBe(true)
  expect(overlay(content, hero, 'move').has('J5')).toBe(false)
  paint(map, 'D5', 'house')
  for (const layer of ['attack', 'sight'] as const)
    expect(overlay(openMap(map).content, hero, layer).has('J5')).toBe(false)
})

test('пошкоджені та несумісні мапи відхиляються', () => {
  for (const edit of [
    (m: ReturnType<typeof newMap>) => m.map.terrain.pop(),
    (m: ReturnType<typeof newMap>) => m.heroes.pop(),
    (m: ReturnType<typeof newMap>) => {
      m.enemies[0].hex = 'B5'
    },
    (m: ReturnType<typeof newMap>) => {
      m.enemies[0].profileId = 'unknown'
    },
    (m: ReturnType<typeof newMap>) => {
      m.enemies[0].preferredTargetId = 'other'
    },
  ]) {
    const map = newMap()
    place(map, 'F5', 'thug')
    edit(map)
    expect(() => openMap(map)).toThrow()
  }
})

test('накази окремих ворогів зберігаються в JSON та історії, ціль захищена від забудови', () => {
  const history = new History(newMap())
  const unit = place(history.current, 'H5', 'archer')!
  const other = place(history.current, 'I5', 'archer')!
  saveOrder(unit, { turn: 2, action: 'move', hex: 'G7' })
  saveOrder(unit, { turn: 1, action: 'wait' })
  expect(draftOrder(unit).turn).toBe(3)
  expect(orderError(unit, { turn: 1, action: 'watch', hex: 'F5' })).toBeTruthy()
  expect(paint(history.current, 'G7', 'house')).toBeTruthy()
  expect(other.orders).toBeUndefined()
  history.begin()
  saveOrder(unit, { original: 1, turn: 1, action: 'watch', hex: 'F5' })
  history.commit()
  const { content } = openMap(JSON.parse(JSON.stringify(history.current)))
  expect(content.spawns[2].orders).toEqual([
    { turn: 1, action: 'watch', hex: 'F5' },
    { turn: 2, action: 'move', hex: 'G7' },
  ])
  history.step(false)
  expect(history.current.enemies[0].orders?.[0].action).toBe('wait')
  removeOrder(history.current.enemies[0], 1)
  expect(history.current.enemies[0].orders).toHaveLength(1)
})

test.each([
  [{ turn: 0, action: 'wait' }],
  [{ turn: 1, action: 'move' }],
  [{ turn: 1, action: 'move', hex: 'J9' }],
  [{ turn: 1, action: 'watch', hex: 'F5' }],
  [{ turn: 1, action: 'wait', hex: 'F5' }],
  [{ turn: 1, action: 'search', hex: 'F5' }],
  [{ turn: 1, action: 'search', path: ['F5'] }],
  [
    { turn: 1, action: 'wait' },
    { turn: 1, action: 'move', hex: 'G2' },
  ],
])('перевірка імпорту відхиляє хибні накази %j', (...orders) => {
  const map = newMap()
  Object.assign(place(map, 'B4', 'thug')!, { orders })
  expect(() => openMap(map)).toThrow()
})

test.each(['archer', 'cautious_fighter', 'thug'])(
  'наказ пошуку для %s зберігається без гекса і маршруту',
  (profile) => {
    const map = newMap()
    const unit = place(map, 'H5', profile)!
    saveOrder(unit, { turn: 1, action: 'wait' })
    saveOrder(unit, { turn: 2, action: 'move', hex: 'H4' })
    const edit = draftOrder(unit, unit.orders![1])
    edit.action = 'search'
    expect(orderError(unit, edit)).toBeUndefined()
    saveOrder(unit, edit)
    expect(paint(map, 'H4', 'house')).toBeUndefined()
    const { content } = openMap(JSON.parse(JSON.stringify(map)))
    expect(content.spawns[2].orders).toEqual([
      { turn: 1, action: 'wait' },
      { turn: 2, action: 'search' },
    ])
  },
)

test('Шип перекриває єдиний вихід у редакторі та бою, Туманний Крок дістає за нього', () => {
  const map = newMap()
  place(map, 'B5', 'dionys')
  place(map, 'C5', 'shyp')
  place(map, 'L5', 'archer')
  for (const hex of ['A4', 'B4', 'A5', 'A6', 'B6']) paint(map, hex, 'house')
  const { content } = openMap(map)
  expect(overlay(content, map.heroes[0], 'move').size).toBe(0)
  const rolls = [20, 1, 1]
  const game = session(content, () => rolls.shift()!)
  expect(game.view.routes.size).toBe(0)
  expect(game.view.mistyStep?.targets.has('C5')).toBe(false)
  expect(game.planMistyStep('D5')).toBeUndefined()
  expect(game.confirm()).toBeUndefined()
  expect(game.view.active?.hex).toBe('D5')
  expect(game.view.participants.find(u => u.profileId === 'shyp')?.hex).toBe('C5')
})


test('огляд кожної сторони об’єднує її фішки, а за стіною ціль бачить лише один герой', () => {
  const map = newMap()
  place(map, 'H5', 'archer')
  place(map, 'G7', 'thug')
  place(map, 'G6', 'shyp')
  paint(map, 'D5', 'house')
  const { content } = openMap(map)
  const [dionys, shyp] = map.heroes
  const party = previewSight(content, 'heroes')
  expect(previewSight(content, dionys).seen.has('H5')).toBe(false)
  expect(party.spotted.get('H5')?.map((p) => p.instanceId)).toEqual([shyp.instanceId])
  expect(previewSight(content, map.enemies[0]).spotted.has('B5')).toBe(false)
  expect(previewSight(content, 'enemies').spotted.has('B5')).toBe(true)
  expect(previewSight(content, 'enemies').spotted.get('G6')).toHaveLength(2)
})

test('гекс за спиною видно крізь паркан, але Вбивцю впізнає лише повернутий до нього герой', () => {
  const map = newMap()
  place(map, 'G5', 'cautious_fighter')
  paint(map, 'D5', 'fence')
  for (const hero of map.heroes) hero.facing = 3
  const before = openMap(map).content
  const hidden = previewSight(before, 'heroes')
  expect(hidden.seen.has('D5')).toBe(true)
  expect(hidden.seen.get('G5')).toHaveLength(2)
  expect(hidden.spotted.size).toBe(0)
  expect(previewSight(before, 'enemies').spotted.size).toBe(2)
  map.heroes[1].facing = 0
  const after = openMap(map).content
  expect(previewSight(after, 'heroes').spotted.get('G5')?.map((p) => p.profileId)).toEqual(['shyp'])
  expect(previewSight(after, map.heroes[0]).spotted.size).toBe(0)
})
