import { test, expect, vi } from 'vitest'
import { Alley } from '../../src/ui/board'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { center } from '../../src/ui/terrain'

vi.mock('phaser', () => ({
  Scene: class {},
  Math: {
    Vector2: class {
      constructor(
        public x: number,
        public y: number,
      ) {}
    },
  },
}))

function graphics() {
  return {
    clear: vi.fn().mockReturnThis(),
    fillStyle: vi.fn().mockReturnThis(),
    lineStyle: vi.fn().mockReturnThis(),
    fillPoints: vi.fn().mockReturnThis(),
    strokePoints: vi.fn().mockReturnThis(),
    fillRoundedRect: vi.fn().mockReturnThis(),
    fillRect: vi.fn().mockReturnThis(),
    fillCircle: vi.fn().mockReturnThis(),
    strokeCircle: vi.fn().mockReturnThis(),
    lineBetween: vi.fn().mockReturnThis(),
    fillTriangle: vi.fn().mockReturnThis(),
    setAngle: vi.fn().mockReturnThis(),
  }
}

test('сцена показує доступні цілі, два місця поштовху й прибирає переможеного ворога', () => {
  const data = loadContent()
  const rolls = [20, 1, 1, 1, 1, 20, 10, 10]
  const game = session(data, () => rolls.shift()!)
  const scene = new Alley(game.view, { pick: vi.fn(), rightClick: vi.fn(), point: vi.fn() })
  const overlay = graphics(),
    track = graphics()
  const container = vi.fn(() => ({
    setScale: vi.fn().mockReturnThis(),
    add: vi.fn().mockReturnThis(),
    setPosition: vi.fn(),
    destroy: vi.fn(),
  }))
  Object.assign(scene, {
    overlay,
    track,
    steps: { setVisible: vi.fn() },
    add: { graphics, container, text: () => ({ setOrigin: vi.fn() }) },
  })
  scene.draw(game.view, undefined, true)
  expect(overlay.fillPoints).toHaveBeenCalledTimes(2)
  expect(container).toHaveBeenCalledTimes(5)
  // Друга група графіки в контейнері — персональна шкала HP героя.
  expect(container.mock.results.map(({ value }) => value.add.mock.calls.length)).toEqual([2, 2, 1, 1, 1])
  scene.trace('I5')
  for (const hex of ['J5', 'K5']) {
    const { x, y } = center(data.cells[hex])
    expect(track.fillCircle).toHaveBeenCalledWith(x, y, 5)
  }
  const enemy = container.mock.results[2].value
  game.attack('thug_1')
  game.damage()
  container.mockClear()
  overlay.fillPoints.mockClear()
  scene.draw(game.view, undefined, true)
  expect(enemy.destroy).toHaveBeenCalledOnce()
  expect(container).toHaveBeenCalledTimes(4)
  expect(overlay.fillPoints).toHaveBeenCalledTimes(1)
})

test('на зайнятому Шипом гексі позначка Діоніса ширша за фігурку й не зникає від наведення', () => {
  const data = loadContent()
  data.spawns[4].hex = 'H5'
  const rolls = [20, 11, 1, 1, 1]
  const game = session(data, () => rolls.shift()!)
  game.plan('B4')
  game.confirm()
  game.endTurn()
  game.plan('B5')
  game.confirm()
  expect(game.view.active?.hex).toBe('B5')
  const scene = new Alley(game.view, { pick: vi.fn(), rightClick: vi.fn(), point: vi.fn() })
  const sights = graphics()
  Object.assign(scene, {
    overlay: graphics(),
    sights,
    track: graphics(),
    steps: { setVisible: vi.fn() },
    displayed: game.view,
  })
  scene.draw(game.view)
  scene.trace('B5')
  const { x, y } = center(data.cells.B5)
  expect(sights.fillStyle).toHaveBeenCalledWith(0xbb162e, expect.any(Number))
  expect(sights.strokeCircle).toHaveBeenCalledWith(x, y, 28)
  expect(sights.clear).toHaveBeenCalledOnce()
})
