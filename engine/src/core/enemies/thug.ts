import { onField, type Battle } from '../../contracts'
import { distance } from '../board/hex'
import { canSee, destinations } from '../board/navigation'
import type { Approach } from './targets'

export function thugRoute(state: Battle, actorId: string): Approach | undefined {
  const actor = state.units[actorId]
  if (!actor || !onField(actor) || actor.profileId !== 'thug') return
  const targets = state.order
    .map(({ actorId: id }) => state.units[id])
    .filter((u) => u.side === 'heroes' && onField(u))
  const forced = targets.find((u) => u.instanceId === actor.provokedBy)
  const visible = (forced ? [forced] : targets).filter((u) => canSee(state, actor.hex, u.hex))
  if (!visible.length) return
  const { cells } = state.content
  for (const { hex, path } of destinations(state, actor)) {
    const target = visible.find((u) => distance(cells[hex], cells[u.hex]) === 1)
    if (target) return { targetId: target.instanceId, path }
  }
}
