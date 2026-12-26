import {createReadStream,createWriteStream} from 'node:fs'
import {mkdir,statfs,stat,writeFile,rename} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {S3Client,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3'
import {check,id,visible} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import type {Query} from './db.ts'

import {root,block,pathFor,hashFile,verifyPart} from './storage.ts'
export {root,block,pathFor,hashFile,assemble} from './storage.ts'
const bucket=process.env.MEDIA_BUCKET
const s3=bucket?new S3Client({}):null
export async function version(uid:string,name:string,type:string){
  const path=pathFor(uid,name),size=(await stat(path)).size
  if(s3)await s3.send(new PutObjectCommand({Bucket:bucket,Key:uid+'/'+name,Body:createReadStream(path),ContentType:type,ContentLength:size}))
  return {size,sha:await hashFile(path),type}
}
export function accessible(s:Row,user:string,now:number){
  const v=visible(s as any,user,now)
  return new Set([...v.posts.flatMap(p=>p.assets),...v.profiles.map(p=>p.avatar),...v.messages.map(m=>m.asset)].filter(a=>a&&!a.startsWith("cast:")))
}
export async function capacity(bytes:number){
  const limit=Number(process.env.SHOOT_LIMIT)
  if(!limit)return
  const {bavail,bsize}=await statfs(root)
  check(bavail*bsize>8*1024**3+bytes,'Export footage and free disk space first',507)
}
export async function upload(q:Query,u:Row,p:Row,b:Row,data?:Buffer){
  if(b.op==='upload'){
    check(Number.isInteger(b.size)&&b.size>0&&b.size<=(b.video?1073741824:26214400)&&/^[0-9a-f]{64}$/.test(b.sha),'Check file size and SHA-256')
    if(process.env.SHOOT_LIMIT){
      const [used]=await q('SELECT coalesce(sum(size),0) AS bytes FROM asset')
      check(+used.bytes+b.size<=Number(process.env.SHOOT_LIMIT),'Shoot storage full. Export to the set server.',507)
      await capacity(b.size*3)
    }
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
    verifyPart(a.size,part,data,b.sha)
    const [old]=await q('SELECT sha FROM chunk WHERE asset=$1 AND part=$2',[a.id,part])
    if(old){check(old.sha===b.sha,'Chunk mismatch',409);return {part}}
    const path=pathFor(a.id,'part'+part)
    await capacity(data.length)
    await writeFile(path+'.tmp',data);await rename(path+'.tmp',path)
    await q('INSERT INTO chunk VALUES($1,$2,$3)',[a.id,part,b.sha]);return {part}
  }
  const parts=await q('SELECT part FROM chunk WHERE asset=$1 ORDER BY part',[a.id])
  check(parts.length===Math.ceil(a.size/block),'Resume missing chunks')
  await q("UPDATE asset SET status='queued' WHERE id=$1",[a.id])
  return {id:a.id,status:'queued'}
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

export async function versionStream(uid:string,name:string){
  if(!s3)return createReadStream(pathFor(uid,name))
  return (await s3.send(new GetObjectCommand({Bucket:bucket,Key:uid+'/'+name}))).Body as import('node:stream').Readable
}

// Only a committed retirement is eligible for physical cleanup. Retries are safe.
export async function removeRetired(row:Row){
  check(/^[0-9a-f-]{36}$/.test(row.id),'Invalid asset')
  if(s3){
    const {DeleteObjectCommand}=await import('@aws-sdk/client-s3')
    for(const key of Object.keys(row.versions))await s3.send(new DeleteObjectCommand({Bucket:bucket,Key:row.id+'/'+key}))
  }
  const {rm}=await import('node:fs/promises')
  await rm(pathFor(row.id,''),{recursive:true,force:true})
}
