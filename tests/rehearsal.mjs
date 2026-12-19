import {readFileSync,writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {randomUUID,createHash,randomInt} from 'node:crypto'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'
const dir=process.env.FIXTURE_DIR||'.private/rehearsal/'
const secret=name=>readFileSync(dir+name,'utf8').trim()
const save=(name,value)=>writeFileSync(dir+name,value,{mode:0o600})
const cmd=process.argv[2]
let cookie=''
async function api(path,b,extra={}){
 const bytes=Buffer.isBuffer(b)
 const res=await fetch((process.env.FIXTURE_URL||'https://localhost:9443')+'/api/v1'+path,{redirect:'error',method:bytes?'PUT':b?'POST':'GET',headers:{cookie,'X-InstaSnap':'1','Idempotency-Key':randomUUID(),...(b?{'Content-Type':bytes?'application/octet-stream':'application/json'}:{}),...extra},body:bytes?b:b?JSON.stringify(b):undefined})
 if(path==='/login')cookie=res.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ')
 const data=await res.json()
 if(!res.ok)throw Error(data.message)
 return data
}
await api('/login',{login:'testcrew',password:secret('owner')})
const sync=()=>api('/admin/sync')
async function act(op,b={}){
 const d=await sync()
 return api('/admin/actions',{op,...b,epoch:d.epoch,take:d.run?.id,expected_revision:d.revision})
}
if(cmd==='seed'){
 const d=await sync()
 assert.equal(d.epoch,0);assert.equal(d.state.profiles.length,0)
 const a=await act('profile',{username:'fixture.one',name:'ପରୀକ୍ଷା परीक्षण 📷',password:secret('actor')})
 const b=await act('profile',{username:'fixture.two',name:'Test 2',password:secret('actor')})
 const filename=dir+'bars.mp4'
 execFileSync('ffmpeg',['-y','-loglevel','error','-f','lavfi','-i','smptebars=size=360x640:rate=30','-t','4','-c:v','libx264',filename])
 const data=readFileSync(filename),sha=createHash('sha256').update(data).digest('hex')
 const asset=await act('upload',{size:data.length,sha,video:true})
 await api('/admin/uploads/'+asset.id+'/0',data,{'X-Checksum':sha,'X-Epoch':'0'})
 await act('complete',{id:asset.id})
 for(let n=0;n<60;n++){if((await sync()).assets[0].status==='ready')break;await wait(500)}
 const p=await act('publish',{kind:'Reel',author:a.id,assets:[asset.id],caption:'ପରୀକ୍ଷା परीक्षण 📷'})
 for(const name of ['Home','Reels','Search'])await act('feed',{name,entries:[{post:p.id}],publish:true})
 for(const [key,amount] of Object.entries({views:'40',likes:'5',comments:'1'}))await act('metric',{ref:p.id,key,mode:'lock',amount,format:'exact'})
 for(let i=0;i<5;i++)await act('message',{author:a.id,to:b.id,text:'◇ '+(i+1),history:true,silent:true,at:Date.now()-(6-i)*86400000})
}
if(cmd==='recovery'){
 const before=await sync()
 for (const variant of ['set','cloud']) {
   const url=process.env.FIXTURE_URL+'/api/v1/admin/release/'+variant
   assert.equal((await fetch(url)).status,401)
   const apk=await fetch(url,{headers:{cookie}})
   assert.equal(apk.status,200)
   assert.equal(await apk.text(),'neutral fixture')
 }
 assert.equal(before.state.messages.length,5)
 assert.equal(before.state.posts.length,1)
 assert.equal(before.state.profiles.length,2)
 const [a,b]=before.state.profiles,post=before.state.posts[0]
 const endpoint=process.env.FIXTURE_URL+'/api/v1'
 const range=await fetch(endpoint+'/media/'+before.assets[0].id+'/play',{headers:{cookie,Range:'bytes=0-31'}})
 assert.equal(range.status,206)
 assert.equal((await range.arrayBuffer()).byteLength,32)
 const video=await fetch(endpoint+'/media/'+before.assets[0].id+'/play',{headers:{cookie}})
 execFileSync('ffmpeg',['-loglevel','error','-i','pipe:0','-frames:v','1','-f','null','-'],{input:Buffer.from(await video.arrayBuffer())})
 const adminCookie=cookie
 const {code}=await act('pair',{label:'Recovery fixture'})
 const phone=await api('/pair',{code})
 const {access}=await api('/login',{login:a.username,password:secret('actor'),key:phone.key})
 cookie=adminCookie
 const headers={authorization:'Bearer '+access}
 const scene=await act('scene',{title:'Recovery',config:{queue:true,devices:[phone.id],primary:phone.id,target:a.id,cues:[{op:'comment',ms:0,ref:post.id,author:b.id,text:'fixture'}]}})
 await act('prepare',{id:scene.id})
 const prepared=await api('/sync',null,headers)
 await api('/heartbeat',{epoch:prepared.epoch,cached:true,manifest:prepared.run.manifest.digest,foreground:true,free:5000000000,build:1,uncertainty:5},headers)
 await act('control',{cmd:'arm'});await act('control',{cmd:'start'})
 for(let i=0;i<80&&(await sync()).run.phase!=='Completed';i++)await wait(100)
 assert.equal((await sync()).state.comments.length,1)
 await act('reset')
 assert.equal((await sync()).state.comments.length,0)
 await act('control',{cmd:'stop'})
 console.log('Restored login, history, range, decoded video, pair, cue, reset and stop passed')
}
if(cmd==='pair'){
 const pair=await act('pair',{label:'Rehearsal emulator'})
 save('code',pair.code);save('pin',String(randomInt(100000,999999)))
}
if(cmd==='prepare'||cmd==='stress'){
 const d=await sync(),[a,b]=d.state.profiles
 const device=d.devices.find(x=>x.actor===a.id&&!x.revoked).id
 const ref=d.state.posts[0].id
 const config={queue:true,route:'Dark',target:a.id,primary:device,devices:[device],cues:[
  {op:'wall',ms:0},
  ...Array.from({length:cmd==='stress'?999:50},(_,i)=>({op:'comment',author:b.id,ref,text:'◇ '+(i+1),ms:200+i*(cmd==='stress'?100:200)}))
 ]}
 const scene=await act('scene',{config,title:'Test · '+config.cues.length})
 await act('prepare',{id:scene.id})
}
if(cmd==='repeat'){
 const base=await sync()
 const target=base.state.profiles[0].id,device=base.devices.find(x=>x.actor===target&&!x.revoked).id
 const scene=await act('scene',{title:'Reset rehearsal',config:{devices:[device],primary:device,target,route:'Home',cues:[]}})
 await act('prepare',{id:scene.id})
 for(let i=0;i<=10;i++){
   const start=Date.now()
   if(i)await act('reset')
   let d=await sync()
   while(d.errors.length&&Date.now()-start<10000){await wait(250);d=await sync()}
   assert.deepEqual(d.errors,[])
   const {views,likes,comments}=d.state.posts[0].metrics
   assert.deepEqual([views.display,likes.display,comments.display],['40','5','1'])
   assert.equal(d.state.messages.length,base.state.messages.length)
   assert.equal(d.devices.find(v=>v.id===device).screen,'Home')
   console.log('Ready',i,Date.now()-start,'ms',d.epoch)
   await act('control',{cmd:'arm'})
   await act('control',{cmd:'start'})
   await wait(2700)
 }
 await act('control',{cmd:'stop'})
}
if(cmd==='reset')await act('reset')
if(['arm','start','pause','resume','cancel','stop'].includes(cmd))await act('control',{cmd})
const d=await sync()
console.log(JSON.stringify({epoch:d.epoch,phase:d.run?.phase,done:Object.keys(d.run?.done||{}).length,alerts:d.state.alerts.length,comments:d.state.comments.length,errors:d.errors,devices:d.devices.map(({screen,last,cached,uncertainty,presented,cursor,blocked})=>({screen,age:d.now-last,cached,uncertainty,presented,cursor,blocked}))}))
