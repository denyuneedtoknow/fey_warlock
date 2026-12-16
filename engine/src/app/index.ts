import { blastInfo, damageSpec, pushSaveSpec } from '../core/blast'
import { resolveRoll } from '../core/dice'
import type { Content, Hex, Command, Battle, BlastChoice, Die, RollSpec } from '../contracts'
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
    blast: blastInfo(state),
    cast: state.cast,
    victory: state.victory,
    lastRoll: state.lastRoll,
    round: state.round,
    order: state.order,
    skipped: state.skipped,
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
export function session(
  content: Content,
  rollDie: (sides: Die) => number = (sides) => Math.floor(Math.random() * sides) + 1,
) {
  const start = (attemptId: number) =>
    createBattle(
      content,
      content.spawns.map(() => rollDie(20)),
      attemptId,
    )
  let battle = start(1)
  let current = view(battle)
  let planned: Extract<Command, { type: 'move' }> | undefined

  function dispatch(command: Command) {
    const result = apply(battle, command)
    if (!result.ok) return result.reason
    battle = result.state
    current = view(battle)
    planned = undefined
  }

  function draw(spec: RollSpec) {
    return Array.from({ length: spec.count }, () => rollDie(spec.die))
  }

  function cast(choice: BlastChoice) {
    if (!battle.activeId) return 'Немає активного героя.'
    return dispatch({ ...stamp(battle), type: 'blast', actorId: battle.activeId, choice })
  }

  function attack(targetId: string) {
    const shot = current.blast?.shots.get(targetId)
    if (!shot || planned) return 'Ціль недоступна.'
    return cast({ step: 'attack', targetId, faces: draw(shot.attack) })
  }

  function damage() {
    const pending = battle.cast?.pending
    if (pending?.step !== 'damage') return 'Немає влучання.'
    return cast({ step: 'damage', faces: draw(damageSpec(pending.shot, pending.critical)) })
  }

  function push(accept: boolean) {
    const pending = battle.cast?.pending
    if (pending?.step !== 'push') return 'Поштовх недоступний.'
    if (!accept) return cast({ step: 'push', accept: false })
    return cast({ step: 'push', accept: true, faces: draw(pushSaveSpec(battle, pending.shot)) })
  }

  function face(target: Hex) {
    if (!battle.activeId) return 'Немає активного героя.'
    return dispatch({ ...stamp(battle), type: 'face', target, actorId: battle.activeId })
  }

  function endTurn() {
    if (!battle.activeId) return 'Немає активного героя.'
    return dispatch({ ...stamp(battle), type: 'endTurn', actorId: battle.activeId })
  }

  function plan(hex: Hex) {
    const actorId = battle.activeId
    if (!actorId) return 'Немає активного героя.'
    const path = current.routes.get(hex)
    if (!path) return 'Цей гекс недоступний.'
    const command = { ...stamp(battle), type: 'move' as const, actorId, path }
    const result = preview(battle, command)
    if (!result.ok) return result.reason
    planned = command
  }

  function reset() {
    battle = start(battle.attemptId + 1)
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
    attack,
    damage,
    push,
    skip: () => cast({ step: 'skip' }),
    freeRoll: (spec: RollSpec) => resolveRoll(spec, draw(spec)),
    face,
    endTurn,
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
