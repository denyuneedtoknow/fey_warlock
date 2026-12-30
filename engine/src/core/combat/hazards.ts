import { onField, type Battle, type Hex, type RollDie, type Unit } from '../../contracts'
import { recordEvent, relocate, visibleEnemyIds } from '../board/sight'
import { resolveRoll } from './dice'

export function checkConcentration(state: Battle, actor: Unit, damage: number, die?: RollDie) {
  if (state.spikes?.casterId !== actor.instanceId || damage <= 0) return
  if (!onField(actor)) {
    state.spikes = undefined
    return
  }
  if (!die) throw new Error('Для перевірки концентрації потрібен d20.')
  const profile = state.content.profiles[actor.profileId]
  const bonuses = [{ source: 'Статура', value: Math.floor((profile.abilities.con - 10) / 2) }]
  if (profile.proficientSaves?.includes('con'))
    bonuses.push({ source: 'Майстерність', value: profile.proficiencyBonus })
  for (const id of Object.values(profile.inventory.equipped)) {
    const item = state.content.items[id]
    if (item.saveBonus) bonuses.push({ source: item.name, value: item.saveBonus })
  }
  const dc = Math.max(10, Math.floor(damage / 2))
  const roll = resolveRoll({ die: 20, count: 1, mode: 'normal', bonuses }, [die(20)])
  const success = roll.total >= dc
  if (!success) state.spikes = undefined
  recordEvent(state, { kind: 'concentration', actorId: actor.instanceId, roll, dc, success })
}

function rememberSpikes(state: Battle, actor: Unit, result: 'known' | 'missed') {
  const zone = state.spikes!
  // Попередня ревізія бою може досі посилатися на ту саму зону.
  state.spikes = { ...zone, awareness: { ...zone.awareness, [actor.instanceId]: result } }
}

// Перевіряємо тільки фактичний намір ступити в зону, до реакцій на вихід.
export function spotSpikes(state: Battle, actor: Unit, to: Hex, die?: RollDie) {
  const zone = state.spikes
  if (zone?.awareness[actor.instanceId] !== 'unknown' || !zone.hexes.includes(to)) return
  if (!die) throw new Error('Для перевірки Уважності потрібен d20.')
  const { profiles } = state.content
  const dc = profiles[state.units[zone.casterId].profileId].spellcasting!.saveDc
  const profile = profiles[actor.profileId]
  const bonuses = [{ source: 'Мудрість', value: Math.floor((profile.abilities.wis - 10) / 2) }]
  if (profile.proficientSkills?.includes('perception'))
    bonuses.push({ source: 'Майстерність', value: profile.proficiencyBonus })
  const roll = resolveRoll({ die: 20, count: 1, mode: 'normal', bonuses }, [die(20)])
  const success = roll.total >= dc
  rememberSpikes(state, actor, success ? 'known' : 'missed')
  recordEvent(state, { kind: 'spotSpikes', actorId: actor.instanceId, roll, dc, success })
  return success
}

// Лише фізичний крок, включно з поштовхом. Телепортація викликає relocate напряму.
export function crossSpikes(state: Battle, mover: Unit, from: Hex, die?: RollDie) {
  const zone = state.spikes
  if (!zone || mover.side !== 'enemies' || (!zone.hexes.includes(from) && !zone.hexes.includes(mover.hex))) return
  if (!die) throw new Error('Для шкоди від шипів потрібні 2d4.')
  const roll = resolveRoll({ die: 4, count: 2, mode: 'normal', bonuses: [] }, [die(4), die(4)])
  if (zone.awareness[mover.instanceId] !== 'known') rememberSpikes(state, mover, 'known')
  // Зберігаємо залишок здоров’я на момент удару і видимість до вибуття.
  recordEvent(state, { kind: 'thorns', actorId: mover.instanceId, hex: mover.hex, roll, hp: Math.max(0, mover.hp - roll.total) })
  mover.hp = Math.max(0, mover.hp - roll.total)
  triggerRage(state, mover)
  if (mover.hp) return
  mover.actionAvailable = false
  mover.reactionAvailable = false
  if (mover.instanceId === state.activeId) state.travel = undefined
  if (!Object.values(state.units).some(u => u.side === 'enemies' && onField(u))) {
    state.activeId = null
    state.victory = true
    state.enemyTarget = undefined
  }
}

export function pushThrough(state: Battle, mover: Unit, path: Hex[], die?: RollDie) {
  if (!path.length) return
  const sight = [visibleEnemyIds(state)]
  const actual: Hex[] = []
  recordEvent(state, { kind: 'move', actorId: mover.instanceId, from: mover.hex, path: actual, forced: true, sight })
  for (const hex of path) {
    const from = mover.hex
    actual.push(hex)
    sight.push(relocate(state, mover, hex))
    crossSpikes(state, mover, from, die)
    if (!mover.hp) break
  }
}

export function triggerRage(state: Battle, target: Unit) {
  const units = Object.values(state.units)
  for (const unit of units) {
    const profile = state.content.profiles[unit.profileId]
    const rage = profile.rage
    if (!rage || unit.rageTurns !== undefined || !onField(unit)) continue
    let fraction: number
    if (rage.trigger === 'allies_dead') {
      if (target.hp || unit.side !== target.side) continue
      const allies = units.filter((other) => other !== unit && other.side === unit.side)
      if (!allies.length) continue
      fraction = allies.filter((other) => !other.hp).length / allies.length
    } else {
      if (unit !== target) continue
      fraction = (profile.maxHp - unit.hp) / profile.maxHp
    }
    if (rage.comparison === 'gte' ? fraction < rage.threshold : fraction <= rage.threshold) continue
    unit.rageTurns = rage.enemyPhases
    recordEvent(state, { kind: 'rage', actorId: unit.instanceId, round: state.round })
  }
}
