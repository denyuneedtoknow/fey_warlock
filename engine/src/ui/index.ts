import { onField } from '../contracts'
import {
  meleeHint,
  meleePanel,
  meleeDescription,
  aimPanel,
  resultPanel,
  shotHint,
  pushBlockedText,
  rollLog,
  dicePanel,
  blastDescription,
  defeatedDescription,
} from './rolls'
import { session } from '../app'
import type { CombatEvent, Strike, Content, Hex, Shot, Die, RollMode } from '../contracts'
import { Alley, createGame, type AimMode, type HexSpell } from './board'
import { terrainName } from './terrain'
import { card, escape, facing, turnOrder, help, layout, member, movement } from './panels'
import { icon } from './icons'
import { copyJournal, journalPanel } from './journal'
import { showInitiative, revealOrder } from './initiative'

function concentrationText(event: Extract<CombatEvent, { kind: 'concentration' }>) {
  const result = event.success ? 'Концентрацію збережено' : 'Концентрацію втрачено'
  return `${result} · ${rollLog(event.roll)} проти DC ${event.dc}`
}

const waitMessages = {
  avoidingSpikes: 'стоїть на місці, щоб не поранитися об шипи',
  outOfReach: 'не дістався до цілі для удару',
  lostSight: 'не бачить цілі',
  holdWatch: 'тримає приціл',
  searching: 'шукає ціль за останньою відомою позицією',
  exploring: 'продовжує пошук героїв',
  searched: 'оглянув доступні проходи й чекає',
  noRoute: 'не має вільного шляху до цілі',
}

export function mount(root: HTMLElement, content: Content, exitTest?: () => void) {
  const victoryText = !exitTest && content.id === 'street_ambush'
    ? 'Перемога! Солоний провулок вільний.' : 'Перемога! Усі вороги вибули.'
  const randomBattle = exitTest ? '' : `<button data-click="randomBattle">${icon('dice')}Випадковий бій</button>`
  const editorLink = exitTest
    ? `<button data-click="editor" aria-label="До редактора">${icon('map')}<span>До редактора</span></button>`
    : `<a href="./editor" aria-label="Редактор мап">${icon('map')}<span>Редактор мап</span></a>`
  const app = session(content, undefined, { waitForStart: true })
  let opening: 'rolls' | 'order' | undefined
  let stopAnimation: (() => void) | undefined
  const heroes = app.view.participants.filter((p) => p.side === 'heroes')
  root.innerHTML = layout(content.name)
  root.querySelector('nav')!.insertAdjacentHTML('afterbegin', editorLink)
  const get = (id: string) => root.querySelector<HTMLElement>('#' + id)!
  const board = get('board'),
    dialog = root.querySelector('dialog')!
  const log: string[] = []
  let cursor = heroes[0].hex
  let aiming: AimMode = false
  let hexSpell: HexSpell = false
  let center: Hex | undefined
  let selected: Shot | undefined
  let selectedStrike: Strike | undefined
  const meleeOptions = () => aiming === 'dagger' ? app.view.daggers : app.view.bites
  const knownEnemies = new Set(app.view.participants.filter((u) => u.side === 'enemies' && u.revealed).map((u) => u.instanceId))
  const participant = (id: string) => app.view.participants.find((p) => p.instanceId === id)!
  // Номер відрізняє однотипних ворогів, не видаючи їхніх стартових гексів.
  const names = new Map(content.spawns.map(({ instanceId, profileId }) => {
    const repeated = content.spawns.some(p => p.profileId === profileId && p.instanceId !== instanceId)
    const number = content.spawns.filter(p => p.profileId === profileId).findIndex(p => p.instanceId === instanceId) + 1
    return [instanceId, content.profiles[profileId].name + (repeated ? ' №' + number : '')]
  }))
  const name = (id: string) => {
    const unit = participant(id)
    return unit?.side === 'enemies' && !unit.revealed ? 'Невідомий ворог' : names.get(id)!
  }
  let die: Die = 20
  let mode: RollMode = 'normal'
  const at = (hex: Hex) => app.view.participants.find((u) => onField(u) && u.visibleToHeroes && u.hex === hex)
  const target = (shot: Shot) => app.view.participants.find((u) => u.instanceId === shot.targetId)!
  const locked = () => !!app.view.cast?.pending || !!app.view.melee
  const scene = new Alley(app.view, {
    point, pick, rightClick,
    sight(visibleEnemies, finalized, displayedView) {
      if (displayedView.attemptId !== app.view.attemptId) return
      let changed = false
      for (const id of visibleEnemies) {
        if (!knownEnemies.has(id)) { knownEnemies.add(id); changed = true }
      }
      if (finalized) {
        for (const unit of displayedView.participants) {
          if (unit.side === 'enemies' && unit.revealed && !knownEnemies.has(unit.instanceId)) {
            knownEnemies.add(unit.instanceId)
            changed = true
          }
        }
      }
      if (changed) get('turns').innerHTML = turnOrder(displayedView, name, knownEnemies).strip
    },
  })
  const game = createGame(board, scene)
  const abort = new AbortController()
  const signal = abort.signal

  function show(title: string, body: string) {
    dialog.innerHTML = `<div class="caption"><h2 id="dialog-title">${escape(title)}</h2>
      <button data-click="close" ${locked() ? 'hidden' : ''} aria-label="Закрити">${icon('cross')}</button></div>
      <div class="body">${body}</div>`
    if (exitTest) dialog.querySelector('.body')!.insertAdjacentHTML('beforeend', editorLink)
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
    if (app.view.victory) return victoryText
    if (app.view.defeat) return 'Поразка · Обидва герої вибули'
    if (!active) return ''
    const mist = app.view.mistyStep
    if (hexSpell === 'growth') {
      const area = hex && app.view.growth?.targets.get(hex)
      if (!area) return 'Ріст Шипів · Оберіть підсвічений центр · Дія та 1 слот Пакту'
      const replace = app.view.spikes ? ' · Замінить попередню зону' : ''
      return `Ріст Шипів · ${hex} · Гексів у зоні: ${area.length} · Дія та 1 слот${replace}`
    }
    if (hexSpell === 'mistyStep' && mist) {
      if (!hex)
        return `${mist.spell.name} · До ${mist.spell.rangeFt / step} гексів · Бонусна дія · Раз за бій`
      if (!mist.targets.has(hex)) return hex + ' · Оберіть підсвічений вільний гекс'
      const watched = app.view.participants.some(
        (u) => u.visibleToHeroes && u.watch?.hex === hex && (!u.watch.targetId || u.watch.targetId === active.instanceId),
      )
      if (watched) get('prompt').classList.add('danger')
      return `${mist.spell.name} · ${active.hex} → ${hex} · Бонусна дія${watched ? ' · Під прицілом!' : ' · Без атаки при нагоді'}`
    }
    if (aiming && aiming !== 'blast') {
      const unit = hex && at(hex)
      const strike = unit && meleeOptions().get(unit.instanceId)
      if (strike && unit)
        return unit.profile.name + ' · ' + (aiming === 'distract' ? 'Повернеться до Шипа' : meleeHint(strike))
      const label = { distract: 'Відволікти', bite: 'Укус', dagger: app.view.dagger?.name }[aiming]
      return label + ' · Виберіть сусіднього ворога'
    }
    if (aiming === 'blast' && blast) {
      const unit = hex && at(hex)
      const shot = unit && blast.shots.get(unit.instanceId)
      if (shot) return unit.profile.name + ' · ' + shotHint(shot)
      if (unit && unit.side === 'enemies') return 'Ціль поза дальністю або за перешкодою.'
      return `Промінь ${blast.beam} з ${blast.spell.beams} · До ${blast.spell.rangeFt / step} гексів · Оберіть підсвіченого ворога`
    }
    const unit = hex && at(hex)
    const mark = hex && app.view.participants.find((u) => u.visibleToHeroes && u.watch?.hex === hex)?.watch
    if (mark && (unit || !routes.has(mark.hex) || (mark.targetId && mark.targetId !== active.instanceId))) {
      if (!mark.targetId || mark.targetId === active.instanceId) get('prompt').classList.add('danger')
      return mark.hex + ' · Під прицілом · ' + (mark.targetId ? 'Ціль — ' + name(mark.targetId) : 'Будь-який герой')
    }
    if (unit) return hex + ' · ' + unit.profile.name + (unit.prone ? ' · Збитий з ніг' : '') + ' · Картка'

    if (hex && content.cells[hex].blocksMovement)
      return hex + ' · ' + terrainName(content.cells[hex]) + ' · Шлях закрито'
    if (!active.movementFt) return 'Рух вичерпано · ПКМ — повернутися'
    if (!hex) return 'ЛКМ — рух · ПКМ — повернутися'
    const path = routes.get(hex)
    if (!path) return hex + ' · За межами руху'
    const threats = app.threats(path).filter((u) => u.visibleToHeroes)
    const watch = app.view.participants.find(
      (u) => u.visibleToHeroes && u.watch && (!u.watch.targetId || u.watch.targetId === active.instanceId) && path.includes(u.watch.hex),
    )?.watch
    if (threats.length || watch) get('prompt').classList.add('danger')
    const warning = threats.length
      ? ' · Атака при нагоді — ' + threats.map((u) => u.profile.name).join(', ')
      : ''
    return (
      active.hex +
      ' → ' +
      hex +
      ' · ' +
      path.length * step +
      ' фт' +
      warning +
      (watch ? ' · Під прицілом — ' + watch.hex : '')
    )
  }

  function point(hex?: Hex) {
    if (app.path || dialog.open || opening || scene.isAnimating) return
    if (center) hex = center
    if (app.landing) hex = app.landing
    scene.trace(hex)
    get('prompt').classList.remove('danger')
    get('prompt').textContent = hint(hex)
  }

  function redraw() {
    const { participants, active, step } = app.view
      get('heroes').innerHTML = participants
        .filter((u) => u.side === 'heroes')
        .map((u) => member(u, u === active))
        .join('')
    get('round').textContent = String(app.view.round).padStart(2, '0')
    get('turns').innerHTML = turnOrder(app.view, name, knownEnemies).strip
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
      board.setAttribute('aria-label', opening ? 'Поле бою' : app.view.defeat ? 'Поразка' : 'Перемога')
    }
    const zone = get('zone')
    zone.hidden = !app.view.spikes
    if (app.view.spikes) {
      const { casterId, expires, center } = app.view.spikes
      const left = expires - (participant(casterId).turnNumber ?? 0)
      zone.textContent = `Концентрація · Ріст Шипів · ${center} · ще ${left} ${left === 1 ? 'хід' : 'ходи'}`
    }
    const roll = app.view.lastRoll
    const save = get('save')
    const check = app.view.events.filter(e => e.kind === 'concentration').at(-1)
    save.hidden = !roll?.save && !check
    if (check) {
      save.classList.toggle('success', check.success)
      save.classList.toggle('failure', !check.success)
      save.textContent = concentrationText(check)
    } else if (roll?.save) {
      save.classList.toggle('success', roll.save.passed)
      save.classList.toggle('failure', !roll.save.passed)
      const unit = participants.find((u) => u.instanceId === roll.save!.targetId)!
      const moved = app.view.events.some((e) => e.kind === 'move' && e.forced && e.actorId === unit.instanceId)
      const outcome = roll.save.passed ? '✓ Успіх · устояв' :
        !moved ? '× Провал · ціль залишається на місці' :
        unit.visibleToHeroes ? '× Провал · відкинуто на ' + unit.hex : '× Провал · ціль відкинуто'
      save.textContent = `${unit.profile.name} · ${rollLog(roll)} проти DC ${roll.save.dc} · ${outcome}`
    }
    get('count').textContent = String(log.length)
    controls()
    scene.draw(app.view, dialog.open, aiming, hexSpell)
    point()
  }

  function controls() {
    const { blast, cast, active, bites, melee } = app.view
    const finished = !active
    const targeting = !!aiming || !!hexSpell
    const hidden = targeting || !!app.path || finished || !!melee
    get('abilities').hidden = hidden
    const scent = get('scent') as HTMLButtonElement
    scent.hidden = hidden || !active?.profile.actions?.scent
    scent.disabled = !active?.actionAvailable
    scent.title = scent.disabled ? 'Дію витрачено' : 'Одна дія · 4 гекси навколо · 90% на кожну ціль'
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
    const dagger = get('dagger') as HTMLButtonElement
    dagger.hidden = hidden || !app.view.dagger
    if (app.view.dagger) dagger.textContent = app.view.dagger.name
    dagger.disabled = !app.view.daggers.size
    dagger.title = !active?.actionAvailable
      ? 'Дію витрачено'
      : dagger.disabled ? 'Підійдіть до видимого ворога впритул' : 'Удар кинджалом · одна дія'
    const disengage = get('disengage') as HTMLButtonElement
    disengage.hidden = hidden
    disengage.disabled = !active?.actionAvailable
    disengage.textContent = active?.disengaged ? 'Відхід ✓' : 'Відхід'
    const spell = get('spell') as HTMLButtonElement
    spell.hidden = !blast || hidden
    spell.disabled = !blast?.shots.size
    spell.title =
      blast?.blocked ||
      (spell.disabled || !blast
        ? 'Немає видимих цілей у межах дальності'
        : `До ${blast.spell.rangeFt / app.view.step} гексів · Два промені · Одна дія · Без слота`)
    const mist = app.view.mistyStep
    const stepButton = get('mistyStep') as HTMLButtonElement
    stepButton.hidden = hidden || !mist
    stepButton.disabled = !mist?.targets.size
    if (mist) {
      stepButton.textContent = `${mist.spell.name} ${mist.remaining}/${mist.spell.usesPerEncounter}`
      stepButton.title =
        mist.blocked ??
        (stepButton.disabled
          ? 'Немає вільних видимих гексів'
          : `Бонусна дія · До ${mist.spell.rangeFt / app.view.step} гексів · Без слота та атаки при нагоді`)
    }
    const growth = app.view.growth
    const growButton = get('growth') as HTMLButtonElement
    growButton.hidden = hidden || !growth
    growButton.disabled = !!growth?.blocked || !growth?.targets.size
    if (growth) {
      growButton.textContent = 'Ріст Шипів · 1 слот'
      growButton.title = growth.blocked ?? `Слоти Пакту: ${growth.slots} · Дія та 1 слот · Радіус 2 · Концентрація`
    }
    get('buttons').hidden = !app.path && !app.landing && !center
    get('end').hidden = hidden
    get('stop').hidden = !targeting || !!app.landing || !!center
    get('stop').textContent = cast ? 'Пропустити промінь' : 'Скасувати'
    get('movement').hidden = targeting || finished
    get('prompt').classList.toggle('aiming', targeting || finished)
  }

  function cancel() {
    if (dialog.open) return
    if (hexSpell) {
      hexSpell = false
      center = undefined
      app.cancel()
      redraw()
      return
    }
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
    const title = `Промінь ${beam} · ${name(shot.targetId)} · ${target(shot).hex}`
    const error = step === 'attack' ? app.attack(shot.targetId) : app.damage()
    if (error) return show('Кидок недоступний', escape(error))
    // Атака знімає приціл до кидка. Лють настає лише після завдання шкоди.
    if (step === 'attack') report()
    const { cast, lastRoll } = app.view
    const unit = target(shot)
    log.unshift(
      `Діоніс · ${spell.name} · ${title} · ${step === 'damage' ? 'Шкода' : 'На влучання'} · ${rollLog(lastRoll!)}${step === 'damage' && !unit.hp ? ' · ' + defeatedDescription(lastRoll!) : ''}`,
    )
    log.unshift(blastDescription(lastRoll!))
    if (step === 'damage') {
      report()
      if (unit.hp && shot.pushBlocked) log.unshift(`${name(shot.targetId)} · ${pushBlockedText(shot.pushBlocked)}`)
    }
    if (finishBattle()) return
    aiming = cast && !cast.pending ? 'blast' : false
    redraw()
    show(
      'Діоніс → ' + unit.profile.name + ' · Промінь ' + beam,
      resultPanel(lastRoll!, unit, shot, cast?.pending?.step === 'push', !!aiming),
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
        : (() => {
            const movement = app.view.events.find((e) => e.kind === 'move' && e.forced && e.actorId === unit.instanceId)
            return movement?.kind === 'move' && movement.sight?.every((ids) => ids.includes(unit.instanceId))
              ? 'Провал · ' + [movement.from, ...movement.path].join(' → ')
              : movement ? 'Провал · ціль відкинуто' : 'Провал · ціль залишається на місці'
          })()
      log.unshift(
        `${name(unit.instanceId)} · Ряткидок Сили · ${rollLog(roll)} проти DC ${roll.save.dc} · ${outcome}`,
      )
    } else log.unshift(name(unit.instanceId) + ' · Без поштовху')

    report()
    if (finishBattle()) return
    aiming = app.view.cast ? 'blast' : false
    dialog.close()
    redraw()
    board.focus({ preventScroll: true })
  }

  function note(message: string) {
    get('combat-note').hidden = !message
    get('combat-note').textContent = message
    get('combat-note').title = message
  }

  function report() {
    const messages: string[] = []
    for (const event of app.view.events) {
      if (event.kind === 'spotSpikes') {
        if (event.visible !== false) {
          const result = event.success ? 'Помічає шипи' : 'Не помічає шипів'
          log.unshift(`${name(event.actorId)} · Уважність · ${rollLog(event.roll)} проти DC ${event.dc} · ${result}`)
        }
        continue
      }
      if (event.kind === 'blast') continue // Опис променя й кидок уже додає roll().
      if (event.kind === 'move' && event.forced) continue
      const hiddenRoute = event.kind === 'move' && participant(event.actorId)?.side === 'enemies' &&
        event.sight?.some((visible) => !visible.includes(event.actorId))
      if (event.visible === false || hiddenRoute) {
        if (event.kind === 'strike') {
          const { strike, step } = event.melee
          const target = participant(strike.targetId)
          if (target?.side === 'heroes' && (step === 'damage' || event.roll.hit === 'miss')) {
            const outcome = step === 'damage' ? event.roll.total + ' шкоди' : 'Промах'
            const message = 'Невідомий ворог → ' + target.profile.name + ' · ' + outcome
            log.unshift(message)
            messages.push(message)
          }
        } else if (log[0] !== 'Потаємні переміщення') {
          log.unshift('Потаємні переміщення')
          messages.push('Потаємні переміщення')
        }
        continue
      }
      if (event.kind === 'thorns') {
        const outcome = event.hp === 0 ? ' · ' + defeatedDescription(event.roll) : ''
        log.unshift(`${name(event.actorId)} · Шипи · ${event.hex} · ${rollLog(event.roll)} шкоди${outcome}`)
        messages.push(`${name(event.actorId)} · Шипи · −${event.roll.total} HP`)
      } else if (event.kind === 'concentration') {
        log.unshift(concentrationText(event))
        messages.push(event.success ? 'Концентрацію збережено' : 'Концентрацію втрачено')
      } else if (event.kind === 'strike') {
        const { strike, step } = event.melee
        const technique = strike.sneak
          ? `Підлий удар ${strike.sneak}/2 · `
          : strike.reaction
            ? strike.ranged
              ? 'Насторожі · '
              : 'Атака при нагоді · '
            : ''
        const prefix = (strike.fromShadow ? 'Удар з тіні · ' : '') + technique
        const label = prefix + strike.name + (strike.ranged && strike.reaction ? ' · ' + strike.to : '')
        const who = name(strike.attackerId) + ' → ' + name(strike.targetId)
        const attacker = participant(strike.attackerId)
        const result = meleeDescription(event, !!event.pushedTo && !participant(strike.targetId).visibleToHeroes,
          attacker.side === 'enemies' ? attacker.profileId : undefined)
        const outcome = step === 'damage' && !event.hp
          ? ' · ' + (participant(strike.targetId).side === 'enemies' ? defeatedDescription(event.roll) : '0 HP')
          : ''
        const description = event.roll.hit && !strike.chance && attacker.side !== 'enemies' ? '' : ' · ' + result
        log.unshift(`${who} · ${label} · ${rollLog(event.roll)}${description}${outcome}`)
        if (participant(strike.attackerId).side === 'enemies' && event.roll.hit !== 'hit') {
          messages.push(`${prefix}${who} · ${result}${outcome}`)
        }
      } else if (event.kind === 'stand') {
        log.unshift(`${name(event.actorId)} підводиться · витрачено ${event.costFt} фт руху`)
      } else if (event.kind === 'mistyStep') {
        log.unshift(`${name(event.actorId)} · Туманний Крок · ${event.from} → ${event.to} · Бонусна дія`)
        if (event.displaced) {
          const message = `Засідку викрито · ${name(event.displaced.actorId)} · ${event.to} → ${event.displaced.to}`
          log.unshift(message)
          messages.push(message)
        }
      } else if (event.kind === 'move') {
        const route = [event.from, ...event.path].join(' → ')
        log.unshift(
          `${name(event.actorId)} · ${event.dash ? 'Ривок · ' : ''}${route} · ${event.costFt ?? event.path.length * app.view.step} фт`,
        )
      } else if (event.kind === 'rescue') {
        const message = `Порятунок господаря · ${name(event.actorId)} на ${event.hex} · ${name(event.targetId)} має 1 HP`
        log.unshift(message)
        messages.push(message)
      } else if (event.kind === 'escape') {
        const message = name(event.actorId) + ' втік із поля бою · ' + event.hex
        log.unshift(message)
        messages.push(message)
      } else if (event.kind === 'search') {
        const reason = event.reason === 'found' ? 'Героя помічено' :
          event.reason === 'alone' ? 'Починає пошук · Залишився сам' : 'Починає пошук · Два ходи без контакту'
        log.unshift(`${name(event.actorId)} · ${reason}`)
      } else if (event.kind === 'order') {
        const { order } = event
        const action = order.action === 'wait' ? 'Завершити хід' :
          order.action === 'search' ? 'Шукати ворога' :
          order.action === 'route' ? 'Пройти маршрутом' :
          order.action === 'move' ? 'Рух' : 'Приціл'
        log.unshift(`Хід ${order.turn} · ${name(event.actorId)} · ${event.from} · Наказ · ${action}` +
          (event.failed ? ' · Наказ неможливо виконати повністю, далі діє ШІ' : ''))
      } else if (event.kind === 'watch') {
        const message = event.active
          ? `${name(event.actorId)} · Насторожі · ${event.hex} · ${event.targetId ? name(event.targetId) : 'Засідка з ' + event.from}`
          : `${name(event.actorId)} · Приціл знято · ${event.hex}`
        log.unshift(message)
        messages.push(message)
      } else if (event.kind === 'retreat') {
        const result = event.success ? 'Безпечний вихід' : 'Можлива атака при нагоді'
        log.unshift(`${name(event.actorId)} · Відступ · ${rollLog(event.roll)} · ${result}`)
        messages.push(`Відступ · ${event.roll.total} · ${result}`)
      } else if (event.kind === 'wait' && event.reason === 'holdWatch' && event.watchHex) {
        log.unshift(`Раунд ${event.round} · ${name(event.actorId)} тримає приціл на ${event.watchHex}`)
      } else if (event.kind === 'rage') {
        const message = name(event.actorId) + ' впадає в лють'
        log.unshift(message)
        messages.push(message)
      } else {
        const text =
          event.kind === 'skip'
            ? 'пропускає хід'
            : event.kind === 'wait' && event.reason
              ? waitMessages[event.reason]
              : 'не може атакувати'
        log.unshift(`Раунд ${event.round} · ${name(event.actorId)} ${text}`)
      }
    }
    if (messages.length) note(messages[messages.length - 1])
  }

  function aimMelee(mode: 'bite' | 'dagger' | 'distract') {
    const targets = mode === 'dagger' ? app.view.daggers : app.view.bites
    if (!targets.size || app.path) return
    aiming = mode
    redraw()
    board.focus({ preventScroll: true })
  }

  function meleeTitle(strike: Strike) {
    return name(strike.attackerId) + ' → ' + name(strike.targetId)
  }

  function rollMelee() {
    const strike = app.view.melee?.strike ?? selectedStrike
    if (!strike) return
    const error = app.view.melee
      ? app.meleeRoll()
      : aiming === 'dagger' ? app.dagger(strike.targetId) : app.bite(strike.targetId)
    if (error) return show('Кидок недоступний', escape(error))
    aiming = false
    report()
    const { events, melee, active, round } = app.view
    const result = events.find((e) => e.kind === 'strike')
    if (finishBattle()) return
    if (!melee && strike.reaction && active)
      log.unshift(`Раунд ${round} · Ходить ${active.profile.name}`)
    redraw()
    if (melee?.step === 'attack') return show(meleeTitle(melee.strike), meleePanel(melee.strike, melee))
    show(meleeTitle(strike), meleePanel(strike, melee, result,
      !!result?.pushedTo && !participant(strike.targetId).visibleToHeroes))
  }

  function finishBattle() {
    const { victory, defeat, attemptId } = app.view
    if (!victory && !defeat) return false
    log.unshift(victory ? victoryText : 'Поразка · Обидва герої вибули')
    aiming = false
    if (dialog.open) dialog.close()
    redraw()
    scene.afterEffects(() => {
      if (!signal.aborted && app.view.attemptId === attemptId && !dialog.open) commands.log()
    })
    return true
  }

  function beginTurn() {
    const { active, round, melee } = app.view
    report()
    if (finishBattle()) return
    if (active && !melee) log.unshift(`Раунд ${round} · Ходить ${active.profile.name}`)
    redraw()
    if (melee) show(meleeTitle(melee.strike), meleePanel(melee.strike, melee))
  }

  function beginBattle() {
    knownEnemies.clear()
    for (const unit of app.view.participants) if (unit.side === 'enemies' && unit.revealed) knownEnemies.add(unit.instanceId)
    opening = 'rolls'
    hexSpell = false
    center = undefined
    aiming = false
    selected = undefined
    selectedStrike = undefined
    log.length = 0
    log.push('Ініціатива · ' + turnOrder(app.view, name).summary)
    note('')
    scene.trace()
    get('prompt').classList.remove('danger')
    get('prompt').textContent = 'Визначаємо чергу ходів…'
    redraw()
    stopAnimation = showInitiative(dialog, app.view)
    dialog.querySelector('.initiative-content')!.insertAdjacentHTML('beforeend', editorLink)
  }

  function enterBattle() {
    if (opening !== 'rolls') return
    stopAnimation?.()
    opening = 'order'
    dialog.close()
    dialog.classList.remove('initiative-screen', 'rolled')
    dialog.replaceChildren()
    root.inert = true
    const first = app.view.order[0]
    get('prompt').textContent = 'Перший хід · ' + name(first.actorId)
    stopAnimation = revealOrder(get('turns'), () => {
      root.inert = false
      opening = undefined
      app.begin()
      beginTurn()
      if (!dialog.open) board.focus({ preventScroll: true })
    })
  }

  function rightClick(hex: Hex) {
    if (opening || dialog.open || scene.isAnimating) return
    if (app.path || aiming || hexSpell) return cancel()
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
    if (opening || dialog.open || scene.isAnimating) return
    cursor = hex
    if (hexSpell === 'growth') {
      if (center === hex) return confirm()
      center = app.view.growth?.targets.has(hex) ? hex : undefined
      point(hex)
      controls()
      board.focus({ preventScroll: true })
      return
    }
    if (hexSpell) {
      if (app.landing === hex) return confirm()
      app.cancel()
      app.planMistyStep(hex)
      point(hex)
      controls()
      board.focus({ preventScroll: true })
      return
    }
    const unit = at(hex)
    if (aiming) {
      point(hex)
      if (aiming === 'blast') {
        const shot = unit && app.view.blast?.shots.get(unit.instanceId)
        if (shot) aim(shot)
        return
      }
      const strike = unit && meleeOptions().get(unit.instanceId)
      if (unit && strike) {
        selectedStrike = strike
        if (aiming === 'distract') {
          show(
            'Відволікти · ' + unit.profile.name,
            '<p>Ворог повернеться до Шипа й обере його ціллю на наступному ході. Витрачає одну дію.</p><div class="actions"><button data-click="close">Назад</button><button class="primary" data-click="provoke">Відволікти</button></div>',
          )
        } else show(meleeTitle(strike), meleePanel(strike))
      }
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
    const actor = app.view.active
    if (hexSpell === 'growth' && center && actor) {
      const error = app.growth(center)
      if (error) {
        get('prompt').textContent = error
        return
      }
      const message = `${actor.profile.name} · Ріст Шипів · ${center} · Дія та 1 слот Пакту`
      log.unshift(message)
      note(message)
      hexSpell = false
      center = undefined
      redraw()
      board.focus({ preventScroll: true })
      return
    }
    if ((!app.path && !app.landing) || !actor) return
    const error = app.confirm()
    hexSpell = false
    center = undefined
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
    enterBattle,
    dagger: () => aimMelee('dagger'),
    bite: () => aimMelee('bite'),
    distract: () => aimMelee('distract'),
    scent: () => {
      const previous = app.view.foundTraps.length
      if (app.scent()) return
      const finds = (app.view.active?.scentedEnemies ?? []).map(id => {
        knownEnemies.add(id)
        return name(id) + ' · ' + participant(id).hex
      })
      for (const hex of app.view.foundTraps.slice(previous)) finds.push('Пастка · ' + hex)
      const message = 'Нюх Шипа · ' + (finds.join(', ') || 'Нічого не виявлено')
      log.unshift(message)
      note(message)
      redraw()
    },
    provoke: () => {
      if (!selectedStrike || app.distract(selectedStrike.targetId)) return
      report()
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
    growth: () => {
      const spell = app.view.growth
      if (!spell?.targets.size || spell.blocked || app.path || aiming || hexSpell) return
      hexSpell = 'growth'
      redraw()
      board.focus({ preventScroll: true })
    },
    mistyStep: () => {
      if (!app.view.mistyStep?.targets.size || app.path || aiming) return
      hexSpell = 'mistyStep'
      redraw()
      board.focus({ preventScroll: true })
    },
    spell: () => {
      if (!app.view.blast?.shots.size || app.path) return
      aiming = 'blast'
      redraw()
      board.focus({ preventScroll: true })
    },
    stop: () => {
      if (hexSpell) return commands.cancel()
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
    initiative: () => show('Ініціатива', turnOrder(app.view, name).details),
    end: () => {
      if (hexSpell || app.path || app.endTurn()) return
      beginTurn()
      board.focus({ preventScroll: true })
    },
    help: () => show('Керування', help),
    reset: () =>
      show(
        app.view.defeat ? 'Повторити сутичку?' : 'Почати спочатку?',
        `<p>Герої повернуться на стартові гекси. Журнал очиститься, і всі учасники заново кинуть ініціативу.</p>
      <div class="actions">${randomBattle}<button data-click="close">Ні</button><button data-click="restart" class="primary">Так</button></div>`,
      ),
    randomBattle: () => location.reload(),
    restart: () => {
      dialog.close()
      app.reset()
      beginBattle()
    },
    close: () => {
      if (!locked()) dialog.close()
    },
    log: () => {
      show('Журнал подій', journalPanel(app.view, log))
      dialog.querySelector('.journal-replay')?.insertAdjacentHTML('beforeend', randomBattle)
    },
    copyLog: () => void copyJournal(dialog, app.view, log),
    copyQA: () => {
      const text = app.qaLog()
      if (text) void copyJournal(dialog, app.view, log, text)
    },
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
      if (click === 'editor') return exitTest?.()
      if (opening && click !== 'enterBattle') return
      if (scene.isAnimating && !dialog.open) return
      if (btn.dataset.die || btn.dataset.mode) {
        if (btn.dataset.die) {
          die = Number(btn.dataset.die) as Die
          mode = 'normal'
        } else mode = btn.dataset.mode as RollMode
        commands.dice()
      } else if (detail && aiming && (aiming === 'blast' ? app.view.blast?.shots.has(detail) : meleeOptions().has(detail))) {
        pick(app.view.participants.find((u) => u.instanceId === detail)!.hex)
      } else if (detail) details(detail)
      else if (click) commands[click]()
    },
    { signal },
  )
  dialog.addEventListener(
    'cancel',
    (event) => {
      if (opening || locked()) event.preventDefault()
    },
    { signal },
  )
  dialog.addEventListener(
    'close',
    () => {
      if (opening || dialog.open) return
      scene.draw(app.view, false, aiming, hexSpell)
      point()
      if (aiming || hexSpell) board.focus({ preventScroll: true })
    },
    { signal },
  )
  document.addEventListener(
    'keydown',
    (event) => {
      if (opening || dialog.open || scene.isAnimating || event.altKey || event.metaKey || event.ctrlKey) return
      const key = event.key
      if (key === 'Escape') cancel()
      else if (key === '1' || key === '2') {
        const hero = heroes[Number(key) - 1]
        if (hero) details(hero.instanceId)
      } else if (event.code === 'KeyI' && app.view.active) details(app.view.active.instanceId)
      else if (event.code === 'KeyF' && !event.repeat && !app.path && !aiming && !hexSpell)
        rightClick(cursor)
      else if (key.startsWith('Arrow')) {
        if (hexSpell) {
          center = undefined
          app.cancel()
          controls()
        } else if (!aiming) cancel()
        board.focus({ preventScroll: true })
        const x = cursor.charCodeAt(0) + (key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0)
        const n = Number(cursor.slice(1)) + (key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0)
        const next = String.fromCharCode(x) + n
        if (content.cells[next]) cursor = next
        point(cursor)
      } else if ((key === 'Enter' || key === ' ') && document.activeElement === board) {
        if (!event.repeat) {
          if (app.path || app.landing || center) confirm()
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
    stopAnimation?.()
    root.inert = false
    if (dialog.open) dialog.close()
    game.destroy(true)
  }
}
