import { describe, expect, it } from 'vitest'
import { loadContent } from '../../src/content'
import type { Battle, Command, Hex } from '../../src/contracts'
import { apply, createBattle, preview, reachable } from '../../src/core'
import { direction, neighbors } from '../../src/core/board/hex'

const content = loadContent()
const shyp = 'shyp_1'
const dionys = 'dionys_1'
const toJ5 = ['D6', 'E6', 'F6', 'G6', 'H6', 'I6', 'J5']

function startWith(actorId = shyp, attemptId = 1) {
  return createBattle(content, actorId === shyp ? [1, 20, 1, 1, 1] : [20, 1, 1, 1, 1], attemptId)
}

function end({ attemptId, revision, activeId }: Battle, actorId = activeId!): Command {
  return { type: 'endTurn', actorId, attemptId, revision }
}

function move({ attemptId, revision, activeId }: Battle, path: Hex[]): Command {
  return { type: 'move', actorId: activeId!, attemptId, revision, path }
}

function commit(state: Battle, command: Command) {
  const result = apply(state, command)
  if (!result.ok) throw new Error(result.reason)
  return result.state
}

function finishWithMisses(state: Battle) {
  while (state.melee) {
    expect(state.melee.step).toBe('attack')
    state = commit(state, {
      type: 'meleeRoll',
      actorId: state.melee.strike.attackerId,
      faces: Array(state.melee.spec.count).fill(1),
      attemptId: state.attemptId,
      revision: state.revision,
    })
  }
  return state
}

function reject(state: Battle, command: Command) {
  const before = structuredClone(state)
  const plan = preview(state, command)
  expect(plan.ok).toBe(false)
  const result = apply(state, command)
  expect(result).toMatchObject(plan)
  expect(result.state).toBe(state)
  expect(state).toEqual(before)
}

describe('Солоний провулок', () => {
  it('відтворює старт і дає хід лише активному живому герою', () => {
    const state = startWith()
    expect(state).toMatchObject({ attemptId: 1, revision: 0, activeId: shyp })
    expect(reachable(state).size).toBeGreaterThan(0)
    expect(Object.keys(state.units)).toHaveLength(5)
    expect(state.units).toMatchObject({
      thug_1: { hp: 18 },
      fighter_1: { hp: 15 },
      archer_1: { hp: 13 },
    })
    for (const spawn of content.spawns) {
      const profile = content.profiles[spawn.profileId]
      expect(state.units[spawn.instanceId]).toMatchObject({
        ...spawn,
        hp: profile.maxHp,
        movementFt: profile.speedFt,
        actionAvailable: true,
      })
    }
    reject(state, end(state, 'thug_1'))
    reject(state, end(state, 'unknown'))
    state.units[shyp].hp = 0
    reject(state, end(state, shyp))
    expect(startWith().units[shyp].hp).toBe(22)
  })

  it('рахує шість напрямів у зміщених рядах і відсікає край поля', () => {
    const cells = content.cells
    expect(cells.B5).toMatchObject({ q: -1, r: 4 })
    const around = neighbors(cells.B5, cells)
    expect(around.map((cell) => cell.hex)).toEqual(['C5', 'B6', 'A6', 'A5', 'A4', 'B4'])
    expect(around.map((cell) => direction(cells.B5, cell))).toEqual([0, 1, 2, 3, 4, 5])
    expect(direction(cells.B5, cells.C6)).toBe(-1)
    expect(neighbors(cells.A1, cells).map((cell) => cell.hex)).toEqual(['B1', 'A2'])
  })

  it('дозволяє скасувати прогноз, пройти C6 → J5 і витратити останній крок на J6', () => {
    const state = startWith()
    const before = structuredClone(state)
    const paths = reachable(state)
    expect(paths.get('J5')).toEqual(toJ5)
    const command = move(state, toJ5)
    expect(preview(state, command)).toEqual({ ok: true, path: toJ5, costFt: 35 })
    expect(state).toEqual(before)
    const atJ5 = commit(state, command)
    expect(atJ5.units[shyp]).toMatchObject({
      hex: 'J5',
      facing: 5,
      movementFt: 5,
      actionAvailable: true,
    })
    expect(state).toEqual(before)
    expect(reachable(atJ5).get('J6')).toEqual(['J6'])
    const beforeExit = commit(atJ5, move(atJ5, ['J6']))
    expect(beforeExit.units[shyp].hex).toBe('J5')
    expect(beforeExit.melee?.strike).toMatchObject({
      attackerId: 'thug_1',
      targetId: shyp,
      reaction: true,
    })
    expect(beforeExit.units.thug_1.reactionAvailable).toBe(false)
    const atJ6 = finishWithMisses(beforeExit)
    expect(atJ6.units[shyp]).toMatchObject({
      hex: 'J6',
      facing: 1,
      movementFt: 0,
      actionAvailable: true,
    })
    expect(reachable(atJ6).size).toBe(0)
    reject(atJ6, move(atJ6, ['J5']))
    for (const id of Object.keys(state.units)) {
      if (id === 'thug_1')
        expect(atJ6.units[id]).toEqual({ ...state.units[id], reactionAvailable: false, facing: 0 })
      else if (id !== shyp) expect(atJ6.units[id]).toEqual(state.units[id])
    }
  })

  it('зберігає окремі запаси руху й блокує команди з іншої ревізії чи спроби', () => {
    const state = startWith(dionys)
    expect(reachable(state).get('B4')).toEqual(['B4'])
    expect(reachable(state).has('C4')).toBe(false)
    reject(state, move(state, ['B4', 'C4']))
    reject(state, { ...move(state, ['D6']), actorId: shyp })
    const firstStep = move(state, ['B4'])
    const moved = commit(state, firstStep)
    reject(moved, firstStep)
    const restarted = startWith(dionys, 2)
    reject(restarted, firstStep)
    const switched = commit(moved, end(moved))
    expect(switched.units[shyp].movementFt).toBe(40)
    const back = finishWithMisses(commit(switched, end(switched)))
    expect(back.units[dionys]).toMatchObject({ hex: 'B4', movementFt: 30, facing: 5 })
  })

  it('обходить союзника й відхиляє спробу пройти крізь нього або стати на його гекс', () => {
    const state = startWith()
    state.units[dionys].hex = 'D6'
    const paths = reachable(state)
    expect(paths.has('D6')).toBe(false)
    const detour = paths.get('E6')!
    expect(detour).toHaveLength(3)
    expect(detour).not.toContain('D6')
    reject(state, move(state, ['D6']))
    reject(state, move(state, ['D6', 'E6']))
    expect(commit(state, move(state, detour)).units[shyp].movementFt).toBe(25)
    state.units[dionys].hp = 0
    expect(reachable(state).get('E6')).toEqual(['D6', 'E6'])
  })

  it('відхиляє порожній шлях, стрибки, петлі, вихід за поле, ворога й перевитрату руху', () => {
    const state = startWith()
    for (const path of [
      [],
      ['E6'],
      ['D6', 'C6'],
      ['D6', 'E6', 'D6'],
      ['M6'],
      [...toJ5.slice(0, -1), 'I5', 'J5'],
      [...toJ5, 'J6', 'K6'],
    ])
      reject(state, move(state, path))
  })

  it('виконує кожен запропонований шлях за прогнозованою ціною', () => {
    for (const id of [dionys, shyp]) {
      const state = startWith(id)
      for (const [end, path] of reachable(state)) {
        const command = move(state, path)
        const costFt = path.length * 5
        expect(preview(state, command)).toEqual({ ok: true, costFt, path })
        expect(finishWithMisses(commit(state, command)).units[id]).toMatchObject({
          hex: end,
          movementFt: state.units[id].movementFt - costFt,
        })
      }
    }
  })
})
