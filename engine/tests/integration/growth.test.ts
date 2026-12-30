import { expect, test } from 'vitest'
import { BoardEvents } from '../../src/ui/effects'
import { session, view } from '../../src/app'
import { apply, createBattle } from '../../src/core'
import { advance } from '../../src/core/battle/initiative'
import { checkConcentration, pushThrough } from '../../src/core/combat/hazards'
import { growthInfo } from '../../src/core/spells/growth'
import { newMap, openMap, place } from '../../src/editor/model'

function arena(enemy = 'J5') {
  const map = newMap()
  place(map, 'B5', 'dionys')
  place(map, 'B7', 'shyp')
  place(map, enemy, 'thug')
  return openMap(map).content
}

const cast = { type: 'growth' as const, actorId: 'dionys_1', target: 'F5', attemptId: 1, revision: 0 }
const nextRound = (state: ReturnType<typeof createBattle>) => advance(advance(advance(state)))

test('зона, заміна, вичерпання слотів і три наступні ходи Діоніса', () => {
  const start = createBattle(arena(), [20, 1, 10])
  expect(growthInfo(start)?.targets.get('F5')).toHaveLength(19)
  expect(apply(start, { ...cast, target: 'Z9' }).ok).toBe(false)
  const first = apply(start, cast).state
  expect(first.spikes?.hexes).toContain('F5')
  expect(first.units.dionys_1).toMatchObject({ slotsUsed: 1, actionAvailable: false })
  expect(growthInfo(start)?.slots).toBe(2)
  expect(apply(first, { ...cast, revision: 1 }).ok).toBe(false)
  const round2 = nextRound(first)
  expect(round2.spikes?.center).toBe('F5')
  const last = nextRound(round2)
  expect(last.spikes?.center).toBe('F5')
  expect(nextRound(last).spikes).toBeUndefined()
  const second = apply(round2, { ...cast, revision: 1, target: 'H5' }).state
  expect(second.spikes?.center).toBe('H5')
  expect(second.spikes?.hexes).not.toContain('D5')
  const round3 = nextRound(second)
  expect(round3.spikes?.center).toBe('H5')
  expect(growthInfo(round3)?.slots).toBe(0)
  expect(apply(round3, { ...cast, revision: 2 }).ok).toBe(false)
  const round4 = nextRound(round3)
  expect(round4.spikes?.center).toBe('H5')
  expect(nextRound(round4).spikes).toBeUndefined()
})

test.each(['growth', 'mistyStep'])('Крок і шипи за один хід, перша дія — %s', first => {
  const start = createBattle(arena(), [20, 1, 10])
  const step = { ...cast, type: 'mistyStep' as const, target: 'C5' }
  const growthFirst = first === 'growth'
  const middle = apply(start, growthFirst ? cast : step).state
  expect(middle.units.dionys_1).toMatchObject({
    actionAvailable: !growthFirst, bonusActionAvailable: growthFirst, slotSpentThisTurn: growthFirst,
  })
  const result = apply(middle, { ...(growthFirst ? step : cast), revision: 1 })
  expect(result.ok).toBe(true)
  expect(result.state.units.dionys_1).toMatchObject({
    hex: 'C5', movementFt: 30, slotsUsed: 1, mistyStepsUsed: 1,
    actionAvailable: false, bonusActionAvailable: false, slotSpentThisTurn: true,
  })
  expect(result.state.spikes).toMatchObject({ center: 'F5', expires: 4 })
  expect(apply(result.state, { ...step, revision: 2 }).ok).toBe(false)
  expect(apply(result.state, { ...cast, revision: 2 }).ok).toBe(false)
})

test('навіть із додатковою дією другий слот доступний лише наступного ходу', () => {
  const first = apply(createBattle(arena(), [20, 1, 10]), cast).state
  first.units.dionys_1.actionAvailable = true
  expect(apply(first, { ...cast, revision: 1 })).toMatchObject({
    ok: false, reason: 'Цього ходу вже витрачено слот Пакту.',
  })
  expect(apply(nextRound(first), { ...cast, revision: 1 }).ok).toBe(true)
})

test.each([false, true])('після провокації Головоріз іде крізь шипи лише якщо Шип відійшов — %s', retreat => {
  const map = newMap()
  place(map, 'B5', 'dionys')
  place(map, 'H5', 'shyp')
  place(map, 'I5', 'thug')
  const rolls = [20, 14, 1]
  const game = session(openMap(map).content, () => rolls.shift() ?? 1)
  expect(game.growth('F5')).toBeUndefined()
  game.endTurn()
  expect(game.distract('thug_1')).toBeUndefined()
  if (retreat) {
    expect(game.plan('F5')).toBeUndefined()
    expect(game.confirm()).toBeUndefined()
    expect(game.view.events).toContainEqual(expect.objectContaining({
      kind: 'strike', melee: expect.objectContaining({ strike: expect.objectContaining({ reaction: true }) }),
    }))
  }
  game.endTurn()
  expect(game.view.events.flatMap(e => e.kind === 'thorns' ? [e.hex] : [])).toEqual(retreat ? ['H5', 'G5'] : [])
  expect(game.view.events.find(e => e.kind === 'strike')).toMatchObject({
    melee: { strike: { from: retreat ? 'G5' : 'I5', targetId: 'shyp_1' } },
  })
})

test.each([6, 7])('після удару Головоріза концентрація на d20 = %i враховує перстень', face => {
  const rolls = [20, 1, 15, 19, 2, face]
  const game = session(arena('C5'), () => rolls.shift()!)
  expect(game.growth('F5')).toBeUndefined()
  expect(game.endTurn()).toBeUndefined()
  const check = game.view.events.find(e => e.kind === 'concentration')
  expect(check).toMatchObject({ dc: 10, success: face === 7, roll: { total: face + 3 } })
  expect(check?.roll.bonuses).toContainEqual({ source: 'Перстень Темного Пакту', value: 1 })
  expect(!!game.view.spikes).toBe(face === 7)
})

test('без персня після 25 шкоди складність 12, бонус лише +2', () => {
  const state = apply(createBattle(arena(), [20, 1, 10]), cast).state
  const profile = state.content.profiles.dionys
  state.content.profiles = { ...state.content.profiles, dionys: structuredClone(profile) }
  delete state.content.profiles.dionys.inventory.equipped.ring_l
  checkConcentration(state, state.units.dionys_1, 25, () => 9)
  expect(state.events.at(-1)).toMatchObject({ dc: 12, success: false, roll: { total: 11 } })
  expect(state.spikes).toBeUndefined()
})

test('поштовх через край зони ранить двічі без втрати руху, герої захищені', () => {
  const state = apply(createBattle(arena('I5'), [20, 1, 10]), cast).state
  const enemy = state.units.thug_1
  const hp = enemy.hp
  pushThrough(state, enemy, ['H5','I5'], () => 2)
  expect(enemy).toMatchObject({ hp: hp - 8, movementFt: 30 })
  expect(state.events.filter(e => e.kind === 'thorns')).toHaveLength(2)
  for (const actor of [state.units.dionys_1, state.units.shyp_1]) {
    const before = actor.hp
    pushThrough(state, actor, ['C5','D5'])
    expect(actor.hp).toBe(before)
  }
})

test('наказ руху через шипи витрачає 15 футів, смерть зупиняє маршрут', () => {
  for (const hp of [18, 2]) {
    const content = arena('I5')
    content.spawns[2].orders = [{ turn: 1, action: 'route', path: ['H5','H4'] }]
    const state = apply(createBattle(content, [20, 1, 10]), cast).state
    expect(state.spikes?.hexes).not.toContain('H4')
    state.units.thug_1.hp = hp
    const next = apply(state, { ...cast, type: 'endTurn', revision: 1 }, () => 1).state
    expect(next.events.find(e => e.kind === 'move')).toMatchObject(
      hp === 2 ? { costFt: 10, path: ['H5'] } : { costFt: 15, path: ['H5','H4'] },
    )
    const plan = new BoardEvents().take(view(next), false)!
    const hits = plan.steps.filter(s => s.kind === 'thorns')
    expect(hits.map(s => [s.to, s.start, s.damage])).toEqual(
      hp === 2 ? [['H5', 170, 2]] : [['H5', 170, 2], ['H4', 340, 2]],
    )
    expect(!!next.victory).toBe(hp === 2)
    expect(next.events.filter(e => e.kind === 'thorns')).toHaveLength(hp === 2 ? 1 : 2)
  }
})

test('Укус відкидає ворога в шипи, смертельний перший крок завершує бій', () => {
  const content = arena('C7')
  content.profiles.thug.maxHp = 8
  const rolls = [20, 14, 1, 15, 1, 33, 4, 4]
  const game = session(content, () => rolls.shift()!)
  expect(game.growth('F7')).toBeUndefined()
  game.endTurn()
  expect(game.bite('thug_1')).toBeUndefined()
  game.meleeRoll()
  game.meleeRoll()
  expect(game.view.events.find(e => e.kind === 'move')).toMatchObject({ forced: true, path: ['D7'] })
  expect(game.view.events.find(e => e.kind === 'thorns')).toMatchObject({ hex: 'D7', hp: 0, roll: { total: 8 } })
  expect(new BoardEvents().take(game.view, false)!.steps).toMatchObject([
    { kind: 'step', to: 'D7', duration: 170 },
    { kind: 'thorns', to: 'D7', damage: 8, start: 170 },
  ])
  expect(game.view.victory).toBe(true)
  expect(rolls).toEqual([])
})
