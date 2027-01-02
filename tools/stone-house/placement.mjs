// На верхньому краю дах виступає за поле, тому на мапі лишається тільки основа.
export function buildingLayout(anchor, width, depth, topEdge = false) {
  const rows = width === 3 && !topEdge ? 2 : 1
  const tiles = Array.from(
    { length: width * rows },
    (_, i) =>
      String.fromCharCode(anchor.charCodeAt(0) + (i % width)) +
      (Number(anchor.slice(1)) + Math.floor(i / width)),
  )
  return { width, tiles, footprint: tiles.slice(-width * depth) }
}

export function edgeBuildings() {
  return [
    buildingLayout('A1', 3, 1, true),
    buildingLayout('D1', 3, 1, true),
    buildingLayout('J1', 1, 1),
    buildingLayout('L1', 1, 1),
    buildingLayout('A8', 1, 1),
    buildingLayout('B8', 1, 1),
    buildingLayout('J7', 3, 1),
  ]
}

// Прив’язка до власного гекса не залежить від кількості сусідів.
// Змінюється лише правий край малюнка, під час перетягування торець цілий.
export function shedRow(row, { scale, single, joined }) {
  const width = single.sourceWidth * scale
  const height = single.art.height * scale
  return row.map(({ layout, anchor }, i) => {
    const { art, faded, roof } = i === row.length - 1 ? single : joined
    const x = anchor.x + 3 - width / 2
    const y = anchor.y + 30 - height
    return {
      layout,
      art,
      faded,
      bounds: [x, y, art.width * scale, height],
      previewArt: single.art,
      roof: { x, y, width: roof.width, height: roof.height, data: roof.data },
    }
  })
}

// Зберігаємо позицію захопленої секції всередині основи навіть при зміні парності ряду.
export function buildingPreview(layout, grabbed, target, cells, units) {
  if (!target) return { group: [], reason: 'Поза полем' }
  const { width, footprint } = layout
  const index = footprint.indexOf(grabbed.hex)
  const column = String.fromCharCode(target.hex.charCodeAt(0) - (index % width))
  const row = Number(target.hex.slice(1)) - Math.floor(index / width)
  const depth = footprint.length / width
  const overhang = width === 3 && depth === 1 && row > 1
  const next = buildingLayout(column + (overhang ? row - 1 : row), width, depth, row === 1 && depth === 1)
  const group = next.footprint.map((hex) => cells[hex]).filter(Boolean)
  if (group.length !== footprint.length) return { group, reason: 'Поза полем' }
  for (const cell of group) {
    if (footprint.includes(cell.hex)) continue
    const reason = blockedBy(cell, units)
    if (reason) return { group, reason: cell.hex + ' · ' + reason }
  }
  return { group, reason: '', layout: { ...layout, ...next } }
}

// Координати в логічних пікселях поля, незалежно від CSS і щільності екрана.
export function cellAt(cells, point, radius) {
  const half = (Math.sqrt(3) * radius) / 2
  return cells.find(({ x, y }) => {
    const dx = Math.abs(x - point.x)
    const dy = Math.abs(y - point.y)
    return dx <= half && dy + dx / Math.sqrt(3) <= radius
  })
}

export function blockedBy(cell, units, moving) {
  if (!cell) return 'Поза полем'
  if (cell.shed) return 'Зайнято сараєм ' + cell.hex
  if (cell.building) return 'Зайнято будинком ' + cell.building
  if (cell.blocksMovement) return 'Перешкода'
  if (units.some((unit) => unit !== moving && unit.hex === cell.hex)) return 'Тут уже є фішка'
  return ''
}

// Перевіряємо перекриття там, де фішка стане після відпускання.
export function placementPreview(target, units, moving) {
  const reason = blockedBy(target, units, moving)
  return { reason, landing: reason ? undefined : target }
}

// Альфа-канал даху без тіні. Прозорі кути PNG не мають приховувати фішку.
export function coversToken(roof, token, radius) {
  const cx = token.x - roof.x
  const cy = token.y - roof.y
  const top = Math.max(0, Math.ceil(cy - radius))
  const bottom = Math.min(roof.height - 1, Math.floor(cy + radius))
  if (cx < -radius || cx > roof.width + radius) return false
  for (let y = top; y <= bottom; y++) {
    const dx = Math.sqrt(radius ** 2 - (cy - y) ** 2)
    const left = Math.max(0, Math.ceil(cx - dx))
    const right = Math.min(roof.width - 1, Math.floor(cx + dx))
    for (let x = left; x <= right; x++) {
      if (roof.data[(y * roof.width + x) * 4 + 3] >= 128) return true
    }
  }
  return false
}
