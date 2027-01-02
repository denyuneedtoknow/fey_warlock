import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { distance, sightObstacle, visibleAcross } from '../board/hex'
import { canSee } from '../board/navigation'

export function growthInfo(state: Battle) {
  const { activeId, content } = state
  const actor = activeId && state.units[activeId]
  if (!actor || !onField(actor) || actor.side !== 'heroes') return
  const profile = content.profiles[actor.profileId]
  const spell = profile.actions?.spike_growth
  if (!spell || !profile.spellcasting) return
  const { pactSlots, requiresItem } = profile.spellcasting
  const slots = pactSlots - (actor.slotsUsed ?? 0)
  const targets = new Map<Hex, Hex[]>()
  let blocked: string | undefined
  if (state.cast || state.melee || state.retreatCheck) blocked = 'Спершу завершіть поточну дію.'
  else if (!actor.actionAvailable) blocked = 'Дію витрачено.'
  else if (actor.slotSpentThisTurn) blocked = 'Цього ходу вже витрачено слот Пакту.'
  else if (slots < spell.slotCost) blocked = 'Бракує слотів Пакту.'
  else if (requiresItem && !Object.values(profile.inventory.equipped).includes(requiresItem))
    blocked = 'Потрібна Печатка Пакту.'
  if (!blocked) {
    const from = content.cells[actor.hex]
    const cells = Object.values(content.cells)
    const obstacles = cells.filter(sightObstacle)
    const ground = cells.filter(cell => !cell.blocksMovement)
    for (const center of ground) {
      if (distance(from, center) * content.hexSizeFt > spell.rangeFt || !visibleAcross(from, center, obstacles)) continue
      targets.set(center.hex, ground.filter(cell => distance(center, cell) <= spell.radiusHexes).map(cell => cell.hex))
    }
  }
  return { targets, slots, blocked }
}

export function grow(state: Battle, actor: Unit, center: Hex) {
  const spell = state.content.profiles[actor.profileId].actions!.spike_growth!
  const hexes = growthInfo(state)!.targets.get(center)!
  const awareness: NonNullable<Battle['spikes']>['awareness'] = {}
  for (const enemy of Object.values(state.units)) {
    if (enemy.side !== 'enemies' || !onField(enemy)) continue
    awareness[enemy.instanceId] = hexes.some(hex => canSee(state, enemy.hex, hex)) ? 'known' : 'unknown'
  }
  state.spikes = { center, hexes, casterId: actor.instanceId, expires: (actor.turnNumber ?? 0) + spell.enemyPhases, awareness }
  actor.actionAvailable = false
  actor.slotSpentThisTurn = true
  actor.slotsUsed = (actor.slotsUsed ?? 0) + spell.slotCost
}
