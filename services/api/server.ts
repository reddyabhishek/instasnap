import {accessRoutes,fresh} from './access.ts'
import {library,starters} from './library.ts'
import {queues,receiving,report,presentCards} from './playback.ts'
import {page,revision} from './director.ts'
import {resolveWorld} from '../../packages/contracts/director.ts'
import {exportBundle,importBundle} from './portable.ts'
import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import ws from '@fastify/websocket'
import rate from '@fastify/rate-limit'
import files from '@fastify/static'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createReadStream} from 'node:fs'
import {access,mkdir,stat} from 'node:fs/promises'
import {db,devices,emit,matches,persist,sha,token,transaction} from './db.ts'
import {apply} from './actions.ts'
import {root,block,stream,accessible} from './media.ts'
import {check,Problem,visible,formatted} from '../../packages/contracts/core.ts'
import {ready,story,replay} from '../../packages/contracts/takes.ts'
import type {Row} from '../../packages/contracts/core.ts'
export const app=Fastify({bodyLimit:block,logger:false})
const prefix='/api/v1',origin=process.env.ORIGIN||'http://localhost:8080'
const secure=origin.startsWith('https://')
await mkdir(root,{recursive:true})
await app.register(cookie)
await app.register(rate,{max:1800,timeWindow:60000})
await app.register(ws)
app.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_,body,done)=>done(null,body))
app.addHook('onRequest',async(req,reply)=>{
  reply.header('X-Robots-Tag','noindex, nofollow').header('X-Content-Type-Options','nosniff').header('Cache-Control','no-store')
  if(req.headers.origin)check(req.headers.origin===origin,'Origin rejected',403)
  if(req.method==='POST'||req.method==='PUT')check(req.headers['x-instasnap']==='1','Missing request header',403)
})
app.setErrorHandler((err:any,req,reply)=>{
  const status=err.status||err.statusCode||(err.code==='23505'?409:err.code==='22P02'?422:500)
  if(status>=500)console.error(req.id,err.code||err.name)
  reply.code(status).send({code:'IS'+status,message:err instanceof Problem?err.message:status===409?'Already exists':'Request failed',retryable:status>=500,request_id:req.id,fields:err.fields||{}})
})
app.get(prefix+'/health',async()=>({ok:true}))
app.get(prefix+'/ready',async()=>{
  await access(root)
  const r=await db.query("SELECT count(*) FROM heartbeat WHERE seen>now()-interval '10 seconds'")
  check(+r.rows[0].count>=2,'Worker unavailable',503);return {ok:true}
})
const limited={config:{rateLimit:{max:20,timeWindow:60000}}}
app.post(prefix+'/pair',limited,async(req:any)=>{
  const key=token()
  const [d]=(await db.query('UPDATE device SET credential=$1,pairing=NULL WHERE pairing=$2 AND expires>now() AND NOT revoked RETURNING id,project',[sha(key),sha(String(req.body.code))])).rows
  check(d,'Invalid or expired code',403)
  return {...d,key,origin}
})
function issue(reply:any,user:Row,access:string,refresh:string){
  if(user.role==='actor')return {id:user.id,device:user.device,access,refresh,project:user.project}
  const opts={secure,httpOnly:true,sameSite:'strict' as const,path:prefix,maxAge:1209600}
  reply.setCookie('access',access,opts).setCookie('refresh',refresh,opts)
  return {id:user.id,role:user.role}
}
app.post(prefix+'/login',limited,async(req:any,reply)=>transaction(async q=>{
  const b=req.body,actor=!!b.key
  const [u]=await q('SELECT * FROM account WHERE login=$1 AND family=$2 AND NOT disabled',[String(b.login).toLowerCase(),actor?'actor':'admin'])
  check(u&&await matches(b.password,u.secret),'Check your sign-in details',401)
  if(actor){
    const [d]=await q('SELECT * FROM device WHERE credential=$1 AND NOT revoked FOR UPDATE',[sha(b.key)])
    check(d&&(!d.assigned||d.assigned===u.id)&&d.project===u.project,'Pair this phone again',403)
    const [p]=await q('SELECT run FROM project')
    check(!p.run||p.run.target===u.id&&p.run.devices.includes(d.id),'Switching is locked',409)
    u.device=d.id
    await q('DELETE FROM session WHERE device=$1',[d.id])
    await q('UPDATE device SET actor=$1,info=$2 WHERE id=$3',[u.id,{},d.id])
  }
  const access=token(),refresh=token()
  await q('INSERT INTO session(hash,refresh,account,device) VALUES($1,$2,$3,$4)',[sha(access),sha(refresh),u.id,u.device])
  if(!actor){
    await q('UPDATE session SET full_at=now() WHERE hash=$1',[sha(access)])
    await q('UPDATE account SET last_login=now() WHERE id=$1',[u.id])
  }
  return issue(reply,u,access,refresh)
}))
app.post(prefix+'/refresh',async(req:any,reply)=>{
  const access=token(),refresh=token()
  const [u]=(await db.query(`UPDATE session s SET hash=$1,refresh=$2,expires=now()+interval '30 minutes' FROM account a
    WHERE a.id=s.account AND s.refresh=$3 AND until_at>now() AND NOT a.disabled AND (s.device IS NULL OR EXISTS(SELECT FROM device d WHERE d.id=s.device AND NOT d.revoked AND d.actor=s.account)) RETURNING a.id,a.role,a.project,s.device`,[sha(access),sha(refresh),sha(req.body?.refresh||req.cookies.refresh||'')])).rows
  if(!u&&typeof req.body?.key==='string'&&req.body.key.length===64){
    const revoked=await db.query('SELECT 1 FROM device WHERE credential=$1 AND revoked',[sha(req.body.key)])
    if(revoked.rows.length)return reply.code(410).send({message:'Pair again'})
  }
  check(u,'Sign in again',401);return issue(reply,u,access,refresh)
})
async function auth(req:any,admin?:boolean){
  const hash=sha(req.headers.authorization?.replace(/^Bearer /,'')||req.cookies.access||'')
  const [u]=(await db.query(`SELECT a.id,a.role,a.project,s.device,s.hash,s.until_at,s.full_at FROM session s JOIN account a ON a.id=s.account LEFT JOIN device d ON d.id=s.device
    WHERE s.hash=$1 AND s.expires>now() AND s.until_at>now() AND NOT a.disabled AND (s.device IS NULL OR (NOT d.revoked AND d.actor=a.id))`,[hash])).rows
  check(u,'Sign in again',401)
  if(admin!=null)check((u.role!=='actor')===admin,'Access denied',403)
  u.sessionId=sha(u.id+String(u.until_at.getTime()))
  return u
}
accessRoutes(app,auth,issue,secure)
receiving(app,auth)
app.get(prefix+'/admin/inbox/:id',async(req:any)=>{
  const u=await auth(req,true)
  const [p]=(await db.query('SELECT * FROM project WHERE id=$1',[u.project])).rows
  const viewer=req.params.id
  starters(p,viewer)
  return {viewer,rows:p.state.messages.filter(m=>m.starter===viewer&&!m.hidden&&!m.archived)}
})
app.get(prefix+'/admin/director/:kind/:id',async(req:any)=>{
  const u=await auth(req,true)
  check(u.role!=='viewer','Operator required',403)
  return transaction(q=>revision(q,u.project,req.params.id,req.params.kind))
})
app.get(prefix+'/director/list',async(req:any)=>{
  const u=await auth(req,false)
  return transaction(async q=>{
    const [{run}]=await q('SELECT run FROM project WHERE id=$1',[u.project])
    check(run?.world&&run.target===u.id&&run.devices.includes(u.device),'No assigned presentation',403)
    check(req.query.world===run.world&&Number(req.query.epoch)===run.epoch,'Stale revision',409)
    return page(await revision(q,u.project,run.world),run,req.query.list,req.query.after)
  })
})
app.get(prefix+'/admin/manifest',async(req:any,reply)=>{
  const user=await auth(req,true)
  check(user.role==='owner','Owner required',403)
  const path='/crew/manifest.json'
  check(secure&&await stat(path).then(s=>s.isFile(),()=>false),'Manifest unavailable',404)
  return reply.type('application/json').send(createReadStream(path))
})
app.get(prefix+'/admin/release/:variant',async(req:any,reply)=>{
  const user=await auth(req,true)
  check(user.role==='owner','Owner required',403)
  fresh(user)
  const variant=req.params.variant
  check(secure&&['cloud','set'].includes(variant),'Unavailable',404)
  const path='/crew/'+variant+'.apk'
  check(await stat(path).then(s=>s.isFile(),()=>false),'Release unavailable',404)
  return reply.header('Content-Disposition',`attachment; filename="InstaSnap-${variant}.apk"`)
    .type('application/vnd.android.package-archive').send(createReadStream(path))
})
app.post(prefix+'/logout',async(req,reply)=>{
  const u=await auth(req)
  await db.query('DELETE FROM session WHERE hash=$1',[u.hash])
  reply.clearCookie('access',{path:prefix}).clearCookie('refresh',{path:prefix})
  return {ok:true}
})
app.post(prefix+'/delivery',async(req:any)=>{
  const u=await auth(req,false)
  const {id,status}=req.body
  check(['received','posted','opened','denied'].includes(status),'Invalid state')
  await db.query('UPDATE delivery SET status=$1 WHERE account=$2 AND id=$3 AND session=$4',[status,u.id,id,u.hash])
  return {ok:true}
})
app.post(prefix+'/heartbeat',async(req:any)=>{
  const u=await auth(req,false)
  const {push,...info}=req.body
  for(const key of ['id','actor','revoked','credential','label','last'])delete info[key]
  check(JSON.stringify(info).length<=16384,'Invalid heartbeat')
  if(push)await db.query('UPDATE session SET push=$1 WHERE hash=$2',[push,u.hash])
  await db.query('UPDATE device SET info=$1,last_seen=now() WHERE id=$2',[info,u.device])
  return {now:Date.now()}
})
app.get(prefix+'/media/:id/:name',async(req:any,reply)=>{
  const u=await auth(req),{id,name}=req.params
  const [a]=(await db.query("SELECT * FROM asset WHERE id=$1 AND project=$2 AND status='ready'",[id,u.project])).rows
  check(a,'Not found',404)
  if(u.role==='actor'&&a.owner!==u.id){
    const [p]=(await db.query('SELECT run,state FROM project')).rows
    check(!p.run||p.run.target===u.id&&p.run.devices.includes(u.device),'Take restricted',403)
    check(name!=='source'&&(accessible(p.state,u.id,story(p.run,Date.now())).has(id)||p.run?.material?.includes(id)||p.run?.prepared===id&&p.run.target===u.id&&p.run.devices.includes(u.device)),'Access denied',403)
  }
  return stream(req,reply,a,name)
})
app.get(prefix+'/uploads/:id',async(req:any)=>{
  const u=await auth(req)
  const [a]=(await db.query('SELECT id,status,error,ARRAY(SELECT part FROM chunk WHERE asset=id) parts FROM asset WHERE id=$1 AND owner=$2',[req.params.id,u.id])).rows
  check(a,'Not found',404);return a
})
for(const admin of [true,false]){
  const base=prefix+(admin?'/admin':'')
  app.get(base+'/sync',async(req:any)=>{
    const u=await auth(req,admin)
    return transaction(async q=>{
      await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
      const [p]=await q('SELECT id,state,revision,run,epoch,library_clock FROM project WHERE id=$1',[u.project])
      const now=Date.now(),at=story(p.run,now)
      const assigned=p.run?.target===u.id&&p.run.devices.includes(u.device)
      check(admin||!p.run||assigned,'Device not assigned to this take',403)
      const run=admin||assigned?p.run:null
      if(!admin&&run){
        run.playlists=p.state.feeds.filter(f=>!f.draft&&run.cues.some(c=>c.op==='feed'&&c.ref===f.id))
        delete run.owner
      }
      const versions:Row={}
      if(!admin&&!p.run)for(const name of ['Home','Reels','Stories','Search','Following'])if(req.query[name])versions[name]=req.query[name]
      if(!admin&&req.query.library==='1')starters(p,u.id)
      const state=admin?p.state:visible(p.state,u.id,at,versions)
      for(const row of [...state.profiles,...state.posts,...state.comments])for(const m of Object.values<Row>(row.metrics||{}))m.display=formatted(m)
      const [cursor]=await q('SELECT coalesce(max(seq),0) AS seq FROM outbox')
      const result:Row={state,run,role:u.role,id:u.id,project:p.id,epoch:p.epoch,revision:p.revision,at,now,cursor:cursor.seq}
      if(admin){
        result.director=await q('SELECT id,title,kind,created FROM director_revision WHERE project=$1 AND NOT retired ORDER BY created DESC',[p.id])
        result.build={sha:process.env.REVISION||'local',feature:'instasnap-4.0',nativeQueues:p.state.settings.nativeQueues??!process.env.SHOOT_LIMIT,schema:2,api:1}
        result.devices=await devices(q)
        const receivers=await q('SELECT device,actor,seen,deadline,permission,channel,problem FROM receiver')
        for(const phone of result.devices){
          const r=receivers.find(x=>x.device===phone.id&&x.actor===phone.actor)
          phone.receiver=r
          phone.readiness=phone.revoked?'Revoked':!r?phone.nativeVersion?'Start receiving':'Update app or reconnect':r.problem||(+r.deadline<=now?'Session expired':now-r.seen>4000?'Connection lost':'Ready')
        }
        result.bots=library(p)
        result.queues=await queues(q,p.id)
        result.playback=await report(q,p.id)
        result.errors=run?ready(run,result.devices,now):[]
        result.scenes=await q('SELECT id,title,config,created FROM scene WHERE NOT (config ? \'nativeOnly\') ORDER BY created DESC')
        result.takes=await q('SELECT id,scene,epoch,created FROM take ORDER BY epoch DESC')
        result.audit=await q('SELECT seq,actor,type,created,epoch FROM outbox ORDER BY seq DESC LIMIT 100')
        result.assets=await q('SELECT * FROM asset ORDER BY created DESC')
        if(u.role==='owner')result.backups=await q('SELECT backup,count(*) AS files FROM backup_asset GROUP BY backup ORDER BY backup DESC')
        if(u.role==='owner')result.accessAudit=await q('SELECT principal,subject,operation,outcome,created FROM access_audit ORDER BY id DESC LIMIT 100')
        result.admins=await q("SELECT id,login,role,disabled,last_login FROM account WHERE family='admin' AND removed_at IS NULL AND (id=$1 OR $2)",[u.id,u.role==='owner'])
        result.trusted=await q("SELECT id,account,deadline FROM trusted_browser WHERE (account=$1 OR $2) AND deadline>$3",[u.id,u.role==='owner',now])
        if(u.role!=='viewer')result.grants=await q('SELECT d.id,d.label,d.assigned,e.deadline FROM enrolment e JOIN device d ON d.id=e.device WHERE e.deadline>$1',[now])
        result.push=process.env.PUSH_ENABLED==='true'
        result.delivery=await q('SELECT id,status,created FROM delivery ORDER BY created DESC LIMIT 30')
      }else{
        const ids=accessible(p.state,u.id,at)
        if(run?.prepared)ids.add(run.prepared)
        if(run?.world){
          const w=await revision(q,u.project,run.world)
          run.material.forEach(a=>ids.add(a))
          const view=resolveWorld(p.state,w,u.id,run.changes)
          for(const row of [...state.posts,...state.profiles]){
            Object.assign(row,w.appearance[row.id]||{})
            row.metrics??={}
            for(const [key,m] of Object.entries(view.numbers))if(key.startsWith(row.id+'/'))row.metrics[key.split('/')[1]]=m
          }
          result.view=view
          if(req.query.world!==run.world){
            const {people,comments,threads,lists,appearance,recent,tags}=w
            result.world={id:run.world,people,comments,threads,lists,appearance,recent,tags}
          }
          delete run.changes
        }
        delete state.settings.directorDefaults
        result.assets=await q("SELECT id,video,versions FROM asset WHERE status='ready' AND id=ANY($1::uuid[])",[[...ids]])
      }
      if(!admin&&run)presentCards(state,u.id,result.view)
      return result
    })
  })
  async function write(req:any){
    const u=await auth(req,admin),key=req.headers['idempotency-key']
    check(u.role!=='viewer','Read only',403)
    check(typeof key==='string'&&key.length>=8&&key.length<=160,'Supply Idempotency-Key')
    const bytes=Buffer.isBuffer(req.body)?req.body:undefined
    const b=bytes?{op:'chunk',...req.params,sha:req.headers['x-checksum'],epoch:Number(req.headers['x-epoch'])}:req.body
    check(typeof b?.op==='string'&&/^[a-zA-Z]{2,20}$/.test(b.op),'Invalid operation')
    if(b.op==='account')fresh(u)
    const hash=sha(JSON.stringify(b)+(bytes?sha(bytes):''))
    return transaction(async q=>{
      const [p]=await q('SELECT * FROM project WHERE id=$1 FOR UPDATE',[u.project])
      check((await q('SELECT 1 FROM session WHERE hash=$1 AND account=$2',[u.hash,u.id])).length,'Session ended',401)
      if(['testCard','playQueue'].includes(b.op))check(p.state.settings.nativeQueues??!process.env.SHOOT_LIMIT,'Native queues disabled')
      const [prev]=await q('SELECT hash,result FROM mutation WHERE account=$1 AND key=$2',[u.id,key])
      if(prev)return replay(prev,hash)
      check(b.epoch===p.epoch,'Take changed. Refresh first.',409)
      if(admin&&!['upload','chunk','complete','control','reset','preview','queueControl','playQueue'].includes(b.op)&&String(b.expected_revision)!==String(p.revision)){
        const row=[...p.state.profiles,...p.state.posts,...p.state.comments,...p.state.messages].find(x=>x.id===(b.id||b.ref))
        const changes=row?Object.fromEntries(Object.keys(b).filter(k=>Object.hasOwn(row,k)&&JSON.stringify(row[k])!==JSON.stringify(b[k])).map(k=>[k,{current:row[k],proposed:b[k]}])):{}
        throw Object.assign(new Problem('Updated elsewhere. Refresh revision '+p.revision,409),{fields:changes})
      }
      if(b.project)check(b.project===p.id,'Wrong project',409)
      if(b.take)check(b.take===p.run?.id,'Wrong take',409)
      if(b.op==='reset')check(p.run,'No active take',409)
      if(b.op==='control')check(p.run&&p.run.id===b.take,'Wrong take',409)
      if(!admin){
        check(!p.run||p.run.target===u.id&&p.run.devices.includes(u.device),'Device not assigned to this take',403)
        const [active]=await q('SELECT 1 FROM session WHERE hash=$1 AND account=$2',[u.hash,u.id])
        check(active,'Session ended',401)
      }
      if(['prepare','reset'].includes(b.op))check(!(await q("SELECT 1 FROM playback WHERE ended IS NULL")).length,'End playback first',409)
      if(b.op==='import'&&b.dry)await q('SAVEPOINT preview')
      const count=p.state.alerts.length
      const result=await apply(q,p,u,b,bytes)
      if(['preview','checkWorld','checkQueue'].includes(b.op))return result
      if(b.op==='import'&&b.dry){await q('ROLLBACK TO preview');return result}
      if(['upload','complete','chunk','retry','pair'].includes(b.op))await emit(q,p,b.op,u.id)
      else await persist(q,p,b.op,u.id)
      if(!p.run&&!b.silent&&process.env.GOOGLE_APPLICATION_CREDENTIALS&&b.op!=='control')for(const n of p.state.alerts.slice(count))
        await q("INSERT INTO delivery(id,account,session,status) SELECT $1,$2,hash,'queued' FROM session WHERE account=$2 AND push IS NOT NULL ON CONFLICT DO NOTHING",[n.id,n.to])
      if(!['pair','enrolment'].includes(b.op))await q('INSERT INTO mutation(account,key,hash,result) VALUES($1,$2,$3,$4)',[u.id,key,hash,result])
      return result
    })
  }
  app.post(base+'/actions',write)
  app.put(base+'/uploads/:id/:part',write)
}
app.get(prefix+'/admin/records/:table',async(req:any)=>{
  const u=await auth(req,true),{table}=req.params
  check(['profiles','posts','comments','messages','alerts','edges','feeds'].includes(table),'Unknown collection')
  const limit=Math.min(100,Math.max(1,Number.parseInt(req.query.limit)||30))
  const [p]=(await db.query('SELECT revision,state->$1::text AS rows FROM project WHERE id=$2',[table,u.project])).rows
  const [version,offset]=(req.query.after||p.revision+'.0').split('.')
  check(version===String(p.revision)&&/^\d+$/.test(offset),'Collection changed. Refresh first.',409)
  const items=p.rows.slice(+offset,+offset+limit),end=+offset+items.length
  return {items,next:end<p.rows.length?version+'.'+end:null,revision:version}
})
app.get(prefix+'/admin/history',async(req:any)=>{
  const u=await auth(req,true)
  const limit=Math.min(100,Math.max(1,parseInt(req.query.limit)||30))
  const before=req.query.before||'9223372036854775807'
  check(/^\d{1,19}$/.test(before),'Invalid cursor')
  const {rows}=await db.query('SELECT seq,actor,type,created,epoch FROM outbox WHERE project=$1 AND seq<$2 ORDER BY seq DESC LIMIT $3',[u.project,before,limit])
  return {items:rows,next:rows.length===limit?rows.at(-1).seq:null}
})
app.addContentTypeParser('application/x-tar',(_,stream,done)=>done(null,stream))
app.get(prefix+'/admin/bundle',async(req:any,reply)=>{
  const owner=await auth(req,true);fresh(owner)
  const bundle=await exportBundle(owner,req.query.take)
  return reply.type('application/x-tar').header('Content-Disposition','attachment; filename="instasnap-'+(req.query.take?'take':'project')+'.tar"').send(bundle)
})
app.post(prefix+'/admin/bundle',async(req:any)=>{
  check(req.headers['content-type']==='application/x-tar','Supply a project archive')
  const owner=await auth(req,true);fresh(owner)
  return importBundle(owner,req.body,req.query.dry==='1',req.headers['idempotency-key'])
})
app.get(prefix+'/admin/export',async(req:any)=>{
  const u=await auth(req,true);check(u.role==='owner','Owner required',403);fresh(u)
  return transaction(async q=>{
    const [project]=await q('SELECT id,state,epoch FROM project')
    const assets=await q('SELECT id,video,versions,sha,size,created,take,device FROM asset')
    const takes=await q('SELECT * FROM take WHERE ($1::uuid IS NULL OR id=$1)',[req.query.take||null])
    return {schema:1,project,assets,takes,scenes:await q('SELECT * FROM scene')}
  })
})
app.get(prefix+'/events',{websocket:true},(socket,req:any)=>{
  let cursor=String(req.query.after||0),busy=false
  const timer=setInterval(async()=>{
    if(busy)return
    busy=true
    try{
      const u=await auth(req)
      const rows=(await db.query('SELECT * FROM outbox WHERE project=$1 AND seq>$2 ORDER BY seq LIMIT 100',[u.project,cursor])).rows
      for(const e of rows){
        socket.send(JSON.stringify({event_id:e.id,project_id:e.project,take_id:e.take,epoch:e.epoch,stream_sequence:e.seq,type:u.role==='actor'?'sync':e.type,entity_id:e.project,entity_revision:e.revision,occurred_at:e.created,story_at:null,payload:{}}))
        cursor=e.seq
      }
    }catch{socket.close()}finally{busy=false}
  },180)
  socket.on('close',()=>clearInterval(timer))
})
await app.register(files,{root:resolve('apps/admin/dist')})
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await app.listen({host:process.env.HOST||'127.0.0.1',port:Number(process.env.PORT||8080)})
