import { onField, type Battle, type Hex, type Unit } from '../../contracts'
import { distance, visibleAcross } from './hex'
import { seenByHeroes } from './sight'

type Target = { enemy: string } | { trap: Hex }

// Порядок цілей однаковий під час кидків і повторного застосування команди.
export function scentTargets(state: Battle, actor: Unit): Target[] {
  const { cells, profiles, traps, hexSizeFt } = state.content
  const skill = profiles[actor.profileId].actions?.scent
  if (!skill || !actor.actionAvailable || !onField(actor)) return []
  const from = cells[actor.hex]
  const walls = Object.values(cells).filter(cell => cell.object === 'house')
  const inRange = (hex: Hex) =>
    distance(from, cells[hex]) * hexSizeFt <= skill.rangeFt && visibleAcross(from, cells[hex], walls)
  const targets: Target[] = []
  for (const enemy of Object.values(state.units)) {
    if (enemy.side === 'enemies' && onField(enemy) && !seenByHeroes(state, enemy) && inRange(enemy.hex))
      targets.push({ enemy: enemy.instanceId })
  }
  for (const trap of traps ?? []) {
    if (trap.hasScent && !state.foundTraps?.includes(trap.hex) && inRange(trap.hex))
      targets.push({ trap: trap.hex })
  }
  return targets
}

export function sniff(state: Battle, actor: Unit, faces: number[]) {
  const targets = scentTargets(state, actor)
  actor.actionAvailable = false
  const detected: string[] = []
  targets.forEach((target, i) => {
    if (faces[i] > 90) return
    if ('enemy' in target) {
      state.units[target.enemy].revealed = true
      detected.push(target.enemy)
    } else {
      state.foundTraps = [...(state.foundTraps ?? []), target.trap]
    }
  })
  actor.scentedEnemies = detected
}
