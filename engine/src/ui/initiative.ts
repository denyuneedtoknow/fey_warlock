import type { View } from '../app'
import { escape, portrait, unknownPortrait } from './panels'
import { icon } from './icons'
import { dieFaces } from './initiativeDie'
import crest from './crest.svg'
import './initiative.css'

// Обмежуємо крок часу, щоб повільне завантаження або повернення до вкладки
// не прокрутило всю послідовність за один кадр.
function animate(duration: number, render: (elapsed: number) => void) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    render(duration)
    return () => {}
  }
  let elapsed = 0,
    last: number | undefined
  let id: number
  function frame(now: number) {
    if (last !== undefined) elapsed = Math.min(duration, elapsed + Math.min(50, now - last))
    last = now
    render(elapsed)
    if (elapsed < duration) id = requestAnimationFrame(frame)
  }
  id = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(id)
}

const lead = 160
const stagger = 265
const tumble = 770
const resting = dieFaces(1)

export function showInitiative(dialog: HTMLDialogElement, view: View) {
  const { participants, order } = view
  const first = participants.find((u) => u.instanceId === order[0].actorId)!
  const groups = (['heroes', 'enemies'] as const).map((side) => {
    const members = participants.filter((p) => p.side === side)
    if (!members.length) return ''
    return `<section class="lineup ${side}" style="--members:${members.length}">
      <h3>${side === 'heroes' ? 'Ваш загін' : 'Вороги'}</h3>
      <div class="contestants">${members
        .map((u) => {
          const { roll, modifier, total } = order.find((e) => e.actorId === u.instanceId)!
          const bonus = (modifier < 0 ? '−' : '+') + Math.abs(modifier)
          return `<div class="contestant ${side === 'enemies' ? 'enemy' : ''}">
          ${u.side === 'enemies' ? unknownPortrait() : portrait(u)}
          <strong>${u.side === 'enemies' ? 'Невідомий ворог' : escape(u.profile.name)}</strong>
          <div class="initiative-roll" aria-label="${roll} ${bonus} = ${total}">
            <span class="initiative-die" aria-hidden="true">
              <svg viewBox="-50 -50 100 100">${resting}</svg><b>${roll}</b>
            </span>
            <span class="dexterity" aria-hidden="true">${bonus}</span>
            <span class="initiative-total" aria-hidden="true"><span>=</span> ${total}</span>
          </div>
        </div>`
        })
        .join('')}</div>
    </section>`
  })
  dialog.classList.add('initiative-screen')
  dialog.innerHTML = `<div class="initiative-content">
    <div class="initiative-heading">
      <div class="initiative-crest"><img src="${crest}" alt=""/></div>
      <div class="encounter-name">${escape(view.name)}</div>
      <h2 id="dialog-title">Ініціатива</h2>
      <p>1d20 + модифікатор Спритності</p>
    </div>
    <div class="lineups">${groups.join('')}</div>
    <div class="initiative-first">Перший хід <span>◆</span> <b>${first.side === 'enemies' ? 'Невідомий ворог' : escape(first.profile.name)}</b></div>
    <button class="primary" data-click="enterBattle">До бою ${icon('arrow')}</button>
  </div>`
  dialog.showModal()
  dialog.querySelector('button')!.focus({ preventScroll: true })
  dialog.scrollTop = 0
  const rolls = Array.from(dialog.querySelectorAll<HTMLElement>('.initiative-roll'), (row) => ({
    row,
    die: row.querySelector('svg')!,
    body: row.querySelector<HTMLElement>('.initiative-die')!,
  }))
  const duration = lead + (rolls.length - 1) * stagger + tumble
  return animate(duration, (elapsed) => {
    for (const [i, { row, die, body }] of rolls.entries()) {
      const t = (elapsed - lead - i * stagger) / tumble
      if (t < 0 || row.classList.contains('rolled')) continue
      if (t >= 1) {
        die.innerHTML = resting
        row.classList.add('rolled')
        body.style.removeProperty('transform')
      } else {
        die.innerHTML = dieFaces(t)
        const bounce = Math.abs(Math.sin(2 * Math.PI * t)) * (1 - t)
        body.style.transform = `translateY(${-bounce * 11}px)`
      }
    }
    if (elapsed === duration) dialog.classList.add('rolled')
  })
}

export function revealOrder(strip: HTMLElement, ready: () => void) {
  const tokens = Array.from(strip.querySelectorAll<HTMLElement>('.turn'))
  const delay = 170
  const duration = delay * tokens.length + 430
  strip.classList.add('assembling')
  return animate(duration, (elapsed) => {
    tokens.forEach((token, i) => {
      if (elapsed >= i * delay) token.classList.add('revealed')
    })
    if (elapsed === duration) {
      strip.classList.remove('assembling')
      ready()
    }
  })
}
