import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {readFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {empty} from '../packages/contracts/core.ts'
import {password,sha,token} from '../services/api/secrets.ts'
const skip=!existsSync('node_modules/@electric-sql/pglite')||!existsSync('apps/admin/dist/index.html')
test('Fastify with embedded PostgreSQL, cookie and bearer flows, real media and take reset',{skip,timeout:90000},async t=>{
 const {PGlite}=await import('@electric-sql/pglite')
 const postgres=new PGlite()
 const temp=await mkdtemp(join(tmpdir(),'film-embedded-'))
 process.env.MEDIA_DIR=temp
 delete process.env.MEDIA_BUCKET
 delete process.env.GOOGLE_APPLICATION_CREDENTIALS
 process.env.NODE_ENV='test'
 const {db}=await import('../services/api/db.ts')
 const query=(sql:string,values:any[]=[]):Promise<{rows:any[]}>=>postgres.query(sql,values)
 // Use a private PostgreSQL WASM instance in this test process, including SQL transactions.
 Object.assign(db,{query,connect:async()=>({query,release(){}})})
 await postgres.exec(await readFile('services/api/migrations/001.sql','utf8'))
 const project=(await query('INSERT INTO project(state) VALUES($1) RETURNING id',[empty()])).rows[0].id
 const pass=token()
 await query("INSERT INTO account(project,login,secret,role) VALUES($1,'test',$2,'owner')",[project,await password(pass)])
 const {app}=await import('../services/api/server.ts')
 t.after(async()=>{await app.close();await postgres.close();await rm(temp,{recursive:true})})
 let cookie='',epoch=0
 async function request(path:string,payload?:any,expected=200,actor='',key:string=randomUUID(),extra:Record<string,string>={}){
   const binary=Buffer.isBuffer(payload)
   const result=await app.inject({
     url:'/api/v1'+path,method:binary?'PUT':payload?'POST':'GET',payload,
     headers:{'x-instasnap':'1','idempotency-key':key,...(actor?{authorization:'Bearer '+actor}:{cookie}),...extra}
   })
   assert.equal(result.statusCode,expected,path+' '+(result.statusCode===expected?'':result.body.slice(0,260)))
   if(path==='/login'&&result.cookies.length)cookie=result.cookies.map(c=>c.name+'='+c.value).join('; ')
   return result.json()
 }
 async function admin(b:any,expected=200){
   const sync=await request('/admin/sync')
   return request('/admin/actions',{epoch,expected_revision:sync.revision,...b},expected)
 }
 await request('/admin/sync',undefined,401)
 await request('/login',{login:'test',password:pass})
 const first=await admin({op:'profile',username:'first',name:'ଶୂନ୍ୟ 📷',password:pass})
 const second=await admin({op:'profile',username:'second',name:'परीक्षण',password:pass})
 const pair=await admin({op:'pair',label:'fixture'})
 const device=await request('/pair',{code:pair.code})
 await request('/pair',{code:pair.code},403)
 const actor=(await request('/login',{login:'FIRST',password:pass,key:device.key})).access
 await request('/admin/sync',undefined,403,actor)
 const file=join(temp,'shape.png')
 execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=c=blue:size=320x320','-frames:v','1',file])
 const bytes=await readFile(file)
 const upload=await request('/actions',{op:'upload',epoch,size:bytes.length,sha:sha(bytes),video:false},200,actor)
 const headers={'content-type':'application/octet-stream','x-epoch':'0','x-checksum':sha(bytes)}
 await request('/uploads/'+upload.id+'/0',bytes,422,actor,randomUUID(),{...headers,'x-checksum':'bad'})
 await request('/uploads/'+upload.id+'/0',bytes,200,actor,randomUUID(),headers)
 await request('/actions',{op:'complete',id:upload.id,epoch},200,actor)
 const {convert}=await import('../services/worker/convert.ts')
 const asset=(await query('SELECT * FROM asset WHERE id=$1',[upload.id])).rows[0]
 assert.equal(asset.status,'queued')
 const versions=await convert(asset)
 await query("UPDATE asset SET versions=$1,status='ready' WHERE id=$2",[versions,asset.id])
 const post={op:'publish',assets:[asset.id],kind:'Post',epoch,caption:'●'}
 const key=randomUUID()
 const item=await request('/actions',post,200,actor,key)
 assert.deepEqual(await request('/actions',post,200,actor,key),item)
 await request('/actions',{...post,caption:'■'},409,actor,key)
 assert.equal((await request('/admin/sync')).state.posts.length,1)
 const feed={op:'feed',name:'Home',entries:[{post:item.id}]}
 await admin(feed)
 assert.equal((await request('/sync',undefined,200,actor)).state.feeds.length,0)
 await admin({...feed,publish:true})
 assert.equal((await request('/sync',undefined,200,actor)).state.feeds[0].entries[0].post,item.id)
 const playback=await app.inject({url:'/api/v1/media/'+asset.id+'/play',headers:{authorization:'Bearer '+actor,range:'bytes=0-15'}})
 assert.equal(playback.statusCode,206);assert.equal(playback.rawPayload.length,16)
 await admin({op:'import',dry:true,items:[{op:'message',author:second.id,to:first.id,text:'◯'}]})
 assert.equal((await request('/admin/sync')).state.messages.length,0)
 await admin({op:'import',items:[{op:'message',author:second.id,to:first.id,text:'◯'},{op:'comment',ref:randomUUID(),author:first.id,text:'□'}]},404)
 assert.equal((await request('/admin/sync')).state.messages.length,0)
 const scene=await admin({op:'scene',title:'test',config:{devices:[device.id],primary:device.id,target:first.id,cues:[]}})
 const run=await admin({op:'prepare',id:scene.id})
 epoch=run.epoch
 await admin({op:'control',cmd:'arm',take:run.id},422)
 await request('/heartbeat',{epoch,cached:true,foreground:true,free:5000000000,build:1,uncertainty:5},200,actor)
 await admin({op:'control',cmd:'arm',take:run.id})
 await admin({op:'control',cmd:'start',take:run.id})
 const resetKey=randomUUID(),body={op:'reset',epoch}
 const reset=await request('/admin/actions',body,200,'',resetKey)
 assert.deepEqual(await request('/admin/actions',body,200,'',resetKey),reset)
 await request('/actions',{op:'message',to:second.id,text:'◯',epoch},409,actor)
 epoch=reset.epoch
 await admin({op:'control',cmd:'stop',take:reset.id})
 epoch++
 await admin({op:'revoke',id:device.id})
 await request('/sync',undefined,401,actor)
 assert.equal((await request('/admin/export')).takes.length,2)
})
