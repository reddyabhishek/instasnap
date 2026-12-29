import {parseStory,storyLabel} from './story-time.ts'
import {Access,Phones} from './access.tsx'
import {Queues,cast,PostChoice,Person} from './queues.tsx'
import {Bots,Totals,Publish,Inbox} from './library.tsx'
import {Crowd,Director} from './director.tsx'
import React,{useState,useEffect,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {api,transfer,media,download} from './client.ts'
import {lists,metrics,formatted,metric,setMetric,id} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import {Studio} from './studio.tsx'
import './style.css'

const pages=['Overview','Profiles','Content','Feeds','Messages','Notifications','Scenes and Takes','Devices','Imports and Exports','Audit','Project','Director Studio']
const brand=<strong className="brand"><i/>InstaSnap</strong>
export const opts=(rows:Row[])=>rows.filter(r=>!r.archived).map(r=><option key={r.id} value={r.id}>{r.username||r.label||r.title||((r.kind||'')+' '+(r.caption||'').slice(0,28)+' · '+r.id.slice(0,8))}</option>)
export function Field({name,value,set,items,type='text',...rest}:any){
 const props={value:value??'',onChange:(e:any)=>set(e.target.value),...rest}
 return <label>{name}{items?<select {...props}><option value="">Choose…</option>{Array.isArray(items)&&typeof items[0]==='string'?items.map(x=><option key={x}>{x}</option>):items}</select>:type==='textarea'?<textarea {...props}/>:<input type={type} {...props}/>}</label>
}
export const Toggle=({name,on,set}:any)=><label className="check"><input type="checkbox" checked={!!on} onChange={e=>set(e.target.checked)}/>{name}</label>
export function fields(d:Row,set:(v:any)=>void){
 return (k:string,name:string,items?:any,type?:string)=><Field key={k} name={name} value={d[k]} items={items} type={type} set={v=>set({...d,[k]:v})}/>
}
function Grid({columns,rows}:any){
 return <div className="table"><table><thead><tr>{columns.map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table>{!rows.length&&<p className="empty">No records yet</p>}</div>
}
export function Order({rows,set,label}:any){
 const drag=useRef(0)
 function move(from:number,to:number){const a=rows.slice();a.splice(to,0,...a.splice(from,1));set(a)}
 return rows.map((r,i)=><div key={r.id||i} className="line" draggable onDragStart={()=>drag.current=i} onDragOver={e=>e.preventDefault()} onDrop={()=>move(drag.current,i)}>
 <small>{i+1}</small><span>{label(r,i)}</span>
 <button aria-label="Move up" disabled={!i} onClick={()=>move(i,i-1)}>↑</button><button aria-label="Move down" disabled={i===rows.length-1} onClick={()=>move(i,i+1)}>↓</button>
 <button onClick={()=>set([...rows.slice(0,i+1),{...r,id:id()},...rows.slice(i+1)])}>Duplicate</button>
 <button onClick={()=>set(rows.filter((_,n)=>n!==i))}>Remove</button></div>)
}
function Login({load}:any){
 const [d,set]=useState<Row>({}),[error,msg]=useState(''),[mode,choose]=useState('login')
 const f=fields(d,set)
 const change=k=>{choose(k);set({login:d.login});msg('')}
 return <div className="login"><form onSubmit={async e=>{e.preventDefault();try{
   await api('/'+mode,d)
   if(mode==='setup'){change('login');msg('Password updated. Sign in.')}else await load()
 }catch(e){msg(String(e))}}}>
 {brand}<h1>Control centre</h1>
 {mode==='setup'?<><p>Ask an owner for a one-time setup or reset secret. If you are the only owner, use the protected host recovery procedure.</p>{f('code','Setup secret',null,'password')}{f('password','New password',null,'password')}{f('repeat','Repeat password',null,'password')}</>:<>
 {f('login','Administrator')}{mode==='quick'?f('pin','Four-digit PIN',null,'password'):f('password','Password',null,'password')}</>}
 <button className="primary">{mode==='setup'?'Set password':'Sign in'}</button>
 <button type="button" onClick={()=>change(mode==='login'?'quick':'login')}>{mode==='quick'?'Forgot PIN? Use password':mode==='login'?'Use quick PIN':'Back to login'}</button>
 {mode!=='setup'&&<button type="button" onClick={()=>change('setup')}>Forgot password? / First setup</button>}
 <p role="alert">{error}</p></form></div>
}
function App(){
 const [data,put]=useState<Row|null>(),[page,go]=useState(0),[message,msg]=useState(''),[busy,wait]=useState(false)
 const [selection,select]=useState<Row>({})
 useEffect(()=>{select({});if(location.hash.toLowerCase().includes('crowd'))go(1)},[data?.project])
 const latest=useRef<Row|null>(null)
 const dirty=useRef(false),last=useRef(''),key=useRef(''),editRev=useRef(''),ticket=useRef(0)
 async function load(){
   const n=++ticket.current
   try{const r=await api('/admin/sync');if(n===ticket.current){latest.current=r;put(r)}}
   catch(e){if(String(e).includes('Sign in again'))put(null);else msg(String(e))}
 }
 const logged=!!data
 useEffect(()=>{load();const warn=(e:BeforeUnloadEvent)=>{if(dirty.current){e.preventDefault();e.returnValue=true}}
 window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[])
 useEffect(()=>{
  if(!logged)return
  let pending=0
  const sock=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+location.host+'/api/v1/events?after='+data?.cursor)
  sock.onmessage=()=>{if(!pending)pending=window.setTimeout(()=>{pending=0;load()},120)}
  const timer=setInterval(load,2500)
  return()=>{clearInterval(timer);clearTimeout(pending);sock.close()}
 },[logged])
 if(data===undefined)return <main>{message||'Connecting…'} {message&&<button onClick={load}>Retry</button>}</main>
 if(!data)return <Login load={load}/>
 const d=data
 async function save(b:Row){
   const d=latest.current||data!
   const payload={...b,project:d.project,epoch:d.epoch,expected_revision:editRev.current||d.revision,take:d.run?.id}
   const fingerprint=JSON.stringify(payload)
   if(last.current!==fingerprint){key.current=id();last.current=fingerprint}
   wait(true)
   try{
     const r=await api('/admin/actions',payload,{'Idempotency-Key':key.current})
     last.current='';dirty.current=false;editRev.current=''
     msg(r.code?'Pairing code  '+r.code+'  ·  valid for 10 minutes':r.count!=null?r.count+(b.op==='validate'||r.validated||b.dry?' validated':' saved'):'Saved')
     await load();return r
   }catch(e){msg(String(e))}finally{wait(false)}
 }
 const change=(p:number)=>{if(!dirty.current||confirm('Leave unsaved changes?')){dirty.current=false;editRev.current='';go(p);msg('')}}
 return <div className="shell"><aside>{brand}<small>{d.build?.feature} · {((import.meta as any).env.VITE_REVISION||d.build?.sha)?.slice(0,7)}</small><nav>{pages.map((label,i)=><button key={label} aria-current={page===i} onClick={()=>change(i)}>{label}</button>)}</nav>
 <button onClick={async()=>{await api('/logout',{});put(null)}}>Lock</button>
 <button onClick={async()=>{await api('/forget',{});await api('/logout',{});put(null)}}>Sign out · {d.role}</button></aside>
 <main><header><h1>{pages[page]}</h1><span className="badge">{d.run?.phase||'Off take'} · {d.epoch}</span><button onClick={()=>{editRev.current='';load()}}>Refresh</button></header>
 {message&&<div role="status">{message}<button onClick={()=>msg('')}>×</button></div>}
 <fieldset disabled={busy} onChange={e=>{if((e.target as any).type!=='search'){dirty.current=true;editRev.current||=d.revision}}}>
 <Manager key={page} selection={selection} select={select} queue={(target,incoming)=>{select({...selection,incoming,target,device:target===selection.target?selection.device:'',queue:null});dirty.current=false;editRev.current='';go(5)}} {...{page,d,save,msg,load}}/></fieldset></main></div>
}
function Manager({page,d,save,msg,load,selection:choiceState,select:chooseState,queue}:any){
 const [tab,showTab]=useState(page===1&&location.hash.toLowerCase().includes('crowd')?'Manage packs':'')
 const [legacy,toggle]=useState(false)
 const [limit,moreComments]=useState(30)
 const s=d.state,zone=s.settings.zone
 const historyTime=(input:string)=>parseStory(input,zone)
 const [q,filter]=useState(''),[x,set]=useState<Row>({}),[name,select]=useState('Home'),[detail,show]=useState(''),[person,choose]=useState(''),[extra,more]=useState<Row>({})
 const f=fields(x,set),g=fields(extra,more)
 const lookup=(rows,key)=>rows.find(r=>r.id===key)
 const user=(key)=>lookup(s.profiles,key)?.username||'—'
 const profiles=opts(s.profiles.filter(p=>!p.bot)),posts=opts(s.posts),assets=d.assets.filter(a=>a.status==='ready')
 const find=(a)=>JSON.stringify(a).toLowerCase().includes(q.toLowerCase())
 const query=<Field name="Search" type="search" value={q} set={filter}/>
 const choice=<Field name="Profile" value={person} items={profiles} set={choose}/>
 const apply=async(op:string,v:Row=x)=>{if(await save({...v,op}))set({})}
 const archive=(table,r)=><button onClick={()=>confirm('Archive this record?')&&save({op:'archive',table,ref:r.id,author:r.author})}>Archive</button>
 const [selection,selectRows]=useState<string[]>([])
 const selectRow=row=><Toggle name="Select" on={selection.includes(row.id)} set={yes=>selectRows(yes?[...selection,row.id]:selection.filter(id=>id!==row.id))}/>
 const bulk=table=><button disabled={!selection.length||!!d.run} onClick={async()=>{if(confirm('Archive '+selection.length+' selected records?')&&await save({op:'bulkArchive',table,ids:selection}))selectRows([])}}>Archive selected ({selection.length})</button>
 const visibility=(table,row)=><button disabled={!!d.run} onClick={()=>save({op:'visibility',table,ref:row.id,hidden:!row.hidden})}>{row.hidden?'Show':'Hide'}</button>
 const devices=<Grid columns={['Device','Profile','Screen','Connection','Cache','Free','Actions']} rows={d.devices.map(r=>[<details><summary>{r.label}</summary><pre>{JSON.stringify(r,null,2)}</pre></details>,user(r.actor),r.screen,r.revoked?'Revoked':d.now-r.last>10000?'Disconnected':d.now-r.last>6000?'Stale':'Connected',r.cached?'Ready':'Pending',Math.floor(r.free/1073741824)+' GB',!r.revoked&&<button onClick={()=>confirm('Revoke device?')&&save({op:'revoke',id:r.id})}>Revoke</button>])}/>
 const uploads=<Grid columns={['Preview','Asset','Source','Status','Size','Files']} rows={d.assets.filter(find).slice(0,page?undefined:6).map(a=>[a.status==='ready'&&<img src={media(a.id)}/>,<details><summary>{a.id.slice(0,8)}</summary><pre>{JSON.stringify(a,null,2)}</pre></details>,a.device?'Device':'Admin',a.error?<button onClick={()=>save({op:'retry',id:a.id})}>{a.error} Retry</button>:a.status,Math.ceil(a.size/1048576)+' MB',a.status==='ready'&&<><a href={media(a.id,'source')}>Original</a> <a href={media(a.id,'play')} target="_blank">Playback</a>
 {d.role==='owner'&&!a.device&&!a.take&&<button disabled={!!d.run} onClick={()=>{if(prompt('Permanently remove unused media? Type the complete asset ID '+a.id)===a.id)save({op:'deleteAsset',id:a.id,confirm:a.id})}}>Delete unused asset</button>}</>])}/>
 const picker=<label>Ready media · select in order<div className="tiles">{assets.map(a=><button key={a.id} className={x.assets?.includes(a.id)?'selected':''} onClick={()=>set({...x,assets:x.assets?.includes(a.id)?x.assets.filter(i=>i!==a.id):[...x.assets||[],a.id]})}><img src={media(a.id)}/>{x.assets?.includes(a.id)?x.assets.indexOf(a.id)+1:a.video?'Video':'Image'}</button>)}</div></label>
 const totals=(row)=><details><summary>Counts</summary>{Object.entries<Row>(row.metrics||{}).map(([k,m])=><p key={k}>{k} · displayed {m.display} · actual Δ {m.actual}</p>)}<button onClick={()=>{show(row.id);more({mode:'add',amount:'0',key:row.username?'followers':'views'})}}>Adjust</button></details>
 const counter=()=>{
  const row=lookup([...s.profiles,...s.posts],detail);if(!row)return null
  let preview='Invalid count'
  try{const copy=structuredClone(row);setMetric(copy,extra.key,extra);preview=formatted(metric(copy,extra.key))}catch{}
  return <section><h2>Counts · {row.username||row.caption||row.id}</h2><div className="form">{g('key','Metric',row.username?metrics.slice(6):metrics.slice(0,6))}{g('mode','Add baseline or lock exact',['add','lock'])}{g('amount','Value')}{g('format','Format',['exact','compact','group'])}{g('label','Label override')}</div>
  <button onClick={async()=>{if(await save({...extra,op:'metric',ref:detail}))show('')}}>Set displayed count to {preview}</button></section>
 }
 if(page===11)return <Director {...{d,save,msg}}/>
 const tabs=<footer>{['Real profiles','Bot profiles','Manage packs'].map(t=><button key={t} aria-pressed={(tab||'Real profiles')===t} onClick={()=>showTab(t)}>{t}</button>)}</footer>
 if(page===1&&tab==='Manage packs')return <>{tabs}<Crowd {...{d,save,msg}}/></>
 if(page===1&&tab==='Bot profiles')return <>{tabs}<Bots {...{d,save}}/></>
 if(page===5&&!legacy)return <Queues {...{d,save,msg,selection:choiceState,select:chooseState}} advanced={()=>toggle(true)}/>
 if(page===5)return <><button onClick={()=>toggle(false)}>Back to notifications</button><Studio {...{d,save,msg,page}}/></>
 if(page===4&&!legacy)return <><Inbox {...{d,save,selection:choiceState,select:chooseState,queue}}/><button onClick={()=>toggle(true)}>All messages and filters</button></>
 if(page===0)return <><div className="stats">{[['Profiles',s.profiles.length],['Posts',s.posts.length],['Originals',(d.assets.reduce((sum,a)=>sum+Number(a.size),0)/1048576).toFixed(1)+' MB'],['Cues fired',Object.keys(d.run?.done||{}).length]].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
 <h2>Devices</h2>{devices}<h2>Recent uploads</h2>{uploads}<p>{d.build.nativeQueues?'Live notifications available in Notifications':'Live notifications disabled'} · Optional push {d.push?'configured':'off'}</p></>
 if(page===1)return <>{tabs}<section><h2>{x.id?'Edit':'Create'} profile</h2><div className="form">{f('username','Username')}{f('name','Display name')}{f('password',x.id?'New password (optional)':'Password',null,'password')}{f('bio','Biography')}{f('role','Role slot')}{f('avatar','Avatar',opts(assets.filter(a=>!a.video)))}</div>
 <Totals d={d} a={x} policies={x.policies} set={policies=>set({...x,policies})}/>
 {['verified','online','hideSeen','hidden'].map(k=><Toggle key={k} name={k} on={x[k]} set={v=>set({...x,[k]:v})}/>)}<button className="primary" onClick={()=>apply('profile')}>Save profile</button></section>
 {counter()}{query}{bulk('profiles')}<Grid columns={['Account','Name','Role','Metrics','Actions']} rows={s.profiles.filter(p=>!p.bot&&!p.archived&&find(p)).map(p=>[p.username,p.name,p.role,totals(p),<>{selectRow(p)}<button onClick={()=>set(p)}>Edit</button><button onClick={()=>set({...p,id:undefined,username:''})}>Duplicate</button>{archive('profiles',p)}</>])}/>
 <h2>Relationships</h2><div className="form">{f('author','Follower',profiles)}{f('ref','Following',profiles)}<button onClick={()=>save({op:'edge',kind:'follow',on:true,author:x.author,ref:x.ref})}>Follow</button></div>
 {s.edges.filter(e=>e.kind==='follow').map(e=><p key={e.id}>{user(e.author)} → {user(e.ref)} <button onClick={()=>save({...e,op:'edge',on:false})}>Unfollow</button></p>)}</>
 if(page===2)return <>
 <section><h2>Add originals</h2><div className="form">{f('start','Start (s)')}{f('end','End (s)')}{f('cover','Cover (s)')}{f('crop','Crop',['fit','square','portrait','reel'])}</div>
 <input aria-label="Upload files" type="file" multiple accept="image/*,video/*" onChange={async e=>{if(e.target.files)await transfer(e.target.files,d.epoch,msg,{start:x.start,end:x.end,cover:x.cover,crop:x.crop});load()}}/></section>
 {query}{uploads}
 <section><h2>{x.id?'Edit post':'Publish'}</h2>{!x.id&&picker}<div className="form">{x.id?<strong>{user(x.author)}</strong>:<Publish {...{d,x,set,msg}}/>}{f('kind','Format',['Post','Reel','Story'])}{f('caption','Caption')}{f('order','Comment order',['oldest','newest','pinned'])}{f('fit','Presentation',['fit','crop'])}
 <label>Tag accounts<select multiple value={x.tags||[]} onChange={e=>set({...x,tags:Array.from(e.target.selectedOptions,(o:HTMLOptionElement)=>o.value)})}>{profiles}</select></label></div>
 <button className="primary" onClick={()=>apply(x.id?'editPost':'publish',{...x,ref:x.id,generated:x.kind==='Story'||x.enabled===false?[]:x.generated,silent:true})}>Save post</button></section>{counter()}{choice}{bulk('posts')}
 <Grid columns={['Post','Account','Caption','Metrics','Actions']} rows={s.posts.filter(p=>!p.archived&&(!person||person===p.author)&&find(p)).map(p=>[<img src={media(p.assets[0])}/>,user(p.author),p.caption,totals(p),<>{selectRow(p)}<button onClick={()=>set(p)}>Edit</button>{visibility('posts',p)}{archive('posts',p)}</>])}/>
 <h2>Comments</h2><div className="form"><PostChoice rows={s.posts.filter(a=>!a.archived&&!a.hidden)} value={x.ref} set={ref=>set({...x,ref})}/><Person name="Comment as" rows={cast(d)} value={x.author} set={author=>set({...x,author})}/>{f('text','Text')}{f('position','Position')}</div>
 <Toggle name="Pinned" on={x.pinned} set={v=>set({...x,pinned:v})}/><button onClick={()=>apply(x.edit?'editComment':'comment',{...x,ref:x.edit||x.ref})}>{x.edit?'Save edit':x.parent?'Reply':'Comment'}</button>
 <Grid columns={['Profile','Text','Date','Likes','Actions']} rows={s.comments.filter(c=>!c.archived&&find(c)&&(!x.ref||x.ref===c.ref)).slice(0,limit).map(c=>[user(c.author),c.text,new Date(c.at).toLocaleString(),c.metrics?.likes?.display||'0',<><button onClick={()=>set({...c,edit:c.id})}>Edit</button>{!c.parent&&<button onClick={()=>set({parent:c.id,ref:c.ref})}>Reply</button>}<button onClick={()=>queue(lookup(s.posts,c.ref).author,{type:c.parent?'reply':'comment',post:c.ref,existing:c.id,author:c.author,text:c.text})}>Add notification to queue</button>{visibility('comments',c)}{archive('comments',c)}</>])}/>
 {s.comments.length>limit&&<button onClick={()=>moreComments(limit+30)}>Load more comments</button>}
 <h2>Interactions</h2><div className="form">{g('author','Act as',profiles)}{g('ref','Target',opts([...s.posts,...s.comments]))}{g('kind','Interaction',['like','commentLike','repost','save','storyView'])}<button onClick={()=>save({op:'edge',author:extra.author,ref:extra.ref,kind:extra.kind,on:true,silent:true})}>Add interaction</button></div>
 <Grid columns={['Account','Action','Reference','']} rows={s.edges.filter(find).map(e=>[user(e.author),e.kind,e.ref,e.kind!=='view'&&<button onClick={()=>save({...e,op:'edge',on:false})}>Remove</button>])}/></>
 if(page===3){
  const live=lookup(s.feeds,s.settings.published[name]),draft=s.feeds.find(t=>t.name===name&&t.draft)||live||{entries:[]}
  const rows=x.entries||draft.entries,loop=x.loop??draft.loop
  return <><div className="tabs">{lists.map(n=><button aria-current={name===n} key={n} onClick={()=>{select(n);set({})}}>{n}</button>)}</div><section>
  <div className="form">{f('post','Add post',posts)}<button disabled={!x.post} onClick={()=>set({...x,entries:[...rows,{post:x.post,id:id()}]})}>Add entry</button><Toggle name="Loop playlist" on={loop} set={v=>set({...x,loop:v})}/></div>
  <Order rows={rows} set={entries=>set({...x,entries})} label={r=>{const p=lookup(s.posts,r.post);return p?<><img src={media(p.assets[0])}/> {user(p.author)} · {p.caption}</>:'Unavailable'}}/>
  <footer>{[false,true].map(publish=><button key={String(publish)} className={publish?'primary':''} onClick={()=>apply('feed',{name,entries:rows,loop,publish})}>{publish?'Publish':'Save draft'}</button>)}<button onClick={()=>save({op:'apply'})}>Apply now</button></footer></section><p>Published version · {live?.id||'None'}</p></>
 }
 if(page===4)return <><button onClick={()=>toggle(false)}>Back to inbox</button><section><div className="form">{f('author','From',profiles)}{f('to','To',profiles)}{f('text','Message',null,'textarea')}{f('when','Historical time · '+zone,null,'datetime-local')}{f('seq','Sequence')}{f('asset','Attachment',opts(assets))}{f('ref','Share post',posts)}</div>
 <Toggle name="Already read" on={x.read} set={v=>set({...x,read:v})}/><button className="primary" disabled={!!x.when&&!Number.isFinite(historyTime(x.when))} onClick={()=>apply('message',{...x,history:!!x.when,at:x.when?historyTime(x.when):undefined,silent:!!x.when})}>Send</button><button onClick={()=>set({...x,to:x.author,author:x.to})}>Swap participants</button></section>
 <div className="form">{query}{choice}{g('recipient','Recipient',profiles)}{g('after','After',null,'datetime-local')}{g('before','Before',null,'datetime-local')}</div>
 <button onClick={()=>save({...x,op:'share',to:[x.to]})}>Share post as sender</button>
 {person&&<section><h2>Conversation preview · {user(person)}</h2>{s.messages.filter(m=>!m.archived&&!m.hidden&&(m.to===person||m.author===person)&&(!extra.recipient||[m.author,m.to].includes(extra.recipient))).sort((a,b)=>a.at-b.at||a.seq-b.seq||a.id.localeCompare(b.id)).map(m=><p className={m.author===person?'outgoing':'incoming'} key={m.id}>{m.text||'Attachment'} · {storyLabel(m.at,zone)}</p>)}</section>}
 <Grid columns={['Story date · '+zone,'From','To','Message','Read','']} rows={s.messages.filter(m=>!m.archived&&find(m)&&(!extra.recipient||m.to===extra.recipient)&&(!extra.after||m.at>=historyTime(extra.after))&&(!extra.before||m.at<=historyTime(extra.before))&&(!person||person===m.to||person===m.author)).sort((a,b)=>a.at-b.at||a.seq-b.seq||a.id.localeCompare(b.id)).map(m=>[storyLabel(m.at,zone),user(m.author),user(m.to),m.text||m.asset||m.ref,m.read?'Yes':'No',<>{visibility('messages',m)}{archive('messages',m)}</>])}/></>
 if(page===6)return <Studio {...{d,save,msg,page}}/>
 if(page===7)return <><Phones {...{d,save,selection:choiceState,select:chooseState}}/><details><summary>Legacy pairing</summary><section>{f('label','Device label')}<button className="primary" onClick={()=>apply('pair')}>Generate pairing code</button></section></details>{devices}<h2>Native delivery</h2>{d.push?<div className="form">{g('id','Phone',opts(d.devices))}{g('alert','Existing notification',opts(s.alerts))}<button onClick={()=>save({...extra,op:'pushTest'})}>Rehearse push</button></div>:<p>Native push not configured</p>}<Grid columns={['ID','State','UTC']} rows={(d.delivery||[]).map(a=>[a.id,a.status,a.created])}/></>
 if(page===8){
  async function importFile(dry:boolean){try{const body=x.csv?null:JSON.parse(x.content);if(!x.csv&&body?.schema!==1)throw Error('Expected schema 1');await save({op:'import',dry,...(x.csv?{csv:x.content}:{items:body.items})})}catch(e){msg(String(e))}}
  async function restore(dry:boolean){
    if(!x.bundle)return
    try{
      const r=await api('/admin/bundle?dry='+(dry?'1':'0'),x.bundle,{'Content-Type':'application/x-tar','Idempotency-Key':x.importId})
      msg((dry?'Verified':'Restored')+' · '+r.profiles+' profiles · '+r.assets+' assets · '+r.takes+' takes')
      set(dry?{...x,verified:true}:{})
      await load()
    }catch(e){msg(String(e))}
  }
  return <>{d.role==='owner'&&<section><h2>Portable project</h2>
  <a href="/api/v1/admin/release/cloud" download>Download Android APK</a> · <a href="/api/v1/admin/manifest" download>Release manifest</a>
  <p>Stop the take and finish all uploads before export. Restore to an empty server, set new actor passwords and pair devices again.</p>
  <a href="/api/v1/admin/bundle" download>Download project with originals and derivatives</a>
  <label>Project archive<input type="file" accept=".tar" onChange={e=>set({bundle:e.target.files?.[0],importId:id()})}/></label>
  <footer><button disabled={!x.bundle} onClick={()=>restore(true)}>Verify archive</button><button disabled={!x.verified} onClick={()=>restore(false)}>Restore project</button></footer></section>}
  <section><h2>Metadata</h2><input type="file" accept=".csv,.json" onChange={async e=>{const file=e.target.files?.[0];if(file)set({content:await file.text(),csv:file.name.endsWith('.csv')})}}/>
  <footer><button onClick={()=>importFile(true)}>Dry run</button><button onClick={()=>importFile(false)}>Import</button><button onClick={()=>api('/admin/export').then(v=>download(v,'project.json')).catch(e=>msg(String(e)))}>Export project</button></footer>
  {['profiles','posts','messages','comments','feeds','cues'].map(k=><a key={k} href={'/templates/'+k+'.csv'} download>{k}.csv </a>)}</section></>
 }
 if(page===9)return <>{query}<button onClick={async()=>{try{const rows=await api('/admin/history?limit=100&before='+(extra.items?.at(-1)?.seq||d.audit.at(-1)?.seq));more({items:[...extra.items||[],...rows.items]})}catch(e){msg(String(e))}}}>Load older events</button><Grid columns={['Sequence','UTC','Epoch','Account','Action']} rows={[...d.audit,...extra.items||[]].filter(find).map(a=>[a.seq,a.created,a.epoch,a.actor,a.type])}/>{d.accessAudit&&<><h2>Project access</h2><Grid columns={['UTC','By','Subject','Change','Outcome']} rows={d.accessAudit.filter(find).map(a=>[a.created,a.principal||'Maintenance',a.subject,a.operation,a.outcome])}/></>}<h2>Reports</h2><pre>{JSON.stringify(s.reports,null,2)}</pre></>
 return <><section><h2>Project time</h2><p>{s.settings.zone}</p>{f('zone','Time zone')}<button onClick={()=>apply('settings')}>Save zone</button></section><Access {...{d,load,msg}}/>
 {d.role==='owner'&&!!d.backups?.length&&<section><h2>Backup retention</h2>{d.backups.map(v=><p key={v.backup}>{v.backup} · {v.files} files <button onClick={()=>{if(prompt('After retiring this backup, enter its ID to release its media references')===v.backup)save({op:'releaseBackup',backup:v.backup,confirm:v.backup})}}>Release references</button></p>)}</section>}
 <Grid columns={['Login','Role']} rows={d.admins.map(a=>[a.login,a.role])}/></>
}
createRoot(document.getElementById('root')!).render(<App/>)
