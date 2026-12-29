import { test, expect, vi } from 'vitest'
import { Alley } from '../../src/ui/board'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { center, decorations } from '../../src/ui/terrain'
import { paintedPortraits } from '../../src/ui/portraits'
import { archetypeBadges } from '../../src/ui/archetypeBadges'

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

test('ліхтар автоматично займає протилежний від трави бік на всьому полі', () => {
  for (let i = 0; i < 96; i++) {
    const { grass, lamp } = decorations(i, ['grass', 'lantern'])
    expect(lamp).toBe(grass && grass.x < 0 ? 'right' : 'left')
    expect(decorations(i, ['grass'])).toEqual({ grass, lamp: undefined })
  }
  expect(decorations(14, ['lantern'])).toEqual({ grass: undefined, lamp: 'left' })
  expect(decorations(14, ['grass', 'lantern'])).toMatchObject({ grass: { x: -17 }, lamp: 'right' })
  expect(decorations(7, ['grass', 'lantern'])).toMatchObject({ grass: { x: 15 }, lamp: 'left' })
})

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
    setVisible: vi.fn(),
    destroy: vi.fn(),
  }))
  const image = vi.fn(() => ({
    setScale: vi.fn().mockReturnThis(),
    setDisplaySize: vi.fn().mockReturnThis(),
  }))
  const text = vi.fn(() => ({ setOrigin: vi.fn().mockReturnThis() }))
  Object.assign(scene, {
    overlay,
    track,
    steps: { setVisible: vi.fn() },
    textures: { exists: (key: string) => key.startsWith('archetype:')
      ? archetypeBadges.has(key.slice('archetype:'.length))
      : paintedPortraits.has(key.slice('token:'.length)) },
    add: { graphics, container, text, image },
  })
  scene.draw(game.view, undefined, 'blast')
  const visible = game.view.participants.filter((u) => u.visibleToHeroes)
  expect(image).toHaveBeenCalledTimes(visible.length * 2 - 2)
  for (const unit of visible) {
    expect(image).toHaveBeenCalledWith(0, 0, 'token:' + (unit.portraitId ?? unit.profileId))
    if (unit.side === 'enemies')
      expect(image).toHaveBeenCalledWith(0, 22, 'archetype:' + unit.profileId)
  }
  for (const unit of game.view.participants.filter((u) => !u.visibleToHeroes))
    expect(image).not.toHaveBeenCalledWith(0, 0, 'token:' + (unit.portraitId ?? unit.profileId))
  expect(text).not.toHaveBeenCalled()
  expect(overlay.fillPoints).toHaveBeenCalledTimes(2)
  expect(container).toHaveBeenCalledTimes(visible.length)
  // Після портрета й контуру додаємо шкалу HP героя або значок ворога.
  expect(container.mock.results.map(({ value }) => value.add.mock.calls.length)).toEqual(visible.map(() => 2))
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
  scene.draw(game.view, undefined, 'blast')
  expect(enemy.destroy).toHaveBeenCalledOnce()
  expect(container).toHaveBeenCalledTimes(visible.length - 1)
  expect(overlay.fillPoints).toHaveBeenCalledTimes(1)
})

test('приціл прихованого Стрільця не видає засідку, а видима мітка не зникає від наведення', () => {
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
  expect(sights.strokeCircle).not.toHaveBeenCalled()
  sights.clear.mockClear()
  Object.assign(scene, { visibleEnemies: new Set(['archer_1']) })
  scene.draw(game.view)
  scene.trace('B5')
  const { x, y } = center(data.cells.B5)
  expect(sights.fillStyle).toHaveBeenCalledWith(0xbb162e, expect.any(Number))
  expect(sights.strokeCircle).toHaveBeenCalledWith(x, y, 28)
  expect(sights.clear).toHaveBeenCalledOnce()
})
