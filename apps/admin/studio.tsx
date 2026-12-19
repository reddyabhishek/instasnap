import React,{useState} from 'react'
import {id,metrics} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import {Field,Toggle,fields,opts,Order} from './main.tsx'
import templates from '../../docs/templates/scenes.json' with {type:'json'}
import {download,media} from './client.ts'
export function Studio({d,save,msg,page}:any){
 const [x,set]=useState<Row>({devices:[],cues:[],route:'Home'}),[c,edit]=useState<Row>({ms:0,trigger:'time'}),[title,name]=useState('')
 const [preview,show]=useState<Row>({}),[step,setStep]=useState('200'),[promotion,pick]=useState<Row>({})
 const queue=page===5
 const r=d.run,s=d.state,f=fields(x,set),g=fields(c,edit),accounts=opts(s.profiles)
 const routes=['Home','Reels','Post','Profile','Thread','Messages','Search','Dark','Wall','Review']
 const objects=opts([...s.profiles,...s.posts,...s.comments,...s.feeds.filter(v=>!v.draft).map(v=>({...v,label:v.name+' '+v.id.slice(0,8)}))])
 const config={...x,queue,index:Number(x.index||0),seek:Number(x.seek||0),timeout:Number(x.timeout||120000),bannerInterval:Number(x.bannerInterval||250),dwell:Number(x.dwell||2200),
 slots:x.slots?{...x.slots,ACTOR:x.target}:undefined,ref:x.slots?.CONTACT||x.slots?.POST||x.ref,date:x.when?Date.parse(x.when):x.date,permissions:['camera','mic','flash'].filter(k=>x[k])}
 const add=()=>{
  const item={...c,index:Number(c.index||0),seek:Number(c.seek||0),id:c.id||id(),ms:Number(c.ms),duration:Number(c.duration||0)}
  set({...x,cues:c.id?x.cues.map(t=>t.id===c.id?item:t):[...x.cues,item]});edit({ms:item.ms+100,trigger:'time'})
 }
 const load=(t:Row)=>{
  name(t.title);set({...t.config,expect:t.expect||t.config.expect});edit({ms:0,trigger:'time'});show({})
 }
 const active:Row={Prepared:['arm'],Armed:['start','cancel'],Running:['fire','pause','cancel'],Paused:['resume','cancel']}
 const command=(cmd)=>save({op:'control',cmd})
 return <>
 {r&&<section><h2>{r.queue?'Queue':'Take'} {r.epoch} · {r.phase} {r.rehearsal?' · Silent rehearsal':''}</h2>
 <progress max={r.cues.length||1} value={Object.keys(r.done).length}/><p>{Object.keys(r.done).length} of {r.cues.length} cues · {r.error||' '}</p>
 <p>{r.manifest?.files.length} files · {Math.ceil((r.manifest?.bytes||0)/1048576)} MiB</p>
 {d.devices.filter(v=>r.devices.includes(v.id)).map(v=><p key={v.id}>{v.label} · {v.screen} · {v.presented||0} presented · cursor {v.cursor||0} · {d.now-v.last>10000?'Disconnected':d.now-v.last>6000?'Stale':v.manifest===r.manifest?.digest?'Verified':'Downloading'}</p>)}
 <pre>{d.errors.join('\n')}</pre>
 <footer>{[...active[r.phase]||[],'stop'].map(k=><button className={k==='start'?'primary':''} key={k} disabled={(['arm','start','resume'].includes(k)&&!!d.errors.length)||(k==='fire'&&!r.cues.some(t=>t.trigger==='manual'&&!r.done[t.id]))} onClick={()=>command(k)}>{({start:'Trigger',fire:'Fire next'})[k]||k}</button>)}<button onClick={()=>save({op:'reset'})}>Reset for next take</button></footer></section>}
 <h2>{queue?'Saved queues':'Saved presets'}</h2>
 {!queue&&<details><summary>Start from a blank scene template</summary>{templates.map(t=><button key={t.title} onClick={()=>load(t)}>{t.title}</button>)}</details>}
 {d.scenes.filter(t=>!!t.config.queue===queue).map(t=><div className="line" key={t.id}><span>{t.title} · {t.config.cues.length} cues</span><button onClick={()=>load(t)}>Load copy</button><button disabled={!!r} onClick={()=>save({op:'prepare',id:t.id,rehearsal:true})}>Rehearse silently</button><button disabled={!!r} onClick={()=>save({op:'prepare',id:t.id})}>Prepare devices</button></div>)}
 {!d.scenes.some(t=>!!t.config.queue===queue)&&<p>Nothing saved yet</p>}
 <section><h2>{page===5?'Queue target':'New baseline'}</h2><div className="form">
 <Field name={queue?"Queue name":"Preset name"} value={title} set={name}/>{f('target','Actor',accounts)}{f('primary','Primary device',opts(d.devices.filter(v=>!v.revoked)))}{f('when','Story clock',null,'datetime-local')}{f('route','Launch screen',routes)}{f('ref','Launch item',objects)}{f('prepared','Prepared publish asset',opts(d.assets.filter(a=>a.status==='ready')))}
 {f('kind','Publish as',['Post','Reel','Story'])}{f('index','Start item (zero based)')}{f('seek','Seek to (ms)')}{f('timeout','Upload timeout (ms)')}
 {f('bannerInterval','Banner interval (ms)')}{f('dwell','Banner duration (ms)')}
 {Object.keys(x.slots||{}).filter(k=>k!=='ACTOR').map(k=><Field key={k} name={k} items={k==='POST'?opts(s.posts):accounts} value={x.slots[k]} set={v=>set({...x,slots:{...x.slots,[k]:v}})}/>)}</div>
 {x.expect&&Object.entries(x.expect).map(([k,v])=><span key={k}> {k} · {String(v)} </span>)}
 {x.prepared&&<img src={media(x.prepared)} alt="Publish preview"/>}
 <p>Required devices</p>{d.devices.filter(v=>!v.revoked).map(v=><Toggle key={v.id} on={x.devices.includes(v.id)} name={v.label} set={on=>set({...x,devices:on?[...x.devices,v.id]:x.devices.filter(uid=>uid!==v.id)})}/>)}
 <p>Optional observers</p>{d.devices.filter(v=>x.devices.includes(v.id)&&x.primary!==v.id).map(v=><Toggle key={v.id} name={v.label} on={x.optional?.includes(v.id)} set={on=>set({...x,optional:on?[...(x.optional||[]),v.id]:x.optional.filter(i=>i!==v.id)})}/>)}
 <p>Presentation and preflight</p>
 {['freeze','upload','views','sound','haptic','live','propHeader','mirror','paused','mute','duck','camera','mic','flash'].map(k=><Toggle key={k} name={k} on={x[k]} set={v=>set({...x,[k]:v})}/>)}</section>
 <section><h2>Timeline</h2>
 <div className="form"><Field name="Delay between cues (ms)" value={step} set={setStep}/><button disabled={Number(step)<100} onClick={()=>set({...x,cues:x.cues.map((v,i)=>({...v,ms:i*Number(step)}))})}>Space evenly</button></div>
 <div className="form">{g('trigger','Trigger',['time','manual','open','refresh','publish'])}{g('ms','Offset (ms)')}{g('match','Trigger item or surface',c.trigger==='open'?objects:c.trigger==='refresh'?['Home','Reels','Profile','Post','Search']:undefined)}{g('op','Action',['alert','comment','message','edge','counter','animate','presence','feed','navigate','wall'])}{g('author','From',accounts)}
 <Field name="Target item" value={c.ref} set={ref=>edit({...c,ref})} items={[<option key="slot" value="$upload">First upload</option>,...objects]}/>
 {c.op==='edge'&&g('kind','Reaction',['like','follow','repost','commentLike'])}
 {c.op==='comment'&&g('parent','Reply to',opts(s.comments))}
 {c.op==='navigate'&&<>{g('route','Screen',routes)}{g('device','Device (blank for all)',opts(d.devices.filter(v=>x.devices.includes(v.id))))}{g('index','Item index')}{g('seek','Seek (ms)')}<Toggle name="Pause playback" on={c.paused} set={v=>edit({...c,paused:v})}/></>}
 {c.op==='presence'&&['online','hideSeen'].map(k=><Toggle key={k} name={k} on={c[k]} set={v=>edit({...c,[k]:v})}/>)}
 {['alert','message','comment','edge'].includes(c.op)&&<>{g('soundPolicy','Sound',['inherit','silent'])}{g('hapticPolicy','Haptics',['inherit','silent'])}<Toggle name="Suppress banner" on={c.noBanner} set={v=>edit({...c,noBanner:v})}/></>}
 {['alert','message','comment'].includes(c.op)&&g('text',c.op==='alert'?'Presentation only':'Create real action',null,'textarea')}
 {['counter','animate'].includes(c.op)&&<>{g('key','Counter',metrics)}{g('amount',c.op==='counter'?'Exact amount':'Scripted delta')}</>}
 {['presence','animate'].includes(c.op)&&g('duration','Duration (ms)')}</div>
 {['open','refresh','publish'].includes(c.trigger)&&<div><Toggle name="Require another actor action" on={!!c.allOf} set={on=>edit({...c,allOf:on?[{type:c.trigger,match:c.match},{type:'open'}]:undefined})}/>
 {c.allOf&&<Field name="Also open" items={objects} value={c.allOf[1]?.match} set={v=>edit({...c,allOf:[{type:c.trigger,match:c.match},{type:'open',match:v}]})}/>}</div>}
 <button onClick={add}>{c.id?'Update cue':'Add cue'}</button>
 <Order rows={x.cues} set={cues=>set({...x,cues})} label={t=><button onClick={()=>edit(t)}>{t.ms} ms · {t.trigger} · {t.op} {t.text||t.amount}</button>}/>
 <footer><button onClick={async()=>{const result=await save({op:'validate',config});show(result||{})}}>Validate and dry run</button><button className="primary" onClick={()=>save({op:'scene',title,config})}>{queue?'Save queue version':'Save new baseline'}</button><button onClick={()=>download(config,'timeline.json')}>Export timeline</button></footer>
 {preview.count!=null&&<p role="note">{preview.count} cues · {preview.duration} ms scripted · {Math.ceil(preview.bytes/1048576)} MiB required</p>}
 <label>Import timeline<input type="file" accept=".json" onChange={async e=>{try{const file=e.target.files?.[0];if(file){const v=JSON.parse(await file.text());if(Array.isArray(v.cues)&&Array.isArray(v.devices))set(v);else msg('Expected devices and cues')}}catch(e){msg(String(e))}}}/></label></section>
 <h2>Take archive</h2>{d.takes.map(t=><div className="line" key={t.id}><span>Take {t.epoch} · {new Date(t.created).toLocaleString()}</span><button disabled={!!r} onClick={async()=>{const data=await save({op:'preview',id:t.id});if(data)pick({id:t.id,rows:data.rows,selected:[],title:'Take '+t.epoch+' baseline'})}}>Preview results</button>
 {d.role==='owner'&&<a href={'/api/v1/admin/bundle?take='+t.id} download>Download take and originals</a>}</div>)}
 {promotion.id&&<section><h2>Promote selected results</h2><p>Save a separate baseline. Select referenced posts and parent comments too.</p>
 <Field name="New baseline name" value={promotion.title} set={title=>pick({...promotion,title})}/>
 {promotion.rows.map(v=><Toggle key={v.id} name={v.table+' · '+v.description} on={promotion.selected.includes(v.id)} set={yes=>pick({...promotion,selected:yes?[...promotion.selected,v.id]:promotion.selected.filter(i=>i!==v.id)})}/>)}
 <button disabled={!promotion.selected.length} onClick={async()=>{if(await save({op:'promote',id:promotion.id,selected:promotion.selected,title:promotion.title}))pick({})}}>Promote to new baseline</button></section>}</>
}
