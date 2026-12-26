import React,{useState} from 'react'
import {parse} from 'csv-parse/browser/esm/sync'
import {Field,fields,opts,Toggle} from './main.tsx'
import {api,download,media,transfer} from './client.ts'
import {id,type Row} from '../../packages/contracts/core.ts'
import {comments,generate,inbox,validatePack} from '../../packages/contracts/crowd.ts'
import {blank,catalogue,postFields,profileFields,resolveWorld,validate} from '../../packages/contracts/director.ts'

const packs=d=>opts(d.director.filter(x=>x.kind==='pack'))
const get=(kind,uid)=>api('/admin/director/'+kind+'/'+uid)
const dataRows=(s:string):Row[]=>parse(s,{columns:true,bom:true,skip_empty_lines:true}) as Row[]
function Portrait({p}:any){
 if(p?.avatar?.startsWith('cast:'))return <img alt="" className="face" src={'/cast/'+p.avatar.slice(5)+'.jpg'}/>
 if(p?.avatar&&!p.avatar.startsWith('art:'))return <img className="face" src={media(p.avatar,'small')}/>
 const hue=Number(p?.avatar?.split(':')[1]||0)*137.508
 return <i className="face" style={{background:'linear-gradient(145deg,hsl('+hue+' 65% 76%), hsl('+(hue+48)+' 48% 38%))'}}>{p?.username?.[0]?.toUpperCase()}</i>
}
function JsonEditor({name,value,apply,msg}:any){
 const [raw,set]=useState('')
 return <details onToggle={e=>{if(e.currentTarget.open)set(JSON.stringify(value,null,2))}}><summary>{name}</summary>
 <textarea rows={12} value={raw} onChange={e=>set(e.target.value)}/><button onClick={()=>{try{apply(JSON.parse(raw))}catch(e){msg(String(e))}}}>Update draft</button></details>
}
export function Crowd({d,save,msg}:any){
 const [o,set]=useState<Row>({seed:'garden',count:200,locale:'Global',names:true,pattern:'mixed',verified:0,pool:[]})
 const [rows,put]=useState<Row[]>([]),[selected,pick]=useState(''),[query,search]=useState(''),[start,skip]=useState(0)
 const f=fields(o,set),photos=d.assets.filter(a=>!a.video&&a.status==='ready')
 const filtered=rows.filter(p=>[p.username,p.name,...p.tags||[]].join(' ').toLowerCase().includes(query.toLowerCase()))
 function preview(){
   try{
     const fresh=generate({...o,count:Number(o.count)})
     put(fresh.map((p,i)=>rows[i]?.locked?rows[i]:{...p,id:rows[i]?.id||p.id,excluded:rows[i]?.excluded}))
     skip(0)
   }catch(e){msg(String(e))}
 }
 const included=rows.filter(p=>!p.excluded)
 const pack={people:included,options:o,license:o.license||'',excluded:rows.filter(p=>p.excluded)}
 let warning=''
 try{if(rows.length)warning=validatePack(included,d.state.profiles,o.license).join(' ')}catch(e){warning=String(e)}
 const update=(p,v)=>put(rows.map(r=>p===r?{...r,...v}:r))
 return <>
 <section><h2>Identity library</h2><div className="form">
 <Field name="Saved version" value={selected} items={packs(d)} set={async uid=>{
   pick(uid);if(!uid)return
   const pack=await get('pack',uid);put([...pack.people,...pack.excluded||[]]);set(pack.options);skip(0)
 }}/>
 {f('title','Pack name')}{f('seed','Seed')}{f('count','People per batch',null,'number')}{f('locale','Names',['Global','India'])}{f('pattern','Username style',['mixed','dots','plain'])}{f('verified','Verified %',null,'number')}{f('bio','Biography')}
 </div><Toggle name="Display names" on={o.names} set={names=>set({...o,names})}/>
 <details><summary>Avatar pool · {o.pool.length||'Built-in illustrations'}</summary>
 <p>Upload approved photos for portrait realism. Select the processed images below.</p>
 <input type="file" multiple accept="image/*" onChange={e=>e.target.files&&transfer(e.target.files,d.epoch,msg,{})}/>
 {f('license','Source and licence')}<button onClick={()=>set({...o,pool:photos.map(a=>a.id)})}>Select all</button><button onClick={()=>set({...o,pool:[]})}>Use illustrations</button>
 {photos.map(a=><button key={a.id} aria-current={o.pool.includes(a.id)} onClick={()=>set({...o,pool:o.pool.includes(a.id)?o.pool.filter(x=>x!==a.id):[...o.pool,a.id]})}><Portrait p={{avatar:a.id}}/></button>)}
 </details>
 <footer><button className="primary" onClick={preview}>Generate preview</button>
 <button onClick={()=>{put([]);pick('');set({...o,seed:id()})}}>New batch</button>
 <button disabled={!selected} onClick={()=>save({op:'retirePack',id:selected})}>Archive version</button></footer>
 <details><summary>Import or export CSV / JSON</summary>
 <input type="file" accept=".csv,.json" onChange={async e=>{try{
   const file=e.target.files?.[0];if(!file)return
   const raw=await file.text()
   if(file.name.endsWith('.csv'))put(dataRows(raw).map((p,i)=>({...p,id:p.id||'crowd:'+id(),avatar:p.avatar||'art:'+i,tags:p.tags?.split('|').filter(Boolean)||[],verified:p.verified==='true'})))
   else{const a=JSON.parse(raw);put(a.people||a);if(a.options)set(a.options)}
 }catch(e){msg(String(e))}}}/>
 <button onClick={()=>download(pack,'crowd.json')}>Export JSON</button>
 <button onClick={()=>{
   const keys=['id','username','name','avatar','bio','tags','verified']
   const a=document.createElement('a');a.download='crowd.csv'
   a.href=URL.createObjectURL(new Blob([[keys.join(','),...included.map(p=>keys.map(k=>'"'+String(k==='tags'?p.tags?.join('|')||'':p[k]??'').replaceAll('"','""')+'"').join(','))].join('\r\n')]))
   a.click();URL.revokeObjectURL(a.href)
 }}>Export CSV</button></details></section>
 {rows.length>0&&<section><h2>{included.length} people · Preview</h2>
 <p>{warning}</p><div className="form"><Field name="Search names or tags" type="search" value={query} set={v=>{search(v);skip(0)}}/>{f('prefix','Bulk username prefix')}</div>
 <button onClick={()=>put(rows.map((p,i)=>p.locked||!filtered.includes(p)?p:{...p,username:o.prefix+(i+1)}))}>Rename unlocked results</button>
 <button onClick={()=>put(rows.map((p,i)=>p.locked?p:{...p,avatar:o.pool[i%o.pool.length]||'art:'+i}))}>Reassign avatars</button>
 <button className="primary" onClick={()=>save({op:'savePack',title:o.title,pack})}>Save new version</button>
 {filtered.slice(start,start+20).map(p=><div key={p.id} className="crewRow"><Portrait p={p}/>
 <input aria-label="Username" value={p.username} onChange={e=>update(p,{username:e.target.value})}/>
 <input aria-label="Name" value={p.name} onChange={e=>update(p,{name:e.target.value})}/>
 <Toggle name="Lock" on={p.locked} set={locked=>update(p,{locked})}/><Toggle name="Exclude" on={p.excluded} set={excluded=>update(p,{excluded})}/></div>)}
 <button disabled={!start} onClick={()=>skip(start-20)}>Previous</button><button disabled={start+20>=filtered.length} onClick={()=>skip(start+20)}>Next</button>
 <JsonEditor name="Edit tags, grids and biographies" value={rows} apply={put} msg={msg}/></section>}
 </>
}
const screens=['Home','Reels','Post','Profile','Activity','Messages','Requests','Thread','Story','Search','Wall']
const screenLabels={Reels:'Reel',Post:'Post and comments',Messages:'Inbox',Thread:'Conversation',Story:'Stories',Wall:'Notification wall'}
function Phone({s,w,config,view,events,rehearse}:any){
 const [path,go]=useState<string[]>([])
 const [screen,ref]=path.length?path:[config.route,config.ref]
 const who=uid=>[...w.people,...s.profiles].find(p=>p.id===uid)
 const tap=(action,ref,on=true)=>rehearse([...events,{action,ref,on}])
 const name=ref=>who(ref)?.username
 const post=s.posts.find(p=>p.id===ref)||s.posts[0]
 const numbers=(ref,k)=>view.numbers[ref+'/'+k]?.display||'0'
 const comments=w.comments.filter(c=>c.ref===post?.id)
 const profile=ref||config.target
 return <div className="monitor"><small>PHONE PREVIEW · ISOLATED</small>
 <div className="handset">
 <div className="mast"><b onClick={()=>go(['Home',''])}>InstaSnap</b><button onClick={()=>go(['Activity',''])}>♡ {view.badges.activity.display}</button><button onClick={()=>go(['Messages',''])}>✉ {view.badges.main.display}</button></div>
 <h3>{screenLabels[screen]||screen}</h3>
 {screen==='Profile'?<><Portrait p={who(profile)}/><h3>{name(profile)}</h3>
 {profileFields.map(k=><span key={k}>{numbers(profile,k)} {k} </span>)}<p>{who(profile)?.bio}</p>
 <button onClick={()=>tap('follow',profile,!view.relationships[profile]?.following)}>{view.relationships[profile]?.following?'Following':'Follow'}</button></>:
 screen==='Activity'||screen==='Wall'?view.alerts.slice().reverse().map(n=><div key={n.id} className="previewRow">
 <Portrait p={who(n.author)}/><span onClick={()=>{tap('open',n.id);go([n.screen,n.post&&n.screen==='Comments'?n.post:n.destination])}}><b>{name(n.author)}</b> {n.text}</span>
 {['follow','mutual','suggested'].includes(n.type)&&<button onClick={()=>tap('follow',n.author)}>{view.relationships[n.author]?.following?'Following':n.type==='follow'?'Follow back':'Follow'}</button>}
 {n.type==='request'&&!n.confirmed&&<button onClick={()=>tap('confirm',n.id)}>Confirm</button>}</div>):
 screen==='Messages'||screen==='Requests'?<><button onClick={()=>go(['Messages',''])}>Primary</button><button onClick={()=>go(['Requests',''])}>Requests {view.badges.requests.display}</button>
 {view.threads.filter(t=>(t.tab==='Requests')===(screen==='Requests')).map(t=><div className="previewRow" key={t.id} onClick={()=>{tap('read',t.id);go(['Thread',t.id])}}><Portrait p={who(t.id)}/><span><b>{name(t.id)}</b><br/>{t.snippet}</span>{+t.unread?'●':''}</div>)}</>:
 screen==='Thread'?<><b>{name(ref)}</b>{w.threads.find(t=>t.id===ref)?.messages.map((m,i)=><p key={i} className={m.out?'outgoing':'incoming'}>{m.text}</p>)}</>:
 screen==='People'||screen==='Search'?(screen==='People'?w.lists[ref+'/group']||[]:w.people.map(p=>p.id)).map(p=><div key={p} className="previewRow" onClick={()=>go(['Profile',p])}><Portrait p={who(p)}/>{name(p)}</div>):
 post?<><div className="previewRow"><Portrait p={who(post.author)}/><b>{name(post.author)}</b></div>
 {screen!=='Comments'&&<img src={media(post.assets[0])}/>}
 <p>♡ {numbers(post.id,'likes')}　◯ {numbers(post.id,'comments')}　↗ {numbers(post.id,'shares')}</p>
 <b>{post.caption}</b>
 {comments.map(c=><div className="previewRow" key={c.id} onClick={()=>go(['Profile',c.author])}><Portrait p={who(c.author)}/><span><b>{name(c.author)}</b> {c.text}</span></div>)}</>:<p>Choose a post to preview.</p>}
 </div><button onClick={()=>{go([]);rehearse([])}}>Reset rehearsal</button></div>
}
export function Director({d,save,msg}:any){
 const s=d.state
 const [form,set]=useState<Row>({seed:'garden',count:60,threads:24,requests:0,emoji:30,type:'follow',list:'comments',route:'Home',ms:0,trigger:'time',cues:[],date:Date.now()})
 const [w,put]=useState<Row>(blank()),[tab,choose]=useState('Numbers'),[events,rehearse]=useState<Row[]>([])
 const [saved,keep]=useState<Row>(),[history,undo]=useState<Row[]>([]),[rev,mark]=useState(0)
 const people=[...w.people,...s.profiles.filter(p=>!p.archived)]
 const f=fields(form,set),ref=form.item||form.ref,profile=people.some(p=>p.id===ref)
 const config={target:form.target,route:form.route,ref:form.ref,primary:form.primary,devices:form.primary?[form.primary]:[],index:Number(form.index||0),offset:Number(form.offset||0),seek:Number(form.seek||0),keyboard:!!form.keyboard,expanded:!!form.expanded,sound:!!form.sound,freeze:!!form.freeze,date:Number(form.date),cues:form.cues}
 function update(x:Row){undo([...history.slice(-9),w]);put({...w,...x});rehearse([])}
 function safely(fn:()=>any){try{fn()}catch(e){msg(String(e))}}
 const load=async uid=>{
   if(!uid)return
   const scene=d.scenes.find(t=>t.id===uid),v=await get('world',scene.config.world)
   set({...form,...scene.config,scene:uid,pack:v.pack,title:scene.title+' copy'})
   update(v);mark(rev+1)
 }
 const options=opts(people),posts=opts(s.posts),to=opts([...people,...s.posts])
 const draft={...w,people:undefined,license:undefined}
 const payload={config,pack:form.pack,title:form.title,draft}
 let view:Row|undefined,issue='',warnings:string[]=[]
 try{
   const world={...w,metrics:{...s.settings.directorDefaults,...w.metrics}}
   view=resolveWorld(s,world,form.target,events)
   if(form.target)warnings=validate(s,world,config,config.date).warnings
 }catch(e){issue=String(e)}
 function metricRow(k){
   const key=ref+'/'+k,policy=w.metrics[key],source=s.settings.directorDefaults?.[key]
   const m=policy||source||{mode:'fixed',format:'compact',amount:'0'}
   const setMetric=v=>{const values={...w.metrics};if(v)values[key]=v;else delete values[key];update({metrics:values})}
   const g=fields(m,setMetric),num=view?.numbers[key]
   return <div key={k} className="metricLine"><b>{k} · {num?.display??[...s.posts,...s.profiles].find(x=>x.id===ref)?.metrics?.[k]?.display??'0'}</b>
   <small>{policy?'Viewer exception':source?'Project default':'Inherited'} {num&&' · actual '+num.real}</small>
   <div className="form">
   <Field name="Policy" value={policy?.mode||''} set={mode=>setMetric(mode?{...m,mode}:null)} items={['fixed','baseline','actual']}/>
   {g('amount','Headline')}{g('format','Format',['compact','exact','group'])}{g('label','Custom label')}</div>
   {policy&&<button onClick={()=>setMetric(null)}>Clear override</button>}</div>
 }
 function generateRows(){
   const options={count:Number(form.count),seed:form.seed,at:config.date,emoji:Number(form.emoji),language:form.language,repeat:w.repeat,reuse:form.reuse,phrases:form.paste?.split('\n').filter(Boolean),vary:!form.paste}
   if(form.list==='comments'){
     const rows=comments(w.people,ref,options)
     update({comments:[...w.comments.filter(c=>c.ref!==ref),...rows]})
   }else{
     const ids=w.people.slice(0,options.count).map(p=>p.id)
     update({lists:{...w.lists,[ref+'/'+form.list]:ids}})
   }
 }
 function notification(){
   const {author,type}=form,group=type.startsWith('group')
   const n={id:id(),author,type,text:form.copy||'',ref:form.destination,at:config.date,count:form.group||'1',read:!!form.read,expired:!!form.expired}
   const patch:Row={alerts:[...w.alerts,n]}
   if(group)patch.lists={...w.lists,[n.id+'/group']:[author,...w.people.filter(p=>p.id!==author).slice(0,Math.min(19,Number(n.count)-1)).map(p=>p.id)]}
   if(['message','messageRequest'].includes(type)&&!w.threads.some(t=>t.id===author))
     patch.threads=[...w.threads,{id:author,tab:type==='message'?'Primary':'Requests',unread:1,messages:[{at:config.date,text:n.text||'Hello'}]}]
   if(form.schedule){
     patch.alerts=w.alerts
     const cue={op:'patch',trigger:form.trigger,ms:Number(form.ms),patch:[{action:'notify',notification:n}],id:id()}
     set({...form,cues:[...form.cues,cue].sort((a,b)=>a.ms-b.ms)})
   }
   update(patch)
 }
 const tabs=['Numbers','People and lists','Messages and notifications','Interaction rehearsal','Continuity']
 const r=d.run
 return <>
 <div className="line">{d.role==='owner'&&<Toggle name="Enable Director presentations" on={s.settings.director} set={enabled=>save({op:'directorFlag',enabled})}/>}
 <small>Revision {d.revision} · {d.build?.feature}</small></div>
 <section><div className="form">{f('target','Viewer',opts(s.profiles))}
 <Field name="Duplicate scene" items={opts(d.scenes.filter(t=>t.config.world))} set={load} value={form.scene}/>
 {f('title','Scene name')}<Field name="Screen" value={form.route} set={route=>set({...form,route})} items={screens.map(k=><option key={k} value={k}>{screenLabels[k]||k}</option>)}/>
 {f('ref','Launch target',to)}{f('primary','Connected phone',opts(d.devices))}
 <Field name="Crowd pack" items={packs(d)} value={form.pack} set={async pack=>{
   const p=pack?await get('pack',pack):{people:[]};update({people:p.people,license:p.license});set({...form,pack})
 }}/></div>
 <details><summary>Opening frame, time and sound</summary><div className="form">
 {f('index','First item')}{f('offset','Offset (px)')}{f('seek','Playback (ms)')}
 <Field name="Story time" type="datetime-local" value={new Date(form.date-new Date(form.date).getTimezoneOffset()*60000).toISOString().slice(0,16)} set={v=>v&&set({...form,date:Date.parse(v)})}/></div>
 {['freeze','sound','expanded','keyboard'].map(k=><Toggle key={k} name={k} on={form[k]} set={v=>set({...form,[k]:v})}/>)}</details>
 <footer><button disabled={!history.length} onClick={()=>{put(history.at(-1)!);undo(history.slice(0,-1))}}>Undo draft edit</button>
 <button onClick={()=>save({...payload,op:'checkWorld'})}>Validate</button>
 <button className="primary" disabled={!!issue||!form.target} onClick={async()=>{const result=await save({...payload,op:'publishWorld'});if(result)keep(result)}}>Publish revision</button>
 <button disabled={!!r||!s.settings.director||!(saved?.id||form.scene)} onClick={()=>save({op:'prepare',id:saved?.id||form.scene})}>Prepare phone</button></footer>
 {r&&<><p>{r.phase} · {d.devices.find(p=>p.id===r.primary)?.screen} · {d.errors.join(' ')}</p>
 {({Prepared:['arm'],Armed:['start'],Running:['fire','pause'],Paused:['resume']}[r.phase]||[]).map(cmd=><button key={cmd} onClick={()=>save({op:'control',cmd})}>{cmd}</button>)}
 <button onClick={()=>save({op:'reset'})}>Reset take</button><button onClick={()=>save({op:'control',cmd:'stop'})}>Stop and archive</button></>}</section>
 <div className="inspector">{view&&<Phone key={rev+form.route+form.ref+form.target} {...{s,w,config,view,events,rehearse}}/>}
 <div><div>{tabs.map(t=><button key={t} aria-current={tab===t} onClick={()=>choose(t)}>{t}</button>)}</div>
 {issue&&<p className="warning">{issue}</p>}
 {warnings.map(x=><p key={x} className="warning">{x}</p>)}
 <section>
 {tab==='Numbers'&&<>{f('item','Edit post or profile',to)}
 {ref?(profile?profileFields:postFields).map(metricRow):<p>Select a post or profile to set its headlines.</p>}
 <button onClick={()=>save({op:'defaults',target:form.target,metrics:{...s.settings.directorDefaults,...w.metrics}})}>Set as project defaults</button>
 <button onClick={()=>save({op:'defaults',target:form.target,metrics:{}})}>Clear project defaults</button>
 <JsonEditor name="Biography, grid, verification and publication time" value={w.appearance} apply={appearance=>update({appearance})} msg={msg}/>
 {ref&&<div>{(profile?['follow']:['like','save','repost','storyView']).map(k=>{
    const key=k+'/'+ref
    return <Field key={k} name={k+' state'} items={['On','Off']} value={w.states[key]==null?'':w.states[key]?'On':'Off'} set={v=>{
      const states={...w.states};if(!v)delete states[key];else states[key]=v==='On';update({states})
    }}/>
   })}</div>}
 <JsonEditor name="Button states"  value={w.states} apply={states=>update({states})} msg={msg}/></>}
 {tab==='People and lists'&&<>
 <div className="form">{f('item','List target',to)}{f('list','List',['comments','likes','reposts','followers','following','mutuals','views','suggested'])}{f('count','Visible rows')}{f('seed','Seed')}{f('emoji','Emoji %')}{f('language','Language',['English','Hindi','Odia','Imported'])}</div>
 {f('paste','Approved phrases · one per line',null,'textarea')}
 <Toggle name="Scroll comments" on={!!ref&&w.scroll===ref} set={v=>update({scroll:v?ref:''})}/>
 <Toggle name="Allow repeated bodies" on={w.repeat} set={repeat=>update({repeat})}/>
 <Toggle name="Reuse identities" on={form.reuse} set={reuse=>set({...form,reuse})}/>
 <button onClick={()=>safely(generateRows)}>Generate list</button>
 <p>{w.comments.filter(c=>!c.parent).length} top-level · {w.comments.filter(c=>c.parent).length} replies</p>
 <label>Import comments CSV<input type="file" accept=".csv" onChange={async e=>{
   const raw=await e.target.files?.[0].text()
   if(raw)safely(()=>update({comments:dataRows(raw).map((p,i)=>({...p,at:Number(p.at||config.date),ref,author:people.find(a=>a.username===p.username)?.id||p.author,id:p.id||'comment:'+id(),position:i}))}))
 }}/></label>
 <JsonEditor name="Edit comments, likes and replies" value={w.comments} apply={comments=>update({comments})} msg={msg}/>
 <JsonEditor name="Recent searches" value={w.recent||[]} apply={recent=>update({recent})} msg={msg}/>
 <JsonEditor name="Tag totals" value={w.tags||{}} apply={tags=>update({tags})} msg={msg}/>
 <JsonEditor name="Edit ordered identity lists"  value={w.lists} apply={lists=>update({lists})} msg={msg}/></>}
 {tab==='Messages and notifications'&&<>
 <h2>Badges</h2><p>Fixed keeps the total when rows are read. Decrement subtracts one per conversation and clears the remainder on Mark all read.</p>
 {['main','requests','activity'].map(k=>{
   const b=w.badges[k]||{mode:'actual',style:'capped',cap:'99',amount:'0'}
   const change=v=>update({badges:{...w.badges,[k]:v}}),g=fields(b,change)
   return <div key={k}><b>{k} · {view?.badges[k].display||'hidden'}</b><div className="form">{g('mode','Read policy',['actual','fixed','decrement'])}{g('amount','Total')}{g('style','Treatment',['capped','exact','dot','compact','hidden'])}{g('cap','Cap')}</div>
   {k==='main'&&<Toggle name="Include Requests" on={b.includeRequests} set={includeRequests=>change({...b,includeRequests})}/>}</div>
 })}
 <h2>Conversations</h2><div className="form">{f('threads','Thread count')}{f('requests','Of these, requests')}{f('seed','Seed')}</div>
 <button onClick={()=>safely(()=>update({threads:inbox(w.people,{seed:form.seed,count:+form.threads,requests:+form.requests,at:config.date})}))}>Prepare inbox rows</button>
 <JsonEditor name={'Edit '+w.threads.length+' conversations and receipts'} value={w.threads} apply={threads=>update({threads})} msg={msg}/>
 <h2>Activity</h2><div className="form">{f('author','Source',options)}{f('type','Notification',Object.keys(catalogue))}{f('copy','Optional copy')}{f('group','Group total')}
 {f('destination','Destination',form.type==='comment'||form.type==='reply'?opts(w.comments.map(c=>({...c,label:c.text}))):posts)}</div>
 {['read','expired','schedule'].map(k=><Toggle key={k} name={k} on={form[k]} set={v=>set({...form,[k]:v})}/>)}
 {form.schedule&&<div className="form">{f('trigger','Trigger',['time','manual'])}{f('ms','Offset (ms)')}</div>}
 <button onClick={notification}>{form.schedule?'Schedule notification':'Insert in history'}</button>
 <details><summary>Create a real action</summary>
 <p>Outside a take, this writes to the selected account and triggers its ordinary notification. Choose a login profile as the source.</p>
 <button disabled={!!r||!s.profiles.some(p=>p.id===form.author)||!['follow','like','repost','comment','message'].includes(form.type)} onClick={()=>{
   const type=form.type
   const edge=['like','repost','follow'].includes(type)
   const post=s.posts.find(p=>p.id===form.destination)
   if(!['follow','message'].includes(type)&&post?.author!==form.target){msg('Choose a post by the selected viewer');return}
   if(!form.target||form.target===form.author){msg('Choose a different viewer');return}
   save({op:edge?'edge':type,kind:type,author:form.author,to:form.target,ref:type==='follow'?form.target:type==='message'?undefined:form.destination,on:true,text:form.copy})
 }}>Create real action now</button></details>
 <JsonEditor name="Edit activity history"  value={w.alerts} apply={alerts=>update({alerts})} msg={msg}/>
 <JsonEditor name="Timeline and atomic patches" value={form.cues} apply={cues=>set({...form,cues})} msg={msg}/>
 <JsonEditor name="Relationship overrides" value={w.relationships} apply={relationships=>update({relationships})} msg={msg}/>
 </>}
 {tab==='Interaction rehearsal'&&<><p>Tap the phone to rehearse. Only this preview changes.</p><pre>{JSON.stringify(events,null,2)}</pre></>}
 {tab==='Continuity'&&<><p>{w.people.length} identities · {w.comments.length} comments · {w.threads.length} threads · {w.alerts.length} alerts</p>
 <p>Pack {form.pack} · Scene {form.scene||'unsaved'} · Two taps and linked media</p><pre>{JSON.stringify({numbers:view?.numbers,badges:view?.badges},null,2)}</pre>
 <button onClick={()=>download(payload,'scene.json')}>Export template</button>
 <JsonEditor name="Bulk edit presentation" value={draft} apply={update} msg={msg}/></>}
 </section></div></div></>
}
