import { sources, type Encounter } from '../content'
import { icon } from '../ui/icons'
import { escape } from '../ui/panels'
import { deleteMap, savedMaps, saveMap } from './library'

export function libraryPanel(
  dialog: HTMLDialogElement,
  open: (map: Encounter) => void,
  saved: (map: Encounter) => void,
) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!
  function show(title: string, body: string) {
    dialog.innerHTML = `<div class="caption"><h2 id="ed-library-title">${title}</h2>
      <button type="button" aria-label="Закрити">${icon('cross')}</button></div>
      <div class="body">${body}<p role="alert"></p></div>`
    get('.caption button').onclick = () => dialog.close()
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }
  function error(reason: unknown) {
    get('[role=alert]').textContent =
      reason instanceof DOMException
        ? 'Не вдалося скористатися сховищем браузера. Збережіть мапу через «Експорт JSON».'
        : String(reason instanceof Error ? reason.message : reason)
  }
  function save(map: Encounter) {
    try {
      const maps = savedMaps(localStorage)
      const previous = maps.find((m) => m.id === map.id)
      show(
        'Зберегти мапу',
        `<form>
        <label>Назва мапи<input name="title" required autocomplete="off"></label>
        <p>${
          map.enemies.length
            ? 'Мапа братиме участь у випадковому виборі разом із «Солоним провулком».'
            : 'Додайте ворогів і збережіть мапу ще раз, щоб вона з’явилася у випадкових боях.'
        }</p>
        ${previous ? '<p>Оновлення замінить мапу «' + escape(previous.name) + '» у цьому браузері.</p>' : ''}
        <div class="actions">
          <button class="primary" type="submit">${previous ? 'Оновити' : 'Зберегти'}</button>
          ${previous ? '<button type="submit" value="copy">Зберегти копію</button>' : ''}
        </div></form>`,
      )
      const field = get<HTMLInputElement>('input')
      field.value = map.name
      if (!previous) {
        const names = new Set(maps.map((m) => m.name))
        names.add(sources.street_ambush.name)
        for (let i = 2; names.has(field.value); i++) field.value = map.name + ' (' + i + ')'
      }
      field.select()
      get<HTMLFormElement>('form').onsubmit = (e) => {
        e.preventDefault()
        try {
          const result = saveMap(
            localStorage,
            map,
            field.value,
            (e.submitter as HTMLButtonElement)?.value === 'copy',
          )
          dialog.close()
          saved(result)
        } catch (reason) {
          error(reason)
        }
      }
    } catch (reason) {
      show('Зберегти мапу', '')
      error(reason)
    }
  }

  function list() {
    show(
      'Мої мапи',
      `<p>Мапи зберігаються в цьому браузері. Для перенесення на інший пристрій використайте експорт JSON.</p>
      <div class="ed-saved"></div>
      <a class="ed-random" href="./">${icon('dice')}Випадковий бій</a>`,
    )
    try {
      const maps = savedMaps(localStorage)
      if (!maps.length) get('.ed-saved').textContent = 'Збережених мап ще немає.'
      for (const map of maps) {
        const row = document.createElement('div')
        row.innerHTML = `<button><strong>${escape(map.name)}</strong>
          <small>${map.enemies.length ? 'Ворогів ' + map.enemies.length : 'Без ворогів · поза вибором'}</small></button>
          <button aria-label="Видалити мапу «${escape(map.name)}»" title="Видалити">${icon('cross')}</button>`
        row.querySelector('button')!.onclick = () => {
          dialog.close()
          open(map)
        }
        row.querySelector<HTMLButtonElement>('button:last-child')!.onclick = () => {
          show(
            'Видалити мапу?',
            `<p>«${escape(map.name)}» зникне зі списку й випадкових боїв. Поточна чернетка залишиться.</p>
            <div class="actions"><button>Скасувати</button><button>Видалити</button></div>`,
          )
          get('.actions button').onclick = list
          get('.actions button:last-child').onclick = () => {
            try {
              deleteMap(localStorage, map.id)
              list()
            } catch (reason) {
              error(reason)
            }
          }
          get('.actions button').focus()
        }
        get('.ed-saved').append(row)
      }
      get<HTMLAnchorElement>('.ed-random').href = location.pathname.replace(/\/editor\/?$/, '/')
    } catch (reason) {
      error(reason)
    }
  }
  return { save, list }
}
