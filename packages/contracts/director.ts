import {check,formatted,integer,str,visible,value,type Row,type State} from './core.ts'
import {validatePack} from './crowd.ts'

export const catalogue={
 follow:'started following you',mutual:'followed you back',request:'requested to follow you',accepted:'accepted your follow request',
 like:'liked your post',groupLikes:'liked your post',groupFollows:'started following you',comment:'commented',reply:'replied',
 mention:'mentioned you',tag:'tagged you',repost:'reposted your post',share:'shared your post',message:'sent a message',messageRequest:'sent a message request',
 storyLike:'liked your story',reaction:'reacted to your story',storyReply:'replied to your story',suggested:'Suggested for you'
}
export const postFields=['views','likes','comments','shares','reposts','saves']
export const profileFields=['followers','following','posts','mutuals']
export function blank():Row{return {people:[],comments:[],threads:[],alerts:[],lists:{},metrics:{},badges:{},relationships:{},appearance:{},states:{}}}
export function badge(n:bigint,b:Row){
 const cap=integer(b.cap??99)
 if(!n||b.style==='hidden')return ''
 if(b.style==='dot')return '●'
 if((!b.style||b.style==='capped')&&n>cap)return cap+'+'
 return formatted({director:true,mode:'lock',locked:String(n),format:b.style})
}
const natural=(n:any)=>integer(n??0)
const time=(at:number)=>check(Number.isSafeInteger(at)&&Math.abs(at)<=8640000000000000,'Supply a valid timestamp')
function unique(rows:Row[],max=5000){
 check(Array.isArray(rows)&&rows.length<=max&&new Set(rows.map(p=>p.id)).size===rows.length,'Duplicate IDs or too many rows')
}
export function actual(s:State,ref:string,key:string){
 if(key==='posts')return s.posts.filter(p=>p.author===ref&&p.kind!=='Story'&&!p.archived&&!p.hidden).length
 if(key==='comments')return s.comments.filter(c=>c.ref===ref&&!c.archived&&!c.hidden).length
 if(key==='shares')return Math.max(0,Number(s.posts.find(p=>p.id===ref)?.metrics?.shares?.actual||0))
 const kind=({followers:'follow',following:'follow',views:'view'})[key]||key.slice(0,-1)
 return s.edges.filter(e=>(e.kind===kind||key==='views'&&e.kind==='storyView')&&(key==='following'?e.author:e.ref)===ref).length
}
function validateMetric(m:Row){
 check(['actual','fixed','baseline'].includes(m.mode)&&['exact','group','compact'].includes(m.format??'compact'),'Invalid metric policy')
 if(m.mode!=='actual')integer(m.amount)
 str(m.label,64)
}
export function route(n:Row){
 if(['groupLikes','groupFollows'].includes(n.type))return ['People',n.id]
 if(['message','messageRequest'].includes(n.type))return ['Thread',n.author]
 if(['storyLike','storyReply','reaction'].includes(n.type))return [n.expired?'Expired':'Story',n.ref]
 if(['comment','reply'].includes(n.type))return ['Comments',n.ref]
 if(['like','share','repost','tag','mention'].includes(n.type)&&n.ref)return ['Post',n.ref]
 return ['Profile',n.author]
}
export function validate(s:State,w:Row,config:Row,now:number){
 const viewer=config.target,v=visible(s,viewer,now)
 const warnings:string[]=w.people.length?validatePack(w.people,s.profiles,w.license):[]
 const people=new Set([...v.profiles,...w.people].map(x=>x.id)),posts=new Map(v.posts.map(x=>[x.id,x]))
 const person=(id:string)=>check(people.has(id),'Missing visible profile '+id)
 const post=(id:string)=>check(posts.has(id),'Missing or expired post '+id)
 person(viewer)
 const assets=new Set<string>()
 function avatar(p:Row){if(p.avatar&&!p.avatar.startsWith('art:')&&!p.avatar.startsWith('cast:'))assets.add(p.avatar)}
 for(const p of [...w.people,...v.profiles]){avatar(p);for(const ref of p.grid||[])post(ref)}
 for(const p of v.posts)for(const a of p.assets)assets.add(a)
 for(const [ref,fields] of Object.entries<Row>(w.appearance)){
   if(!posts.has(ref))person(ref)
   for(const k of Object.keys(fields))check(['verified','bio','at','online','seen','grid','name'].includes(k),'Unsupported appearance field')
   if(fields.at!=null)time(fields.at)
   if(fields.bio!=null)str(fields.bio,150)
   for(const item of fields.grid||[])post(item)
 }
 for(const [id,m] of Object.entries<Row>(w.metrics)){
   const cut=id.lastIndexOf('/'),ref=id.slice(0,cut),key=id.slice(cut+1)
   check(posts.has(ref)?postFields.includes(key):people.has(ref)&&profileFields.includes(key),'Missing metric target '+id)
   validateMetric(m)
   if(m.label)warnings.push('Custom label · '+id+' · check drill-down wording')
 }
 const totals:Row={}
 for(const c of w.comments){
   post(c.ref);person(c.author);time(c.at);str(c.text,2200,true);natural(c.likes);natural(c.replies)
   check(/^comment:[a-z0-9:_-]{1,100}$/i.test(c.id)&&!/[{}]|^comment \d+$/i.test(c.text),'Check comment ID or unresolved placeholder')
   ;(totals[c.ref]??=[]).push(c)
 }
 const comments=new Map<string,Row>(w.comments.map(c=>[c.id,c]))
 check(comments.size===w.comments.length,'Duplicate comment ID')
 for(const c of w.comments)if(c.parent){
   const parent=comments.get(c.parent)
   check(parent&&!parent.parent&&parent.ref===c.ref,'Missing parent or nested reply')
 }
 function capacity(key:string,count:number){
   const m=w.metrics[key]
   const [ref,field]=key.split('/')
   const inherited=[...v.posts,...v.profiles].find(p=>p.id===ref)?.metrics?.[field]
   if(!m&&inherited)check(BigInt(count)<=integer(value(inherited)),'Raise inherited '+key+' or shorten its prepared list')
   if(m)check(BigInt(count)<=(m.mode==='actual'?BigInt(actual(s,key.split('/')[0],key.split('/')[1])):integer(m.amount)),'Raise '+key+' or shorten its prepared list')
 }
 for(const [ref,rows] of Object.entries<Row[]>(totals)){
   unique(rows)
   if(new Set(rows.map(c=>c.text.trim().toLowerCase())).size!==rows.length){
     check(w.repeat,'Allow repetition explicitly or replace duplicate comments');warnings.push('Repeated comment text')
   }
   capacity(ref+'/comments',rows.length+v.comments.filter(c=>c.ref===ref).length)
 }
 if(w.scroll){
   post(w.scroll)
   const m=w.metrics[w.scroll+'/comments']
   check(m,'Set a headline before planning a scroll')
   if(natural(m.amount)>=40n)check((totals[w.scroll]||[]).filter(c=>!c.parent).length>=40,'Prepare at least 40 top-level comments')
 }
 for(const [key,ids] of Object.entries<string[]>(w.lists)){
   const [ref,k]=key.split('/')
   check(['likes','reposts','followers','following','mutuals','views','suggested','group'].includes(k),'Choose a supported list')
   if(k!=='group'){if(!posts.has(ref))person(ref);capacity(key,ids.length)}
   check(Array.isArray(ids)&&ids.length<=5000&&new Set(ids).size===ids.length,'Remove duplicate identities or shorten list')
   ids.forEach(person)
 }
 unique(w.threads,500)
 const threads=new Map<string,Row>()
 for(const t of w.threads){
   person(t.id);threads.set(t.id,t)
   check(t.id!==viewer&&['Primary','Requests','General'].includes(t.tab)&&t.messages?.length>0,'Supply a contact, tab and first message')
   natural(t.unread);natural(t.contribution??1)
   let prev=-Infinity
   for(const m of t.messages){
     time(m.at);check(m.at>=prev,'Order conversation by story time');prev=m.at
     str(m.text,4000,!m.asset&&!m.ref)
     if(m.asset)assets.add(m.asset)
     if(m.ref)post(m.ref)
   }
   if(t.snippet&&t.snippet!==t.messages.at(-1).text){check(t.independent,'Snippet does not match thread');warnings.push('Independent snippet · '+t.id)}
   if(t.typingUntil!=null)check(Number.isInteger(t.typingUntil)&&t.typingUntil>=0&&t.typingUntil<=1800000,'Choose a finite typing duration')
 }
 unique(w.alerts)
 for(const n of w.alerts){
   person(n.author);time(n.at);str(n.text,500)
   check(typeof n.id==='string'&&/^[a-z0-9:_-]{1,100}$/i.test(n.id)&&n.author!==viewer&&Object.hasOwn(catalogue,n.type),'Choose a notification type and another person')
   check(!n.effect||n.effect==='presentation','Use a real account action in Notifications and Cues')
   const [screen,ref]=route(n)
   if(screen==='People'){
     const list=w.lists[ref+'/group']
     check(list?.includes(n.author)&&integer(n.count)>=BigInt(list.length),'Prepare the leading person and group count')
     if(n.type==='groupLikes')post(n.ref)
   }
   if(screen==='Thread')check(threads.has(ref)&&(threads.get(ref)?.tab==='Requests')===(n.type==='messageRequest'),'Prepare a matching conversation and tab')
   if(screen==='Comments')check(comments.get(ref)?.author===n.author&&!!comments.get(ref)?.parent===(n.type==='reply'),'Select the matching comment or reply')
   if(screen==='Post'||screen==='Story'){post(ref);check((posts.get(ref)?.kind==='Story')===(screen==='Story'),'Check target type')}
 }
 for(const ref of Object.keys(w.relationships))person(ref)
 for(const [key,b] of Object.entries<Row>(w.badges)){
   check(['main','requests','activity'].includes(key)&&['actual','fixed','decrement'].includes(b.mode)&&['exact','compact','dot','capped','hidden'].includes(b.style??'capped'),'Unknown badge policy')
   if(b.mode!=='actual')integer(b.amount)
   natural(b.cap)
 }
 for(const key of Object.keys(w.states)){
   const [kind,ref]=key.split('/')
   check(['follow','like','save','repost','storyView'].includes(kind)&&typeof w.states[key]==='boolean','Choose a valid button state')
   if(kind==='follow')person(ref);else post(ref)
 }
 if(w.recent)check(Array.isArray(w.recent)&&w.recent.length<=50&&w.recent.every(x=>str(x,100,true)),'Check recent searches')
 for(const n of Object.values(w.tags||{}))natural(n)
 if(config.route==='Profile')person(config.ref||viewer)
 if(config.route==='Thread'){person(config.ref);check(threads.has(config.ref)||v.messages.some(m=>[m.author,m.to].includes(config.ref)),'Prepare the launch conversation')}
 if(config.route==='Reels')check(v.feeds.some(f=>f.name==='Reels'&&f.entries.length>(config.index||0)),'Publish a reel playlist and choose an available index')
 if(config.route==='Story')check(posts.get(config.ref)?.kind==='Story','Select a visible story')
 if(config.route==='Post')post(config.ref)
 check(JSON.stringify(w).length<=6000000,'Split the presentation into smaller revisions')
 resolveWorld(s,w,viewer,[])
 return {assets:[...assets],warnings}
}

// One pure projection for the phone API, continuity inspector and local preview.
// Only small differences travel after the device has acknowledged the pinned material.
export function resolveWorld(s:State,w:Row,viewer:string,events:Row[]){
 const relationships:Row={},states={...w.states},changes:Row={},metrics:Row={...w.metrics},delta:Row={},lists:Row={}
 const threads=new Map<string,Row>(),alerts=new Map<string,Row>(),added:Row[]=[],sent:Row[]=[]
 const badges:Row={},policies:Row=structuredClone(w.badges)
 const ids=new Set([...s.profiles,...w.people].map(p=>p.id))
 const comments=new Map<string,Row>(w.comments.map(c=>[c.id,c]))
 function thread(t:Row){
   const {messages,...rest}=t,last=messages.at(-1)
   threads.set(t.id,{...rest,at:last.at,snippet:t.independent?t.snippet:last.text||'Attachment',unread:String(natural(t.unread))})
 }
 w.threads.forEach(thread)
 function notify(n:Row){
   if(alerts.has(n.id))return
   if(['follow','mutual','accepted','request','suggested'].includes(n.type))
     relationships[n.author]={following:['mutual','accepted'].includes(n.type),follows:['follow','mutual'].includes(n.type)}
   const [screen,destination]=route(n),c=comments.get(n.ref)
   const group=screen==='People'?'and '+formatted({director:true,mode:'lock',locked:String(integer(n.count)-1n),format:'group'})+' others ':''
   const body=n.text||c?.text||(screen==='Thread'?threads.get(n.author)?.snippet:'')
   alerts.set(n.id,{...n,screen,destination,post:c?.ref||(['Post','Story'].includes(screen)?n.ref:''),to:viewer,
     text:group+catalogue[n.type]+(body?' · '+body:''),cue:n.id})
 }
 w.alerts.forEach(notify)
 Object.assign(relationships,structuredClone(w.relationships))
 const actualMain=new Set(s.messages.filter(m=>m.to===viewer&&!m.read&&!m.hidden&&!m.archived).map(m=>m.author)).size
 const actualActivity=s.alerts.filter(n=>n.to===viewer&&!n.read&&n.type!=='message').length
 function contribution(k:string){
   if(k==='activity')return BigInt([...alerts.values()].filter(n=>!n.read).length)
   let total=0n
   for(const t of threads.values())if(natural(t.unread)>0n&&(k==='requests'?t.tab==='Requests':t.tab!=='Requests'||policies.main?.includeRequests))total+=natural(t.contribution??1)
   return total
 }
 const remainder:Row={}
 function initialize(k:string){
   const b=policies[k]
   remainder[k]=b?.mode==='decrement'?integer(b.amount)-contribution(k):0n
   check(remainder[k]>=0n,'Unread contributions exceed '+k+' badge')
 }
 for(const k of ['main','requests','activity'])initialize(k)
 function add(key:string,n:number){
   delta[key]=String(integer((BigInt(delta[key]||0)+BigInt(n)),true))
 }
 for(const e of events){
   const ref=e.ref,t=threads.get(ref)
   switch(e.action){
     case 'follow':{
       check(ids.has(ref)&&viewer!==ref,'Unknown contact')
       const rel=relationships[ref]??={following:false}
       if(!!rel.following!==e.on){
         if(e.on||rel.applied){add(ref+'/followers',e.on?1:-1);add(viewer+'/following',e.on?1:-1)}
         rel.applied=e.on;rel.following=e.on
       }
       break
     }
     case 'confirm':case 'dismiss':case 'open':{
       const n=alerts.get(ref)
       if(!n)break
       n.read=true
       if(e.action==='confirm'&&n.type==='request'){relationships[n.author].follows=true;n.confirmed=true}
       if(e.action==='dismiss')alerts.delete(ref)
       break
     }
     case 'read':if(t)t.unread='0';break
     case 'all':
       for(const row of threads.values())row.unread='0'
       remainder.main=remainder.requests=0n;break
     case 'accept':if(t?.tab==='Requests')t.tab='Primary';break
     case 'delete':
       if(t?.tab==='Requests'){
         threads.delete(ref)
         for(const [id,n] of alerts)if(n.type==='messageRequest'&&n.author===ref)alerts.delete(id)
       }
       break
     case 'send':case 'incoming':{
       check(ids.has(ref)&&ref!==viewer,'Unknown contact')
       const incoming=e.action==='incoming'
       const row=t||{id:ref,tab:'Primary',unread:'0'}
       const msg={id:e.id,at:e.at,text:str(e.text,4000,!e.post&&!e.asset),author:incoming?ref:viewer,to:incoming?viewer:ref,ref:e.post,asset:e.asset}
       sent.push(msg)
       Object.assign(row,{at:e.at,snippet:e.text||'Attachment',unread:incoming?String(natural(row.unread)+1n):'0'})
       threads.set(ref,row)
       break
     }
     case 'commentLike':{
       const c=comments.get(ref)
       check(c,'Missing comment')
       const liked=changes[ref]?.liked??!!c.liked
       if(liked!==e.on)changes[ref]={liked:e.on,likes:String([0n,natural(c.likes)+(e.on?1n:0n)-(c.liked?1n:0n)].reduce((a,b)=>a>b?a:b))}
       break
     }
     case 'reply':case 'append':{
       const parent=comments.get(ref)
       if(e.action==='reply')check(parent&&!parent.parent,'Choose a top-level comment')
       const c={id:e.id,author:e.author||viewer,text:str(e.text,2200,true),at:e.at,ref:parent?.ref||ref,parent:parent?.id,position:-1}
       check(!comments.has(c.id)&&ids.has(c.author)&&s.posts.some(p=>p.id===c.ref),'Invalid comment binding')
       comments.set(c.id,c);added.unshift(c);add(c.ref+'/comments',1);break
     }
     case 'notify':notify({...e.notification,at:e.at||e.notification.at,cue:e.id});break
     case 'state':states[ref]=e.on;break
     case 'typing':if(t)t.typingUntil=e.until;break
     case 'swap':lists[ref]=e.rows;break
     case 'badge':policies[ref]=e.policy;initialize(ref);break
     case 'keyframe':
       metrics[ref]={...metrics[ref],...e.policy,source:'take'}
       if(e.clear)delta[ref]='0'
       break
     case 'delta':add(ref,e.amount);break
     default:check(false,'Unsupported presentation action')
   }
 }
 for(const [k,count] of Object.entries({main:actualMain,requests:0,activity:actualActivity})){
   const b=policies[k]||{mode:'actual'}
   const total=b.mode==='actual'?BigInt(count):b.mode==='fixed'?integer(b.amount):remainder[k]+contribution(k)
   badges[k]={...b,total:String(integer(total)),remainder:String(remainder[k]),display:badge(total,b)}
 }
 const numbers:Row={}
 for(const [id,m] of Object.entries<Row>(metrics)){
   const [ref,key]=id.split('/'),real=actual(s,ref,key)
   const source=m.source||'viewer',amount=m.mode==='actual'?String(real):m.amount
   const raw={director:true,mode:'add',base:amount,actual:m.mode==='baseline'?delta[id]||'0':'0',scripted:'0',format:m.format||'compact',label:m.label}
   numbers[id]={...raw,source,policy:m.mode,real,total:value(raw),display:formatted(raw)}
 }
 return {numbers,badges,threads:[...threads.values()].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||b.at-a.at),alerts:[...alerts.values()],changes,states,relationships,added,sent,lists}
}
