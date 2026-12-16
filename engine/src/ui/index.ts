import { session } from '../app'
import type { Content, Hex } from '../contracts'
import { Alley, createGame } from './board'
import { terrainName } from './terrain'
import { card, escape, help, layout, member, movement } from './panels'
import { icon } from './icons'

export function mount(root: HTMLElement, content: Content) {
  const app = session(content)
  const heroes = app.view.participants.filter((p) => p.side === 'heroes')
  app.selectHero(heroes[0].instanceId)
  root.innerHTML = layout(content.name)
  const get = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const board = get('board'),
    dialog = root.querySelector('dialog')!
  const log: string[] = []
  let cursor = heroes[0].hex
  const scene = new Alley(app.view, { point, pick, cancel })
  const game = createGame(board, scene)
  const abort = new AbortController()
  const signal = abort.signal

  function show(title: string, body: string) {
    dialog.innerHTML = `<div class="caption"><h2 id="dialog-title">${escape(title)}</h2>
      <button data-click="close" aria-label="Закрити">${icon('cross')}</button></div>
      <div class="body">${body}</div>`
    dialog.showModal()
    dialog.scrollTop = 0
  }
  function details(id: string) {
    const unit = app.view.participants.find((u) => u.instanceId === id)!
    show(unit.profile.name, card(unit, app.view))
  }

  function hint(hex?: Hex) {
    const { active, routes, step, participants } = app.view
    if (!active) return ''
    const unit = participants.find((u) => u.hex === hex)
    if (unit)
      return (
        hex +
        ' · ' +
        unit.profile.name +
        ' ' +
        (unit.side === 'enemies' || unit === active ? '· Картка' : '· Обрати')
      )
    if (hex && content.cells[hex].terrain !== '.')
      return hex + ' · ' + terrainName[content.cells[hex].terrain] + ' · Шлях закрито'
    if (!active.movementFt) return 'Рух вичерпано. Оберіть іншого героя або почніть спочатку.'
    if (!hex) return 'Оберіть підсвічений гекс для руху'
    const path = routes.get(hex)
    return path
      ? active.hex + ' → ' + hex + ' · ' + path.length * step + ' фт'
      : hex + ' · За межами руху'
  }

  function point(hex?: Hex) {
    if (app.path || dialog.open) return
    scene.trace(hex)
    get('prompt').textContent = hint(hex)
  }

  function redraw(path?: Hex[]) {
    const { participants, active, step } = app.view
    for (const side of ['heroes', 'enemies']) {
      get(side).innerHTML = participants
        .filter((u) => u.side === side)
        .map((u) => member(u, u === active))
        .join('')
    }
    if (active) {
      cursor = active.hex
      get('movement').innerHTML = movement(active, step)
      board.setAttribute(
        'aria-label',
        active.profile.name +
          ' · ' +
          active.hex +
          ' · ' +
          active.movementFt +
          ' футів. Стрілки для вибору гекса.',
      )
    }
    get('count').textContent = String(log.length)
    get('buttons').hidden = true
    scene.draw(app.view, path)
    point()
  }

  function cancel() {
    if (dialog.open) return
    app.cancel()
    get('buttons').hidden = true
    point()
  }

  function select(id: string) {
    app.selectHero(id)
    redraw()
    board.focus({ preventScroll: true })
  }

  function pick(hex: Hex) {
    if (dialog.open) return
    cursor = hex
    const unit = app.view.participants.find((u) => u.hex === hex)
    if (unit) {
      if (unit.side === 'enemies' || unit === app.view.active) details(unit.instanceId)
      else select(unit.instanceId)
      return
    }
    cancel()
    point(hex)
    if (app.plan(hex)) return
    get('buttons').hidden = false
    board.focus({ preventScroll: true })
  }

  function confirm() {
    const path = app.path,
      actor = app.view.active
    if (!path || !actor) return
    const error = app.confirm()
    if (error) {
      cancel()
      get('prompt').textContent = error
      return
    }
    log.unshift(
      actor.profile.name +
        ' · ' +
        [actor.hex, ...path].join(' → ') +
        ' · ' +
        path.length * app.view.step +
        ' фт',
    )
    redraw(path)
    board.focus({ preventScroll: true })
  }

  const commands: Record<string, () => void> = {
    help: () => show('Керування', help),
    reset: () =>
      show(
        'Почати спочатку?',
        `<p>Герої повернуться на стартові гекси. Запаси руху відновляться, а журнал очиститься.</p>
      <div class="actions"><button data-click="close">Ні</button><button data-click="restart" class="primary">Так</button></div>`,
      ),
    restart: () => {
      dialog.close()
      app.reset()
      log.length = 0
      select(heroes[0].instanceId)
    },
    close: () => dialog.close(),
    log: () =>
      show(
        'Журнал подій',
        log.length
          ? log.map((text) => '<p>' + escape(text) + '</p>').join('')
          : '<p>Герої на стартових позиціях. Тут з’являться їхні маршрути.</p>',
      ),
    confirm,
    cancel: () => {
      cancel()
      board.focus({ preventScroll: true })
    },
  }

  root.addEventListener(
    'click',
    (event) => {
      const btn = (event.target as Element).closest('button')
      if (!btn) return
      const { hero, detail, click } = btn.dataset
      if (hero) select(hero)
      else if (detail) details(detail)
      else if (click) commands[click]()
    },
    { signal },
  )
  dialog.addEventListener('close', () => point(), { signal })
  document.addEventListener(
    'keydown',
    (event) => {
      if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
      const key = event.key
      if (key === 'Escape') cancel()
      else if (key === '1' || key === '2') {
        const hero = heroes[Number(key) - 1]
        if (hero) select(hero.instanceId)
      } else if (event.code === 'KeyI' && app.view.active) details(app.view.active.instanceId)
      else if (key.startsWith('Arrow')) {
        cancel()
        board.focus({ preventScroll: true })
        const x = cursor.charCodeAt(0) + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0)
        const n = Number(cursor.slice(1)) + (key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0)
        const next = String.fromCharCode(x) + n
        if (content.cells[next]) cursor = next
        point(cursor)
      } else if ((key === 'Enter' || key === ' ') && document.activeElement === board) {
        if (!event.repeat) {
          if (app.path) confirm()
          else pick(cursor)
        }
      } else return
      event.preventDefault()
    },
    { signal },
  )
  redraw()
  return () => {
    abort.abort()
    game.destroy(true)
  }
}
