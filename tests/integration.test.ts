import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash,randomBytes} from 'node:crypto'
import {execFileSync,spawn} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {generate,comments,inbox} from '../packages/contracts/crowd.ts'
import {blank} from '../packages/contracts/director.ts'
const url=process.env.TEST_DATABASE_URL
test('PostgreSQL, API, FFmpeg and access boundaries',{skip:!url,timeout:120000},async t=>{
 const dbUrl=new URL(url!)
 assert.ok(process.env.NODE_ENV==='test'&&dbUrl.pathname.startsWith('/instasnap_test_')&&['localhost','127.0.0.1'].includes(dbUrl.hostname),'Disposable loopback database required')
 const dir=mkdtempSync(join(tmpdir(),'film-test-')),login='test'+randomUUID(),password=randomBytes(16).toString('hex')
 const env={...process.env,DATABASE_URL:url,MEDIA_DIR:dir,PORT:'18189',ORIGIN:'http://localhost:18189',MEDIA_BUCKET:'',GOOGLE_APPLICATION_CREDENTIALS:''}
 execFileSync(process.execPath,['services/api/migrate.ts','owner',login],{env,input:password})
 execFileSync(process.execPath,['services/api/director-smoke.ts'],{env})
 execFileSync(process.execPath,['services/api/live-smoke.ts'],{env,stdio:'inherit'})
 const children=['api/server','worker/jobs','worker/clock'].map(name=>spawn(process.execPath,['services/'+name+'.ts'],{env,stdio:'inherit'}))
 t.after(()=>{for(const p of children)p.kill()})
 const root='http://127.0.0.1:18189/api/v1'
 const headers={'x-instasnap':'1','content-type':'application/json'}
 let cookie='',rev='1'
 async function call(path:string,body?:any,code=200,identity=cookie,key:string=randomUUID()){
   const res=await fetch(root+path,{method:body?'POST':'GET',headers:{...headers,...(identity.startsWith('Bearer ')?{authorization:identity}:{cookie:identity}),'idempotency-key':key},body:body?JSON.stringify(body):undefined})
   const data=await res.json() as any
   assert.equal(res.status,code,path+' '+data.message)
   if(path==='/login'&&data.role)cookie=res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')
   return data
 }
 for(let i=0;i<100;i++){if(await fetch(root+'/ready').then(r=>r.ok,()=>false))break;await sleep(250)}
 await call('/admin/release/set',undefined,401)
 await call('/login',{login,password})
 await call('/admin/release/cloud',undefined,404)
 async function admin(b:any){
   rev=(await call('/admin/sync')).revision
   return call('/admin/actions',{...b,epoch:0,expected_revision:rev})
 }
 const {id}=await admin({op:'profile',username:'fixture',name:'ପରୀକ୍ଷା परीक्षण 🟩',password})
 const {code}=await admin({op:'pair',label:'test'})
 const device=await call('/pair',{code})
 await call('/pair',{code},403)
 const {access}=await call('/login',{login:'fixture',password,key:device.key})
 const actor='Bearer '+access
 await call('/admin/sync',undefined,403,actor)
 const file=join(dir,'bars.mp4')
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','smptebars=size=320x240:rate=25','-t','2','-c:v','libx264',file])
 const data=readFileSync(file),sha=createHash('sha256').update(data).digest('hex')
 const upload=await call('/actions',{op:'upload',epoch:0,size:data.length,sha,video:true},200,actor)
 for(const valid of [false,true]){
   const res=await fetch(root+'/uploads/'+upload.id+'/0',{method:'PUT',headers:{...headers,authorization:actor,'content-type':'application/octet-stream','idempotency-key':randomUUID(),'x-epoch':'0','x-checksum':valid?sha:'broken'},body:data})
   assert.equal(res.status,valid?200:422)
 }
 assert.deepEqual((await call('/uploads/'+upload.id,undefined,200,actor)).parts,[0])
 await call('/actions',{op:'complete',id:upload.id,epoch:0},200,actor)
 for(let i=0;i<80;i++){
   const status=await call('/uploads/'+upload.id,undefined,200,actor)
   if(status.status==='ready')break
   assert.notEqual(status.status,'failed',status.error);await sleep(500)
 }
 const publish={op:'publish',epoch:0,kind:'Reel',assets:[upload.id]},key=randomUUID()
 const post=await call('/actions',publish,200,actor,key)
 assert.deepEqual(await call('/actions',publish,200,actor,key),post)
 await call('/actions',{...publish,caption:'x'},409,actor,key)
 const before=await call('/admin/sync')
 assert.equal(before.state.posts[0].author,id);assert.equal(before.state.feeds.length,0)
 await admin({op:'feed',name:'Reels',entries:[{post:post.id}],publish:true})
 assert.equal((await call('/sync',undefined,200,actor)).state.feeds[0].entries[0].post,post.id)
 const response=await fetch(root+'/media/'+upload.id+'/play',{headers:{authorization:actor,range:'bytes=0-31'}})
 assert.equal(response.status,206);assert.equal((await response.arrayBuffer()).byteLength,32)
 assert.equal(createHash('sha256').update(readFileSync(join(dir,upload.id,'source'))).digest('hex'),sha)
 await admin({op:'account',role:'viewer',login:'observer',password})
 const old=cookie
 await call('/login',{login:'observer',password})
 await call('/admin/actions',{op:'pair',label:'x',epoch:0},403)
 await call('/admin/release/set',undefined,403)
 cookie=old
 const other=await admin({op:'profile',username:'fixture2',name:'◇',password})
 const scene=await admin({op:'scene',title:'Restart',config:{queue:true,devices:[device.id],primary:device.id,target:id,cues:[0,1200,2400].map(ms=>({ms,op:'comment',author:other.id,ref:post.id,text:'▽'}))}})
 const run=await admin({op:'prepare',id:scene.id})
 const prepared=await call('/sync',undefined,200,actor)
 const control=(cmd:string)=>call('/admin/actions',{op:'control',cmd,take:run.id,epoch:run.epoch})
 const beat=()=>call('/heartbeat',{epoch:run.epoch,cached:true,manifest:prepared.run.manifest.digest,foreground:true,free:5000000000,build:1,uncertainty:5},200,actor)
 await beat();await control('arm');await control('start')
 for(let i=0;i<60;i++){if((await call('/admin/sync')).state.comments.length>0)break;await sleep(100)}
 assert.equal((await call('/admin/sync')).state.comments.length,1)
 children[2].kill()
 await sleep(300)
 children.push(spawn(process.execPath,['services/worker/clock.ts'],{env,stdio:'inherit'}))
 for(let i=0;i<60;i++){if((await call('/admin/sync')).run.phase==='Completed')break;await sleep(100)}
 const done=await call('/admin/sync')
 assert.equal(done.run.phase,'Completed');assert.equal(done.state.comments.length,3)
 assert.deepEqual(done.state.comments.map(c=>c.id),done.run.cues.map(c=>c.id))
 await control('stop')
 const mutate=async(b:any)=>{const d=await call('/admin/sync');return call('/admin/actions',{...b,epoch:d.epoch,expected_revision:d.revision})}
 await mutate({op:'directorFlag',enabled:true})
 const people=generate({seed:'test'})
 const pack=await mutate({op:'savePack',title:'Pack',pack:{people}})
 const ref=people[0].id,at=Date.now(),draft=blank()
 draft.comments=comments(people,post.id,{seed:'sample',at})
 draft.metrics[post.id+'/comments']={mode:'fixed',amount:'15000'}
 draft.lists[post.id+'/likes']=people.map(p=>p.id)
 draft.metrics[post.id+'/likes']={mode:'baseline',amount:'5000000'}
 draft.threads=inbox(people,{seed:'sample',at})
 draft.badges.main={mode:'decrement',amount:'247'}
 draft.alerts=[{id:'first',type:'follow',author:ref,at}]
 const published=await mutate({op:'publishWorld',pack:pack.id,draft,title:'Director',config:{target:id,devices:[device.id],primary:device.id,route:'Post',ref:post.id,cues:[]}})
 const take=await mutate({op:'prepare',id:published.id})
 const sync=()=>call('/sync?world='+published.world,undefined,200,actor)
 const snap=await call('/sync',undefined,200,actor)
 assert.equal(snap.world.comments.length,60)
 assert.equal((await sync()).world,undefined)
 assert.equal(snap.state.posts[0].metrics.comments.display,'15K')
 await call('/actions',{op:'publishWorld',epoch:take.epoch},403,actor)
 const path='/director/list?world='+published.world+'&epoch='+take.epoch+'&list='+post.id+'/likes'
 const seen=new Set()
 let after=''
 do{
   const res=await call(path+(after?'&after='+encodeURIComponent(after):''),undefined,200,actor)
   for(const row of res.items)seen.add(row)
   after=res.next
 }while(after)
 assert.equal(seen.size,200)
 const perform=(action:string,ref:string,key:string=randomUUID())=>call('/actions',{op:'perform',action,ref,on:true,text:'Hello',take:take.id,world:published.world,epoch:take.epoch},200,actor,key)
 await perform('follow',ref);await perform('read',draft.threads[0].id)
 const send=randomUUID()
 await perform('send',ref,send);await perform('send',ref,send)
 const fresh=await sync()
 assert.equal(fresh.view.relationships[ref].following,true)
 assert.equal(fresh.view.sent.length,1)
 assert.equal(fresh.view.badges.main.total,'246')
 assert.equal(fresh.state.messages.length,0)
 await mutate({op:'reset'})
 assert.equal((await sync()).view.relationships[ref].following,false)
 assert.equal((await sync()).view.badges.main.total,'247')
 await call(path,undefined,409,actor)
 await call('/actions',{op:'perform',action:'send',ref,epoch:take.epoch},409,actor)
 await mutate({op:'control',cmd:'stop',take:(await call('/admin/sync')).run.id})
 await call('/admin/actions',{op:'revoke',id:device.id,epoch:(await call('/admin/sync')).epoch,expected_revision:(await call('/admin/sync')).revision})
 await call('/sync',undefined,401,actor)
 // Exercise redemption and account recovery only on the isolated loopback authority.
 const pin='593708',installation=randomUUID()
 const enrol=()=>mutate({op:'enrolment',actor:id,label:'Second',pin})
 const grant=await enrol()
 await mutate({op:'enrolment',replace:grant.id,cancel:true})
 await call('/enrol',{pin,installation},401)
 const assigned=await enrol()
 const redeem=()=>fetch(root+'/enrol',{method:'POST',headers,body:JSON.stringify({pin,installation})})
 const results=await Promise.all([redeem(),redeem()])
 assert.deepEqual(results.map(r=>r.status).sort(),[200,401])
 const handset=await results.find(r=>r.ok)!.json() as any
 assert.equal(handset.device,assigned.id)
 await call('/enrol',{pin,installation},401)
 await call('/admin/sync',undefined,403,'Bearer '+handset.access)
 await mutate({op:'revoke',id:assigned.id})
 await call('/refresh',{refresh:handset.refresh},401)
 const {code:setup}=await call('/access',{op:'add',role:'operator',login:'second'})
 await call('/setup',{code:setup,password,repeat:password})
 await call('/setup',{code:setup,password,repeat:password},401)
 const second=(await call('/admin/sync')).admins.find(a=>a.login==='second').id
 const original=cookie
 await call('/login',{login:'second',password})
 const operator=cookie
 await call('/access',{op:'disable',id:second},403)
 cookie=original
 await call('/access',{op:'disable',id:second})
 await call('/admin/sync',undefined,401,operator)
 await call('/access',{op:'enable',id:second})
 await call('/access',{op:'role',id:second,role:'viewer'})
 const reset=await call('/access',{op:'reset',id:second})
 await call('/login',{login:'second',password},401)
 await call('/setup',{code:reset.code,password,repeat:password})
 await call('/access',{op:'delete',id:second,confirm:'second'})
 await call('/login',{login:'second',password},401)
 await call('/access',{op:'disable',id:(await call('/admin/sync')).id},422)
 const quick={login,pin:'0368'}
 const trust=await fetch(root+'/access',{method:'POST',headers:{...headers,cookie},body:JSON.stringify({op:'trust',pin:quick.pin,repeat:quick.pin})})
 assert.ok(trust.ok)
 const proof=trust.headers.getSetCookie()[0].split(';')[0]
 await call('/quick',quick,401,'')
 const entered=await fetch(root+'/quick',{method:'POST',headers:{...headers,cookie:proof},body:JSON.stringify(quick)})
 assert.ok(entered.ok)
 const quickCookie=entered.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ')
 await call('/admin/export',undefined,403,quickCookie)
 await call('/logout',{},200,quickCookie)
 await call('/refresh',{},401,quickCookie)
 assert.equal((await fetch(root+'/quick',{method:'POST',headers:{cookie:proof},body:'{}'})).status,403)
 for(let i=0;i<5;i++){
   await call('/quick',{login,pin:'8192'},401,proof)
   if(i<4)await sleep(1050*2**i)
 }
 assert.equal((await call('/admin/sync')).trusted.length,0)
 await call('/quick',quick,401,proof)
 const changed=randomBytes(24).toString('hex')
 await call('/access',{op:'password',current:password,password:changed,repeat:changed})
 await call('/admin/sync',undefined,401)
 await call('/login',{login,password},401)
 await call('/login',{login,password:changed})
 const inventory=await call('/admin/sync')
 const recovered=randomBytes(24).toString('hex')
 execFileSync(process.execPath,['services/api/migrate.ts','recover-owner',login],{env,input:recovered})
 execFileSync(process.execPath,['services/api/migrate.ts'],{env})
 await call('/admin/sync',undefined,401)
 await call('/login',{login,password:changed},401)
 await call('/login',{login,password:recovered})
 const restored=await call('/admin/sync')
 for(const k of ['devices','assets','scenes','director','takes','state'])assert.deepEqual(restored[k],inventory[k])
 writeFileSync(join(dir,'ok'),'ok')
})
