import alley from '../../content/encounters/street_ambush.json'
import ambush from '../../content/encounters/saved_1797801196403.json'
import { readMap } from '../../engine/src/content/map'
import { boardWidth, boardHeight, center, radius, vertices, paintTerrain } from '../../engine/src/ui/terrain'
import { paintedPortraits } from '../../engine/src/ui/portraits'
import { archetypeBadges } from '../../engine/src/ui/archetypeBadges'
import {
  blockedBy,
  buildingLayout,
  buildingPreview,
  cellAt,
  coversToken,
  edgeBuildings,
  placementPreview,
  shedRow,
} from './placement.mjs'

// Верхній лівий гекс малюнка. Обидва варіанти 3 × N мають однакове розташування.
const scenes = [
  {
    encounter: alley,
    2: ['A1', 'C1', 'E1', 'J1', 'A2', 'K2', 'A7', 'K7', 'A8', 'K8'],
    3: ['A1', 'D1', 'J1', 'A7', 'J7'],
  },
  {
    encounter: ambush,
    2: ['A1', 'C1', 'E1', 'K1', 'J2', 'A8', 'D8', 'H7', 'J7', 'K8'],
    3: ['D1', 'J1', 'A7', 'H7'],
  },
]

const board = document.getElementById('board')
const ctx = board.getContext('2d')
const picker = document.getElementById('location')
const modes = document.querySelectorAll('#modes button')
const outline = document.getElementById('outline')
const fade = document.getElementById('fade')
const position = document.getElementById('position')
const reset = document.getElementById('reset')
const pitch = Math.sqrt(3) * radius
const houseWidth = 3 * pitch * 1.06
const tokenRadius = 25
const faces = new Map()
const badges = new Map()
let mode = document.getElementById('edge')

function initialBuildings(scene) {
  const { map } = scene.encounter
  const lamps = new Set(map.decorations.filter((d) => d.id === 'lantern').map((d) => d.hex))
  const originals = map.objects.filter((o) => o.id === 'house').map((o) => o.hex)
  const width = Number(mode.dataset.width)
  const depth = Number(mode.dataset.depth ?? 1)
  const layouts =
    mode.id === 'edge'
      ? edgeBuildings()
      : (scene[width] ?? originals).map((hex) => buildingLayout(hex, width || 1, depth))
  return layouts.map((layout) => ({
    ...layout,
    start: layout.footprint[0],
    lit: layout.tiles.some((hex) => lamps.has(hex)),
  }))
}

// Збираємо фасад перед зменшенням, щоб стики між модулями не світилися.
function houseTexture(layout, lit) {
  const art = document.createElement('canvas')
  const brush = art.getContext('2d')
  const image = (key) => document.getElementById('part-' + key)
  const roof = ['roof_left', 'roof_middle', 'roof_right']
  art.width = roof.reduce((sum, key) => sum + image(key).width, 0)
  art.height = image('roof_left').height + image('wall').height
  function row(keys, y) {
    let x = 0
    for (const key of keys) {
      brush.drawImage(image(key), x, y)
      if (lit && key === 'window') {
        const glow = brush.createRadialGradient(x + 181, y + 142, 18, x + 181, y + 142, 246)
        glow.addColorStop(0, '#ffbe42ea')
        glow.addColorStop(1, '#ffa01900')
        brush.fillStyle = glow
        brush.fillRect(x - 65, y - 105, 492, 492)
        brush.fillStyle = '#ffdc89'
        for (const dx of [152, 192]) brush.fillRect(x + dx, y + 86, 27, 114)
      }
      x += image(key).width
    }
  }
  row(roof, 0)
  row(['left', ...layout, 'right'], image('roof_left').height)
  return art
}

// Координати у фрагментах shed_roof і shed_base. Під ліву балку сусіда
// заводимо продовження тих самих рядів черепиці, а не другий торець.
function joinShed(brush, top, base, step) {
  const { width, height } = brush.canvas
  // Край заходить під сусідню опору, але не просвічує за її межами.
  brush.save()
  brush.clip(new Path2D(`M0 0 H${width} V40 L${step + 28} 362 V404 H${step + 54} V${height} H0 Z`))
  brush.drawImage(top, 0, 0)
  brush.drawImage(base, 0, top.naturalHeight)

  // Беремо смугу без крайніх балок. Зсув тільки по X зберігає ухил і висоту рядів.
  brush.save()
  brush.clip(new Path2D(`M590 0 H${width} V365 H507 Z`))
  brush.clearRect(507, 0, top.naturalWidth, 365)
  brush.drawImage(top, 300, 0)
  brush.restore()
  // Карниз і дошки між двома дверима закривають бічну стіну.
  brush.drawImage(top, 350, 365, 172, 48, 521, 365, 172, 48)
  brush.drawImage(base, 457, 0, 120, base.naturalHeight, 582, top.naturalHeight, 120, base.naturalHeight)
  brush.restore()
}

function shedTexture(scale, joined) {
  const top = document.getElementById('part-shed_roof')
  const base = document.getElementById('part-shed_base')
  const art = document.createElement('canvas')
  const step = Math.round(pitch / scale)
  // Обом варіантам лишаємо однакове поле для стику до середини лівої балки сусіда.
  art.width = step + 238
  art.height = top.naturalHeight + base.naturalHeight
  const brush = art.getContext('2d')
  if (joined) joinShed(brush, top, base, step)
  else {
    brush.drawImage(top, 0, 0)
    brush.drawImage(base, 0, top.naturalHeight)
  }
  // Відсікаємо слабкий ореол до зменшення текстури й перевірки перекриття фішок.
  const pixels = brush.getImageData(0, 0, art.width, art.height)
  for (let i = 3; i < pixels.data.length; i += 4) {
    if (pixels.data[i] < 128) pixels.data[i] = 0
  }
  brush.putImageData(pixels, 0, 0)

  // Права стіна заходить у верхній фрагмент. Її відділяє похилий край покрівлі.
  const slope = new Path2D(
    joined ? `M0 0 H${art.width} V413 H98 V424 H0 Z` : 'M0 0 H764 V96 L590 404 H524 V413 H98 V424 H0 Z',
  )
  const faded = art.cloneNode()
  const overlay = faded.getContext('2d')
  overlay.drawImage(art, 0, 0)
  overlay.globalCompositeOperation = 'destination-out'
  overlay.globalAlpha = 0.6
  overlay.fill(slope)

  const mask = document.createElement('canvas')
  mask.width = Math.round(art.width * scale)
  mask.height = Math.round(top.naturalHeight * scale)
  const context = mask.getContext('2d')
  context.scale(scale, scale)
  context.clip(slope)
  context.drawImage(art, 0, 0)
  const roof = context.getImageData(0, 0, mask.width, mask.height)
  return { art, faded, roof, sourceWidth: top.naturalWidth }
}

function streetRows(houses) {
  // Малюємо зліва направо, щоб права кам’яниця перекривала бічну стіну лівої.
  houses.sort((a, b) => a.end.r - b.end.r || a.end.q - b.end.q)
  const rows = []
  for (const house of houses) {
    const previous = rows.at(-1)?.at(-1)
    if (
      house.width === 2 ||
      previous?.width !== house.width ||
      previous.end.r !== house.end.r ||
      previous.end.q + house.width !== house.end.q
    )
      rows.push([])
    rows.at(-1).push(house)
  }
  return rows
}

function prepareStreet(row) {
  const { anchor, end, art, width } = row[0]
  if (width === 1) return shedRow(row, row[0].shed)
  const first = center(anchor)
  const last = center(end)
  const w = width === 3 ? houseWidth : 2 * pitch * 0.91
  const h = (w * art.height) / art.width
  const base = last.y + 34
  // Відстань між опорами фасаду кам’яниці в PNG.
  const facadeStep = 1130
  const span = width * pitch
  const scaleX = (w + (row.length - 1) * span) / (art.width + (row.length - 1) * facadeStep)
  const x = (first.x + last.x - w) / 2
  const roofHeight = document.getElementById('part-roof_left').height
  const mask = document.createElement('canvas')
  mask.width = Math.round(art.width * scaleX)
  mask.height = Math.round((h * roofHeight) / art.height)
  const brush = mask.getContext('2d')
  brush.drawImage(art, 0, 0, art.width, roofHeight, 0, 0, mask.width, mask.height)
  const { data } = brush.getImageData(0, 0, mask.width, mask.height)
  return row.map((house, i) => {
    const left = x + i * facadeStep * scaleX
    return {
      layout: house.layout,
      art: house.art,
      bounds: [left, base - h, art.width * scaleX, h],
      roof: { x: left, y: base - h, width: mask.width, height: mask.height, data },
    }
  })
}

function drawUnit(unit, { x, y }) {
  const id = unit.portraitId ?? unit.profileId
  const { zoom, anchorX, anchorY } = paintedPortraits.get(id)
  const badge = badges.get(unit.profileId)
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#060c10d0'
  ctx.beginPath()
  ctx.arc(0, 4, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = badge ? '#ff8a79' : '#84ead9'
  ctx.save()
  ctx.rotate((unit.facing * Math.PI) / 3)
  ctx.beginPath()
  ctx.moveTo(26, -8)
  ctx.lineTo(36, 0)
  ctx.lineTo(26, 8)
  ctx.fill()
  ctx.restore()
  ctx.beginPath()
  ctx.arc(0, 0, tokenRadius, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.beginPath()
  ctx.arc(0, 0, 23, 0, Math.PI * 2)
  ctx.clip()
  const extra = 46 * (zoom - 1)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(faces.get(id), -23 - extra * anchorX, -23 - extra * anchorY, 46 * zoom, 46 * zoom)
  ctx.restore()
  if (badge) ctx.drawImage(badge, -9.5, 12.5, 19, 19)
  ctx.restore()
}

function prepareMap(textures, previous) {
  const modular = mode.dataset.width !== '0'
  // Один крок між рядами для даху й відступ між димарями та літерами.
  const top =
    mode.id === 'edge' || mode.dataset.depth === '1'
      ? radius * 1.5 + 10
      : [0, radius, 12, 0][Number(mode.dataset.width)]
  const height = boardHeight + top
  board.height = height * 2
  board.style.setProperty('--aspect', boardWidth / height)
  ctx.setTransform(2, 0, 0, 2, 0, top * 2)
  const scene = scenes[picker.selectedIndex]
  const { map, heroes, enemies } = scene.encounter
  const cells = readMap(map)
  const layouts = previous?.layouts ?? initialBuildings(scene)
  const units = previous?.units ?? [...heroes, ...enemies].map((unit) => ({ ...unit, start: unit.hex }))
  const occupied = []
  for (const cell of Object.values(cells)) {
    const { x, y } = center(cell)
    Object.assign(cell, { x, y })
    if (cell.object !== 'house') continue
    cell.object = undefined
    cell.blocksMovement = false
    cell.decorations = cell.decorations.filter((id) => id !== 'lantern')
  }
  for (const layout of layouts) {
    const { footprint, width, lit } = layout
    const label = footprint.length === 1 ? footprint[0] : footprint[0] + '–' + footprint.at(-1)
    for (const hex of footprint) {
      const cell = cells[hex]
      if (blockedBy(cell, units)) throw new Error('Недоступний гекс ' + hex)
      if (!modular) {
        cell.object = 'house'
        if (lit) cell.decorations.push('lantern')
      }
      cell.layout = layout
      cell.blocksMovement = true
      cell.building = label
      cell.shed = modular && width === 1
      occupied.push(cell)
    }
  }

  const terrain = document.createElement('canvas')
  terrain.width = board.width
  terrain.height = board.height
  const ground = terrain.getContext('2d')
  ground.setTransform(2, 0, 0, 2, 0, top * 2)
  paintTerrain(ground, Object.values(cells))
  // Переносимо літери стовпців вище даху, координати гексів залишаються ігровими.
  if (top) {
    const strip = center(cells.A1).y - radius
    ground.drawImage(terrain, 0, top * 2, terrain.width, strip * 2, 0, -top, boardWidth, strip)
    ground.clearRect(0, 0, boardWidth, strip)
  }
  const houses = modular
    ? layouts.map((layout, i) => {
        const { tiles, width, lit } = layout
        return {
          layout,
          width,
          anchor: cells[tiles[0]],
          end: cells[tiles.at(-1)],
          ...(width === 1
            ? { shed: textures.shed }
            : { art: textures.large[i % textures.large.length][Number(lit)] }),
        }
      })
    : []
  const sprites = streetRows(houses).flatMap(prepareStreet)
  // Під кам’яницею немає позначки вільної бруківки, навіть коли дах прозорий.
  if (modular) {
    ground.fillStyle = '#172025'
    for (const cell of occupied) {
      hexPath(ground, cell)
      ground.fill()
    }
  }
  const stats =
    'Споруд — ' +
    layouts.length +
    ' · Гексів під забудовою — ' +
    occupied.length +
    ' із ' +
    Object.keys(cells).length
  document.getElementById('stats').textContent = stats
  board.setAttribute('aria-label', picker.value + '. ' + stats)
  for (const button of modes) button.setAttribute('aria-pressed', button === mode)
  fade.disabled = !modular
  return { cells, units, terrain, sprites, occupied, layouts, top, height }
}

function hexPath(context, cell) {
  context.beginPath()
  for (const point of vertices(cell.x, cell.y, radius - 1)) context.lineTo(point.x, point.y)
  context.closePath()
}

function mark(cell, color) {
  hexPath(ctx, cell)
  ctx.lineWidth = 2
  ctx.strokeStyle = color
  ctx.fillStyle = color + '33'
  ctx.fill()
  ctx.stroke()
}

function drawBuildingPreview(map, drag, preview) {
  const { source, sprite, target, point } = drag
  const dx = (target ?? point).x - source.x
  const dy = (target ?? point).y - source.y
  ctx.save()
  ctx.globalAlpha = preview.reason ? 0.45 : 0.8
  ctx.translate(dx, dy)
  if (sprite) {
    ctx.drawImage(sprite.previewArt ?? sprite.art, ...sprite.bounds)
  } else {
    // У режимі «Як у грі» умовні будинки вже намальовано на бруківці.
    hexPath(ctx, source)
    ctx.clip()
    ctx.drawImage(map.terrain, 0, -map.top, boardWidth, map.height)
  }
  ctx.restore()
  for (const cell of preview.group) mark(cell, preview.reason ? '#ff857b' : '#84ead9')
}

function enablePlacement(textures) {
  let map
  let drag
  let hovered
  const hint = 'Перетягни фішку або споруду на вільне місце'
  function previewDrag() {
    if (drag.source)
      return buildingPreview(drag.source.layout, drag.source, drag.target, map.cells, map.units)
    return placementPreview(drag.target, map.units, drag.unit)
  }
  function render(message = hint, invalid = false) {
    const { cells, terrain, units, sprites, occupied } = map
    const preview = drag && previewDrag()
    const placed = units.filter((unit) => unit !== drag?.unit)
    const tokens = placed.map((unit) => cells[unit.hex])
    ctx.clearRect(0, -map.top, boardWidth, map.height)
    ctx.drawImage(terrain, 0, -map.top, boardWidth, map.height)
    for (const unit of placed) drawUnit(unit, cells[unit.hex])
    if (preview?.landing) tokens.push(preview.landing)
    const behind = new Set()
    ctx.save()
    ctx.shadowColor = '#040606dc'
    ctx.shadowOffsetY = 6
    ctx.shadowBlur = 9
    ctx.imageSmoothingQuality = 'high'
    for (const sprite of sprites) {
      const { art, faded, bounds, roof } = sprite
      if (sprite === drag?.sprite) {
        ctx.globalAlpha = 0.2
        ctx.drawImage(art, ...bounds)
        continue
      }
      const covered = tokens.filter((point) => coversToken(roof, point, tokenRadius))
      for (const point of covered) behind.add(point.hex)
      const dim = fade.checked && covered.length > 0
      ctx.globalAlpha = dim && !faded ? 0.4 : 1
      ctx.drawImage(dim && faded ? faded : art, ...bounds)
    }
    ctx.restore()
    // Навіть за непрозорим дахом має бути видно, звідки забрати фішку.
    for (const unit of placed) {
      if (!behind.has(unit.hex)) continue
      const cell = cells[unit.hex]
      if (fade.checked) drawUnit(unit, cell)
      else {
        ctx.save()
        ctx.strokeStyle = badges.has(unit.profileId) ? '#ff8a79' : '#84ead9'
        ctx.lineWidth = 2
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        ctx.arc(cell.x, cell.y, tokenRadius, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
    }
    const focus = drag?.source ? undefined : (drag?.target ?? hovered)
    for (const cell of occupied) {
      if (cell === focus) mark(cell, '#ff857b')
      else if (outline.checked || cell.building === focus?.building) mark(cell, '#ffdb8c')
    }
    if (drag) {
      const { unit, target, point } = drag
      const { reason } = preview
      invalid = !!reason
      if (drag.source) {
        drawBuildingPreview(map, drag, preview)
        message = drag.source.building + ' → ' + (reason || preview.layout.footprint.join(', '))
      } else {
        if (target && !target.building) mark(target, invalid ? '#ff857b' : '#84ead9')
        drawUnit(unit, point)
        message =
          unit.hex + ' → ' + (target?.hex ?? 'за межами поля') + (target && reason ? ' · ' + reason : '')
      }
    } else if (hovered) {
      const reason = blockedBy(hovered, units)
      if (!reason) mark(hovered, '#84ead9')
      message = hovered.hex + ' · ' + (reason ? reason + ' · Потягни, щоб перемістити' : 'Вільно за будинком')
    }
    if (!drag && !hovered && !invalid && behind.size) {
      message +=
        ' · Під дахом ' + [...behind].join(', ') + ' · Непрозорість ' + (fade.checked ? '40%' : '100%')
    }
    if (position.textContent !== message) position.textContent = message
    position.toggleAttribute('data-blocked', invalid)
    reset.disabled =
      !units.some((unit) => unit.hex !== unit.start) &&
      !map.layouts.some((layout) => layout.footprint[0] !== layout.start)
  }

  function pointer(event) {
    const rect = board.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) * boardWidth) / rect.width,
      y: ((event.clientY - rect.top) * map.height) / rect.height - map.top,
    }
  }
  function hit(point) {
    return map.units.find((unit) => {
      const cell = map.cells[unit.hex]
      return Math.hypot(cell.x - point.x, cell.y - point.y) <= tokenRadius
    })
  }
  function buildingAt(point, cell) {
    if (cell?.layout) return cell
    // Дах можна захопити за межами основи. Фішка за дахом має пріоритет.
    const sprite = map.sprites.findLast(({ roof }) => coversToken(roof, point, 1))
    if (!sprite) return
    const distance = (tile) => Math.hypot(tile.x - point.x, tile.y - point.y)
    return sprite.layout.footprint
      .map((hex) => map.cells[hex])
      .reduce((a, b) => (distance(a) < distance(b) ? a : b))
  }
  function cancel() {
    if (!drag) return
    const { id } = drag
    drag = undefined
    if (board.hasPointerCapture(id)) board.releasePointerCapture(id)
    board.style.cursor = ''
    render()
  }
  board.onpointerdown = (event) => {
    if (drag || event.button !== 0 || !event.isPrimary) return
    const point = pointer(event)
    const unit = hit(point)
    const source = unit ? undefined : buildingAt(point, cellAt(Object.values(map.cells), point, radius))
    if (!unit && !source) return
    hovered = undefined
    const target = source ?? map.cells[unit.hex]
    board.setPointerCapture(event.pointerId)
    drag = {
      id: event.pointerId,
      unit,
      source,
      sprite: source && map.sprites.find((sprite) => sprite.layout === source.layout),
      target,
      point: target,
      dx: target.x - point.x,
      dy: target.y - point.y,
    }
    board.style.cursor = 'grabbing'
    render()
  }
  function track(event) {
    const point = pointer(event)
    drag.point = { x: point.x + drag.dx, y: point.y + drag.dy }
    const outside = point.x < 0 || point.x > boardWidth || point.y < -map.top || point.y > boardHeight
    drag.target = outside ? undefined : cellAt(Object.values(map.cells), drag.point, radius)
  }
  board.onpointermove = (event) => {
    if (!drag) {
      const point = pointer(event)
      const unit = hit(point)
      const cell = unit ? undefined : cellAt(Object.values(map.cells), point, radius)
      const behindRoof =
        cell &&
        !blockedBy(cell, map.units) &&
        map.sprites.some(({ roof }) => coversToken(roof, cell, tokenRadius))
      const next = cell?.building || behindRoof ? cell : undefined
      board.style.cursor = unit || buildingAt(point, cell) ? 'grab' : ''
      if (hovered !== next) {
        hovered = next
        render()
      }
      return
    }
    if (drag.id !== event.pointerId) return
    track(event)
    render()
  }
  board.onpointerleave = () => {
    if (!hovered) return
    hovered = undefined
    render()
  }
  board.onpointerup = (event) => {
    if (drag?.id !== event.pointerId) return
    track(event)
    const { unit, source, target } = drag
    const { reason, layout } = previewDrag()
    drag = undefined
    board.style.cursor = ''
    const from = source?.building ?? unit.hex
    if (reason) return render(reason + ' · Повернення на ' + from, true)
    if (source) {
      if (source === target) return render()
      const layouts = map.layouts.map((old) => (old === source.layout ? layout : old))
      map = prepareMap(textures, { layouts, units: map.units })
      render(from + ' → ' + map.cells[target.hex].building)
    } else {
      unit.hex = target.hex
      render(from === unit.hex ? hint : from + ' → ' + unit.hex)
    }
  }
  board.onlostpointercapture = board.onpointercancel = (event) => {
    if (drag?.id === event.pointerId) cancel()
  }
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cancel()
  })
  window.addEventListener('blur', cancel)
  window.addEventListener('hashchange', cancel)
  outline.onchange = fade.onchange = () => render()
  const load = () => {
    cancel()
    hovered = undefined
    try {
      map = prepareMap(textures)
      board.hidden = false
      render()
    } catch (error) {
      board.hidden = true
      document.getElementById('stats').textContent = error.message
    }
  }
  picker.onchange = load
  reset.onclick = load
  for (const button of modes)
    button.onclick = () => {
      if (mode === button) return
      mode = button
      load()
    }
  load()
}

function loadImage(target, id, src) {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      target.set(id, image)
      resolve()
    }
    image.onerror = () => reject(new Error('Не вдалося відкрити портрет або значок ' + id))
    image.src = src
  })
}

async function start() {
  board.width = boardWidth * 2
  const ids = new Set()
  for (const { encounter } of scenes) {
    picker.add(new Option(encounter.name.split(' · ').at(-1)))
    for (const unit of [...encounter.heroes, ...encounter.enemies]) ids.add(unit.portraitId ?? unit.profileId)
  }
  await Promise.all([
    ...Array.from(ids, (id) => loadImage(faces, id, paintedPortraits.get(id).src)),
    ...Array.from(archetypeBadges, ([id, src]) => loadImage(badges, id, src)),
  ])
  const variants = (layout) => [houseTexture(layout, false), houseTexture(layout, true)]
  const large = [
    ['window', 'door', 'wall'],
    ['door', 'window', 'window'],
    ['wall', 'window', 'door'],
    ['window', 'door', 'window'],
  ].map(variants)
  // Висота полотна дверей у вихідних PNG — 286 пкс у кам’яниці та 378 у сараї.
  const scale = (houseWidth / large[0][0].width) * (286 / 378)
  const shed = { scale, single: shedTexture(scale, false), joined: shedTexture(scale, true) }
  enablePlacement({ shed, large })
}

window.addEventListener('load', () =>
  start().catch((error) => {
    document.getElementById('city').textContent = error.message
    console.error(error)
  }),
)
