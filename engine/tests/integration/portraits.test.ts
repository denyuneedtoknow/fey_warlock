import { expect, test, vi } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'

test('портрет задається окремо для кожного ворога і зберігається впродовж бою', () => {
  const content = loadContent()
  content.spawns = content.spawns.map((unit) =>
    unit.profileId === 'thug' ? { ...unit, portraitId: 'thug_orc' } : unit)
  const random = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((array) => {
    ;(array as Uint32Array)[0] = 1
    return array
  })
  try {
    const game = session(content, () => 10, { waitForStart: true })
    const enemies = game.view.participants.filter((unit) => unit.side === 'enemies')
    expect(enemies.map((unit) => unit.portraitId)).toEqual(['thug_orc', 'assassin_dwarf', 'archer_elf'])
    expect(game.view.participants.filter((unit) => unit.side === 'enemies').map((u) => u.portraitId))
      .toEqual(enemies.map((unit) => unit.portraitId))
  } finally {
    random.mockRestore()
  }
})
