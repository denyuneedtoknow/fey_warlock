import { onField, type Battle, type Hex, type Profile, type Unit } from '../../contracts'

export type Approach = { targetId: string; path: Hex[] }

export function heroes(state: Battle, actor: Unit) {
  const alive = Object.values(state.units).filter((u) => u.side === 'heroes' && onField(u))
  const forced = alive.find((u) => u.instanceId === actor.provokedBy)
  if (forced) return [forced]
  return alive.sort(
    (a, b) =>
      Number(b.instanceId === actor.preferredTargetId) - Number(a.instanceId === actor.preferredTargetId),
  )
}

export function rangedWeapon(profile: Profile) {
  return profile.attacks?.find(
    (weapon) =>
      weapon.kind === 'ranged' &&
      (!weapon.requiresItem || Object.values(profile.inventory.equipped).includes(weapon.requiresItem)),
  )
}
