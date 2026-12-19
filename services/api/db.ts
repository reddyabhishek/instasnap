import pg from 'pg'
import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {check} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
export const db=new pg.Pool({connectionString:process.env.DATABASE_URL,max:12})
export const token=()=>randomBytes(32).toString('hex')
export const sha=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex')
const derive=promisify(scrypt)
export async function password(input:string,salt=token()){
  check(typeof input==='string'&&input.length>=8&&input.length<=256,'Use 8–256 characters')
  return salt+':'+(await derive(input,salt,64) as Buffer).toString('hex')
}
export async function matches(input:string,secret:string){
  if(!input||input.length<8||input.length>256)return false
  return timingSafeEqual(Buffer.from(await password(input,secret.split(':')[0])),Buffer.from(secret))
}
export async function transaction<T>(work:(q:Query)=>Promise<T>):Promise<T>{
  const client=await db.connect()
  try{
    await client.query('BEGIN')
    const result=await work(async(sql,params=[])=>(await client.query(sql,params)).rows)
    await client.query('COMMIT');return result
  }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
export type Query=(sql:string,params?:any[])=>Promise<Row[]>
export async function emit(q:Query,p:Row,type:string,actor?:string){
  const [event]=await q('INSERT INTO outbox(project,take,epoch,revision,actor,type) VALUES($1,$2,$3,$4,$5,$6) RETURNING seq',[p.id,p.run?.id,p.epoch,p.revision,actor,type])
  await q("SELECT pg_notify('updates',$1)",[event.seq])
}
export async function persist(q:Query,p:Row,type:string,actor?:string){
  const [result]=await q('UPDATE project SET revision=revision+1,epoch=$1,state=$2,run=$3,workspace=$4,updated=now() RETURNING revision',[p.epoch,p.state,p.run,p.workspace])
  p.revision=result.revision
  await emit(q,p,type,actor)
}
export const devices=(q:Query)=>q(`SELECT info || jsonb_build_object('id',id,'actor',actor,'label',label,'revoked',revoked,'last',floor(extract(epoch FROM last_seen)*1000)) AS item FROM device WHERE credential IS NOT NULL`).then(rows=>rows.map(r=>r.item))
export async function beat(name:string){
  await db.query('INSERT INTO heartbeat VALUES($1,now()) ON CONFLICT(name) DO UPDATE SET seen=now()',[name])
}
