import { houseLamps, readEncounter, readMap, sources, type Encounter, type Placement } from '../content'
import type { Content, Hex, Terrain } from '../contracts'
import type { DraftOrder } from './orders'
import { prepareBattle } from '../core'
import { direction, distance, visible } from '../core/hex'
import { destinations } from '../core/navigation'

export const width = 12,
  height = 8
export const roster = (map: Encounter): Placement[] => [...map.heroes, ...map.enemies]
export const at = (map: Encounter, hex: Hex) => roster(map).find((p) => p.hex === hex)

export function openMap(value: unknown, draft = false) {
  const result = readEncounter(value, draft)
  const { map, heroes, name } = result.encounter
  if (!name.trim()) throw Error('Вкажіть назву сутички.')
  if (map.rows.length !== height || map.rows[0].length !== width)
    throw Error('Редактор підтримує тільки поле 12 × 8.')
  if (heroes.length !== 2 || !['shyp', 'dionys'].every((id) => heroes.some((p) => p.profileId === id)))
    throw Error('На полі мають бути Діоніс і Шип, по одному кожного.')
  return result
}

export function newMap(): Encounter {
  const map: Encounter = structuredClone(sources.street_ambush)
  map.id = 'custom_' + Date.now()
  map.name = 'Нова сутичка'
  map.map.rows = Array(height).fill('.'.repeat(width))
  map.map.lamps = []
  map.enemies = []
  return map
}

export type TileBrush = Terrain | 'litHouse'

export function paint(map: Encounter, hex: Hex, brush: TileBrush) {
  const lit = brush === 'litHouse'
  const tile = lit ? '#' : brush
  const row = Number(hex.slice(1)) - 1,
    column = hex.charCodeAt(0) - 65
  const line = map.map.rows[row]
  if (at(map, hex) || !line?.[column]) return
  const lamps = houseLamps(map.map)
  if (line[column] === tile && lamps.includes(hex) === lit) return
  if (
    map.enemies.some((e) =>
      e.orders?.some((o) =>
        o.action === 'route' ? o.path.includes(hex) : o.action !== 'wait' && o.hex === hex,
      ),
    )
  )
    return 'Цей гекс є ціллю наказу. Спершу змініть наказ.'
  if (tile === '#' || line[column] === '#')
    map.map.lamps = lit ? [...lamps, hex] : lamps.filter((h) => h !== hex)
  map.map.rows[row] = line.slice(0, column) + tile + line.slice(column + 1)
  for (const p of map.enemies) if (p.openingPath?.includes(hex)) delete p.openingPath
}

export function place(map: Encounter, hex: Hex, profileId: string, moving?: Placement) {
  const cells = readMap(map.map)
  if (at(map, hex) || cells[hex]?.terrain !== '.') return
  const unit: Placement | undefined = moving ?? map.heroes.find((p) => p.profileId === profileId)
  if (unit) {
    const first = unit.orders?.find((o) => o.turn === 1)
    if (first?.action === 'route' && routeStartError(cells, hex, first.path)) return
    unit.hex = hex
    delete unit.openingPath
    return unit
  }
  if (!Object.hasOwn(sources.enemies, profileId)) return
  let n = 1
  const used = new Set(roster(map).map((p) => p.instanceId))
  while (used.has(profileId + '_' + n)) n++
  const enemy: Placement = { instanceId: profileId + '_' + n, profileId, hex, facing: 3 }
  map.enemies.push(enemy)
  return enemy
}

export function routeStartError(cells: Content['cells'], start: Hex, path: Hex[]) {
  if (path.includes(start) || (path.length && direction(cells[start], cells[path[0]]) < 0))
    return 'Перший крок має бути поруч зі стартом. Стартовий гекс у маршрут не входить.'
}

export function routeStep(content: Content, enemy: Placement, draft: DraftOrder, hex: Hex) {
  const { cells, profiles, hexSizeFt } = content
  const path = draft.path ?? []
  const profile = profiles[enemy.profileId]
  const limit = profile.speedFt * (profile.features?.dash?.movementMultiplier ?? 1)
  const from = path.at(-1) ?? (draft.turn === 1 ? enemy.hex : undefined)
  if (hex === enemy.hex && draft.turn === 1) draft.path = []
  else if (path.includes(hex)) draft.path = path.slice(0, path.indexOf(hex) + 1)
  else if (cells[hex]?.terrain !== '.' || (from && direction(cells[from], cells[hex]) < 0))
    return 'Виберіть сусідній прохідний гекс.'
  else if ((path.length + 1) * hexSizeFt > limit) return 'Вичерпано запас руху.'
  else draft.path = [...path, hex]
}

export type Layer = 'sight' | 'move' | 'attack'
export function overlay(content: Content, unit: Placement, layer: Layer) {
  const { cells, profiles, hexSizeFt } = content
  const profile = profiles[unit.profileId]
  const result = new Set<Hex>()
  if (layer === 'move') {
    const state = prepareBattle(
      content,
      content.spawns.map(() => 1),
    )
    const actor = state.units[unit.instanceId]
    for (const { hex, path } of destinations(state, actor)) {
      if (path.length * hexSizeFt > profile.speedFt) break
      if (hex !== unit.hex) result.add(hex)
    }
  } else {
    const weapon = profile.attacks?.find((a) => a.kind === 'ranged')
    const range =
      profile.actions?.eldritch_blast?.rangeFt ??
      weapon?.longRangeFt ??
      weapon?.rangeFt ??
      profile.attacks?.[0]?.rangeFt ??
      profile.actions?.bite?.rangeFt ??
      hexSizeFt
    const origin = cells[unit.hex]
    for (const cell of Object.values(cells)) {
      if (cell.terrain !== '.' || cell === origin) continue
      if (layer === 'attack' && distance(origin, cell) * hexSizeFt > range) continue
      if (visible(origin, cell, cells)) result.add(cell.hex)
    }
  }
  return result
}

// Один рух пензля, незалежно від кількості гексів, створює один запис.
export class History {
  private past: Encounter[] = []
  private future: Encounter[] = []
  private before?: Encounter

  constructor(public current: Encounter) {}
  get canUndo() {
    return !!this.past.length
  }
  get canRedo() {
    return !!this.future.length
  }

  begin() {
    this.before ??= structuredClone(this.current)
  }
  commit() {
    const before = this.before
    this.before = undefined
    if (!before || JSON.stringify(before) === JSON.stringify(this.current)) return false
    this.past.push(before)
    if (this.past.length > 100) this.past.shift()
    this.future = []
    return true
  }
  step(redo: boolean) {
    const next = (redo ? this.future : this.past).pop()
    if (!next) return
    const opposite = redo ? this.past : this.future
    opposite.push(this.current)
    this.current = next
  }
}
