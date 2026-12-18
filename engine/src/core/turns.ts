import { assassinRoute, atEdge, escapePath, fleeing } from './assassin'
import { affordablePath } from './navigation'
import {
  archerRoute,
  archerTarget,
  cancelWatch,
  observeStep,
  threatened,
  watchingArcher,
} from './archer'
import { onField, type Battle, type Hex, type Unit } from '../contracts'
import { direction, distance } from './hex'
import { advance } from './initiative'
import { beginStrike, strikeInfo } from './melee'
import { opportunityAttackers } from './opportunity'
import { thugRoute } from './thug'

function prepareEnemy(state: Battle, actor: Unit) {
  if (fleeing(state, actor)) {
    state.travel = affordablePath(state, actor, escapePath(state, actor))
    return
  }
  const route =
    actor.profileId === 'archer'
      ? archerRoute(state, actor)
      : actor.profileId === 'cautious_fighter'
        ? assassinRoute(state, actor)
        : thugRoute(state, actor.instanceId)
  if (!route) return
  const { hexSizeFt, profiles } = state.content
  const dash = profiles[actor.profileId].features?.dash
  if (
    dash &&
    ((dash.useOnOpening && state.round === 1) || route.path.length * hexSizeFt > actor.movementFt)
  ) {
    actor.movementFt *= dash.movementMultiplier
  }
  state.enemyTarget = route.targetId
  state.travel = affordablePath(state, actor, route.path)
}

// Зір і «Насторожі» перевіряємо на фактичному гексі появи, зокрема після телепортації.
export function afterHeroMove(state: Battle, actor: Unit, previous: Hex) {
  observeStep(state, actor, previous)
  const watcher = watchingArcher(state, actor)
  const shot = watcher && strikeInfo(state, watcher.instanceId, actor.instanceId, true, { ranged: true })
  if (shot) beginStrike(state, shot)
}

// Маршрут зберігається до кидка реакції. Після промаху чи несмертельного
// удару перевіряємо той самий вихід для решти учасників у порядку ініціативи.
function walk(state: Battle, actor: Unit) {
  const { cells, hexSizeFt, profiles } = state.content
  const from = actor.hex
  const path: string[] = []
  const dash = actor.movementFt > profiles[actor.profileId].speedFt
  const route = state.travel!
  for (const hex of route) {
    const retreat = profiles[actor.profileId].features?.retreat
    if (
      retreat?.mode === 'check' &&
      retreat.successMin &&
      !actor.retreatRolled &&
      Object.values(state.units).some(
        (u) =>
          u.side !== actor.side &&
          onField(u) &&
          distance(cells[actor.hex], cells[u.hex]) === 1 &&
          distance(cells[hex], cells[u.hex]) > 1,
      )
    ) {
      state.retreatCheck = { actorId: actor.instanceId, successMin: retreat.successMin }
      break
    }
    const attackers = opportunityAttackers(state, actor.instanceId, actor.hex, hex)
    for (const id of attackers) {
      const strike = strikeInfo(state, id, actor.instanceId, true)
      if (strike) {
        beginStrike(state, strike)
        break
      }
    }
    if (state.melee) break
    const previous = actor.hex
    cancelWatch(state, actor)
    if (!path.length) state.events.push({ kind: 'move', actorId: actor.instanceId, path, from, dash })
    actor.facing = direction(cells[actor.hex], cells[hex])
    actor.hex = hex
    actor.movementFt -= hexSizeFt
    path.push(hex)
    // Під час пошуку ціль може з’явитися раніше за останній відомий гекс.
    if (
      actor.profileId === 'archer' &&
      archerTarget(state, actor) &&
      !threatened(state, actor) &&
      !Object.values(state.units).some((u) => u !== actor && onField(u) && u.hex === hex)
    ) {
      state.travel = undefined
      return
    }
    if (actor.side === 'heroes') {
      afterHeroMove(state, actor, previous)
      if (state.melee) break
    }
  }
  state.travel = path.length < route.length ? route.slice(path.length) : undefined
}

// Правила ведуть бій до наступного вибору героя або запиту кидка.
// Джерело випадковості й рішення, хто кидає, залишаються в app.
export function settle(state: Battle): Battle {
  while (state.activeId && !state.melee && !state.retreatCheck) {
    const actor = state.units[state.activeId]
    if (onField(actor) && actor.side === 'enemies' && actor.actionAvailable && !state.enemyTarget)
      prepareEnemy(state, actor)
    if (state.travel) walk(state, actor)
    if (state.melee || state.retreatCheck) return state
    if (actor.hp && actor.side === 'heroes') return state
    if (fleeing(state, actor)) {
      if (atEdge(state, actor.hex)) {
        actor.escaped = true
        actor.reactionAvailable = false
        actor.actionAvailable = false
        state.events.push({ kind: 'escape', actorId: actor.instanceId, hex: actor.hex })
        if (!Object.values(state.units).some((u) => u.side === 'enemies' && onField(u))) {
          state.victory = true
          state.activeId = null
          return state
        }
      } else if (!state.events.some((e) => e.kind === 'move' && e.actorId === actor.instanceId)) {
        state.events.push({ kind: 'wait', actorId: actor.instanceId, round: state.round })
      }
    } else if (onField(actor) && actor.actionAvailable && actor.side === 'enemies') {
      const archer = actor.profileId === 'archer'
      const targetId = archer ? archerTarget(state, actor)?.instanceId : state.enemyTarget
      const strike =
        targetId &&
        (strikeInfo(state, actor.instanceId, targetId, false) ??
          (archer && strikeInfo(state, actor.instanceId, targetId, false, { ranged: true })))
      if (strike) {
        beginStrike(state, strike)
        return state
      }
      state.events.push({ kind: 'wait', actorId: actor.instanceId, round: state.round })
    }
    state.enemyTarget = undefined
    actor.provokedBy = undefined
    actor.disengaged = false
    if (actor.rageTurns) actor.rageTurns--
    state = advance(state)
  }
  return state
}
