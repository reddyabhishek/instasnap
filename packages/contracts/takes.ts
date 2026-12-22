import {check, get, id, metric, value, integer, interpolate, social, eligible, setMetric} from './core.ts'
import type {Row,State} from './core.ts'

export function timeline(s:State,scene:Row){
  const target=get(s.profiles,scene.target)
  if(scene.route)check(['Home','Reels','Post','Profile','Thread','Messages','Search','Dark','Wall','Review','Activity','Story','Requests'].includes(scene.route),'Unknown launch screen')
  if(scene.route==='Review')check(scene.prepared,'Choose prepared media for Review')
  if(scene.route==='Post')get(s.posts,scene.ref)
  if(scene.route==='Thread'&&!scene.world)get(s.profiles,scene.ref)
  if(scene.date!=null)check(Number.isSafeInteger(scene.date)&&Number.isFinite(new Date(scene.date).getTime()),'Invalid story clock')
  for(const [k,min,max] of [['index',0,100000],['seek',0,1800000],['timeout',100,1800000],['bannerInterval',100,15000],['dwell',200,15000]] as const)
    if(scene[k]!=null)check(Number.isInteger(scene[k])&&scene[k]>=min&&scene[k]<=max,'Invalid '+k)
  for(const [slot,ref] of Object.entries(scene.slots||{}))check(ref,'Missing binding '+slot+' for '+scene.route)
  if(scene.expect){
    const post=scene.slots?.POST?get(s.posts,scene.slots.POST):null
    for(const [key,n] of Object.entries(scene.expect)){
      if(key==='answers'||key==='outgoing'){
        const contact=scene.slots.CONTACT
        const count=s.messages.filter(m=>!m.archived&&!m.hidden&&m.author===(key==='answers'?contact:target.id)&&m.to===(key==='answers'?target.id:contact)).length
        check(count===Number(n),'Expected '+n+' '+key+' in thread')
      }else check(post&&value(metric(post,key))===n,'Expected '+n+' '+key+' on POST')
    }
  }
  const cues:Row[]=scene.cues||[]
  check(Array.isArray(cues)&&cues.length<=1000,'Limit of 1,000 cues')
  const seen=new Set(),once=new Set()
  let prev=-100
  return cues.map((raw,i)=>{
    check(raw&&typeof raw==='object'&&!Array.isArray(raw),'Invalid cue row')
    const c:Row={...raw,id:raw.id||id(),seq:i,trigger:raw.trigger||'time',ms:raw.ms??0}
    check(typeof c.id==='string'&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(c.id),'Invalid cue ID');check(!seen.has(c.id),'Repeated cue ID');seen.add(c.id)
    check(Number.isInteger(c.ms)&&c.ms>=0&&c.ms<=1800000&&(c.ms===prev||c.ms-prev>=100),'Offsets must be ordered and separated by 100 ms or tied')
    prev=c.ms
    check(['time','manual','publish','open','refresh'].includes(c.trigger),'Invalid trigger')
    check(['edge','comment','message','alert','counter','animate','feed','navigate','wall','presence','patch'].includes(c.op),'Invalid cue')
    if(c.op==='patch'){
      check(scene.world&&Array.isArray(c.patch)&&c.patch.length>0&&c.patch.length<=100,'Bind an atomic patch to a Director revision')
      c.patch=c.patch.map((e,j)=>({...e,id:e.id||c.id+'-'+j,origin:'cue',at:e.at??scene.date??0}))
    }
    if(c.trigger==='refresh')check(['Home','Reels','Search','Profile','Post'].includes(c.match),'Choose a refresh surface')
    if(c.trigger==='open')get([...s.posts,...s.profiles],c.match)
    if(c.trigger==='publish')check(scene.upload,'Enable first upload binding')
    if(c.op==='alert'&&c.ref&&c.ref!=='$upload')get(s.posts,c.ref)
    if(c.op==='comment'&&c.parent){const parent=get(s.comments,c.parent);check(parent.ref===c.ref&&!parent.parent,'Invalid parent comment')}
    if(c.ref==='$upload')check(scene.upload&&['publish','time'].includes(c.trigger),'Bind the upload producer')
    else if(c.op==='feed'){const f=get(s.feeds,c.ref);check(!f.draft,'Publish first');eligible(s,f.name,f.entries)}
    else if(['counter','animate','comment','edge'].includes(c.op)){
      const obj=get(c.kind==='follow'||['followers','following'].includes(c.key)?s.profiles:c.kind==='commentLike'?s.comments:s.posts,c.ref)
      if(['edge','comment'].includes(c.op))check((c.parent?get(s.comments,c.parent).author:obj.author||obj.id)===target.id,'Wrong recipient')
    }
    if(['comment','message','alert','edge','presence'].includes(c.op)){
      check(get(s.profiles,c.author).id!==target.id,'Cannot cue yourself')
      if(c.op==='edge'){
        const k=[c.kind,c.author,c.ref].join('/')
        check(['follow','repost','like','commentLike'].includes(c.kind)&&!once.has(k)&&!s.edges.some(e=>e.author===c.author&&e.ref===c.ref&&e.kind===c.kind),'Invalid or repeated reaction')
        once.add(k)
      }
      if(['message','comment','alert'].includes(c.op))check(typeof c.text==='string'&&c.text.trim()&&[...c.text].length<=(c.op==='alert'?500:c.op==='message'?4000:2200),'Supply cue text')
    }
    if(c.op==='animate'||c.op==='counter'){integer(c.amount,c.op==='animate');metric({},c.key)}
    if(['presence','animate'].includes(c.op))check(Number.isInteger(c.duration)&&c.duration>=100&&c.ms+c.duration<=1800000,'Invalid duration')
    if(c.op==='navigate')check(['Home','Reels','Profile','Post','Messages','Thread','Dark','Wall','Search','Review'].includes(c.route),'Unknown screen')
    if(c.device)check(scene.devices.includes(c.device),'Direction device is not assigned')
    for(const k of ['index','seek'])if(c[k]!=null)check(Number.isSafeInteger(c[k])&&c[k]>=0&&c[k]<=1800000,'Invalid '+k)
    if(c.op==='navigate'&&c.route==='Post'&&c.ref!=='$upload')get(s.posts,c.ref)
    if(c.op==='navigate'&&c.route==='Thread')get(s.profiles,c.ref)
    if(c.allOf!=null){
      check(Array.isArray(c.allOf)&&c.allOf.length>0&&c.allOf.length<=8,'Invalid prerequisites')
      for(const condition of c.allOf)check(['open','refresh','publish'].includes(condition.type)&&
        (condition.type==='publish'?scene.upload:!!condition.match),'Invalid prerequisite')
    }
    return c
  })
}
export function snapshot(s:State){
  const saved=structuredClone(s)
  for(const row of [...saved.posts,...saved.profiles,...saved.comments])for(const m of Object.values<Row>(row.metrics||{})){
    m.base=value(m);m.actual='0';m.scripted='0'
  }
  saved.events=[]
  return saved
}
export function prepare(scene:Row,epoch:number,owner:string){
  const s=structuredClone(scene.baseline)
  const run:Row={...structuredClone(scene.config),scene:scene.id,id:id(),epoch:epoch+1,owner,phase:'Prepared',elapsed:0,done:{},pending:{},animations:[],control:0}
  for(const key of ['start','bound','completed','error','direction','directions','signals','manifest','acknowledgements'])delete run[key]
  run.cues=timeline(s,run)
  check(Array.isArray(run.devices)&&run.devices.length>0&&run.devices.includes(run.primary),'Select a primary device')
  for(const [slot,ref] of Object.entries(run.slots||{}))check(ref,'Missing binding '+slot)
  return {s,run}
}
export function ready(r:Row,devices:Row[],now:number){
  const errors:string[]=[]
  for(const uid of r.devices){
    const d=devices.find(d=>d.id===uid)
    if(uid!==r.primary&&r.optional?.includes(uid)&&(!d||d.revoked||now-d.last>6000))continue
    const need=(ok:any,why:string)=>{if(!ok)errors.push(uid+' · '+why)}
    need(d&&!d.revoked&&now-d.last<=6000,'Device stale or revoked')
    need(d?.actor===r.target,'Wrong profile')
    need(d?.epoch===r.epoch&&d?.cached,'Verify cache and epoch')
    if(r.manifest)need(d?.manifest===r.manifest.digest,d?.cacheError||'Verify prepared manifest '+r.manifest.digest.slice(0,8))
    need(!d?.blocked,'Device recovery requires reset')
    need(d?.build===1,'Update build')
    if(r.world)need(d?.director===2&&d?.world===r.world,'Install the Director APK and cache this revision')
    need(d?.free>=2147483648,'Free 2 GB')
    need(d?.uncertainty<=100&&d?.foreground,'Check clock or foreground')
    for(const key of r.permissions||[])need(d?.[key]===true,'Enable '+key)
    if(r.cues.some(c=>c.op==='navigate'&&(!c.device||c.device===uid)))need(d?.remote,'Enable remote direction')
  }
  return errors
}
export const elapsed=(r:Row,now:number)=>r.phase==='Running'?Math.max(0,now-r.start):r.elapsed
export const story=(r:Row|null,now:number)=>r?.date!=null?r.date+(r.freeze?0:elapsed(r,now)):now
export function trigger(r:Row,type:string,match:string,now:number,actor?:string){
  if(!r||r.phase!=='Running'||now<r.start||(actor&&r.target!==actor))return
  if(type==='publish'){if(!r.upload||r.bound)return;r.bound=match}
  r.signals??={}
  r.signals[type+'/'+(type==='publish'?'':match)]=true
  for(const c of r.cues){
    if(c.allOf){
      if(r.done[c.id]||r.pending[c.id]!=null||!c.allOf.every(a=>r.signals[a.type+'/'+(a.match||'')]))continue
      r.pending[c.id]=elapsed(r,now)+c.ms
      continue
    }
    if(c.trigger!==type||r.done[c.id]||r.pending[c.id]!=null||(c.match&&c.match!==match))continue
    r.pending[c.id]=elapsed(r,now)+(type==='manual'?0:c.ms)
    if(['refresh','manual'].includes(type))break
  }
}
export function tick(s:State,r:Row,now:number){
  if(r.phase!=='Running'||now<r.start)return false
  const t=elapsed(r,now)
  let changed=false
  function update(time=t){
    for(const a of r.animations){
      const m=metric(get(a.profile?s.profiles:s.posts,a.ref),a.key)
      const n=interpolate(a.from,a.amount,time-a.start,a.duration)
      if(n!==m.scripted){changed=true;m.scripted=n;value(m)}
    }
    r.animations=r.animations.filter(a=>a.start+a.duration>time)
  }
  const dueAt=(c:Row)=>c.trigger==='time'&&!c.allOf?c.ms:r.pending[c.id]
  const dueNow=r.cues.filter(c=>!r.done[c.id]&&dueAt(c)!=null&&dueAt(c)<=t).sort((a,b)=>dueAt(a)-dueAt(b)||a.seq-b.seq)
  for(const c of dueNow){
    const due=c.trigger==='time'&&!c.allOf?c.ms:r.pending[c.id]
    if(r.done[c.id]||due==null||due>t)continue
    const ref=c.ref==='$upload'?r.bound:c.ref
    if(!ref&&c.ref==='$upload')continue
    update(due)
    const at=story(r,now)
    switch(c.op){
      case 'patch':r.changes.push(...c.patch.map(e=>({...e,at:e.at||at})));break
      case 'feed':{const f=get(s.feeds,ref);s.settings.published[f.name]=ref;break}
      case 'counter':case 'animate':{
        const profile=['followers','following'].includes(c.key)
        const obj=get(profile?s.profiles:s.posts,ref)
        r.animations=r.animations.filter(a=>a.ref!==ref||a.key!==c.key)
        if(c.op==='counter')setMetric(obj,c.key,{...c,mode:c.mode||'lock'})
        else r.animations.push({...c,ref,profile,from:metric(obj,c.key).scripted,start:due})
        break
      }
      case 'presence':Object.assign(get(s.profiles,c.author),{typingUntil:due+c.duration,online:!!c.online,hideSeen:!!c.hideSeen});break
      case 'navigate':case 'wall':{
        r.directions??={}
        for(const device of c.device?[c.device]:r.devices)r.directions[device]={...c,ref,route:c.op==='wall'?'Wall':c.route}
        break
      }
      default:social(s,c.author,{...c,on:true,to:r.target,ref},at,{admin:true,cue:c.id,recipient:r.target})
    }
    r.done[c.id]=t+1;changed=true
    s.events.push({id:c.id,at,elapsed:t,due,op:c.op})
  }
  update()
  if(t>=1800000||(!r.bound&&r.upload&&t>(r.timeout||120000)&&r.cues.some(c=>c.ref==='$upload'))){
    r.phase=t>=1800000?'Completed':'Failed';r.error=r.phase==='Failed'?'Upload timed out':'';r.elapsed=t;changed=true
  }else if(r.cues.length&&!r.animations.length&&r.cues.every(c=>r.done[c.id])&&!r.completed){r.completed=t+1;changed=true
    if(r.queue){r.phase='Completed';r.elapsed=t}}
  return changed
}
export function control(s:State,r:Row,cmd:string,owner:string,now:number,devices:Row[]){
  check(r&&r.owner===owner,'Another operator holds this take',409)
  const allowed={arm:['Prepared'],start:['Armed'],pause:['Running'],resume:['Paused'],fire:['Running'],cancel:['Running','Paused','Armed'],stop:['Prepared','Running','Paused','Armed','Cancelled','Completed','Failed']}
  check(allowed[cmd]?.includes(r.phase),'Invalid take transition',409)
  if(['arm','start','resume'].includes(cmd)){
    const failures=ready(r,devices,now);check(!failures.length,failures.join('\n'))
  }
  if(cmd==='fire'&&r.queue)check(now>=r.start&&r.cues.some(c=>c.trigger==='manual'&&!r.done[c.id]),'No manual cue available')
  if(cmd==='fire'){trigger(r,'manual','',now);tick(s,r,now);return}
  if(r.phase==='Running'&&cmd!=='cancel')tick(s,r,now)
  if(r.phase==='Completed'&&cmd!=='stop')return
  r.elapsed=elapsed(r,now)
  if(cmd==='start'||cmd==='resume')r.start=now+(cmd==='start'?2500:0)-r.elapsed
  r.phase=({arm:'Armed',start:'Running',pause:'Paused',resume:'Running',cancel:'Cancelled',stop:'Stopped'})[cmd]
  r.control++
}
export function replay(previous:Row|undefined,hash:string){
  if(previous)check(previous.hash===hash,'Key already used with a different request',409)
  return previous?.result
}
