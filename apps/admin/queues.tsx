import React,{useState,useEffect} from 'react'
import {Field,Order,Toggle,opts} from './main.tsx'
import {storyLabel} from './story-time.ts'
import {media} from './client.ts'
import {catalogue} from '../../packages/contracts/director.ts'
import {needsPost,stories,needsText,schedule,batch,mainTypes} from '../../packages/contracts/queue.ts'
import {id,type Row} from '../../packages/contracts/core.ts'

export function cast(d){return [...d.state.profiles.filter(a=>!a.bot&&!a.archived),...d.bots.filter(a=>!a.retired)]}
export function face(a){
 if(a?.avatar?.startsWith('cast:'))return '/cast/'+a.avatar.slice(5)+'.jpg'
 return a?.avatar?media(a.avatar,'small'):undefined
}
export function Chip({a}:any){
 return <span className="chip">{face(a)&&<img alt="" src={face(a)}/>}<span>{a?.name||a?.username}{a?.verified&&<b aria-label="Verified"> ✓</b>}<small>{a?' @'+a.username:''}</small></span></span>
}
export function Person({name,rows,value,set}:any){
 const [term,filter]=useState(''),[kind,choose]=useState('')
 const a=rows.find(x=>x.id===value)
 const matches=rows.filter(x=>(!kind||!!x.bot===(kind==='Bot'))&&(x.name+' '+x.username).toLowerCase().includes(term.toLowerCase()))
 return <div className="person"><label>{name}<select value={value||''} onChange={e=>set(e.target.value)}><option value="">Choose…</option>
 {rows.filter(x=>x===a||matches.includes(x)).map(x=><option key={x.id} value={x.id}>{x.username}{x.verified?' ✓':''}</option>)}</select></label>
 {a&&<Chip a={a}/>}<details><summary>Find by name</summary><div className="line"><input type="search" placeholder="Name or handle" value={term} onChange={e=>filter(e.target.value)}/><select aria-label="Identity type" value={kind} onChange={e=>choose(e.target.value)}><option value="">All</option><option>Real</option><option>Bot</option></select></div>
 <div className="people">{matches.map(x=><button key={x.id} onClick={()=>set(x.id)}><Chip a={x}/></button>)}</div></details></div>
}
export function PostChoice({rows,value,set}:any){
 return <div><small>Choose publication</small><div className="tiles">{rows.map(p=><button key={p.id} title={p.caption||p.kind} aria-pressed={p.id===value} onClick={()=>set(p.id)}><img src={media(p.assets[0],'poster')} alt={p.kind}/>{p.id===value?' ✓':''}</button>)}{!rows.length&&<p>Prepare a publication for this profile first.</p>}</div></div>
}
const blank=()=>({title:'New queue',rows:[],seed:id(),timing:{lead:2,low:4,high:12}})
const time=n=>Math.floor(n/60000)+'m '+Math.ceil(n/1000%60)+'s'
export function Queues({d,save,msg,selection,select,advanced}:any){
 const [draft,put]=useState<Row>(()=>({...blank(),...selection.queue}))
 const [undo,remember]=useState<Row[]>([]),[proposed,preview]=useState<Row[]>([]),[editing,edit]=useState(-1)
 const [row,set]=useState<Row>(selection.incoming||{type:'like'})
 const [quantity,number]=useState('10'),[lines,text]=useState('Beautiful light!\nWhat a view!\nLove this one'),[types,mix]=useState(mainTypes)
 const [changed,dirty]=useState(!!selection.incoming),[clock,tick]=useState(Date.now())
 const people=cast(d),actors=people.filter(a=>!a.bot),target=draft.target||selection.target||(actors.length===1?actors[0].id:'')
 const devices=d.devices.filter(a=>!a.revoked&&a.actor===target)
 const device=draft.device??(selection.device||(!draft.previous&&devices.length===1?devices[0].id:''))
 const phone=devices.find(x=>x.id===device),who=people.find(x=>x.id===target)
 const rows:Row[]=draft.rows,sources=people.filter(a=>a.id!==target),author=row.author||sources[0]?.id
 const posts=d.state.posts.filter(p=>p.author===target&&!p.archived&&!p.hidden)
 const playing=d.playback&&!d.playback.ended?d.playback:null
 const [pool,pickPool]=useState<string[]>([]),[chosen,pickPosts]=useState<string[]>([])
 const [weights,weight]=useState<Row>({})
 const [seed,roll]=useState(id)
 useEffect(()=>{const t=setInterval(()=>tick(Date.now()),500);return()=>clearInterval(t)},[])
 useEffect(()=>{select({...selection,incoming:null,queue:{...draft,target,device},target,device})},[draft])
 const patch=v=>{put({...draft,...v});dirty(true)}
 const update=(v:Row[])=>{remember(rows);patch({rows:v});edit(-1)}
 const choose=(v:Row)=>{if(!rows.length||confirm('Change this draft’s target and revalidate all rows?')){patch(v);preview([]);pickPosts([]);pickPool([])}}
 const open=(v:Row)=>{if(changed&&!confirm('Discard unsaved queue edits?'))return
   put(v);dirty(false);edit(-1);preview([]);remember([]);set({type:'like'})}
 const commit=async(archived=false)=>{
    const result=await save({...draft,device,target,op:'saveQueue',archived})
    if(result){dirty(false);put(archived?blank():{...draft,series:result.series,previous:result.id,device,target})}
    return result?.id
 }
 const play=async(op='playQueue',v={})=>{
   const revision=changed||!draft.previous?await commit():draft.previous
   if(revision)await save({op,id:revision,...v})
 }
 let offsets:Row[]=[],warning=''
 try{offsets=schedule(rows,draft.timing,draft.seed)}catch(e){warning=String(e)}
 const eligible=posts.filter(p=>p.kind!=='Story')
 const generate=(i=-1)=>{
   try{
     const key=id(),people=sources.filter(x=>!pool.length||pool.includes(x.id)),targets=eligible.filter(p=>!chosen.length||chosen.includes(p.id))
     const mix=types.flatMap(t=>{
       const n=Number(weights[t]??1)
       if(!Number.isInteger(n)||n<1||n>10)throw Error('Use weights from 1 to 10')
       return Array(n).fill(t)
     })
     const made=batch(i<0?Number(quantity):1,i<0?mix:[proposed[i].type],people.map(x=>x.id),targets.map(p=>p.id),lines.split('\n').filter(x=>x.trim()),key,i<0?rows:[...rows,...proposed.filter((_,j)=>j!==i)])
     roll(key);preview(i<0?made:proposed.map((x,j)=>i===j?made[0]:x))
   }catch(e){msg(String(e))}
 }
 const command=command=>save({op:'queueControl',run:playing.id,command})
 const describe=r=><><b>{people.find(a=>a.id===r.author)?.username}</b> · {r.type} {r.text} {r.storyAt!=null&&<small>{storyLabel(r.storyAt,d.state.settings.zone)}</small>}</>
 const status=d.playback
 return <>
 <div className="queueLayout">
 <section><h2>Saved queues</h2><button onClick={()=>open(blank())}>New</button>
 {d.queues.filter(x=>!x.body.archived).map(({id,series,body:b})=><button className="savedQueue" key={id} aria-pressed={draft.previous===id} onClick={()=>open({...b,previous:id,series})}><strong>{b.title}</strong><small>{b.rows.length} events · {people.find(a=>a.id===b.target)?.username}</small></button>)}
 <hr/><button onClick={advanced}>Advanced cues and wall</button></section>
 <section><h2>Queue {changed?'· unsaved':''}</h2>
 <div className="form"><Field name="Queue name" value={draft.title} set={title=>patch({title})}/>
 <Field name="To profile" items={opts(actors)} value={target} set={target=>{const found=d.devices.filter(a=>!a.revoked&&a.actor===target);choose({target,device:found.length===1?found[0].id:''})}}/>
 <Field name="Phone" items={opts(devices)} value={device} set={device=>choose({device})}/></div>
 <div className="compose"><Field name="Type" items={Object.keys(catalogue)} value={row.type} set={type=>set({type,author})}/>
 <Person name="From" rows={sources} value={author} set={author=>set({...row,author})}/>
 {(needsPost.includes(row.type)||stories.includes(row.type))&&<PostChoice rows={posts.filter(p=>(p.kind==='Story')===stories.includes(row.type))} value={row.post} set={post=>set({...row,post})}/>}
 {row.type==='reply'&&!row.existing&&<Field name="Reply to" value={row.parent} set={parent=>set({...row,parent})} items={opts(d.state.comments.filter(c=>c.ref===row.post&&!c.parent&&!c.hidden).map(c=>({...c,label:c.text})))}/>}
 {needsText.includes(row.type)&&!row.existing&&<Field name="Content" value={row.text} set={text=>set({...row,text})}/>}
 {row.type.startsWith('group')&&<Field name="Group count" value={row.count||3} set={count=>set({...row,count})}/>}
 {row.storyAt!=null&&<div>Message date · {storyLabel(row.storyAt,d.state.settings.zone)} {d.state.settings.zone} <button onClick={()=>set({...row,storyAt:undefined})}>Use playback time</button></div>}
 <details><summary>Advanced</summary>
 <Field name="Gap in seconds" value={row.gap} set={gap=>set({...row,gap})}/>
 <Toggle name="Apply contribution" on={row.contribute!==false} set={contribute=>set({...row,contribute})}/>
 {stories.includes(row.type)&&<Toggle name="Intentional expiry" on={!!row.expired} set={expired=>set({...row,expired})}/>}
 </details>
 <button disabled={!author||!target||(!row.existing&&needsText.includes(row.type)&&!row.text?.trim())||rows.length>=200&&editing<0} onClick={()=>{
   const v={...row,author};update(editing<0?[...rows,v]:rows.map((r,i)=>i===editing?v:r));set({type:row.type,author})
 }}>{editing<0?'Add to queue':'Update row'}</button></div>
 <details><summary>Generate multiple</summary>
 <Field name="Quantity" value={quantity} set={number}/>
 {mainTypes.map(t=><Toggle key={t} name={t} on={types.includes(t)} set={on=>mix(on?[...types,t]:types.filter(k=>k!==t))}/>)}
 <details><summary>Mix weights</summary><div className="form">{types.map(t=><Field key={t} name={t+' weight'} type="number" value={weights[t]??1} set={v=>weight({...weights,[t]:v})}/>)}</div></details>
 <label>Sender pool · all by default<select multiple value={pool} onChange={e=>pickPool(Array.from(e.target.selectedOptions,o=>o.value))}>{opts(sources)}</select></label>
 <label>Posts · all by default<select multiple value={chosen} onChange={e=>pickPosts(Array.from(e.target.selectedOptions,o=>o.value))}>{opts(eligible)}</select></label>
 <Field name="Approved lines" type="textarea" value={lines} set={text}/>
 <button onClick={()=>generate()}>Preview batch</button>
 {proposed.map((r,i)=><p key={i}>{describe(r)} <button onClick={()=>generate(i)}>Reroll</button></p>)}
 {!!proposed.length&&<button onClick={()=>{remember(rows);patch({rows:[...rows,...proposed],seed});preview([])}}>Append {proposed.length}</button>}</details>
 <details><summary>Timing in seconds</summary><div className="form">{['lead','low','high'].map((k,i)=><Field key={k} name={['Lead-in','Shortest gap','Longest gap'][i]} type="number" value={draft.timing[k]} set={v=>patch({timing:{...draft.timing,[k]:Number(v)}})}/>)}</div>
 <button onClick={()=>patch({seed:id()})}>New timing</button><button onClick={()=>update([...rows].map(r=>({r,n:Math.random()})).sort((a,b)=>a.n-b.n).map(x=>x.r))}>Shuffle</button></details>
 <h3>{rows.length} events · {time(offsets.at(-1)?.offset||0)}</h3>{warning}
 <Order rows={rows} set={update} label={r=><><button onClick={()=>{set(r);edit(rows.indexOf(r))}}>{describe(r)} · +{offsets[rows.indexOf(r)]?.gap}s</button><button disabled={!author||rows.length>=200} onClick={()=>{const i=rows.indexOf(r);update([...rows.slice(0,i),{...row,author},...rows.slice(i)])}}>Insert draft above</button></>}/>
 <footer><button onClick={()=>update(undo)}>Undo</button><button onClick={()=>commit()}>Save queue</button>
 <button onClick={()=>patch({series:undefined,previous:undefined,title:draft.title+' copy'})}>Duplicate queue</button>
 {draft.previous&&<button onClick={()=>confirm('Archive this queue?')&&commit(true)}>Archive queue</button>}</footer>
 </section>
 <section className="phonePreview"><h2>Phone preview</h2><Chip a={who}/><p>{phone?.label||'Choose phone'} · {phone?.readiness}{phone?.receiver&&' · Until '+new Date(+phone.receiver.deadline).toLocaleTimeString()}</p>
 <small>Sound and lock visibility depend on phone settings.</small><div className="miniCard"><Chip a={people.find(x=>x.id===author)}/><p>{catalogue[row.type]} {row.text}</p>{row.post&&posts.find(p=>p.id===row.post)&&<img alt="" src={media(posts.find(p=>p.id===row.post).assets[0],'poster')}/>}</div>
 <footer><button onClick={()=>play('checkQueue')}>Validate</button><button onClick={()=>save({op:'testCard',target,device})}>Test on phone</button>
 <button className="primary" disabled={!!playing||!rows.length||!phone||!d.build.nativeQueues||phone.readiness!=='Ready'} onClick={()=>play()}>Play · {phone?.label}</button></footer>
 {status&&<><h3>{playing?status.status:'Last run'} · {status.index} of {status.offsets.length}</h3>
 <p>{status.reason} {status.status==='Playing'&&'Next in '+Math.max(0,Math.ceil((status.due-clock)/1000))+'s'}</p>
 {playing&&<><p>{d.devices.find(a=>a.id===status.device)?.label} · ends by {new Date(status.limit).toLocaleTimeString()}</p>
 <footer>{['Pause','Resume','Skip','Stop','Reset','End'].map(c=><button key={c} onClick={()=>command(c)}>{c==='End'?'End rehearsal':c==='Skip'?'Skip next':c}</button>)}</footer></>}
 {!playing&&status.revision===draft.previous&&<button onClick={()=>play('playQueue',{replay:true})}>Replay same timing</button>}
 {status.cards.map((c,i)=><p key={i}>{i+1} · {c.planned/1000}s · {c.receipts.cancelled?'Cancelled':c.receipts.skipped?'Skipped':c.receipts.failure|| (c.receipts.active?'Active':c.receipts.posted?'Posted':'Awaiting phone')} {c.receipts.attempt&&' · Attempt '+((c.receipts.attempt-status.started)/1000).toFixed(2)+'s (phone clock) · '}{c.receipts.posted&&new Date(c.receipts.posted).toLocaleTimeString()} {['open','Follow back','Confirm','Delete'].filter(k=>c.receipts[k]).join(' ')}</p>)}</>}
 </section></div></>
}
