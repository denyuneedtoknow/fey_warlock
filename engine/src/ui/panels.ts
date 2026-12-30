import { onField } from '../contracts'
import type { Participant, View } from '../app'
import { archetypeBadge } from './archetypeBadges'
import { icon } from './icons'
import { paintedPortraits } from './portraits'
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
export const facing = ['→', '↘', '↙', '←', '↖', '↗']
export function escape(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
export function portrait(unit: Participant, size: 'full' | 'compact' = 'full') {
  const painting = paintedPortraits.get(unit.portraitId ?? unit.profileId)
  const src = painting?.src ?? pictures['../../../assets/runtime/portraits/' + unit.profileId + '.svg']
  const image = `<img class="${painting ? 'painted' : 'pixel'}" src="${src}" alt="" draggable="false"/>`
  const badge = archetypeBadge(unit.profileId)
  if (size === 'compact') return `<span class="compact-portrait">${image}${badge}</span>`
  const marker = badge || (painting ? '' : `<b>${escape(unit.profile.symbol)}</b>`)
  return `<span class="portrait">${image}${marker}</span>`
}

export function unknownPortrait(size: 'full' | 'compact' = 'full') {
  return size === 'compact'
    ? '<span class="compact-portrait unknown-portrait" aria-hidden="true">?</span>'
    : '<span class="portrait unknown-portrait" aria-hidden="true">?</span>'
}

export function layout(name: string) {
  return `<header><div class="wrap top">
    <div class="brand"><img src="${crest}" alt=""/>Fey Warlock</div>
    <span class="filigree"></span>
    <nav aria-label="Меню гри">
      <button data-click="dice" title="Кубики" aria-label="Кубики">${icon('dice')}<span>Кубики</span></button>
      <button data-click="help" title="Керування" aria-label="Керування">${icon('book')}<span>Керування</span></button>
      <button data-click="reset" title="Спочатку" aria-label="Спочатку">${icon('reset')}<span>Спочатку</span></button>
    </nav></div></header>
    <main class="wrap">
      <div class="title">
        <div class="location"><span class="eyebrow">${icon('pin')}Невервінтер</span><h1>${escape(name.split('·').at(-1)!.trim())}</h1></div>
      </div>
      <div class="phase"><span>Раунд <b id="round"></b></span>
        <button id="turns" data-click="initiative" aria-haspopup="dialog"></button></div>
      <div class="battle">
        <section class="arena" aria-label="Поле бою">
          <div class="frame"><div id="board" tabindex="0" role="application" aria-label="Поле бою. Стрілками оберіть гекс, Enter — перегляд маршруту."></div></div>
          <div class="bar">
            <div id="movement"></div>
            <div class="tools">
              <div id="zone" hidden></div>
              <div id="save" role="status" hidden></div>
              <div id="abilities">
                <button id="spell" data-click="spell" hidden>${icon('blast')}Потойбічний Постріл</button>
                <button id="growth" data-click="growth" hidden>Ріст Шипів</button>
                <button id="mistyStep" data-click="mistyStep" hidden></button>
                <button id="dagger" data-click="dagger" hidden>Удар кинджалом</button>
                <button id="bite" data-click="bite" hidden>Укус</button>
                <button id="scent" data-click="scent" hidden>Нюх</button>
                <button id="distract" data-click="distract" hidden>Відволікти</button>
                <button id="disengage" data-click="disengage" hidden title="За дію захищає від атак при нагоді до кінця ходу">Відхід</button>
              </div>
              <div class="prompt" id="prompt" aria-live="polite"></div>
            </div>
            <button id="stop" data-click="stop" hidden></button>
            <button id="end" data-click="end" class="primary">Завершити хід</button>
            <div id="buttons" hidden>
              <button data-click="cancel" aria-label="Скасувати" title="Скасувати (Esc)">${icon('cross')}</button>
              <button data-click="confirm" class="primary">${icon('check')} Підтвердити</button>
            </div>
          </div>
        </section>
        <aside>
          <div class="party">
            <h2>${icon('party')}Ваш загін</h2><div id="heroes"></div>
          </div>
          <div id="combat-note" role="status" hidden></div>
          <button class="log" data-click="log" aria-label="Журнал подій">${icon('log')}Журнал подій<span id="count"></span>${icon('arrow')}</button>
        </aside>
      </div>
      <footer><span><i class="swatch available"></i>Доступний рух</span><span><i class="swatch route"></i>Маршрут</span><span><i class="swatch rock"></i>Перешкода</span><span class="scale">1 гекс = 5 футів</span></footer>
    </main>
    <dialog aria-labelledby="dialog-title"></dialog>`
}

export function condition(unit: Participant) {
  if (unit.escaped) return 'Втік'
  if (!unit.hp) return 'Вибув'
  if (unit.hp === unit.profile.maxHp) return 'Неушкоджений'
  return unit.hp * 2 <= unit.profile.maxHp ? 'Тяжко поранений' : 'Поранений'
}

function enemyStatus(unit: Participant) {
  if (!onField(unit)) return condition(unit)
  if (unit.prone) return 'Збитий з ніг'
  if (unit.watch) return 'Насторожі · ' + unit.watch.hex
  return unit.hp === unit.profile.maxHp ? roles[unit.profileId] : condition(unit)
}

function pactSlots(unit: Participant) {
  const magic = unit.profile.spellcasting
  if (!magic?.pactSlots) return ''
  const total = magic.pactSlots
  const left = total - (unit.slotsUsed ?? 0)
  const gems = Array.from({ length: total }, (_, i) =>
    `<i class="pact-gem${i < left ? ' filled' : ''}"></i>`
  ).join('')
  return `<span class="pact-slots" id="slots-${unit.instanceId}" title="Слоти заклять Пакту · рівень ${magic.slotLevel}">
    Слоти Пакту <span class="pact-count"><span aria-hidden="true">${gems}</span>${left}/${total}</span>
  </span>`
}

export function member(unit: Participant, active: boolean) {
  const p = unit.profile
  const name = escape(p.name)
  const hero = unit.side === 'heroes'
  const id = unit.instanceId
  const slots = hero ? pactSlots(unit) : ''
  const info = `<button data-detail="${id}" aria-label="Картка · ${name}" title="Картка · ${name}">${icon('info')}</button>`
  const hp = `<span class="hp">${icon('heart')}${unit.hp} / ${p.maxHp}<span class="hp-line"><i style="width:${(100 * unit.hp) / p.maxHp}%"></i></span></span>`
  return `<div class="member ${active ? 'active' : ''}">
    <button data-detail="${id}" aria-current="${active}" aria-label="Оглянути · ${name}"${slots ? ` aria-describedby="slots-${id}"` : ''}>
      ${portrait(unit)}
      <span class="summary"><span class="name">${name} <small>${unit.escaped ? '—' : unit.hex}</small></span>
      ${hero ? hp + slots : `<span class="role">${enemyStatus(unit)}</span>`}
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
    if (unit.side === 'enemies') return escape(item.visibleName ?? 'Невідомий предмет')
    const name = escape(item.name)
    if (item.acBonus) return name + ' · +' + item.acBonus + ' AC'
    if (item.baseAc) return name + ' · AC ' + item.baseAc
    if (item.saveBonus) return name + ' · +' + item.saveBonus + ' до ряткидків'
    return name
  })
  const section = (title: string, values: string[]) =>
    values.length ? `<h3>${title}</h3><ul>${values.map((v) => '<li>' + v + '</li>').join('')}</ul>` : ''
  const gear = section('Споряджено', things.length ? things : ['Без спорядження'])
  const status = onField(unit)
    ? `<p>${unit.reactionAvailable ? 'Реакція доступна' : 'Реакцію витрачено'}${unit.disengaged ? ' · Відхід' : ''}${unit.rageTurns ? ' · Лють' : ''}${unit.watch ? ' · Насторожі · ' + unit.watch.hex + ' · ' + (unit.watch.targetId ? escape(view.participants.find((u) => u.instanceId === unit.watch!.targetId)!.profile.name) : 'Будь-який герой') : ''}${unit.provokedBy ? ' · Відволікається на Шипа' : ''}${unit.rescuesUsed ? ' · Порятунок використано' : ''}</p>`
    : ''
  const bio = `<div class="bio ${unit.side === 'enemies' ? 'enemy' : ''}">${portrait(unit)}<div><b>${roles[p.id]}</b><p>${unit.hex} · Погляд ${facing[unit.facing]}</p></div></div>`
  if (unit.side === 'enemies') {
    const prone = unit.prone && onField(unit)
      ? '<p>Збитий з ніг · підведення коштує половину швидкості.</p>'
      : ''
    return bio + status + prone + '<p>' + condition(unit) + '</p>' + section('Видиме спорядження', things)
  }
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
    status +
    `<div class="values"><b>${unit.hp} / ${p.maxHp} HP</b><b>AC ${p.ac}</b><b>Рух · ${unit.movementFt} фт</b></div>
    <div class="stats">${stats.map(([title, id]) => `<span>${title}<b>${p.abilities[id]}</b></span>`).join('')}</div>
    ${p.actions?.misty_step ? `<p>${unit.bonusActionAvailable ? 'Бонусна дія доступна' : 'Бонусну дію витрачено'} · ${escape(p.actions.misty_step.name)} ${p.actions.misty_step.usesPerEncounter - (unit.mistyStepsUsed ?? 0)}/${p.actions.misty_step.usesPerEncounter}</p>` : ''}
    <p>${unit.actionAvailable ? 'Дія доступна' : 'Дію витрачено'}${p.spellcasting ? ' · Слоти Пакту ' + (p.spellcasting.pactSlots - (unit.slotsUsed ?? 0)) + '/' + p.spellcasting.pactSlots : ''}</p>` +
    section('Здібності та дії', actions) +
    gear +
    section('Наплічник', bag.length ? bag : ['Порожньо']) +
    (coins
      ? `<h3>Гаманець</h3><p>Золото · ${coins.gold} &nbsp; Срібло · ${coins.silver} &nbsp; Мідь · ${coins.copper}</p>`
      : '')
  )
}

export function turnOrder(view: View, name?: (id: string) => string, known?: ReadonlySet<string>) {
  const entries = view.order
    .filter((e) => view.participants.some((u) => u.instanceId === e.actorId && onField(u)))
    .map(({ actorId, roll, modifier, total }) => {
      const unit = view.participants.find((u) => u.instanceId === actorId)!
      const formula = `${roll} ${modifier < 0 ? '−' : '+'} ${Math.abs(modifier)} = ${total}`
      const unknown = unit.side === 'enemies' && !(known ? known.has(actorId) : unit.revealed)
      const title = unknown ? 'Невідомий ворог' : name?.(actorId) ?? unit.profile.name
      const label = unknown ? title : title + ' · ' + formula
      const current = unit === view.active
      const face = unknown ? unknownPortrait('compact') : portrait(unit, 'compact')
      return {
        label,
        token: `<span class="turn ${unit.side}" aria-current="${current}" title="${escape(label)}" aria-label="${escape(label)}">${face}<b>${total}</b></span>`,
        row: `<li aria-current="${current}"><span>${face}${escape(title)}${current ? ' · хід' : ''}<b>${formula}</b></span></li>`,
      }
    })
  return {
    strip: '<span>Ініціатива</span>' + entries.map((e) => e.token).join(''),
    summary: entries.map((e) => e.label).join(', '),
    details: `<p>1d20 + модифікатор Спритності. Черга діє до кінця бою.</p>
      <ol class="rolls">${entries.map((e) => e.row).join('')}</ol>
      <p>За однакової суми першим ходить учасник із вищою Спритністю.</p>`,
  }
}

export const help = `<p>На початку бою кожен кидає 1d20 і додає модифікатор Спритності. Натисніть «До бою», щоб побачити поле та чергу ходів. Натисніть «Ініціатива», щоб переглянути кидки. Головоріз зближується та б’є довбнею. Вбивця обходить за спину для двох ударів шаблею, безпечно відступає й тікає за 1 HP. Стрілець б’є з лука і намагається відійти від сусідів. Якщо герой зник за укриттям, мішень на гексі показує приціл «Насторожі». Повернення того ж героя на цей гекс викликає постріл навіть під час Відходу. За наказом із редактора Стрілець може також прикривати гекс до свого наступного ходу. У такому разі він реагує на першого героя, який туди ступить. Атака проти Стрільця або його рух збиває приціл.</p>
  <h3>Хід героя</h3>
  <p>Золотий контур позначає героя, який ходить. Зайнятий гекс блокує рух для обох сторін. Навіть союзника треба обійти. Ліва кнопка на підсвіченому гексі показує маршрут. Натисніть той самий гекс ще раз або кнопку «Підтвердити», щоб почати рух. Права кнопка чи Esc скасовують маршрут.</p>
  <p>Права кнопка на іншому гексі повертає героя в його бік без витрати руху й дії. Трикутник показує напрям погляду. Після руху герой дивиться в напрямі останнього кроку.</p>
  <p>«Удар з тіні» дозволяє Вбивці ховатися навіть на освітленому гексі. Поверніть Діоніса або Шипа так, щоб Вбивця опинився в одному з трьох передніх секторів без укриття. Після виявлення або першої спроби атаки Вбивцю приховує лише туман війни.</p>
  <p>Натисніть «Завершити хід», щоб передати хід наступному учаснику. Натискання на персонажа відкриває його картку.</p>
  <h3>Шип</h3>
  <p>«Нюх» коштує одну дію. Шип має 90% шансу виявити кожного прихованого ворога й кожну пастку із запахом у межах 4 гексів навколо себе. Стіни блокують запах. Обидва герої бачать виявлених ворогів до наступного ходу Шипа.</p>
  <p>Підійдіть на сусідній гекс, виберіть «Укус» або «Відволікти» й натисніть на ворога. Якщо ціль вижила, критичний Укус збиває її з ніг на місці. Підведення коштує половину швидкості. Після звичайного влучання 1–33 на d100 відкидає ціль до двох гексів. Відволікання повертає ворога до Шипа. Якщо Шип відійде, Головоріз може піти за ним навіть крізь шипи. Вихід із досяжності може спровокувати удар.</p>
  <h3>Удар кинджалом</h3>
  <p>Виберіть видимого ворога на сусідньому гексі. Діоніс кидає 1d20 + 4 на влучання й завдає 1d4 + 1 колючої шкоди. Критичне влучання дає 2d4 + 1, удар зі спини додає 2 шкоди. Перший кидок витрачає основну дію. Реакція й бонусна дія залишаються доступними, якщо їх ще не витрачено.</p>
  <h3>Атака при нагоді</h3>
  <p>Вихід із зони сусідніх гексів провокує удар перед кроком. Кожен учасник має одну реакцію до початку власного ходу. «Відхід» витрачає дію й захищає до кінця ходу. Шип реагує Укусом, Діоніс — спорядженим кинджалом. Кидки героїв виконуєте ви.</p>
  <h3>Ріст Шипів</h3>
  <p>Виберіть центр зеленої зони та підтвердьте дію. Закляття витрачає один слот Пакту. Радіус — два гекси. Вхід коштує ворогові подвійного руху. За кожен крок у шипах, на вході або на виході ворог отримує 2d4 шкоди, навіть під час поштовху. Союзники проходять вільно.</p>
  <p>Ворог, який не бачив появи шипів, може помітити їх перед входом завдяки Уважності. Після першої рани він запам’ятовує небезпеку. Розлючений Головоріз і Вбивця під час втечі можуть іти навпростець.</p>
  <p>Шипи діють три ходи. Якщо Діоніс створив зону на першому ході, вона зникне на початку його четвертого ходу. Після отримання шкоди він робить ряткидок Статури. Провал знімає шипи. Нове застосування замінює попередню зону.</p>
  <h3>Туманний Крок</h3>
  <p>Якщо на вибраному гексі ховається Вбивця, Діоніс займає його місце. Вбивця зміщується на вільний гекс і стає видимим.</p>
  <p>Раз за бій Діоніс може бонусною дією телепортуватися на видимий вільний гекс у межах 6 гексів. Виберіть підсвічений гекс і підтвердьте повторним натисканням. Крок не витрачає рух, слот Пакту чи основну дію. Його можна застосувати до або після Росту Шипів у той самий хід. Вихід не провокує удару, але поява на гексі під прицілом може викликати постріл.</p>
  <h3>Потойбічний Постріл</h3>
  <p>Дальність променя — 8 гексів. Лук Стрільця б’є до 6 гексів, на 7–8 має перешкоду. Сусідній ворог дає перешкоду для обох атак.</p>
  <p>На ході Діоніса натисніть «Потойбічний Постріл» і виберіть підсвіченого ворога. Золоті гекси показують шлях поштовху вздовж променя. Щоб змінити його, перемістіть Діоніса перед пострілом. Перший кидок витрачає дію. Після влучання киньте шкоду. На два промені є одна спроба поштовху. Ворог автоматично кидає ряткидок Сили проти складності заклять Діоніса. За успіху залишається на місці. Відмова зберігає спробу для другого променя. Упритул до ворога для атаки беремо нижчий із двох d20.</p>
  <p>У меню «Кубики» можна зробити пробний кидок без витрати дії.</p>
  <h3>Клавіатура</h3>
  <p>Стрілки — вибір гекса, F — повернутися до нього. Enter — перегляд маршруту, повторне натискання — підтвердження. 1 та 2 — картки Діоніса й Шипа. I — картка активного героя.</p>`
