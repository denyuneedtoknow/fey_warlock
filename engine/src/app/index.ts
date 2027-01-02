import type { Content, Hex, Command, Battle, BlastChoice, Die, RollSpec } from '../contracts'
import { enemyPortraits } from '../content/portraitIds'
import { battleLog } from './battleLog'
import { growthInfo } from '../core/spells/growth'
import { scentTargets } from '../core/board/scent'
import { seenByHeroes } from '../core/board/sight'
import {
  apply,
  daggerAction,
  meleeTargets,
  blastInfo,
  damageSpec,
  mistyStepInfo,
  opportunityAttackers,
  prepareBattle,
  preview,
  pushSaveSpec,
  reachable,
  resolveRoll,
  startBattle,
} from '../core'

function stamp({ attemptId, revision }: Battle) {
  return { attemptId, revision }
}

export function view(state: Battle) {
  const { content, units, activeId } = state
  const participants = Object.values(units).map((unit) => ({
    ...unit,
    visibleToHeroes: unit.side === 'heroes' || seenByHeroes(state, unit),
    profile: content.profiles[unit.profileId],
  }))
  const active = participants.find((unit) => unit.instanceId === activeId)
  return {
    attemptId: state.attemptId,
    growth: growthInfo(state),
    spikes: state.spikes,
    foundTraps: state.foundTraps ?? [],
    dagger: active && daggerAction(active.profile),
    blast: blastInfo(state),
    mistyStep: mistyStepInfo(state),
    bites: meleeTargets(state, 'bite'),
    daggers: meleeTargets(state, 'dagger'),
    melee: state.melee,
    events: state.events,
    defeat: state.defeat,
    cast: state.cast,
    victory: state.victory,
    lastRoll: state.lastRoll,
    round: state.round,
    order: state.order,
    skipped: state.skipped,
    cells: Object.values(content.cells),
    name: content.name,
    participants,
    active,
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
  { waitForStart = false } = {},
) {
  const journal = battleLog()
  const prepare = (attemptId: number) => {
    const spawns = content.spawns.map((spawn) => {
      const options = enemyPortraits[spawn.profileId]
      if (spawn.side !== 'enemies' || !options?.length) return spawn
      const portraitId = spawn.portraitId && options.includes(spawn.portraitId)
        ? spawn.portraitId : options[globalThis.crypto
          ? globalThis.crypto.getRandomValues(new Uint32Array(1))[0] % options.length
          : Math.floor(Math.random() * options.length)]
      return { ...spawn, portraitId }
    })
    const initial = prepareBattle(
      { ...content, spawns },
      content.spawns.map(() => rollDie(20)),
      attemptId,
    )
    initial.diagnostics = []
    journal.reset(initial)
    return waitForStart ? initial : autoRoll(startBattle(initial))
  }
  // Збираємо наслідки команди разом з автоматичними кидками ворогів.
  // Кидок за героя завжди чекає на введення, зокрема під час чужого ходу.
  function autoRoll(state: Battle, before?: Battle, command?: Command): Battle {
    journal.record(state, before, command)
    const events = [...state.events]
    const skipped = [...state.skipped]
    while (state.melee || state.retreatCheck) {
      const actorId = state.retreatCheck?.actorId ?? state.melee!.strike.attackerId
      if (state.units[actorId].side === 'heroes') break
      const result = apply(
        state,
        state.retreatCheck
          ? { ...stamp(state), type: 'retreatRoll', actorId, face: rollDie(20) }
          : { ...stamp(state), type: 'meleeRoll', actorId, faces: draw(state.melee!.spec) },
        rollDie,
      )
      if (!result.ok) throw new Error(result.reason)
      state = result.state
      journal.record(state)
      events.push(...state.events)
      skipped.push(...state.skipped)
    }
    return { ...state, events, skipped }
  }
  let battle = prepare(1)
  let current = view(battle)
  let planned: Extract<Command, { type: 'move' | 'mistyStep' }> | undefined

  function dispatch(command: Command) {
    const result = apply(battle, command, rollDie)
    if (!result.ok) return result.reason
    battle = autoRoll(result.state, battle, command)
    current = view(battle)
    planned = undefined
  }

  function draw(spec: RollSpec) {
    return Array.from({ length: spec.count }, () => rollDie(spec.die))
  }

  function meleeAttack(type: 'bite' | 'dagger', targetId: string) {
    const strike = (type === 'bite' ? current.bites : current.daggers).get(targetId)
    if (!strike || planned) return 'Ціль недоступна.'
    return dispatch({
      ...stamp(battle),
      type,
      actorId: strike.attackerId,
      targetId,
      faces: draw(strike.attack),
    })
  }

  function meleeRoll() {
    const melee = battle.melee
    if (!melee) return 'Немає ближньої атаки.'
    return dispatch({
      ...stamp(battle),
      type: 'meleeRoll',
      actorId: melee.strike.attackerId,
      faces: draw(melee.spec),
    })
  }

  function distract(targetId: string) {
    if (!battle.activeId || planned) return 'Спершу завершіть вибір руху.'
    return dispatch({ ...stamp(battle), type: 'distract', actorId: battle.activeId, targetId })
  }

  function disengage() {
    if (!battle.activeId || planned) return 'Відхід недоступний.'
    return dispatch({ ...stamp(battle), type: 'disengage', actorId: battle.activeId })
  }

  function threats(path: Hex[]) {
    if (!battle.activeId) return []
    const actor = battle.units[battle.activeId]
    const ids = new Set<string>()
    let from = actor.hex
    for (const hex of path) {
      for (const id of opportunityAttackers(battle, actor.instanceId, from, hex)) ids.add(id)
      from = hex
    }
    return current.participants.filter((u) => ids.has(u.instanceId))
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

  function planMistyStep(target: Hex) {
    const actorId = battle.activeId
    if (!actorId || planned?.type === 'move') return 'Туманний Крок недоступний.'
    const command = { ...stamp(battle), type: 'mistyStep' as const, actorId, target }
    const result = preview(battle, command)
    if (!result.ok) return result.reason
    planned = command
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

  function begin() {
    if (battle.activeId || battle.defeat || battle.victory) return
    battle = autoRoll(startBattle(battle))
    current = view(battle)
  }

  function reset() {
    battle = prepare(battle.attemptId + 1)
    current = view(battle)
    planned = undefined
  }
  return {
    qaLog: () => journal.exportText(battle),
    get view() {
      return current
    },
    get path() {
      return planned?.type === 'move' ? planned.path : undefined
    },
    get landing() {
      return planned?.type === 'mistyStep' ? planned.target : undefined
    },
    attack,
    bite: (targetId: string) => meleeAttack('bite', targetId),
    dagger: (targetId: string) => meleeAttack('dagger', targetId),
    meleeRoll,
    growth(target: Hex) {
      if (!battle.activeId || planned) return 'Спершу завершіть вибір руху.'
      return dispatch({ ...stamp(battle), type: 'growth', actorId: battle.activeId, target })
    },
    scent() {
      if (!battle.activeId) return 'Немає активного героя.'
      const actorId = battle.activeId
      const faces = scentTargets(battle, battle.units[actorId]).map(() => rollDie(100))
      return dispatch({ ...stamp(battle), type: 'scent', actorId, faces })
    },
    distract,
    disengage,
    threats,
    damage,
    push,
    skip: () => cast({ step: 'skip' }),
    freeRoll: (spec: RollSpec) => resolveRoll(spec, draw(spec)),
    face,
    endTurn,
    plan,
    planMistyStep,
    begin,
    reset,
    cancel() {
      planned = undefined
    },
    confirm() {
      if (planned) return dispatch(planned)
    },
  }
}
