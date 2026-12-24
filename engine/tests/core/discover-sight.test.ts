import { test } from 'vitest'
import { newMap, openMap, place } from '../../src/editor/model'
import { facingToward, visible, pushPlan } from '../../src/core/board/hex'
import { prepareBattle } from '../../src/core'
test('discover', () => {
 const map = newMap()
 place(map,'A5','shyp')
 place(map,'E5','thug')
 const state = prepareBattle(openMap(map).content,[20,10,1])
 const {cells} = state.content
 const target = state.units.thug_1
 const seen = new Set<number>()
 for (const t of Object.values(cells)) {
   if (['A5','B5'].includes(t.hex)) continue
   target.hex=t.hex
   const axis=facingToward(cells.B5,t)
   const {push}=pushPlan(state,target,axis,2)
   if (push.length<2) continue
   for(const block of Object.values(cells)) {
     if (['A5','B5',t.hex,...push].includes(block.hex)) continue
     block.blocksSight=true
     const vision=push.map(c=>visible(cells.B5,cells[c],cells)||visible(cells.A5,cells[c],cells))
     if (visible(cells.B5,t,cells)&&vision.includes(false)&&!seen.has(vision.indexOf(false))) {
       console.log({t:t.hex,block:block.hex,push,vision})
       seen.add(vision.indexOf(false))
     }
     block.blocksSight=false
   }
 }
})
