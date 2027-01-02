import type { GameObjects, Scene } from 'phaser'
import type { Attack, CombatEvent, Hex } from '../contracts'
import type { View } from '../app'

type AttackCue = Attack & SightChange & {
  kind: 'attack'
  spell: boolean
  ranged?: boolean
  reaction: boolean
  damage: number
  hp?: number
  hiddenSource?: boolean
}
type ThornCue = { kind: 'thorns'; targetId: string; to: Hex; damage: number }
type HesitationCue = { kind: 'hesitate'; actorId: string; to: Hex }
type Sight = string[]
type SightChange = { sight?: [Sight, Sight] }
type Action =
  | AttackCue
  | ThornCue
  | HesitationCue
  | { kind: 'reveal'; sight: [Sight, Sight] }
  | { kind: 'rage'; actorId: string }
  | (Omit<Extract<CombatEvent, { kind: 'mistyStep' }>, 'sight'> & SightChange)
  | ({ kind: 'step'; actorId: string; from: Hex; to: Hex } & SightChange)
  | ({ kind: 'rescue'; actorId: string; hex: Hex } & SightChange)
  | { kind: 'watch'; actorId: string; from: Hex; to: Hex }
type Point = { x: number; y: number }
type Step = Action & { start: number; duration: number }

const stepTime = 85
const flashTime = 125
const contact = 150
const strikeTime = 430
const rageTime = 300
const labelTime = 960
const watchLaunch = 55
const watchFlight = 345
const watchArrival = watchLaunch + watchFlight
const watchBloom = 210

// Влучання і шкода можуть надійти в різних командах. Один ефект на
// завершену атаку, включно з промахом, незалежно від числа кидків.
function planEffects(events: CombatEvent[], view: View) {
  const startHexes = new Map<string, Hex>()
  const lastHexes = new Map<string, Hex>()
  const steps: Step[] = []
  let startSight: Sight | undefined
  const glimpses = new Set<string>()
  let time = 0
  function place(id: string, hex: Hex) {
    if (!startHexes.has(id)) startHexes.set(id, hex)
    lastHexes.set(id, hex)
  }
  function add(action: Action, duration: number, start = time) {
    if ('sight' in action && action.sight) {
      startSight ??= action.sight[0]
      for (const ids of action.sight) for (const id of ids) glimpses.add(id)
    }
    steps.push({ ...action, start, duration })
    time = Math.max(time, start + duration)
  }
  for (const [eventIndex, event] of events.entries()) {
    if (event.kind === 'strike' && event.melee.sight)
      add({ kind: 'reveal', sight: event.melee.sight }, 0)
    if (event.kind === 'wait' && event.reason === 'avoidingSpikes' && event.visible !== false) {
      const to = lastHexes.get(event.actorId) ?? view.participants.find((u) => u.instanceId === event.actorId)?.hex
      if (!to) continue
      const last = steps.at(-1)
      // Після першої рани даємо числу шкоди піднятися над фішкою.
      const start = last?.kind === 'hesitate' ? last.start
        : last?.kind === 'thorns' && last.targetId === event.actorId ? time + 320 : time
      add({ kind: 'hesitate', actorId: event.actorId, to }, 360, start)
      continue
    }
    if (event.kind === 'rage') {
      if (event.visible === false) continue
      // Кілька Стрільців реагують на одну загибель одночасно.
      const last = steps.at(-1)
      add({ kind: 'rage', actorId: event.actorId }, rageTime, last?.kind === 'rage' ? last.start : time)
      continue
    }
    if (event.kind === 'mistyStep') {
      place(event.actorId, event.from)
      if (event.displaced) {
        place(event.displaced.actorId, event.to)
        place(event.displaced.actorId, event.displaced.to)
      }
      add({ ...event, sight: event.sight && [event.sight[0], event.sight[1]] }, 360)
      place(event.actorId, event.to)
      continue
    }
    if (event.kind === 'move') {
      // Після маршруту ядро записує шкоду в порядку кроків. До кінця
      // ходу зона вже може зникнути через втрату концентрації.
      const thorns: Extract<CombatEvent, { kind: 'thorns' }>[] = []
      for (let i = eventIndex + 1; i < events.length; i++) {
        const next = events[i]
        if (next.kind === 'move') break
        if (next.kind === 'thorns' && next.actorId === event.actorId) thorns.push(next)
      }
      let from = event.from
      let cursor = time
      place(event.actorId, from)
      for (const [index, to] of event.path.entries()) {
        const sight: SightChange['sight'] = event.sight && [event.sight[index], event.sight[index + 1]]
        const hit = thorns[0]?.hex === to ? thorns.shift() : undefined
        const duration = hit ? stepTime * 2 : stepTime
        add({ kind: 'step', actorId: event.actorId, from, to, sight }, duration, cursor)
        cursor += duration
        // Спалах рухається разом із фішкою, без паузи перед наступним кроком.
        if (hit && hit.visible !== false) {
          glimpses.add(event.actorId)
          add({ kind: 'thorns', targetId: event.actorId, to, damage: hit.roll.total }, flashTime, cursor)
        }
        from = to
      }
      place(event.actorId, from)
      continue
    }
    if (event.kind === 'rescue') {
      const from = lastHexes.get(event.actorId) ?? view.participants.find((u) => u.instanceId === event.actorId)!.hex
      place(event.actorId, from)
      add({ kind: 'rescue', actorId: event.actorId, hex: event.hex,
        sight: event.sight && [event.sight[0], event.sight[1]] }, 0)
      place(event.actorId, event.hex)
      continue
    }
    if (event.kind === 'watch') {
      if (!event.active || event.visible === false) continue
      // Один запис руху може охоплювати кілька кроків за укриттям.
      // Мітка вилітає після втрати видимості й не зупиняє решту маршруту.
      const exit = steps.findLast(
        (s) => s.kind === 'step' && s.actorId === event.targetId && s.from === event.hex,
      )
      add(
        { kind: 'watch', actorId: event.actorId, from: event.from, to: event.hex },
        watchArrival + watchBloom,
        exit ? exit.start + exit.duration : time,
      )
      continue
    }
    let hit: AttackCue
    if (event.kind === 'blast') {
      hit = { ...event, kind: 'attack', spell: true, reaction: false }
    } else if (event.kind === 'strike' && event.targetVisible !== false &&
        (event.melee.step === 'damage' || event.roll.hit === 'miss')) {
      const { attackerId, targetId, from, to, reaction } = event.melee.strike
      hit = {
        kind: 'attack',
        attackerId,
        targetId,
        from,
        to,
        reaction,
        spell: false,
        ranged: event.melee.strike.ranged,
        damage: event.melee.step === 'damage' ? event.roll.total : 0,
        hp: event.hp,
        hiddenSource: event.visible === false,
        sight: event.sight && [event.sight[0], event.sight[1]],
      }
    } else continue
    if (!hit.hiddenSource) {
      glimpses.add(hit.attackerId)
      place(hit.attackerId, hit.from)
    }
    glimpses.add(hit.targetId)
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
  steps.sort((a, b) => a.start - b.start)
  return { startHexes, startSight, glimpses, steps, duration: time }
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

function drawFlyingSight(g: GameObjects.Graphics, from: Point, to: Point, elapsed: number) {
  const opacity = 1 - Math.max(0, elapsed - watchArrival) / 80
  if (opacity <= 0) return
  const t = Math.max(0, Math.min(1, (elapsed - watchLaunch) / watchFlight))
  const travel = t * t * (3 - 2 * t)
  const dx = to.x - from.x,
    dy = to.y - from.y
  const x = from.x + dx * travel,
    y = from.y + dy * travel
  const orange = 0xffaa59
  // Короткий спалах на Стрільці й слід за малою мішенню.
  if (elapsed < 175) {
    const pulse = elapsed / 175
    g.lineStyle(3, orange, 1 - pulse).strokeCircle(from.x, from.y, 24 + pulse * 11)
  }
  const trail = Math.min(travel, 1 - travel, 62 / Math.max(1, Math.hypot(dx, dy)))
  for (let i = 1; i <= 5; i++) {
    const f = (trail * i) / 5
    g.fillStyle(orange, (6 - i) * 0.1).fillCircle(x - dx * f, y - dy * f, 5 - i * 0.7)
  }
  g.fillStyle(0x311913, 0.42 * opacity).fillCircle(x, y, 15)
  g.lineStyle(8, orange, 0.19 * opacity).strokeCircle(x, y, 15)
  for (const [width, color] of [
    [5, 0x391908],
    [2.5, orange],
  ]) {
    g.lineStyle(width, color, opacity).strokeCircle(x, y, 15)
    for (const sign of [-1, 1]) {
      g.lineBetween(x + sign * 9, y, x + sign * 21, y)
      g.lineBetween(x, y + sign * 9, x, y + sign * 21)
    }
  }
  g.fillStyle(0xffefd0, opacity).fillCircle(x, y, 2.5)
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
  if (hit.ranged) {
    const tail = Math.min(37, reach * (length - 43))
    g.lineStyle(2.5, color, intensity).lineBetween(ex - ux * tail, ey - uy * tail, ex, ey)
    g.fillStyle(color, intensity).fillTriangle(
      ex + ux * 5,
      ey + uy * 5,
      ex - ux * 7 - uy * 5,
      ey - uy * 7 + ux * 5,
      ex - ux * 7 + uy * 5,
      ey - uy * 7 - ux * 5,
    )
  } else if (hit.spell) {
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
    private updateSight: (enemies: readonly string[]) => void = () => {},
  ) {
    this.layer = scene.add.graphics().setScale(scale).setDepth(2)
  }

  private position(id: string, p: Point) {
    this.tokens.get(id)?.setPosition(p.x * this.scale, p.y * this.scale)
  }

  private rage(id: string, progress: number) {
    const token = this.tokens.get(id)
    if (!token) return
    const pulse = progress === 1 ? 0 : Math.sin(Math.PI * progress)
    const zoom = 1 + 0.1 * pulse
    token.setScale(this.scale * zoom)
    if (!pulse) return
    // На Canvas накладаємо колір поверх портрета в поточній позиції фішки.
    const x = token.x / this.scale,
      y = token.y / this.scale
    this.layer.fillStyle(0xff1824, 0.5 * pulse).fillCircle(x, y, 23 * zoom)
    this.layer.lineStyle(3, 0xff382e, pulse).strokeCircle(x, y, 24 * zoom)
  }

  private label(hit: AttackCue | ThornCue | HesitationCue, reduced: boolean) {
    const { x, y } = this.positions.get(hit.to)!
    const warning = hit.kind === 'hesitate'
    const source = hit.kind !== 'attack' || hit.hiddenSource ? { x, y } : this.positions.get(hit.from)!
    const shift = source.y < y && Math.abs(source.x - x) < 50 ? Math.sign(x - source.x) * 22 : 0
    const top = y - 40
    const text = this.scene.add
      .text((x + shift) * this.scale, top * this.scale, warning ? '!' : hit.damage ? '−' + hit.damage + 'hp' : 'Промах', {
        fontFamily: 'IBM Plex Mono, monospace',
        fontStyle: 'bold',
        fontSize: warning ? '26px' : hit.damage ? '18px' : '16px',
        resolution: this.scale,
        color: warning ? '#ffd362' : hit.damage ? '#ff554f' : '#f2dfb4',
        stroke: '#120e14',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setScale(this.scale)
      .setDepth(3)
    if (hit.kind === 'attack' && hit.damage && hit.hp !== undefined) this.updateHealth(hit.targetId, hit.hp)
    this.labels.push({ text, y: top, age: 0, reduced })
  }

  // Ядро вже витратило реакцію, але на полі герой іще йде до місця пострілу.
  get pendingWatch() {
    const run = this.playing
    const shot = run?.steps.find(
      (step) => step.kind === 'attack' && !step.hiddenSource && step.ranged && step.reaction && run.elapsed < step.start + contact,
    )
    return shot?.kind === 'attack' ? shot.to : undefined
  }

  watchScale(hex: Hex) {
    const run = this.playing
    const cue = run?.steps.find((s) => s.kind === 'watch' && s.to === hex)
    if (!run || !cue) return 1
    const elapsed = run.elapsed - cue.start - watchArrival
    if (elapsed <= 0) return 0
    if (elapsed >= watchBloom) return 1
    // М’яке розкриття від центру з коротким виходом за кінцевий радіус.
    const t = elapsed / watchBloom - 1
    return 1 + t * t * (2 * t + 1)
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
      for (const step of plan.steps)
        if (step.kind === 'attack' || step.kind === 'thorns' || step.kind === 'hesitate') this.label(step, true)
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
    let flash: { hit: AttackCue | ThornCue; age: number } | undefined
    for (const step of run.steps) {
      if (step.start > run.elapsed) break
      if (step.kind === 'reveal') {
        if (step.start >= before) this.updateSight(step.sight[1])
        continue
      }
      if (step.kind === 'rescue') {
        if (step.start < before) continue
        this.position(step.actorId, this.positions.get(step.hex)!)
        if (step.sight) this.updateSight(step.sight[1])
        continue
      }
      if (step.start + step.duration <= before) continue
      const elapsed = Math.min(step.duration, run.elapsed - step.start)
      if (step.kind === 'thorns') {
        if (before < step.start) this.label(step, false)
        flash = { hit: step, age: elapsed }
        continue
      }
      if (step.kind === 'hesitate') {
        if (before <= step.start && run.elapsed > step.start) this.label(step, false)
        const { x, y } = this.positions.get(step.to)!
        const t = elapsed / step.duration
        this.position(step.actorId, { x: x + 3.5 * Math.sin(6 * Math.PI * t) * (1 - t), y })
        continue
      }
      if (step.kind === 'rage') {
        this.rage(step.actorId, elapsed / step.duration)
        continue
      }
      const from = this.positions.get(step.from)!,
        to = this.positions.get(step.to)!
      if (step.kind === 'watch') {
        drawFlyingSight(this.layer, from, to, elapsed)
      } else if (step.kind === 'mistyStep') {
        const t = elapsed / step.duration
        const alpha = Math.abs(2 * t - 1)
        this.position(step.actorId, t < 0.5 ? from : to)
        this.tokens.get(step.actorId)?.setAlpha(alpha)
        if (step.sight && before < step.start + step.duration / 2 && t >= 0.5) this.updateSight(step.sight[1])
        if (step.displaced && t >= 0.5) {
          const end = this.positions.get(step.displaced.to)!
          const progress = 1 - (2 - 2 * t) ** 3
          this.position(step.displaced.actorId, {
            x: to.x + (end.x - to.x) * progress,
            y: to.y + (end.y - to.y) * progress,
          })
        }
        for (const [p, radius] of [
          [from, 34 - 26 * t],
          [to, 8 + 26 * t],
        ] as const) {
          this.layer.fillStyle(0xaca0ff, (1 - alpha) * 0.4).fillCircle(p.x, p.y, radius)
          this.layer.lineStyle(3, 0xe1dbff, 1 - alpha).strokeCircle(p.x, p.y, radius)
        }
      } else if (step.kind === 'step') {
        const t = elapsed / step.duration
        const beforeVisible = step.sight?.[0].includes(step.actorId)
        const afterVisible = step.sight?.[1].includes(step.actorId)
        const hideDeparture = beforeVisible && !afterVisible && t < 1
        this.position(step.actorId, hideDeparture
          ? from
          : { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
        if (step.sight && t === 1) this.updateSight(step.sight[1])
      } else {
        if (before < step.start + contact && elapsed >= contact) this.label(step, false)
        // Фішка вбитого ворога має залишатися видимою до кінця спалаху.
        const sightTime = contact + (step.hp === 0 ? flashTime : 0)
        if (step.sight && before < step.start + sightTime && elapsed >= sightTime)
          this.updateSight(step.sight[1])
        if (step.damage && elapsed >= contact) flash = { hit: step, age: elapsed - contact }
        if (step.hiddenSource) continue
        const lunge = step.spell ? 0 : Math.max(0, 1 - Math.abs(elapsed - contact) / contact) * 0.2
        const origin = { x: from.x + (to.x - from.x) * lunge, y: from.y + (to.y - from.y) * lunge }
        this.position(step.attackerId, origin)
        if (elapsed < step.duration) drawStrike(this.layer, step, origin, to, elapsed)
      }
    }
    if (flash && flash.age < flashTime) {
      const token = this.tokens.get(flash.hit.targetId)
      if (token?.visible !== false) {
        const point = token ? { x: token.x / this.scale, y: token.y / this.scale } : this.positions.get(flash.hit.to)!
        this.layer.fillStyle(0xffffff, 0.95 * (1 - flash.age / flashTime)).fillCircle(point.x, point.y, 23)
      }
    }
    if (run.elapsed >= run.duration) {
      this.playing = undefined
      run.finish()
    }
  }
}
