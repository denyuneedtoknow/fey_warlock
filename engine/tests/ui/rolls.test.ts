// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import type { CombatEvent, Hit, Roll } from '../../src/contracts'
import { blastDescription, defeatedDescription, meleeDescription, resultPanel } from '../../src/ui/rolls'
import templates from '../../../content/text/combat.json'

test('результати атаки мають окремі видимі позначки та описи', () => {
  const game = session(loadContent(), (sides) => Math.min(10, sides))
  game.endTurn()
  const shot = game.view.blast!.shots.get('thug_1')!
  const unit = game.view.participants.find((p) => p.instanceId === 'thug_1')!
  const base: Roll = { ...shot.attack, faces: [10], kept: 10, total: 16 }
  const div = document.createElement('div')
  for (const hit of ['hit', 'critical', 'miss'] as Hit[]) {
    const roll = { ...base, hit }
    div.innerHTML = resultPanel(roll, unit, shot, false, true)
    const result = div.querySelector('.combat-result')!
    expect(result.classList.contains(hit === 'miss' ? 'failure' : 'success')).toBe(true)
    expect(result.querySelector('.result-icon')?.textContent).toBe(hit === 'miss' ? '×' : '✓')
    expect(result.textContent).toContain(blastDescription(roll))
  }
  const damage = { ...shot.damage, faces: [5], kept: 5, total: 8 }
  div.innerHTML = resultPanel(damage, unit, shot, false, true)
  expect(div.querySelector('.event-description')?.textContent).toContain('8 шкоди')
})

test('шаблони короткі й опис шкоди містить її значення', () => {
  for (const variants of Object.values(templates.eldritch_blast)) {
    expect(variants.length).toBeGreaterThan(1)
    for (const text of variants) expect(text.length).toBeLessThanOrEqual(65)
  }
  for (const text of templates.eldritch_blast.damage) expect(text).toContain('{damage}')
})


test('описи зброї ворогів відповідають результату атаки та підставляють шкоду', () => {
  const types = [
    ['thug', false, templates.club],
    ['cautious_fighter', false, templates.saber],
    ['archer', true, templates.bow],
    ['archer', false, templates.enemy_dagger],
  ] as const
  for (const [profile, ranged, variants] of types) {
    for (const result of ['hit', 'miss', 'critical', 'damage'] as const) {
      const event = {
        kind: 'strike', hp: 10,
        melee: { step: result === 'damage' ? 'damage' : 'attack', strike: { ranged } },
        roll: { kept: 1, total: 7, hit: result === 'damage' ? undefined : result },
      } as unknown as Extract<CombatEvent, { kind: 'strike' }>
      expect(meleeDescription(event, false, profile)).toBe(variants[result][0].replace('{damage}', '7'))
      for (const text of variants[result]) {
        expect(text.length).toBeLessThanOrEqual(65)
        if (result === 'damage') expect(text).toContain('{damage}')
      }
    }
  }
})


test('описи вибуття різняться та вказують нуль здоров’я', () => {
  const roll = { die: 4, count: 2, mode: 'normal', bonuses: [], faces: [1, 1], kept: 2, total: 2 } as Roll
  const descriptions = [1, 2, 3].map(kept => defeatedDescription({ ...roll, kept }))
  expect(new Set(descriptions).size).toBe(3)
  for (const description of descriptions) expect(description).toContain('0 HP')
})
