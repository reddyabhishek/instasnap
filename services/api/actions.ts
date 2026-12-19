import {normalizeImport} from '../../packages/contracts/import.ts'
import {check,feed,get,id,profile,roles,setMetric,social,str} from '../../packages/contracts/core.ts'
import {control,prepare,snapshot,story,timeline,trigger} from '../../packages/contracts/takes.ts'
import type {Row,State} from '../../packages/contracts/core.ts'
import {devices,password,sha,token} from './db.ts'
import type {Query} from './db.ts'
import {buildManifest} from './preparation.ts'
import {upload} from './media.ts'
import {parse} from 'csv-parse/sync'
const actorOps=['edge','editPost','editComment','archive','report','share','message','read','publish','comment','profile','open','refresh','upload','complete','chunk']
async function checkMedia(q:Query,p:Row,u:Row,b:Row){
  const ids=b.op==='publish'?b.assets:[b.asset,b.avatar,b.prepared].filter(Boolean)
  check(Array.isArray(ids)&&ids.length<=10,'Choose up to ten files')
  for(const uid of ids){
    const [a]=await q("SELECT * FROM asset WHERE project=$1 AND id=$2 AND status='ready'",[p.id,uid])
    check(a,'Missing or processing asset '+uid)
    check(u.role!=='actor'||a.owner===u.id||b.op==='profile'&&get(p.state.profiles,u.id).avatar===uid||p.run?.target===u.id&&p.run?.prepared===uid,'Access denied',403)
    if(b.op==='publish'){
      check(!a.video||ids.length===1,'Use only photos in a carousel')
      b.video=a.video
    }
    check(!b.avatar||!a.video,'Select an image')
    check(!a.video||a.versions.play.duration<=(b.kind==='Story'?60.05:180.05),'Trim the video')
  }
}
async function archive(q:Query,p:Row){
  const r=p.run
  r.acknowledgements=(await devices(q)).filter(d=>r.devices.includes(d.id)&&d.epoch===r.epoch)
    .map(({id,cursor,manifest,last,presented,review})=>({id,cursor,manifest,last,presented,review}))
  await q('INSERT INTO take VALUES($1,$2,$3,$4,$5,$6,now())',[r.id,p.id,r.scene,p.epoch,r,p.state])
  p.state=p.workspace;p.workspace=null;p.run=null
}
export async function apply(q:Query,p:Row,u:Row,b:Row,bytes?:Buffer):Promise<Row>{
  const admin=u.role!=='actor',s:State=p.state,r=p.run,now=Date.now(),op=b.op
  check(admin||actorOps.includes(op),'Access denied',403)
  check(!['account','import','settings'].includes(op)||u.role==='owner','Owner required',403)
  if(['upload','complete','chunk'].includes(op))return upload(q,u,p,b,bytes)
  if(!admin&&r)check(r.target===u.id&&r.devices.includes(u.device)&&!['Paused','Cancelled','Stopped','Failed'].includes(r.phase),'Take locked',409)
  await checkMedia(q,p,u,b)
  switch(op){
    case 'account':{
      check(roles.includes(b.role),'Unknown role')
      await q('INSERT INTO account(project,login,secret,role) VALUES($1,$2,$3,$4)',[p.id,str(b.login,100,true).toLowerCase(),await password(b.password),b.role]);break
    }
    case 'settings':new Intl.DateTimeFormat('en',{timeZone:b.zone});s.settings.zone=b.zone;break
    case 'pair':{
      const code=token().slice(0,12)
      await q('INSERT INTO device(project,label,pairing) VALUES($1,$2,$3)',[p.id,str(b.label,80,true),sha(code)])
      return {code}
    }
    case 'revoke':await q('UPDATE device SET revoked=true WHERE id=$1',[b.id]);await q('DELETE FROM session WHERE device=$1',[b.id]);break
    case 'profile':{
      check(!r||!admin,'Stop the take before updating login details')
      if(!admin)b.id=u.id
      const row=profile(s,b,admin)
      if(admin){
        if(!b.id)await q("INSERT INTO account(id,project,login,secret,role) VALUES($1,$2,$3,$4,'actor')",[row.id,p.id,row.username.toLowerCase(),await password(b.password)])
        else await q("UPDATE account SET login=$1,secret=coalesce($2,secret) WHERE id=$3 AND role='actor'",[row.username.toLowerCase(),b.password?await password(b.password):null,row.id])
      }
      return {id:row.id}
    }
    case 'retry':await q("UPDATE asset SET status='queued',error=null WHERE id=$1 AND status='failed'",[b.id]);break
    case 'feed':check(!r,'Use a feed cue during a take');return feed(s,b)
    case 'apply':check(!r,'Playlist pinned');s.settings.apply++;break
    case 'metric':setMetric(get([...s.profiles,...s.posts],b.ref),b.key,b);break
    case 'validate':{
      const cues=timeline(s,b.config)
      const manifest=await buildManifest(q,p.id,s,{...b.config,cues},now)
      return {count:cues.length,bytes:manifest.bytes,duration:Math.max(0,...cues.map(c=>c.ms+(c.duration||0)))}
    }
    case 'scene':{
      check(!r,'Stop the current take')
      const config=b.config
      check(config&&typeof config==="object","Supply a preset")
      await checkMedia(q,p,u,config)
      config.cues=timeline(s,config)
      const uid=id()
      await q('INSERT INTO scene(id,project,title,config,baseline) VALUES($1,$2,$3,$4,$5)',[uid,p.id,str(b.title,100,true),config,snapshot(s)])
      return {id:uid}
    }
    case 'prepare':case 'reset':{
      check(!r||op==='reset'&&r.owner===u.id,'Stop the current take or use its operator')
      const [scene]=await q('SELECT * FROM scene WHERE id=$1',[r?.scene||b.id])
      check(scene,'Select a scene')
      if(r){r.endedPhase=r.phase;r.phase='Reset';await archive(q,p)}
      const {s:next,run}=prepare(scene,p.epoch,u.id)
      run.manifest=await buildManifest(q,p.id,next,run,now)
      run.rehearsal=!!b.rehearsal
      if(run.rehearsal){run.sound=false;run.haptic=false}
      p.workspace=p.state;p.state=next;p.epoch=run.epoch;p.run=run
      return {id:run.id,epoch:p.epoch}
    }
    case 'control':{
      const before=s.events.length
      control(s,r,b.cmd,u.id,now,await devices(q))
      for(const e of s.events.slice(before))await q('INSERT INTO effect(take,cue) VALUES($1,$2)',[r.id,e.id])
      if(b.cmd==='stop'){await archive(q,p);p.epoch++}
      break
    }
    case 'open':case 'refresh':trigger(r,op,b.ref,now,u.id);break
    case 'import':{
      check(!r,'Stop the take first')
      const items:Row[]=b.csv?parse(b.csv,{columns:true,bom:true,skip_empty_lines:true}):b.items
      const old=structuredClone(s)
      for(const item of normalizeImport(items)){
        if(item.op==='profile'&&!item.id)item.password=token()
        await apply(q,p,u,{...item,silent:true,history:true})
      }
      if(b.dry)p.state=old
      return {count:items.length}
    }
    default:{
      if(op==='archive'&&b.table==='profiles'){
        check(admin&&!r,'Stop take first',403)
        await q("UPDATE account SET disabled=true WHERE id=$1 AND role='actor'",[b.ref])
      }
      const actor=admin?b.author||s.profiles.find(x=>!x.archived)?.id:u.id
      const result=social(s,actor,b,story(r,now),{admin,session:u.sessionId,take:!!r,views:r?.views,silent:admin&&b.silent,history:admin&&b.history})
      if(op==='publish'&&!admin)trigger(r,'publish',result.id,now,actor)
      return {id:result.id}
    }
  }
  return {}
}
