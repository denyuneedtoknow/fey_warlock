import type { Encounter } from '../content'
import { icon } from '../ui/icons'
import { escape } from '../ui/panels'
import { availableName, changeMap, prepareSave, projectMaps } from './library'

export function libraryPanel(
  dialog: HTMLDialogElement,
  open: (map: Encounter) => void,
  saved: (map: Encounter) => void,
) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!
  let original: Encounter | undefined
  function show(title: string, body: string) {
    dialog.innerHTML = `<div class="caption"><h2 id="ed-library-title">${title}</h2>
      <button type="button" aria-label="Закрити">${icon('cross')}</button></div>
      <div class="body">${body}<p role="alert"></p></div>`
    get('.caption button').onclick = () => dialog.close()
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
  }
  function error(reason: unknown) {
    get('[role=alert]').textContent = reason instanceof Error ? reason.message : String(reason)
  }

  // Не дозволяємо змінити мапу посеред запису файлу.
  async function submit(work: () => Promise<void>) {
    const buttons = [...dialog.querySelectorAll('button')]
    const prevent = (e: Event) => e.preventDefault()
    dialog.addEventListener('cancel', prevent)
    for (const button of buttons) button.disabled = true
    try {
      await work()
    } catch (e) {
      error(e)
    } finally {
      for (const button of buttons) button.disabled = false
      dialog.removeEventListener('cancel', prevent)
    }
  }

  async function save(map: Encounter) {
    const title = 'Зберегти мапу'
    if (import.meta.env.PROD)
      return show(
        title,
        '<p>Для запису в проєкт запустіть редактор через Vite. Тут можна скористатися «Експорт JSON».</p>',
      )
    show(title, '<p>Читаємо файли проєкту…</p>')
    const loading = get('.body')
    try {
      const { maps } = await projectMaps()
      if (!dialog.open || !loading.isConnected) return
      const previous = original?.id === map.id ? original : maps.find((m) => m.id === map.id)
      show(
        title,
        `<form>
        <label>Назва мапи<input name="title" required autocomplete="off"></label>
        <p>${
          map.enemies.length
            ? 'Мапа братиме участь у випадковому виборі разом із «Солоним провулком».'
            : 'Додайте ворогів і збережіть мапу ще раз, щоб вона з’явилася у випадкових боях.'
        }</p>
        <p>${previous ? 'Оновлення замінить content/encounters/' + escape(previous.id) + '.json' : 'Новий JSON з’явиться в content/encounters/'}</p>
        <div class="actions">
          <button class="primary" type="submit">${previous ? 'Оновити' : 'Зберегти'}</button>
          ${previous ? '<button type="submit" value="copy">Зберегти копію</button>' : ''}
        </div></form>`,
      )
      const field = get<HTMLInputElement>('input')
      field.value = previous ? map.name : availableName(maps, map.name)
      field.select()
      get<HTMLFormElement>('form').onsubmit = (e) => {
        e.preventDefault()
        const copy = (e.submitter as HTMLButtonElement)?.value === 'copy'
        void submit(async () => {
          const result = prepareSave(maps, map, field.value, copy)
          const catalog = await changeMap(
            previous && !copy
              ? { action: 'update', map: result, previous }
              : { action: 'create', map: result },
          )
          original = catalog.maps.find((m) => m.id === result.id)
          if (!original) throw Error('Не вдалося підтвердити запис файлу.')
          dialog.close()
          saved(original)
        })
      }
    } catch (reason) {
      if (!dialog.open || !loading.isConnected) return
      show(title, '<p>Чернетку можна зберегти через «Експорт JSON».</p>')
      error(reason)
    }
  }

  async function list() {
    show(
      'Мої мапи',
      `<p>${import.meta.env.PROD ? 'Мапи зі збірки гри. Для запису в проєкт запустіть локальний Vite.' : 'Файли в content/encounters/. Додайте їх до коміту, щоб перенести на інший комп’ютер.'}</p>
      <div class="ed-saved">Читаємо мапи…</div>
      <a class="ed-random" href="./">${icon('dice')}Випадковий бій</a>`,
    )
    const rows = get('.ed-saved')
    get<HTMLAnchorElement>('.ed-random').href = location.pathname.replace(/\/editor\/?$/, '/')
    try {
      const { maps, errors } = await projectMaps()
      if (!rows.isConnected) return
      rows.textContent = maps.length ? '' : 'Збережених мап ще немає.'
      if (errors.length) error(errors.join(' · '))
      for (const map of maps) {
        const row = document.createElement('div')
        row.innerHTML = `<button><strong>${escape(map.name)}</strong>
          <small>${escape(map.id)}.json · ${map.enemies.length ? 'Ворогів ' + map.enemies.length : 'Без ворогів · поза вибором'}</small></button>
          <button aria-label="Видалити мапу «${escape(map.name)}»" title="Видалити">${icon('cross')}</button>`
        row.querySelector('button')!.onclick = () => {
          original = map
          dialog.close()
          open(structuredClone(map))
        }
        const remove = row.querySelector<HTMLButtonElement>('button:last-child')!
        remove.hidden = import.meta.env.PROD
        remove.onclick = () => {
          show(
            'Видалити мапу?',
            `<p>«${escape(map.name)}» зникне з випадкових боїв. Файл content/encounters/${escape(map.id)}.json буде видалено з диска. Поточна чернетка залишиться.</p>
            <div class="actions"><button>Скасувати</button><button>Видалити</button></div>`,
          )
          get('.actions button').onclick = list
          get('.actions button:last-child').onclick = () =>
            submit(async () => {
              await changeMap({ action: 'delete', previous: map })
              if (original?.id === map.id) original = undefined
              await list()
            })
          get('.actions button').focus()
        }
        rows.append(row)
      }
    } catch (reason) {
      rows.textContent = ''
      error(reason)
    }
  }
  return { save, list }
}
