import { describe, expect, it } from 'vitest'
import { loadContent, sources } from '../../src/content'
import { neighbors } from '../../src/core/board/hex'

describe('Солоний провулок', () => {
  it('відтворює усі 96 гексів, погляди й порядок учасників', () => {
    const { cells, spawns, profiles, items } = loadContent()
    expect(Object.keys(cells)).toHaveLength(96)
    expect(cells.B5).toMatchObject({ hex: 'B5', terrain: '.', q: -1, r: 4 })
    expect(cells.C6).toMatchObject({ hex: 'C6', terrain: '.', q: 0, r: 5 })
    const symbols: Record<string, string> = { house: '#', cart: 'W', barrels: 'B', bales: 'T' }
    const rows = Array.from({ length: 8 }, (_, r) =>
      Array.from('ABCDEFGHIJKL', (x) => {
        const { object, terrain } = cells[x + (r + 1)]
        return object ? symbols[object] : terrain
      }).join(''),
    )
    expect(rows).toEqual([
      '######...###',
      '#.........##',
      '..W......TT.',
      '..W.........',
      '............',
      '............',
      '##........##',
      '##...B....##',
    ])
    expect(spawns.map((s) => [s.side, s.instanceId, profiles[s.profileId].symbol, s.hex, s.facing])).toEqual([
      ['heroes', 'dionys_1', '@', 'B5', 0],
      ['heroes', 'shyp_1', 'd', 'C6', 0],
      ['enemies', 'thug_1', 'g', 'I5', 3],
      ['enemies', 'fighter_1', 'c', 'H4', 3],
      ['enemies', 'archer_1', 'a', 'L5', 3],
    ])
    expect(Object.keys(profiles.dionys.inventory.equipped)).toHaveLength(8)
    expect(profiles.dionys.inventory.backpack).toEqual({
      silver_dagger: 1,
      shadow_lord_staff: 1,
      healing_potion: 4,
    })
    expect(items[profiles.dionys.inventory.equipped.head].name).toBe('Шолом Захисту від Некромантії')
    expect(profiles.shyp.inventory).toEqual({ equipped: {}, backpack: {} })
  })

  it('без учасників усі 71 прохідні гекси досяжні від B5', () => {
    const { cells } = loadContent()
    const visited = new Set([cells.B5])
    for (const cell of visited) {
      for (const next of neighbors(cell, cells)) {
        if (!next.blocksMovement) visited.add(next)
      }
    }
    expect(visited.size).toBe(71)
  })

  it('окремі завантаження не ділять стан профілів', () => {
    const content = loadContent()
    content.profiles.dionys.inventory.backpack.healing_potion = 1
    expect(loadContent().profiles.dionys.inventory.backpack.healing_potion).toBe(4)
  })

  it('два екземпляри одного типу можуть мати різні позиції', () => {
    const data = structuredClone(sources)
    data.street_ambush.enemies.push({
      ...data.street_ambush.enemies[2],
      instanceId: 'archer_2',
      hex: 'L6',
    })
    expect(loadContent(data).spawns).toHaveLength(6)
  })

  it('без шолома враховує лише обладунок та плащ', () => {
    const data = structuredClone(sources)
    Reflect.deleteProperty(data.heroes.dionys.inventory.equipped, 'head')
    data.heroes.dionys.ac = 13
    expect(loadContent(data).profiles.dionys.ac).toBe(13)
  })
})

type InvalidCase = [code: string, path: string, change: (data: typeof sources) => void, file?: string]

const invalid: InvalidCase[] = [
  ['schema', 'heroes[0].facing', (d) => (d.street_ambush.heroes[0].facing = 6)],
  ['schema', 'heroes[0].hp', (d) => Object.assign(d.street_ambush.heroes[0], { hp: 20 })],
  [
    'schema',
    'heroes[1].preferredTargetId',
    (d) => Object.assign(d.street_ambush.heroes[1], { preferredTargetId: 'thug_1' }),
  ],
  ['schema', 'map.terrain[0]', (d) => (d.street_ambush.map.terrain[0] = '######...?##')],
  ['width', 'map.terrain[1]', (d) => (d.street_ambush.map.terrain[1] = '...')],
  ['duplicate_id', 'enemies[0].instanceId', (d) => (d.street_ambush.enemies[0].instanceId = 'dionys_1')],
  ['profile', 'heroes[0].profileId', (d) => (d.street_ambush.heroes[0].profileId = 'archer')],
  [
    'target',
    'enemies[2].preferredTargetId',
    (d) => (d.street_ambush.enemies[2].preferredTargetId = 'thug_1'),
  ],
  ['occupied', 'enemies[1].hex', (d) => (d.street_ambush.enemies[1].hex = 'I5')],
  ['bounds', 'heroes[1].hex', (d) => (d.street_ambush.heroes[1].hex = 'M6')],
  ['obstacle', 'heroes[0].hex', (d) => (d.street_ambush.heroes[0].hex = 'C4')],
  ['step', 'enemies[0].openingPath[0]', (d) => (d.street_ambush.enemies[0].openingPath![0] = 'A3')],
  ['budget', 'enemies[0].openingPath', (d) => (d.enemies.thug.speedFt = 20)],
  ['id_mismatch', 'id', (d) => (d.street_ambush.id = 'other')],
  ['id_mismatch', 'id', (d) => (d.heroes.shyp.id = 'pet'), 'heroes/shyp.json'],
  ['rescue_target', 'passives.rescue.targetId', (d) => d.street_ambush.heroes.shift(), 'heroes/shyp.json'],
  [
    'rescue_target',
    'passives.rescue.targetId',
    (d) => (d.heroes.shyp.passives.rescue.targetId = 'shyp'),
    'heroes/shyp.json',
  ],
  [
    'rescue_target',
    'passives.rescue.targetId',
    (d) => d.street_ambush.heroes.push({ ...d.street_ambush.heroes[0], instanceId: 'dionys_2', hex: 'B4' }),
    'heroes/shyp.json',
  ],
  ['duplicate_symbol', 'symbol', (d) => (d.enemies.thug.symbol = 'd'), 'enemies/thug.json'],
  [
    'duplicate_attack',
    'attacks[1].id',
    (d) => (d.enemies.archer.attacks[1].id = 'ranged'),
    'enemies/archer.json',
  ],
  ['armor', 'ac', (d) => (d.heroes.dionys.ac = 16), 'heroes/dionys.json'],
  [
    'range',
    'attacks[0].longRangeFt',
    (d) => (d.enemies.archer.attacks[0].longRangeFt = 5),
    'enemies/archer.json',
  ],
  ['schema', 'ac', (d) => Reflect.deleteProperty(d.enemies.archer, 'ac'), 'enemies/archer.json'],
  [
    'schema',
    'abilities.wis',
    (d) => Reflect.deleteProperty(d.enemies.thug.abilities, 'wis'),
    'enemies/thug.json',
  ],
  [
    'schema',
    'inventory.backpack.healing_potion',
    (d) => (d.heroes.dionys.inventory.backpack.healing_potion = 0),
    'heroes/dionys.json',
  ],
  [
    'schema',
    'inventory.equipped.invalid',
    (d) => Object.assign(d.heroes.dionys.inventory.equipped, { invalid: 'thorn_cloak' }),
    'heroes/dionys.json',
  ],
  [
    'schema',
    'items.elven_leather.baseAc',
    (d) => (d.catalog.items.elven_leather.baseAc = 0),
    'items/catalog.json',
  ],
  [
    'unknown_item',
    'inventory.backpack.other',
    (d) => Object.assign(d.heroes.dionys.inventory.backpack, { other: 1 }),
    'heroes/dionys.json',
  ],
  [
    'unknown_item',
    'spellcasting.requiresItem',
    (d) => (d.heroes.dionys.spellcasting.requiresItem = 'other'),
    'heroes/dionys.json',
  ],
  [
    'unknown_item',
    'inventory.equipped.head',
    (d) => (d.heroes.dionys.inventory.equipped.head = 'other'),
    'heroes/dionys.json',
  ],
  [
    'attack_bonus',
    'itemActions.dagger_opportunity.toHit',
    (d) => (d.heroes.dionys.itemActions.dagger_opportunity.toHit = 2),
    'heroes/dionys.json',
  ],
  [
    'unknown_item',
    'itemActions.dagger_opportunity.requiresItem',
    (d) => (d.heroes.dionys.itemActions.dagger_opportunity.requiresItem = 'other'),
    'heroes/dionys.json',
  ],
  [
    'unknown_item',
    'attacks[1].requiresItem',
    (d) => (d.enemies.archer.attacks[1].requiresItem = 'other'),
    'enemies/archer.json',
  ],
]

it.each(invalid)('помилка %s у %s', (code, path, change, file = 'encounters/street_ambush.json') => {
  const data = structuredClone(sources)
  change(data)
  expect(() => loadContent(data)).toThrow(expect.objectContaining({ name: 'ContentError', file, path, code }))
})
