import alley from '../../content/encounters/street_ambush.json'
import ambush from '../../content/encounters/saved_1797801196403.json'
import { readMap } from '../../engine/src/content/map'
import { boardWidth, boardHeight, center, radius, vertices, paintTerrain } from '../../engine/src/ui/terrain'
import { paintedPortraits } from '../../engine/src/ui/portraits'
import { archetypeBadges } from '../../engine/src/ui/archetypeBadges'

// Верхній лівий гекс кожного будинку. Підбираємо місця окремо для двох
// масштабів, щоб лишити вільними всі стартові позиції та вантажі.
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
const pitch = Math.sqrt(3) * radius
const faces = new Map()
const badges = new Map()
let width = 2

function buildings(scene, cells) {
  const { heroes, enemies, map } = scene.encounter
  const reserved = new Set([...heroes, ...enemies].map((unit) => unit.hex))
  const originals = map.objects.filter((o) => o.id === 'house').map((o) => o.hex)
  const anchors = scene[width] ?? originals
  const result = anchors.map((hex) => {
    const group = []
    for (let row = 0; row < (width === 3 ? 2 : 1); row++) {
      for (let col = 0; col < (width || 1); col++) {
        const key = String.fromCharCode(hex.charCodeAt(0) + col) + (Number(hex.slice(1)) + row)
        const cell = cells[key]
        if (!cell || reserved.has(key) || (cell.object && cell.object !== 'house')) {
          throw new Error('Недоступний гекс ' + key)
        }
        reserved.add(key)
        group.push(cell)
      }
    }
    return group
  })
  return result
}

// Збираємо фасад перед зменшенням, щоб стики між модулями не світилися.
function houseTexture(layout, lit) {
  const art = document.createElement('canvas')
  const brush = art.getContext('2d')
  const image = (key) => document.getElementById('part-' + key)
  art.width = image('roof_left').width + image('roof_middle').width + image('roof_right').width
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
  row(['roof_left', 'roof_middle', 'roof_right'], 0)
  row(['left', ...layout, 'right'], image('roof_left').height)
  return art
}

function streetRows(houses) {
  if (width !== 3) return houses.map((house) => [house])
  // Малюємо зліва направо, щоб права кам’яниця перекривала бічну стіну лівої.
  houses.sort((a, b) => a.anchor.r - b.anchor.r || a.anchor.q - b.anchor.q)
  const rows = []
  for (const house of houses) {
    const previous = rows.at(-1)?.at(-1).anchor
    if (!previous || previous.r !== house.anchor.r || previous.q + width !== house.anchor.q) rows.push([])
    rows.at(-1).push(house)
  }
  return rows
}

function drawStreet(row) {
  const { anchor, end, art } = row[0]
  const first = center(anchor)
  const last = center(end)
  // Залишаємо над димарями місце для літер стовпців.
  const w = width * pitch * [0, 1, 0.91, 1.06][width]
  const h = (w * art.height) / art.width
  const base = last.y + (width === 1 ? 21 : 34)
  // Відстань між опорами фасаду в PNG. Край даху й бічна стіна
  // заходять за сусідній фасад, а зовнішні межі ряду лишаються на місці.
  const facadeStep = 1130
  const span = width * pitch
  const scaleX = (w + (row.length - 1) * span) / (art.width + (row.length - 1) * facadeStep)
  const x = (first.x + last.x - w) / 2
  ctx.save()
  ctx.shadowColor = '#040606dc'
  ctx.shadowOffsetY = 6
  ctx.shadowBlur = 9
  ctx.imageSmoothingQuality = 'high'
  row.forEach((house, i) => {
    ctx.drawImage(house.art, x + i * facadeStep * scaleX, base - h, art.width * scaleX, h)
  })
  ctx.restore()
}

function drawUnit(unit, cell) {
  const { x, y } = center(cell)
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
  ctx.arc(0, 0, 25, 0, Math.PI * 2)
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

function drawMap(textures) {
  const scene = scenes[picker.selectedIndex]
  const { map, heroes, enemies } = scene.encounter
  const cells = readMap(map)
  const groups = buildings(scene, cells)
  const occupied = groups.flat()
  const lamps = new Set(map.decorations.filter((d) => d.id === 'lantern').map((d) => d.hex))
  if (width) {
    for (const cell of Object.values(cells)) {
      if (cell.object !== 'house') continue
      cell.object = undefined
      cell.blocksMovement = false
    }
    for (const cell of occupied) cell.blocksMovement = true
  }
  ctx.clearRect(0, 0, boardWidth, boardHeight)
  paintTerrain(ctx, Object.values(cells))
  if (width) {
    const houses = groups.map((group, i) => {
      const lit = group.some((cell) => lamps.has(cell.hex))
      return { anchor: group[0], end: group.at(-1), art: textures[i % textures.length][Number(lit)] }
    })
    for (const row of streetRows(houses)) drawStreet(row)
  }
  if (outline.checked) {
    ctx.strokeStyle = '#ffdb8c'
    ctx.lineWidth = 2
    ctx.fillStyle = '#ecb54822'
    for (const cell of occupied) {
      const { x, y } = center(cell)
      ctx.beginPath()
      for (const point of vertices(x, y, radius - 1)) ctx.lineTo(point.x, point.y)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    }
  }
  for (const unit of [...heroes, ...enemies]) drawUnit(unit, cells[unit.hex])
  const stats =
    'Будинків — ' +
    groups.length +
    '   ·   Гексів під забудовою — ' +
    occupied.length +
    ' із ' +
    Object.keys(cells).length
  document.getElementById('stats').textContent = stats
  board.setAttribute('aria-label', picker.value + '. ' + stats)
  for (const button of modes) button.setAttribute('aria-pressed', Number(button.dataset.width) === width)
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
  board.height = boardHeight * 2
  ctx.scale(2, 2)
  const ids = new Set()
  for (const { encounter } of scenes) {
    picker.add(new Option(encounter.name.split(' · ').at(-1)))
    for (const unit of [...encounter.heroes, ...encounter.enemies]) ids.add(unit.portraitId ?? unit.profileId)
  }
  await Promise.all([
    ...Array.from(ids, (id) => loadImage(faces, id, paintedPortraits.get(id).src)),
    ...Array.from(archetypeBadges, ([id, src]) => loadImage(badges, id, src)),
  ])
  const textures = [
    ['window', 'door', 'wall'],
    ['door', 'window', 'window'],
    ['wall', 'window', 'door'],
    ['window', 'door', 'window'],
  ].map((layout) => [houseTexture(layout, false), houseTexture(layout, true)])
  const redraw = () => {
    try {
      drawMap(textures)
      board.hidden = false
    } catch (error) {
      board.hidden = true
      document.getElementById('stats').textContent = error.message
    }
  }
  picker.onchange = outline.onchange = redraw
  for (const button of modes)
    button.onclick = () => {
      width = Number(button.dataset.width)
      redraw()
    }
  redraw()
}

window.addEventListener('load', () =>
  start().catch((error) => {
    document.getElementById('city').textContent = error.message
    console.error(error)
  }),
)
