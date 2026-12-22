import type { Hit, Roll, RollMode, RollSpec, Unit } from '../../contracts'
import { dice } from '../../contracts'

export function rollMode(advantage: boolean, disadvantage: boolean): RollMode {
  if (advantage === disadvantage) return 'normal'
  return advantage ? 'advantage' : 'disadvantage'
}

export function attackDice(actor: Unit, target: Unit, steps: number, penalty = false) {
  const mode = rollMode(
    !!target.prone && steps === 1,
    penalty || !!actor.prone || (!!target.prone && steps > 1),
  )
  return { die: 20 as const, count: mode === 'normal' ? 1 : 2, mode }
}

export function validFaces(spec: RollSpec, faces: readonly number[]) {
  return (
    Array.isArray(faces) &&
    dice.includes(spec.die) &&
    Number.isInteger(spec.count) &&
    spec.count > 0 &&
    (spec.mode === 'normal' || (spec.die === 20 && spec.count === 2)) &&
    faces.length === spec.count &&
    Array.from(faces).every((n) => Number.isInteger(n) && n > 0 && n <= spec.die)
  )
}

export function resolveRoll(spec: RollSpec, faces: readonly number[]): Roll {
  if (!validFaces(spec, faces)) throw new Error('Недопустимий кидок кубиків.')
  const kept =
    spec.mode === 'advantage'
      ? Math.max(...faces)
      : spec.mode === 'disadvantage'
        ? Math.min(...faces)
        : faces.reduce((a, b) => a + b, 0)
  return {
    ...spec,
    faces: [...faces],
    kept,
    total: spec.bonuses.reduce((sum, b) => sum + b.value, kept),
  }
}

export function attackResult(roll: Roll, ac: number): Hit {
  if (roll.kept === 20) return 'critical'
  if (roll.kept === 1 || roll.total < ac) return 'miss'
  return 'hit'
}
