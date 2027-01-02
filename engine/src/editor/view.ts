import { sources, type Placement } from '../content'
import type { Cell, Content } from '../contracts'
import crest from '../ui/crest.svg'
import { icon } from '../ui/icons'
import { escape, facing } from '../ui/panels'
import { archetypeBadge } from '../ui/archetypeBadges'
import { portraitOptions } from '../ui/portraits'
import { boardWidth, boardHeight, radius, center, paintTerrain, terrainName } from '../ui/terrain'
import { isGround, type Layer, type TileBrush } from './model'
import { placementPortrait, portraitThumbnail } from './portraits'
import { flames, portObjects, spriteUrl } from '../ui/port'

const action = (id: string, image: Parameters<typeof icon>[0], label: string) =>
  `<button data-action="${id}" title="${label}" aria-label="${label}">${icon(image)}<span>${label}</span></button>`

export function isTileBrush(id: string): id is TileBrush {
  return id === 'litHouse' || isGround(id) || Object.hasOwn(sources.terrainCatalog.objects, id)
}

export function tileLabel(cell: Cell) {
  return cell.decorations.includes('lantern') ? 'Будинок з ліхтарем' : terrainName(cell)
}

export function layout(content: Content) {
  const brushes: TileBrush[] = ['house', 'litHouse', 'cart', 'barrels', 'bales']
  const { terrain, objects } = sources.terrainCatalog
  const shortNames: Partial<Record<TileBrush, string>> = {
    coastal_pine: 'Сосна',
    bramble: 'Кущ',
    broken_fence: 'Зламаний',
    overturned_boat: 'Човен ×2',
    lobster_traps: 'Пастки',
    bollard: 'Кнехт',
  }
  const port = portObjects.map((id) => {
    const name = escape(objects[id].name)
    const image = `<img src="${spriteUrl(id)}" alt="">`
    const preview = id === 'campfire' ? `<span class="ed-fire">${image}</span>` : image
    return `<button data-tool="${id}" title="${name}" aria-label="${name}">${preview}${shortNames[id] ?? name}</button>`
  })
  const tool = (id: TileBrush) => {
    const name = id === 'litHouse' ? 'З ліхтарем' : isGround(id) ? terrain[id].name : objects[id].name
    const title = id === 'litHouse' ? 'Будинок з ліхтарем' : id === 'house' ? 'Будинок без ліхтаря' : name
    return `<button data-tool="${id}" title="${escape(title)}" aria-label="${escape(title)}"><canvas width="120" height="136" aria-hidden="true"></canvas>${escape(name)}</button>`
  }
  const units = (profiles: object) =>
    Object.keys(profiles)
      .map(
        (id) =>
          `<button data-tool="${id}">${portraitThumbnail(id)}
      ${escape(content.profiles[id].name)}<small></small></button>`,
      )
      .join('')
  const cells = Object.values(content.cells).map((cell) => {
    const { x, y } = center(cell)
    return `<button data-hex="${cell.hex}" style="left:${(x / boardWidth) * 100}%;top:${(y / boardHeight) * 100}%"></button>`
  })
  return `<header><div class="ed-wrap top">
    <a href="./" class="brand" title="Перейти до гри"><img src="${crest}" alt="">Fey Warlock</a>
    <span class="filigree"></span><div class="ed-files">
    ${action('new', 'file', 'Нова')}${action('maps', 'book', 'Мої мапи')}${action('original', 'map', 'Засідка')}
    ${action('port', 'anchor', 'Мапа порту')}
    ${action('import', 'open', 'Імпорт')}${action('export', 'download', 'Експорт JSON')}
    <input type="file" accept=".json,application/json" hidden></div></div></header>
    <main class="ed-wrap">
    <div class="ed-heading"><div class="ed-name">
      <h1 class="eyebrow">${icon('map')}Редактор мап</h1>
      <label><input aria-label="Назва сутички" spellcheck="false">${icon('edit')}</label>
    </div>
    <div class="ed-actions">${action('undo', 'undo', 'Скасувати')}${action('redo', 'redo', 'Повторити')}
      <button data-action="saveMap">${icon('save')}Зберегти мапу</button>
      <button class="primary" data-action="play">${icon('play')}Тестувати бій</button>
    </div></div>
    <div class="ed-grid" style="--flames:url('${flames.url}');--burn:${flames.duration}ms;--fire-width:${100 * flames.width / (radius * Math.sqrt(3))}%;--fire-bottom:${50 - 50 * flames.base / radius}%">
      <section class="ed-palette"><h2>Інструменти</h2>
        <button data-tool="select">${icon('select')}Вибір</button>
        <button data-tool="erase">${icon('erase')}Гумка</button>
        <div class="ed-ground" role="group" aria-label="Покриття">${tool('.')}${tool('s')}</div>
        <div class="ed-tabs" role="group" aria-label="Місцевість">
          <button data-palette="city" aria-pressed="true">Місто</button>
          <button data-palette="port" aria-pressed="false">Порт</button>
        </div>
        <div class="ed-city">${brushes.map(tool).join('')}</div>
        <div class="ed-port" hidden>${port.join('')}</div>
      </section>
      <section class="ed-arena">
        <div class="ed-sight" role="group" aria-label="Видимість на початку бою">
          <strong>${icon('eye')}Видимість</strong>
          <button data-sight="off">Вимк.</button>
          <button data-sight="heroes">Герої</button>
          <button data-sight="enemies">Вороги</button>
          <select aria-label="Видимість окремої фішки"></select>
          <output aria-live="polite"></output>
        </div>
        <div class="ed-board" style="--hex-width:${(radius * Math.sqrt(3) * 100) / boardWidth}%;--hex-height:${(2 * radius * 100) / boardHeight}%" role="group" aria-label="Редагування поля">
          <canvas width="${2 * boardWidth}" height="${2 * boardHeight}"></canvas>${cells.join('')}
        </div>
        <div class="ed-info"><strong></strong><span></span></div>
      </section>
      <section class="ed-palette ed-units">
        <h2>Герої</h2>${units(sources.heroes)}
        <h2>Вороги</h2>${units(sources.enemies)}
        <p>Виберіть персонажа й натисніть на вільний гекс. Щоб змінити портрет ворога, виберіть його на полі.</p>
      </section>
      <section class="ed-orders" id="enemy-orders" tabindex="-1" aria-label="Накази ворогу" hidden></section>
    </div>
    <div class="ed-inspector"></div>
    <div class="ed-status"><span>12 × 8 · 5 фт / гекс</span><span class="ed-count"></span>
      <span role="status"></span></div>
    </main>
    <dialog class="ed-library" aria-labelledby="ed-library-title"></dialog>`
}

// Мініатюри інструментів використовують ті ж малюнки, що й поле.
export function previews(root: HTMLElement) {
  for (const canvas of root.querySelectorAll<HTMLCanvasElement>('[data-tool] canvas')) {
    const brush = canvas.parentElement!.dataset.tool as TileBrush
    const lamp = brush === 'litHouse'
    const ctx = canvas.getContext('2d')!
    ctx.scale(1.7, 1.7)
    ctx.translate(-30, -30)
    const object = lamp ? 'house' : isGround(brush) ? undefined : brush
    const { terrain, objects } = sources.terrainCatalog
    const surface = isGround(brush) ? brush : '.'
    const { blocksMovement, blocksSight } = object ? objects[object] : terrain[surface]
    paintTerrain(ctx, [
      {
        hex: 'A1',
        q: 0,
        r: 0,
        terrain: surface,
        object,
        decorations: lamp ? ['lantern'] : [],
        blocksMovement,
        blocksSight,
      },
    ])
  }
}

export function drawTerrain(canvas: HTMLCanvasElement, content: Content, faded: ReadonlySet<string>) {
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, boardWidth, boardHeight)
  paintTerrain(ctx, Object.values(content.cells), faded)
}

export function token(unit: Placement) {
  const { src, zoom, anchorX, anchorY } = placementPortrait(unit)
  const tint = Object.hasOwn(sources.heroes, unit.profileId) ? 'var(--mint)' : '#ff8a79'
  return `<i style="--tint:${tint};--turn:${unit.facing * 60}deg;width:${(48 / (radius * Math.sqrt(3))) * 100}%">
    <b style="background:url('${src}') ${anchorX * 100}% ${anchorY * 100}% / ${zoom * 100}%"></b>${archetypeBadge(unit.profileId)}</i>`
}

function portraitPicker(unit: Placement) {
  const options = portraitOptions(unit.profileId)
  if (!options.length) return ''
  return `<div class="ed-portrait-picker" role="group" aria-label="Портрет ворога">
    <button data-portrait="" aria-pressed="${!unit.portraitId}" title="Випадковий портрет">Випадково</button>
    ${options
      .map(
        ({
          id,
          src,
          label,
        }) => `<button data-portrait="${id}" aria-label="${escape(label)}" title="${escape(label)}"
        aria-pressed="${unit.portraitId === id}"><img draggable="false" alt="" src="${src}"/></button>`,
      )
      .join('')}</div>`
}

const layers = { sight: 'Видимість', move: 'Рух', attack: 'Атака' }
export function inspector(content: Content, unit: Placement, layer?: Layer, ordering = false) {
  const { profileId: id, hex } = unit
  const enemy = Object.hasOwn(sources.enemies, id)
  const targets = content.spawns
    .filter((p) => p.side === 'heroes')
    .map(
      (hero) =>
        `<option value="${hero.instanceId}" ${hero.instanceId === unit.preferredTargetId ? 'selected' : ''}>
    ${escape(content.profiles[hero.profileId].name)}</option>`,
    )
  return `<strong>${escape(content.profiles[id].name)} · ${hex}</strong>
    <div role="group" aria-label="Напрям погляду">${facing
      .map((arrow, i) => `<button data-facing="${i}" aria-pressed="${i === unit.facing}">${arrow}</button>`)
      .join('')}</div>
    <div role="group" aria-label="Показати зону">${Object.entries(layers)
      .map(([key, label]) => `<button data-layer="${key}" aria-pressed="${key === layer}">${label}</button>`)
      .join('')}</div>
    ${
      enemy
        ? `${portraitPicker(unit)}
      ${id === 'thug' ? '' : `<label>Ціль <select><option value="">Авто</option>${targets.join('')}</select></label>`}
      <button data-action="orders" aria-controls="enemy-orders" aria-expanded="${ordering}">
        ${icon('log')}${ordering ? 'Сховати накази' : 'Накази' + (unit.orders?.length ? ' · ' + unit.orders.length : '')}
      </button>
      <button data-action="remove">Видалити</button>`
        : ''
    }
    ${action('clear', 'cross', 'Зняти вибір')}`
}
