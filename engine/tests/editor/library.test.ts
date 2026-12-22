// @vitest-environment happy-dom
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { commitMap, readCatalog } from '../../dev/maps'
import { sources } from '../../src/content'
import { migrateMaps, prepareSave, randomEncounter, type Change } from '../../src/editor/library'
import { libraryPanel } from '../../src/editor/libraryPanel'
import { newMap, openMap, paint, place } from '../../src/editor/model'

let directory: string
const catalog = () => readCatalog(directory)
const commit = (change: Change) => commitMap(directory, change)

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'fey-maps-'))
})
afterEach(() => {
  rmSync(directory, { recursive: true, force: true })
  vi.unstubAllGlobals()
  localStorage.clear()
  document.body.replaceChildren()
})

test('збереження, оновлення й копіювання відокремлені від оригіналу та автозбереження', () => {
  const { encounter } = openMap(sources.street_ambush)
  const saved = prepareSave([], encounter, '  Біля порту ')
  expect(saved.id).not.toBe(encounter.id)
  expect(saved.name).toBe('Біля порту')
  commit({ action: 'create', map: saved })
  const [previous] = catalog().maps
  paint(saved, 'F4', 'litHouse')
  saved.enemies[0].orders = [{ turn: 1, action: 'wait' }]
  expect(catalog().maps[0].map.objects).toEqual(encounter.map.objects)
  const copy = prepareSave(catalog().maps, saved, 'Засідка', true)
  expect(copy.id).not.toBe(saved.id)
  commit({ action: 'create', map: copy })
  expect(() => prepareSave(catalog().maps, saved, 'Засідка')).toThrow(/назва/)
  expect(() => prepareSave(catalog().maps, saved, ' ')).toThrow()
  const updated = prepareSave(catalog().maps, saved, 'Біля порту')
  expect(updated).toEqual(saved)
  commit({ action: 'update', map: updated, previous })
  expect(catalog().maps).toEqual([saved, copy])
  expect(() => commit({ action: 'delete', previous })).toThrow(/змінилася/)
  expect(() => commit({ action: 'update', previous, map: updated })).toThrow(/змінилася/)
  commit({ action: 'delete', previous: saved })
  expect(readdirSync(directory)).toEqual([copy.id + '.json'])
  expect(catalog().maps).toEqual([copy])
  expect(sources.street_ambush).toEqual(encounter)
})

test('жеребкування включає оригінал та кожну готову мапу з однаковою ймовірністю', () => {
  const map = newMap()
  const save = (name: string) => {
    const result = prepareSave(catalog().maps, map, name)
    commit({ action: 'create', map: result })
    return result
  }
  save('Порожня')
  localStorage.setItem('fey-warlock.editor.v1', JSON.stringify(sources.street_ambush))
  writeFileSync(join(directory, 'saved_0.json'), '{')
  expect(randomEncounter(catalog().maps, () => 0.99).id).toBe('street_ambush')
  place(map, 'D4', 'thug')!.orders = [{ turn: 1, action: 'wait' }]
  const first = save('А')
  paint(map, 'C2', 'litHouse')
  const second = save('Б')
  const { maps, errors } = catalog()
  expect(errors[0]).toContain('saved_0.json')
  expect([0, 0.33, 0.34, 0.66, 0.67, 0.999].map((roll) => randomEncounter(maps, () => roll).id)).toEqual([
    'street_ambush',
    'street_ambush',
    first.id,
    first.id,
    second.id,
    second.id,
  ])
  const content = randomEncounter(maps, () => 0.8)
  expect(content.cells.C2.decorations).toContain('lantern')
  expect(content.spawns.at(-1)?.orders).toEqual([{ turn: 1, action: 'wait' }])
  commit({ action: 'delete', previous: second })
  expect(randomEncounter(catalog().maps, () => 0.99).id).toBe(first.id)
})

test('недоступне сховище не заважає запустити гру', () => {
  vi.stubGlobal('localStorage', undefined)
  expect(randomEncounter([]).id).toBe('street_ambush')
})

test('перенесення v1 зберігає ID, записує v2, не дублює мапу й не змінює чернетку', async () => {
  const key = 'fey-warlock.map.v1.saved_42'
  const legacy = {
    ...sources.street_ambush,
    id: 'saved_42',
    name: 'За стіною',
    formatVersion: 1,
    map: {
      layout: 'odd_r',
      hexSizeFt: 5,
      rows: ['#...........', ...Array(7).fill('............')],
      lamps: ['A1'],
    },
  }
  const raw = JSON.stringify(legacy)
  localStorage.setItem('fey-warlock.editor.v1', raw)
  localStorage.setItem(key, raw)
  const write = vi.fn(async (change: Change) => commit(change))
  const { count, maps } = await migrateMaps(localStorage, catalog(), write)
  expect(count).toBe(1)
  expect(maps[0]).toMatchObject({ id: 'saved_42', formatVersion: 2 })
  expect(JSON.parse(readFileSync(join(directory, 'saved_42.json'), 'utf8'))).toEqual(maps[0])
  expect(randomEncounter(maps, () => 0.9).cells.A1.decorations).toEqual(['grass', 'lantern'])
  expect(localStorage.getItem(key)).toBeNull()
  expect(localStorage.getItem('fey-warlock.editor.v1')).toBe(raw)
  localStorage.setItem(key, raw)
  await migrateMaps(localStorage, catalog(), write)
  expect(write).toHaveBeenCalledTimes(1)
  expect(localStorage.getItem(key)).toBeNull()
})

test('помилка запису, пошкоджена мапа чи конфлікт ID залишають оригінали цілими', async () => {
  const map = prepareSave([], newMap(), 'Копія')
  const key = 'fey-warlock.map.v1.' + map.id
  const raw = JSON.stringify(map)
  localStorage.setItem(key, raw)
  localStorage.setItem('fey-warlock.map.v1.bad', '{')
  const result = await migrateMaps(localStorage, catalog(), async () => {
    throw Error('error')
  })
  expect(result.errors).toHaveLength(2)
  expect(localStorage.getItem(key)).toBe(raw)
  commit({ action: 'create', map: { ...map, name: 'Інша' } })
  const conflict = await migrateMaps(localStorage, catalog(), async (change) => commit(change))
  expect(conflict.errors).toHaveLength(2)
  expect(localStorage.getItem(key)).toBe(raw)
  expect(catalog().maps[0].name).toBe('Інша')
})

test('сервер перевіряє дані, захищені імена та межі каталогу', () => {
  const map = prepareSave([], newMap(), 'Файл')
  for (const id of ['street_ambush', 'scripted_ambush', '../saved_1', 'saved_1/other', 'other']) {
    expect(() => commit({ action: 'create', map: { ...map, id } })).toThrow()
    expect(() => commit({ action: 'delete', previous: { ...map, id } })).toThrow()
  }
  expect(() => commit({ action: 'create', map: { ...map, heroes: [] } })).toThrow()
  expect(readdirSync(directory)).toEqual([])
  commit({ action: 'create', map })
  expect(() => commit({ action: 'create', map })).toThrow(/існує/)
  expect(() => commit({ action: 'create', map: { ...map, id: 'saved_99' } })).toThrow(/назва/)
})

test('панель зберігає файл, відкриває незалежну копію й запитує підтвердження видалення', async () => {
  vi.stubGlobal('fetch', async (_path: string, options: RequestInit) => {
    const result = options.body ? commit(JSON.parse(String(options.body))) : catalog()
    return new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } })
  })
  const dialog = document.createElement('dialog')
  document.body.append(dialog)
  const saved = vi.fn(),
    open = vi.fn()
  const panel = libraryPanel(dialog, open, saved)
  await panel.save(newMap())
  dialog.querySelector('form')!.requestSubmit()
  await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
  expect(catalog().maps).toHaveLength(1)
  await panel.list()
  dialog.querySelector<HTMLButtonElement>('.ed-saved button')!.click()
  const selected = open.mock.calls[0][0]
  expect(selected).toEqual(catalog().maps[0])
  place(selected, 'D4', 'archer')!.orders = [{ turn: 2, action: 'search' }]
  await panel.save(selected)
  dialog.querySelector('form')!.requestSubmit()
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(2))
  expect(catalog().maps).toEqual([selected])
  await panel.save(selected)
  dialog.querySelector('input')!.value = 'Друга засідка'
  dialog.querySelector<HTMLButtonElement>('button[value=copy]')!.click()
  await vi.waitFor(() => expect(saved).toHaveBeenCalledTimes(3))
  expect(catalog().maps).toHaveLength(2)
  expect(saved.mock.calls[2][0].id).not.toBe(selected.id)
  await panel.list()
  dialog.querySelector<HTMLButtonElement>('.ed-saved button:last-child')!.click()
  expect(dialog.textContent).toContain('видалено з диска')
  expect(catalog().maps).toHaveLength(2)
  dialog.querySelector<HTMLButtonElement>('.actions button:last-child')!.click()
  await vi.waitFor(() => expect(catalog().maps).toEqual([selected]))
})
