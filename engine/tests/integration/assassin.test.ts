import { expect, test } from 'vitest'
import { session } from '../../src/app'
import { loadContent } from '../../src/content'
import { createBattle,apply } from '../../src/core'
import { opportunityAttackers } from '../../src/core/combat/opportunity'
import { assassinRoute } from '../../src/core/enemies/assassin'

const id='fighter_1', hero='dionys_1'
function duel(hp?: number) {
  const data=loadContent()
  data.spawns=data.spawns.filter(s=>[hero,id].includes(s.instanceId))
  data.spawns[0].facing=1
  data.spawns[1].hex='B3'
  if (hp !== undefined) data.profiles.cautious_fighter.maxHp = hp
  return data
}

test.each([
  {rolls:[10,3,10,3],damage:12},
  {rolls:[1,10,3],damage:7},
  {rolls:[20,3,3,1],damage:10},
])('обхід на A4 і два удари з одним бонусом за тил, шкода $damage',({rolls,damage})=>{
  const faces=[1,20,...rolls]
  const game=session(duel(),()=>faces.shift()!)
  expect(game.view.participants[1]).toMatchObject({hex:'A4',actionAvailable:false})
  expect(game.view.active?.hp).toBe(38-damage)
  const strikes=game.view.events.filter(e=>e.kind==='strike')
  expect(strikes.filter(e=>e.melee.step==='attack').map(e=>e.melee.strike.sneak)).toEqual([1,2])
  expect(faces).toEqual([])
})

test('за 2 HP Вбивця атакує один раз, коли тил закрито',()=>{
  const data=duel(2)
  Object.assign(data.cells.A4, {object: 'house', blocksMovement: true, blocksSight: true})
  const rolls=[1,20,10,3]
  const game=session(data,()=>rolls.shift()!)
  expect(game.view.participants[1].hex).toBe('B4')
  expect(game.view.active?.hp).toBe(33)
})

test('перший удар виводить ціль з бою і другий не кидається',()=>{
  const data=duel()
  data.profiles.dionys.maxHp=3
  const rolls=[1,20,10,3,19]
  const game=session(data,()=>rolls.shift()!)
  expect(game.view.defeat).toBe(true)
  expect(rolls).toEqual([19])
})

test('за 1 HP Вбивця виходить за край живим і не заважає перемозі',()=>{
  const data=duel(1)
  data.spawns[1].hex='H4'
  data.spawns[0].hex='H5'
  const game=session(data,()=>10)
  expect(game.view.events.at(-1)).toMatchObject({kind:'escape',actorId:id,hex:'H1'})
  expect(game.view.participants[1]).toMatchObject({escaped:true,hp:1})
  expect(game.view.participants[0].reactionAvailable).toBe(true)
  expect(game.view.victory).toBe(true)
})

test('Відступ безпечний, а власна реакція Вбивці зі спини залишається одиночною',()=>{
  const data=duel()
  data.spawns[1].hex='A4'
  const state=createBattle(data,[20,1])
  expect(opportunityAttackers(state,id,'A4','B3')).toEqual([])
  const pending=apply(state,{type:'move',actorId:hero,path:['C5'],attemptId:1,revision:0}).state
  expect(pending.melee?.strike.reaction).toBe(true)
  expect(pending.melee?.strike.sneak).toBeUndefined()
  const after=apply(pending,{type:'meleeRoll',actorId:id,faces:[1],attemptId:1,revision:1}).state
  expect(after.units[hero].hex).toBe('C5')
  expect(after.melee).toBeUndefined()
})

test('провокація змінює пріоритет Діоніса на Шипа, Вбивця шукає тил навіть із сусіднього гекса',()=>{
  const state=createBattle(loadContent(),[20,1,1,1,1])
  const actor=state.units[id]
  actor.hex='C5'
  expect(assassinRoute(state,actor)).toMatchObject({targetId:hero})
  expect(assassinRoute(state,actor)?.path.at(-1)).toBe('A5')
  actor.provokedBy='shyp_1'
  expect(assassinRoute(state,actor)?.targetId).toBe('shyp_1')
})

