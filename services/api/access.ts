import {createHmac} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {check,id,str,roles,type Row} from '../../packages/contracts/core.ts'
import {db,transaction,token,sha,password,matches,type Query} from './db.ts'
import {root} from './storage.ts'

function protectedCode(purpose:string,value:string){
 const path=root+'/.pin-key'
 try{writeFileSync(path,token(),{mode:0o600,flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
 return createHmac('sha256',readFileSync(path)).update(purpose+'|'+value).digest('hex')
}
export function pinOK(pin:string,size:number){
 return typeof pin==='string'&&pin.length===size&&/^\d+$/.test(pin)&&!(/^(.)\1+$/.test(pin)||'01234567890123456789'.includes(pin)||'98765432109876543210'.includes(pin)||['1212','1122','6969','2580','121212','112233','123123'].includes(pin))
}
const fail='Invalid or expired credentials'
export async function invalidate(q:Query,subject:string){
 await q('DELETE FROM session WHERE account=$1',[subject])
 await q('DELETE FROM setup_grant WHERE account=$1',[subject])
 await q('DELETE FROM trusted_browser WHERE account=$1',[subject])
}
async function audit(q:Query,who:string|null,subject:string|null,op:string,result='ok'){
 await q('INSERT INTO access_audit(principal,subject,operation,outcome) VALUES($1,$2,$3,$4)',[who,subject,op,result])
}
export function fresh(u:Row){
 check(u.full_at&&Date.now()-new Date(u.full_at).getTime()<300000,'Confirm your password in Project → Access',403)
}
export async function recover(q:Query,login:string,next:string){
 check(next.length>=12,'Use at least 12 characters')
 const [a]=await q("SELECT id FROM account WHERE login=$1 AND role='owner' AND removed_at IS NULL FOR UPDATE",[login.toLowerCase()])
 check(a,'Unknown owner')
 await invalidate(q,a.id)
 await q('UPDATE account SET secret=$1,disabled=false WHERE id=$2',[await password(next),a.id])
 await audit(q,null,a.id,'maintenance recovery')
}
async function limited(q:Query,scope:string,limit:number){
 const now=Date.now()
 const [r]=await q(`INSERT INTO pin_window(scope,attempts,resets) VALUES($1,1,$2)
 ON CONFLICT(scope) DO UPDATE SET attempts=CASE WHEN pin_window.resets<=$3 THEN 1 ELSE pin_window.attempts+1 END,
 resets=CASE WHEN pin_window.resets<=$3 THEN $2 ELSE pin_window.resets END RETURNING attempts`,[sha(scope),now+300000,now])
 return r.attempts>limit
}
export async function grant(q:Query,p:Row,b:Row){
 check(!p.run,'Stop playback before pairing')
 await q('DELETE FROM enrolment WHERE deadline<=$1',[Date.now()])
 if(b.replace){
   const [old]=await q('UPDATE device SET revoked=true,pairing=NULL WHERE project=$1 AND id=$2 RETURNING id',[p.id,b.replace])
   check(old,'Unknown phone')
   await q('DELETE FROM enrolment WHERE device=$1',[b.replace])
   await q('DELETE FROM receiver WHERE device=$1',[b.replace])
   await q('DELETE FROM session WHERE device=$1',[b.replace])
   if(b.cancel)return {}
 }
 check(pinOK(b.pin,6),'Choose six non-trivial digits')
 const [a]=await q("SELECT id FROM account WHERE id=$1 AND project=$2 AND role='actor' AND NOT disabled",[b.actor,p.id])
 check(a,'Choose a real actor')
 const uid=id(),deadline=Date.now()+300000
 await q('INSERT INTO device(id,project,label,assigned) VALUES($1,$2,$3,$4)',[uid,p.id,str(b.label,80,true),a.id])
 const lookup=protectedCode('pair',b.pin)
 check(!(await q('SELECT 1 FROM enrolment WHERE lookup=$1',[lookup])).length,'Choose another PIN')
 await q('INSERT INTO enrolment VALUES($1,$2,$3,$4)',[uid,lookup,await password(protectedCode('pair-check',b.pin)),deadline])
 return {id:uid,deadline}
}
export function accessRoutes(app:any,auth:any,issue:any,secure:boolean){
 const base='/api/v1/',limit={config:{rateLimit:{max:18,timeWindow:60000}}}
 const cookie={httpOnly:true,secure,sameSite:'strict',path:'/api/v1',maxAge:2592000}
 async function session(q:Query,a:Row,reply:any){
   const access=token(),refresh=token()
   await q('INSERT INTO session(hash,refresh,account,device) VALUES($1,$2,$3,$4)',[sha(access),sha(refresh),a.id,a.device])
   if(!a.device)await q('UPDATE account SET last_login=now() WHERE id=$1',[a.id])
   return issue(reply,a,access,refresh)
 }
 app.post(base+'enrol',limit,async(req,reply)=>{
   const {pin,installation}=req.body
   check(typeof installation==='string'&&installation.length===36&&typeof pin==='string'&&/^\d{6}$/.test(pin),fail,401)
   const value=await transaction(async q=>{
     const [p]=await q('SELECT id,run FROM project FOR UPDATE')
     if(p.run||(await q('SELECT 1 FROM playback WHERE ended IS NULL')).length||await limited(q,'authority',40)||await limited(q,'source'+req.ip,15)||await limited(q,'device'+installation,5))return
     const [g]=await q(`SELECT e.*,a.id,a.project,a.login,a.role FROM enrolment e JOIN device d ON e.device=d.id
      JOIN account a ON a.id=d.assigned WHERE e.lookup=$1 AND e.deadline>$2 AND NOT d.revoked AND NOT a.disabled AND a.role='actor' AND d.project=a.project FOR UPDATE`,[protectedCode('pair',pin),Date.now()])
     if(!g||!await matches(protectedCode('pair-check',pin),g.verifier))return
     const key=token()
     await q('DELETE FROM enrolment WHERE device=$1',[g.device])
     await q('UPDATE device SET credential=$1,actor=$2 WHERE id=$3',[sha(key),g.id,g.device])
     await audit(q,g.id,g.id,'phone enrolled')
     return {...await session(q,g,reply),key,login:g.login}
   })
   check(value,fail,401);return value
 })
 app.post(base+'quick',limit,async(req,reply)=>{
   const value=await transaction(async q=>{
     const [a]=await q(`SELECT a.*,b.verifier,b.attempts,b.retry FROM trusted_browser b JOIN account a ON b.account=a.id
       WHERE proof=$1 AND b.deadline>$2 AND NOT a.disabled AND family='admin' FOR UPDATE`,[sha(req.cookies.browser||''),Date.now()])
     if(!a||await limited(q,'network'+req.ip,15)||await limited(q,'quick'+a.id,10)||+a.retry>Date.now())return
     const proof=sha(req.cookies.browser)
     if(String(req.body.login).toLowerCase()!==a.login||!await matches(protectedCode('quick',String(req.body.pin)),a.verifier)){
       if(a.attempts>=4)await q('DELETE FROM trusted_browser WHERE proof=$1',[proof])
       else await q('UPDATE trusted_browser SET attempts=attempts+1,retry=$1 WHERE proof=$2',[Date.now()+1000*2**a.attempts,proof])
       await audit(q,a.id,a.id,'quick login','denied')
       return
     }
     await q('UPDATE trusted_browser SET attempts=0,retry=0 WHERE proof=$1',[proof])
     await audit(q,a.id,a.id,'quick login')
     return session(q,a,reply)
   })
   check(value,fail,401);return value
 })
 app.post(base+'setup',limit,async req=>transaction(async q=>{
   const c=req.body
   check(c.password===c.repeat&&typeof c.password==='string'&&c.password.length>=12,'Confirm a password of at least 12 characters')
   const [a]=await q(`SELECT a.id FROM account a JOIN setup_grant g ON a.id=g.account WHERE g.proof=$1 AND g.deadline>$2 AND a.removed_at IS NULL AND a.family='admin' FOR UPDATE`,[sha(c.code||''),Date.now()])
   check(a,fail,401)
   await invalidate(q,a.id)
   await q('UPDATE account SET disabled=false,secret=$1 WHERE id=$2',[await password(c.password),a.id])
   await audit(q,a.id,a.id,'setup complete')
   return {ok:true}
 }))
 app.post(base+'forget',limit,async(req,reply)=>{
   await db.query('DELETE FROM trusted_browser WHERE proof=$1',[sha(req.cookies.browser||'')])
   reply.clearCookie('browser',{path:'/api/v1'})
   return {ok:true}
 })
 app.post(base+'access',limit,async(req,reply)=>{
   const u=await auth(req,true),c=req.body
   return transaction(async q=>{
     await q('SELECT id FROM project WHERE id=$1 FOR UPDATE',[u.project])
     const [me]=await q('SELECT a.* FROM account a JOIN session s ON a.id=s.account WHERE s.hash=$1 AND NOT a.disabled FOR UPDATE',[u.hash])
     check(me&&me.role===u.role,'Sign in again',401)
     if(['confirm','password'].includes(c.op)){
       check(await matches(c.current,me.secret),fail,403)
       if(c.op==='confirm')await q('UPDATE session SET full_at=now() WHERE hash=$1',[u.hash])
       else{
         check(c.password===c.repeat&&c.password?.length>=12,'Confirm a password of at least 12 characters')
         await invalidate(q,u.id)
         await q('UPDATE account SET secret=$1 WHERE id=$2',[await password(c.password),u.id])
       }
       await audit(q,u.id,u.id,c.op)
       return {ok:true}
     }
     fresh(u)
     if(c.op==='trust'){
       check(secure||process.env.NODE_ENV==='test','Use HTTPS')
       check(pinOK(c.pin,4)&&c.pin===c.repeat,'Confirm four non-trivial digits')
       const raw=token()
       await q('DELETE FROM trusted_browser WHERE proof=$1',[sha(req.cookies.browser||'')])
       await q('INSERT INTO trusted_browser(id,account,proof,verifier,deadline) VALUES($1,$2,$3,$4,$5)',[id(),u.id,sha(raw),await password(protectedCode('quick',c.pin)),Date.now()+2592000000])
       reply.setCookie('browser',raw,cookie)
       await audit(q,u.id,u.id,c.op)
       return {ok:true}
     }
     if(c.op==='untrust'){
       const [b]=await q("DELETE FROM trusted_browser WHERE id=$1 AND (account=$2 OR $3) RETURNING account",[c.id,u.id,u.role==='owner'])
       check(b,'Choose an enrolled browser')
       await audit(q,u.id,b.account,c.op)
       return {ok:true}
     }
     check(u.role==='owner','Owner required',403)
     check(['add','disable','enable','delete','role','reset','revoke'].includes(c.op),'Unknown operation')
     let a:Row
     if(c.op==='add'){
       check(typeof c.login==='string'&&roles.includes(c.role)&&/^[a-z0-9._-]{1,64}$/i.test(c.login),'Check role and login')
       ;[a]=await q('INSERT INTO account(project,login,role,secret,disabled) VALUES($1,$2,$3,$4,true) RETURNING *',[u.project,c.login.toLowerCase(),c.role,token()])
     }else{
       ;[a]=await q("SELECT * FROM account WHERE id=$1 AND project=$2 AND family='admin' AND removed_at IS NULL FOR UPDATE",[c.id,u.project])
       check(a,'Choose an administrator')
       check(a.id!==u.id||c.op==='revoke','Use another owner for this change')
     }
     if(c.op==='delete')check(c.confirm===a.login,'Confirm the login')
     if(c.op==='enable')check(a.secret.includes(':'),'Issue a new setup secret first')
     if(c.op==='role')check(roles.includes(c.role),'Invalid role')
     await invalidate(q,a.id)
     let code:string|undefined
     if(['add','reset'].includes(c.op)){
       code=token()
       await q('UPDATE account SET secret=$1,disabled=true WHERE id=$2',[token(),a.id])
       await q('INSERT INTO setup_grant VALUES($1,$2,$3)',[a.id,sha(code),Date.now()+900000])
     }else if(c.op==='role')await q('UPDATE account SET role=$1 WHERE id=$2',[c.role,a.id])
     else if(c.op==='delete')await q('UPDATE account SET removed_at=now(),disabled=true,secret=$1 WHERE id=$2',[token(),a.id])
     else if(c.op!=='revoke')await q('UPDATE account SET disabled=$1 WHERE id=$2',[c.op==='disable',a.id])
     check((await q("SELECT id FROM account WHERE project=$1 AND role='owner' AND NOT disabled AND removed_at IS NULL",[u.project])).length,'Keep a usable owner')
     await audit(q,u.id,a.id,c.op)
     return {code,ok:true}
   })
 })
}
