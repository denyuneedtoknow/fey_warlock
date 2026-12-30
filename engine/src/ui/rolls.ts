import {
  dice,
  type Die,
  type Hit,
  type Roll,
  type RollMode,
  type RollSpec,
  type Shot,
  type Strike,
  type Melee,
  type CombatEvent,
} from '../contracts'
import type { Participant } from '../app'
import { condition, escape } from './panels'
import { icon } from './icons'
import combatText from '../../../content/text/combat.json'

const modes = { normal: 'Звичайний', advantage: 'Перевага', disadvantage: 'Перешкода' }
const hitLabels = { miss: 'Промах', hit: 'Влучання', critical: 'Критичне влучання!' }
const sectors = { rear: 'Зі спини', side: 'Збоку', front: 'Спереду' }
const signed = (value: number) => (value < 0 ? '−' : '+') + Math.abs(value)

export function defeatedDescription(roll: Roll) {
  const options = combatText.defeated
  return options[(roll.kept - 1) % options.length] + ' · 0 HP'
}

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

export function blastDescription(roll: Roll & { hit?: Hit }) {
  const options = combatText.eldritch_blast[roll.hit ?? 'damage']
  return options[(roll.kept - 1) % options.length].replace('{damage}', String(roll.total))
}

export function pushBlockedText(block: NonNullable<Shot['pushBlocked']>) {
  if (block.kind === 'edge') return 'Поштовх неможливий — край поля'
  if (block.kind === 'occupied') return `Поштовх неможливий — гекс ${block.hex} зайнятий`
  return `Поштовх неможливий — перешкода на ${block.hex}`
}

function route(shot: Shot) {
  if (shot.pushBlocked) return pushBlockedText(shot.pushBlocked)
  return shot.push.length
    ? `Поштовх за провалу ряткидка Сили (DC ${shot.pushDc}) · ` + shot.push.join(' → ')
    : 'Поштовх недоступний'
}

export function shotHint(shot: Shot) {
  return `${sectors[shot.sector]} · ${formula(shot.damage)} · ${route(shot)}`
}

export function aimPanel(shot: Shot, beam: number) {
  const attack = shot.attack
  const penalty = shot.targetProne
    ? shot.distance === 1
      ? 'Ціль лежить поруч. Перевага й перешкода скасовуються.'
      : 'Перешкода · ціль лежить. Беремо нижчий d20.'
    : attack.mode === 'disadvantage' ? 'Перешкода · ворог поруч. Беремо нижчий d20.' : ''
  return `<div class="roll-sub">Промінь ${beam} · ${sectors[shot.sector]} · ${shot.distance} гекс. · ${beam === 1 ? '1 дія' : 'Продовження дії'} · без слота</div>
    <div class="breakdown roll-sum">Влучання <strong>${formula(attack)}</strong></div>
    ${bonusRows(attack)}
    ${penalty ? `<p class="penalty">${penalty}</p>` : ''}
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
    actions = `<button data-click="close" class="primary">${more ? 'Обрати другу ціль' : 'До поля'} ${icon('arrow')}</button>`
  }
  return `<div class="roll-sub">${detail} · ${formula(roll)}</div>
    ${resultDice(roll)}
    ${bonusRows(roll)}
    <div class="breakdown roll-sum">Разом<strong>${roll.total}</strong></div>
    <div class="combat-result ${roll.hit === 'miss' ? 'failure' : roll.hit ? 'success' : 'damage'}" role="status">
      <h3 class="outcome ${roll.hit === 'miss' ? 'miss' : ''}">${roll.hit ? `<span class="result-icon" aria-hidden="true">${roll.hit === 'miss' ? '×' : '✓'}</span>` : ''}${result}</h3>
      <p class="event-description">${escape(blastDescription(roll))}</p>
    </div>
    ${canPush ? `<p class="save-note">Ворог кидає ряткидок Сили проти DC ${shot.pushDc}. За успіху залишається на місці. Спроба витрачається в обох випадках.</p>` : ''}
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

type StrikeEvent = Extract<CombatEvent, { kind: 'strike' }>

export function meleeHint(strike: Strike) {
  const push = strike.push.length ? ` · ${strike.chance}% на поштовх до ${strike.push.at(-1)}` : ''
  return `${formula(strike.attack)} · шкода ${formula(strike.damage)}${push}`
}

export function meleeDescription(event: StrikeEvent, hideDestination = false, enemyProfile?: string) {
  const {
    roll,
    melee: { strike, step },
    pushedTo,
  } = event
  if (step === 'push') return pushedTo ? hideDestination ? 'Ціль відкинуто за межі огляду.' : 'Відкинуто на ' + pushedTo : 'Ціль залишається на місці.'
  const enemyText = enemyProfile === 'thug' ? combatText.club
    : enemyProfile === 'cautious_fighter' ? combatText.saber
    : enemyProfile === 'archer' ? (strike.ranged ? combatText.bow : combatText.enemy_dagger)
    : undefined
  if (enemyText) {
    const options = enemyText[roll.hit ?? 'damage']
    return options[(roll.kept - 1) % options.length].replace('{damage}', String(roll.total))
  }
  if (strike.chance) {
    const options = combatText.bite[event.knockedDown ? 'knockdown' : roll.hit ?? 'damage']
    return options[(roll.kept - 1) % options.length].replace('{damage}', String(roll.total))
  }
  return roll.hit ? hitLabels[roll.hit] : roll.total + ' шкоди'
}

export function meleePanel(strike: Strike, pending?: Melee, result?: StrikeEvent, hideDestination = false) {
  const spec = pending?.spec ?? strike.attack
  const action =
    pending?.step === 'push'
      ? 'Перевірити поштовх'
      : pending?.step === 'damage'
        ? 'Кинути на шкоду'
        : 'Кинути на влучання'
  const button = `<button class="primary" data-click="melee">${icon('dice')} ${action} · ${formula(spec)}</button>`
  const heading = `<div class="roll-sub">${escape(strike.name)} · ${strike.reaction ? 'Атака при нагоді' : '1 дія'}</div>`
  if (!result) {
    const push = strike.push.length
      ? `<p class="roll-sub">Звичайне влучання · ${strike.chance}% на поштовх · ${strike.push.join(' → ')}</p>`
      : ''
    return (
      heading +
      `<div class="breakdown roll-sum">Влучання<strong>${formula(strike.attack)}</strong></div>
      ${bonusRows(strike.attack)}
      ${strike.attack.mode !== 'normal' ? `<p class="roll-sub">${modes[strike.attack.mode]} · ціль лежить</p>` : ''}
      <div class="breakdown roll-sum">Шкода<strong>${formula(strike.damage)}</strong></div>
      ${bonusRows(strike.damage)}${push}
      ${strike.knockdownOnCritical ? '<p class="roll-sub">Критичне влучання · збиває з ніг на місці</p>' : ''}
      <div class="actions">${pending ? '' : '<button data-click="close">Назад</button>'}${button}</div>`
    )
  }
  const { roll, hp, pushedTo } = result
  const push = result.melee.step === 'push'
  const failed = roll.hit === 'miss' || (push && !pushedTo)
  const title = roll.hit
    ? hitLabels[roll.hit]
    : push
      ? pushedTo
        ? 'Поштовх'
        : 'Без поштовху'
      : `${roll.total} шкоди${hp ? '' : ' · Вибув'}`
  return (
    heading +
    `${resultDice(roll)}${bonusRows(roll)}
    <div class="breakdown roll-sum">Разом<strong>${roll.total}</strong></div>
    <div class="combat-result ${failed ? 'failure' : 'success'}" role="status">
      <h3 class="outcome ${failed ? 'miss' : ''}"><span class="result-icon">${failed ? '×' : '✓'}</span>${title}</h3>
      ${strike.chance ? `<p class="event-description">${escape(meleeDescription(result, hideDestination))}</p>` : ''}
    </div>
    ${pending?.step === 'push' ? `<p class="save-note">На 1–${strike.chance} ціль відлетить до ${strike.push.at(-1)}.</p>` : ''}
    <div class="actions">${pending ? button : '<button class="primary" data-click="close">До поля</button>'}</div>`
  )
}
