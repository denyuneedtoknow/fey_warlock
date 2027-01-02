import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import port from '../../../content/encounters/port.json'
import { commitMap, readCatalog } from '../../dev/maps'
import { visible } from '../../src/core/board/hex'
import { prepareBattle } from '../../src/core'
import { canSee, destinations } from '../../src/core/board/navigation'
import { fadedTrees, fenceLinks } from '../../src/ui/port'
import { prepareSave } from '../../src/editor/library'
import { History, moveObject, newMap, openMap, paint, place, previewSight } from '../../src/editor/model'

test('вогнище займає лише G5, змушує обходити його й не затіняє сусідні гекси', () => {
  const map = newMap()
  paint(map, 'G5', 'campfire')
  expect(place(map, 'G5', 'shyp')).toBeUndefined()
  const shyp = place(map, 'F5', 'shyp')!
  place(map, 'I5', 'archer')
  const { content } = openMap(map)
  const { cells } = content
  expect(
    Object.values(cells)
      .filter((c) => c.blocksMovement)
      .map((c) => c.hex),
  ).toEqual(['G5'])
  expect(visible(cells.F5, cells.I5, cells)).toBe(true)
  expect(visible(cells.I5, cells.F5, cells)).toBe(true)
  expect(visible(cells.F5, cells.H5, cells)).toBe(true)
  const state = prepareBattle(content, [20, 12, 1])
  const moves = [...destinations(state, state.units[shyp.instanceId])]
  expect(moves.find((d) => d.hex === 'H5')?.path).toHaveLength(3)
  expect(moves.some((d) => d.path.includes('G5'))).toBe(false)
  moveObject(map, 'G5', 'L8')
  const moved = openMap(map).content.cells
  expect(moved.G5.blocksMovement).toBe(false)
  expect(moved.L8).toMatchObject({ object: 'campfire', blocksMovement: true, blocksSight: false })
})

test('у бою й редакторі за вогнищем видно гекси 1–6, якщо немає інших укриттів', () => {
  const map = newMap()
  const hero = map.heroes.find(p => p.profileId === 'dionys')!
  paint(map, 'D5', 'campfire')
  place(map, 'L5', 'archer')
  function check(hex: string, expected: boolean) {
    const { content } = openMap(map)
    const battle = prepareBattle(content, [20, 12, 1])
    expect(previewSight(content, hero).seen.has(hex)).toBe(expected)
    expect(canSee(battle, 'B5', hex)).toBe(expected)
  }
  check('E5', true)
  check('J5', true)
  check('K5', false)
  check('L5', false)
  paint(map, 'G5', 'fence')
  check('H5', false)
  check('I5', true)
  paint(map, 'G5', 'house')
  check('I5', false)
})

test('Шип може стояти за кронами й пройти вздовж заднього ряду, а стовбури блокують рух та огляд', () => {
  const map = newMap()
  paint(map, 'C3', 'coastal_pine')
  paint(map, 'D3', 'oak')
  place(map, 'L8', 'thug')
  expect(place(map, 'C3', 'shyp')).toBeUndefined()
  expect(place(map, 'D3', 'shyp')).toBeUndefined()
  expect(place(map, 'C2', 'shyp')?.hex).toBe('C2')
  const shyp = place(map, 'B2', 'shyp')!
  const { content } = openMap(map)
  const battle = prepareBattle(
    content,
    content.spawns.map(() => 1),
  )
  const options = [...destinations(battle, battle.units[shyp.instanceId])]
  expect(options.find((d) => d.hex === 'D2')?.path).toEqual(['C2', 'D2'])
  expect(options.some((d) => d.hex === 'C3' || d.hex === 'D3')).toBe(false)
  const { cells } = content
  expect(visible(cells.B2, cells.D2, cells)).toBe(true)
  expect(visible(cells.B3, cells.E3, cells)).toBe(false)
  const crowns = (...hexes: string[]) => fadedTrees(Object.values(cells), new Set(hexes))
  expect(crowns('C2')).toEqual(new Set(['C3', 'D3']))
  expect(crowns('B2')).toEqual(new Set(['C3']))
  expect(crowns('D2')).toEqual(new Set(['D3']))
  expect(crowns('C4', 'D4').size).toBe(0)
  expect(crowns().size).toBe(0)
})

test('порт зберігає один запис на човен, обидва гекси зайняті й дають укриття', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fey-port-'))
  try {
    const map = prepareSave([], openMap(port).encounter, port.name)
    commitMap(dir, { action: 'create', map })
    const saved = readCatalog(dir).maps[0]
    expect(saved.map.objects).toEqual(port.map.objects)
    const { cells } = openMap(saved).content
    for (const hex of ['H6', 'I6']) {
      expect(cells[hex]).toMatchObject({
        object: 'overturned_boat',
        objectAnchor: 'H6',
        blocksMovement: true,
        blocksSight: false,
      })
      expect(place(saved, hex, 'thug')).toBeUndefined()
    }
    paint(saved, 'J6', 'erase') // прибираємо віз за човном
    paint(saved, 'B2', 'erase') // прибираємо бочки перед дубом
    const cleared = openMap(saved).content.cells
    expect(visible(cleared.G6, cleared.J6, cleared)).toBe(false)
    expect(visible(cleared.J6, cleared.G6, cleared)).toBe(false)
    expect(visible(cleared.G6, cleared.K6, cleared)).toBe(true)
    expect(visible(cleared.B2, cleared.D2, cleared)).toBe(false)
    expect(cells.J2.blocksSight).toBe(true)
    expect(cells.F3.blocksSight).toBe(false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('обидві половини можна вибирати, стирати та замінювати. Скасування повертає весь човен', () => {
  const history = new History(newMap())
  const map = history.current
  paint(map, 'K8', 'overturned_boat')
  history.begin()
  expect(moveObject(map, 'L8', 'A1')).toBeUndefined()
  expect(history.commit()).toBe(true)
  expect(map.map.objects).toEqual([{ id: 'overturned_boat', hex: 'A1' }])
  history.step(false)
  expect(history.current.map.objects[0].hex).toBe('K8')
  history.step(true)
  paint(history.current, 'B1', 'oak')
  expect(history.current.map.objects).toEqual([{ id: 'oak', hex: 'B1' }])
  paint(history.current, 'E1', 'overturned_boat')
  paint(history.current, 'F1', 'erase')
  expect(history.current.map.objects).toHaveLength(1)
})

test('перешкода, герой, наказ і межа під другою половиною не змінюють мапу', () => {
  const map = newMap()
  place(map, 'K1', 'thug')!.orders = [{ turn: 2, action: 'route', path: ['G4'] }]
  paint(map, 'D2', 'litHouse')
  paint(map, 'F7', 'overturned_boat')
  const before = structuredClone(map)
  for (const hex of ['C2', 'A5', 'F4', 'L8']) {
    expect(paint(map, hex, 'overturned_boat')).toBeTruthy()
    expect(moveObject(map, 'G7', hex)).toBeTruthy()
    expect(map).toEqual(before)
  }
})

test('імпорт відхиляє вихід за край і накладання незалежно від порядку записів', () => {
  const map = newMap()
  map.map.objects = [{ id: 'overturned_boat', hex: 'L1' }]
  expect(() => openMap(map, true)).toThrow(/M1/)
  map.map.objects = [
    { id: 'overturned_boat', hex: 'A1' },
    { id: 'oak', hex: 'B1' },
  ]
  expect(() => openMap(map, true)).toThrow(/B1/)
  map.map.objects.reverse()
  expect(() => openMap(map, true)).toThrow(/B1/)
  map.map.objects = [{ id: 'overturned_boat', hex: 'A5' }]
  expect(() => openMap(map, true)).toThrow(/B5/)
})

test('пісок зберігається під героями та човном і не змінює прохідність', () => {
  const map = newMap()
  place(map, 'L8', 'thug')
  paint(map, 'D5', 'overturned_boat')
  for (const hex of ['B5', 'C5', 'D5', 'E5']) paint(map, hex, 's')
  const saved = openMap(JSON.parse(JSON.stringify(map)))
  expect(saved.content.cells.B5.terrain).toBe('s')
  expect(saved.content.cells.C5).toMatchObject({ terrain: 's', blocksMovement: false, blocksSight: false })
  expect(saved.content.cells.E5).toMatchObject({ terrain: 's', object: 'overturned_boat', blocksMovement: true })
  paint(map, 'D5', '.')
  expect(openMap(map).content.cells.D5.object).toBe('overturned_boat')
  moveObject(map, 'E5', 'D6')
  expect(openMap(map).content.cells.E5).toMatchObject({ terrain: 's', blocksMovement: false })
})

test('уздовж краю паркан замикає кут без зайвої перекладини та не з’єднується через розрив', () => {
  const map = newMap()
  place(map, 'C3', 'thug')
  for (const hex of ['J1', 'K1', 'L1', 'L3', 'L5']) paint(map, hex, 'fence')
  paint(map, 'L2', 'broken_fence')
  const cells = openMap(map).content.cells
  const links = (hex: string) => fenceLinks(cells[hex], Object.values(cells))
  expect(links('K1')).toMatchObject({ left: true, right: true, slopes: [] })
  expect(links('L2').slopes.map((c) => c.hex)).toEqual(['L1', 'L3'])
  expect(links('L5').slopes).toEqual([])
  expect(cells.L2).toMatchObject({ blocksMovement: true, blocksSight: false })
})

test('на портовій мапі Вбивцю на K2 видно лише з I5 і H7, а сам він не бачить героїв', () => {
  const map = newMap()
  paint(map, 'J2', 'lobster_traps')
  paint(map, 'I3', 'overturned_boat')
  paint(map, 'C3', 'overturned_boat')
  paint(map, 'E3', 'bollard')
  paint(map, 'H5', 'campfire')
  const assassin = place(map, 'K2', 'cautious_fighter')!
  for (const hex of ['C2', 'H4', 'I5']) place(map, hex, 'thug')
  place(map, 'H7', 'archer')
  const { content } = openMap(map)
  const { cells } = content
  const battle = prepareBattle(content, content.spawns.map(() => 1))
  const observers = content.spawns.filter(p => p.hex !== 'K2' && visible(cells[p.hex], cells.K2, cells))
  expect(observers.map(p => p.hex).sort()).toEqual(['H7', 'I5'])
  expect(previewSight(content, 'heroes').seen.has('K2')).toBe(false)
  expect(previewSight(content, assassin).spotted.size).toBe(0)
  expect(battle.units[assassin.instanceId].revealed).toBeUndefined()
  for (const unit of [...map.heroes, ...map.enemies]) {
    const { seen } = previewSight(content, unit)
    for (const cell of Object.values(cells)) {
      expect(seen.has(cell.hex)).toBe(canSee(battle, unit.hex, cell.hex))
    }
  }
})
