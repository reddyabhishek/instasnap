import {check, get, id, metric, value, integer, interpolate, social, eligible, setMetric} from './core.ts'
import type {Row,State} from './core.ts'

export function timeline(s:State,scene:Row){
  const target=get(s.profiles,scene.target)
  const cues:Row[]=scene.cues||[]
  check(Array.isArray(cues)&&cues.length<=1000,'Limit of 1,000 cues')
  const seen=new Set(),once=new Set()
  let prev=-100
  return cues.map((raw,i)=>{
    const c:Row={...raw,id:raw.id||id(),seq:i,trigger:raw.trigger||'time',ms:raw.ms??0}
    check(!seen.has(c.id),'Repeated cue ID');seen.add(c.id)
    check(Number.isInteger(c.ms)&&c.ms>=0&&c.ms<=1800000&&(c.ms===prev||c.ms-prev>=100),'Offsets must be ordered and separated by 100 ms or tied')
    prev=c.ms
    check(['time','manual','publish','open','refresh'].includes(c.trigger),'Invalid trigger')
    check(['edge','comment','message','alert','counter','animate','feed','navigate','wall','presence'].includes(c.op),'Invalid cue')
    if(c.ref==='$upload')check(scene.upload&&c.trigger==='publish','Bind the upload producer')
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
  run.cues=timeline(s,run)
  check(Array.isArray(run.devices)&&run.devices.length>0&&run.devices.includes(run.primary),'Select a primary device')
  for(const [slot,ref] of Object.entries(run.slots||{}))check(ref,'Missing binding '+slot)
  return {s,run}
}
export function ready(r:Row,devices:Row[],now:number){
  const errors:string[]=[]
  for(const uid of r.devices){
    const d=devices.find(d=>d.id===uid)
    const need=(ok:any,why:string)=>{if(!ok)errors.push(uid+' · '+why)}
    need(d&&!d.revoked&&now-d.last<=6000,'Device stale or revoked')
    need(d?.actor===r.target,'Wrong profile')
    need(d?.epoch===r.epoch&&d?.cached,'Verify cache and epoch')
    need(d?.build===1,'Update build')
    need(d?.free>=2147483648,'Free 2 GB')
    need(d?.uncertainty<=100&&d?.foreground,'Check clock or foreground')
    for(const key of r.permissions||[])need(d?.[key]===true,'Enable '+key)
    if(r.cues.some(c=>c.op==='navigate'))need(d?.remote,'Enable remote direction')
  }
  return errors
}
export const elapsed=(r:Row,now:number)=>r.phase==='Running'?Math.max(0,now-r.start):r.elapsed
export const story=(r:Row|null,now:number)=>r?.date!=null?r.date+(r.freeze?0:elapsed(r,now)):now
export function trigger(r:Row,type:string,match:string,now:number,actor?:string){
  if(!r||r.phase!=='Running'||now<r.start||(actor&&r.target!==actor))return
  if(type==='publish'){if(!r.upload||r.bound)return;r.bound=match}
  for(const c of r.cues){
    if(c.trigger!==type||r.done[c.id]||r.pending[c.id]!=null||(c.match&&c.match!==match))continue
    r.pending[c.id]=elapsed(r,now)+(type==='manual'?0:c.ms)
    if(['refresh','manual'].includes(type))break
  }
}
export function tick(s:State,r:Row,now:number){
  if(r.phase!=='Running'||now<r.start)return false
  const t=elapsed(r,now)
  let changed=false
  function update(){
    for(const a of r.animations){
      const m=metric(get(a.profile?s.profiles:s.posts,a.ref),a.key)
      const n=interpolate(a.from,a.amount,t-a.start,a.duration)
      if(n!==m.scripted){changed=true;m.scripted=n;value(m)}
    }
    r.animations=r.animations.filter(a=>a.start+a.duration>t)
  }
  update()
  for(const c of r.cues){
    const due=c.trigger==='time'?c.ms:r.pending[c.id]
    if(r.done[c.id]||due==null||due>t)continue
    const ref=c.ref==='$upload'?r.bound:c.ref
    check(ref||c.ref!=='$upload','Upload binding missing')
    const at=story(r,now)
    switch(c.op){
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
      case 'navigate':case 'wall':r.direction={...c,ref,route:c.op==='wall'?'Wall':c.route};break
      default:social(s,c.author,{...c,on:true,to:r.target,ref},at,{admin:true,cue:c.id})
    }
    r.done[c.id]=t+1;changed=true
    s.events.push({id:c.id,at,elapsed:t,due,op:c.op})
  }
  update()
  if(t>=1800000||(!r.bound&&r.upload&&t>(r.timeout||120000)&&r.cues.some(c=>c.ref==='$upload'))){
    r.phase=t>=1800000?'Completed':'Failed';r.error=r.phase==='Failed'?'Upload timed out':'';r.elapsed=t;changed=true
  }else if(r.cues.length&&!r.animations.length&&r.cues.every(c=>r.done[c.id])&&!r.completed){r.completed=t+1;changed=true}
  return changed
}
export function control(s:State,r:Row,cmd:string,owner:string,now:number,devices:Row[]){
  check(r&&r.owner===owner,'Another operator holds this take',409)
  const allowed={arm:['Prepared'],start:['Armed'],pause:['Running'],resume:['Paused'],fire:['Running'],cancel:['Running','Paused','Armed'],stop:['Prepared','Running','Paused','Armed','Cancelled','Completed','Failed']}
  check(allowed[cmd]?.includes(r.phase),'Invalid take transition',409)
  if(['arm','start','resume'].includes(cmd)){
    const failures=ready(r,devices,now);check(!failures.length,failures.join('\n'))
  }
  if(cmd==='fire'){trigger(r,'manual','',now);tick(s,r,now);return}
  if(r.phase==='Running')tick(s,r,now)
  r.elapsed=elapsed(r,now)
  if(cmd==='start'||cmd==='resume')r.start=now+(cmd==='start'?2500:0)-r.elapsed
  r.phase=({arm:'Armed',start:'Running',pause:'Paused',resume:'Running',cancel:'Cancelled',stop:'Stopped'})[cmd]
  r.control++
}
export function replay(previous:Row|undefined,hash:string){
  if(previous)check(previous.hash===hash,'Key already used with a different request',409)
  return previous?.result
}
