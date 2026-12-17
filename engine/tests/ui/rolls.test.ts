// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import type { Hit, Roll } from '../../src/contracts'
import { blastDescription, resultPanel } from '../../src/ui/rolls'
import templates from '../../../content/text/combat.json'

test('результати атаки мають окремі видимі позначки та описи', () => {
  const game = session(loadContent(), (sides) => Math.min(10,sides))
  game.endTurn()
  const shot = game.view.blast!.shots.get('thug_1')!
  const unit = game.view.participants.find((p) => p.instanceId === 'thug_1')!
  const base: Roll = { ...shot.attack, faces: [10], kept: 10, total: 16 }
  const div = document.createElement('div')
  for (const hit of ['hit', 'critical', 'miss'] as Hit[]) {
    const roll = { ...base, hit }
    div.innerHTML = resultPanel(roll, unit, shot, false, true, false)
    const result = div.querySelector('.combat-result')!
    expect(result.classList.contains(hit === 'miss' ? 'failure' : 'success')).toBe(true)
    expect(result.querySelector('.result-icon')?.textContent).toBe(hit === 'miss' ? '×' : '✓')
    expect(result.textContent).toContain(blastDescription(roll))
  }
  const damage = { ...shot.damage, faces: [5], kept: 5, total: 8 }
  div.innerHTML = resultPanel(damage, unit, shot, false, true, false)
  expect(div.querySelector('.event-description')?.textContent).toContain('8 шкоди')
})

test('шаблони короткі й опис шкоди містить її значення', () => {
  for (const variants of Object.values(templates.eldritch_blast)) {
    expect(variants.length).toBeGreaterThan(1)
    for (const text of variants) expect(text.length).toBeLessThanOrEqual(65)
  }
  for (const text of templates.eldritch_blast.damage) expect(text).toContain('{damage}')
})
