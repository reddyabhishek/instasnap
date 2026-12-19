import {createReadStream,createWriteStream} from 'node:fs'
import {mkdir,stat,writeFile,rename} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {S3Client,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3'
import {check,id,visible} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import type {Query} from './db.ts'
import {sha} from './db.ts'
export const root=resolve(process.env.MEDIA_DIR||'.data')
export const block=8388608
const bucket=process.env.MEDIA_BUCKET
const s3=bucket?new S3Client({}):null
export const pathFor=(uid:string,name:string)=>join(root,uid,name)
export async function hashFile(path:string){
  const h=createHash('sha256')
  for await(const part of createReadStream(path))h.update(part)
  return h.digest('hex')
}
export async function version(uid:string,name:string,type:string){
  const path=pathFor(uid,name),size=(await stat(path)).size
  if(s3)await s3.send(new PutObjectCommand({Bucket:bucket,Key:uid+'/'+name,Body:createReadStream(path),ContentType:type,ContentLength:size}))
  return {size,sha:await hashFile(path),type}
}
export function accessible(s:Row,user:string,now:number){
  const v=visible(s as any,user,now)
  return new Set([...v.posts.flatMap(p=>p.assets),...v.profiles.map(p=>p.avatar),...v.messages.map(m=>m.asset)].filter(Boolean))
}
export async function upload(q:Query,u:Row,p:Row,b:Row,data?:Buffer){
  if(b.op==='upload'){
    check(Number.isInteger(b.size)&&b.size>0&&b.size<=(b.video?1073741824:26214400)&&/^[0-9a-f]{64}$/.test(b.sha),'Check file size and SHA-256')
    const uid=id()
    await q('INSERT INTO asset(id,project,owner,device,take,epoch,size,sha,video,options) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[uid,p.id,u.id,u.device,p.run?.id,p.epoch,b.size,b.sha,!!b.video,b.options||{}])
    await mkdir(pathFor(uid,''),{recursive:true})
    return {id:uid}
  }
  const [a]=await q('SELECT * FROM asset WHERE id=$1 AND owner=$2 FOR UPDATE',[b.id,u.id])
  check(a&&a.epoch===p.epoch,'Upload unavailable',404)
  if(a.status!=='uploading')return {id:a.id,status:a.status}
  if(data){
    const part=Number(b.part)
    check(Number.isInteger(part)&&part>=0&&data.length===Math.min(block,a.size-part*block)&&sha(data)===b.sha,'Corrupt upload chunk')
    const [old]=await q('SELECT sha FROM chunk WHERE asset=$1 AND part=$2',[a.id,part])
    if(old){check(old.sha===b.sha,'Chunk mismatch',409);return {part}}
    const path=pathFor(a.id,'part'+part)
    await writeFile(path+'.tmp',data);await rename(path+'.tmp',path)
    await q('INSERT INTO chunk VALUES($1,$2,$3)',[a.id,part,b.sha]);return {part}
  }
  const parts=await q('SELECT part FROM chunk WHERE asset=$1 ORDER BY part',[a.id])
  check(parts.length===Math.ceil(a.size/block),'Resume missing chunks')
  await q("UPDATE asset SET status='queued' WHERE id=$1",[a.id])
  return {id:a.id,status:'queued'}
}
export async function assemble(a:Row){
  async function* chunks(){
    for(let i=0;i<Math.ceil(a.size/block);i++)yield* createReadStream(pathFor(a.id,'part'+i))
  }
  const file=pathFor(a.id,'source')
  await pipeline(chunks(),createWriteStream(file))
  check(await hashFile(file)===a.sha,'Original checksum failed')
}
export async function stream(req:any,reply:any,a:Row,name:string){
  const v=a.versions[name]
  check(Object.hasOwn(a.versions,name)&&v,'Asset unavailable',404)
  const range=req.headers.range,match=range?.match(/^bytes=(\d+)-(\d*)$/)
  const start=match?Number(match[1]):0,end=match?.[2]?Math.min(v.size-1,Number(match[2])):v.size-1
  check(!range||match&&start<=end,'Invalid range',416)
  if(range)reply.code(206).header('Content-Range',`bytes ${start}-${end}/${v.size}`)
  reply.type(v.type).header('Accept-Ranges','bytes').header('Cache-Control','private, no-store').header('Content-Length',end-start+1)
  if(name==='source')reply.header('Content-Disposition','attachment; filename="'+a.id+'"')
  return reply.send(s3?(await s3.send(new GetObjectCommand({Bucket:bucket,Key:a.id+'/'+name,Range:range}))).Body:createReadStream(pathFor(a.id,name),{start,end}))
}
