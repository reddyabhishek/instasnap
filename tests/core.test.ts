import test from 'node:test'
import assert from 'node:assert/strict'
import {empty,profile,social,metric,formatted,setMetric,value,feed,search,visible,interpolate,id} from '../packages/contracts/core.ts'
import type {Row} from '../packages/contracts/core.ts'
import {prepare,snapshot,control,tick,trigger,ready,replay,timeline,story} from '../packages/contracts/takes.ts'
function setup(){
 const s=empty()
 const [a,b,c]=['one','two','three'].map(username=>profile(s,{username,name:'ପରୀକ୍ଷା परीक्षण 📷'},true).id)
 const post=social(s,a,{op:'publish',kind:'Reel',assets:[id()],video:true,caption:'#ପରୀକ୍ଷା'},100)
 const device={id:id(),last:0,actor:a,epoch:1,cached:true,build:1,uncertainty:20,foreground:true,free:3000000000}
 const config:Row={target:a,devices:[device.id],primary:device.id,date:500,freeze:true,cues:[]}
 const run=(cues:Row[])=>{
   const x=prepare({id:id(),baseline:snapshot(s),config:{...config,cues}},0,'owner')
   control(x.s,x.run,'arm','owner',0,[device]);control(x.s,x.run,'start','owner',0,[device])
   return x
 }
 return {s,a,b,c,post,device,config,run}
}
test('Empty boot, Unicode and case-insensitive uniqueness',()=>{
 assert.equal(empty().posts.length,0)
 const {s,b}=setup()
 assert.equal(search(s,'TWO').profiles[0].id,b)
 assert.equal(search(s,'ପରୀକ୍ଷା').posts.length,1)
 assert.throws(()=>profile(s,{username:'TWO',name:'x'},true))
})
test('AC02 feed duplicates have distinct identities, draft does not unpin',()=>{
 const {s,a,b,post}=setup()
 const f=feed(s,{name:'Reels',entries:[{post:post.id},{post:post.id}],publish:true})
 const base=snapshot(s)
 assert.notEqual(f.entries[0].id,f.entries[1].id)
 feed(s,{name:'Reels',entries:[]})
 for(const actor of [a,b])assert.deepEqual(visible(s,actor,0).feeds,[f])
 feed(s,{name:'Reels',entries:[],publish:true})
 assert.deepEqual(visible(base,a,0).feeds,[f])
 assert.deepEqual(visible(s,a,0,{Reels:f.id}).feeds,[f])
})
test('AC04/21 ten resets preserve exact baseline, recordings and earlier deltas',()=>{
 const {s,a,b,config,post}=setup()
 for(const [k,n] of Object.entries({views:40,likes:5,comments:1}))setMetric(post,k,{mode:'add',amount:n})
 const scene={id:id(),config,baseline:snapshot(s)}
 const ids=new Set()
 for(let n=0;n<10;n++){
   const x=prepare(scene,n,'op')
   ids.add(x.run.id)
   assert.deepEqual(['views','likes','comments'].map(k=>formatted(metric(x.s.posts[0],k))),['40','5','1'])
   social(x.s,a,{op:'edge',kind:'view',on:true,ref:post.id},0,{take:true})
   assert.equal(value(metric(x.s.posts[0],'views')),'40')
   social(x.s,b,{op:'comment',ref:post.id,text:'◯'},0)
   assert.equal(x.s.posts[0].assets[0],post.assets[0])
 }
 assert.equal(ids.size,10);assert.equal(s.comments.length,0)
})
test('AC05 decimal precision, truncation, overrides, negative floor',()=>{
 for(const [n,label] of [['999','999'],['1000','1K'],['999999','999.9K'],['1000000','1M'],['2100000','2.1M'],['9223372036854775807','9223372036854.7M']]){
  const x={};setMetric(x,'views',{mode:'lock',amount:n});const m=metric(x,'views')
  assert.equal(formatted(m),label);m.label='◆';assert.equal(formatted(m),'◆');assert.equal(value(m),n)
 }
 assert.equal(interpolate('0','-3',1,2),'-2')
})
test('AC06/12/31 history sorts, stays unanswered and is private',()=>{
 const {s,a,b,c}=setup()
 for(let i=5;i>0;i--)social(s,a,{op:'message',to:b,at:i,text:'◯'},0,{history:true,silent:true})
 social(s,a,{op:'message',to:b,text:'◯'},6)
 assert.deepEqual(visible(s,b,0).messages.map(m=>m.at),[1,2,3,4,5,6])
 assert.ok(s.messages.every(m=>!m.read&&m.created>m.at&&m.author===a))
 assert.equal(visible(s,c,0).messages.length+visible(s,c,0).alerts.length,0)
 assert.equal(s.alerts.length,1)
})
test('AC10/14 like retries, unlike, reply, mention dedup, share once',()=>{
 const {s,a,b,c,post}=setup()
 const action={op:'edge',kind:'like',ref:post.id,on:true}
 for(const on of [true,true,false,false])social(s,b,{...action,on},0)
 assert.equal(s.alerts.length,1);assert.equal(value(metric(post,'likes')),'0')
 social(s,a,action,0);assert.equal(s.alerts.length,1)
 const comment=social(s,b,{op:'comment',ref:post.id,text:'@one @one'},0)
 social(s,c,{op:'comment',ref:post.id,parent:comment.id,text:'@two'},0)
 assert.deepEqual(s.alerts.map(n=>n.to),[a,a,b])
 social(s,a,{op:'share',ref:post.id,to:[b,c]},0)
 assert.equal(s.messages.length,2);assert.equal(value(metric(post,'shares')),'1')
})
test('AC13/15/26 finite queue, serialize and replay after restart',()=>{
 const {run,b,post}=setup()
 const cues=Array.from({length:1000},(_,i)=>({op:'comment',author:b,ref:post.id,ms:i*100,text:String(i)}))
 const x=run(cues)
 tick(x.s,x.run,7400);assert.equal(x.s.comments.length,50)
 const y=JSON.parse(JSON.stringify(x))
 tick(y.s,y.run,102400);tick(y.s,y.run,102400)
 assert.equal(y.s.alerts.length,1000);assert.deepEqual(y.s.comments.map(c=>c.text),cues.map(c=>c.text))
})
test('AC16 logical clock pauses interpolation and cancel retains effects',()=>{
 const {run,device,b,post}=setup()
 const x=run([{op:'animate',ref:post.id,key:'views',amount:'100',ms:0,duration:1000},{op:'comment',author:b,ref:post.id,ms:100,text:'◯'},{op:'comment',author:b,ref:post.id,ms:900,text:'△'}])
 const views=()=>value(metric(x.s.posts[0],'views'))
 control(x.s,x.run,'pause','owner',3000,[device]);tick(x.s,x.run,4000);assert.equal(views(),'50')
 control(x.s,x.run,'resume','owner',4000,[device]);tick(x.s,x.run,4100);assert.equal(views(),'60')
 control(x.s,x.run,'cancel','owner',4100,[device]);tick(x.s,x.run,8000);assert.equal(x.s.comments.length,1)
})
test('AC18/19 explicit refresh steps and first publication binding',()=>{
 const {run,post,config,a}=setup()
 config.upload=true
 const x=run([{op:'counter',key:'views',amount:'1',trigger:'refresh',match:'Home',ref:post.id},{op:'counter',key:'views',amount:'2',trigger:'refresh',match:'Home',ref:post.id},{op:'counter',key:'views',amount:'3',trigger:'publish',ref:'$upload'}])
 trigger(x.run,'refresh','Reels',3000);tick(x.s,x.run,3000);assert.equal(x.s.events.length,0)
 trigger(x.run,'refresh','Home',3100);tick(x.s,x.run,3100);assert.equal(x.s.events.length,1)
 const p=social(x.s,a,{op:'publish',assets:[id()],kind:'Post'},0)
 trigger(x.run,'publish',p.id,3200);trigger(x.run,'publish',post.id,3400);tick(x.s,x.run,3500)
 assert.equal(value(metric(p,'views')),'3');assert.equal(value(metric(x.s.posts[0],'views')),'1')
})
test('AC22/23 replay guards, preflight and cue validation',()=>{
 const {s,config,device}=setup(),r=prepare({config,baseline:s},0,'o').run
 assert.equal(ready(r,[device],0).length,0)
 assert.deepEqual(ready(r,[{...device,androidVersionCode:42}],0),[])
 assert.ok(ready({...r,permissions:['camera']},[{...device,epoch:0,build:2,free:0}],7000).length>=5)
 assert.throws(()=>timeline(s,{...config,cues:[{op:'eval'}]}))
 assert.throws(()=>control(s,r,'arm','other',0,[device]))
 assert.deepEqual(replay({hash:'x',result:{epoch:3}},'x'),{epoch:3})
 assert.throws(()=>replay({hash:'x'},'y'))
})
test('AC29 unique view, expiry and frozen clock',()=>{
 const {s,a,b,run}=setup(),p=social(s,a,{op:'publish',kind:'Story',assets:[id()]},0)
 for(let i=0;i<2;i++)social(s,b,{op:'edge',kind:'storyView',ref:p.id,on:true},0)
 assert.equal(value(metric(p,'views')),'1')
 assert.equal(visible(s,a,86400000).posts.length,1)
 assert.equal(visible(s,a,story(run([]).run,86400000)).posts.length,2)
})
test('AC09 carousel capacity, tags and unknown mentions',()=>{
 const {s,a,b}=setup()
 const body={op:'publish',kind:'Post',assets:Array.from({length:10},id),tags:[b],caption:'@unknown #फोटो 🟩'}
 social(s,a,body,0)
 assert.equal(s.alerts.length,1)
 assert.equal(s.alerts[0].to,b)
 assert.throws(()=>social(s,a,{...body,assets:[...body.assets,id()]},0))
 assert.throws(()=>social(s,a,{...body,caption:'#one '.repeat(31)},0))
})
test('AC10 bookmarks are private, follows and reposts do not edit playlists',()=>{
 const {s,a,b,c,post}=setup()
 for(const [kind,ref] of [['follow',a],['save',post.id],['repost',post.id]]){
   for(let i=0;i<2;i++)social(s,b,{op:'edge',kind,ref,on:true},0)
 }
 assert.equal(visible(s,c,0).edges.length,2)
 assert.equal(visible(s,b,0).edges.length,3)
 assert.equal(s.feeds.length,0)
 assert.equal(s.alerts.length,2)
 assert.throws(()=>social(s,c,{op:'archive',table:'posts',ref:post.id},0))
 assert.throws(()=>social(s,c,{op:'alert',to:a,text:'x'},0))
})
test('AC16 manual cue fires once and cancel does not erase earlier notifications',()=>{
 const {run,device,b}=setup()
 const x=run([{op:'alert',author:b,trigger:'manual',text:'◯',ms:0}])
 control(x.s,x.run,'fire','owner',3000,[device])
 control(x.s,x.run,'fire','owner',3100,[device])
 control(x.s,x.run,'cancel','owner',3200,[device])
 assert.equal(x.s.alerts.length,1)
 assert.throws(()=>control(x.s,x.run,'resume','owner',3300,[device]))
})
test('AC30 import validation rejects invalid rows, credentials and case collisions',async()=>{
 const {normalizeImport}=await import('../packages/contracts/import.ts')
 const {s,a,b}=setup()
 const original=snapshot(s)
 const msg={op:'message',author:a,to:b,at:'3000',read:'false',text:'◯'}
 const valid=normalizeImport([msg,msg])
 assert.equal(valid.length,2)
 assert.equal(valid[0].read,false)
 assert.equal(valid[1].at,3000)
 for(const invalid of [{...msg,at:'bad'},{...msg,to:'unknown'},{...msg,password:'x'},{...msg,read:'no'},{op:'feed',entries:'{}'}]){
   assert.throws(()=>normalizeImport([msg,invalid]))
 }
 assert.throws(()=>normalizeImport([{op:'profile',username:'a'},{op:'profile',username:'A'}]))
 assert.deepEqual(snapshot(s),original)
})

test('AC13/16/26 queue completion, identical cue IDs, dependent keyframes after scheduler delay',()=>{
 const {config,run,b,post}=setup()
 config.queue=true
 const x=run([
   {op:'animate',ref:post.id,key:'views',amount:'100',duration:1000,ms:0},
   {op:'animate',ref:post.id,key:'views',amount:'200',duration:1000,ms:500},
   {op:'comment',ref:post.id,author:b,text:'◇',ms:500}
 ])
 tick(x.s,x.run,3500)
 assert.equal(value(metric(x.s.posts[0],'views')),'125')
 assert.equal(x.s.comments[0].id,x.run.cues[2].id)
 assert.equal(x.s.alerts[0].id,x.s.comments[0].id)
 tick(x.s,x.run,4000)
 assert.equal(x.run.phase,'Completed')
 assert.equal(tick(x.s,x.run,5000),false)
})
test('AC18 prerequisites, optional observer, fresh bundle required after reset',()=>{
 const {config,run,b,post,device}=setup()
 const observer=id()
 config.devices.push(observer);config.optional=[observer]
 const x=run([{op:'comment',author:b,text:'□',ref:post.id,trigger:'refresh',match:'Home',allOf:[{type:'refresh',match:'Home'},{type:'open',match:post.id}]}])
 trigger(x.run,'refresh','Home',2600);tick(x.s,x.run,2600);assert.equal(x.s.comments.length,0)
 trigger(x.run,'open',post.id,2800);tick(x.s,x.run,2800);assert.equal(x.s.comments.length,1)
 trigger(x.run,'open',post.id,3000);tick(x.s,x.run,3000);assert.equal(x.s.comments.length,1)
 x.run.manifest={digest:'next'}
 assert.equal(ready(x.run,[{...device,manifest:'old'}],3000).length,1)
})
test('AC21 promoted results are selective, silent, and leave both snapshots unchanged',async()=>{
 const {promote}=await import('../packages/contracts/promotion.ts')
 const {s,a,b,post}=setup(),take=structuredClone(s)
 const c=social(take,b,{op:'comment',text:'◇',ref:post.id},100)
 social(take,b,{op:'message',to:a,text:'□'},100)
 const next=promote(s,take,[c.id])
 assert.equal(next.comments.length,1);assert.equal(next.messages.length+next.alerts.length,0)
 assert.equal(s.comments.length,0);assert.equal(take.messages.length,1)
 assert.equal(value(metric(next.posts[0],'comments')),'1')
})
test('AC23 manifest includes pinned feed, prepared upload and private attachments only for assigned actor',async()=>{
 const {requiredAssets}=await import('../services/api/preparation.ts')
 const {s,a,b,c,config,post}=setup()
 feed(s,{name:'Reels',entries:[{post:post.id}],publish:true})
 const mail=id(),other=id(),prepared=id()
 social(s,b,{op:'message',to:a,asset:mail},0)
 social(s,b,{op:'message',to:c,asset:other},0)
 social(s,c,{op:'publish',kind:'Post',assets:[id()]},0)
 assert.deepEqual(requiredAssets(s,{...config,prepared},0),[post.assets[0],mail,prepared].sort())
})
