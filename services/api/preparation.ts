import {check,get,visible} from '../../packages/contracts/core.ts'
import type {Row,State} from '../../packages/contracts/core.ts'
import {story} from '../../packages/contracts/takes.ts'
import {sha,type Query} from './db.ts'

// Pin only the surfaces referenced by this script. Other permitted items are fetched on demand.
export function requiredAssets(s:State,r:Row,now:number){
  const v=visible(s,r.target,story(r,now)), ids=new Set<string>(), posts=new Set<string>()
  const add=(id:string)=>{if(id&&!id.startsWith('cast:'))ids.add(id)}
  const person=(id:string)=>{if(id)add(get(v.profiles,id).avatar)}
  const playlist=(f:Row)=>f.entries.forEach(e=>posts.add(e.post))
  person(r.target)
  for(const f of v.feeds)playlist(f)
  add(r.prepared);r.material?.forEach(add)
  for(const c of [r,...r.cues]){
    person(c.author)
    if(c.op==='feed')playlist(get(s.feeds,c.ref))
    if(c.ref==='$upload')continue
    if(c.route==='Profile'&&!r.world){
      const who=c.ref||r.target
      person(who)
      for(const p of v.posts)if(p.author===who)posts.add(p.id)
    }
    if(c.route==='Thread'&&!r.world)person(c.ref)
    if(c.route==='Post'||v.posts.some(p=>p.id===c.ref))posts.add(c.ref)
    if(c.kind==='commentLike')posts.add(get(v.comments,c.ref).ref)
    if(c.match&&v.posts.some(p=>p.id===c.match))posts.add(c.match)
  }
  for(const m of v.messages){
    add(m.asset);person(m.author);person(m.to)
    if(m.ref&&v.posts.some(p=>p.id===m.ref))posts.add(m.ref)
  }
  for(const p of posts){
    const row=get(v.posts,p);person(row.author);row.assets.forEach(add)
  }
  for(const c of v.comments)if(posts.has(c.ref))person(c.author)
  for(const n of v.alerts)if(v.profiles.some(p=>p.id===n.author))person(n.author)
  return [...ids].sort()
}
export async function buildManifest(q:Query,project:string,s:State,r:Row,now:number){
  const ids=requiredAssets(s,r,now)
  const rows=await q("SELECT id,versions FROM asset WHERE project=$1 AND status='ready' AND id=ANY($2::uuid[])",[project,ids])
  const files=ids.flatMap(id=>['poster','small','play'].map(name=>{
    const v=rows.find(a=>a.id===id)?.versions[name]
    check(v?.size>0&&/^[a-f0-9]{64}$/.test(v.sha),'Missing asset '+id+' / '+name)
    return {id,name,size:v.size,sha:v.sha}
  }))
  return {files,bytes:files.reduce((sum,f)=>sum+f.size,0),digest:sha(JSON.stringify([r.id,r.epoch,r.world,files]))}
}
