import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {empty,id,value,type Row} from '../packages/contracts/core.ts'
import {catalogue} from '../packages/contracts/director.ts'
import {schedule,resolveQueue,batch,mainTypes,stories} from '../packages/contracts/queue.ts'
import {library,materialize,fill,starters,totals} from '../services/api/library.ts'
import {stage,cardAction,presentCards} from '../services/api/playback.ts'
import {sha} from '../services/api/secrets.ts'
import {pinOK} from '../services/api/access.ts'

function fixture(){
 const p:Row={state:empty(),id:id(),epoch:1,library_clock:new Date()}
 const viewer={id:id(),username:'viewer',metrics:{}}
 p.state.profiles.push(viewer)
 const bots=library(p)
 materialize(p,bots.map(a=>a.id))
 return {p,bots,viewer}
}
test('Built-in library, counts, and independent deterministic inbox projection',()=>{
 const {p,bots,viewer}=fixture()
 assert.equal(new Set(bots.map(a=>a.username)).size,100)
 assert.equal(new Set(bots.map(a=>a.name)).size,100)
 assert.equal(bots.filter(a=>a.verified).length,50)
 assert.equal(new Set(bots.map((a,i)=>sha(readFileSync('apps/admin/public/cast/'+i+'.jpg')))).size,100)
 for(const a of [viewer,bots[0]]){
   const posts=p.state.posts
   const add=()=>posts.push({id:id(),author:a.id,kind:'Post'})
   add();add();add()
   const change=(mode,amount='328')=>totals(p.state,a,{posts:{mode,amount,format:'exact'}})
   change('fixed');add();totals(p.state,a)
   assert.equal(String(value(a.metrics.posts)),'328')
   change('baseline');add();totals(p.state,a)
   assert.equal(String(value(a.metrics.posts)),'329')
   posts.at(-1).archived=true;totals(p.state,a)
   assert.equal(String(value(a.metrics.posts)),'328')
   change('actual');assert.equal(String(value(a.metrics.posts)),'4')
   change('inherit');assert.equal(a.metrics.posts,undefined)
   assert.throws(()=>change('fixed','0'))
 }
 for(const n of [0,7,23]){
   const x=structuredClone(p)
   for(const a of bots.slice(0,n))x.state.messages.push({id:id(),author:a.id,to:viewer.id})
   const copy=structuredClone(x)
   starters(x,viewer.id);starters(copy,viewer.id)
   assert.deepEqual(x,copy)
   assert.equal(new Set(x.state.messages.map(m=>m.author===viewer.id?m.to:m.author)).size,Math.max(n,18))
   assert.equal(fill(x,viewer.id,18,Date.now()),0)
 }
})
test('All nineteen notification routes, linked comment and stale action isolation',()=>{
 const {p,bots,viewer}=fixture(),at=Date.now()
 const target=viewer.id,device=id(),post=id(),story=id(),parent=id(),existing=id()
 p.state.posts=[{id:post,author:target,kind:'Post',assets:[id()]},{id:story,author:target,kind:'Story',assets:[id()],at}]
 p.state.comments=[{id:parent,author:target,ref:post,text:'Parent'},{id:existing,author:bots[0].id,ref:post,text:'Linked',parent}]
 const x={actor:target,device,id:id(),body:{deltas:[]}}
 p.run={playback:x.id,nativeOnly:true}
 const make=rows=>resolveQueue(p.state,{target,device,rows,title:'Playback'},at)
 assert.equal(Object.keys(catalogue).length,19)
 for(const type of Object.keys(catalogue)){
   const e=make([{type,author:bots[0].id,post:stories.includes(type)?story:post,parent,text:'Test'}]).rows[0]
   const card=stage(p,x,{...e,id:id()},at)
   assert.equal(card.device,device)
   assert.ok(card.destination)
   if(type==='follow'){
     cardAction(p,card.id,'Follow back');cardAction(p,card.id,'Follow back')
     assert.equal(p.state.edges.length,0)
     const phoneView=structuredClone(p.state)
     presentCards(phoneView,target)
     assert.equal(phoneView.edges.filter(e=>e.author===target&&e.kind==='follow').length,1)
     p.run.playback=id()
     assert.throws(()=>cardAction(p,card.id,'Follow back'));p.run.playback=x.id
   }
 }
 const before=p.state.comments.length
 const linked=make([{type:'reply',existing,post,author:bots[0].id}]).rows[0]
 assert.equal(stage(p,x,{...linked,id:id()},at).destination,existing)
 assert.equal(p.state.comments.length,before)
 assert.equal(stage(p,x,{type:'storyLike',id:id(),expired:true},at).screen,'Expired')
 assert.throws(()=>make([{type:'message',author:target,text:'No'}]))
})
test('Batches enforce capacity, pools, and bounded repeatable random timing',()=>{
 const senders=Array.from({length:100},id)
 const make=(n,prior:Row[]=[])=>batch(n,mainTypes,senders,[id()],['Hello'],'seed',prior)
 assert.equal(make(10).length,10)
 const rows=make(100);rows.push(...make(100,rows))
 assert.throws(()=>make(1,rows))
 assert.throws(()=>batch(10,mainTypes,[],[],[],'seed'))
 const times=schedule(rows,{},'one')
 assert.deepEqual(times,schedule(rows,{},'one'))
 assert.notDeepEqual(times,schedule(rows,{},'two'))
 assert.equal(times[0].offset,2000)
 assert.ok(times.slice(1).every(t=>t.gap>=4&&t.gap<=12))
 assert.ok(pinOK('0368',4)&&!pinOK('0368',6)&&!pinOK('123456',6))
})

test('Message story date overrides playback date without affecting dispatch offsets',()=>{
 const {p,viewer,bots}=fixture(),target=viewer.id,device=id(),now=Date.now()
 const row={type:'message',author:bots[0].id,text:'A dated message',storyAt:12345}
 const make=r=>resolveQueue(p.state,{target,device,rows:[r],title:'History'},now)
 const saved=make(row)
 const e=schedule(make(saved.rows[0]).rows,{},'stable')[0]
 assert.equal(e.offset,2000)
 stage(p,{id:id(),actor:target,device},{...e,id:id()},now)
 assert.equal(p.state.messages[0].at,row.storyAt)
 assert.throws(()=>make({...row,storyAt:'yesterday'}))
})
