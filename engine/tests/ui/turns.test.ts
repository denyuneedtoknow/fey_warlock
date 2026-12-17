// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import type { View } from '../../src/app'
import { loadContent } from '../../src/content'
import { mount } from '../../src/ui'

const board = vi.hoisted(() => ({ rightClick: vi.fn(), pick: vi.fn(), draw: vi.fn() }))
vi.mock('../../src/ui/terrain', () => ({ terrainName: {} }))
vi.mock('../../src/ui/board', () => ({
  Alley: class {
    constructor(_view: View, handlers: object) {
      Object.assign(board, handlers)
    }
    afterEffects(callback: () => void) {
      callback()
    }
    draw = board.draw
    trace() {}
  },
  createGame: () => ({ destroy() {} }),
}))

test('повторний клік підтверджує вибраний маршрут, інший гекс змінює його', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mount(root, loadContent())
  const active = () => (board.draw.mock.calls.at(-1)![0] as View).active!
  try {
    board.pick('D6')
    expect(active()).toMatchObject({ hex: 'C6', movementFt: 40 })
    board.pick('E6')
    expect(active()).toMatchObject({ hex: 'C6', movementFt: 40 })
    board.pick('E6')
    expect(active()).toMatchObject({ hex: 'E6', movementFt: 30 })
    expect(root.querySelector<HTMLElement>('#buttons')!.hidden).toBe(true)
    board.pick('F6')
    board.rightClick('F6')
    expect(active()).toMatchObject({ hex: 'E6', movementFt: 30 })
    board.pick('F6')
    expect(active().hex).toBe('E6')
    board.pick('F6')
    expect(active()).toMatchObject({ hex: 'F6', movementFt: 25 })
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('огляд, поворот, скасування, зміна ходу та підтверджений перезапуск', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mount(root, loadContent())
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (cmd: string) => query(`[data-click="${cmd}"]`).click()
  const active = () => (board.draw.mock.calls.at(-1)![0] as View).active
  try {
    expect(root.querySelectorAll('.turn')).toHaveLength(5)
    expect(query('.turn[aria-current=true]').textContent).toBe('d13')
    click('initiative')
    expect(query('dialog').textContent).toContain('10 + 3 = 13')
    click('close')
    query('[data-detail=dionys_1]').click()
    expect(active()?.instanceId).toBe('shyp_1')
    click('close')
    board.pick('J5')
    expect(query('#end').hidden).toBe(true)
    board.rightClick('B6')
    expect(active()?.facing).toBe(0)
    expect(query('#end').hidden).toBe(false)
    board.rightClick('B6')
    expect(active()).toMatchObject({ facing: 3, hex: 'C6', movementFt: 40 })
    click('end')
    expect(active()?.instanceId).toBe('dionys_1')
    click('log')
    expect(query('dialog').textContent).toContain('Стрілець пропускає хід')
    click('close')
    click('end')
    expect(query('#round').textContent).toBe('02')
    expect(active()?.facing).toBe(3)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF' }))
    expect(active()).toMatchObject({ facing: 0, hex: 'C6', movementFt: 40 })
    random.mockReturnValue(0)
    click('reset')
    click('close')
    expect(query('#round').textContent).toBe('02')
    click('reset')
    click('restart')
    expect(query('#round').textContent).toBe('01')
    expect(query('.turn[aria-current=true]').textContent).toBe('d4')
    expect(active()?.facing).toBe(0)
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('від вибору ворога до двох променів, поштовху та журналу', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mount(root, loadContent())
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (cmd: string) => query(`[data-click="${cmd}"]`).click()
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    expect(query('#spell').hidden).toBe(true)
    click('end')
    expect(query('#spell').hidden).toBe(false)
    click('spell')
    board.pick('I5')
    expect(query('dialog').textContent).toContain('J5 → K5')
    expect(query('dialog').textContent).toContain('Майстерність')
    click('close')
    board.rightClick('I5')
    expect(view().active?.actionAvailable).toBe(true)
    click('spell')
    query('[data-detail=thug_1]').click()
    click('attack')
    expect(query('.die strong').textContent).toBe('10')
    expect(query('dialog').textContent).toContain('Влучання')
    expect(query('.combat-result.success .result-icon').textContent).toBe('✓')
    expect(query('.event-description').textContent).toBeTruthy()
    expect(query('[data-click=close]').hidden).toBe(true)
    expect(query('dialog').dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false)
    click('damage')
    expect(view().participants[2].hp).toBe(8)
    expect(query('dialog').textContent).toContain('8 силової шкоди')
    const description = query('.event-description').textContent!
    expect(description).toContain('8 шкоди')
    expect(query('dialog').textContent).toContain('ряткидок Сили проти DC 14')
    click('push')
    expect(query('#save').textContent).toContain('12 проти DC 14')
    expect(query('#save').textContent).toContain('Провал · відкинуто на K5')
    expect(query('#save').classList.contains('failure')).toBe(true)
    expect(view().participants[2].hex).toBe('K5')
    expect(query('#stop').hidden).toBe(false)
    board.pick('K5')
    click('attack')
    click('damage')
    expect(query('dialog').textContent).toContain('Вибув')
    click('close')
    expect(query('#spell').hasAttribute('disabled')).toBe(true)
    expect(view().participants[2].hp).toBe(0)
    click('log')
    expect(query('dialog').textContent).toContain(description)
    expect(query('dialog').textContent).toContain('2d20 [10, 10] · Перешкода → 10 +3 (Харизма) +3 (Майстерність) = 16')
    expect(query('dialog').textContent).toContain('1d10 [5] +3 (Болісний Постріл) = 8')
    expect(query('dialog').textContent).toContain(
      'Ряткидок Сили · 1d20 [10] +2 (Сила) = 12 проти DC 14 · Провал · I5 → J5 → K5',
    )
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('вільні кидки відображають обидві грані й залишають хід без змін', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mount(root, loadContent())
  const click = (selector: string) => root.querySelector<HTMLElement>(selector)!.click()
  try {
    const before = board.draw.mock.calls.at(-1)![0]
    click('[data-click=dice]')
    click('[data-mode=advantage]')
    random.mockReturnValueOnce(0).mockReturnValueOnce(0.99)
    click('[data-click=free]')
    expect(root.querySelectorAll('.die')).toHaveLength(2)
    expect(root.querySelector('.discarded strong')?.textContent).toBe('1')
    expect(root.querySelector('.outcome')?.textContent).toContain('20')
    click('[data-die="6"]')
    click('[data-click=free]')
    expect(root.querySelectorAll('.die')).toHaveLength(1)
    expect(root.querySelector('.die small')?.textContent).toBe('d6')
    expect(board.draw.mock.calls.at(-1)![0]).toBe(before)
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('Головоріз підходить, Шип кидає Укус і бачить небезпеку перед виходом', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mount(root, loadContent())
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (cmd: string) => query(`[data-click="${cmd}"]`).click()
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    expect(query('#bite').hasAttribute('disabled')).toBe(true)
    click('end')
    click('end')
    expect(view().active).toMatchObject({ instanceId: 'shyp_1', hp: 17 })
    expect(query('#combat-note').textContent).toContain('Головоріз → Шип')
    click('bite')
    board.pick('D5')
    expect(query('dialog').textContent).toContain('33%')
    click('close')
    expect(view().active!.actionAvailable).toBe(true)
    board.pick('D5')
    click('melee')
    expect(query('.combat-result.success').textContent).toContain('Влучання')
    expect(query('dialog').dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false)
    click('melee')
    expect(query('dialog').textContent).toContain('4 шкоди')
    expect(query('dialog').textContent).toContain('1d100')
    click('melee')
    expect(query('.combat-result.failure').textContent).toContain('Без поштовху')
    click('close')
    board.pick('B6')
    expect(query('#prompt').textContent).toContain('Атака при нагоді')
    board.pick('B6')
    expect(view().active).toMatchObject({ hex: 'B6', hp: 12 })
    expect(query('#combat-note').textContent).toContain('Атака при нагоді')
    click('log')
    expect(query('dialog').textContent).toContain('Ривок')
    expect(query('dialog').textContent).not.toContain('Влучання · Влучання')
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('після поразки «Ні» залишає поле та журнал, «Так» починає новий бій', () => {
  const data = loadContent()
  data.profiles.dionys.maxHp = data.profiles.shyp.maxHp = 1
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.55)
  const unmount = mount(root, data)
  const click = (cmd: string) => root.querySelector<HTMLElement>(`[data-click="${cmd}"]`)!.click()
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    click('end')
    expect(view().active?.profileId).toBe('dionys')
    for (let n = 0; n < 3 && !view().defeat; n++) click('end')
    expect(view().defeat).toBe(true)
    expect(root.querySelector('dialog')?.textContent).toContain('Повторити сутичку?')
    click('close')
    click('log')
    expect(root.querySelector('dialog')?.textContent).toContain('Поразка')
    expect(view().defeat).toBe(true)
    click('close')
    click('reset')
    click('restart')
    expect(view().defeat).toBeFalsy()
    expect(view().round).toBe(1)
    expect(view().participants.every((p) => p.hp === p.profile.maxHp)).toBe(true)
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})
