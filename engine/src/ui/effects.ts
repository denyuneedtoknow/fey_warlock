import type { GameObjects, Scene } from 'phaser'
import type { Attack, CombatEvent, Hex } from '../contracts'
import type { View } from '../app'

type AttackCue = Attack & {
  kind: 'attack'
  spell: boolean
  reaction: boolean
  damage: number
  hp?: number
}
type Action = AttackCue | { kind: 'step'; actorId: string; from: Hex; to: Hex }
type Point = { x: number; y: number }
type Step = Action & { start: number; duration: number }

const contact = 150
const strikeTime = 430
const labelTime = 960

// Влучання і шкода можуть надійти в різних командах. Один ефект на
// завершену атаку, включно з промахом, незалежно від числа кидків.
function planEffects(events: CombatEvent[], view: View) {
  const startHexes = new Map<string, Hex>()
  const lastHexes = new Map<string, Hex>()
  const steps: Step[] = []
  let time = 0
  function place(id: string, hex: Hex) {
    if (!startHexes.has(id)) startHexes.set(id, hex)
    lastHexes.set(id, hex)
  }
  function add(action: Action, duration: number) {
    steps.push({ ...action, start: time, duration })
    time += duration
  }
  for (const event of events) {
    if (event.kind === 'move') {
      let from = event.from
      place(event.actorId, from)
      for (const to of event.path) {
        add({ kind: 'step', actorId: event.actorId, from, to }, 85)
        from = to
      }
      place(event.actorId, from)
      continue
    }
    let hit: AttackCue
    if (event.kind === 'blast') {
      hit = { ...event, kind: 'attack', spell: true, reaction: false }
    } else if (event.kind === 'strike' && (event.melee.step === 'damage' || event.roll.hit === 'miss')) {
      const { attackerId, targetId, from, to, reaction } = event.melee.strike
      hit = {
        kind: 'attack',
        attackerId,
        targetId,
        from,
        to,
        reaction,
        spell: false,
        damage: event.melee.step === 'damage' ? event.roll.total : 0,
        hp: event.hp,
      }
    } else continue
    place(hit.attackerId, hit.from)
    place(hit.targetId, hit.to)
    add(hit, strikeTime)
  }
  // Після вибору поштовху під час кидків спершу показуємо контакт
  // на старому гексі, потім відкидаємо ціль до її фактичної позиції.
  for (const unit of view.participants) {
    const from = lastHexes.get(unit.instanceId)
    if (unit.hp && from && from !== unit.hex)
      add({ kind: 'step', actorId: unit.instanceId, from, to: unit.hex }, 165)
  }
  return { startHexes, steps, duration: time }
}

// Вікно кубиків перекриває арену. Забираємо всі події лише після його
// закриття. Повторне малювання того самого стану не повторює удар.
export class BoardEvents {
  private seen?: View
  private pending: CombatEvent[] = []
  take(view: View, deferred: boolean) {
    if (this.seen?.attemptId !== view.attemptId) this.pending = []
    if (this.seen !== view) {
      this.pending.push(...view.events)
      this.seen = view
    }
    if (deferred) return
    const events = this.pending
    this.pending = []
    return planEffects(events, view)
  }
}

export function healthBar(g: GameObjects.Graphics, hp: number, max: number) {
  const ratio = Math.max(0, Math.min(1, hp / max))
  const color = ratio <= 0.25 ? 0xff7166 : ratio <= 0.5 ? 0xf2c467 : 0x76e6b2
  const width = ratio ? Math.max(1, Math.round(ratio * 40)) : 0
  g.clear().fillStyle(0x071416).fillRoundedRect(-22, 29, 44, 9, 3)
  g.fillStyle(0x493439).fillRect(-20, 31, 40, 5)
  if (width) g.fillStyle(color).fillRect(-20, 31, width, 5)
}

function drawStrike(g: GameObjects.Graphics, hit: AttackCue, from: Point, to: Point, elapsed: number) {
  const dx = to.x - from.x,
    dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  const ux = dx / length,
    uy = dy / length
  const reach = Math.min(1, elapsed / contact)
  const intensity = Math.min(1, (strikeTime - elapsed) / 220)
  const color = hit.spell ? 0xc990ff : hit.reaction ? 0xffb43d : 0xffead0
  const offset = hit.damage ? 0 : 29
  const x = from.x + ux * 24,
    y = from.y + uy * 24
  const ex = x + ux * (length - 43) * reach - uy * offset * reach
  const ey = y + uy * (length - 43) * reach + ux * offset * reach
  if (hit.spell) {
    g.lineStyle(13, 0x9f53ff, 0.26 * intensity).lineBetween(x, y, ex, ey)
    g.lineStyle(6, color, intensity).lineBetween(x, y, ex, ey)
    g.lineStyle(2, 0xfffaff, intensity).lineBetween(x, y, ex, ey)
    g.fillStyle(0xf0d7ff, intensity).fillCircle(ex, ey, 5)
  } else {
    g.fillStyle(color, intensity).fillTriangle(x - uy * 7, y + ux * 7, x + uy * 7, y - ux * 7, ex, ey)
    const sweep = 1 - Math.abs(2 * reach - 1)
    const sx = to.x - ux * 21 - uy * (offset + sweep * 6)
    const sy = to.y - uy * 21 + ux * (offset + sweep * 6)
    g.lineStyle(3, color, intensity).lineBetween(sx - uy * 14, sy + ux * 14, sx + uy * 14, sy - ux * 14)
    if (hit.reaction) g.lineStyle(2, color, intensity).strokeCircle(from.x, from.y, 29)
  }
  if (!hit.damage || elapsed < contact) return
  const progress = (elapsed - contact) / (strikeTime - contact)
  const flash = Math.pow(Math.cos(progress * Math.PI * 1.5), 2)
  g.fillStyle(0xff202a, flash * 0.68).fillCircle(to.x, to.y, 24)
  g.lineStyle(3, 0xff5149, intensity).strokeCircle(to.x, to.y, 25 + 9 * progress)
  for (let i = 0; i < 6; i++) {
    const angle = ((i + 0.5) * Math.PI) / 3
    const vx = Math.cos(angle),
      vy = Math.sin(angle)
    const inner = 22 + 16 * progress,
      outer = inner + 9 * intensity
    g.lineStyle(2, 0xffcf9a, intensity).lineBetween(
      to.x + inner * vx,
      to.y + inner * vy,
      to.x + outer * vx,
      to.y + outer * vy,
    )
  }
}

export class CombatEffects {
  private layer: GameObjects.Graphics
  private labels: { text: GameObjects.Text; y: number; age: number; reduced: boolean }[] = []
  private playing?: { steps: Step[]; elapsed: number; duration: number; finish: () => void }
  private onIdle?: () => void

  constructor(
    private scene: Scene,
    private positions: Map<Hex, Point>,
    private tokens: Map<string, GameObjects.Container>,
    private scale: number,
    private updateHealth: (id: string, hp: number) => void,
  ) {
    this.layer = scene.add.graphics().setScale(scale).setDepth(2)
  }

  private position(id: string, p: Point) {
    this.tokens.get(id)?.setPosition(p.x * this.scale, p.y * this.scale)
  }

  private label(hit: AttackCue, reduced: boolean) {
    const { x, y } = this.positions.get(hit.to)!
    const source = this.positions.get(hit.from)!
    const shift = source.y < y && Math.abs(source.x - x) < 50 ? Math.sign(x - source.x) * 22 : 0
    const top = y - 40
    const text = this.scene.add
      .text((x + shift) * this.scale, top * this.scale, hit.damage ? '−' + hit.damage : 'Промах', {
        fontFamily: 'IBM Plex Mono, monospace',
        fontStyle: 'bold',
        fontSize: hit.damage ? '26px' : '16px',
        resolution: this.scale,
        color: hit.damage ? '#ff8275' : '#f2dfb4',
        stroke: '#120e14',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setScale(this.scale)
      .setDepth(3)
    if (hit.damage && hit.hp !== undefined) this.updateHealth(hit.targetId, hit.hp)
    this.labels.push({ text, y: top, age: 0, reduced })
  }

  get busy() {
    return !!this.playing
  }

  after(callback: () => void) {
    if (this.playing || this.labels.length) this.onIdle = callback
    else callback()
  }

  play(plan: ReturnType<typeof planEffects>, reset: boolean, finish: () => void) {
    this.layer.clear()
    this.playing = undefined
    if (reset) {
      this.onIdle = undefined
      for (const { text } of this.labels) text.destroy()
      this.labels = []
    }
    if (!plan.steps.length) return finish()
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const step of plan.steps) if (step.kind === 'attack') this.label(step, true)
      return finish()
    }
    for (const [id, hex] of plan.startHexes) this.position(id, this.positions.get(hex)!)
    this.playing = { steps: plan.steps, elapsed: 0, duration: plan.duration, finish }
  }

  update(delta: number) {
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const label = this.labels[i]
      label.age += delta
      const t = Math.min(1, label.age / labelTime)
      if (!label.reduced) {
        label.text.y = (label.y - Math.min(25, label.y - 18) * Math.sqrt(t)) * this.scale
        label.text.setAlpha(Math.min(1, (1 - t) * 2.5))
      }
      if (t === 1) {
        label.text.destroy()
        this.labels.splice(i, 1)
      }
    }
    const run = this.playing
    if (!run) {
      if (!this.labels.length && this.onIdle) {
        const callback = this.onIdle
        this.onIdle = undefined
        callback()
      }
      return
    }
    this.layer.clear()
    const before = run.elapsed
    run.elapsed += delta
    for (const step of run.steps) {
      if (step.start > run.elapsed) break
      if (step.start + step.duration <= before) continue
      const from = this.positions.get(step.from)!,
        to = this.positions.get(step.to)!
      const elapsed = Math.min(step.duration, run.elapsed - step.start)
      if (step.kind === 'step') {
        const t = elapsed / step.duration
        this.position(step.actorId, { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
      } else {
        if (before < step.start + contact && elapsed >= contact) this.label(step, false)
        const lunge = step.spell ? 0 : Math.max(0, 1 - Math.abs(elapsed - contact) / contact) * 0.2
        const origin = { x: from.x + (to.x - from.x) * lunge, y: from.y + (to.y - from.y) * lunge }
        this.position(step.attackerId, origin)
        if (elapsed < step.duration) drawStrike(this.layer, step, origin, to, elapsed)
      }
    }
    if (run.elapsed >= run.duration) {
      this.playing = undefined
      run.finish()
    }
  }
}
