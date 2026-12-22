import { onField, type Battle, type Hex } from '../../contracts'
import { distance, visible } from '../board/hex'

export function mistyStepInfo(state: Battle) {
  const { activeId, units, content } = state
  const actor = activeId && units[activeId]
  if (!actor || actor.side !== 'heroes' || !onField(actor) || state.victory || state.defeat) return
  const profile = content.profiles[actor.profileId]
  const spell = profile.actions?.misty_step
  if (!spell || !profile.spellcasting) return

  const remaining = spell.usesPerEncounter - (actor.mistyStepsUsed ?? 0)
  const seal = profile.spellcasting.requiresItem
  const gear = Object.values(profile.inventory.equipped)
  let blocked: string | undefined
  if (state.cast || state.melee || state.retreatCheck) blocked = 'Спершу завершіть поточну дію.'
  else if (remaining <= 0) blocked = 'Туманний Крок уже використано в цьому бою.'
  else if (!actor.bonusActionAvailable) blocked = 'Бонусну дію витрачено.'
  else if (seal && !gear.includes(seal)) blocked = 'Потрібна Печатка Пакту.'
  else if (spell.requiresItem && !gear.includes(spell.requiresItem))
    blocked = 'Бракує спорядження для закляття.'

  const targets = new Set<Hex>()
  if (!blocked) {
    const occupied = new Set(
      Object.values(units)
        .filter(onField)
        .map((u) => u.hex),
    )
    const { cells, hexSizeFt } = content
    const from = cells[actor.hex]
    for (const cell of Object.values(cells)) {
      if (cell.blocksMovement || occupied.has(cell.hex)) continue
      if (distance(from, cell) * hexSizeFt <= spell.rangeFt && visible(from, cell, cells))
        targets.add(cell.hex)
    }
  }
  return { spell, remaining, targets, blocked }
}
