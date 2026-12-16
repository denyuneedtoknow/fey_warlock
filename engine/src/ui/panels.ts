import type { Participant, View } from '../app'
import { icon } from './icons'
import crest from './crest.svg'

const pictures = import.meta.glob<string>('../../../assets/runtime/portraits/*.svg', {
  eager: true,
  query: '?url',
  import: 'default',
})

const roles: Record<string, string> = {
  dionys: 'Варлок Архіфеї',
  shyp: 'Фейський пес',
  thug: 'Ближній бій',
  cautious_fighter: 'Напад із тилу',
  archer: 'Дальній бій',
}
const facing = ['→', '↘', '↙', '←', '↖', '↗']
export function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
function portrait(unit: Participant) {
  const src = pictures['../../../assets/runtime/portraits/' + unit.profileId + '.svg']
  return `<span class="portrait"><img src="${src}" alt=""/><b>${escape(unit.profile.symbol)}</b></span>`
}

export function layout(name: string) {
  return `<header><div class="wrap top">
    <div class="brand"><img src="${crest}" alt=""/>Fey Warlock</div>
    <span class="filigree"></span>
    <nav aria-label="Меню гри">
      <button data-click="help" title="Керування" aria-label="Керування">${icon('book')}<span>Керування</span></button>
      <button data-click="reset" title="Спочатку" aria-label="Спочатку">${icon('reset')}<span>Спочатку</span></button>
    </nav></div></header>
    <main class="wrap">
      <div class="title">
        <div><div class="eyebrow">${icon('pin')}Невервінтер</div><h1>${escape(name.split('·').at(-1)!.trim())}</h1></div>
        <div class="phase"><span>Раунд <b>01</b></span><strong>${icon('sun')} Хід героїв</strong></div>
      </div>
      <div class="battle">
        <section class="arena" aria-label="Поле бою">
          <div class="frame"><div id="board" tabindex="0" role="application" aria-label="Поле бою. Стрілками оберіть гекс, Enter — перегляд маршруту."></div></div>
          <div class="bar">
            <div id="movement"></div>
            <div class="prompt" id="prompt" aria-live="polite"></div>
            <div id="buttons" hidden>
              <button data-click="cancel" aria-label="Скасувати" title="Скасувати (Esc)">${icon('cross')}</button>
              <button data-click="confirm" class="primary">${icon('check')} Підтвердити</button>
            </div>
          </div>
        </section>
        <aside>
          <div class="party">
            <h2>${icon('party')}Ваш загін</h2><div id="heroes"></div>
            <h2 class="foes">${icon('skull')}Вороги</h2><div id="enemies"></div>
          </div>
          <button class="log" data-click="log" aria-label="Журнал подій">${icon('log')}Журнал подій<span id="count"></span>${icon('arrow')}</button>
        </aside>
      </div>
      <footer><span><i class="swatch available"></i>Доступний рух</span><span><i class="swatch route"></i>Маршрут</span><span><i class="swatch rock"></i>Перешкода</span><span class="scale">1 гекс = 5 футів</span></footer>
    </main>
    <dialog aria-labelledby="dialog-title"></dialog>`
}

export function member(unit: Participant, active: boolean) {
  const p = unit.profile
  const name = escape(p.name)
  const hero = unit.side === 'heroes'
  const id = unit.instanceId
  const info = `<button data-detail="${id}" aria-label="Картка · ${name}" title="Картка · ${name}">${icon('info')}</button>`
  const hp = `<span class="hp">${icon('heart')}${unit.hp} / ${p.maxHp}<span class="hp-line"><i style="width:${(100 * unit.hp) / p.maxHp}%"></i></span></span>`
  return `<div class="member ${active ? 'active' : ''}">
    <button ${hero ? `data-hero="${id}" aria-pressed="${active}"` : `data-detail="${id}"`} aria-label="${hero ? 'Обрати героя' : 'Картка'} · ${name}">
      ${portrait(unit)}
      <span class="summary"><span class="name">${name} <small>${unit.hex}</small></span>
        ${hero ? hp : `<span class="role">${roles[p.id]}</span>`}
      </span>
      ${hero ? '' : icon('arrow')}
    </button>
    ${hero ? info : ''}
  </div>`
}

export function movement(actor: Participant, step: number) {
  const left = actor.movementFt / step,
    max = actor.profile.speedFt / step
  return `<div class="move-label">${icon('move')}Рух <b>${left} / ${max}</b></div>
    <div class="meter" title="${actor.movementFt} футів">${Array.from({ length: max }, (_, i) => `<i class="${i < left ? 'lit' : ''}"></i>`).join('')}</div>`
}

export function card(unit: Participant, view: View) {
  const p = unit.profile
  const things = Object.values(p.inventory.equipped).map((id) => {
    const item = view.items[id]
    const name = escape(item.name)
    if (unit.side === 'enemies') return name
    if (item.acBonus) return name + ' · +' + item.acBonus + ' AC'
    if (item.baseAc) return name + ' · AC ' + item.baseAc
    if (item.saveBonus) return name + ' · +' + item.saveBonus + ' до ряткидків'
    return name
  })
  const section = (title: string, values: string[]) =>
    values.length ? `<h3>${title}</h3><ul>${values.map((v) => '<li>' + v + '</li>').join('')}</ul>` : ''
  const gear = section('Споряджено', things.length ? things : ['Без спорядження'])
  const bio = `<div class="bio ${unit.side === 'enemies' ? 'enemy' : ''}">${portrait(unit)}<div><b>${roles[p.id]}</b><p>${unit.hex} · Погляд ${facing[unit.facing]}</p></div></div>`
  if (unit.side === 'enemies') return bio + '<p>Неушкоджений</p>' + section('Видиме спорядження', things)
  const stats = [
    ['СИЛ', 'str'],
    ['СПР', 'dex'],
    ['СТА', 'con'],
    ['ІНТ', 'int'],
    ['МУД', 'wis'],
    ['ХАР', 'cha'],
  ]
  const actions = [p.actions, p.itemActions, p.passives].flatMap((group) =>
    Object.values(group ?? {}).map((a) => escape(a.name)),
  )
  const coins = p.inventory.coins
  const bag = Object.entries(p.inventory.backpack).map(
    ([id, n]) => escape(view.items[id].name) + (n > 1 ? ' ×' + n : ''),
  )
  return (
    bio +
    `<div class="values"><b>${unit.hp} / ${p.maxHp} HP</b><b>AC ${p.ac}</b><b>Рух · ${unit.movementFt} фт</b></div>
    <div class="stats">${stats.map(([title, id]) => `<span>${title}<b>${p.abilities[id]}</b></span>`).join('')}</div>
    <p>${unit.actionAvailable ? 'Дія доступна' : 'Дію витрачено'}${p.spellcasting ? ' · Слоти Пакту ' + p.spellcasting.pactSlots : ''}</p>` +
    section('Здібності та дії', actions) +
    gear +
    section('Наплічник', bag.length ? bag : ['Порожньо']) +
    (coins
      ? `<h3>Гаманець</h3><p>Золото · ${coins.gold} &nbsp; Срібло · ${coins.silver} &nbsp; Мідь · ${coins.copper}</p>`
      : '')
  )
}

export const help = `<p>Це перевірка руху. Можна переміщати обох героїв і переглядати картки. Атаки й ходи ворогів з’являться пізніше.</p>
  <h3>Переміщення</h3>
  <p>Виберіть героя на полі чи в загоні. Натисніть на підсвічений гекс, перевірте маршрут і підтвердьте рух. Зелений колір показує доступні гекси, число в кінці шляху — кількість кроків.</p>
  <p>Спробуйте провести Шипа з C6 на J5. Після цього йому вистачить руху до J6.</p>
  <h3>Клавіатура</h3>
  <p>1 та 2 — Діоніс і Шип. Стрілки — вибір гекса. Enter — перегляд, повторне натискання — підтвердження. Esc або права кнопка миші — скасування. Клавіша I відкриває картку обраного героя.</p>`
