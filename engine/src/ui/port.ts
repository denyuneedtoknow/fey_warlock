import catalog from '../../../content/terrain/catalog.json'
import type { Cell, Hex, MapObjectId } from '../contracts'

const urls = import.meta.glob<string>('../../../assets/runtime/environments/port/*.png', {
  eager: true,
  import: 'default',
  query: '?url',
})

export const portObjects = (Object.keys(catalog.objects) as MapObjectId[]).filter(
  (id) => 'sprite' in catalog.objects[id],
)
export const spriteUrl = (id: MapObjectId) => urls['../../../assets/runtime/environments/port/' + id + '.png']
export const flames = {
  url: urls['../../../assets/runtime/environments/port/campfire_flames.png'],
  frameWidth: 280,
  frameHeight: 408,
  width: 30,
  height: 44,
  base: 6,
  duration: 450,
}
const images = new Map<MapObjectId, HTMLImageElement>()
const lightCrowns = new Map<MapObjectId, HTMLCanvasElement>()
export const isTree = (id?: MapObjectId) => id === 'oak' || id === 'coastal_pine'

// Два сусідні гекси позаду дерева в осьових координатах.
export function fadedTrees(cells: Cell[], visible: ReadonlySet<Hex>) {
  const occupied = cells.filter((cell) => visible.has(cell.hex))
  return new Set(
    cells
      .filter(
        (tree) =>
          isTree(tree.object) &&
          occupied.some((cell) => cell.r === tree.r - 1 && (cell.q === tree.q || cell.q === tree.q + 1)),
      )
      .map((tree) => tree.hex),
  )
}

function translucentCrown(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0)
  // Крона стає напівпрозорою, а стовбур і коріння залишаються непрозорими.
  const mask = ctx.createLinearGradient(0, 0, 0, image.height)
  mask.addColorStop(0.44, 'rgba(0,0,0,0.4)')
  mask.addColorStop(0.7, '#000')
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = mask
  ctx.fillRect(0, 0, image.width, image.height)
  return canvas
}

// У редакторі доступна вся палітра. Для окремого бою потрібні лише об’єкти цієї мапи.
export async function loadPort(cells?: Cell[]) {
  const used = cells && new Set(cells.map((c) => c.object))
  await Promise.all(
    portObjects.map(async (id) => {
      if (used && !used.has(id)) return
      const image = new Image()
      image.src = spriteUrl(id)
      try {
        await image.decode()
        images.set(id, image)
        if (isTree(id)) lightCrowns.set(id, translucentCrown(image))
      } catch {
        console.warn('Не вдалося завантажити зображення', id)
      }
    }),
  )
}

const isFence = (cell: Cell) => cell.object === 'fence' || cell.object === 'broken_fence'

// У трикутнику з трьох секцій пріоритет має стик в одній колонці.
// Інакше на повороті утворюється зайва поперечина.
export function fenceLinks(cell: Cell, cells: Cell[]) {
  const nearby = cells.filter((n) => isFence(n) && Math.abs(n.r - cell.r) <= 1)
  const horizontal = (dq: number) => nearby.some((n) => n.r === cell.r && n.q === cell.q + dq)
  const slopes = nearby.filter((n) => {
    const dr = n.r - cell.r
    if (!dr || Math.abs(2 * (n.q - cell.q) + dr) !== 1) return false
    if (n.hex[0] === cell.hex[0]) return true
    return !nearby.some((other) =>
      (other.r === n.r && other.hex[0] === cell.hex[0]) ||
      (other.r === cell.r && other.hex[0] === n.hex[0]))
  })
  return { left: horizontal(-1), right: horizontal(1), slopes }
}

function projectedFence(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement | HTMLCanvasElement, cell: Cell,
  links: ReturnType<typeof fenceLinks>, pitch: number,
) {
  // Лише дошки йдуть у глибину. Стовпи з вихідного спрайта завжди вертикальні.
  const post = (x: number, y: number) =>
    ctx.drawImage(image, 0, 0, image.width * 0.205, image.height, x - 7, y - 44, 14, 44)
  const rails = (dx: number, dy: number, boards = image) => {
    ctx.save()
    ctx.transform(dx, dy, 0, 1, 0, 0)
    ctx.drawImage(boards, boards.width * 0.22, 0, boards.width * 0.56, boards.height, 0, -44, 1, 44)
    ctx.restore()
  }
  for (const n of links.slopes) {
    if (n.r > cell.r) continue // кожен стик малює нижня секція
    const dx = (n.q - cell.q - 0.5) * pitch
    const dy = -pitch * Math.sqrt(3) / 2
    rails(dx, dy, n.object === 'broken_fence' ? images.get(n.object) : image)
    post(dx, dy)
  }
  for (const sign of [-1, 1]) {
    if (sign < 0 ? !links.left : !links.right) continue
    const edge = sign * pitch / 2
    rails(edge, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(-pitch / 2, -44, pitch, 44)
    ctx.clip()
    post(edge, 0)
    ctx.restore()
  }
  post(0, 0)
}

export function paintPort(
  ctx: CanvasRenderingContext2D,
  cell: Cell,
  cells: Cell[],
  pitch: number,
  fade: boolean,
  y: number,
) {
  const id = cell.object
  if (!id || (cell.objectAnchor && cell.objectAnchor !== cell.hex)) return
  const item = catalog.objects[id]
  if (!('sprite' in item)) return
  const image = (fade ? lightCrowns.get(id) : undefined) ?? images.get(id)
  const { width, base } = item.sprite
  ctx.save()
  // Стовбур нахиленої сосни зміщений ліворуч від центра спрайта.
  const offset = id === 'coastal_pine' ? 10 : 0
  ctx.translate('hexes' in item ? ((item.hexes - 1) * pitch) / 2 : offset, base)
  if (image) {
    const fence = id === 'fence' || id === 'broken_fence'
    const height = fence ? 44 : (width * image.height) / image.width
    if (isTree(id) && height > y + base - 2) {
      // На верхньому краю вписуємо крону, не зсуваючи коріння на сусідній гекс.
      const scale = (y + base - 2) / height
      ctx.scale(scale, scale)
    }
    const links = fence ? fenceLinks(cell, cells) : undefined
    ctx.imageSmoothingQuality = 'high'
    if (id === 'campfire') {
      const glow = ctx.createRadialGradient(0, -base, 8, 0, -base, 40)
      glow.addColorStop(0, '#ff931e94')
      glow.addColorStop(1, '#ff761500')
      ctx.fillStyle = glow
      ctx.fillRect(-40, -base - 40, 80, 80)
    }
    ctx.shadowColor = '#000b'
    ctx.shadowBlur = 7
    ctx.shadowOffsetY = 5
    if (links?.slopes.length) projectedFence(ctx, image, cell, links, pitch)
    else {
      // Дві половини стовпчика утворюють один стик.
      const start = links?.left ? Math.round(image.width * 0.095) : 0
      const end = links?.right ? Math.round(image.width * 0.905) : image.width
      ctx.drawImage(image, start, 0, end - start, image.height, -width / 2, -height, width, height)
    }
  } else {
    ctx.fillStyle = '#ffac8d'
    ctx.fillText(item.name, 0, -base, width)
  }
  ctx.restore()
}
