import type { Battle, CombatEvent, Command, Roll, Unit } from '../contracts'
import { scentTargets } from '../core/board/scent'

function signed(n: number) {
  return n >= 0 ? '+' + n : String(n)
}

function dice(roll: Roll) {
  const mode = roll.mode === 'normal' ? '' : roll.mode === 'advantage' ? ' max' : ' min'
  const bonuses = roll.bonuses.map(b => signed(b.value) + '(' + b.source + ')').join('')
  return `${roll.count}d${roll.die}[${roll.faces}]${mode}${bonuses}=${roll.total}`
}

function status(unit: Unit) {
  return `${unit.instanceId}@${unit.hex} HP=${unit.hp}${unit.escaped ? ' escaped' : ''}`
}

function eventLine(event: CombatEvent, state: Battle) {
  if (event.kind === 'blast') return // Обидва кидки променя зберігаємо за командою.
  const hidden = event.visible === false ? 'hidden ' : ''
  if (event.kind === 'strike') {
    const { step, strike: s } = event.melee
    const flags = [
      s.reaction && (s.ranged ? 'watchReaction' : 'opportunityReaction'),
      s.sneak && 'sneak' + s.sneak, s.fromShadow && 'shadow', event.knockedDown && 'prone',
    ].filter(Boolean)
    return [hidden + s.attackerId + '@' + s.from, '->', s.targetId + '@' + s.to, s.name,
      ...flags, step, dice(event.roll), event.roll.hit, 'HP=' + event.hp].filter(Boolean).join(' ')
  }
  const actor = hidden + event.actorId + ' '
  switch (event.kind) {
    case 'move': {
      const path = [event.from, ...event.path].map((hex, i) =>
        state.units[event.actorId].side === 'enemies' && event.sight?.[i] && !event.sight[i].includes(event.actorId) ? hex + '*' : hex)
      const movement = event.forced ? 'forced' : event.dash ? 'dash' : 'move'
      return actor + movement + ' ' + path.join('>') + (event.costFt === undefined ? '' : ' ' + event.costFt + 'ft')
    }
    case 'thorns': return actor + `thorns ${event.hex} ${dice(event.roll)} HP=${event.hp}`
    case 'concentration':
    case 'spotSpikes': return actor + `${event.kind} ${dice(event.roll)} DC${event.dc} ${event.success ? 'pass' : 'fail'}`
    case 'retreat': return actor + 'retreat ' + dice(event.roll) + (event.success ? ' safe' : ' exposed')
    case 'watch': return actor + `watch ${event.active ? 'on' : 'off'} ${event.from}>${event.hex} ${event.targetId ?? 'any'}`
    case 'order': {
      const o = event.order
      const to = 'hex' in o ? ' ' + o.hex : 'path' in o ? ' ' + o.path.join('>') : ''
      return actor + `order #${o.turn} ${o.action}${to}${event.failed ? ' failed' : ''}`
    }
    case 'wait':
    case 'search': return actor + event.kind + ' ' + (event.reason ?? 'noAttack')
    case 'mistyStep': return actor + `mistyStep bonus ${event.from}>${event.to}` +
      (event.displaced ? ` displaced ${event.displaced.actorId}@${event.displaced.to}` : '')
    case 'stand': return actor + 'stand ' + event.costFt + 'ft'
    case 'rescue': return actor + 'rescue @' + event.hex + ' -> ' + event.targetId
    case 'escape': return actor + 'escape @' + event.hex
    case 'rage':
    case 'skip': return actor + event.kind
  }
}

// Дії, для яких ядро не породжує окремої події з усіма результатами.
function commandLine(before: Battle, after: Battle, cmd: Command) {
  const actor = cmd.actorId + ' '
  switch (cmd.type) {
    case 'blast': {
      const { choice } = cmd
      const ray = actor + 'blast #' + (before.cast?.beam ?? 1)
      if (choice.step === 'skip') return ray + ' skip'
      const id = choice.step === 'attack' ? choice.targetId : before.cast!.pending!.shot.targetId
      const target = after.units[id]
      const prefix = ray + ' -> ' + id + '@' + before.units[id].hex + ' '
      if (choice.step === 'push' && !choice.accept) return prefix + 'push declined'
      const roll = after.lastRoll!
      if (choice.step === 'attack') return prefix + dice(roll) + ' ' + roll.hit
      if (choice.step === 'push') return prefix + 'STR ' + dice(roll) + ' DC' + roll.save!.dc + (roll.save!.passed ? ' pass' : ' fail')
      const blocked = before.cast!.pending!.shot.pushBlocked
      return prefix + 'damage ' + dice(roll) + ' HP=' + target.hp +
        (blocked && target.hp ? ' blocked=' + blocked.kind + ('hex' in blocked ? '@' + blocked.hex : '') : '')
    }
    case 'scent': {
      const targets = scentTargets(before, before.units[cmd.actorId])
      return actor + 'scent d100 ' + (targets.map((t, i) =>
        ('enemy' in t ? t.enemy : t.trap) + '=' + cmd.faces[i]).join(' ') || 'no targets')
    }
    case 'growth': {
      const zone = after.spikes!
      return actor + `growth ${cmd.target} slotsUsed=${after.units[cmd.actorId].slotsUsed} expiresTurn=${zone.expires} hexes=${zone.hexes} ` +
        Object.entries(zone.awareness).map(([id, value]) => id + '=' + value).join(' ')
    }
    case 'face': return actor + 'face ' + after.units[cmd.actorId].facing
    case 'distract': return actor + 'distract ' + cmd.targetId
    case 'disengage':
    case 'endTurn': return actor + cmd.type
  }
}

// Окремий запис спроби. Форматуємо відразу, поки автоматичні кидки
// й наступні активації ще не об'єднано в один пакет для анімації.
export function battleLog() {
  const lines: string[] = []
  function reset(state: Battle) {
    const { content } = state
    lines.length = 0
    lines.push(`Fey Warlock QA v1 | ${content.name} (${content.id}) | attempt ${state.attemptId}`,
      `odd-r ${content.hexSizeFt}ft | facing 0=E clockwise | * hidden enemy step`)
    const cells = Object.values(content.cells)
    for (const flag of ['blocksMovement', 'blocksSight'] as const)
      lines.push(flag + ' ' + cells.filter(c => c[flag]).map(c => c.hex).join(','))
    const campfires = cells.filter(c => c.object === 'campfire').map(c => c.hex)
    if (campfires.length) lines.push('campfires ' + campfires.join(','))
    for (const { actorId, roll, modifier, total } of state.order) {
      const u = state.units[actorId]
      const p = content.profiles[u.profileId]
      lines.push(`${status(u)} ${u.profileId} AC=${p.ac} speed=${p.speedFt}ft face=${u.facing} init=${roll}${signed(modifier)}=${total}` +
        (u.preferredTargetId ? ' prefers=' + u.preferredTargetId : '') + (u.invisible ? ' invisible' : ''))
    }
  }

  function record(state: Battle, before?: Battle, command?: Command) {
    if (before && command) {
      const line = commandLine(before, state, command)
      if (line) lines.push(line)
    }
    const notes = state.diagnostics ?? []
    let i = 0
    for (let index = 0; index <= state.events.length; index++) {
      while (notes[i]?.beforeEvent === index) {
        const note = notes[i++]
        const who = note.actorId + '@' + note.hex
        lines.push(note.reason === 'turn' ? `R${note.round} turn ${who}` :
          `AI ${who} ${note.reason}` + (note.targetId ? ' target=' + note.targetId : '') +
          (note.destination ? ' goal=' + note.destination : '') + (note.provokedBy ? ' provokedBy=' + note.provokedBy : ''))
      }
      const event = state.events[index]
      if (!event) break
      const line = eventLine(event, state)
      if (line) lines.push(line)
      if (event.kind === 'rescue') lines.push(status(state.units[event.targetId]))
    }
  }

  function exportText(state: Battle) {
    if (!state.victory && !state.defeat) return
    return [...lines, `R${state.round} ${state.victory ? 'victory' : 'defeat'}`, ...Object.values(state.units).map(status)].join('\n')
  }
  return { reset, record, exportText }
}
