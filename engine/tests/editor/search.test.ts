// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { mountEditor } from '../../src/editor'
import { newMap, paint, place } from '../../src/editor/model'

vi.mock('../../src/ui/terrain', () => ({
  center: () => ({ x: 0, y: 0 }),
  radius: 40,
  boardWidth: 926,
  boardHeight: 562,
  terrainName: () => 'Бруківка',
}))
vi.mock('../../src/editor/view', async (original) => ({
  ...(await original<typeof import('../../src/editor/view')>()),
  previews: vi.fn(),
  drawTerrain: vi.fn(),
}))
vi.mock('../../src/ui/board', () => ({
  Alley: class {
    afterEffects(callback: () => void) {
      callback()
    }
    draw() {}
    trace() {}
  },
  createGame: () => ({ destroy() {} }),
}))

test('панель наказів зберігає пошук без гекса, а тестовий бій показує наказ і контакт у журналі', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const map = newMap()
  place(map, 'A6', 'shyp')
  place(map, 'F1', 'archer')
  for (const hex of ['E1', 'D2', 'F2', 'A3', 'B3', 'C3', 'D3', 'F3', 'G3', 'H3', 'I3', 'J3', 'K3', 'L3'])
    paint(map, hex, 'house')
  const key = 'fey-warlock.editor.v1'
  localStorage.setItem(key, JSON.stringify(map))
  const click = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!.click()
  const select = (action: string) => {
    const field = root.querySelector<HTMLSelectElement>('.ed-orders select')!
    field.value = action
    field.dispatchEvent(new Event('change', { bubbles: true }))
  }
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  try {
    mountEditor(root)
    click('[data-hex=F1]')
    click('[data-action=orders]')
    select('watch')
    click('[data-hex=D5]')
    click('[data-action=saveOrder]')
    select('search')
    expect(root.querySelector('.ed-order-hex')).toBeNull()
    click('[data-action=saveOrder]')
    expect(root.querySelector('[data-edit="2"]')?.textContent).toContain('Шукати ворога')
    expect(JSON.parse(localStorage.getItem(key)!).enemies[0].orders).toEqual([
      { turn: 1, action: 'watch', hex: 'D5' },
      { turn: 2, action: 'search' },
    ])
    const rolls = [0.55, 0.32, 0.99]
    vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0.03)
    click('[data-action=play]')
    click('[data-click=enterBattle]')
    click('#end')
    click('#end')
    click('[data-click=log]')
    const log = root.querySelector('.journal-entries')?.textContent
    expect(log).toContain('Потаємні переміщення')
    expect(log).not.toContain('F1 → E2 → E3')
    expect(log).not.toContain('Наказ · Шукати ворога')
    expect(log).toContain('Героя помічено')
    expect(log).toContain('Стрілець →')
  } finally {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    localStorage.removeItem(key)
    root.remove()
  }
})
