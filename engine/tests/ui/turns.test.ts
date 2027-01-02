// @vitest-environment happy-dom
import { expect, test, vi, afterEach, beforeEach } from 'vitest'
import type { View } from '../../src/app'
import { loadContent } from '../../src/content'
import { mount } from '../../src/ui'
import { newMap, openMap, paint, place } from '../../src/editor/model'

beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: true })))
afterEach(() => vi.unstubAllGlobals())

function mountFight(root: HTMLElement, content: ReturnType<typeof loadContent>) {
  const unmount = mount(root, content)
  root.querySelector<HTMLButtonElement>('[data-click=enterBattle]')!.click()
  return unmount
}

const board = vi.hoisted(() => ({ rightClick: vi.fn(), pick: vi.fn(), draw: vi.fn() }))
vi.mock('../../src/ui/terrain', () => ({ terrainName: () => 'Перешкода' }))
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
  const unmount = mountFight(root, loadContent())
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
  const unmount = mountFight(root, loadContent())
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (cmd: string) => query(`[data-click="${cmd}"]`).click()
  const active = () => (board.draw.mock.calls.at(-1)![0] as View).active
  try {
    const portraits = Array.from(root.querySelectorAll('.turn img.painted'), (img) => img.getAttribute('src'))
    expect(portraits).toHaveLength(5)
    expect(new Set(portraits).size).toBe(5)
    expect(query('#turns').textContent).not.toContain('@')
    expect(query('.turn[aria-current=true]').textContent).toBe('13')
    expect(query('.turn[aria-current=true]').title).toBe('Шип · 10 + 3 = 13')
    query('.turn[aria-current=true] img').click()
    expect(query('dialog').textContent).toContain('10 + 3 = 13')
    expect(Array.from(root.querySelectorAll('.rolls img.painted'), (img) => img.getAttribute('src'))).toEqual(portraits)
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
    expect(query('.turn[aria-current=true] img').getAttribute('src')).toContain('dionys.webp')
    click('log')
    expect(query('dialog').textContent).toContain('Стрілець → Шип · Лук')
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
    click('enterBattle')
    expect(query('#round').textContent).toBe('01')
    expect(query('.turn[aria-current=true]').textContent).toBe('4')
    expect(query('.turn[aria-current=true] img').getAttribute('src')).toContain('shyp.webp')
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
  const unmount = mountFight(root, loadContent())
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
    board.pick('I5')
    click('attack')
    expect(query('.die strong').textContent).toBe('10')
    expect(query('dialog').textContent).toContain('Влучання')
    expect(query('.combat-result.success .result-icon').textContent).toBe('✓')
    expect(query('.event-description').textContent).toBeTruthy()
    expect(query('[data-click=close]').hidden).toBe(true)
    expect(query('dialog').dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false)
    click('damage')
    expect(view().participants[2].hp).toBe(view().participants[2].profile.maxHp - 8)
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
    expect(query('#prompt').textContent).toContain('поза дальністю')
    expect(root.querySelector('dialog')?.open).toBe(false)
    board.pick('C5')
    random.mockReturnValue(0.99)
    click('attack')
    click('damage')
    expect(query('dialog').textContent).toContain('Вибув')
    click('close')
    expect(query('#spell').hasAttribute('disabled')).toBe(true)
    expect(view().participants[2].hp).toBe(view().participants[2].profile.maxHp - 8)
    expect(view().participants[3].hp).toBe(0)
    click('log')
    expect(query('dialog').textContent).toContain(description)
    expect(query('dialog').textContent).toContain(
      '2d20 [10, 10] · Перешкода → 10 +3 (Харизма) +3 (Майстерність) = 16',
    )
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

test('копія журналу показує шкоду перед Люттю та пояснює блокування лише для живої цілі', async () => {
  const data = loadContent()
  data.cells.J5.blocksMovement = true
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.65).mockReturnValueOnce(0.99)
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  const unmount = mountFight(root, data)
  const click = (cmd: string) => root.querySelector<HTMLElement>(`[data-click="${cmd}"]`)!.click()
  try {
    click('spell')
    const reason = 'Поштовх неможливий — перешкода на J5'
    for (let i = 0; i < 2; i++) {
      board.pick('I5')
      expect(root.querySelector('dialog')?.textContent).toContain(reason)
      click('attack')
      click('damage')
      click('close')
    }
    click('log')
    click('copyLog')
    await Promise.resolve()
    const lines = write.mock.calls[0][0].split('\n')
    const damage = lines.findIndex((s) => s.includes('Шкода · 1d10 [7]'))
    const rage = lines.indexOf('Головоріз впадає в лють')
    expect(damage).toBeGreaterThan(0)
    expect(rage).toBeGreaterThan(damage)
    expect(lines.filter((s) => s.includes(reason))).toHaveLength(1)
    expect(lines.findIndex((s) => s.includes(reason))).toBeLessThan(lines.findIndex((s) => s.includes('0 HP')))
  } finally {
    write.mockRestore()
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('вільні кидки відображають обидві грані й залишають хід без змін', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mountFight(root, loadContent())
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

test('падіння з’являється після шкоди критичного Укусу, без перевірки поштовху', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const data = loadContent()
  data.spawns[2].hex = 'D6'
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mountFight(root, data)
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (cmd: string) => query(`[data-click="${cmd}"]`).click()
  try {
    click('bite')
    board.pick('D6')
    random.mockReturnValueOnce(0.99)
    click('melee')
    expect(query('.combat-result').textContent).toContain('Критичне влучання')
    expect(query('.combat-result').textContent).not.toContain('з ніг')
    click('melee')
    expect(query('.combat-result').textContent).toContain('з ніг')
    expect(query('dialog').textContent).not.toContain('1d100')
    click('close')
    expect(root.querySelector('#enemies')).toBeNull()
    board.pick('D6')
    expect(query('dialog').textContent).toContain('Збитий з ніг')
    click('close')
    click('log')
    expect(query('dialog').textContent).toContain('збиває ворога з ніг')
    expect(query('dialog').textContent).not.toMatch(/устояла|1d100/)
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
  const unmount = mountFight(root, loadContent())
  const query = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const click = (cmd: string) => query(`[data-click="${cmd}"]`).click()
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    expect(query('#bite').hasAttribute('disabled')).toBe(true)
    click('end')
    click('end')
    expect(view().active).toMatchObject({ instanceId: 'shyp_1', hp: 11 })
    expect(query('#combat-note').textContent).toContain('Головоріз → Шип')
    expect(query('aside').contains(query('#combat-note'))).toBe(true)
    expect(root.querySelector('.bar #combat-note')).toBeNull()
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
    expect(query('.combat-result').textContent).toContain('Ціль залишається на місці.')
    click('close')
    board.pick('B6')
    expect(query('#prompt').textContent).toContain('Атака при нагоді')
    board.pick('B6')
    expect(view().active).toMatchObject({ hex: 'B6', hp: 6 })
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
  const unmount = mountFight(root, data)
  const click = (cmd: string) => root.querySelector<HTMLElement>(`[data-click="${cmd}"]`)!.click()
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    expect(view().active?.profileId).toBe('shyp')
    click('end')
    expect(view().defeat).toBe(true)
    expect(root.querySelector('dialog')?.open).toBe(true)
    expect(root.querySelector('#dialog-title')?.textContent).toBe('Журнал подій')
    expect(root.querySelector('.journal-entries p')?.textContent).toContain('Поразка')
    expect(root.querySelector('[data-click=copyLog]')).toBeTruthy()
    expect(root.querySelector('[data-click=copyQA]')).toBeTruthy()
    expect(root.querySelector('dialog')?.textContent).toContain('Повторити сутичку?')
    click('close')
    click('log')
    expect(root.querySelector('dialog')?.textContent).toContain('Поразка')
    expect(view().defeat).toBe(true)
    click('close')
    click('reset')
    click('restart')
    click('enterBattle')
    expect(view().defeat).toBeFalsy()
    expect(view().round).toBe(1)
    expect(view().participants.every((p) => p.hp === p.profile.maxHp)).toBe(true)
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('перемога відкриває журнал після останнього удару, копія містить усі записи від ініціативи', async () => {
  const data = loadContent()
  data.spawns = data.spawns.slice(0, 3)
  data.profiles.thug.maxHp = 1
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45).mockReturnValueOnce(0.99)
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
  const unmount = mountFight(root, data)
  const click = (cmd: string) => root.querySelector<HTMLElement>(`[data-click="${cmd}"]`)!.click()
  try {
    click('spell')
    board.pick('I5')
    click('attack')
    click('damage')
    expect(root.querySelector('dialog')?.open).toBe(true)
    expect(root.querySelector('#dialog-title')?.textContent).toBe('Журнал подій')
    const entries = Array.from(root.querySelectorAll('.journal-entries p'), (p) => p.textContent)
    expect(entries[0]).toContain('Перемога')
    expect(entries.at(-1)).toContain('Ініціатива')
    expect(write).not.toHaveBeenCalled()
    click('copyLog')
    await Promise.resolve()
    expect(write).toHaveBeenCalledTimes(1)
    const lines = write.mock.calls[0][0].split('\n')
    expect(lines[0]).toContain(data.name)
    expect(lines.slice(1)).toEqual([...entries].reverse())
    expect(lines.some((line) => line.includes('Шкода') && line.includes('0 HP'))).toBe(true)
    expect(root.querySelector('[data-click=copyLog]')?.textContent).toContain('Скопійовано')
    click('copyQA')
    await Promise.resolve()
    const trace = write.mock.calls[1][0]
    expect(trace).toContain('Fey Warlock QA v1')
    expect(trace).toContain('R1 victory')
    expect(trace).toContain('blast #1')
    expect(trace).toContain('@I5 HP=0')
    expect(root.querySelector('.journal-entries')?.textContent).not.toContain('QA v1')
    expect(root.querySelector('[data-click=copyLog]')?.textContent).toContain('Скопіювати')
    write.mockRejectedValueOnce(new Error('denied'))
    click('copyQA')
    await Promise.resolve()
    expect(root.querySelector('textarea')!.value).toBe(trace)
    click('copyLog')
    await Promise.resolve()
    expect(root.querySelector('textarea')!.value).toBe('')
    expect(write.mock.calls.at(-1)![0]).toBe(lines.join('\n'))
    click('close')
    click('log')
    expect(root.querySelector('.journal-entries p')?.textContent).toBe(entries[0])
    click('restart')
    click('enterBattle')
    click('log')
    expect(root.querySelector('.journal-entries')?.textContent).not.toContain('Перемога')
    expect(root.querySelector('[data-click=copyQA]')).toBeNull()
  } finally {
    write.mockRestore()
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('якщо буфер обміну недоступний, журнал під час бою виділений для ручного копіювання', async () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
  const unmount = mountFight(root, loadContent())
  try {
    root.querySelector<HTMLButtonElement>('[data-click=log]')!.click()
    expect(root.querySelector('.journal-replay')).toBeNull()
    expect(root.querySelector('[data-click=copyQA]')).toBeNull()
    root.querySelector<HTMLButtonElement>('[data-click=copyLog]')!.click()
    await Promise.resolve()
    const field = root.querySelector('textarea')!
    expect(field.parentElement?.hidden).toBe(false)
    expect(field.value).toContain('Ініціатива')
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(field.value.length)
  } finally {
    write.mockRestore()
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('втеча останнього супротивника також відкриває журнал з єдиним записом перемоги', () => {
  const data = loadContent()
  data.spawns = data.spawns.filter((u) => u.side === 'heroes' || u.profileId === 'cautious_fighter')
  data.profiles.cautious_fighter.maxHp = 1
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const unmount = mountFight(root, data)
  try {
    root.querySelector<HTMLButtonElement>('[data-click=end]')!.click()
    const text = root.querySelector('.journal-entries')?.textContent
    expect(text?.match(/Перемога/g)).toHaveLength(1)
    expect(text).toContain('Вбивця втік')
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('приховані портрети ворогів і кидки, далі послідовна поява черги та ходи', () => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const root = document.createElement('div')
  document.body.append(root)
  const rolls = [0.06, 0.21, 0.61, 0.91, 0.06, 0.51, 0.55, 0.61, 0.72]
  const random = vi.spyOn(Math, 'random').mockImplementation(() => rolls.shift() ?? 0)
  const unmount = mount(root, loadContent())
  const current = () => board.draw.mock.calls.at(-1)![0] as View
  const click = (cmd: string) => root.querySelector<HTMLButtonElement>(`[data-click="${cmd}"]`)!.click()
  try {
    const dialog = root.querySelector('dialog')!
    expect(dialog.open).toBe(true)
    expect(dialog.querySelectorAll('.portrait img.painted')).toHaveLength(2)
    expect(dialog.querySelectorAll('.enemy .unknown-portrait')).toHaveLength(3)
    expect(dialog.querySelectorAll('.enemy .archetype-badge')).toHaveLength(0)
    expect(dialog.querySelectorAll('.heroes .archetype-badge')).toHaveLength(0)
    expect(dialog.querySelectorAll('.portrait b')).toHaveLength(0)
    expect(dialog.querySelectorAll('.initiative-die')).toHaveLength(5)
    expect(dialog.querySelectorAll('.initiative-roll.rolled')).toHaveLength(0)
    expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(false)
    vi.advanceTimersByTime(1100)
    expect(dialog.querySelectorAll('.initiative-roll.rolled')).toHaveLength(1)
    vi.advanceTimersByTime(9000)
    expect(dialog.querySelectorAll('.initiative-roll.rolled')).toHaveLength(5)
    expect(dialog.querySelector('.initiative-first')?.textContent).toContain('Невідомий ворог')
    expect(random).toHaveBeenCalledTimes(5)
    expect(current().events).toEqual([])
    expect(current().active).toBeUndefined()
    const expectedPortraits = [...root.querySelectorAll('.turn')].slice(0, 3).map((t) =>
      t.querySelector('img.painted')?.getAttribute('src'))
    click('enterBattle')
    expect(dialog.open).toBe(false)
    expect(root.inert).toBe(true)
    vi.advanceTimersByTime(430)
    const revealed = root.querySelectorAll('.turn.revealed')
    expect(Array.from(revealed, (t) => t.textContent)).toEqual(['21', '14', '8'])
    expect(Array.from(revealed, (t) => t.querySelector('img.painted')?.getAttribute('src')))
      .toEqual(expectedPortraits)
    click('end')
    board.pick('D6')
    expect(random).toHaveBeenCalledTimes(5)
    vi.advanceTimersByTime(480)
    expect(root.querySelectorAll('.turn.revealed')).toHaveLength(5)
    expect(current().active).toBeUndefined()
    vi.advanceTimersByTime(600)
    expect(root.inert).toBe(false)
    expect(current().active?.profileId).toBe('shyp')
    expect(random).toHaveBeenCalledTimes(9)
    click('log')
    expect(dialog.textContent).toContain('Вбивця · 19 + 2 = 21')
    expect(dialog.textContent).toContain('Вбивця → Діоніс')
  } finally {
    unmount()
    random.mockRestore()
    vi.useRealTimers()
    root.remove()
  }
})

test('Туманний Крок показує ліміт, дозволяє змінити вибір і скасувати до підтвердження', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45).mockReturnValueOnce(0.99)
  const unmount = mountFight(root, loadContent())
  const control = (id: string) => root.querySelector<HTMLButtonElement>(`[data-click="${id}"]`)!
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    expect(control('mistyStep').textContent).toContain('1/1')
    control('mistyStep').click()
    board.pick('C6')
    expect(root.querySelector<HTMLElement>('#buttons')!.hidden).toBe(true)
    board.pick('H5')
    expect(view().active?.hex).toBe('B5')
    board.rightClick('H5')
    expect(control('mistyStep').disabled).toBe(false)
    control('mistyStep').click()
    board.pick('H5')
    board.pick('D5')
    expect(root.querySelector('#prompt')?.textContent).toContain('B5 → D5')
    board.pick('D5')
    expect(view().active).toMatchObject({ hex: 'D5', movementFt: 30, actionAvailable: true })
    expect(control('mistyStep').textContent).toContain('0/1')
    expect(control('mistyStep').disabled).toBe(true)
    expect(control('spell').disabled).toBe(false)
    control('log').click()
    expect(root.querySelector('dialog')?.textContent).toContain('Туманний Крок · B5 → D5 · Бонусна дія')
    control('close').click()
    control('reset').click()
    control('restart').click()
    control('enterBattle').click()
    expect(control('mistyStep').hidden).toBe(true)
    control('end').click()
    expect(control('mistyStep').textContent).toContain('1/1')
    control('mistyStep').click()
    board.pick('D5')
    control('confirm').click()
    expect(view().active?.hex).toBe('D5')
    expect(view().events.some((event) => event.kind === 'strike')).toBe(false)
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('попередження про приціл до підтвердження Кроку та постріл у журналі після появи', () => {
  const data = loadContent()
  data.spawns[4].hex = 'H5'
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45).mockReturnValueOnce(0.99)
  const unmount = mountFight(root, data)
  try {
    board.pick('B4')
    board.pick('B4')
    root.querySelector<HTMLButtonElement>('#mistyStep')!.click()
    board.pick('B5')
    expect(root.querySelector('#prompt.danger')?.textContent).toContain('Під прицілом')
    board.pick('B5')
    const view = board.draw.mock.calls.at(-1)![0] as View
    expect(view.active).toMatchObject({ hex: 'B5', hp: 32, movementFt: 25, bonusActionAvailable: false })
    expect(view.events[0].kind).toBe('mistyStep')
    expect(view.events[1]).toMatchObject({
      kind: 'strike',
      melee: { strike: { reaction: true, ranged: true } },
    })
    root.querySelector<HTMLButtonElement>('[data-click=log]')!.click()
    expect(root.querySelector('dialog')?.textContent).toContain('Насторожі · Лук · B5')
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('Діоніс окремо вибирає кинджал і Постріл, перегляд удару не витрачає дію', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const data = loadContent()
  data.spawns[2].hex = 'C5'
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.65).mockReturnValueOnce(0.99)
  const unmount = mountFight(root, data)
  const button = (cmd: string) => root.querySelector<HTMLButtonElement>(`[data-click="${cmd}"]`)!
  const dialog = root.querySelector('dialog')!
  try {
    expect(button('dagger').hidden).toBe(false)
    expect(button('bite').hidden).toBe(true)
    button('dagger').click()
    board.pick('H4')
    expect(dialog.open).toBe(false)
    board.pick('C5')
    expect(dialog.textContent).toContain('Діоніс → Головоріз')
    expect(dialog.textContent).toContain('Удар кинджалом · 1 дія')
    expect(dialog.textContent).toContain('Спритність')
    expect(dialog.textContent).toContain('Майстерність')
    button('close').click()
    button('stop').click()
    expect(button('spell').disabled).toBe(false)
    button('spell').click()
    board.pick('C5')
    expect(dialog.textContent).toContain('Промінь')
    button('close').click()
    button('stop').click()
    button('dagger').click()
    board.pick('C5')
    button('melee').click()
    expect(button('melee').textContent).toContain('1d4')
    button('melee').click()
    expect(dialog.textContent).toContain('4 шкоди')
    button('close').click()
    for (const id of ['spell', 'dagger', 'disengage']) expect(button(id).disabled).toBe(true)
    expect(button('mistyStep').disabled).toBe(false)
    button('log').click()
    expect(dialog.textContent).toContain('Діоніс → Головоріз · Удар кинджалом')
    expect(dialog.textContent).not.toContain('Атака при нагоді')
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('невдалий Нюх не видає пастку в журналі та витрачає дію', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45)
  const content = loadContent()
  content.traps = [{ hex: 'D6', hasScent: true }]
  const unmount = mountFight(root, content)
  try {
    const scent = root.querySelector<HTMLButtonElement>('#scent')!
    expect(scent.hidden).toBe(false)
    random.mockReturnValue(0.9)
    scent.click()
    expect(scent.disabled).toBe(true)
    expect(root.textContent).toContain('Нюх Шипа · Нічого не виявлено')
    expect(root.textContent).not.toContain('Пастка · D6')
    expect(root.querySelector<HTMLButtonElement>('#disengage')!.disabled).toBe(true)
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test('Ріст Шипів показує межі, скасовується без витрат і створює зону лише після підтвердження', () => {
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.45).mockReturnValueOnce(0.99)
  const unmount = mountFight(root, loadContent())
  const button = (id: string) => root.querySelector<HTMLButtonElement>(`[data-click="${id}"]`)!
  const view = () => board.draw.mock.calls.at(-1)![0] as View
  try {
    const slots = () => root.querySelector('#heroes .pact-slots')!
    expect(root.querySelectorAll('#heroes .pact-slots')).toHaveLength(1)
    expect(slots().textContent).toContain('2/2')
    expect(slots().querySelectorAll('.filled')).toHaveLength(2)
    const area = view().growth!.targets.get('D5')!
    button('growth').click()
    board.pick('D5')
    expect(root.querySelector('#prompt')?.textContent).toContain('Гексів у зоні: ' + area.length)
    board.rightClick('D5')
    expect(view().spikes).toBeUndefined()
    expect(view().growth?.slots).toBe(2)
    expect(view().active?.actionAvailable).toBe(true)
    button('growth').click()
    board.pick('C6')
    board.pick('D5')
    button('confirm').click()
    expect(view().spikes).toMatchObject({ center: 'D5', hexes: area })
    expect(view().growth?.slots).toBe(1)
    expect(slots().textContent).toContain('1/2')
    expect(slots().querySelectorAll('.filled')).toHaveLength(1)
    expect(slots().querySelectorAll('.pact-gem')).toHaveLength(2)
    expect(view().active?.actionAvailable).toBe(false)
    expect(button('growth').disabled).toBe(true)
    expect(button('mistyStep').disabled).toBe(false)
    button('mistyStep').click()
    board.pick('C5')
    button('confirm').click()
    expect(view().active?.hex).toBe('C5')
    expect(view().spikes?.hexes).toEqual(area)
    expect(slots().textContent).toContain('1/2')
    expect(button('mistyStep').disabled).toBe(true)
    expect(root.querySelector('#zone')?.textContent).toContain('Концентрація · Ріст Шипів · D5 · ще 3 ходи')
  } finally {
    unmount()
    random.mockRestore()
    root.remove()
  }
})

test.each([false, true])('журнал показує перевірку шипів лише для видимого ворога, невидимість = %s', invisible => {
  const map = newMap()
  place(map, 'B5', 'dionys')
  place(map, 'B7', 'shyp')
  const thug = place(map, 'J5', 'thug')!
  thug.invisible = invisible
  thug.orders = [{ turn: 1, action: 'move', hex: 'B6' }]
  for (const hex of ['I4', 'I5', 'I6']) paint(map, hex, 'house')
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.1)
    .mockReturnValueOnce(0.99).mockReturnValueOnce(0.01).mockReturnValueOnce(0.6)
  const unmount = mountFight(root, openMap(map).content)
  const click = (id: string) => root.querySelector<HTMLButtonElement>(`[data-click="${id}"]`)!.click()
  try {
    click('growth')
    board.pick('F5')
    click('confirm')
    click('end')
    const view = board.draw.mock.calls.at(-1)![0] as View
    expect(view.events.find(e => e.kind === 'spotSpikes')).toMatchObject({ success: false })
    click('log')
    const log = root.querySelector('.journal-entries')!.textContent!
    if (invisible) {
      expect(log).not.toMatch(/Уважність|Головоріз|Не помічає|G7/)
      expect(log).toContain('Потаємні переміщення')
    } else {
      expect(log).toMatch(/Головоріз · Уважність · 1d20.*проти DC 14 · Не помічає шипів/)
      expect(log).toContain('Шипи · G7')
      expect(log).toContain('стоїть на місці, щоб не поранитися об шипи')
    }
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})

test.each([false, true])('вибуття від шипів у журналі залежить від видимості ворога, невидимість = %s', invisible => {
  const map = newMap()
  place(map, 'B5', 'dionys')
  place(map, 'B7', 'shyp')
  const thug = place(map, 'J5', 'thug')!
  thug.invisible = invisible
  thug.orders = [{ turn: 1, action: 'move', hex: 'B6' }]
  for (const hex of ['I4', 'I5', 'I6']) paint(map, hex, 'house')
  const content = openMap(map).content
  content.profiles.thug.maxHp = 2
  const root = document.createElement('div')
  document.body.append(root)
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.1)
    .mockReturnValueOnce(0.99).mockReturnValueOnce(0.01).mockReturnValueOnce(0.6)
  const unmount = mountFight(root, content)
  const click = (id: string) => root.querySelector<HTMLButtonElement>(`[data-click="${id}"]`)!.click()
  try {
    click('growth')
    board.pick('F5')
    click('confirm')
    click('end')
    const view = board.draw.mock.calls.at(-1)![0] as View
    expect(view.events.find(e => e.kind === 'thorns')).toMatchObject({ hp: 0 })
    const log = root.querySelector('.journal-entries')!.textContent!
    if (invisible) {
      expect(log).not.toMatch(/Головоріз|Шипи · G7|0 HP/)
    } else {
      expect(log).toMatch(/Головоріз · Шипи · G7.*0 HP/)
      expect(log).toMatch(/обливається кров’ю|хрипить|кривавий слід/)
    }
    expect(log).toContain('Перемога')
  } finally {
    random.mockRestore()
    unmount()
    root.remove()
  }
})
