import { onField, type Battle } from '../contracts'
import { distance } from './hex'
import { destinations, type Approach } from './navigation'

export function thugRoute(state: Battle, actorId: string): Approach | undefined {
  const actor = state.units[actorId]
  if (!actor || !onField(actor) || actor.profileId !== 'thug') return
  const targets = state.order.map(({actorId:id})=>state.units[id]).filter(u=>u.side==='heroes' && onField(u))
  const forced = targets.find(u=>u.instanceId===actor.provokedBy)
  const {cells} = state.content
  for (const {hex,path} of destinations(state,actor)) {
    const target = (forced ? [forced] : targets).find(u => distance(cells[hex],cells[u.hex]) === 1)
    if (target) return {targetId:target.instanceId,path}
  }
}
