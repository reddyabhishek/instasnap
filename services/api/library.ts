import {check,id,str,get,integer,metric,social,type Row,type State} from '../../packages/contracts/core.ts'
import {actual} from '../../packages/contracts/director.ts'
import {draw} from '../../packages/contracts/queue.ts'
import {sha,type Query} from './db.ts'

const first='Ari High Anu Toby Jai Lotus Nila Coast Miso Kabir Mira Rio Dev Bay Ria Spice Theo Maple Dia Lane Meena Indigo Arjun Snow Terrace Nia Jaipur Neil Bean Alpine Glen Rani Maki Veer Falls Tara Dune Biscuit Reef Avi Rohan Tram Sana Marigold Ravi Orchard Leela Violet Hari Aurora Canvas Luna Yusuf Atoll Pari Mango Sam Stone Yuki Sunny Mohan Ridge Asha Blossom Raj Blue Kira Cove Bruno Sara Cabin Ishan Nori Maya Prism Ira Atlas Ram Hibiscus Radha Ines Forest Kunal Paris Aditi Hills Balloon Nikhil Masala Nina Olive Yash Berry Uma Heather Sid River Zoe North Orbit'.split(' ')
export type Principal={kind:'actor'|'bot',id:string}
export function library(p:Row){
 const used=new Set(p.state.profiles.map(a=>a.username.toLowerCase()))
 return first.map((name,i):Row=>{
   const h=sha((p.state.settings.castOrigin||p.id)+'/cast-1/'+i)
   const uid=h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32)
   const existing=p.state.profiles.find(a=>a.id===uid)
   if(existing)return existing
   let username=name.toLowerCase()+'.'+h.slice(0,6)
   while(used.has(username))username+='_'
   used.add(username)
   return {id:uid,name,username,bot:true,verified:i%2===0,avatar:'cast:'+i,metrics:{},revision:1}
 })
}
export function materialize(p:Row,refs:Iterable<string>){
 const ids=new Set(refs)
 if([...ids].every(k=>!k||p.state.profiles.some(a=>a.id===k)))return
 for(const a of library(p))if(ids.has(a.id)&&!p.state.profiles.some(x=>x.id===a.id))p.state.profiles.push(a)
}
export function totals(s:State,person:Row,settings?:Row){
 for(const k of ['posts','following','followers']){
   const policy=settings?.[k],n=actual(s,person.id,k)
   if(policy){
     if(policy.mode==='inherit'){delete person.metrics?.[k];continue}
     check(['actual','fixed','baseline'].includes(policy.mode)&&['exact','compact','group'].includes(policy.format),'Check count source and format')
     const amount=policy.mode==='actual'?0n:integer(policy.amount)
     if(policy.mode!=='actual')check(amount>=n,'Count is smaller than prepared '+k)
     person.metrics??={}
     person.metrics[k]={mode:policy.mode==='fixed'?'lock':'add',locked:String(amount),base:String(policy.mode==='baseline'?amount-BigInt(n):0),actual:String(n),scripted:'0',format:policy.format,policy:policy.mode}
   }
   const m=person.metrics?.[k]
   if(k==='posts'&&m?.policy){
     if(m.mode==='lock')check(BigInt(m.locked)>=n,'Raise the fixed post count before publishing')
     m.actual=String(n)
   }
 }
}
export function fill(p:Row,viewer:string,count:number,at:number){
 const s:State=p.state
 check(count===0||Number.isInteger(count)&&count>=15&&count<=20,'Choose 15–20 chats or turn off')
 const partners=new Set(s.messages.filter(m=>!m.request&&!m.archived&&!m.hidden&&(m.to===viewer||m.author===viewer)).map(m=>m.author===viewer?m.to:m.author))
 const random=draw(p.id+viewer+'inbox-1')
 const pool=library(p).filter(a=>!a.archived&&!a.retired&&!a.blocked&&a.id!==viewer&&!partners.has(a.id)).map(a=>({a,n:random()})).sort((x,y)=>x.n-y.n)
 const needed=Math.max(0,count-partners.size)
 check(pool.length>=needed,'Restore more bot profiles')
 const lines=[
 ['Free for coffee?','After three?','Perfect','See you there','On my way'],
 ['Did you get the photos?','Just saw them!','Love the second one','That’s my favourite too','😊'],
 ['How was the walk?','Beautiful out there','Send me the route?','I’ll send it tonight','Thanks!'],
 ['Are you around tomorrow?','In the morning','Let’s catch up then','Sounds good','Around ten?'],
 ['Made it home?','Just got in','Good to hear','Thanks for today','Anytime!'],
 ['Found the little place by the park','Was it open?','Yes!','Let’s go this weekend','🙌']
 ]
 for(let i=0;i<needed;i++){
   const peer=pool[i].a.id
   materialize(p,[peer])
   const n=2+Math.floor(random()*4),start=random()>.5
   for(let j=0;j<n;j++){
     const out=(j%2===0)===start
     const stable=sha([p.id,viewer,peer,j,'inbox-1'].join('/')).slice(0,32)
     const messageId=stable.replace(/^(.{8})(....)(....)(....)(.*)$/,'$1-$2-$3-$4-$5')
     const duplicate=s.messages.some(m=>m.id===messageId)
     s.messages.push({id:duplicate?id():messageId,author:out?viewer:peer,to:out?peer:viewer,at:at-(i+1)*3437000-(n-j)*45000,read:true,text:lines[i%lines.length][j],starter:viewer,seq:j})
   }
 }
 s.settings.inboxes??={}
 s.settings.inboxes[viewer]={count,version:1}
 return needed
}
// Used on an ephemeral SELECT result when browsing. Only explicit edits persist this projection.
export function starters(p:Row,viewer:string){
 if(!p.library_clock||p.state.settings.inboxes?.[viewer]||p.run&&!p.run.nativeOnly)return
 materialize(p,[viewer])
 get(p.state.profiles,viewer)
 const available=library(p).filter(a=>!a.retired&&!a.blocked&&a.id!==viewer)
 if(available.length>=18)fill(p,viewer,18,+new Date(p.library_clock))
}
export async function curate(q:Query,p:Row,b:Row){
 const s:State=p.state
 check(!p.run,'End rehearsal before library edits')
 materialize(p,[b.id,b.author,b.to])
 if(b.op==='inbox'){
   const person=get(s.profiles,b.id)
   if(b.blank)for(const m of s.messages)if(m.to===person.id||m.author===person.id)m.archived=true
   return {count:fill(p,b.id,b.blank?0:b.count,+new Date(p.library_clock||Date.now()))}
 }
 if(b.op==='conversation'){
   if(b.viewer)starters(p,b.viewer)
   const row=get(s.messages,b.id)
   if(b.viewer)check(row.author===b.viewer||row.to===b.viewer,'Choose a message in this inbox')
   if(b.deleteMessage===true){
     check(!b.archive&&b.pin==null&&b.text===undefined&&b.at===undefined,'Delete one message at a time')
     row.archived=true
     return {}
   }
   if(b.at!==undefined){
     check(Number.isSafeInteger(b.at)&&Number.isFinite(new Date(b.at).getTime()),'Invalid story date')
     row.at=b.at
   }
   if(b.text!==undefined)row.text=str(b.text,4000,!row.ref&&!row.asset)
   if(b.at!==undefined||b.text!==undefined)for(const n of s.alerts){
     if(n.type==='message'&&n.ref===row.id){n.at=row.at;n.text=row.text}
   }
   for(const m of s.messages)if(m.author===row.author&&m.to===row.to||m.to===row.author&&m.author===row.to){
     if(b.pin!=null)m.pinned=!!b.pin
     if(b.archive)m.archived=true
   }
   return {}
 }
 const a=s.profiles.find(x=>x.id===b.id)
 check(a,'Choose a profile')
 if(b.op==='bot'){
   check(a!.bot,'Choose a bot')
   if(b.name!==undefined)a!.name=str(b.name,64,true)
   if(b.avatar)a!.avatar=b.avatar
   if(b.verified!=null)a!.verified=!!b.verified
   if(b.retired!=null)a!.retired=!!b.retired
   a!.revision++
 }
 if(b.policies)totals(s,a!,b.policies)
 if(a!.bot)await q('INSERT INTO library_revision(project,subject,revision,body) VALUES($1,$2,$3,$4)',[p.id,a!.id,id(),a])
 return {id:a!.id}
}
