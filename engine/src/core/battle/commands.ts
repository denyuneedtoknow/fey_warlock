import { grow, growthInfo } from '../spells/growth'
import { triggerRage } from '../combat/hazards'
import { onField, type RollDie, type Battle, type Command, type Preview, type Result } from '../../contracts'
import { scentTargets, sniff } from '../board/scent'
import { previewMove } from '../board/heroMovement'
import { direction, facingToward } from '../board/hex'
import { affordablePath } from '../board/navigation'
import { recordEvent, revealEnemies } from '../board/sight'
import { resolveRoll, validFaces } from '../combat/dice'
import { beginStrike, meleeTargets, resolveStrike } from '../combat/melee'
import { cancelWatch } from '../enemies/archer'
import { applyBlast, blastError } from '../spells/blast'
import { applyMistyStep, mistyStepInfo } from '../spells/mistyStep'
import { advance } from './initiative'
import { afterHeroMove, settle, triggerWatch } from './turns'

export function preview(state: Battle, command: Command): Preview {
  if (command.attemptId !== state.attemptId || command.revision !== state.revision) {
    return { ok: false, reason: 'Стан поля змінився. Повтори вибір.' }
  }
  if (state.retreatCheck || command.type === 'retreatRoll') {
    if (
      command.type === 'retreatRoll' &&
      state.retreatCheck?.actorId === command.actorId &&
      Number.isInteger(command.face) &&
      command.face >= 1 &&
      command.face <= 20
    )
      return { ok: true, path: [], costFt: 0 }
    return { ok: false, reason: 'Недопустима перевірка Відступу.' }
  }
  if (command.type === 'meleeRoll') {
    const melee = state.melee
    if (melee && command.actorId === melee.strike.attackerId && validFaces(melee.spec, command.faces))
      return { ok: true, path: [], costFt: 0 }
    return { ok: false, reason: 'Немає такого кидка атаки.' }
  }
  if (state.melee) return { ok: false, reason: 'Завершіть атаку.' }
  const actor = state.units[command.actorId]
  if (!actor || actor.side !== 'heroes' || actor.hp <= 0) {
    return { ok: false, reason: 'Вибери активного героя.' }
  }
  if (state.activeId !== actor.instanceId) {
    return { ok: false, reason: 'Зараз хід іншого героя.' }
  }
  if (command.type === 'blast') {
    const reason = blastError(state, command.choice)
    return reason ? { ok: false, reason } : { ok: true, path: [], costFt: 0 }
  }
  if (state.cast) return { ok: false, reason: 'Завершіть Потойбічний Постріл.' }
  if (command.type === 'growth') {
    const info = growthInfo(state)
    if (!info?.targets.has(command.target))
      return { ok: false, reason: info?.blocked ?? 'Оберіть видимий гекс для Росту Шипів.' }
    return { ok: true, path: [], costFt: 0 }
  }
  if (command.type === 'mistyStep') {
    const step = mistyStepInfo(state)
    if (!step || step.blocked)
      return { ok: false, reason: step?.blocked ?? 'Туманний Крок недоступний.' }
    if (!step.targets.has(command.target))
      return { ok: false, reason: 'Оберіть видимий вільний гекс у межах дальності.' }
    return { ok: true, path: [], costFt: 0 }
  }
  if (command.type === 'bite' || command.type === 'dagger' || command.type === 'distract') {
    const strike = meleeTargets(state, command.type === 'dagger' ? 'dagger' : 'bite').get(command.targetId)
    const profile = state.content.profiles[actor.profileId]
    if (
      !strike ||
      (command.type === 'distract' ? !profile.actions?.distract : !validFaces(strike.attack, command.faces))
    )
      return { ok: false, reason: 'Виберіть видимого сусіднього ворога для цієї дії.' }
    return { ok: true, path: [], costFt: 0 }
  }
  if (command.type === 'scent') {
    if (!actor.actionAvailable || !onField(actor) || !state.content.profiles[actor.profileId].actions?.scent)
      return { ok: false, reason: 'Нюх недоступний.' }
    if (command.faces.length !== scentTargets(state, actor).length ||
        !command.faces.every(face => Number.isInteger(face) && face >= 1 && face <= 100))
      return { ok: false, reason: 'Недопустима перевірка нюху.' }
    return { ok: true, path: [], costFt: 0 }
  }
  if (command.type === 'disengage') {
    return actor.actionAvailable
      ? { ok: true, path: [], costFt: 0 }
      : { ok: false, reason: 'Дію витрачено.' }
  }
  if (command.type === 'endTurn') return { ok: true, path: [], costFt: 0 }
  if (command.type === 'face') {
    const cells = state.content.cells
    if (!Object.hasOwn(cells, command.target) || command.target === actor.hex)
      return { ok: false, reason: 'Вкажіть інший гекс для повороту.' }
    return { ok: true, path: [], costFt: 0 }
  }
  return previewMove(state, actor, command.path)
}

export function apply(state: Battle, command: Command, rollDie?: RollDie): Result {
  const plan = preview(state, command)
  if (!plan.ok) return { ok: false, state, reason: plan.reason }

  const { actorId } = command
  // Не змінюємо попередню ревізію, навіть коли один крок викликає кілька реакцій.
  const next: Battle = {
    ...state,
    revision: state.revision + 1,
    skipped: [],
    events: [],
    lastRoll: undefined,
    units: Object.fromEntries(Object.entries(state.units).map(([id, unit]) => [id, { ...unit }])),
  }
  const actor = next.units[actorId]
  const { cells } = next.content
  switch (command.type) {
    case 'blast': {
      if (command.choice.step === 'attack') cancelWatch(next, next.units[command.choice.targetId])
      const result = applyBlast(next, command.choice, rollDie)
      if (command.choice.step === 'damage')
        triggerRage(result, result.units[state.cast!.pending!.shot.targetId])
      return { ok: true, state: result }
    }
    case 'endTurn':
      actor.disengaged = false
      return { ok: true, state: settle(advance(next), rollDie) }
    case 'face':
      actor.facing = facingToward(cells[actor.hex], cells[command.target])
      revealEnemies(next)
      break
    case 'growth':
      grow(next, actor, command.target)
      break
    case 'mistyStep': {
      const from = actor.hex
      applyMistyStep(next, actor, command.target)
      afterHeroMove(next, actor, from)
      break
    }
    case 'move': {
      // Лише після підтвердження враховуємо прихованого ворога. Якщо перед
      // ним стоїть союзник, зупиняємося на останньому вільному гексі.
      const enemies = Object.values(next.units).filter((u) => u.side === 'enemies' && onField(u))
      const blocked = plan.path.findIndex((hex) => enemies.some((u) => u.hex === hex))
      next.travel = blocked < 0 ? plan.path : affordablePath(next, actor, plan.path.slice(0, blocked))
      if (!next.travel.length)
        return { ok: false, state, reason: 'Шлях перекрито. Перевірте напрямок погляду.' }
      break
    }
    case 'scent':
      sniff(next, actor, command.faces)
      break
    case 'disengage':
      actor.disengaged = true
      actor.actionAvailable = false
      break
    case 'distract': {
      const target = next.units[command.targetId]
      actor.actionAvailable = false
      actor.facing = direction(cells[actor.hex], cells[target.hex])
      target.facing = direction(cells[target.hex], cells[actor.hex])
      revealEnemies(next)
      target.provokedBy = actorId
      if (target.watch && target.watch.targetId !== actorId) cancelWatch(next, target)
      break
    }
    case 'bite':
    case 'dagger':
      beginStrike(next, meleeTargets(next, command.type).get(command.targetId)!)
      resolveStrike(next, command.faces, rollDie)
      break
    case 'retreatRoll': {
      const roll = resolveRoll({ die: 20, count: 1, mode: 'normal', bonuses: [] }, [command.face])
      actor.retreatRolled = true
      actor.disengaged = roll.total >= next.retreatCheck!.successMin
      recordEvent(next, { kind: 'retreat', actorId, roll, success: actor.disengaged })
      next.retreatCheck = undefined
      break
    }
    case 'meleeRoll': {
      const { strike } = state.melee!
      resolveStrike(next, command.faces, rollDie)
      // У засідці кілька стрільців можуть прикривати один прохід.
      if (!next.melee && strike.reaction && strike.ranged && next.activeId === strike.targetId)
        triggerWatch(next, next.units[strike.targetId])
      break
    }
  }
  return { ok: true, state: settle(next, rollDie) }
}
