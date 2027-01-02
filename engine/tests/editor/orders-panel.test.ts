// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { mountEditor } from '../../src/editor'

vi.mock('../../src/ui', () => ({ mount: vi.fn() }))
vi.mock('../../src/ui/terrain', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/ui/terrain')>()),
  paintTerrain: vi.fn(),
}))
vi.mock('phaser', () => ({
  Math: {
    Vector2: class {
      constructor(
        public x: number,
        public y: number,
      ) {}
    },
  },
}))

function withEditor(check: (get: (selector: string) => HTMLElement) => void) {
  const root = document.createElement('div')
  document.body.append(root)
  const get = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    scale() {},
    translate() {},
    setTransform() {},
    clearRect() {},
  } as unknown as CanvasRenderingContext2D)
  try {
    mountEditor(root)
    get('[data-hex=H4]').click()
    check(get)
  } finally {
    root.remove()
    localStorage.clear()
    context.mockRestore()
  }
}

test('перейменування мапи не перериває перший клік на «Накази»', () => {
  withEditor((get) => {
    const panel = get('#enemy-orders')
    const toggle = get('[data-action=orders]')
    const name = get('.ed-name input') as HTMLInputElement
    name.focus()
    name.value = 'Засідка'
    toggle.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    name.dispatchEvent(new Event('change', { bubbles: true }))
    toggle.click()
    expect(panel.hidden).toBe(false)
    expect(document.activeElement).toBe(panel)
    expect(get('[data-action=orders]').getAttribute('aria-expanded')).toBe('true')
    get('[data-action=saveOrder]').click()
    expect(panel.querySelector('[data-edit="1"]')?.textContent).toContain('Завершити хід')
    get('[data-action=closeOrders]').click()
    expect(panel.hidden).toBe(true)
    expect(document.activeElement).toBe(get('[data-action=orders]'))
    expect(name.value).toBe('Засідка')
    get('[data-action=undo]').click()
    expect(name.value).toBe('Засідка')
    get('[data-action=undo]').click()
    expect(name.value).toContain('Солоний провулок')
  })
})

test('маршрут задається в наказах, кроки нумеруються, скасування не змінює збережений шлях', () => {
  withEditor((get) => {
    expect(get('[data-action=route]')).toBeNull()
    get('[data-action=orders]').click()
    get('[data-action=saveOrder]').click()
    const select = get('.ed-orders select') as HTMLSelectElement
    select.value = 'route'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    expect(get('[data-action=saveOrder]').hasAttribute('disabled')).toBe(true)
    get('[data-hex=G4]').click()
    get('[data-hex=F4]').click()
    expect(get('[data-hex=F4] span').textContent).toBe('2')
    get('[data-action=saveOrder]').click()
    get('[data-edit="2"]').click()
    get('[data-action=undoStep]').click()
    expect(get('[data-hex=F4] span')).toBeNull()
    get('[data-action=cancelOrder]').click()
    get('[data-edit="2"]').click()
    expect(get('.ed-path strong').textContent).toBe('G4 → F4')
  })
})

test('портрет вибирається для окремого ворога й зберігається у чернетці разом із позицією', () => {
  withEditor((get) => {
    const gnome = '[data-portrait="assassin_dwarf"]'
    const random = '[data-portrait=""]'
    const token = '[data-hex=H4] b'
    const original = get(token).getAttribute('style')
    expect(get(random).getAttribute('aria-pressed')).toBe('true')
    get(gnome).click()
    expect(get(gnome).getAttribute('aria-pressed')).toBe('true')
    const chosen = get(token).getAttribute('style')
    expect(chosen).not.toBe(original)
    expect(chosen).toContain('assassin_dwarf')
    const savedEnemy = () =>
      JSON.parse(localStorage.getItem('fey-warlock.editor.v1')!).enemies.find(
        (enemy: { hex: string }) => enemy.hex === 'H4',
      )
    expect(savedEnemy().portraitId).toBe('assassin_dwarf')
    get(random).click()
    expect(get(random).getAttribute('aria-pressed')).toBe('true')
    expect(savedEnemy().portraitId).toBeUndefined()
    get('[data-action=undo]').click()
    expect(get(token).getAttribute('style')).toBe(chosen)
  })
})

test('огляд у редакторі враховує зміни укриття, вибір спостерігача і напрям погляду', () => {
  withEditor((get) => {
    get('[data-action=port]').click()
    get('[data-sight=heroes]').click()
    expect(get('.ed-sight output').textContent).toBe('Видно ворогів 3 із 3')
    get('[data-tool=house]').click()
    get('[data-hex=H5]').click()
    expect(get('.ed-sight output').textContent).toBe('Видно ворогів 1 із 3')
    expect(get('[data-hex=L5]').classList.contains('ed-unseen')).toBe(true)
    get('[data-sight=enemies]').click()
    expect(get('[data-hex=E5]').getAttribute('aria-label')).toContain('Вбивця (H4)')
    get('[data-action=undo]').click()
    const select = get('.ed-sight select') as HTMLSelectElement
    select.value = 'dionys_1'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    get('[data-facing="3"]').click()
    expect(get('[data-hex=H4]').classList.contains('ed-lit')).toBe(true)
    expect(get('[data-hex=H4]').classList.contains('ed-unseen')).toBe(true)
    get('[data-sight=off]').click()
    expect(get('.ed-unseen')).toBeNull()
    expect(get('.ed-fog')).toBeNull()
  })
})
