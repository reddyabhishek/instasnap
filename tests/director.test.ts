import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,resolveWorld,validate,route,catalogue} from '../packages/contracts/director.ts'
import {generate,comments,inbox,validatePack} from '../packages/contracts/crowd.ts'
import {empty,formatted,integer,type Row} from '../packages/contracts/core.ts'
import {page} from '../services/api/director.ts'
import {ready,tick} from '../packages/contracts/takes.ts'
function fixture(){
 const s=empty(),w=blank(),at=1000000,seed='test'
 s.profiles=[{id:'me',username:'one'},{id:'two',username:'two'}];s.posts=[{id:'p',author:'me',assets:['file'],at}]
 w.people=generate({seed})
 w.comments=comments(w.people,'p',{seed,at})
 w.threads=inbox(w.people,{seed,at})
 w.alerts=[{id:'a',author:w.people[0].id,type:'follow',at}]
 w.badges={main:{mode:'decrement',amount:'247'},requests:{mode:'decrement',amount:'120',style:'exact'}}
 w.metrics={'p/comments':{mode:'fixed',amount:'15000'},'p/likes':{mode:'baseline',amount:'5000000'}}
 const render=(...events:Row[])=>resolveWorld(s,w,'me',events)
 const check=()=>validate(s,w,{target:'me'},at)
 return {s,w,render,check,at}
}
test('V2-01–05 immutable material, finite pages and independent counters',()=>{
 const {s,w,render,check}=fixture()
 check()
 assert.deepEqual(w.people,generate({seed:'test'}))
 assert.equal(s.profiles.length,2)
 assert.equal(new Set(w.comments.map(c=>c.text)).size,60)
 assert.equal(render().numbers['p/comments'].display,'15K')
 assert.equal(render().numbers['p/likes'].display,'5M')
 assert.ok(validatePack(generate({seed:'test',pool:['art:1']})).length)
 const r={world:'revision',epoch:1}
 const first=page(w,r,'comments')
 assert.equal(first.items.length,20)
 assert.equal(page(w,r,'comments',first.next!).items[0].id,w.comments[20].id)
 assert.throws(()=>page(w,{...r,epoch:2},'comments',first.next!))
 assert.throws(()=>page(w,r,'people',first.next!))
 const ref=w.people[1].id
 assert.equal(render({action:'send',ref,text:'Hi'}).sent.length,1)
 assert.equal(s.messages.length,0)
})
test('V2-06–09 notification catalogue, grouping and staged follow',()=>{
 const {w,render,check,s,at}=fixture(),ref=w.people[0].id
 for(const type of Object.keys(catalogue))assert.ok(route({type,ref:'p',author:ref,id:'a'})[1])
 w.alerts.push({id:'b',type:'mutual',author:w.people[1].id,at},{id:'c',type:'groupFollows',count:'10000',author:ref,at})
 w.lists['c/group']=[ref,'two']
 check()
 const e={ref,action:'follow',on:true}
 assert.equal(render(e,e).relationships[ref].following,true)
 assert.equal(render().relationships[ref].following,false)
 assert.equal(render().relationships[w.people[1].id].following,true)
 assert.equal(s.edges.length,0)
 assert.match(render().alerts[2].text,/9,999/)
 w.alerts.push({id:'d',type:'reply',ref:'missing',author:ref,at})
 assert.throws(check)
})
test('V2-10–13 badge conservation across duplicate read, accept and incoming',()=>{
 const {w,render,check}=fixture(),ref=w.threads[0].id
 check()
 const read={action:'read',ref},all={action:'all'},accept={action:'accept',ref},message={action:'incoming',ref,text:'Hi'}
 assert.equal(render().badges.main.display,'99+')
 assert.equal(render().badges.main.remainder,'223')
 assert.equal(render(read,read).badges.main.total,'246')
 assert.equal(render(read,message,message).badges.main.total,'247')
 assert.equal(render(all).badges.main.total,'0')
 w.threads[0].tab='Requests'
 assert.equal(render(accept,accept).badges.main.total,'248')
 assert.equal(render(accept,accept).badges.requests.total,'119')
 w.badges.main.mode='fixed'
 assert.equal(render(all).badges.main.total,'247')
 w.badges.main={mode:'decrement',amount:'3'}
 assert.throws(check)
})
test('V2-14–16 arithmetic, cues and preflight',()=>{
 const {w,s,render,check}=fixture(),ref='p/likes'
 const e={action:'delta',ref,amount:1},k={action:'keyframe',ref,policy:{amount:'0'}}
 assert.equal(render(e,k).numbers[ref].total,'1')
 assert.equal(render(e,{...k,clear:true}).numbers[ref].total,'0')
 w.metrics[ref].mode='actual'
 assert.equal(render(e).numbers[ref].total,'0')
 assert.equal(formatted({director:true,mode:'lock',locked:'1999999999',format:'compact'}),'1.9B')
 for(const n of ['-1','9223372036854775808','a','1.3'])assert.throws(()=>integer(n))
 w.metrics['p/comments'].amount='0';assert.throws(check)
 const run={epoch:1,world:'x',target:'me',primary:'d',devices:['d'],changes:[],done:{},animations:[],phase:'Running',start:0,cues:[{id:'test',ms:0,trigger:'time',op:'patch',patch:[k,e]}]}
 assert.ok(ready(run,[],1).some(s=>s.includes('Director')))
 tick(s,run,1);tick(s,run,2)
 assert.equal(run.changes.length,2)
})
