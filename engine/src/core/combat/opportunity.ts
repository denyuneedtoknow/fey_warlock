import { onField } from '../../contracts'
import type { Battle, Hex } from '../../contracts'
import { distance, visible } from '../board/hex'
import { meleeWeapon } from './melee'

// Атака виникає перед виходом із досяжності. Окремі кроки маршруту
// перевіряються незалежно, зокрема коли персонаж проходить гекс транзитом.
export function opportunityAttackers(state: Battle, actorId: string, from: Hex, to: Hex): string[] {
  const actor = state.units[actorId]
  const { cells } = state.content
  if (!actor || actor.disengaged || !onField(actor) || state.content.profiles[actor.profileId].features?.retreat?.mode === 'automatic' || !cells[from] || !cells[to]) return []
  return state.order
    .map(({ actorId: id }) => state.units[id])
    .filter(
      (unit) =>
        unit &&
        onField(unit) &&
        unit.reactionAvailable &&
        meleeWeapon(state.content.profiles[unit.profileId]) &&
        (!unit.provokedBy || unit.provokedBy === actorId || !state.units[unit.provokedBy]?.hp) &&
        unit.side !== actor.side &&
        distance(cells[unit.hex], cells[from]) === 1 &&
        distance(cells[unit.hex], cells[to]) > 1 &&
        visible(cells[unit.hex], cells[from], cells),
    )
    .map((unit) => unit.instanceId)
}
