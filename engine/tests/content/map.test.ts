import { expect, test } from 'vitest'
import { loadContent, readEncounter, sources } from '../../src/content'
import { visible } from '../../src/core/board/hex'
import { newMap, openMap, paint, place } from '../../src/editor/model'
import scripted from '../../../content/encounters/scripted_ambush.json'

const originalRows = [
  '######...###',
  '#.........##',
  '..W......TT.',
  '..W.........',
  '............',
  '............',
  '##........##',
  '##...B....##',
]
const scriptedRows = [
  '######...###',
  '#.........##',
  '..WBBT....T.',
  '............',
  '............',
  '.....B......',
  '##...B.#.###',
  '##..#B######',
]
function oldMap(rows = originalRows) {
  return { ...sources.street_ambush, formatVersion: 1, map: { layout: 'odd_r', hexSizeFt: 5, rows } }
}

test('обидві сутички v2 збігаються з міграцією старої геометрії, декору та наказів', () => {
  for (const [current, rows] of [
    [sources.street_ambush, originalRows],
    [scripted, scriptedRows],
  ] as const) {
    const legacy = { ...current, formatVersion: 1, map: oldMap(rows).map }
    const before = JSON.stringify(legacy)
    const result = readEncounter(legacy)
    expect(JSON.stringify(legacy)).toBe(before)
    expect(result.encounter).toEqual(current)
    expect(readEncounter(JSON.parse(JSON.stringify(result.encounter)))).toEqual(result)
  }
})

test('схема приймає накази й необов’язкові поля ворога, але відхиляє зайві та неповні дані', () => {
  const valid = structuredClone(scripted)
  Object.assign(valid.enemies[0], { portraitId: 'assassin_dwarf', preferredTargetId: 'dionys_1' })
  expect(readEncounter(valid).encounter.enemies[0]).toMatchObject({
    portraitId: 'assassin_dwarf',
    preferredTargetId: 'dionys_1',
    orders: [{ turn: 1, action: 'wait' }, { turn: 2, action: 'route', path: ['B2', 'B3'] }],
  })
  const extra = structuredClone(valid)
  Object.assign(extra.enemies[0], { hp: 20 })
  expect(() => readEncounter(extra)).toThrow(/enemies\[0\]\.hp/)
  const missing = structuredClone(valid)
  Reflect.deleteProperty(missing.enemies[0], 'facing')
  expect(() => readEncounter(missing)).toThrow(/enemies\[0\]\.facing/)
  const invalidOrder = structuredClone(valid)
  Object.assign(invalidOrder.enemies[0].orders![0], { hex: 'B2' })
  expect(() => readEncounter(invalidOrder)).toThrow()
})

test('міграція розрізняє автоматичне, вимкнене та ручне освітлення', () => {
  const old = oldMap()
  for (const lamps of [[], ['A1', 'K2']]) {
    const { encounter, content } = readEncounter({ ...old, map: { ...old.map, lamps } })
    expect(encounter.map.decorations.filter((d) => d.id === 'lantern').map((d) => d.hex)).toEqual(lamps)
    expect(content.cells.A1.decorations).toEqual(lamps.length ? ['grass', 'lantern'] : ['grass'])
  }
  expect(() => readEncounter({ ...old, map: { ...old.map, lamps: ['B5'] } })).toThrow(/map\.lamps/)
})

test('на v2 декор задає мапа, а не номер гекса. Заміна об’єкта зберігає траву', () => {
  const map = newMap()
  map.map.decorations = [{ id: 'grass', hex: 'B1' }]
  paint(map, 'B1', 'litHouse')
  paint(map, 'B1', 'cart')
  paint(map, 'B1', 'erase')
  expect(map.map.decorations).toEqual([{ id: 'grass', hex: 'B1' }])
  expect(place(map, 'B1', 'archer')).toBeDefined()
  const { content } = openMap(map)
  expect(content.cells.A1.decorations).toEqual([])
  expect(content.cells.B1).toMatchObject({
    decorations: ['grass'],
    blocksMovement: false,
    blocksSight: false,
  })
})

test('каталог задає блокування руху окремо від видимості', () => {
  const data = structuredClone(sources)
  data.terrainCatalog.objects.cart.blocksSight = false
  const { cells } = loadContent(data)
  expect(cells.C4.blocksMovement).toBe(true)
  expect(visible(cells.B4, cells.D4, cells)).toBe(false)
  expect(visible(cells.B4, cells.E4, cells)).toBe(true)
  data.terrainCatalog.objects.cart.blocksSight = true
  data.terrainCatalog.objects.cart.blocksMovement = false
  const changed = loadContent(data).cells
  expect(changed.C4.blocksMovement).toBe(false)
  expect(visible(changed.B4, changed.D4, changed)).toBe(false)
})

test.each([
  ['objects', 'unknown', 'A4', 'object'],
  ['objects', 'barrels', 'A1', 'occupied'],
  ['objects', 'cart', 'M1', 'bounds'],
  ['decorations', 'unknown', 'A1', 'decoration'],
  ['decorations', 'grass', 'A1', 'duplicate'],
  ['decorations', 'lantern', 'B5', 'requires_object'],
  ['decorations', 'grass', 'A9', 'bounds'],
] as const)('відхиляє %s %s на %s', (layer, id, hex, code) => {
  const data = structuredClone(sources)
  data.street_ambush.map[layer].push({ id, hex })
  expect(() => loadContent(data)).toThrow(expect.objectContaining({ code }))
})

test('розрізняє версії та відхиляє змішані поля і невідомі поверхні', () => {
  const current = sources.street_ambush
  expect(() => readEncounter({ ...current, formatVersion: 1 })).toThrow()
  expect(() => readEncounter({ ...current, formatVersion: 3 })).toThrow()
  expect(() => readEncounter({ ...current, map: { ...current.map, rows: originalRows } })).toThrow()
  expect(() => readEncounter({ ...oldMap(), formatVersion: 2 })).toThrow()
  const bad = structuredClone(current)
  bad.map.terrain[0] = 'W...........'
  expect(() => readEncounter(bad)).toThrow(expect.objectContaining({ code: 'terrain' }))
})
