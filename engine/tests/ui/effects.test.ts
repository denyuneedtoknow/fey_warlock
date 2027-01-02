import { afterEach, expect, test, vi } from 'vitest'
import type { GameObjects, Scene } from 'phaser'
import { session, view } from '../../src/app'
import { apply, createBattle, resolveRoll } from '../../src/core'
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
    { kind: 'step', from: 'I5', to: 'J5' },
    { kind: 'step', from: 'J5', to: 'K5' },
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
    { kind: 'step', from: 'I5', to: 'H5' },
    { kind: 'step', from: 'H5', to: 'G5' },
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

test('прихована фішка з’являється лише на видимому проміжному гексі', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const initial = gameWith(20, 1, 1, 1, 1).view
  const plan = new BoardEvents().take({
    ...initial,
    participants: initial.participants.map((u) => u.instanceId === 'archer_1' ? { ...u, hex: 'C1' } : u),
    events: [{ kind: 'move', actorId: 'archer_1', from: 'A1', path: ['B1', 'C1'], sight: [[], ['archer_1'], []] }],
  }, false)!
  const token = { setPosition: vi.fn() }
  const scene = { add: { graphics: brush } } as unknown as Scene
  const points = new Map([
    ['A1', { x: 100, y: 10 }],
    ['B1', { x: 200, y: 10 }],
    ['C1', { x: 300, y: 10 }],
  ])
  const sight = vi.fn()
  const effects = new CombatEffects(
    scene, points, new Map([['archer_1', token as unknown as GameObjects.Container]]), 1, vi.fn(), sight,
  )
  expect(plan.startSight).toEqual([])
  expect(plan.glimpses.has('archer_1')).toBe(true)
  effects.play(plan, false, vi.fn())
  effects.update(50)
  expect(sight).not.toHaveBeenCalled()
  effects.update(35)
  expect(sight).toHaveBeenLastCalledWith(['archer_1'])
  effects.update(50)
  expect(token.setPosition).toHaveBeenLastCalledWith(200, 10)
  effects.update(35)
  expect(sight).toHaveBeenLastCalledWith([])
})

test('Лють Головоріза показується один раз після удару й до поштовху', () => {
  const game = gameWith(20, 1, 1, 1, 1, 12, 7, 1)
  const queue = new BoardEvents()
  game.attack('thug_1')
  game.damage()
  queue.take(game.view, true)
  game.push(true)
  const plan = queue.take(game.view, false)!
  expect(plan.steps).toMatchObject([
    { kind: 'attack', damage: 10 },
    { kind: 'rage', actorId: 'thug_1' },
    { kind: 'step', from: 'I5', to: 'J5' },
    { kind: 'step', from: 'J5', to: 'K5' },
  ])
  expect(queue.take(game.view, false)?.steps).toEqual([])
})

test.each([false, true])(
  'Стрільці лютують синхронно й повертаються до звичного розміру, зменшений рух %s',
  (reduced) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
    const data = loadContent()
    data.spawns[3] = { ...data.spawns[4], instanceId: 'archer_2', hex: 'F2' }
    const faces = [20, 1, 1, 1, 1, 20, 10, 10]
    const game = session(data, () => faces.shift()!)
    game.attack('thug_1')
    game.damage()
    const plan = new BoardEvents().take(game.view, false)!
    const [hit, first, second] = plan.steps
    expect(first.kind).toBe('rage')
    expect(second.kind).toBe('rage')
    expect(first.start).toBe(hit.duration)
    expect(second.start).toBe(first.start)
    const tokens = new Map(
      ['archer_1', 'archer_2'].map((id, i) => [
        id,
        { x: 200 + i * 100, y: 120, setScale: vi.fn() } as unknown as GameObjects.Container,
      ]),
    )
    const layer = brush()
    const label = {
      setOrigin: vi.fn().mockReturnThis(),
      setScale: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      setAlpha: vi.fn(),
    }
    const scene = { add: { graphics: () => layer, text: () => label } } as unknown as Scene
    const points = new Map([
      ['B5', { x: 10, y: 10 }],
      ['I5', { x: 200, y: 10 }],
    ])
    const fx = new CombatEffects(scene, points, tokens, 2, vi.fn())
    const finish = vi.fn()
    fx.play(plan, false, finish)
    if (reduced) {
      for (const token of tokens.values()) expect(token.setScale).not.toHaveBeenCalled()
      expect(layer.fillCircle).not.toHaveBeenCalled()
    } else {
      fx.update(first.start + first.duration / 2)
      for (const token of tokens.values()) expect(token.setScale).toHaveBeenLastCalledWith(2.2)
      expect(layer.fillStyle).toHaveBeenCalledWith(0xff1824, 0.5)
      expect(layer.fillCircle).toHaveBeenCalledTimes(2)
      fx.update(first.duration / 2 + 20)
      for (const token of tokens.values()) expect(token.setScale).toHaveBeenLastCalledWith(2)
    }
    expect(finish).toHaveBeenCalledOnce()
  },
)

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
    expect(layer.fillStyle).toHaveBeenCalledWith(0xffffff, expect.any(Number))
    layer.fillStyle.mockClear()
    fx.update(170)
    expect(layer.fillStyle).not.toHaveBeenCalledWith(0xffffff, expect.any(Number))
  } else expect(layer.fillCircle).not.toHaveBeenCalled()
  expect(health).toHaveBeenCalledWith('shyp_1', 16)
  expect(text).toHaveBeenCalledTimes(1)
  expect(text.mock.calls[0]).toContain('−6hp')
  fx.update(680)
  if (!reduced) expect(label.setAlpha.mock.calls.at(-1)![0]).toBeLessThan(1)
  expect(label.destroy).not.toHaveBeenCalled()
  fx.update(350)
  expect(label.destroy).toHaveBeenCalledOnce()
  expect(finish).toHaveBeenCalledOnce()
})

function watchArena() {
  const data = loadContent()
  data.spawns[4].hex = 'H5'
  return data
}

test('приціл лишається на гексі до контакту стріли з ціллю під час транзиту', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const faces = [20, 1, 1, 1, 1, 1]
  const game = session(watchArena(), () => faces.shift()!)
  game.plan('B4')
  game.confirm()
  game.plan('A6')
  game.confirm()
  const plan = new BoardEvents().take(game.view, false)!
  const label = {
    setOrigin: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
  }
  const scene = { add: { graphics: brush, text: () => label } } as unknown as Scene
  const points = new Map(
    game.view.cells.map((c) => [c.hex, { x: c.q * 70 + c.r * 35 + 65, y: c.r * 60 + 70 }]),
  )
  const fx = new CombatEffects(scene, points, new Map(), 2, vi.fn())
  fx.play(plan, true, vi.fn())
  const shot = plan.steps.find((step) => step.kind === 'attack')!
  expect(fx.pendingWatch).toBe('B5')
  fx.update(shot.start + 50)
  expect(fx.pendingWatch).toBe('B5')
  fx.update(140)
  expect(fx.pendingWatch).toBeUndefined()
})

test.each([false, true])(
  'приціл летить зі Стрільця на B5 і розкривається з центру, зменшений рух %s',
  (reduced) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
    const faces = [20, 1, 1, 1, 1]
    const game = session(watchArena(), () => faces.shift()!)
    game.plan('B4')
    game.confirm()
    const queue = new BoardEvents()
    const plan = queue.take(game.view, false)!
    expect(plan.steps).toMatchObject([
      { kind: 'step', from: 'B5', to: 'B4' },
      { kind: 'watch', actorId: 'archer_1', from: 'H5', to: 'B5' },
    ])
    const [, cue] = plan.steps
    expect(cue.start).toBe(plan.steps[0].duration)
    expect(queue.take(game.view, false)?.steps).toEqual([])

    const layer = brush()
    const scene = { add: { graphics: () => layer } } as unknown as Scene
    const points = new Map(
      game.view.cells.map((c) => [c.hex, { x: c.q * 70 + c.r * 35 + 65, y: c.r * 60 + 70 }]),
    )
    const fx = new CombatEffects(scene, points, new Map(), 2, vi.fn())
    const finish = vi.fn()
    fx.play(plan, false, finish)
    if (reduced) {
      expect(layer.strokeCircle).not.toHaveBeenCalled()
      expect(fx.watchScale('B5')).toBe(1)
      expect(finish).toHaveBeenCalledOnce()
      return
    }
    const start = points.get('H5')!,
      end = points.get('B5')!
    expect(fx.watchScale('B5')).toBe(0)
    fx.update(cue.start + 25)
    expect(layer.strokeCircle).toHaveBeenCalledWith(start.x, start.y, 15)
    fx.update(200)
    const x = layer.strokeCircle.mock.calls.at(-1)![0]
    expect(x).toBeGreaterThan(end.x)
    expect(x).toBeLessThan(start.x)
    expect(fx.watchScale('B5')).toBe(0)
    fx.update(210)
    expect(layer.strokeCircle).toHaveBeenCalledWith(end.x, end.y, 15)
    expect(fx.watchScale('B5')).toBeGreaterThan(0)
    expect(fx.watchScale('B5')).toBeLessThan(1)
    fx.update(cue.duration - 435)
    expect(fx.watchScale('B5')).toBe(1)
    expect(finish).toHaveBeenCalledOnce()
  },
)

test('прицілювання починається відразу після втрати видимості, навіть у середині маршруту', () => {
  const battle = createBattle(watchArena(), [20, 1, 1, 1, 1])
  const result = apply(battle, {
    type: 'move',
    actorId: 'dionys_1',
    path: ['B4', 'B3', 'B2'],
    attemptId: 1,
    revision: 0,
  })
  expect(result.ok).toBe(true)
  const plan = new BoardEvents().take(view(result.state), false)!
  const watch = plan.steps.find((s) => s.kind === 'watch')!
  const next = plan.steps.find((s) => s.kind === 'step' && s.from === 'B4')!
  expect(watch.start).toBe(next.start)
  expect(plan.duration).toBe(watch.start + watch.duration)
})

test('Туманний Крок зникає на старті й з’являється в цілі без проміжних гексів', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const game = gameWith(20, 1, 1, 1, 1)
  game.planMistyStep('D5')
  game.confirm()
  const plan = new BoardEvents().take(game.view, false)!
  expect(plan.steps).toMatchObject([{ kind: 'mistyStep', from: 'B5', to: 'D5' }])
  const layer = brush()
  const scene = { add: { graphics: () => layer } } as unknown as Scene
  const points = new Map([
    ['B5', { x: 100, y: 10 }],
    ['D5', { x: 250, y: 10 }],
  ])
  const token = { setPosition: vi.fn(), setAlpha: vi.fn() }
  const fx = new CombatEffects(
    scene,
    points,
    new Map([['dionys_1', token as unknown as GameObjects.Container]]),
    1,
    vi.fn(),
  )
  const finish = vi.fn()
  fx.play(plan, true, finish)
  fx.update(plan.duration / 4)
  expect(token.setPosition).toHaveBeenLastCalledWith(100, 10)
  expect(token.setAlpha).toHaveBeenLastCalledWith(0.5)
  fx.update(plan.duration / 2)
  expect(token.setPosition).toHaveBeenLastCalledWith(250, 10)
  fx.update(plan.duration / 4)
  expect(token.setAlpha).toHaveBeenLastCalledWith(1)
  expect(finish).toHaveBeenCalledOnce()
})

test.each([false, true])('кожен видимий крок у шипах показує окрему шкоду, зменшений рух %s', reduced => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  const { view } = gameWith(20, 1, 1, 1, 1)
  const actorId = 'thug_1'
  const roll = resolveRoll({ die: 4, count: 2, mode: 'normal', bonuses: [] }, [2, 2])
  // Зона вже зникла в кінцевому стані. На F5 ворог ще був прихований.
  const plan = new BoardEvents().take({
    ...view,
    events: [
      { kind: 'move', actorId, from: 'E5', path: ['F5', 'G5', 'H5', 'I5'] },
      { kind: 'thorns', actorId, hex: 'F5', roll, hp: 10, visible: false },
      { kind: 'thorns', actorId, hex: 'G5', roll, hp: 8 },
      { kind: 'thorns', actorId, hex: 'H5', roll: resolveRoll(roll, [2, 3]), hp: 3 },
    ],
  }, false)!
  expect(plan.steps.filter(s => s.kind === 'step').map(s => s.duration)).toEqual([170, 170, 170, 85])
  const layer = brush()
  const label = {
    setDepth: vi.fn().mockReturnThis(), setOrigin: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(), setAlpha: vi.fn(), destroy: vi.fn(),
  }
  const text = vi.fn(() => label)
  const scene = { add: { graphics: () => layer, text } } as unknown as Scene
  const points = new Map(['E5', 'F5', 'G5', 'H5', 'I5'].map((hex, i) => [hex, { x: i * 70, y: 100 }]))
  const token = { x: 0, y: 0, setPosition(x: number, y: number) { this.x = x; this.y = y } }
  const fx = new CombatEffects(scene, points, new Map([[actorId, token as unknown as GameObjects.Container]]), 1, vi.fn())
  fx.play(plan, true, vi.fn())
  if (!reduced) {
    fx.update(330)
    expect(text).not.toHaveBeenCalled()
    expect(layer.fillCircle).not.toHaveBeenCalled()
    fx.update(20)
    expect(text).toHaveBeenCalledTimes(1)
    expect(layer.fillCircle).toHaveBeenLastCalledWith(token.x, 100, 23)
    expect(token.x).toBeGreaterThan(140)
    fx.update(170)
    expect(layer.fillCircle).toHaveBeenCalledTimes(2)
  } else expect(layer.fillCircle).not.toHaveBeenCalled()
  expect(text).toHaveBeenCalledTimes(2)
  expect(text).toHaveBeenCalledWith(140, 60, '−4hp', expect.objectContaining({ color: '#ff554f' }))
  expect(text).toHaveBeenCalledWith(210, 60, '−5hp', expect.objectContaining({ color: '#ff554f' }))
  fx.update(1000)
  expect(label.destroy).toHaveBeenCalledTimes(2)
})

test.each([false, true])('зупинка через шипи показує «!» тільки видимому ворогу, зменшений рух %s', (reduced) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  const wait = { kind: 'wait', actorId: 'thug_1', round: 1, reason: 'avoidingSpikes' } as const
  const current = {
    ...gameWith(20, 1, 1, 1, 1).view,
    events: [wait, { ...wait, actorId: 'archer_1', visible: false }, { ...wait, reason: 'noRoute' as const }],
  }
  const queue = new BoardEvents()
  const plan = queue.take(current, false)!
  expect(plan.steps).toMatchObject([{ kind: 'hesitate', actorId: 'thug_1', to: 'I5' }])
  expect(queue.take(current, false)!.steps).toHaveLength(0)
  expect(queue.take({ ...current, events: [{ ...wait, round: 2 }] }, false)!.steps).toHaveLength(1)
  const label = {
    setOrigin: vi.fn().mockReturnThis(), setScale: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(), setAlpha: vi.fn(), destroy: vi.fn(),
  }
  const text = vi.fn(() => label)
  const scene = { add: { graphics: brush, text } } as unknown as Scene
  const setPosition = vi.fn(), health = vi.fn()
  const tokens = new Map([['thug_1', { setPosition } as unknown as GameObjects.Container]])
  const fx = new CombatEffects(scene, new Map([['I5', { x: 300, y: 200 }]]), tokens, 1, health)
  fx.play(plan, true, vi.fn())
  fx.update(30)
  if (!reduced) expect(setPosition.mock.calls.at(-1)![0]).toBeGreaterThan(300)
  fx.update(400)
  expect(text).toHaveBeenCalledOnce()
  expect(text.mock.calls[0]).toContain('!')
  if (reduced) expect(setPosition).not.toHaveBeenCalled()
  else expect(setPosition).toHaveBeenLastCalledWith(300, 200)
  expect(health).not.toHaveBeenCalled()
  fx.update(1000)
  expect(label.destroy).toHaveBeenCalledOnce()
})
