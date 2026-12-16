import Ajv2020, { type ValidateFunction } from 'ajv/dist/2020.js'
import type { Cell, Content, Profile, Side, Spawn, Terrain } from '../contracts'
import { direction } from '../core/hex'
import encounterSchema from '../../../content/schemas/encounter.schema.json'
import catalogSchema from '../../../content/schemas/item-catalog.schema.json'
import heroSchema from '../../../content/schemas/hero.schema.json'
import enemySchema from '../../../content/schemas/enemy.schema.json'
import street_ambush from '../../../content/encounters/street_ambush.json'
import catalog from '../../../content/items/catalog.json'
import dionys from '../../../content/heroes/dionys.json'
import shyp from '../../../content/heroes/shyp.json'
import thug from '../../../content/enemies/thug.json'
import cautious_fighter from '../../../content/enemies/cautious_fighter.json'
import archer from '../../../content/enemies/archer.json'

const encounterFile = 'encounters/street_ambush.json'
export const sources = {
  street_ambush,
  catalog,
  heroes: { dionys, shyp },
  enemies: { thug, cautious_fighter, archer },
}
const ajv = new Ajv2020()
const validate = {
  encounter: ajv.compile(encounterSchema),
  catalog: ajv.compile(catalogSchema),
  heroes: ajv.compile(heroSchema),
  enemies: ajv.compile(enemySchema),
}

export class ContentError extends Error {
  constructor(
    readonly file: string,
    readonly path: string,
    readonly code: string,
    detail: string,
  ) {
    super(`content/${file} · ${path} — ${detail}`)
    this.name = 'ContentError'
  }
}

function checkFile(file: string, data: { id: string }, validator: ValidateFunction) {
  if (!validator(data)) {
    const error = validator.errors![0]
    const field =
      error.params.missingProperty ??
      error.params.additionalProperty ??
      error.params.unevaluatedProperty ??
      error.propertyName
    const path = (error.instancePath + (field ? '/' + field : ''))
      .replace(/\/(\d+)(?=\/|$)/g, '[$1]')
      .replace(/^\//, '')
      .replaceAll('/', '.')
    const reasons: Record<string, string> = {
      required: 'відсутнє обов’язкове поле',
      additionalProperties: 'невідоме поле',
      unevaluatedProperties: 'зайве поле',
      uniqueItems: 'є повтори',
      pattern: 'хибний формат або невідомий символ',
      enum: 'значення поза переліком дозволених',
      maximum: `дозволено щонайбільше ${error.params.limit}`,
      minimum: `потрібно щонайменше ${error.params.limit}`,
    }
    throw new ContentError(
      file,
      path || '$',
      'schema',
      reasons[error.keyword] ?? 'значення не відповідає схемі',
    )
  }
  if (!file.endsWith('/' + data.id + '.json')) {
    throw new ContentError(file, 'id', 'id_mismatch', 'ключ має збігатися з назвою файлу')
  }
}

type Gear = { name: string; baseAc?: number; acBonus?: number }
type Requirement = { requiresItem?: string }
type SourceProfile = Profile & {
  spellcasting?: Requirement
  actions?: Record<string, Requirement>
  itemActions?: Record<string, Requirement>
  attacks?: (Requirement & { id: string; rangeFt: number; longRangeFt?: number })[]
}

function checkProfile(file: string, profile: SourceProfile, items: Record<string, Gear>) {
  function item(id: string | undefined, path: string) {
    if (id && !Object.hasOwn(items, id)) {
      throw new ContentError(file, path, 'unknown_item', `невідомий предмет ${id}`)
    }
  }

  const { equipped, backpack } = profile.inventory
  for (const [slot, id] of Object.entries(equipped)) item(id, 'inventory.equipped.' + slot)
  for (const id of Object.keys(backpack)) item(id, 'inventory.backpack.' + id)

  // У профілі вже записано підсумковий AC. Звіряємо бонуси, не додаючи їх удруге.
  const gear = Object.values(equipped).map((id) => items[id])
  const base = gear.find((entry) => entry.baseAc !== undefined)?.baseAc
  if (
    base !== undefined &&
    base + gear.reduce((sum, entry) => sum + (entry.acBonus ?? 0), 0) !== profile.ac
  ) {
    throw new ContentError(file, 'ac', 'armor', 'захист не збігається із сумою ефектів спорядження')
  }
  item(profile.spellcasting?.requiresItem, 'spellcasting.requiresItem')
  const blast = profile.actions?.eldritch_blast
  if (
    blast &&
    (profile.spellcasting?.ability !== 'cha' ||
      blast.toHit !== Math.floor((profile.abilities.cha - 10) / 2) + profile.proficiencyBonus)
  ) {
    throw new ContentError(
      file,
      'actions.eldritch_blast.toHit',
      'attack_bonus',
      'Потрібна сума модифікатора Харизми й майстерності',
    )
  }
  for (const group of ['actions', 'itemActions'] as const) {
    for (const [key, action] of Object.entries(profile[group] ?? {})) {
      item(action.requiresItem, `${group}.${key}.requiresItem`)
    }
  }
  const seen = new Set<string>()
  profile.attacks?.forEach((attack, i) => {
    const path = `attacks[${i}]`
    item(attack.requiresItem, path + '.requiresItem')
    if (seen.has(attack.id))
      throw new ContentError(file, path + '.id', 'duplicate_attack', 'повтор ключа атаки')
    seen.add(attack.id)
    if (attack.longRangeFt !== undefined && attack.longRangeFt < attack.rangeFt) {
      throw new ContentError(
        file,
        path + '.longRangeFt',
        'range',
        'гранична дальність менша за звичайну',
      )
    }
  })
}

function readProfiles(data: typeof sources): Content['profiles'] {
  const profiles: Content['profiles'] = {}
  const symbols = new Set<string>()
  for (const side of ['heroes', 'enemies'] as const) {
    for (const [key, profile] of Object.entries(data[side])) {
      const file = `${side}/${key}.json`
      checkFile(file, profile, validate[side])
      if (Object.hasOwn(profiles, key))
        throw new ContentError(file, 'id', 'duplicate_profile', 'повтор ключа профілю')
      if (symbols.has(profile.symbol))
        throw new ContentError(file, 'symbol', 'duplicate_symbol', 'символ уже зайнято')
      checkProfile(file, profile, data.catalog.items)
      symbols.add(profile.symbol)
      profiles[key] = profile
    }
  }
  return profiles
}

function fail(path: string, code: string, detail: string): never {
  throw new ContentError(encounterFile, path, code, detail)
}

function readMap(rows: string[]): Content['cells'] {
  const cells: Content['cells'] = {}
  rows.forEach((row, r) => {
    if (row.length !== rows[0].length) fail(`map.rows[${r}]`, 'width', 'ряди мають різну ширину')
    Array.from(row).forEach((terrain, x) => {
      const hex = String.fromCharCode(65 + x) + (r + 1)
      cells[hex] = { hex, q: x - Math.floor(r / 2), r, terrain: terrain as Terrain }
    })
  })
  return cells
}

function checkSpawns(data: typeof sources, cells: Content['cells'], profiles: Content['profiles']) {
  const encounter = data.street_ambush
  const occupied = new Map<string, string>()
  const ids = new Set<string>()
  const spawns: Spawn[] = []

  function ground(hex: string, path: string): Cell {
    if (!cells[hex]) fail(path, 'bounds', `${hex} за межами карти`)
    if (cells[hex].terrain !== '.') fail(path, 'obstacle', `${hex} заблоковано перешкодою`)
    return cells[hex]
  }

  function addSide(side: Side) {
    encounter[side].forEach((spawn, i) => {
      const path = `${side}[${i}]`
      const { instanceId, profileId, hex } = spawn
      if (!Object.hasOwn(data[side], profileId))
        fail(path + '.profileId', 'profile', `немає профілю ${side}/${profileId}`)
      if (ids.has(instanceId))
        fail(path + '.instanceId', 'duplicate_id', `ключ ${instanceId} вже зайнято`)
      ground(hex, path + '.hex')
      if (occupied.has(hex)) fail(path + '.hex', 'occupied', `${hex} уже займає ${occupied.get(hex)}`)
      ids.add(instanceId)
      occupied.set(hex, instanceId)
      spawns.push({ ...spawn, side })
    })
  }
  addSide('heroes')
  addSide('enemies')

  for (const { profileId } of encounter.heroes) {
    const rescue = profiles[profileId].passives?.rescue
    if (
      rescue &&
      (rescue.targetId === profileId ||
        encounter.heroes.filter((hero) => hero.profileId === rescue.targetId).length !== 1)
    ) {
      throw new ContentError(
        `heroes/${profileId}.json`,
        'passives.rescue.targetId',
        'rescue_target',
        'потрібен рівно один герой для порятунку',
      )
    }
  }
  encounter.enemies.forEach(({ preferredTargetId, openingPath, profileId, hex }, i) => {
    if (preferredTargetId && !encounter.heroes.some((hero) => hero.instanceId === preferredTargetId)) {
      fail(`enemies[${i}].preferredTargetId`, 'target', 'має вказувати на героя цієї зустрічі')
    }
    if (!openingPath) return
    const path = `enemies[${i}].openingPath`
    if (openingPath.length * encounter.map.hexSizeFt > profiles[profileId].speedFt) {
      fail(path, 'budget', 'перевищено запас руху')
    }
    let from = cells[hex]
    openingPath.forEach((step, j) => {
      const field = `${path}[${j}]`
      const to = ground(step, field)
      if (step === hex || direction(from, to) < 0) {
        fail(field, 'step', `недопустимий крок ${from.hex} → ${step}`)
      }
      from = to
    })
  })
  return spawns
}

export function loadContent(source = sources): Content {
  const data = structuredClone(source)
  const { street_ambush: encounter, catalog } = data
  checkFile(encounterFile, encounter, validate.encounter)
  checkFile('items/catalog.json', catalog, validate.catalog)
  const profiles = readProfiles(data)
  const cells = readMap(encounter.map.rows)
  const spawns = checkSpawns(data, cells, profiles)
  return {
    id: encounter.id,
    name: encounter.name,
    hexSizeFt: encounter.map.hexSizeFt,
    cells,
    profiles,
    spawns,
    items: catalog.items,
  }
}
