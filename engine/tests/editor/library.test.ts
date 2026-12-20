// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest'
import { sources } from '../../src/content'
import { deleteMap, randomEncounter, savedMaps, saveMap } from '../../src/editor/library'
import { newMap, openMap, paint, place } from '../../src/editor/model'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

test('збереження, оновлення й копіювання відокремлені від оригіналу та автозбереження', () => {
  const { encounter } = openMap(sources.street_ambush)
  const saved = saveMap(localStorage, encounter, '  Біля порту ')
  expect(saved.id).not.toBe(encounter.id)
  expect(saved.name).toBe('Біля порту')
  paint(saved, 'F4', 'litHouse')
  saved.enemies[0].orders = [{ turn: 1, action: 'wait' }]
  expect(savedMaps(localStorage)[0].map.rows).toEqual(encounter.map.rows)
  const copy = saveMap(localStorage, saved, 'Засідка', true)
  expect(copy.id).not.toBe(saved.id)
  expect(() => saveMap(localStorage, saved, 'Засідка')).toThrow(/назва/)
  expect(() => saveMap(localStorage, saved, ' ')).toThrow()
  expect(saveMap(localStorage, saved, 'Біля порту')).toEqual(saved)
  expect(savedMaps(localStorage)).toEqual([saved, copy])
  deleteMap(localStorage, saved.id)
  expect(savedMaps(localStorage)).toEqual([copy])
  expect(sources.street_ambush).toEqual(encounter)
})

test('жеребкування включає оригінал та кожну готову мапу з однаковою ймовірністю', () => {
  const map = newMap()
  saveMap(localStorage, map, 'Порожня')
  localStorage.setItem('fey-warlock.editor.v1', JSON.stringify(sources.street_ambush))
  localStorage.setItem('fey-warlock.map.v1.broken', '{')
  expect(randomEncounter(() => 0.99).id).toBe('street_ambush')
  place(map, 'D4', 'thug')!.orders = [{ turn: 1, action: 'wait' }]
  const first = saveMap(localStorage, map, 'А')
  paint(map, 'C2', 'litHouse')
  const second = saveMap(localStorage, map, 'Б')
  expect([0, 0.33, 0.34, 0.66, 0.67, 0.999].map((roll) => randomEncounter(() => roll).id)).toEqual([
    'street_ambush',
    'street_ambush',
    first.id,
    first.id,
    second.id,
    second.id,
  ])
  const content = randomEncounter(() => 0.8)
  expect(content.cells.C2.lamp).toBe(true)
  expect(content.spawns.at(-1)?.orders).toEqual([{ turn: 1, action: 'wait' }])
  deleteMap(localStorage, second.id)
  expect(randomEncounter(() => 0.99).id).toBe(first.id)
})

test('недоступне сховище не заважає запустити гру', () => {
  vi.stubGlobal('localStorage', undefined)
  expect(randomEncounter().id).toBe('street_ambush')
})
