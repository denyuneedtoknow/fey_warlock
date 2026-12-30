// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { card, member, movement } from '../../src/ui/panels'
import { paintedPortraits } from '../../src/ui/portraits'

const game = session(loadContent(), () => 10)
const { participants } = game.view

test('усі учасники засідки мають власні мальовані портрети без літер у панелі й картках', () => {
  const div = document.createElement('div')
  for (const unit of participants) {
    for (const html of [member(unit, false), card(unit, game.view)]) {
      div.innerHTML = html
      const image = div.querySelector<HTMLImageElement>('.portrait img')!
      expect(image.className).toBe('painted')
      expect(div.querySelector('.portrait b')).toBeNull()
      expect(image.getAttribute('src')).toBe(paintedPortraits.get(unit.portraitId ?? unit.profileId)?.src)
    }
  }
})

test('картка героя містить доступні дії й інвентар із профілю', () => {
  const div = document.createElement('div')
  div.innerHTML = card(participants[0], game.view)
  expect(div.textContent).toContain('Удар кинджалом')
  const bag = Array.from(div.querySelectorAll('h3')).find((h) => h.textContent === 'Наплічник')!
  expect(Array.from(bag.nextElementSibling!.children, (li) => li.textContent)).toEqual([
    'Срібний Кинджал',
    'Посох Тіньового Владики (пошкоджений)',
    'Зілля Зцілення ×4',
  ])
  expect(div.textContent).toContain('Перстень Темного Пакту · +1 до ряткидків')
  expect(div.textContent).not.toContain('Терновий Бар’єр')
})

test('огляд ворога показує лише видимі відомості', () => {
  const div = document.createElement('div')
  for (const [i, expected] of [['Довбня'], ['Шабля'], ['Лук', 'Кинджал']].entries()) {
    div.innerHTML = card(participants[2 + i], game.view)
    expect(Array.from(div.querySelectorAll('li'), (li) => li.textContent)).toEqual(expected)
    expect(div.textContent).not.toMatch(/HP|AC|Наплічник|Гуркіт|Хвиля|Ікло|Чайка/)
  }
})

test('панель героя після руху відображає позицію, здоров’я і залишок кроків', () => {
  game.plan('J5')
  game.confirm()
  const div = document.createElement('div')
  const actor = game.view.active!
  div.innerHTML = member(actor, true) + movement(actor, 5)
  expect(div.querySelector('[aria-current="true"]')?.textContent).toContain('J5')
  expect(div.textContent).toContain('22 / 22')
  expect(div.querySelectorAll('.lit')).toHaveLength(1)
  expect(div.querySelectorAll('.meter i')).toHaveLength(8)
})

test('за відсутності видимої назви власне ім’я предмета залишається прихованим', () => {
  const data = loadContent()
  delete data.items.saber.visibleName
  const { view } = session(data, () => 10)
  const html = card(view.participants[3], view)
  expect(html).toContain('Невідомий предмет')
  expect(html).not.toContain('Шабля')
})
