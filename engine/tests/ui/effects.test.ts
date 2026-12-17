import { afterEach, expect, test, vi } from 'vitest'
import type { GameObjects, Scene } from 'phaser'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { BoardEvents, CombatEffects, healthBar } from '../../src/ui/effects'

function gameWith(...faces: number[]) {
  return session(loadContent(), () => faces.shift()!)
}

test('промінь чекає закриття кубиків, влучає на старому гексі рівно один раз, далі поштовх', () => {
  const game = gameWith(20, 1, 1, 1, 1, 12, 3, 1)
  const queue = new BoardEvents()
  game.attack('thug_1')
  expect(queue.take(game.view, true)).toBeUndefined()
  game.damage()
  expect(queue.take(game.view, true)).toBeUndefined()
  expect(queue.take(game.view, true)).toBeUndefined()
  game.push(true)
  const plan = queue.take(game.view, false)!
  expect(plan.startHexes.get('thug_1')).toBe('I5')
  expect(plan.steps).toMatchObject([
    { kind: 'attack', from: 'B5', to: 'I5', damage: 6, spell: true },
    { kind: 'step', from: 'I5', to: 'K5' },
  ])
  expect(queue.take(game.view, false)!.steps).toHaveLength(0)
})

test('промах дає один підпис, нова сутичка скидає відкладений результат', () => {
  const game = gameWith(20, 1, 1, 1, 1, 1, 1, 20, 1, 1, 1, 1)
  const queue = new BoardEvents()
  game.attack('thug_1')
  expect(queue.take(game.view, false)!.steps).toMatchObject([{ kind: 'attack', damage: 0, spell: true }])
  game.attack('thug_1')
  queue.take(game.view, true)
  game.reset()
  expect(queue.take(game.view, false)!.steps).toEqual([])
})

test('реакція Головоріза видима до кроку Шипа, навіть коли маршрут уже виконано', () => {
  const game = gameWith(10, 20, 15, 1, 1, 14, 4)
  const queue = new BoardEvents()
  game.plan('J5')
  game.confirm()
  queue.take(game.view, false)
  game.plan('J6')
  game.confirm()
  expect(game.view.active?.hex).toBe('J6')
  expect(queue.take(game.view, false)!.steps).toMatchObject([
    { kind: 'attack', from: 'I5', to: 'J5', reaction: true, damage: 6 },
    { kind: 'step', from: 'J5', to: 'J6' },
  ])
})

test('Укус зі спини та поштовх дають єдине число шкоди', () => {
  const game = gameWith(7, 17, 11, 10, 12, 12, 3, 20)
  const queue = new BoardEvents()
  game.plan('J5')
  game.confirm()
  game.bite('thug_1')
  queue.take(game.view, true)
  game.meleeRoll()
  queue.take(game.view, true)
  game.meleeRoll()
  queue.take(game.view, true)
  expect(queue.take(game.view, false)!.steps).toMatchObject([
    { kind: 'attack', from: 'J5', to: 'I5', damage: 6, spell: false },
    { kind: 'step', from: 'I5', to: 'G5' },
  ])
})

function brush() {
  return {
    clear: vi.fn().mockReturnThis(),
    fillStyle: vi.fn().mockReturnThis(),
    fillCircle: vi.fn().mockReturnThis(),
    fillTriangle: vi.fn().mockReturnThis(),
    lineStyle: vi.fn().mockReturnThis(),
    strokeCircle: vi.fn().mockReturnThis(),
    lineBetween: vi.fn().mockReturnThis(),
    fillRoundedRect: vi.fn().mockReturnThis(),
    fillRect: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(),
  }
}

test('шкала пропорційна HP, за 1 HP лишається видимою', () => {
  const bar = brush()
  for (const [hp, width] of [
    [38, 40],
    [19, 20],
    [1, 1],
  ]) {
    healthBar(bar as unknown as GameObjects.Graphics, hp, 38)
    expect(bar.fillRect.mock.calls.at(-1)![2]).toBe(width)
  }
})

afterEach(() => vi.unstubAllGlobals())

test.each([false, true])('удар після Ривка, зміна HP й зникнення числа, зменшений рух %s', (reduced) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  const game = gameWith(10, 2, 19, 7, 1, 14, 4)
  const plan = new BoardEvents().take(game.view, false)!
  const layer = brush()
  const label = {
    setDepth: vi.fn().mockReturnThis(),
    setOrigin: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(),
    setAlpha: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  }
  const text = vi.fn(() => label)
  const scene = { add: { graphics: () => layer, text } } as unknown as Scene
  const points = new Map(
    game.view.cells.map((c) => [c.hex, { x: c.q * 70 + c.r * 35 + 65, y: c.r * 60 + 70 }]),
  )
  const health = vi.fn(),
    finish = vi.fn()
  const fx = new CombatEffects(scene, points, new Map(), 2, health)
  fx.play(plan, true, finish)
  const hit = plan.steps.find((step) => step.kind === 'attack')!
  if (!reduced) {
    fx.update(hit.start)
    expect(health).not.toHaveBeenCalled()
    expect(text).not.toHaveBeenCalled()
    fx.update(165)
    expect(layer.fillStyle).toHaveBeenCalledWith(0xff202a, expect.any(Number))
  } else expect(layer.fillCircle).not.toHaveBeenCalled()
  expect(health).toHaveBeenCalledWith('shyp_1', 16)
  expect(text).toHaveBeenCalledTimes(1)
  expect(text.mock.calls[0]).toContain('−6')
  fx.update(680)
  if (!reduced) expect(label.setAlpha.mock.calls.at(-1)![0]).toBeLessThan(1)
  expect(label.destroy).not.toHaveBeenCalled()
  fx.update(350)
  expect(label.destroy).toHaveBeenCalledOnce()
  expect(finish).toHaveBeenCalledOnce()
})
