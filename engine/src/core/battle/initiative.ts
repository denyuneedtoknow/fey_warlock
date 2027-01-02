import { recordEvent } from '../board/sight'
import { beginSearchTurn } from '../enemies/search'
import { onField } from '../../contracts'
import type { Battle, Content, Initiative } from '../../contracts'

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

// Пропущена активація також поновлює реакцію.
export function advance(state: Battle): Battle {
  const { order, content } = state
  const units = { ...state.units }
  const events = [...state.events]
  const skipped = [...state.skipped]
  let round = state.round
  let index = order.findIndex((entry) => entry.actorId === state.activeId)
  for (let count = 0; count < order.length; count++) {
    if (++index === order.length) {
      index = 0
      round++
    }
    const { actorId } = order[index]
    const unit = units[actorId]
    if (!onField(unit)) continue

    const turnNumber = (unit.turnNumber ?? 0) + 1
    units[actorId] = {
      ...unit,
      turnNumber,
      slotSpentThisTurn: false,
      scentedEnemies: undefined,
      dashed: false,
      movementFt: content.profiles[unit.profileId].speedFt,
      actionAvailable: true,
      bonusActionAvailable: true,
      reactionAvailable: true,
      disengaged: false,
      retreatRolled: false,
    }
    if (unit.side === 'enemies' && !['thug', 'cautious_fighter', 'archer'].includes(unit.profileId)) {
      skipped.push({ actorId, round })
      recordEvent({ ...state, units, events }, { kind: 'skip', actorId, round })
      units[actorId].provokedBy = undefined
      continue
    }
    const pendingOrder = unit.orders?.find((order) => order.turn === turnNumber)
    const next = { ...state, round, activeId: actorId, skipped, units, events, pendingOrder }
    if (state.diagnostics) next.diagnostics = [...state.diagnostics, {
      beforeEvent: events.length, round, actorId, hex: unit.hex, reason: 'turn',
    }]
    if (next.spikes?.casterId === actorId && turnNumber >= next.spikes.expires) next.spikes = undefined
    if (unit.side === 'enemies') beginSearchTurn(next, units[actorId])
    return next
  }
  return { ...state, round, activeId: null, skipped }
}
