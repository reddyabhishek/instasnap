import {check,id,str,get,visible,type State,type Row} from './core.ts'
import {catalogue,route} from './director.ts'

export const needsPost=['like','comment','reply','share','repost','groupLikes','mention','tag']
export const stories=['storyLike','storyReply','reaction']
export const needsText=['message','messageRequest','comment','reply','reaction','storyReply']
export const mainTypes=['like','follow','comment','message','share','repost']
export function draw(seed:string){
 let a=2166136261
 for(const c of seed)a=Math.imul(a^c.charCodeAt(0),16777619)
 return ()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296}
}
export function schedule(rows:Row[],policy:Row={},seed:string){
 const random=draw(seed),low=Number(policy.low??4),high=Number(policy.high??12),lead=Number(policy.lead??2)
 check([low,high,lead].every(Number.isSafeInteger)&&low>=1&&high>=low&&high<=120&&lead>=1&&lead<=120,'Check timing range in seconds')
 let offset=0
 return rows.map((r,i)=>{
   const gap=Number(r.gap||(i?low+Math.floor(random()*(high-low+1)):lead))
   check(Number.isSafeInteger(gap)&&gap>=1&&gap<=120,'Check gap at row '+(i+1))
   offset+=gap*1000
   check(offset<=3300000,'Keep playback under 55 minutes')
   return {...r,gap,offset}
 })
}
export function batch(n:number,types:string[],people:string[],posts:string[],lines:string[],seed:string,prior:Row[]=[]){
 check(Number.isInteger(n)&&n>=1&&n<=100&&n+prior.length<=200,'Choose 1–100 rows within the 200 row limit')
 check(people.length&&types.length,'Select senders and types')
 const random=draw(seed),pick=(a:string[])=>a[Math.floor(random()*a.length)]
 const out:Row[]=[],used=new Set(prior.filter(r=>['follow','request'].includes(r.type)).map(r=>r.author))
 for(let i=0;i<n;i++){
   const type=types[i%types.length]
   check(Object.hasOwn(catalogue,type),'Choose an available type')
   const pool=['follow','request'].includes(type)?people.filter(p=>!used.has(p)):people
   check(pool.length,'Choose more eligible senders')
   const author=pick(pool)
   if(pool!==people)used.add(author)
   const post=needsPost.includes(type)?pick(posts):'',text=needsText.includes(type)?pick(lines):''
   check(!needsPost.includes(type)||post,'Choose a visible actor post')
   check(!needsText.includes(type)||text,'Supply approved text')
   const row={type,author,post,text}
   if(same(row,out.at(-1)||prior.at(-1))){
     const other=pool.find(x=>x!==author)
     check(other,'Choose more senders for adjacent rows');row.author=other
   }
   out.push(row)
 }
 return out
}
function same(a:Row,b?:Row){return b&&['type','author','post','text','existing'].every(k=>(a[k]||'')===(b[k]||''))}
export function resolveQueue(s:State,draft:Row,now:number){
 const {target,device,rows}=draft,v=visible(s,target,now)
 check(!get(v.profiles,target).bot&&device,'Choose a real profile and phone')
 check(Array.isArray(rows)&&rows.length&&rows.length<=200,'Add 1–200 notifications')
 const following=new Set()
 const events:Row[]=rows.map((r,i)=>{
   const label='Row '+(i+1)+' · ',type=r.type
   check(Object.hasOwn(catalogue,type)&&!same(r,rows[i-1]),label+'Check type or repeated content')
   const sender=v.profiles.find(a=>a.id===r.author&&!a.blocked)
   check(sender&&r.author!==target,label+'Choose another visible sender')
   const author=sender.id,story=stories.includes(type)
   const p=v.posts.find(p=>p.id===r.post&&p.author===target&&(p.kind==='Story')===story)
   const expired=story&&!!r.expired
   const picture=needsPost.includes(type)||story&&!expired
   check(!picture||p,label+'Select an available '+(story?'story':'post')+' belonging to the recipient')
   if(['follow','request'].includes(type)){
     check(!following.has(author),label+'Repeated follow or request');following.add(author)
   }
   const existing=r.existing&&v.comments.find(c=>c.id===r.existing&&c.ref===p?.id&&c.author===author)
   check(!r.existing||existing&&type===(existing.parent?'reply':'comment'),label+'Check linked comment')
   const parent=existing?.parent||r.parent
   if(type==='reply')check(v.comments.some(c=>c.id===parent&&c.ref===p?.id&&!c.parent),label+'Choose a top-level comment')
   const text=existing?.text||str(r.text,2200)
   if(needsText.includes(type))check(text.trim(),label+'Enter content')
   if(r.storyAt!==undefined)check(type==='message'&&Number.isSafeInteger(r.storyAt)&&Number.isFinite(new Date(r.storyAt).getTime()),label+'Check message story time')
   const group=type==='groupLikes'||type==='groupFollows'
   const count=Number(r.count||3)
   check(!group||Number.isSafeInteger(count)&&count>=2&&count<=1000000000,label+'Check group count')
   const sample=group?[author,...v.profiles.filter(x=>x.id!==author&&x.id!==target).slice(0,Math.min(count-1,9)).map(x=>x.id)]:[]
   const wording=(group?'and '+(count-1).toLocaleString('en-US')+' others ':'')+catalogue[type]
   return {author,type,storyAt:r.storyAt,post:picture?p!.id:'',image:picture?p!.assets[0]:sender.avatar||'',picture,expired,
      existing:existing?.id,parent:type==='reply'?parent:undefined,title:sender.name||sender.username,text,sample,
      body:wording+(text?' · '+text:''),gap:r.gap?Number(r.gap):undefined,contribute:r.contribute!==false,count}
 })
 const seed=str(draft.seed,100)||id()
 const timing={low:Number(draft.timing?.low??4),high:Number(draft.timing?.high??12),lead:Number(draft.timing?.lead??2)}
 schedule(events,timing,seed)
 return {title:str(draft.title,80,true),target,device,rows:events,seed,timing,archived:!!draft.archived}
}
export function cardRoute(e:Row){
 const ref=e.existing||(['comment','reply'].includes(e.type)?e.id:e.post)
 const [screen,destination]=route({...e,ref})
 return {ref,screen,destination}
}
