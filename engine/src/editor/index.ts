import { readMap, sources, type Encounter, type Placement } from '../content'
import { mount } from '../ui'
import { portraitOptions } from '../ui/portraits'
import {
  at,
  History,
  newMap,
  openMap,
  overlay,
  paint,
  place,
  roster,
  routeStartError,
  routeStep,
  type Layer,
} from './model'
import { drawTerrain, inspector, isTileBrush, layout, previews, tileLabel, token } from './view'
import { draftOrder, orderError, orderPanel, removeOrder, saveOrder, type DraftOrder } from './orders'
import { libraryPanel } from './libraryPanel'
import './style.css'

const storageKey = 'fey-warlock.editor.v1'

export function mountEditor(root: HTMLElement, libraryNotice = '') {
  document.title = 'Редактор мап · Fey Warlock'
  const editor = document.createElement('div')
  editor.className = 'editor'
  root.append(editor)
  let initial = openMap(sources.street_ambush)
  let notice = ''
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved) {
      initial = openMap(JSON.parse(saved), true)
      notice = 'Відновлено чернетку'
    }
  } catch {
    notice = 'Не вдалося відкрити чернетку'
  }
  const history = new History(initial.encounter)
  let content = initial.content
  editor.innerHTML = layout(content)
  previews(editor)
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => editor.querySelector<T>(selector)!
  const action = (id: string) => get<HTMLButtonElement>(`[data-action="${id}"]`)
  const orders = get('.ed-orders')
  let draft: DraftOrder | undefined
  const board = get('.ed-board')
  const canvas = get<HTMLCanvasElement>('.ed-board canvas')
  const cells = [...board.querySelectorAll<HTMLButtonElement>('[data-hex]')]
  const name = get<HTMLInputElement>('.ed-name input')
  const file = get<HTMLInputElement>('[type=file]')
  const info = get('.ed-info span')
  const status = get('[role=status]')
  const dialog = get<HTMLDialogElement>('.ed-library')
  const library = libraryPanel(dialog, replace, (map) => {
    history.current.id = map.id
    history.current.name = map.name
    refreshTitle()
    saveDraft('Збережено у content/encounters/' + map.id + '.json')
  })
  let tool = 'select'
  let selected: Placement | undefined
  let layer: Layer | undefined
  let stroke: { pointer: number; tool: string; x: number; y: number } | undefined

  function message(text: string, error = false) {
    status.textContent = text
    status.classList.toggle('ed-error', error)
  }
  function saveDraft(fileNotice?: string) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(history.current))
      message(fileNotice ?? 'Чернетку збережено в браузері')
    } catch {
      message('Авточернетка недоступна. ' + (fileNotice ?? 'Експортуйте JSON.'), true)
    }
  }
  function choose(next = 'select', unit?: Placement) {
    tool = next
    selected = unit
    draft = undefined
    layer = undefined
  }

  function hint() {
    if (draft?.action === 'route')
      return draft.path?.length
        ? 'Клацайте гекси по черзі. Клік на попередньому кроці скорочує шлях.'
        : 'Виберіть гекс поруч із позицією ворога на початку цього ходу.'
    if (draft?.action === 'watch')
      return 'Зеленим позначено гекси під обстрілом зі стартової позиції. Виберіть гекс.'
    if (draft)
      return draft.action === 'wait' || draft.action === 'search'
        ? 'Вкажіть номер власного ходу ворога та додайте наказ.'
        : 'Клацніть гекс на полі й збережіть наказ. На ходах без наказів діє звичайний ШІ.'
    if (layer === 'move') return 'Базовий рух за хід без Ривка й телепортації.'
    if (layer === 'attack') return 'Гекси в межах видимості та максимальної дальності атаки з цієї позиції.'
    if (layer === 'sight') return 'Видимі гекси з поточної позиції.'
    if (selected) return 'Клік на бруківці перемістить персонажа. Esc знімає вибір.'
    if (tool === 'select') return 'Виберіть персонажа на полі або інструмент. ПКМ стирає об’єкт.'
    if (tool === 'erase') return 'Проведіть по полю, щоб стерти перешкоди або ворогів.'
    if (tool === 'house') return 'Поставте будинок без ліхтаря або клацніть наявний, щоб прибрати ліхтар.'
    if (tool === 'litHouse')
      return 'Поставте будинок або додайте ліхтар до наявного. Ліхтар буде з боку, вільного від трави.'
    if (isTileBrush(tool)) return 'Затисніть ЛКМ, щоб малювати. ПКМ стирає. Ctrl / ⌘ Z скасовує.'
    return Object.hasOwn(sources.heroes, tool)
      ? 'Оберіть новий гекс героя.'
      : 'Клік на вільному гексі додасть ворога.'
  }

  function describe(hex: string) {
    const unit = at(history.current, hex)
    const tile = unit ? content.profiles[unit.profileId].name : tileLabel(content.cells[hex])
    get('.ed-info strong').textContent = hex + ' · ' + tile
  }

  let terrainKey = ''
  function terrain(refresh = false) {
    const key = JSON.stringify(history.current.map)
    if (key === terrainKey) return
    terrainKey = key
    if (refresh) content.cells = readMap(history.current.map)
    drawTerrain(canvas, content)
  }

  function checkOrder() {
    if (!draft || !selected) return
    const error =
      orderError(selected, draft) ??
      (draft.action === 'route' && draft.turn === 1
        ? routeStartError(content.cells, selected.hex, draft.path ?? [])
        : undefined)
    get('.ed-order-error').textContent = error ?? ''
    action('saveOrder').disabled = !!error
  }
  orders.addEventListener('input', (e) => {
    if (!draft || !(e.target instanceof HTMLInputElement)) return
    draft.turn = e.target.valueAsNumber
    checkOrder()
  })
  orders.addEventListener('change', (e) => {
    if (!draft || !(e.target instanceof HTMLSelectElement)) return
    draft.action = e.target.value as DraftOrder['action']
    render()
  })
  function refreshTitle() {
    name.value = history.current.name
    action('undo').disabled = !history.canUndo
    action('redo').disabled = !history.canRedo
  }
  function render() {
    const map = history.current
    content = openMap(map, true).content
    terrain()
    if (selected && !roster(map).includes(selected)) choose()
    const zone = draft?.action === 'watch' ? 'attack' : layer
    const area = selected && zone ? overlay(content, selected, zone) : undefined
    const path = draft?.action === 'route' ? draft.path : !draft && !layer ? selected?.openingPath : undefined
    for (const button of cells) {
      const hex = button.dataset.hex!
      const unit = at(map, hex)
      const step = path?.indexOf(hex) ?? -1
      const label = unit ? content.profiles[unit.profileId].name : tileLabel(content.cells[hex])
      button.setAttribute('aria-label', hex + ' · ' + label + (step >= 0 ? ' · Крок ' + (step + 1) : ''))
      button.classList.toggle('ed-selected', !!unit && unit === selected)
      button.classList.toggle('ed-route', step >= 0)
      button.classList.toggle(
        'ed-ordered',
        !!draft && (draft.action === 'watch' || draft.action === 'move') && draft.hex === hex,
      )
      button.classList.toggle('ed-zone', !!area?.has(hex))
      button.innerHTML = (unit ? token(unit) : '') + (step >= 0 ? `<span>${step + 1}</span>` : '')
    }
    for (const button of editor.querySelectorAll<HTMLButtonElement>('[data-tool]')) {
      const id = button.dataset.tool!
      button.setAttribute('aria-pressed', String(id === tool))
      const count = button.querySelector('small')
      if (count) {
        const units = roster(map).filter((p) => p.profileId === id)
        count.textContent = Object.hasOwn(sources.heroes, id) ? units[0].hex : '×' + units.length
      }
    }
    refreshTitle()
    action('play').disabled = action('export').disabled = !map.enemies.length
    get('.ed-count').textContent = map.enemies.length
      ? 'Героїв 2 · Ворогів ' + map.enemies.length
      : 'Додайте ворога для бою та експорту'
    get('.ed-inspector').innerHTML = selected ? inspector(content, selected, layer, !!draft) : ''
    get('.ed-units').hidden = !!draft
    orders.hidden = !draft
    orders.innerHTML =
      draft && selected ? orderPanel(selected, content.profiles[selected.profileId].name, draft) : ''
    checkOrder()
    if (draft?.action === 'watch' && draft.hex && !area?.has(draft.hex))
      get('.ed-order-hint').textContent =
        'Зі стартової позиції цей гекс поза дальністю або за укриттям. У бою перевіримо ще раз.'
    get('.ed-info strong').textContent = selected ? selected.hex : 'Поле'
    info.textContent = hint()
  }

  function change(edit: (map: Encounter) => void, refresh = render) {
    history.begin()
    edit(history.current)
    if (history.commit()) saveDraft()
    refresh()
  }
  function replace(map: Encounter) {
    choose()
    change(() => {
      history.current = map
    })
  }
  function step(redo: boolean) {
    if (stroke || !(redo ? history.canRedo : history.canUndo)) return
    history.step(redo)
    choose()
    saveDraft()
    render()
  }

  function pick(hex: string, brush: string) {
    const map = history.current
    const unit = at(map, hex)
    describe(hex)
    if (brush === 'erase' || isTileBrush(brush)) {
      if (unit) {
        if (brush === 'erase' && map.enemies.includes(unit)) map.enemies.splice(map.enemies.indexOf(unit), 1)
        else info.textContent = 'Гекс зайнято. Виберіть персонажа, щоб перемістити його.'
      } else {
        const error = paint(map, hex, brush === 'erase' ? '.' : brush)
        if (error) message(error, true)
      }
      terrain(true)
      describe(hex)
      if (unit && !at(map, hex)) get(`[data-hex="${hex}"]`).replaceChildren()
      return
    }
    if (draft && selected) {
      if (draft.action === 'route') {
        const error = routeStep(content, selected, draft, hex)
        if (error) message(error, true)
        else message('')
      } else if (draft.action === 'wait' || draft.action === 'search') {
        if (unit && map.enemies.includes(unit)) {
          choose('select', unit)
          draft = draftOrder(unit)
        }
      } else if (!content.cells[hex].blocksMovement) draft.hex = hex
      else {
        draft.hex = undefined
        message('Для наказу виберіть прохідний гекс.', true)
      }
    } else if (unit) {
      choose('select', selected === unit ? undefined : unit)
    } else if (selected || brush !== 'select') {
      const placed = place(map, hex, selected?.profileId ?? brush, selected)
      if (!placed)
        message(
          selected?.orders?.some((o) => o.action === 'route' && o.turn === 1)
            ? 'Виберіть вільний гекс поруч із першим кроком або змініть маршрут.'
            : 'Виберіть вільну бруківку.',
          true,
        )
      else if (Object.hasOwn(sources.heroes, brush)) choose('select', placed)
    }
  }

  function finish(event: PointerEvent) {
    if (stroke?.pointer !== event.pointerId) return
    stroke = undefined
    if (history.commit()) saveDraft()
    render()
  }
  board.addEventListener('contextmenu', (e) => e.preventDefault())
  board.addEventListener('pointerdown', (e) => {
    const hex = (e.target as Element).closest<HTMLElement>('[data-hex]')?.dataset.hex
    if (stroke || !hex || (e.button !== 0 && e.button !== 2)) return
    const brush = e.button === 2 ? 'erase' : tool
    if (brush === 'erase') choose(tool)
    if (brush === 'erase' || isTileBrush(brush)) {
      history.begin()
      stroke = { pointer: e.pointerId, tool: brush, x: e.clientX, y: e.clientY }
      board.setPointerCapture(e.pointerId)
      pick(hex, brush)
    } else change(() => pick(hex, brush))
  })
  board.addEventListener('pointermove', (e) => {
    if (!stroke) {
      const hex = (e.target as HTMLElement).dataset.hex
      if (hex) describe(hex)
      return
    }
    if (e.pointerId !== stroke.pointer) return
    const dx = e.clientX - stroke.x,
      dy = e.clientY - stroke.y
    const steps = Math.ceil(Math.hypot(dx, dy) / Math.max(4, board.clientWidth / 48))
    for (let i = 1; i <= steps; i++) {
      const point = document.elementFromPoint(stroke.x + (dx * i) / steps, stroke.y + (dy * i) / steps)
      const hex = point?.closest<HTMLElement>('[data-hex]')?.dataset.hex
      if (hex) pick(hex, stroke.tool)
    }
    stroke.x = e.clientX
    stroke.y = e.clientY
  })
  board.addEventListener('pointerup', finish)
  board.addEventListener('pointercancel', finish)
  board.addEventListener('lostpointercapture', finish)
  board.addEventListener('click', (e) => {
    const hex = (e.target as HTMLElement).dataset.hex
    if (e.detail === 0 && hex) change(() => pick(hex, tool))
  })
  // Поле втрачає фокус між натисканням і відпусканням кнопки миші.
  // Зберігаємо назву, не замінюючи кнопку, яка ще має отримати click.
  name.addEventListener('change', () =>
    change((map) => {
      map.name = name.value.trim() || map.name
    }, refreshTitle),
  )
  name.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') name.value = history.current.name
    if (e.key === 'Enter' || e.key === 'Escape') name.blur()
  })
  file.addEventListener('change', async () => {
    const input = file.files?.[0]
    file.value = ''
    if (!input) return
    try {
      const { encounter } = openMap(JSON.parse(await input.text()))
      replace(encounter)
    } catch (error) {
      message(error instanceof SyntaxError ? 'Некоректний JSON.' : String(error), true)
    }
  })

  function download() {
    const { encounter } = openMap(history.current)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(encounter, null, 2) + '\n'], { type: 'application/json' }),
    )
    link.download = encounter.id + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  function play() {
    const battle = document.createElement('div')
    const scroll = window.scrollY
    const test = openMap(history.current).content
    editor.hidden = true
    root.append(battle)
    const stop = mount(battle, test, () => {
      stop()
      battle.remove()
      editor.hidden = false
      window.scrollTo(0, scroll)
      action('play').focus({ preventScroll: true })
    })
  }

  get('.ed-inspector').addEventListener('change', (e) => {
    const target = (e.target as HTMLSelectElement).value
    change(() => {
      if (target) selected!.preferredTargetId = target
      else delete selected!.preferredTargetId
    })
  })
  editor.addEventListener('click', (e) => {
    const button = (e.target as Element).closest('button')
    if (!button || stroke) return
    const { tool, action, facing, portrait, layer: next } = button.dataset
    if (portrait !== undefined && selected) {
      if (portrait && !portraitOptions(selected.profileId).some(({ id }) => id === portrait)) return
      change(() => {
        if (portrait) selected!.portraitId = portrait
        else delete selected!.portraitId
      })
      get(`[data-portrait="${portrait}"]`).focus({ preventScroll: true })
      return
    }
    if (button.dataset.edit && selected) {
      draft = draftOrder(
        selected,
        selected.orders?.find((o) => o.turn === Number(button.dataset.edit)),
      )
    } else if (button.dataset.delete && selected) {
      return change(() => {
        removeOrder(selected!, Number(button.dataset.delete))
        draft = draftOrder(selected!)
      })
    } else if (tool) choose(tool)
    else if (next) {
      draft = undefined
      layer = next === layer ? undefined : (next as Layer)
    } else if (facing)
      return change(() => {
        selected!.facing = Number(facing)
      })
    else
      switch (action) {
        case 'new':
          return replace(newMap())
        case 'original':
          return replace(structuredClone(sources.street_ambush))
        case 'saveMap':
          return library.save(history.current)
        case 'maps':
          return library.list()
        case 'import':
          return file.click()
        case 'export':
          return download()
        case 'undo':
          return step(false)
        case 'redo':
          return step(true)
        case 'play':
          return play()
        case 'clear':
          choose()
          break
        case 'closeOrders':
        case 'orders':
          layer = undefined
          draft = draft || action === 'closeOrders' ? undefined : draftOrder(selected!)
          render()
          if (draft) {
            orders.focus({ preventScroll: true })
            orders.scrollIntoView({ block: 'nearest' })
          } else get('[data-action="orders"]').focus()
          return
        case 'saveOrder':
          return change(() => {
            saveOrder(selected!, draft!)
            draft = draftOrder(selected!)
          })
        case 'cancelOrder':
          draft = draftOrder(selected!)
          break
        case 'copyPath':
          draft!.path = [...selected!.openingPath!]
          break
        case 'undoStep':
          draft!.path = draft!.path!.slice(0, -1)
          break
        case 'clearPath':
          draft!.path = []
          break
        case 'remove':
          return change((map) => {
            map.enemies = map.enemies.filter((p) => p !== selected)
          })
        default:
          return
      }
    render()
  })
  document.addEventListener('keydown', (e) => {
    if (editor.hidden || dialog.open || stroke || e.target instanceof HTMLInputElement) return
    if (e.key === 'Escape') {
      choose()
      render()
    }
    if ((e.metaKey || e.ctrlKey) && (e.code === 'KeyZ' || e.code === 'KeyY')) {
      e.preventDefault()
      step(e.shiftKey || e.code === 'KeyY')
    }
  })
  message(libraryNotice || notice || 'Солоний провулок · Оригінал')
  render()
}
