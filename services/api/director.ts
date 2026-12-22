import {check,id,str,type Row,type State} from '../../packages/contracts/core.ts'
import {generate,validatePack} from '../../packages/contracts/crowd.ts'
import {blank,validate,resolveWorld} from '../../packages/contracts/director.ts'
import {snapshot,timeline} from '../../packages/contracts/takes.ts'
import type {Query} from './db.ts'
import {buildManifest} from './preparation.ts'

export async function revision(q:Query,project:string,uid:string,kind='world'){
 const [r]=await q('SELECT body FROM director_revision WHERE project=$1 AND id=$2 AND kind=$3',[project,uid,kind])
 check(r,'Unknown '+kind+' revision',404)
 return r.body as Row
}
export function page(w:Row,r:Row,key:string,after?:string){
 const rows=key==='comments'?w.comments:key==='threads'?w.threads:key==='alerts'?w.alerts:key==='people'?w.people:w.lists[key]
 check(Array.isArray(rows),'Unknown list',404)
 const prefix=[r.world,r.epoch,encodeURIComponent(key),''].join('.')
 const offset=after?Number(after.slice(prefix.length)):0
 check(!after||after===prefix+offset&&Number.isSafeInteger(offset)&&offset>=0&&offset<=rows.length&&offset%20===0,'Stale presentation cursor',409)
 return {items:rows.slice(offset,offset+20),next:offset+20<rows.length?prefix+(offset+20):null}
}
export async function pin(q:Query,p:Row,s:State,r:Row,now:number){
 if(!r.world)return
 check(p.state.settings.director===true,'Enable Director Studio in this project first')
 const w=await revision(q,p.id,r.world)
 check(w.viewer===r.target,'Viewer does not match the pinned revision',403)
 const {assets,warnings}=validate(s,w,r,r.date??now)
 r.material=assets;r.warnings=warnings;r.changes=[]
}
export async function studio(q:Query,p:Row,u:Row,b:Row,now:number):Promise<Row>{
 const r=p.run,project=p.id,s=r?p.workspace:p.state
 if(b.op==='perform'){
   check(r?.world&&r.target===u.id&&b.take===r.id&&b.world===r.world,'Wrong presentation',403)
   const w=await revision(q,project,r.world)
   const {action,ref,on,text}=b
   check(['follow','confirm','dismiss','open','read','all','accept','delete','send','commentLike','reply'].includes(action),'Unsupported actor action',403)
   const view=resolveWorld(p.state,w,u.id,r.changes)
   if(['follow','send'].includes(action))check(w.people.some(p=>p.id===ref)||view.relationships[ref]||view.threads.some(t=>t.id===ref),'Not a prepared contact')
   if(['confirm','dismiss','open'].includes(action))check(w.alerts.some(n=>n.id===ref)||r.changes.some(e=>e.action==='notify'&&e.notification.id===ref),'Unknown alert')
   if(action==='commentLike'||action==='follow')check(typeof on==='boolean','Choose the desired state')
   const event={action,ref:str(ref,160),on:!!on,text:str(text,4000),id:id(),at:now,origin:'actor'}
   r.changes.push(event)
   resolveWorld(p.state,w,u.id,r.changes)
   return {id:event.id}
 }
 check(['owner','operator'].includes(u.role),'Operator required',403)
 if(b.op==='directorFlag'){
   check(!r&&u.role==='owner','Owner only, outside a take',403)
   s.settings.director=b.enabled===true
   return {}
 }
 if(b.op==='generateCrowd')return {people:generate(b.options)}
 if(b.op==='retirePack'){
   const retired=await q("UPDATE director_revision SET retired=true WHERE project=$1 AND id=$2 AND kind='pack' RETURNING id",[project,b.id])
   check(retired.length,'Unknown pack');return {}
 }
 if(b.op==='savePack'){
   const {people,license}=b.pack
   const warnings=validatePack(people,s.profiles,license)
   const photos=[...new Set(people.map(p=>p.avatar).filter(a=>!a.startsWith('art:')))]
   if(photos.length)check((await q("SELECT id FROM asset WHERE project=$1 AND id=ANY($2::uuid[]) AND NOT video AND status='ready'",[project,photos])).length===photos.length,'Wait for approved images to finish processing')
   const registry=await q('SELECT username,identity FROM director_name WHERE project=$1',[project])
   const names=new Map(registry.map(x=>[x.username,x.identity]))
   check(new Set([...names.values(),...people.map(p=>p.id)]).size<=5000,'Project limit of 5,000 people')
   for(const x of people)check(!names.has(x.username.toLowerCase())||names.get(x.username.toLowerCase())===x.id,'Reserved username '+x.username)
   await q(`INSERT INTO director_name SELECT $1,lower(p->>'username'),p->>'id' FROM jsonb_array_elements($2::jsonb) p ON CONFLICT DO NOTHING`,[project,JSON.stringify(people)])
   const uid=id()
   await store(q,project,uid,'pack',b.title,b.pack)
   return {id:uid,count:people.length,warnings}
 }
 if(b.op==='defaults'){
   check(!r,'Stop the active take first')
   s.settings.directorDefaults=b.metrics
   validate(s,{...blank(),metrics:b.metrics},{target:b.target},now)
   return {}
 }
 const pack=b.pack?await revision(q,project,b.pack,'pack'):null
 const config={...b.config,queue:false,world:id()}
 check(!/"(password|credential|token|secret|access|session|authorization|refresh)"\s*:/i.test(JSON.stringify(config)),'Remove credentials from scene')
 check(!config.offset||Number.isInteger(config.offset)&&config.offset>=0&&config.offset<100000,'Invalid scroll offset')
 check(!config.material&&!config.changes,'Runtime fields are reserved')
 const w:Row={...blank(),...b.draft,viewer:config.target,pack:b.pack,people:pack?.people||[],license:pack?.license}
 w.metrics={...Object.fromEntries(Object.entries<Row>(s.settings.directorDefaults||{}).map(([k,m])=>[k,{...m,source:'project'}])),...w.metrics}
 const {assets,warnings}=validate(s,w,config,config.date??now)
 config.cues=timeline(s,config)
 const patches=config.cues.filter(c=>c.op==='patch').flatMap(c=>c.patch)
 if(patches.length){
   const test=structuredClone(w)
   for(const e of patches){
     check(['keyframe','notify','swap','typing','incoming','append','reply','follow','badge','state'].includes(e.action),'Unsupported cue patch')
     if(e.action==='notify')test.alerts.push(e.notification)
     if(e.action==='keyframe')test.metrics[e.ref]={...test.metrics[e.ref],...e.policy}
     if(e.action==='swap')test.lists[e.ref]=e.rows
     if(e.action==='badge')test.badges[e.ref]=e.policy
     if(e.action==='typing')check(test.threads.some(t=>t.id===e.ref)&&Number.isInteger(e.until)&&e.until<=1800000&&e.until>=0,'Invalid typing deadline')
     if(e.action==='state')test.states[e.ref]=e.on
     if(e.action==='incoming')check(!e.asset&&!e.post&&test.threads.some(t=>t.id===e.ref),'Prepare the incoming text thread')
   }
   validate(s,test,config,config.date??now)
   const projected=resolveWorld(s,w,config.target,patches)
   for(const e of patches)if(e.action==='notify')e.alert=projected.alerts.find(n=>n.id===e.notification.id)
 }
 const manifest=await buildManifest(q,project,s,{...config,material:assets},now)
 if(b.op==='checkWorld')return {warnings,bytes:manifest.bytes,count:w.comments.length}
 check(b.op==='publishWorld','Unknown Studio action')
 const uid=id()
 await store(q,project,config.world,'world',b.title,w)
 await q('INSERT INTO scene(id,project,title,config,baseline) VALUES($1,$2,$3,$4,$5)',[uid,project,b.title,config,snapshot(s)])
 return {id:uid,world:config.world,warnings}
}
async function store(q:Query,project:string,uid:string,kind:string,title:string,body:Row){
 const raw=JSON.stringify(body)
 check(Buffer.byteLength(raw)<=6*1024*1024,'Revision exceeds 6 MiB')
 check(!/"(password|credential|token|secret|access|session|authorization|refresh)"\s*:/i.test(raw),'Remove credentials from revision')
 await q('INSERT INTO director_revision(id,project,kind,title,body) VALUES($1,$2,$3,$4,$5)',[uid,project,kind,str(title,100,true),raw])
}
