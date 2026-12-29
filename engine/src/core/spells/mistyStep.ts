import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { distance, visible } from '../board/hex'
import { recordEvent, relocate, seenByHeroes, visibleEnemyIds } from '../board/sight'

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
  else if (actor.grewSpikes) blocked = 'Цього ходу вже застосовано Ріст Шипів.'
  else if (remaining <= 0) blocked = 'Туманний Крок уже використано в цьому бою.'
  else if (!actor.bonusActionAvailable) blocked = 'Бонусну дію витрачено.'
  else if (seal && !gear.includes(seal)) blocked = 'Потрібна Печатка Пакту.'
  else if (spell.requiresItem && !gear.includes(spell.requiresItem))
    blocked = 'Бракує спорядження для закляття.'

  const targets = new Set<Hex>()
  if (!blocked) {
    const occupied = new Set(
      Object.values(units)
        .filter((u) => u.side === 'heroes' ? onField(u) : seenByHeroes(state, u))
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

// Перевіряємо справжню зайнятість тільки після підтвердження. Стартовий
// гекс Діоніса теж звільняється, тому місце є навіть у тісному проході.
function displaceHiddenEnemy(state: Battle, actor: Unit, target: Hex) {
  const units = Object.values(state.units).filter(onField)
  const enemy = units.find((u) => u.hex === target)
  if (!enemy) return

  const { cells } = state.content
  const landing = cells[target]
  const origin = cells[actor.hex]
  const occupied = new Set(units.map((u) => u.hex))
  let best = origin
  for (const cell of Object.values(cells)) {
    if (cell.blocksMovement || occupied.has(cell.hex)) continue
    const gap = distance(landing, cell) - distance(landing, best)
    // За рівної відстані зміщуємо далі від початкової позиції Діоніса.
    if (gap > 0 || (gap === 0 && distance(origin, cell) <= distance(origin, best))) continue
    if (visible(landing, cell, cells)) best = cell
  }
  enemy.revealed = true
  relocate(state, enemy, best.hex)
  return { actorId: enemy.instanceId, to: best.hex }
}

export function applyMistyStep(state: Battle, actor: Unit, target: Hex) {
  const from = actor.hex
  const before = visibleEnemyIds(state)
  const displaced = displaceHiddenEnemy(state, actor, target)
  actor.bonusActionAvailable = false
  actor.mistyStepsUsed = (actor.mistyStepsUsed ?? 0) + 1
  const after = relocate(state, actor, target)
  recordEvent(state, {
    kind: 'mistyStep', actorId: actor.instanceId, from, to: target,
    sight: [before, after], displaced,
  })
}
