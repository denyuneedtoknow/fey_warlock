// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { view, type View } from '../../src/app'
import { prepareBattle } from '../../src/core'
import { relocate } from '../../src/core/board/sight'
import { newMap, openMap, paint, place } from '../../src/editor/model'
import { mount } from '../../src/ui'
import { turnOrder } from '../../src/ui/panels'

const board = vi.hoisted(() => ({ point: vi.fn(), pick: vi.fn(), draw: vi.fn() }))
vi.mock('../../src/ui/terrain', () => ({ terrainName: () => 'Перешкода' }))
vi.mock('../../src/ui/board', () => ({
  Alley: class {
    constructor(_view: View, handlers: object) {
      Object.assign(board, handlers)
    }
    afterEffects(callback: () => void) {
      callback()
    }
    draw(view: View) {
      board.draw(view)
      const visible = new Set(view.participants.filter((u) => u.side === 'enemies' && u.visibleToHeroes).map((u) => u.instanceId))
      ;(board as unknown as { sight?: (ids: Set<string>, finalized: boolean, view: View) => void }).sight?.(visible, true, view)
    }
    trace() {}
  },
  createGame: () => ({ destroy() {} }),
}))

function ambush(secondArcher = false) {
  const map = newMap()
  place(map, 'A6', 'shyp')
  place(map, 'F1', 'archer')!.orders = [
    { turn: 1, action: 'wait' },
    { turn: 2, action: 'route', path: ['E2', 'E3'] },
  ]
  if (secondArcher) {
    place(map, 'K1', 'archer')!.orders = [
      { turn: 1, action: 'wait' },
      { turn: 2, action: 'wait' },
    ]
  }
  for (const hex of ['E1', 'D2', 'F2', 'A3', 'B3', 'C3', 'D3', 'F3', 'G3', 'H3', 'I3', 'J3', 'K3', 'L3'])
    paint(map, hex, 'house')
  return openMap(map).content
}

test('засідка приховує особу й позицію ворога до виявлення, а журнал зберігає потаємний хід без подробиць', () => {
  const root = document.createElement('div')
  document.body.append(root)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const rolls = [0.55, 0.32, 0.99, 0.03]
  const random = vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.03)
  const unmount = mount(root, ambush(true))
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (command: string) => query(`[data-click="${command}"]`).click()
  const expectUnknown = (token: HTMLElement) => {
    expect(token.textContent).toContain('?')
    expect(token.title).toContain('Невідомий ворог')
    expect(token.querySelector('img')).toBeNull()
  }
  try {
    const startingEnemy = query('.contestant.enemy')
    expect(startingEnemy.textContent).toContain('?')
    expect(startingEnemy.textContent).toContain('Невідомий ворог')
    expect(startingEnemy.textContent).not.toContain('Стрілець')
    expect(startingEnemy.querySelector('img')).toBeNull()
    expect(query('.initiative-first').textContent).toContain('Невідомий ворог')

    click('enterBattle')
    expectUnknown(query('.turn.enemies'))
    board.point('F1')
    expect(query('#prompt').textContent).toContain('F1')
    expect(query('#prompt').textContent).not.toMatch(/Стрілець|Картка/)
    board.pick('F1')
    expect(root.querySelector('dialog')!.open).toBe(false)
    expect(query('#buttons').hidden).toBe(false)
    click('cancel')

    click('log')
    expect(query('.journal-entries').textContent).toContain('Потаємні переміщення')
    expect(query('.journal-entries').textContent).not.toMatch(/Стрілець|F1|Завершити хід/)
    click('close')
    click('end')
    click('end')

    const revealedEnemy = query('.turn.enemies')
    expect(revealedEnemy.title).toContain('Стрілець')
    expect(revealedEnemy.title).not.toMatch(/F1|E2/)
    expect(revealedEnemy.querySelector('img.painted')).not.toBeNull()
    expectUnknown(root.querySelectorAll<HTMLElement>('.turn.enemies')[1])
    board.point('E3')
    expect(query('#prompt').textContent).toContain('Стрілець')
    board.pick('E3')
    expect(query('#dialog-title').textContent).toContain('Стрілець')
    click('close')
    click('log')
    expect(query('.journal-entries').textContent).toContain('Потаємні переміщення')
    const entries = Array.from(root.querySelectorAll('.journal-entries p'), (entry) => entry.textContent)
    expect(entries).toContainEqual(expect.stringMatching(/^Стрілець.* → (Діоніс|Шип) · Лук/))
    expect(query('.journal-entries').textContent).not.toMatch(/F1|E2|K1/)
  } finally {
    unmount()
    random.mockRestore()
    vi.unstubAllGlobals()
    root.remove()
  }
})

test('коротка поява на маршруті відкриває портрет до кінця бою', () => {
  const content = ambush()
  const state = prepareBattle(content, [12, 7, 20])
  const enemy = state.units.archer_1
  const strip = document.createElement('div')
  const draw = () => {
    strip.innerHTML = turnOrder(view(state)).strip
    return strip.querySelector<HTMLElement>('.turn.enemies')!
  }

  expect(draw().textContent).toContain('?')
  relocate(state, enemy, 'E2')
  relocate(state, enemy, 'E3')
  relocate(state, enemy, 'E2')
  relocate(state, enemy, 'F1')

  expect(view(state).participants.find((unit) => unit.instanceId === enemy.instanceId)?.visibleToHeroes).toBe(false)
  const token = draw()
  expect(token.title).toContain('Стрілець')
  expect(token.querySelector('img.painted')).not.toBeNull()
  expect(turnOrder(view(prepareBattle(content, [12, 7, 20]))).strip).toContain('Невідомий ворог')
})
