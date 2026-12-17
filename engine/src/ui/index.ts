import { onField } from '../contracts'
import {
  meleeHint,
  meleePanel,
  meleeDescription,
  aimPanel,
  resultPanel,
  shotHint,
  rollLog,
  dicePanel,
  blastDescription,
} from './rolls'
import { session } from '../app'
import type { Strike, Content, Hex, Shot, Die, RollMode } from '../contracts'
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
  let selectedStrike: Strike | undefined
  let distracting = false
  const participant = (id: string) => app.view.participants.find((p) => p.instanceId === id)!
  const name = (id: string) => participant(id).profile.name
  let die: Die = 20
  let mode: RollMode = 'normal'
  const at = (hex: Hex) => app.view.participants.find((u) => onField(u) && u.hex === hex)
  const target = (shot: Shot) => app.view.participants.find((u) => u.instanceId === shot.targetId)!
  const locked = () => !!app.view.cast?.pending || !!app.view.melee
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
    if (app.view.defeat) return 'Поразка · Обидва герої вибули'
    if (!active) return ''
    if (aiming && !blast) {
      const unit = hex && at(hex)
      const strike = unit && app.view.bites.get(unit.instanceId)
      if (strike && unit)
        return unit.profile.name + ' · ' + (distracting ? 'Повернеться до Шипа' : meleeHint(strike))
      return (distracting ? 'Відволікти' : 'Укус') + ' · Виберіть сусіднього ворога'
    }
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
    if (!path) return hex + ' · За межами руху'
    const threats = app.threats(path)
    if (threats.length) get('prompt').classList.add('danger')
    const warning = threats.length
      ? ' · Атака при нагоді — ' + threats.map((u) => u.profile.name).join(', ')
      : ''
    return active.hex + ' → ' + hex + ' · ' + path.length * step + ' фт' + warning
  }

  function point(hex?: Hex) {
    if (app.path || dialog.open) return
    scene.trace(hex)
    get('prompt').classList.remove('danger')
    get('prompt').textContent = hint(hex)
  }

  function redraw() {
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
      board.setAttribute('aria-label', app.view.defeat ? 'Поразка' : 'Перемога')
    }
    const roll = app.view.lastRoll
    const save = get('save')
    save.hidden = !roll?.save
    if (roll?.save) {
      save.classList.toggle('success', roll.save.passed)
      save.classList.toggle('failure', !roll.save.passed)
      const unit = participants.find((u) => u.instanceId === roll.save!.targetId)!
      const outcome = roll.save.passed ? '✓ Успіх · устояв' : '× Провал · відкинуто на ' + unit.hex
      save.textContent = `${unit.profile.name} · ${rollLog(roll)} проти DC ${roll.save.dc} · ${outcome}`
    }
    get('count').textContent = String(log.length)
    controls()
    scene.draw(app.view, dialog.open, aiming, distracting)
    point()
  }

  function controls() {
    const { blast, cast, active, bites, melee } = app.view
    const finished = !active
    const hidden = aiming || !!app.path || finished || !!melee
    get('abilities').hidden = hidden
    for (const id of ['bite', 'distract']) {
      const btn = get(id) as HTMLButtonElement
      btn.hidden = hidden || !active?.profile.actions?.[id]
      btn.disabled = !bites.size
      btn.title = !active?.actionAvailable
        ? 'Дію витрачено'
        : !bites.size
          ? 'Підійдіть до сусіднього з ворогом гекса'
          : id === 'bite'
            ? 'Укус · одна дія'
            : 'Привернути увагу ворога на один хід'
    }
    const disengage = get('disengage') as HTMLButtonElement
    disengage.hidden = hidden
    disengage.disabled = !active?.actionAvailable
    disengage.textContent = active?.disengaged ? 'Відхід ✓' : 'Відхід'
    const spell = get('spell') as HTMLButtonElement
    spell.hidden = !blast || hidden
    spell.disabled = !blast?.shots.size
    spell.title =
      blast?.blocked || (spell.disabled ? 'Немає видимих цілей' : 'Два промені · одна дія · без слота')
    get('buttons').hidden = !app.path
    get('end').hidden = hidden
    get('stop').hidden = !aiming
    get('stop').textContent = cast ? 'Пропустити промінь' : 'Скасувати'
    get('movement').hidden = aiming || finished
    get('prompt').classList.toggle('aiming', aiming || finished)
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
    report()
    const { cast, lastRoll, victory } = app.view
    const unit = target(shot)
    log.unshift(
      `Діоніс · ${spell.name} · ${title} · ${step === 'damage' ? 'Шкода' : 'На влучання'} · ${rollLog(lastRoll!)}${unit.hp ? '' : ' · Вибув'}`,
    )
    log.unshift(blastDescription(lastRoll!))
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

  function note(message: string) {
    get('combat-note').hidden = !message
    get('combat-note').textContent = message
  }

  function report() {
    const messages: string[] = []
    for (const event of app.view.events) {
      if (event.kind === 'blast') continue // Опис променя й кидок уже додає roll().
      if (event.kind === 'strike') {
        const { strike, step } = event.melee
        const prefix = strike.sneak ? `Підлий удар ${strike.sneak}/2 · ` : strike.reaction ? 'Атака при нагоді · ' : ''
        const label = prefix + strike.name
        const who = name(strike.attackerId) + ' → ' + name(strike.targetId)
        const result = meleeDescription(event)
        const outcome = step === 'damage' && !event.hp ? ' · 0 HP' : ''
        const description = event.roll.hit && !strike.chance ? '' : ' · ' + result
        log.unshift(`${who} · ${label} · ${rollLog(event.roll)}${description}${outcome}`)
        if (participant(strike.attackerId).side === 'enemies' && event.roll.hit !== 'hit') {
          messages.push(`${prefix}${who} · ${result}${outcome}`)
        }
      } else if (event.kind === 'move') {
        const route = [event.from, ...event.path].join(' → ')
        log.unshift(
          `${name(event.actorId)} · ${event.dash ? 'Ривок · ' : ''}${route} · ${event.path.length * app.view.step} фт`,
        )
      } else if (event.kind === 'rescue') {
        const message = `Порятунок господаря · ${name(event.actorId)} на ${event.hex} · ${name(event.targetId)} має 1 HP`
        log.unshift(message)
        messages.push(message)
      } else if (event.kind === 'escape') {
        const message = name(event.actorId) + ' втік із поля бою · ' + event.hex
        log.unshift(message)
        messages.push(message)
        if (app.view.victory) log.unshift('Перемога! Солоний провулок вільний.')
      } else if (event.kind === 'rage') {
        const message = name(event.actorId) + ' впадає в лють'
        log.unshift(message)
        messages.push(message)
      } else {
        const text = event.kind === 'skip' ? 'пропускає хід' : 'не може атакувати'
        log.unshift(`Раунд ${event.round} · ${name(event.actorId)} ${text}`)
      }
    }
    note(messages.join(' · '))
  }

  function aimShyp(distract: boolean) {
    if (!app.view.bites.size || app.path) return
    aiming = true
    distracting = distract
    redraw()
    board.focus({ preventScroll: true })
  }

  function meleeTitle(strike: Strike) {
    return name(strike.attackerId) + ' → ' + name(strike.targetId)
  }

  function rollMelee() {
    const strike = app.view.melee?.strike ?? selectedStrike
    if (!strike) return
    const error = app.view.melee ? app.meleeRoll() : app.bite(strike.targetId)
    if (error) return show('Кидок недоступний', escape(error))
    aiming = false
    report()
    const { events, melee, victory, active, round } = app.view
    const result = events.find((e) => e.kind === 'strike')
    if (victory) log.unshift('Перемога! Солоний провулок вільний.')
    if (!melee && strike.reaction && active)
      log.unshift(`Раунд ${round} · Ходить ${active.profile.name}`)
    if (app.view.defeat) dialog.close()
    redraw()
    if (app.view.defeat) return promptDefeat()
    if (melee?.step === 'attack') return show(meleeTitle(melee.strike), meleePanel(melee.strike, melee))
    show(meleeTitle(strike), meleePanel(strike, melee, result))
  }

  function promptDefeat() {
    scene.afterEffects(() => {
      if (app.view.defeat && !dialog.open) commands.reset()
    })
  }

  function beginTurn() {
    const { active, round, melee, defeat } = app.view
    report()
    if (defeat) log.unshift('Поразка · Обидва герої вибули')
    else if (active && !melee) log.unshift(`Раунд ${round} · Ходить ${active.profile.name}`)
    redraw()
    if (defeat) return promptDefeat()
    if (melee) show(meleeTitle(melee.strike), meleePanel(melee.strike, melee))
  }

  function beginBattle() {
    aiming = false
    selected = undefined
    selectedStrike = undefined
    distracting = false
    log.length = 0
    log.push('Ініціатива · ' + turnOrder(app.view).summary)
    beginTurn()
  }

  function rightClick(hex: Hex) {
    if (dialog.open) return
    if (app.path || aiming) return cancel()
    if (!app.view.active) return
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
      const strike = unit && app.view.bites.get(unit.instanceId)
      if (unit && strike) {
        selectedStrike = strike
        if (distracting) {
          show(
            'Відволікти · ' + unit.profile.name,
            '<p>Ворог повернеться до Шипа й обере його ціллю на наступному ході. Витрачає одну дію.</p><div class="actions"><button data-click="close">Назад</button><button class="primary" data-click="provoke">Відволікти</button></div>',
          )
        } else show('Шип → ' + unit.profile.name, meleePanel(strike))
        return
      }
      const shot = unit && app.view.blast?.shots.get(unit.instanceId)
      if (shot) aim(shot)
      return
    }
    if (unit) return details(unit.instanceId)
    if (app.path?.at(-1) === hex) return confirm()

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
    if (app.view.active?.instanceId !== actor.instanceId || app.view.melee) beginTurn()
    else {
      report()
      redraw()
    }
    board.focus({ preventScroll: true })
  }

  const commands: Record<string, () => void> = {
    bite: () => aimShyp(false),
    distract: () => aimShyp(true),
    provoke: () => {
      if (!selectedStrike || app.distract(selectedStrike.targetId)) return
      const message = 'Шип відволікає ворога · ' + name(selectedStrike.targetId)
      log.unshift(message)
      note(message)
      aiming = false
      dialog.close()
      redraw()
      board.focus({ preventScroll: true })
    },
    disengage: () => {
      if (app.disengage()) return
      const message = app.view.active!.profile.name + ' · Відхід до кінця ходу'
      log.unshift(message)
      note(message)
      redraw()
    },
    melee: rollMelee,
    spell: () => {
      distracting = false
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
        app.view.defeat ? 'Повторити сутичку?' : 'Почати спочатку?',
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
      } else if (detail && aiming && (app.view.blast?.shots.has(detail) || app.view.bites.has(detail))) {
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
      if (dialog.open) return
      scene.draw(app.view, false, aiming, distracting)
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
