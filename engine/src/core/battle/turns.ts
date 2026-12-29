import { crossSpikes } from '../combat/hazards'
import { onField, type RollDie, type Battle, type Hex, type Unit } from '../../contracts'
import { direction, distance } from '../board/hex'
import { affordablePath, canSee, destinations, pathCost, stepCost } from '../board/navigation'
import { recordEvent, relocate, visibleEnemyIds } from '../board/sight'
import { beginStrike, strikeInfo } from '../combat/melee'
import { opportunityAttackers } from '../combat/opportunity'
import {
  archerRoute,
  archerTarget,
  cancelWatch,
  observeStep,
  threatened,
  watchingArcher,
  watchHex,
} from '../enemies/archer'
import { assassinRoute, atEdge, escapePath, fleeing } from '../enemies/assassin'
import { inspect, searchPath } from '../enemies/search'
import { heroes } from '../enemies/targets'
import { thugRoute } from '../enemies/thug'
import { advance } from './initiative'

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
  state.enemyTarget = route.targetId
  planTravel(state, actor, route.path)
}

function planTravel(state: Battle, actor: Unit, path: Hex[]) {
  const { profiles } = state.content
  const { speedFt, features } = profiles[actor.profileId]
  const dash = features?.dash
  if (
    dash &&
    !actor.dashed &&
    path.length &&
    ((dash.useOnOpening && state.round === 1) || pathCost(state, actor, path) > actor.movementFt)
  ) {
    actor.dashed = true
    actor.movementFt += speedFt * (dash.movementMultiplier - 1)
  }
  state.travel = affordablePath(state, actor, path)
}

// Наказ споживаємо до першого кроку. Кидок реакції може перервати рух,
// але повернення в settle не має повторно запускати наказ або давати новий рух.
function followOrder(state: Battle, actor: Unit) {
  const order = state.pendingOrder
  state.pendingOrder = undefined
  if (actor.watch && !actor.watch.targetId) cancelWatch(state, actor)
  if (!order) return
  const event = { kind: 'order' as const, actorId: actor.instanceId, from: actor.hex, order }
  if (order.action === 'search') {
    recordEvent(state, event)
    if (!actor.search) cancelWatch(state, actor)
    return
  }
  if (order.action === 'wait') {
    actor.actionAvailable = false
    recordEvent(state, event)
    return
  }
  if (order.action === 'watch') {
    if (!watchHex(state, actor, order.hex)) recordEvent(state, { ...event, failed: true })
    return
  }
  if (order.action === 'route') {
    const { cells } = state.content
    const blocked = new Set(
      Object.values(state.units)
        .filter((u) => u.side !== actor.side && onField(u))
        .map((u) => u.hex),
    )
    // Після попередніх ходів ворог уже може стояти на одному з кроків.
    const path: Hex[] = []
    for (const hex of order.path.slice(order.path.indexOf(actor.hex) + 1)) {
      const from = cells[path.at(-1) ?? actor.hex]
      if (!cells[hex] || cells[hex].blocksMovement || direction(from, cells[hex]) < 0 || blocked.has(hex))
        break
      path.push(hex)
    }
    planTravel(state, actor, path)
    const end = state.travel?.at(-1) ?? actor.hex
    recordEvent(state, end === order.path.at(-1) ? event : { ...event, failed: true })
    return
  }
  for (const { hex, path } of destinations(state, actor)) {
    if (hex !== order.hex) continue
    recordEvent(state, event)
    planTravel(state, actor, path)
    return
  }
  recordEvent(state, { ...event, failed: true })
}

// Зір і «Насторожі» перевіряємо на фактичному гексі появи, зокрема після телепортації.
export function afterHeroMove(state: Battle, actor: Unit, previous: Hex) {
  observeStep(state, actor, previous)
  triggerWatch(state, actor)
}

export function triggerWatch(state: Battle, actor: Unit) {
  const watcher = watchingArcher(state, actor)
  const shot = watcher && strikeInfo(state, watcher.instanceId, actor.instanceId, true, { ranged: true })
  if (shot) beginStrike(state, shot)
}

// Маршрут зберігається до кидка реакції. Після промаху чи несмертельного
// удару перевіряємо той самий вихід для решти учасників у порядку ініціативи.
function walk(state: Battle, actor: Unit, die?: RollDie, ordered = false) {
  const { cells, profiles } = state.content
  const from = actor.hex
  const path: string[] = []
  const sight: string[][] = []
  const dash = actor.movementFt > profiles[actor.profileId].speedFt
  const movement = { kind: 'move' as const, actorId: actor.instanceId, path, from, dash, sight, costFt: 0 }
  const exploring = !!actor.search
  let route = [...state.travel!]
  const searchHex = () =>
    actor.profileId === 'cautious_fighter' && state.enemyTarget
      ? actor.lastSeen?.[state.enemyTarget]
      : undefined
  let searching = searchHex()
  while (route.length) {
    const hex = route[0]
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
    if (!path.length) {
      sight.push(visibleEnemyIds(state))
      recordEvent(state, movement)
    }
    actor.facing = direction(cells[actor.hex], cells[hex])
    sight.push(relocate(state, actor, hex))
    const cost = stepCost(state, actor, hex)
    actor.movementFt -= cost
    movement.costFt += cost
    path.push(hex)
    crossSpikes(state, actor, previous, die)
    if (!actor.hp) return
    route.shift()
    const inTransit = Object.values(state.units).some((u) => u !== actor && onField(u) && u.hex === hex)
    if (exploring) {
      inspect(state, actor)
      if (!actor.search) {
        if (!inTransit) {
          state.travel = undefined
          return
        }
        // Старий шлях міг вести крізь щойно поміченого героя.
        // Спочатку звільняємо гекс союзника, потім обираємо атаку.
        for (const exit of destinations(state, actor)) {
          if (!exit.path.length) continue
          route = affordablePath(state, actor, exit.path)
          break
        }
      }
    }
    // Перебудовуємо решту маршруту, коли Вбивця знайшов ціль або перевірив її слід.
    // На гексі союзника зупинятися не можна.
    if (searching && searching !== searchHex() && !inTransit) {
      const plan = assassinRoute(state, actor)
      state.enemyTarget = plan?.targetId
      route = plan ? affordablePath(state, actor, plan.path) : []
      searching = searchHex()
    }
    if (
      actor.profileId === 'archer' &&
      !ordered &&
      !inTransit &&
      archerTarget(state, actor) &&
      !threatened(state, actor)
    ) {
      state.travel = undefined
      return
    }
    if (actor.side === 'heroes') {
      afterHeroMove(state, actor, previous)
      if (state.melee) break
    }
  }
  state.travel = route.length ? route : undefined
}

function explore(state: Battle, actor: Unit, die?: RollDie) {
  inspect(state, actor)
  while (onField(actor) && actor.search && actor.movementFt >= stepCost(state, actor)) {
    const path = searchPath(state, actor)
    actor.search = { ...actor.search, destination: path.at(-1) }
    planTravel(state, actor, path)
    if (!state.travel?.length) {
      state.travel = undefined
      return
    }
    walk(state, actor, die)
    if (state.melee || state.retreatCheck) return
  }
}

function waitReason(state: Battle, actor: Unit) {
  if (actor.search) {
    if (!actor.search.destination) return 'searched'
    return Object.values(actor.lastSeen ?? {}).includes(actor.search.destination) ? 'searching' : 'exploring'
  }
  const target = state.enemyTarget && state.units[state.enemyTarget]
  if (!target) {
    const known = heroes(state, actor).some(
      (u) => actor.lastSeen?.[u.instanceId] || canSee(state, actor.hex, u.hex),
    )
    if (!known) return 'lostSight'
    return actor.profileId === 'archer' ? 'outOfReach' : 'noRoute'
  }
  if (!canSee(state, actor.hex, target.hex)) return 'searching'
  if (actor.profileId === 'archer') return 'outOfReach'
  const { cells } = state.content
  if (distance(cells[actor.hex], cells[target.hex]) > 1) return 'outOfReach'
}

// Правила ведуть бій до наступного вибору героя або запиту кидка.
// Джерело випадковості й рішення, хто кидає, залишаються в app.
export function settle(state: Battle, die?: RollDie): Battle {
  while (state.activeId && !state.melee && !state.retreatCheck) {
    const actor = state.units[state.activeId]
    if (onField(actor) && actor.prone) {
      const costFt = state.content.profiles[actor.profileId].speedFt / 2
      if (costFt > 0 && actor.movementFt >= costFt) {
        actor.movementFt -= costFt
        actor.prone = false
        recordEvent(state, { kind: 'stand', actorId: actor.instanceId, costFt })
      }
      // Укус як реакція перериває вже спланований маршрут перед кроком.
      if (state.travel) state.travel = affordablePath(state, actor, state.travel)
    }
    if (onField(actor) && actor.side === 'enemies' && actor.actionAvailable && !state.enemyTarget) {
      if (!fleeing(state, actor)) {
        followOrder(state, actor)
        // Поки ШІ не обрав ціль, тут може залишатися шлях з наказу.
        if (state.travel) walk(state, actor, die, true)
        if (state.melee || state.retreatCheck) return state
        if (actor.hp && actor.search) explore(state, actor, die)
        if (state.melee || state.retreatCheck) return state
      }
      if (actor.actionAvailable && !actor.search) prepareEnemy(state, actor)
    }
    if (state.travel) walk(state, actor, die)
    if (state.melee || state.retreatCheck) return state
    if (state.victory) return state
    if (actor.hp && actor.side === 'heroes') return state
    if (fleeing(state, actor)) {
      if (atEdge(state, actor.hex)) {
        recordEvent(state, { kind: 'escape', actorId: actor.instanceId, hex: actor.hex })
        actor.escaped = true
        actor.reactionAvailable = false
        actor.actionAvailable = false
        if (!Object.values(state.units).some((u) => u.side === 'enemies' && onField(u))) {
          state.victory = true
          state.activeId = null
          return state
        }
      } else if (!state.events.some((e) => e.kind === 'move' && e.actorId === actor.instanceId)) {
        recordEvent(state, { kind: 'wait', actorId: actor.instanceId, round: state.round })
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
      recordEvent(state, {
        kind: 'wait',
        actorId: actor.instanceId,
        round: state.round,
        reason: waitReason(state, actor),
      })
    }
    state.enemyTarget = undefined
    actor.provokedBy = undefined
    actor.disengaged = false
    if (actor.rageTurns) actor.rageTurns--
    state = advance(state)
  }
  return state
}
