import { expect, test, vi } from 'vitest'
import { session } from '../../src/app'
import { loadContent, sources } from '../../src/content'
import { dice, type Cell, type RollSpec } from '../../src/contracts'
import { apply, createBattle } from '../../src/core'
import { attackResult, resolveRoll, rollMode } from '../../src/core/combat/dice'
import { distance, pushPlan, visible } from '../../src/core/board/hex'

const thug = 'thug_1',
  archer = 'archer_1',
  fighter = 'fighter_1'
function start(rolls: number[] = [], data = loadContent()) {
  const faces = [20, 1, 1, 1, 1, ...rolls]
  const die = vi.fn(() => faces.shift()!)
  const game = session(data, die)
  const enemy = (id = thug) => game.view.participants.find((u) => u.instanceId === id)!
  return { game, die, enemy }
}

function diagonalShot() {
  const data = loadContent()
  Object.assign(data.spawns[0], { hex: 'G3', facing: 3 })
  Object.assign(data.spawns[3], { hex: 'E4', facing: 0 })
  // Обидва можливі продовження за D4 вільні, як у «Вуличній засідці».
  Object.assign(data.cells.C4, { object: undefined, blocksMovement: false, blocksSight: false })
  return data
}

test('G3 → E4: другий промінь повертає ціль на лінію пострілу через D4 до D5', () => {
  const { game, enemy } = start([2, 12, 8, 6], diagonalShot())
  expect(game.attack(fighter)).toBeUndefined()
  expect(game.view.lastRoll?.hit).toBe('miss')
  const shot = game.view.blast?.shots.get(fighter)!
  expect(shot).toMatchObject({ direction: 3, sector: 'front', push: ['D4', 'D5'] })
  expect(game.attack(fighter)).toBeUndefined()
  expect(game.damage()).toBeUndefined()
  expect(game.view.lastRoll?.total).toBe(11)
  expect(game.push(true)).toBeUndefined()
  expect(game.view.lastRoll?.save).toMatchObject({ passed: false, dc: 14 })
  expect(enemy(fighter)).toMatchObject({ hex: 'D5', facing: 0 })
  expect(game.view.events).toContainEqual(expect.objectContaining({
    kind: 'move', actorId: fighter, from: 'E4', path: shot.push, forced: true,
  }))
})

test('діагональний поштовх не обходить перешкоду на D4 або зайнятий гекс D5', () => {
  const data = diagonalShot()
  data.cells.D4.blocksMovement = true
  const blocked = start([], data).game.view.blast?.shots.get(fighter)
  expect(blocked).toMatchObject({ push: [], pushBlocked: { kind: 'obstacle', hex: 'D4' } })
  data.cells.D4.blocksMovement = false
  data.spawns[1].hex = 'D5'
  const { game, enemy } = start([12, 8, 6], data)
  expect(game.view.blast?.shots.get(fighter)?.push).toEqual(['D4'])
  game.attack(fighter)
  game.damage()
  expect(game.push(true)).toBeUndefined()
  expect(enemy(fighter).hex).toBe('D4')
})

test('прогноз поштовху може не розкривати невидиму фішку, але фактичний шлях зупиняється перед нею', () => {
  const data = loadContent()
  const state = createBattle(data, [20, 1, 1, 1, 1])
  state.units[fighter].hex = 'J5'
  const target = state.units[thug]
  const from = state.content.cells.B5
  expect(pushPlan(state, target, from, 2, new Set([fighter])).push).toEqual(['J5', 'K5'])
  expect(pushPlan(state, target, from, 2).push).toEqual([])
  expect(pushPlan(state, target, from, 2).pushBlocked).toEqual({ kind: 'occupied', hex: 'J5' })
})

test('усі кубики, допустимі грані й окремий вибір d20', () => {
  for (const die of dice) {
    const spec: RollSpec = { die, count: 1, mode: 'normal', bonuses: [] }
    expect(resolveRoll(spec, [die]).total).toBe(die)
    for (const bad of [[], [0], [die + 1], [1.2], [1, 2]]) expect(() => resolveRoll(spec, bad)).toThrow()
  }
  const spec: RollSpec = {
    die: 20,
    count: 2,
    mode: rollMode(true, false),
    bonuses: [{ source: 'Тест', value: 6 }],
  }
  const high = resolveRoll(spec, [1, 20])
  expect(high.total).toBe(26)
  expect(attackResult(high, 30)).toBe('critical')
  const low = resolveRoll({ ...spec, mode: rollMode(false, true) }, [20, 1])
  expect(attackResult(low, 5)).toBe('miss')
  expect(rollMode(true, true)).toBe('normal')
})

test('видимість між центрами враховує обидва боки спільного ребра', () => {
  const cell = (q: number, r: number): Cell => ({
    q,
    r,
    hex: '',
    terrain: '.',
    object: 'house',
    decorations: [],
    blocksMovement: true,
    blocksSight: true,
  })
  const from = cell(0, 0),
    to = cell(1, 1),
    a = cell(0, 1),
    b = cell(1, 0)
  expect(distance(from, to)).toBe(2)
  expect(visible(from, to, { a })).toBe(true)
  expect(visible(from, to, { a, b })).toBe(false)
  expect(visible(to, from, { a, b })).toBe(false)
  expect(visible(from, cell(2, 0), { b })).toBe(false)
})

test('перегляд, своє поле й перешкода не запускають кидка. Позиція змінює видимість', () => {
  const { game, die } = start()
  expect(game.view.blast?.shots.get(thug)).toMatchObject({
    distance: 7,
    push: ['J5', 'K5'],
    sector: 'front',
  })
  expect(game.view.blast?.shots.has(archer)).toBe(false)
  expect(game.attack(archer)).toBeTruthy()
  expect(game.attack('shyp_1')).toBeTruthy()
  game.plan('B4')
  expect(game.attack(thug)).toBeTruthy()
  game.confirm()
  expect(game.attack(thug)).toBeTruthy()
  expect(game.attack(archer)).toBeTruthy()
  expect(game.view.active?.actionAvailable).toBe(true)
  expect(die).toHaveBeenCalledTimes(5)
})

test('рівність AC влучає, поштовх спільний, друга атака не витрачає слот або рух', () => {
  const { game, enemy, die } = start([6, 1, 11, 14, 3, 1, 1, 1, 1])
  expect(game.attack(thug)).toBeUndefined()
  expect(game.view.lastRoll).toMatchObject({ hit: 'hit', total: 12 })
  expect(game.view.active?.actionAvailable).toBe(false)
  expect(game.endTurn()).toBeTruthy()
  expect(game.face('A4')).toBeTruthy()
  expect(game.attack(thug)).toBeTruthy()
  expect(game.skip()).toBeTruthy()
  expect(game.view.routes.size).toBe(0)
  game.damage()
  expect(enemy().hp).toBe(enemy().profile.maxHp - 4)
  expect(game.damage()).toBeTruthy()
  expect(game.endTurn()).toBeTruthy()
  game.push(true)
  expect(game.view.lastRoll).toMatchObject({
    faces: [11],
    total: 13,
    save: { dc: 14, passed: false, targetId: thug },
  })
  expect(enemy()).toMatchObject({ hex: 'K5', facing: 3 })
  const push = game.view.events.find((event) => event.kind === 'move')
  expect(push).toMatchObject({ actorId: thug, from: 'I5', path: ['J5', 'K5'], forced: true })
  expect(push?.sight).toHaveLength(3)
  expect(push?.sight?.every((frame) => frame.includes(thug))).toBe(true)
  expect(game.view.blast?.shots.has(thug)).toBe(false)
  expect(game.attack(thug)).toBeTruthy()
  expect(game.view.blast?.shots.get(fighter)?.push).toEqual([])
  game.attack(fighter)
  game.damage()
  expect(enemy().hp).toBe(enemy().profile.maxHp - 4)
  expect(enemy(fighter).hp).toBe(enemy(fighter).profile.maxHp - 6)
  expect(game.view.cast).toBeUndefined()
  expect(game.attack(thug)).toBeTruthy()
  expect(game.view.active).toMatchObject({
    movementFt: 30,
    actionAvailable: false,
    profile: { spellcasting: { pactSlots: 2 } },
  })
  expect(game.view.routes.size).toBeGreaterThan(0)
  expect(die).toHaveBeenCalledTimes(10)
  game.endTurn()
  game.endTurn()
  expect(game.view.active?.actionAvailable).toBe(true)
})

test('промах залишає поштовх, зайнятий другий гекс зупиняє його після першого кроку', () => {
  const data = loadContent()
  data.spawns[4].hex = 'K5'
  const { game, enemy } = start([1, 19, 2, 5], data)
  game.attack(fighter)
  expect(game.view.lastRoll?.hit).toBe('miss')
  expect(game.damage()).toBeTruthy()
  expect(game.view.blast?.shots.get(thug)?.push).toEqual(['J5'])
  expect(game.view.blast?.shots.get(thug)?.pushBlocked).toBeUndefined()
  game.attack(thug)
  game.damage()
  game.push(true)
  expect(enemy().hex).toBe('J5')
  expect(game.view.cast).toBeUndefined()
})

test('критичне влучання подвоює лише кубики, смерть прибирає ціль і зберігає поштовх', () => {
  const { game, enemy } = start([20, 9, 10, 17, 1])
  game.attack(thug)
  game.damage()
  expect(game.view.lastRoll).toMatchObject({ faces: [9, 10], total: 22 })
  expect(enemy().hp).toBe(0)
  expect(game.view.cast?.pushesLeft).toBe(1)
  expect(game.attack(thug)).toBeTruthy()
  game.attack(fighter)
  game.damage()
  expect(game.view.cast?.pending?.step).toBe('push')
  game.push(false)
  expect(enemy(fighter).hex).toBe('H4')
  game.endTurn()
  expect(game.view.routes.has('I5')).toBe(true)
})

test('тил дає +2 лише на перше влучання по кожній окремій цілі', () => {
  const data = loadContent()
  data.spawns[2].facing = 0
  data.spawns[4].hex = 'J5'
  data.spawns[4].facing = 0
  const { game, enemy } = start([18, 1, 15, 1], data)
  game.attack(thug)
  game.damage()
  game.push(false)
  expect(enemy().hp).toBe(enemy().profile.maxHp - 6)
  expect(game.view.blast?.shots.get(thug)?.damage.bonuses).toHaveLength(1)
  expect(game.view.blast?.shots.get(archer)?.damage.bonuses).toHaveLength(2)
  game.attack(archer)
  game.damage()
  expect(enemy(archer).hp).toBe(enemy(archer).profile.maxHp - 6)
})

test('сусід дає перешкоду навіть проти дальньої цілі, пропуск не повертає дію', () => {
  const data = loadContent()
  data.spawns[2].hex = 'C5'
  data.spawns[4].hex = 'J5'
  const { game } = start([20, 2], data)
  game.attack(archer)
  expect(game.view.lastRoll).toMatchObject({ mode: 'disadvantage', kept: 2, hit: 'miss' })
  game.skip()
  expect(game.view.cast).toBeUndefined()
  expect(game.view.active?.actionAvailable).toBe(false)
})

test('спорядження, дальність і вимоги магії перевіряються до атаки', () => {
  const data = loadContent()
  const hero = data.profiles.dionys
  hero.actions!.eldritch_blast!.rangeFt = 35
  expect(start([], data).game.view.blast?.shots.has(archer)).toBe(false)
  expect(
    start([], data)
      .game.view.blast?.shots.get(thug)
      ?.attack.bonuses.map((b) => b.value),
  ).toEqual([3, 3])
  hero.inventory.equipped.weapon = 'shadow_lord_staff'
  expect(
    start([], data)
      .game.view.blast?.shots.get(thug)
      ?.attack.bonuses.map((b) => b.value),
  ).toEqual([3, 3, 1])
  delete hero.inventory.equipped.ring_r
  expect(start([], data).game.attack(thug)).toBeTruthy()
  const invalid = structuredClone(sources)
  invalid.heroes.dionys.actions.eldritch_blast.toHit = 11
  expect(() => loadContent(invalid)).toThrow()
})

test('ядро відхиляє прострочені команди й підміну кількості кубиків', () => {
  const state = createBattle(loadContent(), [20, 1, 1, 1, 1])
  const command = {
    type: 'blast' as const,
    actorId: 'dionys_1',
    revision: 0,
    attemptId: 1,
    choice: { step: 'attack' as const, targetId: thug, faces: [5] },
  }
  const next = apply(state, command)
  expect(next.ok).toBe(true)
  expect(apply(next.state, command).ok).toBe(false)
  expect(apply(state, { ...command, choice: { ...command.choice, faces: [5, 6] } }).ok).toBe(false)
  expect(state.units.dionys_1.actionAvailable).toBe(true)
})

test('ціла засідка за два раунди, перемога та нова спроба', () => {
  const { game, enemy } = start([20, 10, 10, 20, 10, 10, 1, 1, 20, 10, 10, 20, 1, 1, 1, 1])
  for (const id of [thug, fighter]) {
    expect(game.attack(id)).toBeUndefined()
    expect(game.damage()).toBeUndefined()
    expect(enemy(id).hp).toBe(0)
  }
  expect(game.view.victory).toBeFalsy()
  expect(game.endTurn()).toBeUndefined()
  expect(game.view.active?.profileId).toBe('shyp')
  expect(game.view.skipped).toEqual([])
  game.endTurn()
  expect(game.view.skipped).toEqual([])
  expect(game.view.events).toContainEqual(
    expect.objectContaining({
      kind: 'strike',
      roll: expect.objectContaining({ mode: 'disadvantage', hit: 'miss' }),
    }),
  )
  expect(game.view.round).toBe(2)
  expect(game.view.blast?.shots.size).toBe(0)
  expect(game.plan('D5')).toBeUndefined()
  game.confirm()
  expect(game.view.blast?.shots.size).toBe(1)
  game.attack(archer)
  game.damage()
  expect(game.view.victory).toBe(true)
  expect(game.view.active).toBeUndefined()
  expect(game.view.cast).toBeUndefined()
  expect(game.endTurn()).toBeTruthy()
  expect(game.attack(archer)).toBeTruthy()
  game.reset()
  expect(game.view.victory).toBeFalsy()
  expect(game.view.round).toBe(1)
  expect(game.view.blast?.shots.size).toBe(2)
  expect(game.view.participants.every((u) => u.hp === u.profile.maxHp)).toBe(true)
  expect(game.view.active?.actionAvailable).toBe(true)
})

test('ряткидок Сили на рівні DC залишає ворога на місці й витрачає спробу', () => {
  const { game, enemy, die } = start([15, 1, 12, 15, 1])
  game.attack(thug)
  game.damage()
  expect(game.push(true)).toBeUndefined()
  expect(enemy()).toMatchObject({ hex: 'I5', hp: enemy().profile.maxHp - 4 })
  expect(game.view.lastRoll).toMatchObject({ faces: [12], total: 14, save: { dc: 14, passed: true } })
  expect(game.view.cast?.pushesLeft).toBe(0)
  expect(game.view.blast?.shots.get(fighter)?.push).toEqual([])
  expect(game.view.blast?.shots.get(fighter)?.pushBlocked).toBeUndefined()
  game.attack(fighter)
  game.damage()
  expect(game.push(true)).toBeTruthy()
  expect(die).toHaveBeenCalledTimes(10)
})

test('відмова зберігає спробу без кидка, друга ціль використовує власну Силу та DC заклинача', () => {
  const data = loadContent()
  data.profiles.dionys.spellcasting!.saveDc = 15
  const { game, die, enemy } = start([15, 1, 15, 1, 13], data)
  game.attack(thug)
  game.damage()
  game.push(false)
  expect(die).toHaveBeenCalledTimes(7)
  expect(game.view.cast?.pushesLeft).toBe(1)
  game.attack(fighter)
  game.damage()
  game.push(true)
  expect(game.view.lastRoll).toMatchObject({
    faces: [13],
    bonuses: [{ source: 'Сила', value: 1 }],
    total: 14,
    save: { dc: 15, passed: false },
  })
  expect(enemy(fighter).hex).toBe('J4')
  expect(game.view.cast).toBeUndefined()
})

test('недопустимий d20 не витрачає поштовх, за заблокованого шляху ряткидка немає', () => {
  const { game, die } = start([16, 1, 21, 12, 14, 1])
  game.attack(thug)
  game.damage()
  const pending = game.view
  expect(game.push(true)).toBeTruthy()
  expect(game.view).toBe(pending)
  game.push(true)
  expect(game.view.lastRoll?.save?.passed).toBe(true)
  expect(die).toHaveBeenCalledTimes(9)
  const blocked = start([16, 1])
  blocked.game.plan('D5')
  blocked.game.confirm()
  expect(blocked.game.view.blast?.shots.get(archer)?.pushBlocked).toEqual({ kind: 'edge' })
  blocked.game.attack(archer)
  blocked.game.damage()
  expect(blocked.game.push(true)).toBeTruthy()
  expect(blocked.die).toHaveBeenCalledTimes(7)
})

test('причина блокування поштовху розрізняє перешкоду та зайнятий гекс', () => {
  const data = loadContent()
  data.spawns[4].hex = 'J5'
  const occupied = start([], data).game.view.blast?.shots.get(thug)
  expect(occupied?.pushBlocked).toEqual({ kind: 'occupied', hex: 'J5' })
  data.spawns[4].hex = 'L5'
  data.cells.J5.blocksMovement = true
  const obstacle = start([], data).game.view.blast?.shots.get(thug)
  expect(obstacle?.pushBlocked).toEqual({ kind: 'obstacle', hex: 'J5' })
})

test('на восьмому гексі промінь доступний, поштовх за межу завершує закляття без інших цілей', () => {
  const data = loadContent()
  data.spawns = data.spawns.filter((u) => ['dionys_1', thug].includes(u.instanceId))
  data.spawns[1].hex = 'J5'
  const rolls = [20, 1, 15, 1, 1]
  const game = session(data, () => rolls.shift()!)
  expect(game.view.blast?.shots.get(thug)).toMatchObject({ distance: 8, attack: { mode: 'normal' } })
  game.attack(thug)
  game.damage()
  game.push(true)
  expect(game.view.participants[1].hex).toBe('L5')
  expect(game.view.cast).toBeUndefined()
  expect(game.view.active?.actionAvailable).toBe(false)
  expect(game.planMistyStep('F5')).toBeUndefined()
})
