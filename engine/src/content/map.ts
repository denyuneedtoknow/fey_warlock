import type { Content, Hex, MapObjectId } from '../contracts'
import catalog from '../../../content/terrain/catalog.json'
import { ContentError } from './error'

interface Grid {
  layout: string
  hexSizeFt: number
}

export interface LegacyMap extends Grid {
  rows: string[]
  lamps?: Hex[]
}

export interface LayeredMap extends Grid {
  terrain: string[]
  objects: { id: string; hex: Hex }[]
  decorations: { id: string; hex: Hex }[]
}

const oldObjects: Record<string, MapObjectId> = { '#': 'house', W: 'cart', B: 'barrels', T: 'bales' }
const oldLampPositions = [1, 5, 9, 12, 22, 72, 83, 94]

function address(x: number, row: number) {
  return String.fromCharCode(65 + x) + (row + 1)
}

export function emptyMap(width: number, height: number): LayeredMap {
  const decorations: LayeredMap['decorations'] = []
  for (let i = 0; i < width * height; i++) {
    if (i % 7 === 0 || i % 11 === 0)
      decorations.push({ id: 'grass', hex: address(i % width, Math.floor(i / width)) })
  }
  return {
    layout: 'odd_r',
    hexSizeFt: 5,
    terrain: Array(height).fill('.'.repeat(width)),
    objects: [],
    decorations,
  }
}

export function migrateMap({ rows, lamps }: LegacyMap, file: string): LayeredMap {
  const width = rows[0].length
  const map = emptyMap(width, rows.length)
  const houses = new Set<Hex>()
  rows.forEach((row, r) => {
    if (row.length !== width)
      throw new ContentError(file, `map.rows[${r}]`, 'width', 'ряди мають різну ширину')
    Array.from(row).forEach((symbol, x) => {
      if (symbol === '.') return
      const hex = address(x, r)
      map.objects.push({ id: oldObjects[symbol], hex })
      if (symbol === '#') houses.add(hex)
    })
  })
  const lit =
    lamps ??
    oldLampPositions.map((i) => address(i % width, Math.floor(i / width))).filter((hex) => houses.has(hex))
  lit.forEach((hex, i) => {
    if (!houses.has(hex)) throw new ContentError(file, `map.lamps[${i}]`, 'lamp', `на ${hex} немає будинку`)
    map.decorations.push({ id: 'lantern', hex })
  })
  return map
}

function known<T extends object>(group: T, id: string): id is Extract<keyof T, string> {
  return Object.hasOwn(group, id)
}

// У JSON зберігаємо тільки крайній лівий гекс об’єкта.
export function objectHexes(id: string, hex: Hex, types = catalog): Hex[] {
  const item = known(types.objects, id) && types.objects[id]
  const count = item && 'hexes' in item ? item.hexes : 1
  return Array.from({ length: count }, (_, i) => String.fromCharCode(hex.charCodeAt(0) + i) + hex.slice(1))
}

export function readMap(map: LayeredMap, file = 'encounter.json', types = catalog): Content['cells'] {
  const cells: Content['cells'] = {}
  map.terrain.forEach((row, r) => {
    const path = `map.terrain[${r}]`
    if (row.length !== map.terrain[0].length)
      throw new ContentError(file, path, 'width', 'ряди мають різну ширину')
    Array.from(row).forEach((terrain, x) => {
      const hex = address(x, r)
      if (!known(types.terrain, terrain))
        throw new ContentError(file, path, 'terrain', `невідома поверхня ${terrain} на ${hex}`)
      const { blocksMovement, blocksSight } = types.terrain[terrain]
      cells[hex] = { hex, q: x - Math.floor(r / 2), r, terrain, decorations: [], blocksMovement, blocksSight }
    })
  })
  map.objects.forEach(({ id, hex }, i) => {
    const path = `map.objects[${i}]`
    if (!known(types.objects, id))
      throw new ContentError(file, path + '.id', 'object', `невідомий об’єкт ${id}`)
    const footprint = objectHexes(id, hex, types)
    for (const part of footprint) {
      const cell = cells[part]
      if (!cell) throw new ContentError(file, path + '.hex', 'bounds', `${part} за межами мапи`)
      if (cell.object) throw new ContentError(file, path, 'occupied', `на ${part} уже є об’єкт`)
      cell.object = id
      if (footprint.length > 1) cell.objectAnchor = hex
      cell.blocksMovement ||= types.objects[id].blocksMovement
      cell.blocksSight ||= types.objects[id].blocksSight
    }
  })
  map.decorations.forEach(({ id, hex }, i) => {
    const path = `map.decorations[${i}]`
    const cell = cells[hex]
    if (!cell) throw new ContentError(file, path + '.hex', 'bounds', `${hex} за межами мапи`)
    if (!known(types.decorations, id))
      throw new ContentError(file, path + '.id', 'decoration', `невідомий декор ${id}`)
    const item = types.decorations[id]
    if ('requiresObject' in item && item.requiresObject !== cell.object)
      throw new ContentError(
        file,
        path,
        'requires_object',
        `${item.name} на ${hex} потребує об’єкта ${item.requiresObject}`,
      )
    if (cell.decorations.includes(id))
      throw new ContentError(file, path, 'duplicate', `повтор декору ${id} на ${hex}`)
    cell.decorations.push(id)
  })
  return cells
}
