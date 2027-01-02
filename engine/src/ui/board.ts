import { onField } from '../contracts'
import { Scene, Game, Scale, CANVAS, Geom, type GameObjects, type Input, type Textures } from 'phaser'
import type { Participant, View } from '../app'
import type { Hex } from '../contracts'
import { archetypeBadges } from './archetypeBadges'
import { BoardEvents, CombatEffects, healthBar } from './effects'
import { foggedHexes } from './fog'
import { fadedTrees, flames, isTree } from './port'
import { paintedPortraits } from './portraits'
import { boardWidth as W, boardHeight as H, center, paintTerrain, vertices } from './terrain'

const resolution = 2

export type HexSpell = false | 'mistyStep' | 'growth'
export type AimMode = false | 'blast' | 'dagger' | 'bite' | 'distract'

function aimedTargets(view: View, mode: AimMode) {
  if (mode === 'blast') return view.blast?.shots
  return mode === 'dagger' ? view.daggers : view.bites
}

type InputHandlers = {
  point: (hex?: Hex) => void
  pick: (hex: Hex) => void
  rightClick: (hex: Hex) => void
  sight?: (visibleEnemies: ReadonlySet<string>, finalized: boolean, view: View) => void
}

export class Alley extends Scene {
  private street?: Textures.CanvasTexture
  private readonly hasTrees: boolean
  private crownKey?: string
  private overlay?: GameObjects.Graphics
  private fog?: GameObjects.Graphics
  private fogKey = ''
  private sights?: GameObjects.Graphics
  private track?: GameObjects.Graphics
  private steps?: GameObjects.Text
  private tokens = new Map<string, GameObjects.Container>()
  private bars = new Map<string, GameObjects.Graphics>()
  private view: View
  private displayed?: View
  private visibleEnemies = new Set<string>()
  private deferred = false
  private eventsToShow = new BoardEvents()
  private effects?: CombatEffects
  private aiming: AimMode = false
  private hexSpell: HexSpell = false
  private target?: Hex
  private positions: Map<Hex, ReturnType<typeof center>>

  constructor(
    initial: View,
    private handlers: InputHandlers,
  ) {
    super('street_ambush')
    this.view = initial
    this.hasTrees = initial.cells.some((cell) => isTree(cell.object))
    this.positions = new Map(initial.cells.map((cell) => [cell.hex, center(cell)]))
  }

  preload() {
    if (this.view.cells.some((cell) => cell.object === 'campfire'))
      this.load.spritesheet('flames', flames.url, { frameWidth: flames.frameWidth, frameHeight: flames.frameHeight })
    for (const [id, { src }] of paintedPortraits) this.load.image('portrait:' + id, src)
    for (const [id, src] of archetypeBadges) this.load.image('archetype:' + id, src)
  }

  private createPortraitTokens() {
    const size = 46 * resolution
    for (const [id, { zoom, anchorX, anchorY }] of paintedPortraits) {
      const key = 'portrait:' + id
      if (!this.textures.exists(key)) continue
      const image = this.textures.get(key).getSourceImage()
      if (!(image instanceof HTMLImageElement)) continue
      const texture = this.textures.createCanvas('token:' + id, size, size)!
      const ctx = texture.context
      ctx.save()
      ctx.beginPath()
      ctx.arc(size / 2, size / 2, size / 2, 0, 2 * Math.PI)
      ctx.clip()
      ctx.imageSmoothingQuality = 'high'
      const extra = size * (zoom - 1)
      ctx.drawImage(image, -extra * anchorX, -extra * anchorY, size * zoom, size * zoom)
      ctx.restore()
      texture.refresh()
    }
  }

  create() {
    this.createPortraitTokens()
    this.street = this.textures.createCanvas('street', W * resolution, H * resolution)!
    this.street.context.scale(resolution, resolution)
    this.crownKey = undefined
    this.drawCrowns(new Map())
    this.add.image(0, 0, 'street').setOrigin(0)
    this.createCampfires()
    this.fog = this.add.graphics().setScale(resolution)
    this.overlay = this.add.graphics().setScale(resolution)
    this.sights = this.add.graphics().setScale(resolution)
    this.track = this.add.graphics().setScale(resolution)
    this.steps = this.add
      .text(0, 0, '', { fontFamily: 'IBM Plex Mono, monospace', fontSize: '32px', color: '#15171b' })
      .setOrigin(0.5)

    const shape = new Geom.Polygon(vertices(80, 80, 80))
    for (const [hex, pos] of this.positions) {
      this.add
        .zone(pos.x * resolution, pos.y * resolution, 160, 160)
        .setInteractive(shape, Geom.Polygon.Contains)
        .on('pointerover', () => this.handlers.point(hex))
        .on('pointerout', () => this.handlers.point())
        .on('pointerdown', (p: Input.Pointer) => {
          if (p.event.target !== this.game.canvas) return
          if (p.rightButtonDown()) this.handlers.rightClick(hex)
          else if (p.leftButtonDown()) this.handlers.pick(hex)
        })
    }
    this.input.mouse?.disableContextMenu()
    this.input.on('gameout', () => this.handlers.point())
    this.effects = new CombatEffects(
      this, this.positions, this.tokens, resolution,
      (id, hp) => {
        const bar = this.bars.get(id)
        const unit = this.displayed?.participants.find((p) => p.instanceId === id)
        if (bar && unit) healthBar(bar, hp, unit.profile.maxHp)
      },
      (enemies) => this.showEnemies(enemies),
    )
    this.draw(this.view, this.deferred, this.aiming, this.hexSpell)
    this.trace(this.target)
  }

  private createCampfires() {
    if (!this.textures.exists('flames')) return
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (animate && !this.anims.exists('burn'))
      this.anims.create({
        key: 'burn', frames: this.anims.generateFrameNumbers('flames', { start: 0, end: 2 }),
        duration: flames.duration, repeat: -1,
      })
    for (const cell of this.view.cells) {
      if (cell.object !== 'campfire') continue
      const { x, y } = center(cell)
      const fire = this.add.sprite(x * resolution, (y + flames.base) * resolution, 'flames', 0)
        .setOrigin(0.5, 1).setDisplaySize(flames.width * resolution, flames.height * resolution)
      if (animate) fire.play({ key: 'burn', startFrame: (cell.q + 2 * cell.r) % 3 })
    }
  }

  private showEnemies(ids: readonly string[], finalized = false) {
    const next = new Set(ids)
    const changed = next.size !== this.visibleEnemies.size || ids.some((id) => !this.visibleEnemies.has(id))
    this.visibleEnemies = next
    for (const unit of this.displayed?.participants ?? []) {
      if (unit.side === 'enemies')
        this.tokens.get(unit.instanceId)?.setVisible(this.visibleEnemies.has(unit.instanceId))
    }
    if ((changed || finalized) && this.displayed) this.handlers.sight?.(next, finalized, this.displayed)
  }

  private marker(unit: Participant, hp: number) {
    const selected = unit === this.view.active
    const color = selected ? 0xffdb88 : unit.side === 'heroes' ? 0x84ead9 : 0xff8a79
    const token = this.add.container(0, 0)
    const g = this.add.graphics()
    const disc = unit.side === 'heroes' ? 0x123b3a : 0x50242b
    g.fillStyle(0x05080c, 0.82).fillCircle(0, 4, 26)
    if (selected) {
      g.fillStyle(color, 0.15).fillCircle(0, 0, 33)
      g.lineStyle(1.6, color).strokePoints(vertices(0, 0, 37), true)
    }
    g.fillStyle(disc).fillCircle(0, 0, 24)
    g.lineStyle(2.5, color).strokeCircle(0, 0, 24)
    g.lineStyle(1, color, 0.48).strokeCircle(0, 0, 20)
    const arrow = this.add
      .graphics()
      .fillStyle(color)
      .fillTriangle(26, -8, 36, 0, 26, 8)
      .setAngle(unit.facing * 60)
    const key = 'token:' + (unit.portraitId ?? unit.profileId)
    const face = this.textures.exists(key)
      ? this.add.image(0, 0, key).setScale(1 / resolution)
      : this.add
          .text(0, -1, unit.profile.symbol, {
            fontFamily: 'IBM Plex Mono,monospace',
            fontSize: '30px',
            fontStyle: 'bold',
            color: '#' + color.toString(16),
            resolution,
          })
          .setOrigin(0.5)
    token.add([g, arrow, face])
    const badge = 'archetype:' + unit.profileId
    if (this.textures.exists(badge)) token.add(this.add.image(0, 22, badge).setDisplaySize(19, 19))
    if (unit.side === 'heroes') {
      const bar = this.add.graphics()
      this.bars.set(unit.instanceId, bar)
      healthBar(bar, hp, unit.profile.maxHp)
      token.add(bar)
    }
    return token.setScale(resolution)
  }

  draw(view: View, deferred = false, aiming: AimMode = false, hexSpell: HexSpell = false) {
    this.hexSpell = hexSpell
    this.deferred = deferred
    this.aiming = aiming
    this.view = view
    if (!this.overlay) return
    const bg = this.overlay.clear()
    if (hexSpell === 'growth' && view.growth) {
      for (const hex of view.growth.targets.keys()) {
        const { x, y } = this.positions.get(hex)!
        bg.fillStyle(0x83bd5c, 0.16).fillPoints(vertices(x, y, 38), true)
        bg.lineStyle(1.5, 0xb5e789, 0.7).strokePoints(vertices(x, y, 37), true)
      }
    } else if (hexSpell === 'mistyStep' && view.mistyStep) {
      for (const hex of view.mistyStep.targets) {
        const { x, y } = this.positions.get(hex)!
        bg.fillStyle(0x7067e3, 0.32).fillPoints(vertices(x, y, 39), true)
        bg.lineStyle(1.4, 0xb8adff, 0.75).strokePoints(vertices(x, y, 38), true)
        bg.lineStyle(1.6, 0xe1dbff, 0.85).strokeCircle(x, y, 4)
      }
    } else if (aiming) {
      for (const shot of aimedTargets(view, aiming)?.values() ?? []) {
        const enemy = view.participants.find((u) => u.instanceId === shot.targetId)!
        if (!enemy.visibleToHeroes) continue
        const { x, y } = this.positions.get(enemy.hex)!
        bg.fillStyle(0xc476eb, 0.27).fillPoints(vertices(x, y, 39), true)
        bg.lineStyle(2, 0xe8b7ff).strokePoints(vertices(x, y, 38), true)
      }
    } else {
      for (const hex of view.routes.keys()) {
        const { x, y } = this.positions.get(hex)!
        bg.fillStyle(0x388c78, 0.34).fillPoints(vertices(x, y, 39), true)
        bg.lineStyle(1.3, 0x68ba9f, 0.55).strokePoints(vertices(x, y, 39), true)
        bg.fillStyle(0x86c6ad, 0.8).fillCircle(x, y, 2)
      }
    }
    for (const hex of view.spikes?.hexes ?? []) {
      const { x, y } = this.positions.get(hex)!
      bg.fillStyle(0x4c681b, 0.48).fillPoints(vertices(x, y, 39), true)
      bg.lineStyle(2, 0xc5d869, 0.94).strokePoints(vertices(x, y, 37), true)
      for (const dx of [-10, 0, 10]) {
        const h = dx ? 9 : 14
        bg.fillStyle(0xe1ec89).fillTriangle(x + dx - 4, y + 28, x + dx, y + 28 - h, x + dx + 4, y + 28)
      }
    }
    for (const hex of view.foundTraps) {
      const { x, y } = this.positions.get(hex)!
      bg.lineStyle(2, 0xffb456, 1).strokeTriangle(x, y - 35, x - 8, y - 21, x + 8, y - 21)
    }
    if (this.displayed === view) return this.drawSights()
    const reset = this.displayed?.attemptId !== view.attemptId
    const plan = this.eventsToShow.take(view, deferred || (!reset && !!this.effects?.busy))
    if (!plan) return
    const previous = reset ? undefined : this.displayed
    this.displayed = view
    const visibleIds = (v: View) => v.participants
      .filter((u) => u.side === 'enemies' && u.visibleToHeroes)
      .map((u) => u.instanceId)
    const finalSight = visibleIds(view)
    const startSight = this.effects
      ? (previous ? visibleIds(previous) : plan.startSight ?? finalSight)
      : finalSight
    const seenDuringEffects = new Set([...startSight, ...finalSight, ...(this.effects ? plan.glimpses : [])])
    for (const token of this.tokens.values()) token.destroy()
    this.tokens.clear()
    this.bars.clear()
    for (const unit of view.participants) {
      if (unit.side === 'enemies' && !seenDuringEffects.has(unit.instanceId)) continue
      // Залишаємо фігуру до останнього удару, навіть якщо вже відомо про її загибель.
      if (!onField(unit) && !(this.effects && plan.startHexes.has(unit.instanceId))) continue
      const { x, y } = this.positions.get(unit.hex)!
      const willTakeDamage = plan.steps.some(
        (s) => s.kind === 'attack' && s.damage && s.targetId === unit.instanceId,
      )
      const before = previous?.participants.find((p) => p.instanceId === unit.instanceId)
      const token = this.marker(unit, willTakeDamage ? (before?.hp ?? unit.profile.maxHp) : unit.hp)
      token.setPosition(x * resolution, y * resolution)
      this.tokens.set(unit.instanceId, token)
    }
    this.showEnemies(startSight, !this.effects)
    this.effects?.play(plan, reset, () => {
      this.showEnemies(finalSight, true)
      for (const unit of view.participants) {
        const bar = this.bars.get(unit.instanceId)
        if (onField(unit)) {
          if (bar) healthBar(bar, unit.hp, unit.profile.maxHp)
        } else {
          this.tokens.get(unit.instanceId)?.destroy()
          this.tokens.delete(unit.instanceId)
          this.bars.delete(unit.instanceId)
        }
      }
      if (this.view !== view)
        this.draw(this.view, this.deferred, this.aiming, this.hexSpell)
    })
    this.drawFog()
    this.drawSights()
  }

  private drawCrowns(positions: Map<string, Hex>) {
    if (!this.street) return
    const faded = fadedTrees(this.view.cells, new Set(positions.values()))
    const key = [...faded].join(',')
    if (key === this.crownKey) return
    this.crownKey = key
    this.street.context.clearRect(0, 0, W, H)
    paintTerrain(this.street.context, this.view.cells, faded)
    this.street.refresh()
  }

  private drawFog() {
    if (!this.fog || !this.displayed) return
    const positions = new Map<string, Hex>()
    for (const unit of this.displayed.participants) {
      if (!onField(unit)) continue
      if (unit.side === 'enemies' && (!this.hasTrees || !this.visibleEnemies.has(unit.instanceId))) continue
      const token = this.tokens.get(unit.instanceId)
      if (!token || !Number.isFinite(token.x) || !Number.isFinite(token.y)) continue
      let nearest = unit.hex
      let best = Infinity
      for (const [hex, point] of this.positions) {
        const d = (point.x * resolution - token.x) ** 2 + (point.y * resolution - token.y) ** 2
        if (d < best) { best = d; nearest = hex }
      }
      positions.set(unit.instanceId, nearest)
    }
    if (this.hasTrees) this.drawCrowns(positions)
    const key = this.displayed.attemptId + ':' + this.displayed.participants
      .filter((unit) => unit.side === 'heroes')
      .map((unit) => unit.instanceId + ':' + (onField(unit) ? positions.get(unit.instanceId) ?? unit.hex : 'off'))
      .join('|')
    if (key === this.fogKey) return
    this.fogKey = key
    const g = this.fog.clear().fillStyle(0x071018, 0.58)
    for (const hex of foggedHexes(this.displayed, positions)) {
      const { x, y } = this.positions.get(hex)!
      g.fillPoints(vertices(x, y, 40), true)
    }
  }

  private drawSights() {
    if (!this.sights || !this.displayed) return
    const g = this.sights.clear()
    const pending = this.effects?.pendingWatch
    const hexes = new Set(this.displayed.participants.flatMap((u) =>
      u.watch && this.visibleEnemies.has(u.instanceId) ? [u.watch.hex] : [],
    ))
    if (pending) hexes.add(pending)
    for (const hex of hexes) {
      const scale = this.effects?.watchScale(hex) ?? 1
      if (!scale) continue
      const { x, y } = this.positions.get(hex)!
      const outline = vertices(x, y, 38 * scale)
      g.fillStyle(0xbb162e, 0.78).fillPoints(outline, true)
      g.lineStyle(2.5 * scale, 0xff504d).strokePoints(outline, true)
      // Радіус фігурки — 24. Кільце й кінці рисок видно навіть під союзником.
      for (const [width, color] of [
        [5, 0x640f1e],
        [2.5, 0xffe7cf],
      ]) {
        g.lineStyle(width * scale, color).strokeCircle(x, y, 28 * scale)
        for (const sign of [-1, 1]) {
          g.lineBetween(x + sign * 16 * scale, y, x + sign * 33 * scale, y)
          g.lineBetween(x, y + sign * 16 * scale, x, y + sign * 35 * scale)
        }
      }
      g.fillStyle(0xffe7cf).fillCircle(x, y, 3 * scale)
    }
  }

  update(_time: number, delta: number) {
    const animating = this.effects?.busy
    this.effects?.update(delta)
    if (animating) {
      this.drawFog()
      this.drawSights()
    }
  }

  afterEffects(callback: () => void) {
    if (this.effects) this.effects.after(callback)
    else callback()
  }

  get isAnimating() {
    return this.effects?.busy ?? false
  }

  trace(hex?: Hex) {
    this.target = hex
    if (!this.track || !this.steps) return
    const g = this.track.clear()
    this.steps.setVisible(false)
    if (!hex) return
    const end = this.positions.get(hex)!
    if (this.hexSpell === 'growth') {
      const area = this.view.growth?.targets.get(hex)
      for (const cell of area ?? []) {
        const { x, y } = this.positions.get(cell)!
        g.fillStyle(0xb0d344, 0.4).fillPoints(vertices(x, y, 38), true)
        g.lineStyle(2, 0xe1f692).strokePoints(vertices(x, y, 37), true)
      }
      g.lineStyle(3, area ? 0xffda84 : 0x94a6a9).strokePoints(vertices(end.x, end.y, 35), true)
      if (area) g.strokeCircle(end.x, end.y, 15)
      return
    }
    if (this.hexSpell) {
      const valid = this.view.mistyStep?.targets.has(hex)
      g.lineStyle(2.5, valid ? 0xffda84 : 0x94a6a9).strokePoints(vertices(end.x, end.y, 38), true)
      if (valid) g.lineStyle(2, 0xffda84).strokeCircle(end.x, end.y, 15)
      return
    }
    if (this.aiming && this.view.active) {
      const target = this.view.participants.find((u) => onField(u) && u.visibleToHeroes && u.hex === hex)
      const shot = target && aimedTargets(this.view, this.aiming)?.get(target.instanceId)
      g.lineStyle(2.5, shot ? 0xffda84 : 0x94a6a9).strokePoints(vertices(end.x, end.y, 38), true)
      if (!shot) return
      g.lineStyle(2, 0xf6daff).strokePoints([this.positions.get(this.view.active.hex)!, end], false)
      if (this.aiming === 'distract') return
      for (const dest of shot.push) {
        const p = this.positions.get(dest)!
        g.lineStyle(2, 0xffda84).strokePoints(vertices(p.x, p.y, 35), true)
        g.fillStyle(0xffda84).fillCircle(p.x, p.y, 5)
      }
      return
    }
    const path = this.view.routes.get(hex)
    const tint = path ? 0xffda84 : 0xb7c6c8
    g.fillStyle(tint, 0.14).fillPoints(vertices(end.x, end.y, 38), true)
    g.lineStyle(2.5, tint).strokePoints(vertices(end.x, end.y, 38), true)
    if (!path || !this.view.active) return
    const points = [this.view.active.hex, ...path].map((h) => this.positions.get(h)!)
    g.lineStyle(6, 0x192320, 0.9).strokePoints(points, false)
    g.lineStyle(2.5, tint).strokePoints(points, false)
    for (const { x, y } of points.slice(1, -1)) {
      g.fillStyle(tint).fillCircle(x, y, 5)
      g.lineStyle(2, 0x393b30).strokeCircle(x, y, 5)
    }
    g.fillStyle(tint).fillCircle(end.x, end.y, 16)
    this.steps
      .setPosition(end.x * resolution, end.y * resolution)
      .setText(String(path.length))
      .setVisible(true)
  }
}

export function createGame(parent: HTMLElement, scene: Alley) {
  return new Game({
    type: CANVAS,
    parent,
    backgroundColor: '#10191f',
    width: W * resolution,
    height: H * resolution,
    scale: { mode: Scale.FIT, autoCenter: Scale.CENTER_BOTH },
    scene,
    audio: { noAudio: true },
    banner: false,
    input: { keyboard: false, windowEvents: false },
    fps: { target: 60 },
  })
}
