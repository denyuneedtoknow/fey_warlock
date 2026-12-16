import {
  dice,
  type Die,
  type Hit,
  type Roll,
  type RollMode,
  type RollSpec,
  type Shot,
} from '../contracts'
import type { Participant } from '../app'
import { condition, escape } from './panels'
import { icon } from './icons'

const modes = { normal: 'Звичайний', advantage: 'Перевага', disadvantage: 'Перешкода' }
const hitLabels = { miss: 'Промах', hit: 'Влучання', critical: 'Критичне влучання!' }
const sectors = { rear: 'Зі спини', side: 'Збоку', front: 'Спереду' }
const signed = (value: number) => (value < 0 ? '−' : '+') + Math.abs(value)

function formula(spec: RollSpec) {
  const modifier = spec.bonuses.reduce((sum, b) => sum + b.value, 0)
  return spec.count + 'd' + spec.die + (modifier ? ' ' + signed(modifier) : '')
}

function bonusRows(spec: RollSpec) {
  return spec.bonuses
    .map(
      (b) =>
        `<div class="breakdown"><span>${escape(b.source)}</span><strong>${signed(b.value)}</strong></div>`,
    )
    .join('')
}

function resultDice(roll: Roll) {
  const selected = roll.faces.indexOf(roll.kept)
  return `<div class="dice-strip">${roll.faces
    .map((n, i) => {
      const ignored = roll.mode !== 'normal' && selected !== i
      return `<span class="die ${ignored ? 'discarded' : ''}"><strong>${n}</strong><small>d${roll.die}</small></span>`
    })
    .join('')}</div>`
}

export function rollLog(roll: Roll & { hit?: Hit }) {
  const mode = roll.mode === 'normal' ? '' : ` · ${modes[roll.mode]} → ${roll.kept}`
  const bonuses = roll.bonuses.map((b) => ` ${signed(b.value)} (${b.source})`).join('')
  return `${roll.count}d${roll.die} [${roll.faces.join(', ')}]${mode}${bonuses} = ${roll.total}${roll.hit ? ' · ' + hitLabels[roll.hit] : ''}`
}

function route(shot: Shot) {
  return shot.push.length
    ? `Поштовх за провалу ряткидка Сили (DC ${shot.pushDc}) · ` + shot.push.join(' → ')
    : 'Поштовх недоступний'
}

export function shotHint(shot: Shot) {
  return `${sectors[shot.sector]} · ${formula(shot.damage)} · ${route(shot)}`
}

export function aimPanel(shot: Shot, beam: number) {
  const attack = shot.attack
  return `<div class="roll-sub">Промінь ${beam} · ${sectors[shot.sector]} · ${shot.distance} гекс. · ${beam === 1 ? '1 дія' : 'Продовження дії'} · без слота</div>
    <div class="breakdown roll-sum">Влучання <strong>${formula(attack)}</strong></div>
    ${bonusRows(attack)}
    ${attack.mode === 'disadvantage' ? '<p class="penalty">Перешкода · ворог поруч. Беремо нижчий d20.</p>' : ''}
    <div class="breakdown roll-sum">Силова шкода <strong>${formula(shot.damage)}</strong></div>
    ${bonusRows(shot.damage)}
    <p class="roll-sub">${route(shot)}</p>
    <div class="actions"><button data-click="close">Назад</button><button class="primary" data-click="attack">${icon('dice')} Кинути на влучання</button></div>`
}

export function resultPanel(
  roll: Roll & { hit?: Hit },
  unit: Participant,
  shot: Shot,
  canPush: boolean,
  more: boolean,
  victory: boolean,
) {
  const result = roll.hit ? hitLabels[roll.hit] : `${roll.total} силової шкоди · ${condition(unit)}`
  const detail = roll.hit
    ? 'На влучання' + (roll.mode !== 'normal' ? ' · ' + modes[roll.mode] : '')
    : 'Силова шкода'
  let actions
  if (roll.hit && roll.hit !== 'miss') {
    const damage = roll.hit === 'critical' ? { ...shot.damage, count: 2 } : shot.damage
    actions = `<button data-click="damage" class="primary">${icon('dice')} Кинути на шкоду · ${formula(damage)}</button>`
  } else if (canPush) {
    actions = `<button data-click="decline">Без поштовху</button><button class="primary" data-click="push">Спробувати поштовх · ${shot.push.join(' → ')}</button>`
  } else {
    actions = `<button data-click="close" class="primary">${victory ? 'До поля' : more ? 'Обрати другу ціль' : 'До поля'} ${icon('arrow')}</button>`
  }
  return `<div class="roll-sub">${detail} · ${formula(roll)}</div>
    ${resultDice(roll)}
    ${bonusRows(roll)}
    <div class="breakdown roll-sum">Разом<strong>${roll.total}</strong></div>
    <h3 class="outcome ${roll.hit === 'miss' ? 'miss' : ''}" aria-live="polite">${result}</h3>
    ${canPush ? `<p class="save-note">Ворог кидає ряткидок Сили проти DC ${shot.pushDc}. За успіху залишається на місці. Спроба витрачається в обох випадках.</p>` : ''}
    ${victory ? '<p class="outcome">Перемога! Провулок вільний.</p>' : ''}
    <div class="actions roll-actions">${actions}</div>`
}

export function dicePanel(die: Die, mode: RollMode, roll?: Roll) {
  return `<p>Пробний кидок · не впливає на бій</p>
    <div class="dice-list">${dice.map((d) => `<button data-die="${d}" aria-pressed="${die === d}">d${d}</button>`).join('')}</div>
    ${
      die === 20
        ? `<div class="dice-list">${Object.entries(modes)
            .map(
              ([key, title]) =>
                `<button data-mode="${key}" aria-pressed="${mode === key}">${title}</button>`,
            )
            .join('')}</div>`
        : ''
    }
    ${roll ? resultDice(roll) + `<h3 class="outcome">Результат · ${roll.total}</h3>` : ''}
    <div class="actions roll-actions"><button class="primary" data-click="free">${icon('dice')} Кинути ${mode === 'normal' ? 1 : 2}d${die}</button></div>`
}
