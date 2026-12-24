import type { Battle, Content, Unit } from '../../contracts'
import { advance, initiative } from './initiative'
import { settle } from './turns'
import { revealEnemies } from '../board/sight'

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
  const state: Battle = {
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
  revealEnemies(state)
  return state
}
