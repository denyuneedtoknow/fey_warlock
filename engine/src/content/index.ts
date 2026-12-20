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
export type Placement = Omit<Spawn, 'side'>
export type Encounter = Omit<typeof street_ambush, '$schema' | 'enemies'> & {
  $schema?: string
  map: { lamps?: string[] }
  enemies: Placement[]
}

const ajv = new Ajv2020()
// Порожній список ворогів допустимий лише в локальній чернетці редактора.
const draftSchema = structuredClone(encounterSchema)
draftSchema.properties.enemies.minItems = 0
const validate = {
  draft: ajv.compile(draftSchema),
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

function checkSchema(file: string, data: unknown, validator: ValidateFunction) {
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
}

function checkFile(file: string, data: { id: string }, validator: ValidateFunction) {
  checkSchema(file, data, validator)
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
      throw new ContentError(file, path + '.longRangeFt', 'range', 'гранична дальність менша за звичайну')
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

export function houseLamps({ rows, lamps }: Encounter['map']): string[] {
  if (lamps) return lamps
  // Мапи до появи вибору ліхтарів мали фіксовані позиції за індексом гекса.
  const width = rows[0].length
  return [1, 5, 9, 12, 22, 72, 83, 94]
    .filter((i) => rows[Math.floor(i / width)]?.[i % width] === '#')
    .map((i) => String.fromCharCode(65 + (i % width)) + (Math.floor(i / width) + 1))
}

export function readMap(map: Encounter['map'], file = encounterFile): Content['cells'] {
  const { rows } = map
  const cells: Content['cells'] = {}
  rows.forEach((row, r) => {
    if (row.length !== rows[0].length)
      throw new ContentError(file, `map.rows[${r}]`, 'width', 'ряди мають різну ширину')
    Array.from(row).forEach((terrain, x) => {
      const hex = String.fromCharCode(65 + x) + (r + 1)
      cells[hex] = { hex, q: x - Math.floor(r / 2), r, terrain: terrain as Terrain }
    })
  })
  houseLamps(map).forEach((hex, i) => {
    if (cells[hex]?.terrain !== '#')
      throw new ContentError(file, `map.lamps[${i}]`, 'lamp', `на ${hex} немає будинку`)
    cells[hex].lamp = true
  })
  return cells
}

function checkSpawns(
  file: string,
  encounter: Encounter,
  data: typeof sources,
  cells: Content['cells'],
  profiles: Content['profiles'],
) {
  function fail(path: string, code: string, detail: string): never {
    throw new ContentError(file, path, code, detail)
  }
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
      if (ids.has(instanceId)) fail(path + '.instanceId', 'duplicate_id', `ключ ${instanceId} вже зайнято`)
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
  encounter.enemies.forEach(({ preferredTargetId, openingPath, orders, profileId, hex }, i) => {
    if (preferredTargetId && !encounter.heroes.some((hero) => hero.instanceId === preferredTargetId)) {
      fail(`enemies[${i}].preferredTargetId`, 'target', 'має вказувати на героя цієї зустрічі')
    }
    function checkPath(path: string[], field: string, start: string | undefined, budget: number) {
      if (path.length * encounter.map.hexSizeFt > budget) fail(field, 'budget', 'перевищено запас руху')
      let from = start
      path.forEach((step, index) => {
        const key = `${field}[${index}]`
        const to = ground(step, key)
        if (from && (step === start || direction(cells[from], to) < 0))
          fail(key, 'step', `недопустимий крок ${from} → ${step}`)
        from = step
      })
    }
    const profile = profiles[profileId]
    const turns = new Set<number>()
    orders?.forEach((order, j) => {
      const field = `enemies[${i}].orders[${j}]`
      if (turns.has(order.turn)) fail(field, 'duplicate_turn', 'на цей хід уже є наказ')
      turns.add(order.turn)
      if (order.action === 'watch' && profileId !== 'archer')
        fail(field, 'watch', 'прицілюватися може лише Стрілець')
      if (order.action === 'route') {
        const budget = profile.speedFt * (profile.features?.dash?.movementMultiplier ?? 1)
        // Лише до першого ходу точно відома стартова позиція.
        checkPath(order.path, field + '.path', order.turn === 1 ? hex : undefined, budget)
      } else if (order.action !== 'wait') ground(order.hex, field + '.hex')
    })
    if (openingPath) checkPath(openingPath, `enemies[${i}].openingPath`, hex, profile.speedFt)
  })
  return spawns
}

export function loadContent(source = sources): Content {
  const data = structuredClone(source)
  checkFile(encounterFile, data.street_ambush, validate.encounter)
  return assemble(encounterFile, data.street_ambush, data)
}

export function readEncounter(value: unknown, draft = false) {
  checkSchema('encounter.json', value, draft ? validate.draft : validate.encounter)
  const encounter = structuredClone(value) as Encounter
  const content = assemble('encounter.json', encounter, structuredClone(sources))
  return { encounter, content }
}

function assemble(file: string, encounter: Encounter, data: typeof sources): Content {
  const { catalog } = data
  checkFile('items/catalog.json', catalog, validate.catalog)
  const profiles = readProfiles(data)
  const cells = readMap(encounter.map, file)
  const spawns = checkSpawns(file, encounter, data, cells, profiles)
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
