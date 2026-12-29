import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { apply, createBattle } from '../../src/core'
import { advance } from '../../src/core/battle/initiative'
import { seenByHeroes } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'

function ambush() {
  const map = newMap()
  place(map, 'J5', 'dionys')!.facing = 0
  place(map, 'F5', 'shyp')!.facing = 0
  place(map, 'B5', 'cautious_fighter')!.preferredTargetId = 'dionys_1'
  return map
}

test('90 викриває Вбивцю на четвертому гексі, 91 залишає іншого прихованим', () => {
  const map = ambush()
  place(map, 'C5', 'cautious_fighter')!.preferredTargetId = 'dionys_1'
  const dice = [1, 20, 1, 1, 90, 91]
  const game = session(openMap(map).content, () => dice.shift()!)
  const enemies = () => game.view.participants.filter(u => u.side === 'enemies')
  expect(enemies().map(u => u.visibleToHeroes)).toEqual([false, false])
  expect(game.scent()).toBeUndefined()
  expect(enemies().map(u => u.visibleToHeroes)).toEqual([true, false])
  expect(game.view.events).toEqual([])
  expect(game.view.lastRoll).toBeUndefined()
  expect(game.view.active).toMatchObject({ actionAvailable: false, movementFt: 40, reactionAvailable: true })
  expect(game.scent()).toBeTruthy()
  expect(dice).toEqual([])
})

test.each(['house', 'barrels'] as const)('перешкода %s і завершення Нюху', object => {
  const map = ambush()
  paint(map, 'D5', object)
  place(map, 'A5', 'archer')!.invisible = true
  const state = createBattle(openMap(map).content, [15, 20, 1, 1])
  const command = { type: 'scent' as const, attemptId: 1, revision: 0, actorId: 'shyp_1' }
  const result = apply(state, { ...command, faces: object === 'house' ? [] : [1] })
  if (!result.ok) throw Error(result.reason)
  const next = result.state
  const enemy = next.units.cautious_fighter_1
  expect(next.units.shyp_1.actionAvailable).toBe(false)
  expect(seenByHeroes(next, enemy)).toBe(object === 'barrels')
  expect(seenByHeroes(next, next.units.archer_1)).toBe(false)
  expect(state.units.cautious_fighter_1.revealed).toBeFalsy()
  let turn = advance(next)
  expect(turn.activeId).toBe('dionys_1')
  expect(seenByHeroes(turn, enemy)).toBe(object === 'barrels')
  expect(apply(turn, { ...command, revision: turn.revision, actorId: 'dionys_1', faces: [] }).ok).toBe(false)
  for (let i = 0; i < 4 && turn.activeId !== 'shyp_1'; i++) turn = advance(turn)
  expect(turn.activeId).toBe('shyp_1')
  expect(seenByHeroes(turn, enemy)).toBe(false)
  expect(!!enemy.revealed).toBe(object === 'barrels')
})

test('Нюх виявляє невидимого ворога та пастку із запахом, не знімаючи магії', () => {
  const map = ambush()
  map.enemies[0].invisible = true
  map.traps = [{ hex: 'G5', hasScent: true }, { hex: 'H5', hasScent: false }]
  const state = createBattle(openMap(map).content, [1, 20, 1])
  const command = { type: 'scent' as const, attemptId: 1, revision: 0, actorId: 'shyp_1' }
  for (const faces of [[1], [0, 1], [1, 101], [1, 1.5]])
    expect(apply(state, { ...command, faces }).ok).toBe(false)
  const result = apply(state, { ...command, faces: [1, 90] })
  if (!result.ok) throw Error(result.reason)
  expect(result.state.foundTraps).toEqual(['G5'])
  const enemy = result.state.units.cautious_fighter_1
  expect(enemy.invisible).toBe(true)
  expect(seenByHeroes(result.state, enemy)).toBe(true)
  expect(seenByHeroes(advance(advance(advance(result.state))), enemy)).toBe(false)
})
