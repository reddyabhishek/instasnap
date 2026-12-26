import React,{useState} from 'react'
import {fields,Field,opts} from './main.tsx'
import {roles,type Row} from '../../packages/contracts/core.ts'
import {api} from './client.ts'

export function Access({d,load,msg}:any){
 const [x,set]=useState<Row>({}),[code,reveal]=useState('')
 const f=fields(x,set)
 async function send(op:string,b:Row={}){
   try{
     const r=await api('/access',{op,...b})
     reveal(r.code||'');set({});msg(op==='confirm'?'Password confirmed for five minutes':'Saved');await load()
   }catch(e){msg(String(e))}
 }
 return <section><h2>Access</h2>
 <p>Confirm your full password before sensitive changes and exports.</p>
 <div className="form">{f('current','Current password',null,'password')}<button onClick={()=>send('confirm',{current:x.current})}>Confirm password</button></div>
 <details><summary>Change my password</summary><div className="form">{f('password','New password',null,'password')}{f('repeat','Repeat password',null,'password')}</div><button onClick={()=>send('password',{current:x.current,password:x.password,repeat:x.repeat})}>Change and sign out everywhere</button></details>
 <details><summary>Trust this browser and set PIN</summary>
 <p>Only on your private browser. Quick access lasts up to 30 days. Five failures revoke it.</p>
 <div className="form">{f('pin','Four digits',null,'password')}{f('confirm','Repeat PIN',null,'password')}</div>
 <button onClick={()=>send('trust',{pin:x.pin,repeat:x.confirm})}>Trust browser</button>
 <button onClick={async()=>{await api('/forget',{});await load()}}>Forget this browser</button></details>
 {d.role==='owner'&&<><h3>Add administrator</h3><div className="form">{f('login','New login')}{f('role','Role',roles)}<button onClick={()=>send('add',{login:x.login,role:x.role})}>Add administrator</button></div></>}
 {code&&<div className="warning">One-use setup secret · expires in 15 minutes <code style={{overflowWrap:'anywhere'}}>{code}</code> <button onClick={()=>reveal('')}>Hide</button></div>}
 {d.admins.map(a=><div className="metricLine" key={a.id}><strong>{a.login}</strong> · {a.role} · {a.disabled?'Disabled':'Enabled'} · {a.last_login?'Last login '+new Date(a.last_login).toLocaleString():'No recent login'}
 <footer>{d.trusted.filter(t=>t.account===a.id).map(t=><button key={t.id} onClick={()=>send('untrust',{id:t.id})}>Revoke browser · expires {new Date(+t.deadline).toLocaleDateString()}</button>)}</footer>
 {d.role==='owner'&&a.id!==d.id&&<footer>
 <Field name="Change role" items={roles} value={a.role} set={role=>role&&confirm('Change '+a.login+' to '+role+' and revoke sessions?')&&send('role',{id:a.id,role})}/>
 {['reset',a.disabled?'enable':'disable','revoke','delete'].map(op=><button key={op} onClick={()=>{
   if(op==='delete'){const value=prompt('Type '+a.login+' to delete access');if(value===a.login)send(op,{id:a.id,confirm:value})}
   else if(confirm(op+' access for '+a.login+'? Active sessions and trust will end.'))send(op,{id:a.id})
 }}>{op==='reset'?'Reset password':op==='revoke'?'Revoke sessions':op}</button>)}</footer>}</div>)}
 </section>
}
const suggest=()=>String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000)
export function Phones({d,save,selection,select}:any){
 const [x,set]=useState<Row>({pin:suggest(),actor:selection.target})
 const f=fields(x,set)
 return <><section><h2>Add phone</h2>
 <div className="form">{f('label','Phone name')}{f('actor','Assign profile',opts(d.state.profiles.filter(p=>!p.bot)))}{f('pin','Six-digit PIN',null,'password')}</div>
 <footer><button onClick={()=>set({...x,pin:suggest()})}>Suggest another</button><button onClick={()=>set({...x,reveal:!x.reveal})}>{x.reveal?x.pin:'Reveal PIN'}</button>
 <button className="primary" onClick={async()=>{
   if(x.replace&&!confirm('Revoke the previous grant or device?'))return
   if(await save({op:'enrolment',label:x.label,actor:x.actor,pin:x.pin,replace:x.replace})){
    select({...selection,target:x.actor,device:''});set({pin:suggest()})
   }
 }}>{x.replace?'Replace PIN':'Issue PIN'}</button></footer>
 <p>Note the PIN before issuing it. It works once for five minutes.</p>
 {d.grants?.map(g=><div key={g.id} className="line"><span>{g.label} · expires in {Math.ceil((g.deadline-d.now)/1000)}s</span>
 <button onClick={()=>set({replace:g.id,actor:g.assigned,label:g.label,pin:suggest()})}>Replace</button>
 <button onClick={()=>save({op:'enrolment',cancel:true,replace:g.id})}>Cancel</button></div>)}
 </section>
 {d.devices.filter(a=>!a.revoked).map(a=><section key={a.id}><h3>{a.label} · {a.readiness}</h3>
 <p>{d.state.profiles.find(p=>p.id===a.actor)?.username} · Build {a.androidVersionCode||'unknown'} · {a.last?'Last seen '+new Date(+a.last).toLocaleTimeString():'Waiting for phone'}</p>
 <p>Notifications {a.permission?'allowed':'check permission'} · Channel {a.channel?'on':'check settings'} {a.receiver&&'· Receiver until '+new Date(+a.receiver.deadline).toLocaleTimeString()}</p>
 <button onClick={()=>save({op:'testCard',device:a.id,target:a.actor})}>Test on phone</button>
 <button onClick={()=>set({label:a.label,replace:a.id,actor:a.actor,pin:suggest()})}>Reassign</button></section>)}</>
}
