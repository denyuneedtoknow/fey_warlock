import { aimPanel, resultPanel, shotHint, rollLog, dicePanel } from './rolls'
import { session } from '../app'
import type { Content, Hex, Shot, Die, RollMode } from '../contracts'
import { Alley, createGame } from './board'
import { terrainName } from './terrain'
import { card, escape, facing, turnOrder, help, layout, member, movement } from './panels'
import { icon } from './icons'

export function mount(root: HTMLElement, content: Content) {
  const app = session(content)
  const heroes = app.view.participants.filter((p) => p.side === 'heroes')
  root.innerHTML = layout(content.name)
  const get = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const board = get('board'),
    dialog = root.querySelector('dialog')!
  const log: string[] = []
  let cursor = heroes[0].hex
  let aiming = false
  let selected: Shot | undefined
  let die: Die = 20
  let mode: RollMode = 'normal'
  const at = (hex: Hex) => app.view.participants.find((u) => u.hp > 0 && u.hex === hex)
  const target = (shot: Shot) => app.view.participants.find((u) => u.instanceId === shot.targetId)!
  const locked = () => !!app.view.cast?.pending
  const scene = new Alley(app.view, { point, pick, rightClick })
  const game = createGame(board, scene)
  const abort = new AbortController()
  const signal = abort.signal

  function show(title: string, body: string) {
    dialog.innerHTML = `<div class="caption"><h2 id="dialog-title">${escape(title)}</h2>
      <button data-click="close" ${locked() ? 'hidden' : ''} aria-label="Закрити">${icon('cross')}</button></div>
      <div class="body">${body}</div>`
    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLButtonElement>('button.primary')?.focus({ preventScroll: true })
    dialog.scrollTop = 0
  }
  function details(id: string) {
    const unit = app.view.participants.find((u) => u.instanceId === id)!
    show(unit.profile.name, card(unit, app.view))
  }

  function hint(hex?: Hex) {
    const { active, routes, step, blast } = app.view
    if (app.view.victory) return 'Перемога! Солоний провулок вільний.'
    if (!active) return ''
    if (aiming && blast) {
      const unit = hex && at(hex)
      const shot = unit && blast.shots.get(unit.instanceId)
      if (shot) return unit.profile.name + ' · ' + shotHint(shot)
      if (unit && unit.side === 'enemies') return 'Ціль поза дальністю або за перешкодою.'
      return `Промінь ${blast.beam} з ${blast.spell.beams} · Оберіть підсвіченого ворога`
    }
    const unit = hex && at(hex)
    if (unit) return hex + ' · ' + unit.profile.name + ' · Картка'

    if (hex && content.cells[hex].terrain !== '.')
      return hex + ' · ' + terrainName[content.cells[hex].terrain] + ' · Шлях закрито'
    if (!active.movementFt) return 'Рух вичерпано · ПКМ — повернутися'
    if (!hex) return 'ЛКМ — рух · ПКМ — повернутися'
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
    get('round').textContent = String(app.view.round).padStart(2, '0')
    get('turns').innerHTML = turnOrder(app.view).strip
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
    if (!active) {
      get('movement').textContent = ''
      board.setAttribute('aria-label', 'Перемога')
    }
    const roll = app.view.lastRoll
    const save = get('save')
    save.hidden = !roll?.save
    if (roll?.save) {
      const unit = participants.find((u) => u.instanceId === roll.save!.targetId)!
      const outcome = roll.save.passed ? 'Устояв' : 'Відкинуто на ' + unit.hex
      save.textContent = `${unit.profile.name} · ${rollLog(roll)} проти DC ${roll.save.dc} · ${outcome}`
    }
    get('count').textContent = String(log.length)
    controls()
    scene.draw(app.view, path, aiming)
    point()
  }

  function controls() {
    const { blast, cast, victory } = app.view
    const spell = get('spell') as HTMLButtonElement
    spell.hidden = !blast || aiming || !!app.path
    spell.disabled = !blast?.shots.size
    spell.title =
      blast?.blocked || (spell.disabled ? 'Немає видимих цілей' : 'Два промені · одна дія · без слота')
    get('buttons').hidden = !app.path
    get('end').hidden = !!app.path || aiming || !!victory
    get('stop').hidden = !aiming
    get('stop').textContent = cast ? 'Пропустити промінь' : 'Скасувати'
    get('movement').hidden = aiming || !!victory
    get('prompt').classList.toggle('aiming', aiming || !!victory)
  }

  function cancel() {
    if (dialog.open) return
    if (aiming) {
      if (!app.view.cast) {
        aiming = false
        redraw()
      } else point()
      return
    }
    app.cancel()
    controls()
    point()
  }

  function aim(shot: Shot) {
    selected = shot
    const unit = target(shot)
    show('Діоніс → ' + unit.profile.name + ' · ' + unit.hex, aimPanel(shot, app.view.blast!.beam))
  }

  function roll(step: 'attack' | 'damage') {
    const shot = selected!
    const { beam, spell } = app.view.blast!
    const title = `Промінь ${beam} · ${target(shot).profile.name} · ${target(shot).hex}`
    const error = step === 'attack' ? app.attack(shot.targetId) : app.damage()
    if (error) return show('Кидок недоступний', escape(error))
    const { cast, lastRoll, victory } = app.view
    const unit = target(shot)
    log.unshift(
      `Діоніс · ${spell.name} · ${title} · ${step === 'damage' ? 'Шкода' : 'На влучання'} · ${rollLog(lastRoll!)}${unit.hp ? '' : ' · Вибув'}`,
    )
    if (victory) log.unshift('Перемога! Солоний провулок вільний.')
    aiming = !!cast && !cast.pending
    redraw()
    show(
      'Діоніс → ' + unit.profile.name + ' · Промінь ' + beam,
      resultPanel(lastRoll!, unit, shot, cast?.pending?.step === 'push', aiming, !!victory),
    )
  }

  function push(accept: boolean) {
    const shot = selected!
    const unit = target(shot)
    if (app.push(accept)) return
    const roll = app.view.lastRoll
    if (roll?.save) {
      const outcome = roll.save.passed
        ? 'Успіх · залишається на ' + unit.hex
        : 'Провал · ' + [unit.hex, ...shot.push].join(' → ')
      log.unshift(
        `${unit.profile.name} · Ряткидок Сили · ${rollLog(roll)} проти DC ${roll.save.dc} · ${outcome}`,
      )
    } else log.unshift(unit.profile.name + ' · Без поштовху')

    aiming = !!app.view.cast
    dialog.close()
    redraw()
    board.focus({ preventScroll: true })
  }

  function beginTurn() {
    const { active, round, skipped, participants } = app.view
    for (const skip of skipped) {
      const enemy = participants.find((u) => u.instanceId === skip.actorId)!
      log.unshift(`Раунд ${skip.round} · ${enemy.profile.name} пропускає хід`)
    }
    if (active) log.unshift(`Раунд ${round} · Ходить ${active.profile.name}`)
    redraw()
  }

  function beginBattle() {
    aiming = false
    selected = undefined
    log.length = 0
    log.push('Ініціатива · ' + turnOrder(app.view).summary)
    beginTurn()
  }

  function rightClick(hex: Hex) {
    if (dialog.open) return
    if (app.path || aiming) return cancel()
    if (app.view.victory) return
    const error = app.face(hex)
    if (error) {
      get('prompt').textContent = error
      return
    }
    const actor = app.view.active!
    log.unshift(`${actor.profile.name} · Погляд ${facing[actor.facing]} · до ${hex}`)
    redraw()
    board.focus({ preventScroll: true })
  }

  function pick(hex: Hex) {
    if (dialog.open) return
    cursor = hex
    const unit = at(hex)
    if (aiming) {
      point(hex)
      const shot = unit && app.view.blast?.shots.get(unit.instanceId)
      if (shot) aim(shot)
      return
    }
    if (unit) return details(unit.instanceId)

    cancel()
    point(hex)
    if (app.plan(hex)) return
    controls()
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
    spell: () => {
      if (!app.view.blast?.shots.size || app.path) return
      aiming = true
      redraw()
      board.focus({ preventScroll: true })
    },
    stop: () => {
      if (app.view.cast) {
        if (app.skip()) return
        log.unshift('Діоніс · Другий промінь пропущено')
      }
      aiming = false
      redraw()
      board.focus({ preventScroll: true })
    },
    attack: () => roll('attack'),
    damage: () => roll('damage'),
    push: () => push(true),
    decline: () => push(false),
    dice: () => show('Кубики', dicePanel(die, mode)),
    free: () => {
      const roll = app.freeRoll({ die, mode, count: mode === 'normal' ? 1 : 2, bonuses: [] })
      log.unshift('Пробний кидок · ' + rollLog(roll))
      get('count').textContent = String(log.length)
      show('Кубики', dicePanel(die, mode, roll))
    },
    initiative: () => show('Ініціатива', turnOrder(app.view).details),
    end: () => {
      if (app.path || app.endTurn()) return
      beginTurn()
      board.focus({ preventScroll: true })
    },
    help: () => show('Керування', help),
    reset: () =>
      show(
        'Почати спочатку?',
        `<p>Герої повернуться на стартові гекси. Журнал очиститься, і всі п’ятеро заново кинуть ініціативу.</p>
      <div class="actions"><button data-click="close">Ні</button><button data-click="restart" class="primary">Так</button></div>`,
      ),
    restart: () => {
      dialog.close()
      app.reset()
      beginBattle()
      board.focus({ preventScroll: true })
    },
    close: () => {
      if (!locked()) dialog.close()
    },
    log: () => show('Журнал подій', log.map((text) => '<p>' + escape(text) + '</p>').join('')),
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
      const { detail, click } = btn.dataset
      if (btn.dataset.die || btn.dataset.mode) {
        if (btn.dataset.die) {
          die = Number(btn.dataset.die) as Die
          mode = 'normal'
        } else mode = btn.dataset.mode as RollMode
        commands.dice()
      } else if (detail && aiming && app.view.blast?.shots.has(detail)) {
        pick(app.view.participants.find((u) => u.instanceId === detail)!.hex)
      } else if (detail) details(detail)
      else if (click) commands[click]()
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      if (locked()) event.preventDefault()
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      point()
      if (aiming) board.focus({ preventScroll: true })
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (dialog.open || event.altKey || event.metaKey || event.ctrlKey) return
      const key = event.key
      if (key === 'Escape') cancel()
      else if (key === '1' || key === '2') {
        const hero = heroes[Number(key) - 1]
        if (hero) details(hero.instanceId)
      } else if (event.code === 'KeyI' && app.view.active) details(app.view.active.instanceId)
      else if (event.code === 'KeyF' && !event.repeat && !app.path && !aiming) rightClick(cursor)
      else if (key.startsWith('Arrow')) {
        if (!aiming) cancel()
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
  beginBattle()
  return () => {
    abort.abort()
    game.destroy(true)
  }
}
