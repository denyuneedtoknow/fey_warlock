import { loadContent, sources, type Encounter } from '../content'
import { openMap } from './model'

export type Catalog = { maps: Encounter[]; errors: string[] }
export type Change =
  | { action: 'create'; map: Encounter }
  | { action: 'update'; map: Encounter; previous: Encounter }
  | { action: 'delete'; previous: Encounter }

export const mapId = /^saved_[0-9]{1,17}$/
const endpoint = '/__fey/maps'
const prefix = 'fey-warlock.map.v1.'

export function availableName(maps: Encounter[], name: string) {
  const names = new Set([sources.street_ambush.name, ...maps.map((m) => m.name)])
  let candidate = name
  for (let i = 2; names.has(candidate); i++) candidate = name + ' (' + i + ')'
  return candidate
}

export function prepareSave(maps: Encounter[], map: Encounter, name: string, copy = false) {
  const { encounter } = openMap({ ...map, name: name.trim() }, true)
  const previous = !copy && maps.find((m) => m.id === map.id)
  if (!previous) {
    let id = Date.now()
    while (maps.some((m) => m.id === 'saved_' + id)) id++
    encounter.id = 'saved_' + id
  }
  if (
    availableName(
      maps.filter((m) => m.id !== encounter.id),
      encounter.name,
    ) !== encounter.name
  )
    throw Error('Така назва вже є. Вкажіть іншу назву для цієї мапи.')
  return encounter
}

export function randomEncounter(maps: Encounter[], random = Math.random) {
  const playable = maps.filter((m) => m.enemies.length > 0)
  if (!playable.length) return loadContent()
  const index = Math.floor(random() * (playable.length + 1))
  return index === 0 ? loadContent() : openMap(playable[index - 1]).content
}

export function parseCatalog(files: string[], read: (file: string) => string): Catalog {
  const maps: Encounter[] = [],
    errors: string[] = []
  for (const file of files) {
    const id = file.slice(0, -5)
    if (!file.endsWith('.json') || !mapId.test(id)) continue
    try {
      const { encounter } = openMap(JSON.parse(read(file)), true)
      if (encounter.id !== id) throw Error('ID не збігається з назвою файлу.')
      maps.push(encounter)
    } catch (error) {
      errors.push(file + ' — ' + String(error))
    }
  }
  return { maps: maps.sort((a, b) => a.name.localeCompare(b.name, 'uk')), errors }
}

async function request(change?: Change): Promise<Catalog> {
  const response = await fetch(endpoint, {
    cache: 'no-store',
    ...(change && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Fey-Editor': '1' },
      body: JSON.stringify(change),
    }),
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Сервер мап недоступний. Перезапустіть Vite.')
  const result = await response.json()
  if (!response.ok) throw Error(result.error || 'Не вдалося змінити файл мапи.')
  return result
}

export async function projectMaps(): Promise<Catalog> {
  if (import.meta.env.DEV) return request()
  const { files } = await import('./bundledMaps')
  return parseCatalog(Object.keys(files), (file) => files[file])
}

export async function changeMap(change: Change) {
  if (import.meta.env.PROD) throw Error('Запис файлів доступний лише через локальний сервер розробки.')
  return request(change)
}

// Переносимо тільки іменовані мапи. Чернетка може містити ще незбережені правки.
export async function migrateMaps(storage: Storage, initial: Catalog, write = changeMap) {
  let catalog = initial
  const errors: string[] = []
  let count = 0
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
  for (const key of keys) {
    if (!key?.startsWith(prefix)) continue
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const { encounter } = openMap(JSON.parse(raw), true)
      if (!mapId.test(encounter.id) || key !== prefix + encounter.id) throw Error('Невідповідний ID.')
      const existing = catalog.maps.find((m) => m.id === encounter.id)
      if (!existing) {
        encounter.name = availableName(catalog.maps, encounter.name)
        catalog = await write({ action: 'create', map: encounter })
      }
      const saved = catalog.maps.find((m) => m.id === encounter.id)
      if (JSON.stringify(saved) !== JSON.stringify(encounter))
        throw Error('Файл з таким ID має інший вміст. Обидві версії збережено.')
      // Не стираємо запис, якщо інша вкладка змінила його, поки тривав запит.
      if (storage.getItem(key) !== raw) throw Error('Запис змінився під час перенесення.')
      storage.removeItem(key)
      count++
    } catch (e) {
      errors.push(key.slice(prefix.length) + ' залишено в браузері. ' + String(e))
    }
  }
  return { ...catalog, errors: [...catalog.errors, ...errors], count }
}

export async function loadLibrary() {
  let catalog: Catalog
  try {
    catalog = await projectMaps()
  } catch (e) {
    return { maps: [], errors: ['Не вдалося відкрити мапи проєкту. ' + String(e)], count: 0 }
  }
  if (import.meta.env.DEV) {
    try {
      return await migrateMaps(localStorage, catalog)
    } catch {
      // Навіть без доступу до localStorage працюють файли проєкту.
      catalog.errors.push('Сховище браузера недоступне. Перенесення старих мап пропущено.')
    }
  }
  return { ...catalog, count: 0 }
}
