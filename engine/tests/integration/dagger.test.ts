import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { apply, createBattle, meleeTargets, opportunityAttackers } from '../../src/core'
import { newMap, openMap, place } from '../../src/editor/model'

const hero = 'dionys_1'
const enemy = 'thug_1'

function duel(hex = 'F5', facing = 3) {
  const map = newMap()
  place(map, 'E5', 'dionys')
  place(map, 'H6', 'shyp')
  place(map, hex, 'thug')!.facing = facing
  return openMap(map).content
}

test('удар без перешкоди зблизька використовує Спритність і залишає Туманний Крок', () => {
  const rolls = [20, 1, 1, 12, 4]
  const game = session(duel(), () => rolls.shift()!)
  const target = () => game.view.participants.find(u => u.instanceId === enemy)!
  const hp = target().hp
  expect(game.view.daggers.get(enemy)).toMatchObject({
    name: 'Удар кинджалом', reaction: false, push: [],
    attack: { die: 20, count: 1, mode: 'normal', bonuses: [
      { source: 'Спритність', value: 1 }, { source: 'Майстерність', value: 3 },
    ] },
    damage: { die: 4, count: 1, bonuses: [{ source: 'Спритність', value: 1 }] },
  })
  expect(game.bite(enemy)).toBeTruthy()
  expect(game.dagger(enemy)).toBeUndefined()
  expect(game.view.melee?.step).toBe('damage')
  expect(game.endTurn()).toBeTruthy()
  expect(game.meleeRoll()).toBeUndefined()
  expect(target()).toMatchObject({ hp: hp - 5, hex: 'F5' })
  expect(game.view.melee).toBeUndefined()
  expect(game.view.active).toMatchObject({ actionAvailable: false, reactionAvailable: true, bonusActionAvailable: true })
  expect(game.planMistyStep('C5')).toBeUndefined()
  expect(game.confirm()).toBeUndefined()
  expect(game.view.active?.hex).toBe('C5')
})

test('після Кроку за спину крит подвоює лише кубики кинджала', () => {
  const rolls = [20, 1, 1, 20, 3, 4]
  const game = session(duel('G5'), () => rolls.shift()!)
  expect(game.dagger(enemy)).toBeTruthy()
  expect(game.planMistyStep('H5')).toBeUndefined()
  expect(game.confirm()).toBeUndefined()
  expect(game.dagger(enemy)).toBeUndefined()
  expect(game.view.melee?.spec).toMatchObject({ die: 4, count: 2 })
  expect(game.meleeRoll()).toBeUndefined()
  expect(game.view.lastRoll?.total).toBe(10)
  expect(game.view.melee).toBeUndefined()
  expect(game.view.participants.find(u => u.instanceId === enemy)?.prone).toBeFalsy()
})

test('промах витрачає дію, окрема реакція залишається', () => {
  const state = createBattle(duel(), [20, 1, 1])
  const result = apply(state, {
    type: 'dagger', actorId: hero, targetId: enemy, faces: [1],
    attemptId: state.attemptId, revision: state.revision,
  })
  expect(result.ok).toBe(true)
  expect(result.state.melee).toBeUndefined()
  expect(result.state.units[hero].actionAvailable).toBe(false)
  expect(opportunityAttackers(result.state, enemy, 'F5', 'G5')).toEqual([hero])
  const rolls = [20, 1, 1, 1]
  const game = session(duel(), () => rolls.shift()!)
  expect(game.dagger(enemy)).toBeUndefined()
  expect(game.dagger(enemy)).toBeTruthy()
  expect(game.attack(enemy)).toBeTruthy()
  expect(game.disengage()).toBeTruthy()
})

test('витрачена реакція не заважає удару з перевагою по збитій з ніг цілі', () => {
  const state = createBattle(duel(), [20, 1, 1])
  state.units[hero].reactionAvailable = false
  state.units[enemy].prone = true
  expect(meleeTargets(state, 'dagger').get(enemy)?.attack).toMatchObject({ mode: 'advantage', count: 2 })
})

test('для дії й реакції потрібен споряджений кинджал, Шип ним не атакує', () => {
  const data = duel()
  delete data.profiles.dionys.inventory.equipped.offhand
  const state = createBattle(data, [20, 1, 1])
  expect(meleeTargets(state, 'dagger').size).toBe(0)
  expect(opportunityAttackers(state, enemy, 'F5', 'G5')).toEqual([])
  const dog = createBattle(duel('H5'), [1, 20, 1])
  expect(meleeTargets(dog, 'bite').has(enemy)).toBe(true)
  expect(meleeTargets(dog, 'dagger').size).toBe(0)
})
