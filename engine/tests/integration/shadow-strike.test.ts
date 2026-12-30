import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { apply, createBattle, prepareBattle, reachable } from '../../src/core'
import { distance, neighbors } from '../../src/core/board/hex'
import { relocate, seenByHeroes } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'
import { BoardEvents } from '../../src/ui/effects'
import { foggedHexes } from '../../src/ui/fog'
import { turnOrder } from '../../src/ui/panels'

const assassin = 'cautious_fighter_1'
const dionys = 'dionys_1'

function ambush(hex = 'D5') {
  const map = newMap()
  place(map, 'E5', 'dionys')
  place(map, 'H6', 'shyp')
  place(map, hex, 'cautious_fighter')!.preferredTargetId = dionys
  return map
}

test.each([0, 1, 2, 3, 4, 5])('три передні сектори погляду, напрям героя %i', (facing) => {
  const map = ambush('C5')
  map.heroes[0].facing = facing
  place(map, 'B5', 'archer')
  place(map, 'B6', 'thug')
  const state = prepareBattle(openMap(map).content, [20, 1, 1, 1, 1])
  expect(!!state.units[assassin].revealed).toBe([2, 3, 4].includes(facing))
  expect(state.units.archer_1.revealed).toBe(true)
  expect(state.units.thug_1.revealed).toBe(true)
})

test('поворот Шипа відкриває лише того Вбивцю, якого він бачить', () => {
  const map = ambush('B5')
  place(map, 'H5', 'shyp')
  place(map, 'G5', 'cautious_fighter')
  map.heroes[0].facing = 1
  paint(map, 'F5', 'house')
  const content = openMap(map).content
  const other = 'cautious_fighter_2'
  const dice = [1, 20, 1, 1]
  const game = session(content, () => dice.shift()!)
  expect(game.view.bites.size).toBe(0)
  expect(game.distract(other)).toBeTruthy()
  expect(game.bite(other)).toBeTruthy()
  expect(game.face('B5')).toBeUndefined()
  expect(game.view.bites.has(other)).toBe(true)
  expect(game.view.participants.find(u => u.instanceId === assassin)?.revealed).toBeUndefined()
  game.face('I5')
  expect(game.view.bites.has(other)).toBe(true)
  expect(game.view.active).toMatchObject({ movementFt: 40, actionAvailable: true })
})

test('виявлення на маршруті зберігається після втрати прямої видимості', () => {
  const map = ambush()
  place(map, 'H5', 'shyp')
  paint(map, 'C5', 'house')
  const state = prepareBattle(openMap(map).content, [20, 1, 1])
  const enemy = state.units[assassin]
  expect(seenByHeroes(state, enemy)).toBe(false)
  relocate(state, enemy, 'F5')
  expect(enemy.revealed).toBe(true)
  relocate(state, enemy, 'A5')
  expect(seenByHeroes(state, enemy)).toBe(false)
  expect(enemy.revealed).toBe(true)
  relocate(state, enemy, 'D5')
  expect(seenByHeroes(state, enemy)).toBe(true)
})

test('освітлений гекс не видає Вбивцю через цілі, рух і Крок. Поворот діє до кінця спроби', () => {
  const content = openMap(ambush()).content
  const dice = [20, 1, 1, 20, 1, 1]
  const game = session(content, () => dice.shift()!)
  expect(foggedHexes(game.view)).not.toContain('D5')
  expect(turnOrder(game.view).strip).toContain('Невідомий ворог')
  expect(game.view.blast?.shots.size).toBe(0)
  expect(game.view.daggers.size).toBe(0)
  expect(game.dagger(assassin)).toBeTruthy()
  expect(game.attack(assassin)).toBeTruthy()
  expect(game.view.routes.has('D5')).toBe(true)
  expect(game.planMistyStep('D5')).toBeUndefined()
  expect(turnOrder(game.view).strip).toContain('Невідомий ворог')
  game.cancel()
  expect(game.view.mistyStep?.remaining).toBe(1)
  expect(game.view.active?.hex).toBe('E5')
  game.face('A5')
  expect(turnOrder(game.view).strip).toContain('Вбивця')
  expect(game.planMistyStep('D5')).toBeTruthy()
  game.face('K5')
  expect(game.view.blast?.shots.has(assassin)).toBe(true)
  expect(game.view.routes.has('D5')).toBe(false)
  game.reset()
  expect(turnOrder(game.view).strip).toContain('Невідомий ворог')
})

test('Крок на прихованого Вбивцю викриває його й витрачає тільки бонусну дію та заряд', () => {
  const content = openMap(ambush()).content
  const dice = [20, 1, 1]
  const game = session(content, () => dice.shift()!)
  expect(game.planMistyStep('D5')).toBeUndefined()
  expect(game.confirm()).toBeUndefined()
  expect(game.view.active).toMatchObject({
    hex: 'D5', actionAvailable: true, bonusActionAvailable: false, movementFt: 30, facing: 0,
  })
  expect(game.view.mistyStep?.remaining).toBe(0)
  const enemy = game.view.participants.find(u => u.instanceId === assassin)!
  expect(enemy).toMatchObject({
    visibleToHeroes: true, revealed: true, reactionAvailable: true, movementFt: 30, hp: 15,
  })
  const { cells } = content
  expect(distance(cells.D5, cells[enemy.hex])).toBe(1)
  expect(distance(cells.E5, cells[enemy.hex])).toBe(2)
  expect(game.view.blast?.shots.has(assassin)).toBe(true)
  expect(game.view.events).toMatchObject([{
    kind: 'mistyStep', from: 'E5', to: 'D5', displaced: { actorId: assassin, to: enemy.hex },
    sight: [[], [assassin]],
  }])
  const effects = new BoardEvents().take(game.view, false)!
  expect(effects.startHexes.get(assassin)).toBe('D5')
  expect(effects.steps.map(step => step.kind)).toEqual(['mistyStep'])
  expect(turnOrder(game.view).strip).toContain('Вбивця')
})

test.each([true, false])('Крок у тісному проході не накладає фішки, вільне місце поруч — %s', (free) => {
  const map = ambush()
  place(map, 'C5', 'cautious_fighter')
  const { cells } = openMap(map).content
  for (const { hex } of neighbors(cells.D5, cells)) {
    if (hex === 'E5' || hex === 'C5' || (free && hex === 'C4')) continue
    paint(map, hex, 'house')
  }
  const state = createBattle(openMap(map).content, [20, 1, 1, 1])
  const result = apply(state, {
    type: 'mistyStep', attemptId: 1, revision: 0, actorId: dionys, target: 'D5',
  })
  expect(result.ok).toBe(true)
  expect(result.state.units[dionys].hex).toBe('D5')
  expect(result.state.units[assassin]).toMatchObject({ hex: free ? 'C4' : 'E5', revealed: true })
  expect(result.state.units.cautious_fighter_2.hex).toBe('C5')
  expect(state.units[assassin].revealed).toBeUndefined()
  expect(state.units[assassin].hex).toBe('D5')
})

test('атака при нагоді розкриває до кидка, навіть за промаху, а рух триває', () => {
  const content = openMap(ambush()).content
  const active = createBattle(content, [20, 1, 1])
  const pending = apply(active, {
    type: 'move', attemptId: 1, revision: 0, actorId: dionys, path: ['F5'],
  }).state
  expect(pending.melee?.strike).toMatchObject({ reaction: true, fromShadow: true })
  expect(pending.units[assassin].revealed).toBe(true)
  expect(active.units[assassin].revealed).toBeUndefined()
  const next = apply(pending, {
    type: 'meleeRoll', attemptId: 1, revision: 1, actorId: assassin, faces: [1],
  }).state
  expect(next.units[dionys].hex).toBe('F5')
  expect(next.events[0]).toMatchObject({ kind: 'strike', visible: true, roll: { hit: 'miss' } })
  expect(seenByHeroes(next, next.units[assassin])).toBe(true)
})

test('прихована засідка за Шипом не залишає двох героїв на одному гексі', () => {
  const map = ambush('B5')
  place(map, 'C5', 'shyp')
  const active = createBattle(openMap(map).content, [20, 1, 1])
  const move = { type: 'move' as const, attemptId: 1, revision: 0, actorId: dionys }
  const blocked = apply(active, { ...move, path: ['D5', 'C5', 'B5'] })
  expect(blocked).toMatchObject({ ok: false, reason: 'Шлях перекрито союзником.' })
  expect(blocked.state.units[assassin].revealed).toBeUndefined()
  const path = reachable(active).get('B5')!
  expect(path).not.toContain('C5')
  expect(path.at(-1)).toBe('B5')
  const result = apply(active, { ...move, path })
  expect(result.ok).toBe(true)
  expect(result.state.units[dionys]).toMatchObject({ hex: path.at(-2), movementFt: 30 - 5 * (path.length - 1) })
  expect(result.state.units[assassin].hex).toBe('B5')
  expect(result.state.units.shyp_1.hex).toBe('C5')
  expect(result.state.units[assassin].revealed).toBe(true)
})

test('поворот від першого променя відкриває нову ціль для другого', () => {
  const map = ambush('B5')
  place(map, 'A5', 'thug')
  const dice = [20, 1, 1, 1, 1]
  const game = session(openMap(map).content, () => dice.shift()!)
  expect(game.view.blast?.shots.has(assassin)).toBe(false)
  expect(game.attack('thug_1')).toBeUndefined()
  expect(game.view.blast?.beam).toBe(2)
  expect(game.view.blast?.shots.has(assassin)).toBe(true)
  expect(game.view.participants.find(u => u.instanceId === assassin)?.revealed).toBe(true)
})

test.each([1, 15])('підхід із тилу прихований до першого замаху (d20 = %i), Підлий удар зберігає дві атаки', (roll) => {
  const content = openMap(ambush('B5')).content
  const dice = [1, 1, 20, roll, 1, 1]
  const game = session(content, () => dice.shift()!)
  expect(game.view.events[0]).toMatchObject({ kind: 'move', visible: false, sight: [[], [], []] })
  const attacks = game.view.events.filter(e => e.kind === 'strike' && e.melee.step === 'attack')
  expect(attacks).toMatchObject([
    { visible: true, melee: { strike: { sneak: 1, fromShadow: true } } },
    { visible: true, melee: { strike: { sneak: 2 } } },
  ])
  expect(attacks[1]).not.toHaveProperty('melee.strike.fromShadow')
  const plan = new BoardEvents().take(game.view, false)!
  expect(plan.steps.map(step => step.kind)).toEqual(['step', 'step', 'reveal', 'attack', 'attack'])
  expect(plan.steps[2]).toMatchObject({ sight: [[], [assassin]], start: plan.steps[3].start })
})
