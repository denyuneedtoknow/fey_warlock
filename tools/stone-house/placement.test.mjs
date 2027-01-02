import assert from 'node:assert/strict'
import test from 'node:test'
import {
  blockedBy,
  buildingLayout,
  buildingPreview,
  cellAt,
  coversToken,
  edgeBuildings,
  placementPreview,
  shedRow,
} from './placement.mjs'

test('Крайні споруди займають тільки перший і останній ряди, кожен сарай блокує один гекс', () => {
  const houses = edgeBuildings()
  const occupied = houses.flatMap(({ footprint }) => footprint)
  assert.deepEqual(occupied, ['A1', 'B1', 'C1', 'D1', 'E1', 'F1', 'J1', 'L1', 'A8', 'B8', 'J8', 'K8', 'L8'])
  for (const house of houses) assert.equal(house.footprint.length, house.width)
})

function grid() {
  const cells = {}
  for (const column of 'ABCDEFGHIJKL') {
    for (let row = 1; row <= 8; row++) {
      const hex = column + row
      cells[hex] = { hex }
    }
  }
  return cells
}

test('Сарай можна притулити до сусіднього, зайняти його гекс не можна', () => {
  const cells = grid()
  const shed = buildingLayout('J1', 1, 1)
  cells.L1.shed = true
  const drag = (target) => buildingPreview(shed, cells.J1, target, cells, [])
  assert.deepEqual(drag(cells.K1).layout.footprint, ['K1'])
  assert.match(drag(cells.L1).reason, /сараєм L1/)
  assert.deepEqual(shed.footprint, ['J1'])
})

test('Кам’яниця переміщується за захоплену секцію й може частково зайняти власні гекси', () => {
  const cells = grid()
  const house = buildingLayout('D1', 3, 2)
  for (const key of house.footprint) cells[key].building = 'D1–F2'
  const drag = (target) => buildingPreview(house, cells.F2, target, cells, [])
  assert.deepEqual(drag(cells.G3).layout.footprint, ['E2', 'F2', 'G2', 'E3', 'F3', 'G3'])
  assert.match(drag(cells.B4).reason, /Поза полем/)
  assert.match(drag(cells.F1).reason, /Поза полем/)
  assert.match(drag(undefined).reason, /Поза полем/)
  cells.G2.blocksMovement = true
  assert.match(drag(cells.G3).reason, /G2.*Перешкода/)
  assert.deepEqual(house.footprint, ['D1', 'E1', 'F1', 'D2', 'E2', 'F2'])
})

test('З першого ряду дах переноситься над фішкою, основа не може зайняти її гекс', () => {
  const cells = grid()
  const units = [{ hex: 'G4' }]
  const house = buildingLayout('A1', 3, 1, true)
  const drag = (target) => buildingPreview(house, cells.B1, target, cells, units)
  assert.match(drag(cells.H4).reason, /G4.*фішка/)
  const next = drag(cells.H5).layout
  assert.deepEqual(next.tiles, ['G4', 'H4', 'I4', 'G5', 'H5', 'I5'])
  assert.deepEqual(next.footprint, ['G5', 'H5', 'I5'])
  assert.deepEqual(buildingPreview(next, cells.G5, cells.A1, cells, units).layout, house)
  assert.match(drag(cells.L8).reason, /Поза полем/)
})

test('Сарай блокує A8, а за його дахом на A7 та між сараями на K1 можна стояти', () => {
  const occupied = new Set(
    edgeBuildings()
      .filter((item) => item.width === 1)
      .flatMap((item) => item.footprint),
  )
  const target = (hex) => placementPreview({ hex, shed: occupied.has(hex) }, [])
  assert.match(target('A8').reason, /сараєм A8/)
  assert.equal(target('A8').landing, undefined)
  assert.equal(target('A7').landing.hex, 'A7')
  assert.equal(target('K1').landing.hex, 'K1')
})

test('У 3 × 1 Шип стає за дахом на F1, але не на F2 під стіною', () => {
  const narrow = buildingLayout('D1', 3, 1)
  const deep = buildingLayout('D1', 3, 2)
  assert.deepEqual(narrow.tiles, deep.tiles)
  assert.deepEqual(deep.footprint, ['D1', 'E1', 'F1', 'D2', 'E2', 'F2'])
  assert.deepEqual(narrow.footprint, ['D2', 'E2', 'F2'])
  assert.deepEqual(buildingLayout('A7', 3, 1).footprint, ['A8', 'B8', 'C8'])
  assert.deepEqual(buildingLayout('K2', 2, 1).footprint, ['K2', 'L2'])
  assert.deepEqual(buildingLayout('B1', 1, 1).footprint, ['B1'])
})

test('Гекс визначається за похилим ребром, а не прямокутником', () => {
  const a = { x: 0, y: 0 }
  const b = { x: 20 * Math.sqrt(3), y: 60 }
  const cells = [a, b]
  assert.equal(cellAt(cells, { x: 28, y: 18 }, 40), a)
  assert.equal(cellAt(cells, { x: 28, y: 30 }, 40), b)
  assert.equal(cellAt(cells, { x: 28, y: -30 }, 40), undefined)
})

test('Перестановка дозволена на вільний гекс та назад на свій', () => {
  const units = [{ hex: 'C6' }, { hex: 'B5' }]
  const check = (cell) => blockedBy(cell, units, units[0])
  assert.equal(check({ hex: 'C6' }), '')
  assert.equal(check({ hex: 'F5' }), '')
  assert.ok(check({ hex: 'B5' }))
  assert.ok(check({ hex: 'C7', blocksMovement: true }))
  assert.ok(check(undefined))
})

test('У 3 × 2 на F1 видно причину блокування, а дах реагує лише на доступний гекс', () => {
  const shyp = { hex: 'E4' }
  const check = (cell) => placementPreview(cell, [shyp, { hex: 'B5' }], shyp)
  const f1 = { hex: 'F1', building: 'D1–F2', blocksMovement: true }
  assert.match(check(f1).reason, /D1–F2/)
  for (const target of [f1, { hex: 'B5' }, { hex: 'C3', blocksMovement: true }, undefined]) {
    assert.equal(check(target).landing, undefined)
  }
  const g1 = { hex: 'G1' }
  assert.equal(check(g1).landing, g1)
  assert.equal(shyp.hex, 'E4')
})

test('Враховується перетин кола фішки з непрозорою частиною даху', () => {
  const roof = { x: 10, y: 50, width: 30, height: 30, data: new Uint8ClampedArray(30 * 30 * 4) }
  const intersects = (x, y) => coversToken(roof, { x, y }, 25)
  assert.equal(intersects(25, 40), false)
  roof.data[(10 * 30 + 15) * 4 + 3] = 255
  assert.ok(intersects(25, 40))
  assert.ok(intersects(40, 40))
  assert.equal(intersects(41, 40), false)
  assert.equal(intersects(25, 34), false)
  assert.equal(intersects(80, 60), false)
})

test('Сарай зберігає позицію та масштаб при стикуванні з одного й обох боків', () => {
  const texture = () => ({
    sourceWidth: 764,
    art: { width: 876, height: 952 },
    roof: { width: 96, height: 47, data: [] },
  })
  const textures = { scale: 0.11, single: texture(), joined: texture() }
  const row = [65, 134, 203].map((x) => ({ anchor: { x, y: 70 } }))
  const [single] = shedRow([row[1]], textures)
  for (const group of [row.slice(0, 2), row.slice(1), row]) {
    const sprites = shedRow(group, textures)
    const middle = sprites[group.indexOf(row[1])]
    assert.deepEqual(middle.bounds, single.bounds)
    assert.equal(middle.previewArt, single.art)
    assert.equal(middle.bounds[0] + (textures.single.sourceWidth * textures.scale) / 2, row[1].anchor.x + 3)
    assert.equal(middle.bounds[2], middle.art.width * textures.scale)
    assert.equal(middle.bounds[3], middle.art.height * textures.scale)
    assert.equal(sprites.at(-1).art, textures.single.art)
    assert.equal(sprites[0].art, textures.joined.art)
    assert.equal(sprites[0].roof.data, textures.joined.roof.data)
  }
})
