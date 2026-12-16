// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { card, member, movement } from '../../src/ui/panels'

const game = session(loadContent())
const { participants } = game.view

test('картка героя містить доступні дії й інвентар із профілю', () => {
  const div = document.createElement('div')
  div.innerHTML = card(participants[0], game.view)
  expect(div.textContent).toContain('Удар кинджалом')
  expect(div.textContent).toContain('Зілля Зцілення ×4')
  expect(div.textContent).toContain('Перстень Темного Пакту · +1 до ряткидків')
  expect(div.textContent).not.toContain('Терновий Бар’єр')
})

test('огляд ворога показує лише видимі відомості', () => {
  const div = document.createElement('div')
  div.innerHTML = card(participants[4], game.view)
  expect(div.textContent).toContain('Чайка')
  expect(div.textContent).not.toMatch(/HP|AC|Наплічник/)
})

test('панель героя після руху відображає позицію, здоров’я і залишок кроків', () => {
  game.selectHero('shyp_1')
  game.plan('J5')
  game.confirm()
  const div = document.createElement('div')
  const actor = game.view.active!
  div.innerHTML = member(actor, true) + movement(actor, 5)
  expect(div.querySelector('[aria-pressed="true"]')?.textContent).toContain('J5')
  expect(div.textContent).toContain('22 / 22')
  expect(div.querySelectorAll('.lit')).toHaveLength(1)
  expect(div.querySelectorAll('.meter i')).toHaveLength(8)
})
