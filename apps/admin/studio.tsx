import React,{useState} from 'react'
import {id,metrics} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import {Field,Toggle,fields,opts,Order} from './main.tsx'
import {api,download} from './client.ts'
export function Studio({d,save,msg,page}:any){
 const [x,set]=useState<Row>({devices:[],cues:[],route:'Home'}),[c,edit]=useState<Row>({ms:0,trigger:'time'}),[title,name]=useState('')
 const r=d.run,s=d.state,f=fields(x,set),g=fields(c,edit),accounts=opts(s.profiles)
 const routes=['Home','Reels','Post','Profile','Thread','Messages','Search','Dark','Wall','Review']
 const objects=opts([...s.profiles,...s.posts,...s.comments,...s.feeds.filter(v=>!v.draft).map(v=>({...v,label:v.name+' '+v.id.slice(0,8)}))])
 const config={...x,date:x.when?Date.parse(x.when):x.date,permissions:['camera','mic','flash'].filter(k=>x[k])}
 const add=()=>{
  const item={...c,id:c.id||id(),ms:Number(c.ms),duration:Number(c.duration||0)}
  set({...x,cues:c.id?x.cues.map(t=>t.id===c.id?item:t):[...x.cues,item]});edit({ms:item.ms+100,trigger:'time'})
 }
 const command=(cmd)=>save({op:'control',cmd})
 return <>
 {r&&<section><h2>Take {r.epoch} · {r.phase}</h2>
 <progress max={r.cues.length||1} value={Object.keys(r.done).length}/><p>{Object.keys(r.done).length} of {r.cues.length} cues · {r.error||' '}</p>
 <pre>{d.errors.join('\n')}</pre>
 <footer>{['arm','start','fire','pause','resume','cancel','stop'].map(k=><button className={k==='start'?'primary':''} key={k} onClick={()=>command(k)}>{({start:'Trigger',fire:'Fire next'})[k]||k}</button>)}<button onClick={()=>save({op:'reset'})}>Reset for next take</button></footer></section>}
 <h2>Saved presets</h2>
 {d.scenes.map(t=><div className="line" key={t.id}><span>{t.title} · {t.config.cues.length} cues</span><button onClick={()=>{name(t.title);set(t.config)}}>Load copy</button><button onClick={()=>save({op:'prepare',id:t.id})}>Prepare devices</button></div>)}
 {!d.scenes.length&&<p>No saved presets</p>}
 <section><h2>{page===5?'Queue target':'New baseline'}</h2><div className="form">
 <Field name="Preset name" value={title} set={name}/>{f('target','Actor',accounts)}{f('primary','Primary device',opts(d.devices.filter(v=>!v.revoked)))}{f('when','Story clock',null,'datetime-local')}{f('route','Launch screen',routes)}{f('ref','Launch item',objects)}{f('prepared','Prepared publish asset',opts(d.assets.filter(a=>a.status==='ready')))}</div>
 <p>Required devices</p>{d.devices.filter(v=>!v.revoked).map(v=><Toggle key={v.id} on={x.devices.includes(v.id)} name={v.label} set={on=>set({...x,devices:on?[...x.devices,v.id]:x.devices.filter(uid=>uid!==v.id)})}/>)}
 <p>Presentation and preflight</p>
 {['freeze','upload','views','sound','haptic','live','propHeader','camera','mic','flash'].map(k=><Toggle key={k} name={k} on={x[k]} set={v=>set({...x,[k]:v})}/>)}</section>
 <section><h2>Timeline</h2>
 <div className="form">{g('trigger','Trigger',['time','manual','open','refresh','publish'])}{g('ms','Offset (ms)')}{g('match','Trigger item or surface')}{g('op','Action',['alert','comment','message','edge','counter','animate','presence','feed','navigate','wall'])}{g('author','From',accounts)}
 <Field name="Target item" value={c.ref} set={ref=>edit({...c,ref})} items={[<option key="slot" value="$upload">First upload</option>,...objects]}/>
 {c.op==='edge'&&g('kind','Reaction',['like','follow','repost','commentLike'])}
 {c.op==='comment'&&g('parent','Reply to',opts(s.comments))}
 {c.op==='navigate'&&g('route','Screen',routes)}
 {['alert','message','comment'].includes(c.op)&&g('text',c.op==='alert'?'Presentation only':'Create real action',null,'textarea')}
 {['counter','animate'].includes(c.op)&&<>{g('key','Counter',metrics)}{g('amount',c.op==='counter'?'Exact amount':'Scripted delta')}</>}
 {['presence','animate'].includes(c.op)&&g('duration','Duration (ms)')}</div>
 <button onClick={add}>{c.id?'Update cue':'Add cue'}</button>
 <Order rows={x.cues} set={cues=>set({...x,cues})} label={t=><button onClick={()=>edit(t)}>{t.ms} ms · {t.trigger} · {t.op} {t.text||t.amount}</button>}/>
 <footer><button onClick={()=>save({op:'validate',config})}>Validate queue</button><button className="primary" onClick={()=>save({op:'scene',title,config})}>Save new baseline</button><button onClick={()=>download(config,'timeline.json')}>Export timeline</button></footer>
 <label>Import timeline<input type="file" accept=".json" onChange={async e=>{try{const file=e.target.files?.[0];if(file){const v=JSON.parse(await file.text());if(Array.isArray(v.cues)&&Array.isArray(v.devices))set(v);else msg('Expected devices and cues')}}catch(e){msg(String(e))}}}/></label></section>
 <h2>Take archive</h2>{d.takes.map(t=><div className="line" key={t.id}><span>Take {t.epoch} · {new Date(t.created).toLocaleString()}</span><button onClick={()=>api('/admin/export?take='+t.id).then(v=>download(v,'take-'+t.epoch+'.json')).catch(e=>msg(String(e)))}>Export take</button></div>)}</>
}
