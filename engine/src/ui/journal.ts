import type { View } from '../app'
import { icon } from './icons'
import { escape } from './panels'

export function journalPanel(view: View, log: string[]) {
  const finished = view.defeat || view.victory
  return `<section class="journal">
    <div class="journal-tools actions">
      <span>Спроба ${view.attemptId} · Раунд ${view.round}</span>
      <button class="primary" data-click="copyLog">${icon('copy')}<span role="status">Скопіювати</span></button>
    </div>
    <div class="journal-fallback" hidden>
      <p role="status">Браузер не дозволив копіювання. Натисніть ⌘C або Ctrl+C.</p>
      <textarea readonly aria-label="Журнал для копіювання"></textarea>
    </div>
    <div class="journal-entries" tabindex="0" aria-label="Події від найновішої">
      ${log.map((text) => '<p>' + escape(text) + '</p>').join('')}
    </div>
    ${
      finished
        ? `<div class="journal-replay actions">
      <strong>Повторити сутичку?</strong>
      <button data-click="close">Ні</button><button data-click="restart">Так</button>
    </div>`
        : ''
    }
  </section>`
}

export async function copyJournal(dialog: HTMLDialogElement, view: View, log: string[]) {
  const button = dialog.querySelector<HTMLButtonElement>('[data-click="copyLog"]')!
  const status = button.querySelector('span')!
  const fallback = dialog.querySelector<HTMLElement>('.journal-fallback')!
  // На екрані останній запис угорі, у копії читаємо від ініціативи до фіналу.
  const text = [
    `${view.name} · Спроба ${view.attemptId} · Раунд ${view.round}`,
    ...[...log].reverse(),
  ].join('\n')
  try {
    await navigator.clipboard.writeText(text)
    fallback.hidden = true
    status.textContent = 'Скопійовано'
  } catch {
    const field = fallback.querySelector('textarea')!
    field.value = text
    fallback.hidden = false
    field.focus()
    field.select()
    status.textContent = 'Скопіювати'
  }
}
