import type { Content, Hex, Command, Battle, Unit } from '../contracts'
import { apply, createBattle, preview, reachable } from '../core'

function stamp({ attemptId, revision }: Battle) {
  return { attemptId, revision }
}

export function view(state: Battle) {
  const { content, units, activeId } = state
  const participants = Object.values(units).map((unit) => ({
    ...unit,
    profile: content.profiles[unit.profileId],
  }))
  return {
    cells: Object.values(content.cells),
    name: content.name,
    participants,
    active: participants.find((unit) => unit.instanceId === activeId),
    routes: reachable(state),
    step: content.hexSizeFt,
    items: content.items,
  }
}
export type View = ReturnType<typeof view>
export type Participant = View['participants'][number]

// Прогноз живе окремо від бою. Підтвердження виконує саме переглянуту команду.
export function session(content: Content) {
  let battle = createBattle(content)
  let current = view(battle)
  let planned: Extract<Command, { type: 'move' }> | undefined

  function dispatch(command: Command) {
    const result = apply(battle, command)
    if (!result.ok) return result.reason
    battle = result.state
    current = view(battle)
    planned = undefined
  }

  function selectHero(actorId: Unit['instanceId']) {
    return dispatch({ ...stamp(battle), type: 'selectHero', actorId })
  }

  function plan(hex: Hex) {
    const actorId = battle.activeId
    if (!actorId) return 'Спершу оберіть героя.'
    const path = current.routes.get(hex)
    if (!path) return 'Цей гекс недоступний.'
    const command = { ...stamp(battle), type: 'move' as const, actorId, path }
    const result = preview(battle, command)
    if (!result.ok) return result.reason
    planned = command
  }

  function reset() {
    battle = createBattle(content, battle.attemptId + 1)
    current = view(battle)
    planned = undefined
  }
  return {
    get view() {
      return current
    },
    get path() {
      return planned?.path
    },
    selectHero,
    plan,
    reset,
    cancel() {
      planned = undefined
    },
    confirm() {
      if (planned) return dispatch(planned)
    },
  }
}
