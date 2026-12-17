import { assassinRoute, atEdge, escapePath, fleeing } from './assassin'
import {affordablePath,canSee} from './navigation'
import { onField, type Battle, type Unit } from '../contracts'
import { direction } from './hex'
import { advance } from './initiative'
import { beginStrike, strikeInfo } from './melee'
import { opportunityAttackers } from './opportunity'
import { thugRoute } from './thug'

function prepareEnemy(state: Battle, actor: Unit) {
  if (fleeing(state,actor)) {
    state.travel = affordablePath(state,actor,escapePath(state,actor))
    return
  }
  const route = actor.profileId === 'cautious_fighter' ? assassinRoute(state,actor) : thugRoute(state, actor.instanceId)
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
  state.travel = affordablePath(state,actor,route.path)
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
    const attackers = opportunityAttackers(state, actor.instanceId, actor.hex, hex)
    for (const id of attackers) {
      const strike = strikeInfo(state, id, actor.instanceId, true)
      if (strike) {
        beginStrike(state, strike)
        break
      }
    }
    if (state.melee) break
    if (actor.side === 'heroes') {
      for (const enemy of Object.values(state.units)) {
        if (enemy.profileId === 'cautious_fighter' && onField(enemy) &&
          canSee(state,enemy.hex,actor.hex) && !canSee(state,enemy.hex,hex)) {
          enemy.lastSeen = {...enemy.lastSeen,[actor.instanceId]:actor.hex}
        }
      }
    }
    actor.facing = direction(cells[actor.hex], cells[hex])
    actor.hex = hex
    actor.movementFt -= hexSizeFt
    path.push(hex)
  }
  if (path.length) state.events.push({ kind: 'move', actorId: actor.instanceId, path, from, dash })
  state.travel = path.length < route.length ? route.slice(path.length) : undefined
}

// Правила ведуть бій до наступного вибору героя або запиту кидка.
// Джерело випадковості й рішення, хто кидає, залишаються в app.
export function settle(state: Battle): Battle {
  while (state.activeId && !state.melee) {
    const actor = state.units[state.activeId]
    if (onField(actor) && actor.side === 'enemies' && actor.actionAvailable && !state.enemyTarget) prepareEnemy(state, actor)
    if (state.travel) walk(state, actor)
    if (state.melee) return state
    if (actor.hp && actor.side === 'heroes') return state
    if (fleeing(state,actor)) {
      if (atEdge(state,actor.hex)) {
        actor.escaped = true
        actor.reactionAvailable = false
        actor.actionAvailable = false
        state.events.push({kind:'escape',actorId:actor.instanceId,hex:actor.hex})
        if (!Object.values(state.units).some(u=>u.side==='enemies' && onField(u))) {
          state.victory = true
          state.activeId = null
          return state
        }
      } else if (!state.events.some(e=>e.kind==='move' && e.actorId===actor.instanceId)) {
        state.events.push({kind:'wait',actorId:actor.instanceId,round:state.round})
      }
    } else if (onField(actor) && actor.actionAvailable && actor.side === 'enemies') {
      const strike = state.enemyTarget && strikeInfo(state, actor.instanceId, state.enemyTarget, false)
      if (strike) {
        beginStrike(state, strike)
        return state
      }
      state.events.push({ kind: 'wait', actorId: actor.instanceId, round: state.round })
    }
    state.enemyTarget = undefined
    actor.provokedBy = undefined
    if (actor.rageTurns) actor.rageTurns--
    state = advance(state)
  }
  return state
}
