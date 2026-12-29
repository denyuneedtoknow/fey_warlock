import { onField } from '../../contracts'
import type { Battle, BlastChoice, Cast, RollSpec, Shot } from '../../contracts'
import { distance, facingToward, pushPlan, visible } from '../board/hex'
import type { RollDie } from '../../contracts'
import { pushThrough } from '../combat/hazards'
import { revealEnemies, seenByHeroes } from '../board/sight'
import { attackDice, attackResult, resolveRoll, validFaces } from '../combat/dice'

export function blastInfo(state: Battle) {
  const { content, units, cast, activeId } = state
  const actor = activeId && units[activeId]
  if (!actor || actor.hp <= 0 || state.victory || state.melee) return
  const profile = content.profiles[actor.profileId]
  const spell = profile.actions?.eldritch_blast
  if (!spell || !profile.spellcasting) return
  const gear = Object.values(profile.inventory.equipped)
  const seal = profile.spellcasting.requiresItem
  const shots = new Map<string, Shot>()
  const blocked =
    seal && !gear.includes(seal)
      ? 'Потрібна Печатка Пакту.'
      : !cast && !actor.actionAvailable
        ? 'Дію витрачено.'
        : undefined
  const beam = cast?.beam ?? 1
  const info = { spell, beam, shots, blocked }
  if (blocked || cast?.pending) return info

  const cells = content.cells,
    from = cells[actor.hex]
  const enemies = Object.values(units).filter((u) => u.side !== actor.side && onField(u))
  const threatened = enemies.some((u) => distance(from, cells[u.hex]) === 1)
  const hidden = new Set(enemies.filter((u) => !seenByHeroes(state, u)).map((u) => u.instanceId))
  const proficiency = profile.proficiencyBonus
  const bonuses = [
    { source: 'Харизма', value: spell.toHit - proficiency },
    { source: 'Майстерність', value: proficiency },
  ]
  for (const id of gear) {
    const item = content.items[id]
    if (item.spellAttackBonus) bonuses.push({ source: item.name, value: item.spellAttackBonus })
  }
  for (const enemy of enemies) {
    if (hidden.has(enemy.instanceId)) continue
    const targetId = enemy.instanceId,
      to = cells[enemy.hex]
    const length = distance(from, to)
    if (length * content.hexSizeFt > spell.rangeFt || !visible(from, to, cells)) continue
    const axis = facingToward(from, to)
    const relative = (axis + 3 - enemy.facing + 6) % 6
    const sector = relative === 3 ? 'rear' : relative === 2 || relative === 4 ? 'side' : 'front'
    const damage: RollSpec = {
      die: 10,
      count: 1,
      mode: 'normal',
      bonuses: [{ source: 'Болісний Постріл', value: Number(spell.damage.split('+')[1]) }],
    }
    if (sector === 'rear' && !cast?.rearHits.includes(targetId))
      damage.bonuses.push({ source: 'Зі спини', value: 2 })
    const limit = (cast?.pushesLeft ?? spell.maxPushesPerCast) > 0 ? spell.pushHexes : 0
    shots.set(targetId, {
      targetId,
      distance: length,
      direction: axis,
      sector,
      targetProne: enemy.prone,
      attack: { ...attackDice(actor, enemy, length, threatened), bonuses },
      damage,
      pushDc: profile.spellcasting.saveDc,
      ...pushPlan(state, enemy, from, limit, hidden),
    })
  }
  return info
}

export function pushSaveSpec(state: Battle, shot: Shot): RollSpec {
  const profile = state.content.profiles[state.units[shot.targetId].profileId]
  const bonuses = [{ source: 'Сила', value: Math.floor((profile.abilities.str - 10) / 2) }]
  if (profile.proficientSaves?.includes('str'))
    bonuses.push({ source: 'Майстерність', value: profile.proficiencyBonus })
  for (const id of Object.values(profile.inventory.equipped)) {
    const item = state.content.items[id]
    if (item.saveBonus) bonuses.push({ source: item.name, value: item.saveBonus })
  }
  return { die: 20, count: 1, mode: 'normal', bonuses }
}

export function damageSpec(shot: Shot, critical: boolean): RollSpec {
  return { ...shot.damage, count: critical ? 2 : 1 }
}

export function blastError(state: Battle, choice: BlastChoice): string | undefined {
  const info = blastInfo(state)
  if (!info) return 'Потойбічний Постріл недоступний.'
  if (info.blocked) return info.blocked
  const pending = state.cast?.pending
  if (choice.step === 'attack') {
    const shot = info.shots.get(choice.targetId)
    if (!shot) return 'Ціль недоступна.'
    if (validFaces(shot.attack, choice.faces)) return
  } else if (choice.step === 'damage' && pending?.step === 'damage') {
    if (validFaces(damageSpec(pending.shot, pending.critical), choice.faces)) return
  } else if (choice.step === 'push' && pending?.step === 'push') {
    if (
      choice.accept === false ||
      (choice.accept === true &&
        Array.isArray(choice.faces) &&
        validFaces(pushSaveSpec(state, pending.shot), choice.faces))
    )
      return
  } else if (choice.step === 'skip' && state.cast && !pending) return
  return 'Недопустима дія або кидок для цього променя.'
}

// Після кожного променя оновлюємо список доступних цілей за новими позиціями та HP.
function finishBeam(state: Battle, cast: Cast): Battle {
  if (!Object.values(state.units).some((u) => u.side === 'enemies' && onField(u)))
    return { ...state, victory: true, cast: undefined, activeId: null }
  const next = { ...state, cast: { ...cast, beam: cast.beam + 1, pending: undefined } }
  const info = blastInfo(next)!
  return next.cast.beam <= info.spell.beams && info.shots.size ? next : { ...state, cast: undefined }
}

export function applyBlast(state: Battle, choice: BlastChoice, die?: RollDie): Battle {
  if (choice.step === 'skip') return { ...state, cast: undefined }
  const info = blastInfo(state)!
  const actor = state.units[state.activeId!]
  const blast = (targetId: string, damage: number) => ({
    kind: 'blast' as const,
    attackerId: actor.instanceId,
    targetId,
    from: actor.hex,
    to: state.units[targetId].hex,
    damage,
  })
  const cast: Cast = state.cast ?? { beam: 1, pushesLeft: info.spell.maxPushesPerCast, rearHits: [] }
  if (choice.step === 'attack') {
    const shot = info.shots.get(choice.targetId)!
    const roll = resolveRoll(shot.attack, choice.faces)
    const hit = attackResult(roll, state.content.profiles[state.units[shot.targetId].profileId].ac)
    const units = {
      ...state.units,
      [actor.instanceId]: { ...actor, actionAvailable: false, facing: shot.direction },
    }
    const next = { ...state, units, lastRoll: { ...roll, hit } }
    revealEnemies(next)
    if (hit === 'miss')
      return finishBeam(
        {
          ...next,
          events: [...state.events, blast(shot.targetId, 0)],
        },
        cast,
      )
    return {
      ...next,
      cast: { ...cast, pending: { step: 'damage', shot, critical: hit === 'critical' } },
    }
  }
  const pending = cast.pending!
  const { shot } = pending
  const target = state.units[shot.targetId]
  if (choice.step === 'damage' && pending.step === 'damage') {
    const lastRoll = resolveRoll(damageSpec(shot, pending.critical), choice.faces)
    const hp = Math.max(0, target.hp - lastRoll.total)
    const next = {
      ...state,
      lastRoll,
      events: [...state.events, blast(shot.targetId, lastRoll.total)],
      units: { ...state.units, [shot.targetId]: { ...target, hp } },
    }
    const updated =
      shot.sector === 'rear' ? { ...cast, rearHits: [...cast.rearHits, shot.targetId] } : cast
    if (hp && shot.push.length) return { ...next, cast: { ...updated, pending: { step: 'push', shot } } }
    return finishBeam(next, updated)
  }
  if (choice.step === 'push' && choice.accept) {
    const roll = resolveRoll(pushSaveSpec(state, shot), choice.faces)
    const save = { targetId: shot.targetId, dc: shot.pushDc, passed: roll.total >= shot.pushDc }
    const next = { ...state, lastRoll: { ...roll, save } }
    if (!save.passed) {
      const pushed = { ...target }
      next.units = { ...state.units, [shot.targetId]: pushed }
      const actual = pushPlan(next, pushed, state.content.cells[actor.hex], shot.push.length).push
      pushThrough(next, pushed, actual, die)
    }
    return finishBeam(next, { ...cast, pushesLeft: cast.pushesLeft - 1 })
  }
  return finishBeam(state, cast)
}
