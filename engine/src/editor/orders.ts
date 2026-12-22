import type { Placement } from '../content'
import type { EnemyOrder, Hex } from '../contracts'
import { icon } from '../ui/icons'
import { escape } from '../ui/panels'
import { paintedPortraits } from '../ui/portraits'

export type DraftOrder = {
  original?: number
  turn: number
  action: EnemyOrder['action']
  hex?: Hex
  path?: Hex[]
}

export function draftOrder(unit: Placement, order?: EnemyOrder): DraftOrder {
  if (order) return { ...order, original: order.turn }
  return { turn: 1 + (unit.orders?.reduce((max, o) => Math.max(max, o.turn), 0) ?? 0), action: 'wait' }
}

export function removeOrder(unit: Placement, turn: number) {
  unit.orders = unit.orders?.filter((o) => o.turn !== turn)
  if (!unit.orders?.length) delete unit.orders
}

export function orderError(unit: Placement, draft: DraftOrder) {
  if (!Number.isSafeInteger(draft.turn) || draft.turn < 1) return 'Вкажіть номер ходу від 1.'
  if (draft.original !== draft.turn && unit.orders?.some((o) => o.turn === draft.turn))
    return 'На цей хід уже є наказ.'
  if (draft.action === 'route') return draft.path?.length ? undefined : 'Додайте перший крок на полі.'
  if ((draft.action === 'move' || draft.action === 'watch') && !draft.hex) return 'Виберіть гекс на полі.'
}

export function saveOrder(unit: Placement, draft: DraftOrder) {
  if (orderError(unit, draft)) return
  if (draft.original) removeOrder(unit, draft.original)
  const { turn, action, hex } = draft
  const orders = (unit.orders ??= [])
  if (action === 'route') {
    orders.push({ turn, action, path: [...draft.path!] })
    if (turn === 1) delete unit.openingPath
  } else
    orders.push(action === 'wait' || action === 'search' ? { turn, action } : { turn, action, hex: hex! })
  orders.sort((a, b) => a.turn - b.turn)
}

const actions = {
  wait: 'Завершити хід',
  search: 'Шукати ворога',
  move: 'Вийти на гекс',
  route: 'Пройти маршрутом',
  watch: 'Взяти на приціл',
}
const hints = {
  search: 'Шукає до зустрічі з героєм або нового наказу. Може атакувати того ж ходу.',
  wait: 'Ворог пропустить цей хід. Реакція залишається.',
  move: 'Потім ШІ може продовжити рух та атакувати в межах цього ходу.',
  route: 'Збережіть маршрут у наказі. Після останнього кроку ШІ продовжить хід.',
  watch: 'До наступного ходу Стрілець чекає на першого героя, який увійде на гекс.',
}

export function orderPanel(unit: Placement, name: string, draft: DraftOrder) {
  const rows =
    unit.orders
      ?.map((o) => {
        const text =
          o.action === 'route'
            ? 'Шлях до ' + o.path.at(-1)
            : 'hex' in o
              ? (o.action === 'move' ? 'Вийти на ' : 'Приціл на ') + o.hex
              : actions[o.action]
        return `<div class="ed-order-row">
      <button data-edit="${o.turn}" aria-pressed="${o.turn === draft.original}" title="Редагувати наказ">
      <b>${o.turn}</b>${text}</button>
      <button data-delete="${o.turn}" aria-label="Видалити наказ на хід ${o.turn}">${icon('cross')}</button></div>`
      })
      .join('') ?? ''
  const options = Object.entries(actions)
    .filter(([id]) => id !== 'watch' || unit.profileId === 'archer')
    .map(([id, label]) => `<option value="${id}" ${draft.action === id ? 'selected' : ''}>${label}</option>`)
    .join('')
  const target =
    draft.action === 'wait' || draft.action === 'search'
      ? ''
      : draft.action === 'route'
        ? `<div class="ed-path">
    ${
      draft.path?.length
        ? `<strong>${draft.path.join(' → ')}</strong>
    <button data-action="undoStep">${icon('undo')}Зняти крок</button>
    <button data-action="clearPath">Очистити</button>`
        : unit.openingPath
          ? '<button data-action="copyPath">Взяти стартовий шлях</button>'
          : ''
    }
    </div>`
        : `<strong class="ed-order-hex">${icon('pin')}${draft.hex || 'Виберіть гекс'}</strong>`
  return `<div class="ed-order-title"><img alt="" src="${paintedPortraits.get(unit.profileId)!.src}"/>
    <strong>${escape(name)} · ${unit.hex}</strong>
    <button data-action="closeOrders" aria-label="Закрити накази">${icon('cross')}</button></div>
    <h2>Накази</h2>
    <div class="ed-order-list">${rows || '<p>Без наказів ворог діє самостійно.</p>'}</div>
    <label>Хід ворога <input type="number" min="1" step="1" value="${draft.turn}" required></label>
    <select aria-label="Наказ">${options}</select>
    ${target}
    <p class="ed-order-hint">${hints[draft.action]}</p>
    <p class="ed-order-error" role="alert"></p>
    <button class="primary" data-action="saveOrder">${draft.original ? 'Зберегти зміни' : 'Додати наказ'}</button>
    ${draft.original ? '<button data-action="cancelOrder">Скасувати зміни</button>' : ''}`
}
