import { Math as PMath } from 'phaser'
import type { Cell, DecorationId, MapObjectId } from '../contracts'
import catalog from '../../../content/terrain/catalog.json'
import { paintPort } from './port'

export function terrainName(cell: Cell) {
  return cell.object ? catalog.objects[cell.object].name : catalog.terrain[cell.terrain].name
}

export const boardWidth = 926, boardHeight = 562
export const radius = 40
const spacing = Math.sqrt(3) * radius
export function center({ q, r }: Cell) {
  return new PMath.Vector2(65 + (q + r / 2) * spacing, 70 + r * 60)
}
export function vertices(x: number, y: number, size: number) {
  return Array.from(
    { length: 6 },
    (_, i) =>
      new PMath.Vector2(x + size * Math.sin((i * Math.PI) / 3), y - size * Math.cos((i * Math.PI) / 3)),
  )
}

type Brush = CanvasRenderingContext2D

function path(ctx: Brush, points: { x: number; y: number }[], color: string, stroke?: string) {
  ctx.beginPath()
  for (const p of points) ctx.lineTo(p.x, p.y)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}

function masonry(ctx: Brush, lamp: 'left' | 'right' | undefined) {
  const slab = (coords: number[], color: string) =>
    path(
      ctx,
      Array.from({ length: coords.length / 2 }, (_, i) => ({ x: coords[2 * i], y: coords[2 * i + 1] })),
      color,
      '#0b1117',
    )
  ctx.lineWidth = 1.8
  for (const y of [6, -6]) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const a = i * 15 * side,
          b = (i + 1) * 15 * side,
          t = y + 10 - i * 8
        slab([a, t, b, t - 8, b, t + 4, a, t + 12], side > 0 ? '#24303b' : '#3c4854')
      }
    }
  }
  slab([-32, -10, 0, -29, 32, -10, 32, -4, 0, 14, -32, -4], '#56606a')
  slab([-32, -10, 0, -29, 32, -10, 0, 8], '#394553')
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#242e38'
    ctx.beginPath()
    ctx.moveTo(16 * side, -19)
    ctx.lineTo(-16 * side, -1)
    ctx.stroke()
    ctx.strokeStyle = '#69717b'
    ctx.beginPath()
    ctx.moveTo(0, -27)
    ctx.lineTo(29 * side, -10)
    ctx.stroke()
  }
  if (lamp) {
    ctx.save()
    if (lamp === 'right') ctx.scale(-1, 1)
    ctx.translate(-12, 14.5)
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 46)
    glow.addColorStop(0, '#ffb43ac2')
    glow.addColorStop(1, '#ff7b1300')
    ctx.fillStyle = glow
    ctx.fillRect(-46, -46, 92, 92)
    // Горизонтальні ребра йдуть уздовж кладки, стійки лишаються вертикальними.
    ctx.transform(1, 8 / 15, 0, 1, 0, 0)
    ctx.fillStyle = '#643415'
    ctx.fillRect(-5, -5, 10, 10)
    ctx.fillStyle = '#f89e41'
    ctx.fillRect(-3.5, -3.5, 7, 7)
    ctx.fillStyle = '#ffed99'
    ctx.fillRect(-2.5, -2.5, 4, 5)
    ctx.restore()
  }
}

function cargo(ctx: Brush, kind: MapObjectId) {
  function block(x: number, y: number, w: number, h: number, color: string) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  ctx.shadowBlur = 9
  ctx.shadowColor = '#000b'
  ctx.shadowOffsetY = 5
  block(-20, -12, 40, 28, '#171515')
  ctx.shadowBlur = ctx.shadowOffsetY = 0
  if (kind === 'barrels') {
    for (const [x, y] of [
      [-11, -6],
      [10, 5],
    ]) {
      block(x - 13, y - 13, 26, 30, '#291d1b')
      block(x - 11, y - 12, 22, 27, '#95633d')
      for (const dx of [-7, 0, 8]) block(x + dx, y - 10, 2, 24, '#623b28')
      for (const dy of [-6, 7]) block(x - 12, y + dy, 24, 4, '#373233')
      ctx.beginPath()
      ctx.ellipse(x, y - 12, 12, 6, 0, 0, Math.PI * 2)
      ctx.fillStyle = '#c38b54'
      ctx.fill()
      ctx.strokeStyle = '#432e21'
      ctx.stroke()
      block(x - 7, y - 13, 14, 2, '#845737')
    }
    return
  }
  if (kind === 'cart') {
    ctx.rotate(0.16)
    block(-20, -23, 40, 40, '#261c18')
    block(-18, -21, 36, 36, '#91623d')
    for (const x of [-1, 1]) {
      block(10 * x - 2, 14, 4, 16, '#896041')
      block(23 * x - 4, -14, 8, 25, '#211c19')
      block(23 * x - 2, -12, 4, 20, '#936640')
    }
    ctx.translate(0, -5)
    ctx.scale(0.75, 0.85)
  } else ctx.rotate(-0.15)
  block(-22, -16, 44, 32, '#31211f')
  block(-20, -14, 40, 28, '#91603e')
  block(-19, -14, 38, 8, '#c39360')
  for (const y of [-3, 4, 10]) block(-19, y, 38, 2, '#74452d')
  for (const x of [-12, 7]) {
    block(x - 1, -15, 7, 30, '#563421')
    block(x, -15, 4, 29, '#d8b476')
    block(x, -14, 4, 7, '#f4d898')
  }
}

export function decorations(index: number, items: DecorationId[]) {
  const grass = items.includes('grass')
    ? { x: index % 2 === 0 ? -17 : 15, y: index % 3 ? 19 : -13 }
    : undefined
  const lamp = !items.includes('lantern') ? undefined : grass && grass.x < 0 ? 'right' : 'left'
  return { grass, lamp } as const
}

function cobbles(ctx: Brush, index: number) {
  for (let row = -4; row <= 3; row++)
    for (let col = -2; col <= 2; col++) {
      const level = (row * 13 + col * 7 + index * 19 + col * row * index) % 9
      ctx.fillStyle = 'hsl(200 15% ' + (19 + level * 0.42) + '%)'
      ctx.beginPath()
      ctx.roundRect(col * 20 + (row % 2) * 10, row * 11, 19, 10, 2)
      ctx.fill()
    }
}

// Фактура залишається незмінною під час перемальовування поля.
function sand(ctx: Brush, index: number) {
  let seed = index + 1
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const fill = ctx.createLinearGradient(-12, -40, 12, 40)
  fill.addColorStop(0, '#b69869')
  fill.addColorStop(1, '#92764f')
  ctx.fillStyle = fill
  ctx.fillRect(-35, -40, 70, 80)
  for (let i = 0; i < 5; i++) {
    const x = random() * 60 - 40, y = random() * 60 - 30
    for (const offset of [0, 1]) {
      ctx.strokeStyle = offset ? '#ffe3a82e' : '#6c4c2d40'
      ctx.beginPath()
      ctx.moveTo(x, y + offset)
      ctx.quadraticCurveTo(x + 9, y - 4 + offset, x + 19, y - 2 + offset)
      ctx.stroke()
    }
  }
  for (let i = 0; i < 145; i++) {
    const x = random() * 70 - 35, y = random() * 80 - 40
    const size = i < 8 ? 2.4 : 0.9
    ctx.fillStyle = i % 2 ? '#67452366' : '#ffeab16b'
    ctx.fillRect(x, y, size, size * 0.7)
  }
}

export function paintTerrain(ctx: Brush, cells: Cell[], faded: ReadonlySet<string> = new Set()) {
  ctx.textAlign = 'center'
  ctx.font = '600 14px "IBM Plex Mono", monospace'
  for (const [index, cell] of cells.entries()) {
    const { x, y } = center(cell)
    ctx.save()
    ctx.translate(x, y)
    const open = !cell.blocksMovement
    const border = new Path2D()
    for (const { x, y } of vertices(0, 0, radius - 0.4)) border.lineTo(x, y)
    border.closePath()
    ctx.fillStyle = open ? '#202b31' : '#141e24'
    ctx.fill(border)
    ctx.save()
    ctx.clip(border)
    if (cell.terrain === 's') sand(ctx, index)
    else cobbles(ctx, index)
    ctx.restore()
    ctx.strokeStyle = cell.terrain === 's' ? '#746349' : '#556268'
    ctx.lineWidth = 1.1
    ctx.stroke(border)
    ctx.restore()
  }
  for (const [i, cell] of cells.entries()) {
    const { x, y } = center(cell)
    ctx.save()
    ctx.translate(x, y)
    const { grass, lamp } = decorations(i, cell.decorations)
    if (cell.object === 'house') masonry(ctx, lamp)
    else if (cell.object === 'cart' || cell.object === 'bales' || cell.object === 'barrels')
      cargo(ctx, cell.object)
    else if (cell.object) paintPort(ctx, cell, cells, spacing, faded.has(cell.hex), y)
    else {
      ctx.fillStyle = cell.terrain === 's' ? '#5a422c80' : '#88989b85'
      ctx.fillRect(-1.5, -1.5, 3, 3)
    }
    if (cell.terrain !== 's' && grass && !(cell.object && 'sprite' in catalog.objects[cell.object])) {
      ctx.translate(grass.x, grass.y)
      for (let n = 0; n < 6; n++) {
        ctx.fillStyle = n % 2 ? '#536f55' : '#344f43'
        ctx.fillRect(-7 + n * 3, (-n % 3) * 3, 3, 4 + (n % 3) * 3)
      }
    }
    ctx.restore()
  }
  // Крони крайніх дерев можуть виходити за межі сітки.
  ctx.save()
  ctx.fillStyle = '#91a09f'
  ctx.strokeStyle = '#101a20'
  ctx.lineWidth = 4
  for (const cell of cells) {
    const { x, y } = center(cell)
    if (cell.r === 0) {
      ctx.strokeText(cell.hex[0], x, 20)
      ctx.fillText(cell.hex[0], x, 20)
    }
    if (cell.hex[0] === 'A') {
      ctx.strokeText(String(cell.r + 1), 14, y + 5)
      ctx.fillText(String(cell.r + 1), 14, y + 5)
    }
  }
  ctx.restore()
}
