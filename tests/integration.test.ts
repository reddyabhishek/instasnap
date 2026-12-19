import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash,randomBytes} from 'node:crypto'
import {execFileSync,spawn} from 'node:child_process'
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
const url=process.env.TEST_DATABASE_URL
test('PostgreSQL, API, FFmpeg and access boundaries',{skip:!url,timeout:120000},async t=>{
 const dbUrl=new URL(url!)
 assert.ok(process.env.NODE_ENV==='test'&&dbUrl.pathname.startsWith('/instasnap_test_')&&['localhost','127.0.0.1'].includes(dbUrl.hostname),'Disposable loopback database required')
 const dir=mkdtempSync(join(tmpdir(),'film-test-')),login='test'+randomUUID(),password=randomBytes(16).toString('hex')
 const env={...process.env,DATABASE_URL:url,MEDIA_DIR:dir,PORT:'18189',ORIGIN:'http://localhost:18189',MEDIA_BUCKET:'',GOOGLE_APPLICATION_CREDENTIALS:''}
 execFileSync(process.execPath,['services/api/migrate.ts','owner',login],{env,input:password})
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
 await call('/admin/actions',{op:'revoke',id:device.id,epoch:run.epoch+1,expected_revision:(await call('/admin/sync')).revision})
 await call('/sync',undefined,401,actor)
 writeFileSync(join(dir,'ok'),'ok')
})
