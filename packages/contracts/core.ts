export type Row = Record<string,any>
export interface State {
  profiles: Row[]; posts: Row[]; comments: Row[]; messages: Row[]; edges: Row[];
  alerts: Row[]; feeds: Row[]; events: Row[]; reports: Row[]; settings: Row
}
export const empty = ():State => ({profiles:[],posts:[],comments:[],messages:[],edges:[],alerts:[],feeds:[],events:[],reports:[],settings:{zone:'Asia/Kolkata',published:{},apply:0}})
export const lists = ['Home','Reels','Search','Stories','Following']
export const metrics = ['views','likes','comments','shares','reposts','saves','followers','following']
export const roles = ['owner','operator','viewer']
export class Problem extends Error {
  status:number
  constructor(message:string,status=422){super(message);this.status=status}
}
export function check(condition:any, message:string, status=422):asserts condition {
  if(!condition)throw new Problem(message,status)
}
export const id=()=>crypto.randomUUID()
export function get(rows:Row[],key:any):Row{
  const found=rows.find(x=>x.id===key&&!x.archived)
  check(found,'Unavailable reference '+String(key),404)
  return found
}
export function str(value:any,max:number,required=false){
  const s=value??''
  check(typeof s==='string'&&[...s].length<=max&&(!required||s.trim()),'Enter '+(required?'1':'0')+'–'+max+' characters')
  return s
}
export function integer(value:any,signed=false){
  const input=String(value)
  check(/^-?\d{1,19}$/.test(input)&&(!Number.isInteger(value)||Number.isSafeInteger(value)),'Use a decimal integer string')
  const n=BigInt(input)
  check(n>=(signed?-(1n<<63n):0n)&&n<1n<<63n,'Outside count range')
  return n
}
export function metric(row:Row,key:string){
  check(metrics.includes(key),'Unknown metric')
  row.metrics??={}
  return row.metrics[key]??={base:'0',actual:'0',scripted:'0',mode:'add',format:'compact'}
}
export function value(m:Row){
  const n=m.mode==='lock'?integer(m.locked):integer(m.base)+integer(m.actual,true)+integer(m.scripted,true)
  return integer(n<0n?0n:n).toString()
}
export function formatted(m:Row){
  if(m.label)return m.label
  const n=BigInt(value(m))
  if(m.format==='group')return n.toLocaleString('en-US')
  if(m.format!=='compact'||n<1000n)return String(n)
  const d=m.director&&n>=1000000000n?1000000000n:n>=1000000n?1000000n:1000n
  const part=n*10n/d%10n
  return String(n/d)+(part?'.'+part:'')+(d===1000n?'K':d===1000000n?'M':'B')
}
export function setMetric(row:Row,key:string,b:Row){
  const m=metric(row,key)
  check(['add','lock'].includes(b.mode),'Select additive or locked')
  m.mode=b.mode
  m[b.mode==='lock'?'locked':'base']=String(integer(b.amount))
  m.label=str(b.label,64);m.format=b.format||'compact'
  value(m)
}
export function bump(row:Row,key:string,delta:number){
  const m=metric(row,key)
  m.actual=String(integer(BigInt(m.actual)+BigInt(delta),true));value(m)
}
export function interpolate(a:string,b:string,elapsed:number,duration:number){
  const t=BigInt(Math.min(duration,Math.max(0,Math.floor(elapsed))))
  const d=BigInt(duration)
  const n=integer(a,true)*(d-t)+integer(b,true)*t
  return String(n/d-(n%d<0n?1n:0n))
}
export function profile(s:State,b:Row,admin:boolean){
  const p:Row=b.id?get(s.profiles,b.id):{id:id(),verified:false,metrics:{}}
  if(admin){
    check(/^[a-z0-9_.]{1,30}$/i.test(b.username),'Invalid username')
    check(!s.profiles.some(x=>x.id!==p.id&&x.username.toLowerCase()===b.username.toLowerCase()),'Username already in use')
    Object.assign(p,{username:b.username,verified:!!b.verified,online:!!b.online,hideSeen:!!b.hideSeen,role:str(b.role,60),hidden:!!b.hidden})
  }
  Object.assign(p,{name:str(b.name,64,true),bio:str(b.bio,150),avatar:b.avatar||null})
  if(!b.id)s.profiles.push(p)
  return p
}
export function eligible(s:State,name:string,entries:Row[]){
  check(lists.includes(name)&&Array.isArray(entries),'Choose a playlist')
  for(const e of entries){
    const p=get(s.posts,e.post)
    check((name==='Stories')===(p.kind==='Story')&&(name!=='Reels'||p.video),'Ineligible post '+p.id)
  }
}
export function feed(s:State,b:Row){
  eligible(s,b.name,b.entries)
  const f={id:id(),name:b.name,entries:b.entries.map((e:Row)=>({id:e.id||id(),post:e.post})),loop:!!b.loop,draft:!b.publish}
  check(new Set(f.entries.map(e=>e.id)).size===f.entries.length,'Duplicate entry ID')
  s.feeds=s.feeds.filter(x=>x.name!==b.name||!x.draft)
  s.feeds.push(f)
  if(b.publish)s.settings.published[b.name]=f.id
  return f
}
export function search(s:State,q:string){
  const term=q.trim().toLowerCase()
  function rank(p:Row){const u=p.username.toLowerCase();return u===term?0:u.startsWith(term)?1:p.name.toLowerCase().startsWith(term)?2:3}
  const profiles=s.profiles.filter(p=>!p.archived&&!p.hidden&&[p.name,p.username].some(t=>t.toLowerCase().includes(term))).sort((a,b)=>rank(a)-rank(b)||a.id.localeCompare(b.id))
  const posts=s.posts.filter(p=>!p.archived&&p.caption.toLowerCase().includes(term)).sort((a,b)=>a.id.localeCompare(b.id))
  return {profiles,posts}
}
export function social(s:State,actor:string,b:Row,now:number,options:Row={}):Row{
  const who=get(s.profiles,actor), at=options.history?b.at??now:now
  check(Number.isSafeInteger(at)&&Number.isFinite(new Date(at).getTime()),'Invalid story date')
  const stamp=()=>({id:options.cue||id(),author:actor,at,created:Date.now()})
  const sent=new Set<string>()
  function notify(to:string,type:string,ref:string,text=''){
    if(to===actor||options.silent||sent.has(to))return
    get(s.profiles,to);sent.add(to)
    s.alerts.push({...stamp(),id:options.cue&&to===options.recipient?options.cue:id(),to,type,ref,text,read:false,cue:options.cue})
  }
  function mentions(text:string,ref:string,tags:string[]=[]){
    const names=[...text.matchAll(/@([a-z0-9_.]{1,30})/gi)].map(x=>x[1].toLowerCase())
    for(const p of s.profiles)if(!p.archived&&(names.includes(p.username.toLowerCase())||tags.includes(p.id)))notify(p.id,'mention',ref)
  }
  const post=()=>get(s.posts,b.ref)
  function message(to:string,shared?:string){
    check(to!==actor,'Choose another profile');get(s.profiles,to)
    const m={...stamp(),to,ref:shared,asset:b.asset||null,text:str(b.text,4000,!shared&&!b.asset),seq:options.history?Number(b.seq||0):0,read:!!(options.history&&b.read)}
    check(Number.isSafeInteger(m.seq),'Invalid sequence')
    s.messages.push(m);notify(to,'message',m.id,m.text)
    return m
  }
  switch(b.op){
    case 'publish':case 'editPost':{
      const editing=b.op==='editPost'
      const p:Row=editing?post():{...stamp(),kind:b.kind,assets:b.assets,video:!!b.video,metrics:{}}
      check(p.author===actor||options.admin,'Only the author can edit',403)
      check(['Story','Post','Reel'].includes(p.kind)&&Array.isArray(p.assets)&&p.assets.length>0&&p.assets.length<=(p.video||p.kind!=='Post'?1:10)&&(p.kind!=='Reel'||p.video),'Invalid media selection')
      p.caption=str(b.caption,2200);p.tags=b.tags||[]
      check(Array.isArray(p.tags)&&p.tags.length<=20&&(p.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu)||[]).length<=30,'Too many tags')
      for(const t of p.tags)get(s.profiles,t)
      p.fit=b.fit||'fit';p.order=b.order||'oldest'
      if(!editing)s.posts.push(p)
      mentions(p.caption,p.id,p.tags)
      return p
    }
    case 'comment':{
      const p=post(),parent=b.parent?get(s.comments,b.parent):null
      check(!parent||(!parent.parent&&parent.ref===p.id),'One reply level only')
      const c={...stamp(),text:str(b.text,2200,true),ref:p.id,parent:parent?.id,pinned:!!(options.admin&&b.pinned),position:options.admin?Number(b.position||0):0}
      s.comments.push(c);bump(p,'comments',1)
      notify(parent?.author||p.author,parent?'reply':'comment',c.id,c.text);mentions(c.text,c.id)
      return c
    }
    case 'editComment':case 'archive':{
      const table=b.op==='editComment'?'comments':b.table
      check(['profiles','posts','comments','messages'].includes(table),'Invalid collection')
      const row=get(s[table],b.ref)
      check(options.admin||(['posts','comments'].includes(table)&&row.author===actor),'Access denied',403)
      if(b.op==='editComment'){
        row.text=str(b.text,2200,true)
        if(options.admin){row.pinned=!!b.pinned;row.position=Number(b.position||0)}
      }else{
        row.archived=true
        if(table==='comments')bump(get(s.posts,row.ref),'comments',-1)
      }
      return row
    }
    case 'edge':{
      const key=b.kind
      check(['like','commentLike','follow','save','repost','view','storyView'].includes(key),'Invalid interaction')
      const target=key==='follow'?get(s.profiles,b.ref):key==='commentLike'?get(s.comments,b.ref):post()
      check(key!=='follow'||target.id!==actor,'Cannot follow yourself')
      if(key==='view'&&options.take&&!options.views)return {}
      const session=key==='view'?options.session:null
      const prior=s.edges.find(e=>e.kind===key&&e.author===actor&&e.ref===b.ref&&(e.session??null)===session)
      const on=!!b.on
      if(on===!!prior)return prior||{}
      check(on||!['storyView','view'].includes(key)||options.admin,'View already counted')
      const e={...stamp(),kind:key,ref:b.ref,session}
      if(on)s.edges.push(e);else s.edges.splice(s.edges.indexOf(prior!),1)
      const delta=on?1:-1
      if(key==='follow')bump(who,'following',delta)
      bump(target,({follow:'followers',storyView:'views',commentLike:'likes'})[key]||key+'s',delta)
      if(on&&!['save','view','storyView'].includes(key))notify(target.author||target.id,key,b.ref)
      return e
    }
    case 'message':if(b.ref)post();return message(b.to,b.ref)
    case 'share':{
      const p=post()
      check(Array.isArray(b.to)&&b.to.length>=1&&b.to.length<=10&&new Set(b.to).size===b.to.length,'Select 1–10 recipients')
      for(const to of b.to)message(to,p.id)
      bump(p,'shares',1);return p
    }
    case 'read':{
      for(const a of s.alerts)if(a.to===actor&&(b.ref===a.id||(b.thread===a.author&&a.type==='message')))a.read=true
      for(const m of s.messages)if(m.to===actor&&m.author===b.thread&&!who.hideSeen)m.read=true
      return {}
    }
    case 'report':s.reports.push({...stamp(),ref:post().id,text:str(b.text,250)});return {}
    case 'alert':check(options.admin,'Access denied',403);notify(b.to,'notice',b.ref,str(b.text,500,true));return {}
    default:throw new Problem('Unsupported action')
  }
}
export function visible(s:State,user:string,now:number,versions:Row={}){
  const profiles=s.profiles.filter(p=>!p.archived&&(!p.hidden||p.id===user))
  const ids=new Set(profiles.map(p=>p.id))
  const posts=s.posts.filter(p=>ids.has(p.author)&&!p.archived&&!p.hidden&&(p.kind!=='Story'||p.at+86400000>now))
  const refs=new Set(posts.map(p=>p.id))
  const messages=s.messages.filter(m=>!m.archived&&!m.hidden&&(m.to===user||m.author===user)).sort((a,b)=>a.at-b.at||a.seq-b.seq||a.id.localeCompare(b.id))
  const removed=new Set(s.messages.filter(m=>m.to===user&&(m.archived||m.hidden)).map(m=>m.id))
  return {profiles,posts,comments:s.comments.filter(c=>refs.has(c.ref)&&!c.archived&&!c.hidden),messages,
    edges:s.edges.filter(e=>e.author===user||e.kind==='follow'||e.kind==='repost'||(e.kind==='storyView'&&posts.some(p=>p.id===e.ref&&p.author===user))),
    alerts:s.alerts.filter(n=>n.to===user&&!n.hidden&&(n.type!=='message'||!removed.has(n.ref))),feeds:s.feeds.filter(f=>!f.draft&&(versions[f.name]||s.settings.published[f.name])===f.id),settings:s.settings}
}
