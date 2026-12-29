import {materialize} from './library.ts'
import {check, get, id, social, bump, type Row} from '../../packages/contracts/core.ts'
import {resolveQueue,schedule,cardRoute} from '../../packages/contracts/queue.ts'
import {prepare,story} from '../../packages/contracts/takes.ts'
import {persist,transaction,type Query} from './db.ts'

export async function queues(q:Query,project:string){
 return q('SELECT DISTINCT ON(series) id,series,body,created FROM queue_revision WHERE project=$1 ORDER BY series,created DESC',[project])
}
export async function report(q:Query,project:string){
 const [run]=await q('SELECT * FROM playback WHERE project=$1 ORDER BY created DESC LIMIT 1',[project])
 if(!run)return null
 const {lease,rows,baseline,...status}=run.body
 return {id:run.id,revision:run.revision,actor:run.actor,device:run.device,ended:run.ended,...status,
   offsets:rows.map(e=>e.offset),cards:await q("SELECT event,dispatched,receipts,detail->>'offset' AS planned FROM card WHERE run=$1 ORDER BY dispatched",[run.id])}
}
async function storeRun(q:Query,x:Row,end=false){
 await q('UPDATE playback SET body=$1,ended=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$3',[x.body,end,x.id])
}
async function live(q:Query,p:Row){return (await q('SELECT * FROM playback WHERE project=$1 AND ended IS NULL FOR UPDATE',[p.id]))[0]}
function freeze(b:Row,now:number,reason:string){
 if(b.status==='Playing')b.remaining=Math.max(0,b.due-now)
 b.status='Paused';b.reason=reason
}
async function ready(q:Query,p:Row,actor:string,device:string,now:number){
 const [d]=await q('SELECT r.* FROM receiver r JOIN device d ON d.id=r.device AND r.actor=d.actor WHERE d.project=$1 AND d.id=$2 AND d.actor=$3 AND NOT d.revoked',[p.id,device,actor])
 check(d,'Install the current APK and start receiving on the assigned phone')
 check(d.permission&&d.channel&&!d.problem,d.problem||'Enable notifications on the phone')
 check(now-Number(d.seen)<4000&&Number(d.deadline)>now,'Connection lost. Restart receiving on the phone')
 return d
}
export async function endPlayback(q:Query,p:Row,x:Row,now:number,reason:string){
 const b=x.body
 b.status=reason
 await storeRun(q,x,true)
 await q("UPDATE card SET receipts=receipts||jsonb_build_object('cancelled',$2::bigint) WHERE run=$1 AND NOT receipts ? 'posted'",[x.id,now])
 if(p.run?.playback!==x.id)return
 if(p.run.nativeOnly){
   await q("INSERT INTO take(id,project,scene,epoch,run,state) VALUES($1,$2,$3,$4,$5,$6)",[p.run.id,p.id,p.run.scene,p.epoch,{...p.run,phase:reason},p.state])
   p.state=p.workspace;p.workspace=null;p.run=null;p.epoch++
 }else{
   delete p.run.playback
   if(reason==='Reset'){
     const ids=new Set(b.rows.map(e=>e.id))
     for(const k of ['messages','comments','alerts','edges'])p.state[k]=p.state[k].filter(e=>!ids.has(e.id)&&e.nativeRun!==x.id)
     for(const [ref,key] of b.deltas||[])bump(get(p.state.posts,ref),key,-1)
   }
 }
}
export async function manage(q:Query,p:Row,u:Row,c:Row,now=Date.now()){
 const x=await live(q,p)
 if(c.op==='saveQueue'){
   const body=resolveQueue(p.state,c,story(p.run,now))
   const series=c.series||id()
   if(c.series){
     const [last]=await q('SELECT id FROM queue_revision WHERE project=$1 AND series=$2 ORDER BY created DESC LIMIT 1',[p.id,series])
     check(last&&last.id===c.previous,'Queue changed. Reload it.',409)
   }
   check((await q('SELECT 1 FROM device WHERE project=$1 AND id=$2 AND actor=$3 AND NOT revoked',[p.id,c.device,c.target])).length,'Check phone assignment')
   const revision=id()
   await q('INSERT INTO queue_revision(id,project,series,body) VALUES($1,$2,$3,$4)',[revision,p.id,series,body])
   return {id:revision,series}
 }
 if(c.op==='playQueue'||c.op==='checkQueue'||c.op==='testCard'){
   const test=c.op==='testCard'
   if(x&&c.op==='playQueue'&&x.revision===c.id)return {id:x.id}
   check(!x,'End the current playback first',409)
   const row=test?null:(await queues(q,p.id)).find(a=>a.id===c.id)
   check(test||row&&!row.body.archived,'Select a saved queue')
   if(row)materialize(p,row.body.rows.map(r=>r.author))
   const draft:Row=test?{device:c.device,target:c.target,rows:[{type:'test',title:'InstaSnap',body:'Test received',test:true}],timing:{lead:1},seed:id()}:resolveQueue(p.state,row!.body,story(p.run,now))
   const {target,device}=draft
   const d=await ready(q,p,target,device,now)
   check(!p.run||!test&&p.run.target===target&&p.run.devices.includes(device)&&p.run.phase==='Running'&&!p.run.playback,'Check active take and phone')
   const seed=c.redraw?id():c.replay?(await q('SELECT body FROM playback WHERE revision=$1 ORDER BY created DESC LIMIT 1',[c.id]))[0]?.body.seed||draft.seed:draft.seed
   const rows:Row[]=schedule(draft.rows,draft.timing,seed).map(e=>({...e,id:id()}))
   check(+d.deadline-now>rows.at(-1)!.offset,'Restart receiving for a longer session')
   const ids=[...new Set(rows.map(e=>e.image).filter(a=>a&&!a.startsWith('cast:')))]
   if(ids.length){
     const files=await q("SELECT id,versions FROM asset WHERE id=ANY($1::uuid[]) AND project=$2 AND status='ready'",[ids,p.id])
     for(const [i,e] of rows.entries())if(ids.includes(e.image)){
       e.asset=files.find(a=>a.id===e.image)
       check(e.asset?.versions[e.picture?'poster':'small'],'Row '+(i+1)+' · Prepare artwork')
     }
   }
   if(c.op==='checkQueue')return {count:rows.length,validated:true}
   const run=id()
   if(!p.run&&!test){
     const config={target,primary:device,devices:[device],route:'Home',cues:[],nativeOnly:true}
     const scene={id:id(),config,baseline:p.state}
     await q('INSERT INTO scene(id,project,title,config,baseline) VALUES($1,$2,$3,$4,$5)',[scene.id,p.id,'Phone rehearsal',config,p.state])
     const {s,run:r}=prepare(scene,p.epoch,u.id)
     p.workspace=p.state;p.state=s;p.run={...r,phase:'Rehearsal',rehearsal:true};p.epoch=r.epoch
   }
   if(p.run)p.run.playback=run
   const body={rows,seed,lease:d.lease,owner:u.id,test,started:now,limit:Math.min(+d.deadline,now+(test?60000:3600000)),index:0,due:now+rows[0].offset,status:'Playing',deltas:[]}
   await q('INSERT INTO playback(id,project,revision,device,actor,epoch,body) VALUES($1,$2,$3,$4,$5,$6,$7)',[run,p.id,row?.id||null,device,target,p.epoch,body])
   return {id:run}
 }
 check(x&&x.id===c.run&&(x.body.owner===u.id||u.role==='owner'),'Select your active queue',409)
 const b=x.body,cmd=c.command
 if(cmd==='Reset'||cmd==='End')await endPlayback(q,p,x,now,cmd)
 else{
   check(!b.claim||now>b.claim+3500,'Wait for the phone to acknowledge this card',409)
   if(cmd==='Pause'&&b.status==='Playing')freeze(b,now,'Operator')
   else if(cmd==='Resume'&&b.status==='Paused'){
     const d=await ready(q,p,x.actor,x.device,now)
     check(!b.waiting,'Delivery unknown. Stop or reset before replay.')
     b.lease=d.lease;b.due=now+Math.max(500,b.remaining);b.status='Playing';b.reason=''
   }else if(cmd==='Skip'&&!b.waiting&&['Playing','Paused'].includes(b.status)){
     const next=b.rows[b.index++]
     await q("INSERT INTO card VALUES($1,$2,$3,$4,jsonb_build_object('skipped',$4::bigint))",[x.id,next.id,next,now])
     if(b.index===b.rows.length)b.status='Complete'
     else {b.remaining=b.rows[b.index].gap*1000;b.due=now+b.remaining}
   }else if(cmd==='Stop'){b.status='Stopped';b.waiting=null}
   else check(false,'Invalid playback transition',409)
   if(cmd==='Stop')await q("UPDATE card SET receipts=receipts||jsonb_build_object('cancelled',$2::bigint) WHERE run=$1 AND NOT receipts ? 'posted' AND NOT receipts ? 'skipped'",[x.id,now])
   await storeRun(q,x)
 }
 return {}
}
export function stage(p:Row,x:Row,e:Row,now:number){
 const s=p.state,at=e.storyAt??story(p.run,now),to=x.actor
 const c:Row={...e,...cardRoute(e),project:p.id,actor:to,device:x.device,epoch:p.epoch,run:x.id,actions:[]}
 if(e.test)return c
 if(e.type==='follow'&&!s.edges.some(a=>a.kind==='follow'&&a.author===to&&a.ref===e.author))c.actions=['Follow back']
 if(['request','messageRequest'].includes(e.type))c.actions=['Confirm','Delete']
 if(c.screen==='Thread')s.messages.push({id:e.id,author:e.author,to,at,seq:0,read:false,text:e.text,request:e.type==='messageRequest',nativeRun:x.id})
 if(c.screen==='Comments'&&!e.existing){
   s.comments.push({id:e.id,ref:e.post,parent:e.parent,text:e.text,author:e.author,at,position:0,nativeRun:x.id})
 }
 const key=({like:'likes',share:'shares',repost:'reposts',comment:'comments',reply:'comments'})[e.type]
 if(key&&e.contribute&&!e.existing){bump(get(s.posts,e.post),key,1);x.body.deltas.push([e.post,key])}
 s.alerts.push({id:e.id,at,to,author:e.author,ref:c.ref,type:e.type,screen:c.screen,post:e.post,destination:c.destination,nativeRun:x.id,sample:e.sample,text:e.body,read:false})
 return c
}
export async function advance(q:Query,p:Row,now:number){
 const x=await live(q,p)
 if(!x)return
 const b=x.body
 if(now>=b.limit||x.epoch!==p.epoch||!b.test&&p.run?.playback!==x.id){
   await endPlayback(q,p,x,now,'Expired')
 }else{
   if(b.status!=='Playing')return
   const [r]=await q('SELECT r.* FROM receiver r JOIN device d ON d.id=r.device AND NOT d.revoked WHERE r.device=$1 AND r.actor=$2',[x.device,x.actor])
   if(!r||r.lease!==b.lease||r.problem||now-r.seen>4000||r.deadline<=now)freeze(b,now,'Connection lost or receiver unavailable')
   else if(!p.run?.nativeOnly&&!b.test&&p.run?.phase!=='Running')freeze(b,now,'Take paused')
   else if(b.waiting){
     if(now-b.sent<5000)return
     freeze(b,now,'Delivery unknown')
   }else if(now>=b.due){
     const e=b.rows[b.index],detail=stage(p,x,e,now)
     await q('INSERT INTO card(run,event,detail,dispatched) VALUES($1,$2,$3,$4)',[x.id,e.id,detail,now])
     b.waiting=e.id;b.sent=now
   }else return
   await storeRun(q,x)
 }
 await persist(q,p,'playback')
}
// Project staged relationships into the phone response only. No account or graph mutation.
export function presentCards(state:Row,viewer:string,view?:Row){
 const seen=new Set(state.edges.map(e=>[e.author,e.kind,e.ref].join('/')))
 for(const n of state.alerts){
   if(!n.nativeRun||n.hidden||n.to!==viewer)continue
   const who=n.author
   function edge(author:string,kind:string,ref:string){
     const k=[author,kind,ref].join('/')
     if(seen.has(k))return
     seen.add(k)
     state.edges.push({id:n.id+'-'+kind+'-'+author,author,kind,ref,at:n.at,nativeRun:n.nativeRun})
   }
   if(n.type==='repost')edge(who,'repost',n.post)
   const follows=['follow','mutual'].includes(n.type)||n.type==='request'&&n.resolved==='Confirm'
   const following=n.following??['mutual','accepted'].includes(n.type)
   if(follows)edge(who,'follow',viewer)
   if(following)edge(viewer,'follow',who)
   if(view&&(follows||following)){
     const rel=view.relationships[who]??={}
     if(follows)rel.follows=true
     if(following)rel.following=true
   }
 }
}
export function cardAction(p:Row,event:string,verb:string){
 const s=p.state,n=get(s.alerts,event)
 check(n.nativeRun&&n.nativeRun===p.run?.playback,'Expired notification',409)
 if(verb==='open'){n.read=true;return}
 n.read=true
 if(verb==='Follow back'){
   check(n.type==='follow','Action unavailable')
   n.following=true
 }else{
   check(['request','messageRequest'].includes(n.type)&&['Confirm','Delete'].includes(verb),'Action unavailable')
   if(!n.resolved){
     if(n.type==='messageRequest')for(const m of s.messages)if(m.author===n.author&&m.to===n.to&&m.request&&m.nativeRun===n.nativeRun){
       m.request=false;m.read=true;if(verb==='Delete')m.hidden=true
     }
     n.resolved=verb;n.confirmed=true;n.read=true;if(verb==='Delete')n.hidden=true}
 }
}
export async function acknowledge(q:Query,p:Row,u:Row,c:Row,op:string,now:number){
 const x=await live(q,p)
 check(x&&x.id===c.run&&x.device===u.device&&x.actor===u.id&&x.epoch===p.epoch&&+c.epoch===p.epoch&&x.body.limit>now,'Expired notification',409)
 const [event]=await q('SELECT * FROM card WHERE run=$1 AND event=$2',[x.id,c.id])
 check(event&&!event.receipts.skipped&&!event.receipts.cancelled,'Unknown notification',409)
 const b=x.body,r=event.receipts
 if(op==='action'){
   check((r.posted||b.claim&&b.waiting===c.id)&&(c.verb==='open'||event.detail.actions.includes(c.verb)),'Action unavailable')
   if(!r[c.verb]){
     if(!b.test)cardAction(p,c.id,c.verb)
     else await endPlayback(q,p,x,now,'Test acknowledged')
     r[c.verb]=now
     await persist(q,p,'cardAction',u.id)
   }
 }else{
   check(c.lease===b.lease,'Expired receiver',409)
   if(op==='claim'){
     if(b.status!=='Playing'||b.waiting!==c.id||now-b.sent>4000||b.claim)return {ok:false}
     check((await ready(q,p,x.actor,x.device,now)).lease===b.lease,'Receiver changed',409)
     b.claim=now;r.received=c.received
   }else if(b.waiting===c.id){
     check(b.claim||c.failure,'No delivery grant')
     for(const k of ['received','attempt','monotonic','posted'])if(Number.isSafeInteger(c[k]))r[k]=c[k]
     r.active=c.active===true
     if(!r.posted||c.failure){r.failure=['Check permission, network and artwork','Android rejected the notification'].includes(c.failure)?c.failure:'Delivery unknown or unavailable';freeze(b,now,r.failure)}
     else{
       b.waiting=null;b.claim=null;b.index++
       if(b.index===b.rows.length)b.status='Complete'
       else b.due=Math.max(now+500,b.due+b.rows[b.index].gap*1000)
     }
   }
   await storeRun(q,x)
 }
 await q('UPDATE card SET receipts=$1 WHERE run=$2 AND event=$3',[r,x.id,c.id])
 return op==='action'?event.detail:{ok:true}
}
export function receiving(app:any,auth:any){
 const path='/api/v1/receiver'
 app.post(path,async req=>{
   const u=await auth(req,false),c=req.body,now=Date.now()
   check(c.actor===u.id&&Number.isFinite(c.remaining)&&c.remaining>0,'Session ended',410)
   const issue=!Number.isSafeInteger(c.clock)?'Check phone clock':!c.permission?'Enable notifications':!c.channel?'Enable Live notifications':Math.abs(now-c.clock)>30000?'Synchronise phone clock':''
   return transaction(async q=>{
     await q(`INSERT INTO receiver(device,actor,lease,seen,deadline,problem,permission,channel)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(device) DO UPDATE SET actor=excluded.actor,lease=excluded.lease,
       seen=excluded.seen,deadline=excluded.deadline,problem=excluded.problem,permission=excluded.permission,channel=excluded.channel`,
       [u.device,u.id,c.lease,now,now+Math.min(3600000,c.remaining),issue,!!c.permission,!!c.channel])
     const [x]=await q('SELECT id,body FROM playback WHERE device=$1 AND actor=$2 AND ended IS NULL',[u.device,u.id])
     const cards=x&&x.body.lease===c.lease&&x.body.waiting&&x.body.status==='Playing'&&!issue?
       await q('SELECT detail FROM card WHERE run=$1 AND event=$2',[x.id,x.body.waiting]):[]
     return {project:u.project,run:x?.id,cards:cards.map(i=>i.detail)}
   })
 })
 app.post(path+'/stop',async req=>{
   const u=await auth(req,false)
   return transaction(async q=>{
     await q('DELETE FROM receiver WHERE device=$1 AND lease=$2',[u.device,req.body.lease])
     return {}
   })
 })
 for(const op of ['claim','receipt','action'])app.post(path+'/'+op,async req=>{
   const u=await auth(req,false),c=req.body,now=Date.now()
   return transaction(async q=>{
     const [p]=await q('SELECT * FROM project WHERE id=$1 FOR UPDATE',[u.project])
     check((await q('SELECT 1 FROM session WHERE hash=$1 AND account=$2',[u.hash,u.id])).length,'Session ended',401)
     return acknowledge(q,p,u,c,op,now)
   })
 })
}
