// The host runs this with ingress closed. No public writes, session issuance or Android transport.
import assert from 'node:assert/strict'
import {db,token,matches,type Query} from './db.ts'
import {id,empty,type Row} from '../../packages/contracts/core.ts'
import {mainTypes,batch} from '../../packages/contracts/queue.ts'
import {apply} from './actions.ts'
import {advance,acknowledge,manage,report,presentCards} from './playback.ts'
import {library} from './library.ts'
import {recover} from './access.ts'

const client=await db.connect()
const q:Query=async(sql,params)=>(await client.query(sql,params)).rows
const viewer=id(),device=id(),owner={id:id(),role:'owner'},lease=id()
try{
 await q('BEGIN')
 for(const table of ['project','account','session','trusted_browser','setup_grant','scene','take','device','asset','receiver','queue_revision','playback','card','library_revision','access_audit','outbox']){
   await q('CREATE TEMP TABLE '+table+' (LIKE public.'+table+' INCLUDING ALL) ON COMMIT DROP')
 }
 await q('CREATE TEMP SEQUENCE receipt_seq')
 await q("ALTER TABLE outbox ALTER COLUMN seq SET DEFAULT nextval('pg_temp.receipt_seq')")
 await q("ALTER TABLE access_audit ALTER COLUMN id SET DEFAULT nextval('pg_temp.receipt_seq')")
 await q('SET LOCAL search_path = pg_temp, pg_catalog')
 const s=empty(),at=Date.now(),photo=id(),video=id(),post=id()
 s.profiles=[{id:viewer,username:'neutral',metrics:{}}]
 s.posts=[{id:post,at,assets:[photo],kind:'Post',author:viewer,metrics:{}}]
 const [p]=await q('INSERT INTO project(state) VALUES($1) RETURNING *',[s])
 const admin=(b:Row)=>apply(q,p,owner,b)
 const people=library(p)
 assert.equal(people.length,100)
 assert.equal(people.filter(a=>a.verified).length,50)
 const [bot,...others]=people
 const variant={sha:'a'.repeat(64),size:1,duration:1}
 for(const asset of [photo,video]){
   await q("INSERT INTO asset(id,project,owner,size,sha,video,status,versions) VALUES($1,$2,$3,1,$4,$5,'ready',$6)",[asset,p.id,owner.id,variant.sha,asset===video,{play:variant,poster:variant,small:variant}])
 }
 const generated=others.slice(0,45).map((a,i)=>({id:id(),author:a.id,text:'Neutral line '+i}))
 const publish=(kind:string)=>admin({op:'publish',kind,assets:[kind==='Post'?photo:video],author:bot.id,generated,addTo:[kind==='Post'?'Home':'Reels']})
 const start=performance.now()
 for(const kind of ['Post','Reel']){
   const item=await publish(kind)
   assert.equal(new Set(p.state.comments.filter(c=>c.ref===item.id).map(c=>c.text)).size,45)
 }
 assert.equal(p.state.alerts.length,0)
 assert.equal((await q('SELECT * FROM account')).length,0)
 assert.equal((await admin({op:'inbox',id:viewer,count:18})).count,18)
 assert.equal((await admin({op:'inbox',id:viewer,count:18})).count,0)
 const messages=p.state.messages.length
 await q("INSERT INTO account(id,project,login,role,secret) VALUES($1,$2,'neutral','owner',$3)",[owner.id,p.id,token()])
 const next=token()
 await q('INSERT INTO session(hash,refresh,account) VALUES($1,$2,$3)',[token(),token(),owner.id])
 await recover(q,'neutral',next)
 assert.equal(await matches(next,(await q('SELECT secret FROM account'))[0].secret),true)
 assert.equal((await q('SELECT * FROM session')).length,0)
 await q("INSERT INTO device(id,project,actor,label) VALUES($1,$2,$3,'Isolated')",[device,p.id,viewer])
 await q("INSERT INTO receiver VALUES($1,$2,$3,$4,$5,'',true,true)",[device,viewer,lease,at,at+3600000])
 const rows=mainTypes.map((type,i)=>({type,post,author:others[i].id,text:['message','comment'].includes(type)?'Hello':''}))
 const draft={op:'saveQueue',title:'Test',target:viewer,device,rows,timing:{low:2,high:2}}
 const saved=await admin(draft)
 const play={op:'playQueue',id:saved.id}
 for(const field of ['permission','channel']){
   await q('UPDATE receiver SET '+field+'=false')
   await assert.rejects(manage(q,p,owner,play,at),/Enable notifications/)
   await q('UPDATE receiver SET '+field+'=true')
 }
 await assert.rejects(manage(q,p,owner,play,at+5000),/Connection lost/)
 assert.equal(await report(q,p.id),null)
 const run=(await manage(q,p,owner,play,at)).id
 await assert.rejects(manage(q,p,{role:'operator',id:id()},{op:'queueControl',command:'Stop',run},at))
 assert.equal((await manage(q,p,owner,play,at)).id,run)
 const phone={device,id:viewer}
 for(let i=1;i<=6;i++){
   const now=at+i*2000
   await q('UPDATE receiver SET seen=$1',[now])
   await advance(q,p,now)
   const row=(await report(q,p.id))!.cards.at(-1)
   const c={id:row.event,run,epoch:p.epoch,lease,received:now,posted:now+5,attempt:now+4}
   const ack=(op:string)=>acknowledge(q,p,phone,c,op,now+10)
   await assert.rejects(acknowledge(q,p,{...phone,device:id()},c,'claim',now))
   assert.ok((await ack('claim')).ok)
   assert.equal((await ack('claim')).ok,false)
   await ack('receipt');await ack('receipt')
   if(i===2){
     Object.assign(c,{verb:'Follow back'})
     await ack('action');await ack('action')
     assert.equal(p.state.edges.length,0)
     const phoneView=structuredClone(p.state)
     presentCards(phoneView,viewer)
     assert.equal(phoneView.edges.filter(e=>e.author===viewer&&e.kind==='follow').length,1)
   }
 }
 assert.equal((await report(q,p.id))!.status,'Complete')
 assert.equal(p.state.messages.length,messages+1)
 assert.equal(p.state.comments.length,91)
 const control=(command:string,r=run)=>manage(q,p,owner,{op:'queueControl',command,run:r},at+12001)
 await control('Reset')
 assert.equal(p.state.messages.length,messages)
 assert.equal(p.state.edges.length,0)
 const replay=(await manage(q,p,owner,{...play,replay:true},at+12000)).id
 assert.notEqual(replay,run)
 await control('Pause',replay);await control('Skip',replay);await control('Resume',replay);await control('Stop',replay)
 await advance(q,p,at+16000)
 assert.equal((await report(q,p.id))!.cards.length,1)
 await control('Reset',replay)
 if(process.env.NODE_ENV==='test'){
   for(let i=2;i<100;i++)await publish('Post')
   for(const a of people.slice(0,19))await admin({op:'inbox',id:a.id,count:18})
   const add=(prior:Row[])=>batch(100,mainTypes,people.map(a=>a.id),[post],['Hi'],'scale'+prior.length,prior)
   const first=add([])
   await admin({...draft,rows:first.concat(add(first))})
   await q('UPDATE project SET state=$1',[p.state])
   const [stored]=await q('SELECT state FROM project')
   assert.equal(stored.state.comments.length,4500)
   console.log('100 publications, 4500 comments, 20 inboxes, 200 queue rows. Elapsed ms',Math.round(performance.now()-start),'state JSON bytes',Buffer.byteLength(JSON.stringify(stored.state)))
 }
 await q('ROLLBACK')
 assert.equal((await q('SELECT 1 FROM public.account WHERE id=$1',[owner.id])).length,0)
 console.log('Isolated publication, reception, reset and access checks passed and rolled back')
}finally{
 if(client)await q('ROLLBACK')
 client.release()
 await db.end()
}
