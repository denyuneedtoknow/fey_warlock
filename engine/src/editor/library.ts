import { loadContent, sources, type Encounter } from '../content'
import { openMap } from './model'

// Окремий запис на мапу. Авточернетка й експортовані файли не беруть участі в жеребкуванні.
const prefix = 'fey-warlock.map.v1.'

export function savedMaps(storage: Storage): Encounter[] {
  const maps: Encounter[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith(prefix)) continue
    try {
      const { encounter } = openMap(JSON.parse(storage.getItem(key)!), true)
      if (key === prefix + encounter.id && encounter.id !== sources.street_ambush.id) maps.push(encounter)
    } catch {
      // Пошкоджений запис не заважає відкрити решту мап.
    }
  }
  return maps.sort((a, b) => a.name.localeCompare(b.name, 'uk'))
}

export function saveMap(storage: Storage, map: Encounter, name: string, copy = false) {
  const { encounter } = openMap({ ...map, name: name.trim() }, true)
  const maps = savedMaps(storage)
  if (copy || !maps.some((m) => m.id === encounter.id)) {
    let id = Date.now()
    while (storage.getItem(prefix + 'saved_' + id) !== null) id++
    encounter.id = 'saved_' + id
  }
  if ([sources.street_ambush, ...maps].some((m) => m.id !== encounter.id && m.name === encounter.name))
    throw Error('Така назва вже є. Вкажіть іншу назву для цієї мапи.')
  storage.setItem(prefix + encounter.id, JSON.stringify(encounter))
  return encounter
}

export function deleteMap(storage: Storage, id: string) {
  storage.removeItem(prefix + id)
}

export function randomEncounter(random = Math.random) {
  let maps: Encounter[]
  try {
    maps = savedMaps(localStorage).filter((m) => m.enemies.length > 0)
  } catch {
    // Гра доступна й коли браузер блокує локальне сховище.
    return loadContent()
  }
  if (!maps.length) return loadContent()
  const index = Math.floor(random() * (maps.length + 1))
  return index === 0 ? loadContent() : openMap(maps[index - 1]).content
}
