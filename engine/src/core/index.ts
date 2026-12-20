import { onField } from '../contracts'
import { beginStrike, biteTargets, resolveStrike, triggerRage } from './melee'
import { relocate } from './sight'
import { mistyStepInfo } from './mistyStep'
import { afterHeroMove, settle, triggerWatch } from './turns'
import { cancelWatch } from './archer'
import { resolveRoll, validFaces } from './dice'
import { applyBlast, blastError } from './blast'
import type { Battle, Cell, Command, Content, Hex, Preview, Result, Unit } from '../contracts'
import { direction, neighbors, facingToward } from './hex'
import { advance, initiative } from './initiative'

export function createBattle(content: Content, rolls: readonly number[], attemptId = 1): Battle {
  return startBattle(prepareBattle(content, rolls, attemptId))
}

export function startBattle(prepared: Battle): Battle {
  return settle(advance(prepared))
}

// Чергу вже визначено, проте всі учасники ще на стартових позиціях.
export function prepareBattle(content: Content, rolls: readonly number[], attemptId = 1): Battle {
  const units: Record<string, Unit> = {}
  for (const spawn of content.spawns) {
    const profile = content.profiles[spawn.profileId]
    units[spawn.instanceId] = {
      ...spawn,
      hp: profile.maxHp,
      movementFt: profile.speedFt,
      actionAvailable: true,
      bonusActionAvailable: true,
      reactionAvailable: true,
    }
  }
  return {
    events: [],
    content,
    units,
    attemptId,
    revision: 0,
    activeId: null,
    round: 1,
    order: initiative(content, rolls),
    skipped: [],
  }
}

function occupancy(state: Battle) {
  return new Map(
    Object.values(state.units)
      .filter(onField)
      .map((unit) => [unit.hex, unit]),
  )
}

function blocked(cell: Cell, actor: Unit, occupant?: Unit): string | undefined {
  if (cell.terrain !== '.') return 'Шлях перекрито перешкодою.'
  if (occupant && occupant.side !== actor.side) return 'Шлях перекрито ворогом.'
}

export function reachable(state: Battle): Map<Hex, Hex[]> {
  const paths = new Map<Hex, Hex[]>()
  if (!state.activeId || state.cast || state.melee) return paths
  const actor = state.units[state.activeId]
  if (!actor || actor.side !== 'heroes' || actor.hp <= 0) return paths

  const { cells, hexSizeFt } = state.content
  const occupied = occupancy(state)
  const seen = new Set([actor.hex])
  // Для героїв кожен крок має однакову ціну. FIFO обробляє позиції
  // у порядку зростання вартості, включно з проходом крізь союзника.
  const queue: { cell: Cell; path: Hex[] }[] = [{ cell: cells[actor.hex], path: [] }]
  for (const { cell, path } of queue) {
    if ((path.length + 1) * hexSizeFt > actor.movementFt) break
    for (const next of neighbors(cell, cells)) {
      const occupant = occupied.get(next.hex)
      if (seen.has(next.hex) || blocked(next, actor, occupant)) continue
      seen.add(next.hex)
      const route = [...path, next.hex]
      queue.push({ cell: next, path: route })
      if (!occupant) paths.set(next.hex, route)
    }
  }
  return paths
}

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
  if (command.type === 'mistyStep') {
    const step = mistyStepInfo(state)
    if (!step || step.blocked)
      return { ok: false, reason: step?.blocked ?? 'Туманний Крок недоступний.' }
    if (!step.targets.has(command.target))
      return { ok: false, reason: 'Оберіть видимий вільний гекс у межах дальності.' }
    return { ok: true, path: [], costFt: 0 }
  }
  if (command.type === 'bite' || command.type === 'distract') {
    const strike = biteTargets(state).get(command.targetId)
    const profile = state.content.profiles[actor.profileId]
    if (
      !strike ||
      (command.type === 'bite' ? !validFaces(strike.attack, command.faces) : !profile.actions?.distract)
    )
      return { ok: false, reason: 'Виберіть сусіднього ворога для дії Шипа.' }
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
  const { path } = command
  if (!Array.isArray(path) || !path.length) {
    return { ok: false, reason: 'Вибери гекс призначення.' }
  }
  const { cells, hexSizeFt } = state.content
  const costFt = path.length * hexSizeFt
  if (costFt > actor.movementFt) return { ok: false, reason: 'Бракує руху.' }

  const occupied = occupancy(state)
  const visited = new Set([actor.hex])
  let previous = cells[actor.hex]
  for (const hex of path) {
    if (typeof hex !== 'string' || !Object.hasOwn(cells, hex)) {
      return { ok: false, reason: 'Шлях виходить за межі поля.' }
    }
    if (visited.has(hex)) return { ok: false, reason: 'Шлях повторно проходить той самий гекс.' }
    const next = cells[hex]
    if (direction(previous, next) === -1)
      return { ok: false, reason: 'Можна ступити лише на сусідній гекс.' }
    const reason = blocked(next, actor, occupied.get(hex))
    if (reason) return { ok: false, reason }
    visited.add(hex)
    previous = next
  }
  if (occupied.has(previous.hex)) {
    return { ok: false, reason: 'Завершити рух на гексі союзника не можна.' }
  }
  return { ok: true, path: [...path], costFt }
}

export function apply(state: Battle, command: Command): Result {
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
      const result = applyBlast(next, command.choice)
      if (command.choice.step === 'damage')
        triggerRage(result, result.units[state.cast!.pending!.shot.targetId])
      return { ok: true, state: result }
    }
    case 'endTurn':
      actor.disengaged = false
      return { ok: true, state: settle(advance(next)) }
    case 'face':
      actor.facing = facingToward(cells[actor.hex], cells[command.target])
      break
    case 'mistyStep': {
      const from = actor.hex
      actor.bonusActionAvailable = false
      actor.mistyStepsUsed = (actor.mistyStepsUsed ?? 0) + 1
      relocate(next, actor, command.target)
      next.events.push({ kind: 'mistyStep', actorId, from, to: actor.hex })
      afterHeroMove(next, actor, from)
      break
    }
    case 'move':
      next.travel = plan.path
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
      target.provokedBy = actorId
      if (target.watch && target.watch.targetId !== actorId) cancelWatch(next, target)
      break
    }
    case 'bite':
      beginStrike(next, biteTargets(next).get(command.targetId)!)
      resolveStrike(next, command.faces)
      break
    case 'retreatRoll': {
      const roll = resolveRoll({ die: 20, count: 1, mode: 'normal', bonuses: [] }, [command.face])
      actor.retreatRolled = true
      actor.disengaged = roll.total >= next.retreatCheck!.successMin
      next.events.push({ kind: 'retreat', actorId, roll, success: actor.disengaged })
      next.retreatCheck = undefined
      break
    }
    case 'meleeRoll': {
      const { strike } = state.melee!
      resolveStrike(next, command.faces)
      // У засідці кілька стрільців можуть прикривати один прохід.
      if (!next.melee && strike.reaction && strike.ranged && next.activeId === strike.targetId)
        triggerWatch(next, next.units[strike.targetId])
      break
    }
  }
  return { ok: true, state: settle(next) }
}
