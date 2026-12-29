import {grant} from './access.ts'
import {curate,materialize,totals,starters} from './library.ts'
import {manage,cardAction} from './playback.ts'
import {pin,studio,revision} from './director.ts'
import {candidates,promote} from '../../packages/contracts/promotion.ts'
import {normalizeImport} from '../../packages/contracts/import.ts'
import {check,feed,get,id,profile,roles,setMetric,social,str} from '../../packages/contracts/core.ts'
import {control,prepare,snapshot,story,timeline,trigger} from '../../packages/contracts/takes.ts'
import type {Row,State} from '../../packages/contracts/core.ts'
import {devices,password,sha,token} from './db.ts'
import type {Query} from './db.ts'
import {buildManifest} from './preparation.ts'
import {upload} from './media.ts'
import {parse} from 'csv-parse/sync'
const actorOps=['cardAction','perform','edge','editPost','editComment','archive','report','share','message','read','publish','comment','profile','open','refresh','upload','complete','chunk']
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
  check(!['account','import','settings','deleteAsset','releaseBackup'].includes(op)||u.role==='owner','Owner required',403)
  if(['upload','complete','chunk'].includes(op))return upload(q,u,p,b,bytes)
  if(!admin&&r)check(r.target===u.id&&r.devices.includes(u.device)&&!['Paused','Cancelled','Stopped','Failed','Completed'].includes(r.phase),'Take locked',409)
  if(admin){
    if(op==='enrolment'){
      check(!(await q("SELECT 1 FROM playback WHERE ended IS NULL")).length,'End playback before pairing')
      check(u.role!=='viewer','Operator required',403);return grant(q,p,b)}
    if(['inbox','conversation','bot','totals'].includes(op)){
      await checkMedia(q,p,u,{avatar:b.avatar})
      return curate(q,p,b)
    }
    if(['publish','comment','message','saveQueue','share'].includes(op)){
      const refs=[b.author,...(Array.isArray(b.to)?b.to:[b.to]),...(b.tags||[]),...(b.rows||b.generated||[]).map(x=>x.author)]
      materialize(p,refs)
      for(const a of s.profiles)if(refs.includes(a.id))check(!a.retired,'Restore archived bot first')
    }
  }
  if(!admin&&['message','edge','share'].includes(op)){
    starters(p,u.id)
    materialize(p,[b.ref,...(Array.isArray(b.to)?b.to:[b.to])])
  }
  if(admin&&op==='message'&&b.viewer){
    starters(p,b.viewer)
    if(b.history&&b.seq==null&&b.at!=null){
      // Successive lines at the same story time should stay in writing order.
      b.seq=s.messages.reduce((next,m)=>m.at===b.at&&
        ((m.author===b.author&&m.to===b.to)||(m.author===b.to&&m.to===b.author))
        ?Math.max(next,(m.seq??0)+1):next,0)
    }
  }
  if(!admin&&r?.playback&&op==='edge'&&b.kind==='follow'){
    const n=s.alerts.find(n=>n.author===b.ref&&n.to===u.id&&n.nativeRun===r.playback&&['follow','mutual','accepted','suggested'].includes(n.type))
    if(n&&!s.edges.some(e=>e.kind==='follow'&&e.author===u.id&&e.ref===b.ref)){
      n.following=!!b.on
      return {}
    }
  }
  if(op==='cardAction'){
    check(!admin&&r?.target===u.id&&get(s.alerts,b.id).to===u.id,'Unavailable',403)
    cardAction(p,b.id,b.verb);return {}
  }
  if(['saveQueue','playQueue','queueControl','testCard','checkQueue'].includes(op)){
    check(admin&&u.role!=='viewer','Operator required',403)
    return manage(q,p,u,b)
  }
  if(r?.playback&&['prepare','reset','control'].includes(op)&&!['pause','resume'].includes(b.cmd))check(false,'End notification playback first',409)
  if(['perform','directorFlag','savePack','retirePack','generateCrowd','checkWorld','publishWorld','defaults'].includes(op))return studio(q,p,u,b,story(r,now))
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
    case 'revoke':
      await q('UPDATE device SET revoked=true,pairing=NULL WHERE id=$1 AND project=$2',[b.id,p.id])
      await q('DELETE FROM session WHERE device=$1',[b.id])
      await q('DELETE FROM enrolment WHERE device=$1',[b.id])
      await q('DELETE FROM receiver WHERE device=$1',[b.id])
      break
    case 'profile':{
      check(!r||!admin,'Stop the take before updating login details')
      if(!admin)b.id=u.id
      check(!b.id||!get(s.profiles,b.id).bot,'Bot profiles have no credentials')
      const row=profile(s,b,admin)
      if(admin&&b.policies)totals(s,row,b.policies)
      check(!(await q('SELECT 1 FROM director_name WHERE project=$1 AND username=$2',[p.id,row.username.toLowerCase()])).length,'Reserved crowd username')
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
    case 'preview':case 'promote':{
      check(!r,'Stop the current take first')
      const [old]=await q('SELECT t.state,s.* FROM take t JOIN scene s ON t.scene=s.id WHERE t.id=$1 AND t.project=$2',[b.id,p.id])
      check(old,'Take unavailable',404)
      const rows=candidates(old.baseline,old.state)
      if(op==='preview')return {rows}
      const next=promote(old.baseline,old.state,b.selected)
      const uid=id()
      // Promoted actions must not be fired a second time on replay.
      const config={...old.config,queue:false,cues:old.config.cues.filter(c=>!b.selected.includes(c.id))}
      timeline(next,config)
      await q('INSERT INTO scene(id,project,title,config,baseline) VALUES($1,$2,$3,$4,$5)',[uid,p.id,str(b.title,100,true),config,next])
      return {id:uid,count:b.selected.length}
    }
    case 'releaseBackup':{
      check(!r&&b.confirm===b.backup&&typeof b.backup==='string'&&b.backup.length>0,'Confirm the retired backup ID')
      await q('DELETE FROM backup_asset WHERE backup=$1',[b.backup])
      break
    }
    case 'deleteAsset':{
      check(!r&&b.confirm===b.id,'Stop the take and confirm the full asset ID')
      const [asset]=await q('SELECT * FROM asset WHERE project=$1 AND id=$2 FOR UPDATE',[p.id,b.id])
      check(asset&&['ready','failed'].includes(asset.status),'Asset unavailable or transferring')
      check(!asset.device&&!asset.take&&!asset.options?.originalDevice,'Recordings are retained')
      check(!JSON.stringify(s).includes(asset.id),'Referenced by project content')
      const refs=await q(`SELECT 'preset' AS label FROM scene WHERE strpos(config::text||baseline::text,$1)>0
        UNION ALL SELECT 'take' FROM take WHERE strpos(run::text||state::text,$1)>0
        UNION ALL SELECT 'Director revision' FROM director_revision WHERE strpos(body::text,$1)>0
        UNION ALL SELECT 'Library revision' FROM library_revision WHERE strpos(body::text,$1)>0
        UNION ALL SELECT 'Queue revision' FROM queue_revision WHERE strpos(body::text,$1)>0
        UNION ALL SELECT backup FROM backup_asset WHERE asset::text=$1 LIMIT 1`,[asset.id])
      check(!refs.length,'Retained by '+refs[0]?.label)
      await q('INSERT INTO retired_asset(id,project,operator,versions) VALUES($1,$2,$3,$4)',[asset.id,p.id,u.id,asset.versions])
      await q('DELETE FROM chunk WHERE asset=$1',[asset.id])
      await q('DELETE FROM asset WHERE id=$1',[asset.id])
      break
    }
    case 'bulkArchive':{
      check(!r&&Array.isArray(b.ids)&&b.ids.length>0&&b.ids.length<=100,'Select 1–100 records outside a take')
      for(const ref of b.ids)await apply(q,p,u,{op:'archive',table:b.table,ref})
      return {count:b.ids.length}
    }
    case 'visibility':{
      check(!r&&['posts','comments','messages'].includes(b.table),'Stop the take before changing visibility')
      get(s[b.table],b.ref).hidden=!!b.hidden
      if(b.table==='posts')totals(s,get(s.profiles,get(s.posts,b.ref).author))
      break
    }
    case 'pushTest':{
      check(!r&&process.env.PUSH_ENABLED==='true','Configure native push outside a take')
      const [d]=await q('SELECT s.hash,s.account FROM session s JOIN device d ON d.id=s.device WHERE d.id=$1 AND d.project=$2 AND NOT d.revoked AND s.push IS NOT NULL AND s.until_at>now()',[b.id,p.id])
      check(d,'No registered phone session')
      const alert=get(s.alerts,b.alert)
      check(alert.to===d.account,'Use a notification for this profile')
      await q("INSERT INTO delivery(id,account,session,status) VALUES($1,$2,$3,'queued') ON CONFLICT(id,session) DO UPDATE SET status='queued',created=now()",[alert.id,d.account,d.hash])
      break
    }
    case 'validate':{
      const cues=timeline(s,b.config)
      const manifest=await buildManifest(q,p.id,s,{...b.config,cues},now)
      return {count:cues.length,bytes:manifest.bytes,duration:Math.max(0,...cues.map(c=>c.ms+(c.duration||0)))}
    }
    case 'scene':{
      check(!r,'Stop the current take')
      const config=b.config
      check(!config?.nativeOnly&&!config?.playback&&!s.profiles.find(a=>a.id===config?.target)?.bot,'Choose a real viewer and a supported scene')
      check(!config?.world,'Duplicate this revision in Director Studio')
      check(config&&typeof config==="object","Supply a preset")
      await checkMedia(q,p,u,config)
      check(!JSON.stringify(config).match(/"(password|secret|token|access|credential|session|refreshToken|push|authorization)"\s*:/i),'Do not include credentials in a preset')
      config.cues=timeline(s,config)
      if(config.queue)check(config.cues.length,'Add at least one cue')
      const uid=id()
      await q('INSERT INTO scene(id,project,title,config,baseline) VALUES($1,$2,$3,$4,$5)',[uid,p.id,str(b.title,100,true),config,snapshot(s)])
      return {id:uid}
    }
    case 'prepare':case 'reset':{
      check(!(await q("SELECT 1 FROM asset WHERE status='processing' LIMIT 1")).length,'Wait for media processing before preparing',409)
      check(!r||op==='reset'&&r.owner===u.id,'Stop the current take or use its operator')
      const [scene]=await q('SELECT * FROM scene WHERE id=$1',[r?.scene||b.id])
      check(scene,'Select a scene')
      if(r){r.endedPhase=r.phase;r.phase='Reset';await archive(q,p)}
      if(scene.config.queue)scene.baseline=snapshot(p.state)
      const {s:next,run}=prepare(scene,p.epoch,u.id)
      await pin(q,p,next,run,now)
      run.manifest=await buildManifest(q,p.id,next,run,now)
      run.rehearsal=!!(b.rehearsal??r?.rehearsal)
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
      if(r?.world&&!admin&&op==='message'&&r.changes){
        const world=await revision(q,p.id,r.world)
        check(!world.threads.some(t=>t.id===b.to),'Use the prepared conversation instead')
      }
      const prior=s.edges.some(e=>e.author===actor&&e.ref===b.ref&&e.kind===b.kind)
      const result=social(s,actor,b,story(r,now),{admin,session:u.sessionId,take:!!r,views:r?.views,silent:admin&&b.silent,history:admin&&b.history})
      if(op==='publish'){
        totals(s,get(s.profiles,actor))
        if(admin&&b.generated?.length){
          check(b.kind!=='Story'&&Array.isArray(b.generated)&&b.generated.length<=200,'Check generated comments')
          const keys=new Map()
          result.at=now-b.generated.length*30000
          for(const [i,row] of b.generated.entries()){
            check(row.author!==actor&&!get(s.profiles,row.author).blocked,'Choose another author at comment '+(i+1))
            check(!row.parent||keys.has(row.parent),'Put the parent before its reply')
            const item=social(s,row.author,{op:'comment',ref:result.id,text:row.text,parent:keys.get(row.parent),position:i,pinned:row.pinned},result.at+(i+1)*30000,{silent:true,admin:true})
            keys.set(row.id,item.id)
          }
        }
        for(const name of admin&&b.addTo||[]){
          const entries=s.feeds.find(f=>f.id===s.settings.published[name])?.entries||[]
          feed(s,{name,entries:[...entries,{id:id(),post:result.id}],publish:true})
        }
      }
      if(op==='archive'&&b.table==='posts'){
        const a=s.posts.find(x=>x.id===b.ref)
        if(a)totals(s,get(s.profiles,a.author))
      }
      if(r?.world){
        const change=(ref:string,amount:number)=>r.changes.push({action:'delta',ref,amount,origin:'real',id:id()})
        if(op==='edge'&&!!b.on!==prior&&result.id){
          const field=({follow:'followers',storyView:'views',commentLike:'likes'})[b.kind]||b.kind+'s'
          const ref=b.ref+'/'+field
          const key=actor+'/'+b.kind+'/'+b.ref
          r.applied??={}
          if(b.on||r.applied[key]){
            change(ref,b.on?1:-1)
            if(b.kind==='follow')change(actor+'/following',b.on?1:-1)
          }
          r.applied[key]=!!b.on
          if(actor===r.target)r.changes.push({action:'state',ref:b.kind+'/'+b.ref,on:!!b.on,origin:'real'})
        }
        if(op==='comment'||op==='share')change(b.ref+'/'+(op==='comment'?'comments':'shares'),1)
        if(op==='publish')change(actor+'/posts',1)
      }
      if(op==='publish'&&!admin)trigger(r,'publish',result.id,now,actor)
      return {id:result.id}
    }
  }
  return {}
}
