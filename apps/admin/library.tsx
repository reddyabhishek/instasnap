import React,{useState} from 'react'
import {Field,Order,opts,Toggle} from './main.tsx'
import {Person,cast,Chip,PostChoice} from './queues.tsx'
import {comments} from '../../packages/contracts/crowd.ts'
import {actual} from '../../packages/contracts/director.ts'
import {id,type Row} from '../../packages/contracts/core.ts'
import {parseStory,storyInput,storyLabel} from './story-time.ts'
import {api,media} from './client.ts'

export function Totals({d,a,policies={},set}:any){
 return <div className="form">{['posts','followers','following'].map(k=>{
  const n=actual(d.state,a.id,k),m=a.metrics?.[k]
  const v=policies[k]||{mode:m?.policy||'inherit',format:m?.format||'compact',amount:m?.display?String(m.locked||(+m.base + +m.actual)):''}
  const patch=w=>set({...policies,[k]:{...v,...w}})
  return <div key={k}><strong>{k[0].toUpperCase()+k.slice(1)}</strong><p>Actual {n} · Camera {m?.display??n}</p>
   <Field name="Source" items={['inherit','actual','fixed','baseline']} value={v.mode} set={mode=>patch({mode})}/>
   {['fixed','baseline'].includes(v.mode)&&<><Field name="Display total" value={v.amount} set={amount=>patch({amount})}/>{+v.amount<n&&<p className="warning">Below actual count</p>}</>}
   <Field name="Format" items={['exact','compact','group']} value={v.format} set={format=>patch({format})}/>
  </div>
 })}</div>
}
export function Bots({d,save}:any){
 const [term,filter]=useState(''),[kind,choose]=useState('All'),[a,set]=useState<Row>({})
 const bots=d.bots.filter(p=>(p.name+' '+p.username).toLowerCase().includes(term.toLowerCase())&&(kind==='Archived'?p.retired:!p.retired&&(kind==='All'||p.verified===(kind==='Verified'))))
 const patch=v=>set({...a,...v})
 return <section><h2>Built-in cast · {d.bots.length}</h2>
 <div className="form"><Field name="Find a bot" value={term} set={filter}/><Field name="Status" items={['All','Verified','Unverified','Archived']} value={kind} set={choose}/></div>
 {a.id&&<section><Chip a={a}/><div className="form">
 <Field name="Display name" value={a.name} set={name=>patch({name})}/>
 <Field name="Replace picture" items={opts(d.assets.filter(x=>x.status==='ready'&&!x.video))} value={a.replace} set={replace=>patch({replace})}/>
 <Toggle name="Verified" on={a.verified} set={verified=>patch({verified})}/></div>
 <Totals d={d} a={a} policies={a.policies} set={policies=>patch({policies})}/>
 <footer><button className="primary" onClick={async()=>{if(await save({op:'bot',id:a.id,name:a.name,verified:a.verified,avatar:a.replace,policies:a.policies}))set({})}}>Save revision</button>
 <button onClick={async()=>{if(await save({op:'bot',id:a.id,retired:!a.retired}))set({})}}>{a.retired?'Restore':'Archive'}</button></footer></section>}
 <div className="people">{bots.map(p=><button key={p.id} onClick={()=>set(p)}><Chip a={p}/></button>)}</div></section>
}
export function Publish({d,x,set,msg}:any){
 const [count,num]=useState('45')
 const rows=x.generated||[]
 function generate(author,n,old){
   const keep=old.filter(r=>r.locked),left=Math.max(0,+n-keep.length)
   const pool=d.bots.filter(a=>!a.retired&&!a.blocked&&a.id!==author&&!keep.some(r=>r.author===a.id))
   if(left>pool.length){msg('Choose a smaller count or restore more bot profiles');return old}
   const seed=id(),made=left?comments(pool,'preview',{seed,count:left,at:0}):[]
   return [...keep,...made.map(r=>({...r,id:id()}))]
 }
 const author=cast(d).find(a=>a.id===x.author)
 const assign=author=>{
   const bot=d.bots.some(a=>a.id===author)
   const include=x.enabled??bot
   set({...x,author,generated:include?generate(author,count,rows):rows.filter(r=>r.locked)})
 }
 return <><Person name="Post as" rows={cast(d)} value={x.author} set={assign}/>
 {x.kind!=='Story'&&x.author&&<div><Toggle name="Include comments" on={x.enabled??!!author?.bot} set={enabled=>set({...x,enabled,generated:enabled?generate(x.author,count,rows):rows.filter(r=>r.locked)})}/>
 {(x.enabled??author?.bot)&&<details><summary>Review {rows.length} comments</summary>
 <Field name="Comment count" value={count} items={Array.from({length:11},(_,i)=>String(i+40))} set={v=>{num(v);set({...x,generated:generate(x.author,v,rows)})}}/>
 <button onClick={()=>set({...x,generated:generate(x.author,count,rows)})}>Regenerate unlocked</button>
 <button onClick={()=>set({...x,generated:[...rows,{id:id(),author:d.bots.find(a=>a.id!==x.author).id,text:'',locked:true}]})}>Add a row</button>
 <Order rows={rows} set={generated=>set({...x,generated})} label={r=>{
   const patch=v=>set({...x,generated:rows.map(y=>y===r?{...r,locked:true,...v}:y)})
   return <><Field name="Author" items={opts(cast(d).filter(a=>a.id!==x.author))} value={r.author} set={author=>patch({author})}/>
   <Field name="Comment" value={r.text} set={text=>patch({text})}/>
   <Toggle name="Pin" on={r.pinned} set={pinned=>patch({pinned})}/><Toggle name="Lock" on={r.locked} set={locked=>patch({locked})}/>
   {!r.parent&&<button onClick={()=>set({...x,generated:[...rows.map(a=>a===r?{...r,locked:true}:a),{id:id(),parent:r.id,locked:true,author:d.bots.find(a=>a.id!==x.author&&a.id!==r.author).id,text:''}]})}>Reply</button>}</>
 }}/>
 </details>}
 {['Home',...(x.kind==='Reel'?['Reels']:[])].map(name=><Toggle key={name} name={'Add to '+name} on={x.addTo?.includes(name)} set={on=>set({...x,addTo:on?[...(x.addTo||[]),name]:(x.addTo||[]).filter(k=>k!==name)})}/>)}</div>}</>
}
export function Inbox({d,save,selection,select,queue}:any){
 const people=cast(d),[viewer,view]=useState(selection.view||selection.target||people[0]?.id),[other,chat]=useState(''),[draft,set]=useState<Row>({}),[size,count]=useState('18')
 const [out,swap]=useState(false),[edit,change]=useState<Row>({})
 const zone=d.state.settings.zone
 const locked=!!d.run||d.role==='viewer'
 const openChat=id=>{if(id!==other){chat(id);change({});set({})}}
 const s=d.state,partner=m=>m.author===viewer?m.to:m.author
 const [preview,show]=useState<Row>({})
 React.useEffect(()=>{
   let stale=false
   if(viewer&&!s.settings.inboxes?.[viewer]&&!d.run)api('/admin/inbox/'+viewer).then(r=>{if(!stale)show(r)}).catch(()=>show({}))
   return()=>{stale=true}
 },[viewer,d.revision])
 const extra=preview.viewer===viewer&&!s.settings.inboxes?.[viewer]&&!d.run?preview.rows:[]
 const history=[...s.messages,...extra].filter(m=>!m.hidden&&!m.archived&&(m.to===viewer||m.author===viewer)).sort((a,b)=>a.at-b.at||a.seq-b.seq||a.id.localeCompare(b.id))
 const threads=Array.from(new Map<string,Row>(history.map(m=>[partner(m),m])).values()).sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||b.at-a.at)
 const find=id=>people.find(x=>x.id===id)
 const rows=history.filter(m=>partner(m)===other),last=rows.at(-1),patch=v=>set({...draft,...v})
 const from=out?viewer:other,to=out?other:viewer
 const when=draft.when?parseStory(draft.when,zone):undefined
 const invalid=when!==undefined&&!Number.isFinite(when)
 const editedAt=edit.when===edit.original?edit.at:parseStory(edit.when||'',zone)
 async function remove(m:Row){
   if(!confirm('Delete this one message from both sides of the chat? It will be archived.'))return
   if(await save({op:'conversation',viewer,id:m.id,deleteMessage:true}))change({})
 }
 async function update(m:Row){
   const fields:Row={}
   if(edit.text!==edit.originalText)fields.text=edit.text
   if(edit.when!==edit.original)fields.at=editedAt
   if(await save({op:'conversation',viewer,id:m.id,...fields}))change({})
 }
 return <><section><div className="form"><Person name="View inbox" rows={people} value={viewer} set={v=>{select({...selection,view:v});view(v);chat('');set({});change({})}}/>
 <Field name="Starter conversations" items={['Off','15','16','17','18','19','20']} value={size} set={count}/>
 <div><button disabled={!viewer} onClick={()=>save({op:'inbox',id:viewer,count:Number(size)||0})}>{s.settings.inboxes?.[viewer]?'Refill':'Prepare inbox'}</button>
 <button disabled={!viewer} onClick={()=>confirm('Archive all visible chats for this profile?')&&save({op:'inbox',id:viewer,blank:true})}>Start empty</button></div></div></section>
 <div className="inbox"><section><h2>Inbox · {threads.length}</h2>
 <div className="chatList">{threads.map(m=><button key={m.id} aria-pressed={other===partner(m)} onClick={()=>openChat(partner(m))}><Chip a={find(partner(m))}/><small>{m.pinned?'Pinned · ':''}{m.text?.slice(0,48)||'Attachment'}</small></button>)}</div></section>
 <section><Person name="Chat with" rows={people.filter(a=>a.id!==viewer)} value={other} set={openChat}/>
 {last&&<footer><button onClick={()=>save({op:'conversation',viewer,id:last.id,pin:!last.pinned})}>{last.pinned?'Unpin':'Pin chat'}</button><button onClick={()=>confirm('Archive this conversation?')&&save({op:'conversation',viewer,id:last.id,archive:true})}>Archive chat</button></footer>}
 {last&&<p className="chatHint">{locked?'History is read-only during a take or with viewer access.':'Select a message to edit it or change its date.'} Times in {zone}.</p>}
 <div className="chatLog">{rows.map(m=>{
   const start=()=>{const original=storyInput(m.at,zone);change({id:m.id,text:m.text,originalText:m.text,when:original,original,at:m.at})}
   return <div key={m.id} className={'chatEntry'+(m.author===viewer?' mine':'')}>
    {edit.id===m.id?<div className="messageEdit">
     <Field name="Edit message" type="textarea" value={edit.text} set={text=>change({...edit,text})}/>
     <Field name={'Edit story time · '+zone} type="datetime-local" step="1" value={edit.when} set={when=>change({...edit,when})}/>
     {!Number.isFinite(editedAt)&&<p role="alert">Enter a valid date and time.</p>}
     <button className="primary" disabled={locked||!Number.isFinite(editedAt)||(!m.ref&&!m.asset&&!edit.text?.trim())} onClick={()=>update(m)}>Save edit</button>
     <button onClick={()=>change({})}>Cancel</button>
    </div>:<button className={m.author===viewer?'outgoing':'incoming'} disabled={locked} onClick={start}>{m.text||'Attachment'} {m.ref&&'↗'}</button>}
    <div className="messageTools"><time>{storyLabel(m.at,zone)}</time>
     {edit.id!==m.id&&<button disabled={locked} onClick={start}>Edit</button>}
     <button className="deleteMessage" disabled={locked} onClick={()=>remove(m)}>Delete message</button>
    </div>
   </div>
 })}</div>
 <Toggle name="Write as viewpoint profile" on={out} set={swap}/>
 <Field name={'Message from '+(find(from)?.name||'contact')} type="textarea" value={draft.text} set={text=>patch({text})}/>
 <Field type="datetime-local" step="1" name={'Story time · '+zone} value={draft.when} set={when=>patch({when})}/>
 {invalid?<p role="alert">Enter a valid story time in {zone}.</p>:<small>{when===undefined?'Leave blank to use the current story clock.':'Story time stays selected for this chat until you clear it.'}</small>}
 <details><summary>Media and read state</summary><Field name="Attachment" items={opts(d.assets.filter(a=>a.status==='ready'))} value={draft.asset} set={asset=>patch({asset})}/>
 <PostChoice rows={s.posts.filter(p=>!p.archived&&!p.hidden)} value={draft.ref} set={ref=>patch({ref})}/>
 <Toggle name="Already read" on={draft.read!==false} set={read=>patch({read})}/></details>
 <footer><button disabled={invalid||!from||!to} onClick={async()=>{if(await save({...draft,op:'message',viewer,author:from,to,at:when,history:true,read:draft.read!==false,silent:true}))set({when:draft.when})}}>Add to history</button>
 <button className="primary" disabled={invalid||!from||!to||find(to)?.bot||!draft.text||!!draft.ref||!!draft.asset} onClick={()=>queue(to,{author:from,type:'message',text:draft.text,storyAt:when})}>Queue incoming message</button></footer>
 </section></div></>
}
