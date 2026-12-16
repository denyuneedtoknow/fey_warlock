import type { Battle, Content, Initiative } from '../contracts'

export function initiative(content: Content, rolls: readonly number[]): Initiative[] {
  if (rolls.length !== content.spawns.length) throw new Error('Потрібен один кидок на кожного учасника.')
  return content.spawns
    .map(({ instanceId, profileId }, i) => {
      const roll = rolls[i]
      if (!Number.isInteger(roll) || roll < 1 || roll > 20)
        throw new Error('Результат d20 має бути від 1 до 20.')
      const dexterity = content.profiles[profileId].abilities.dex
      const modifier = Math.floor((dexterity - 10) / 2)
      return { actorId: instanceId, roll, modifier, total: roll + modifier, dexterity }
    })
    .sort((a, b) => b.total - a.total || b.dexterity - a.dexterity)
}

// Поки немає ворожих дій, фіксуємо кожен пропуск і передаємо керування наступному герою.
export function advance(state: Battle): Battle {
  const { units, order, content } = state
  const skipped: Battle['skipped'] = []
  let round = state.round
  let index = order.findIndex((entry) => entry.actorId === state.activeId)
  for (let count = 0; count < order.length; count++) {
    if (++index === order.length) {
      index = 0
      round++
    }
    const { actorId } = order[index]
    const unit = units[actorId]
    if (unit.hp <= 0) continue
    if (unit.side === 'enemies') {
      skipped.push({ actorId, round })
      continue
    }
    const fresh = {
      ...unit,
      movementFt: content.profiles[unit.profileId].speedFt,
      actionAvailable: true,
    }
    return { ...state, round, activeId: actorId, skipped, units: { ...units, [actorId]: fresh } }
  }
  return { ...state, round, activeId: null, skipped }
}
