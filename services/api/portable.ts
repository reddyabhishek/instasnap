import {resolveQueue} from '../../packages/contracts/queue.ts'
import tar from 'tar-stream'
import {createWriteStream} from 'node:fs'
import {mkdir,mkdtemp,rename,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {pipeline} from 'node:stream/promises'
import {buffer} from 'node:stream/consumers'
import {check,empty,Problem,value} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import {timeline} from '../../packages/contracts/takes.ts'
import {persist,sha,token,transaction} from './db.ts'
import {capacity,hashFile,pathFor,root,version,versionStream} from './media.ts'

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const kinds=['source','poster','small','play','fallback']
const clean=(key:string,v:any)=>/^(password|session|secret|access|refresh|credential|push|token|pairing|keyStore|authorization)$/i.test(key)?undefined:v
function fileList(m:Row){
  const files=new Map<string,Row>()
  for(const asset of m.assets){
    check(uuid.test(asset.id)&&asset.versions.source.sha===asset.sha&&+asset.size===asset.versions.source.size,'Invalid original')
    for(const key of kinds.slice(0,asset.video?5:4))check(asset.versions[key],'Missing '+key)
    for(const [key,v] of Object.entries<Row>(asset.versions)){
      const path=asset.id+'/'+key
      check(!files.has(path)&&kinds.includes(key)&&Number.isSafeInteger(v.size)&&v.size>0&&v.size<=2147483648&&/^[0-9a-f]{64}$/.test(v.sha),'Invalid version '+path)
      check(v.type===(key==='source'?'application/octet-stream':asset.video&&['play','fallback'].includes(key)?'video/mp4':'image/jpeg'),'Unexpected format')
      files.set(path,v)
    }
  }
  return files
}
export async function exportBundle(user:Row,take?:string){
  check(user.role==='owner','Owner required',403)
  const m=await transaction(async q=>{
    await q('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    const [project]=await q('SELECT id,state,epoch,run FROM project WHERE id=$1',[user.project])
    check(!project.run||take,'Stop the take before export')
    const takes=await q('SELECT * FROM take WHERE project=$1 AND ($2::uuid IS NULL OR id=$2)',[user.project,take||null])
    check(!take||takes.length,'Unknown take',404)
    const assets=await q('SELECT id,owner,video,options,versions,sha,size,created,take,epoch,device,status FROM asset WHERE project=$1 AND ($2::uuid IS NULL OR take=$2) ORDER BY id',[user.project,take||null])
    for(const a of assets)check(a.status==='ready','Resolve unfinished asset '+a.id)
    const scenes=take?[]:await q('SELECT * FROM scene WHERE project=$1',[user.project])
    const director=take?[]:await q('SELECT * FROM director_revision WHERE project=$1',[user.project])
    const queues=take?[]:await q("SELECT DISTINCT ON (series) series,body-'device' as body FROM queue_revision WHERE project=$1 ORDER BY series,created DESC",[user.project])
    return {queues,director,schema:2,kind:take?'take':'project',project:take?undefined:project,assets,takes,scenes}
  })
  const pack=tar.pack(),meta=Buffer.from(JSON.stringify(m,clean))
  const files=fileList(m)
  async function write(){
    pack.entry({name:'manifest.sha256'},sha(meta))
    pack.entry({name:'manifest.json'},meta)
    for(const [name,v] of files){
      const [uid,key]=name.split('/')
      await pipeline(await versionStream(uid,key),pack.entry({name,size:v.size}))
    }
    pack.finalize()
  }
  write().catch(e=>pack.destroy(e))
  return pack
}
function validate(m:Row){
  check(m.schema===2&&m.kind==='project'&&!m.project.run,'Expected a stopped project bundle')
  const assets=new Set(m.assets.map(a=>a.id)),scenes=new Set(m.scenes.map(s=>s.id))
  const ids=(rows:Row[])=>{
    const set=new Set(rows.map(x=>x.id))
    check(set.size===rows.length&&rows.every(x=>uuid.test(x.id)),'Duplicate or invalid entity ID')
    return set
  }
  ids(m.assets);ids(m.scenes);ids(m.takes)
  function state(s:Row){
    for(const k of Object.keys(empty()))if(k!=='settings')ids(s[k])
    const people=ids(s.profiles),posts=ids(s.posts),comments=ids(s.comments),feeds=ids(s.feeds)
    const names=new Set()
    for(const p of s.profiles){
      check(/^[a-z0-9_.]{1,30}$/i.test(p.username)&&!names.has(p.username.toLowerCase())&&(!p.avatar||assets.has(p.avatar)||p.bot&&/^cast:[0-9]{1,2}$/.test(p.avatar)),'Invalid profile '+p.id)
      names.add(p.username.toLowerCase())
    }
    for(const row of [...s.profiles,...s.posts,...s.comments])for(const metric of Object.values<Row>(row.metrics||{}))value(metric)
    for(const p of s.posts)check(people.has(p.author)&&p.assets.length>0&&p.assets.length<=10&&p.assets.every(id=>assets.has(id))&&p.tags.every(id=>people.has(id)),'Invalid post '+p.id)
    for(const c of s.comments)check(people.has(c.author)&&posts.has(c.ref)&&(!c.parent||comments.has(c.parent)),'Invalid comment '+c.id)
    for(const a of s.messages)check(people.has(a.author)&&people.has(a.to)&&(!a.asset||assets.has(a.asset))&&(!a.ref||posts.has(a.ref)),'Invalid message '+a.id)
    for(const f of s.feeds){ids(f.entries);check(f.entries.every(e=>posts.has(e.post)),'Invalid playlist '+f.id)}
    for(const id of Object.values<string>(s.settings.published))check(feeds.has(id),'Missing playlist '+id)
    for(const e of s.edges)check(people.has(e.author)&&(e.kind==='follow'?people:e.kind==='commentLike'?comments:posts).has(e.ref),'Invalid interaction '+e.id)
    new Intl.DateTimeFormat('en',{timeZone:s.settings.zone})
  }
  state(m.project.state)
  check(!m.queues||Array.isArray(m.queues),'Invalid queues')
  const series=new Set()
  for(const item of m.queues||[]){
    check(uuid.test(item.series)&&!series.has(item.series)&&!item.body.device,'Invalid queue or phone binding')
    series.add(item.series)
    const {device,...cleaned}=resolveQueue(m.project.state,{...item.body,device:'unbound'},0)
    item.body=cleaned
  }
  for(const scene of m.scenes){state(scene.baseline);timeline(scene.baseline,scene.config);check(!scene.config.prepared||assets.has(scene.config.prepared),'Missing prepared media')}
  for(const t of m.takes){check(scenes.has(t.scene),'Missing scene');state(t.state)}
}
export async function importBundle(user:Row,input:NodeJS.ReadableStream,dry:boolean,key:string){
  check(user.role==='owner','Owner required',403)
  check(uuid.test(key),'Supply an import ID')
  const dir=await mkdtemp(join(root,'.import-')),extract=tar.extract()
  const transfer=pipeline(input,extract).catch(e=>{extract.destroy(e)})
  let digest='',m:Row|undefined,files=new Map<string,Row>()
  try{
    for await(const entry of extract){
      const {name,size,type}=entry.header
      check(type==='file','Only regular files are supported')
      if(!digest){
        check(name==='manifest.sha256'&&size===64,'Expected a checksum')
        digest=(await buffer(entry)).toString()
      }else if(!m){
        check(name==='manifest.json'&&size&&size<=268435456,'Expected a manifest up to 256 MiB')
        const bytes=await buffer(entry)
        check(sha(bytes)===digest,'Manifest checksum mismatch')
        m=JSON.parse(bytes.toString(),clean) as Row
        files=fileList(m);validate(m)
        if(process.env.SHOOT_LIMIT){
          const bytes=m.assets.reduce((n:number,a:Row)=>n+Number(a.size),0)
          check(bytes<=Number(process.env.SHOOT_LIMIT),'Use local set for this project',507)
          await capacity([...files.values()].reduce((n,v)=>n+v.size,0))
        }
      }else{
        const v=files.get(name)
        check(v&&v.size===size,'Unknown, repeated or truncated file '+name)
        const path=join(dir,name)
        await mkdir(join(dir,name.split('/')[0]),{recursive:true})
        await pipeline(entry,createWriteStream(path,{flags:'wx'}))
        check(await hashFile(path)===v.sha,'Checksum mismatch for '+name)
        files.delete(name)
      }
    }
    await transfer
    check(m&&!files.size,'Incomplete bundle '+(files.keys().next().value||''))
    const {project,assets,scenes,takes}=m
    const result={digest,assets:assets.length,takes:takes.length,profiles:project.state.profiles.length,dry}
    return await transaction(async q=>{
      const [p]=await q('SELECT * FROM project WHERE id=$1 FOR UPDATE',[user.project])
      const [prior]=await q('SELECT hash,result FROM mutation WHERE account=$1 AND key=$2',[user.id,key])
      if(prior){check(prior.hash===digest,'Import key conflict',409);return prior.result}
      if(dry)return result
      check(!p.run&&!p.state.profiles.length&&!p.epoch&&!(await q('SELECT id FROM asset UNION ALL SELECT id FROM scene UNION ALL SELECT id FROM device LIMIT 1')).length,'Import into a new empty authority only',409)
      const actors=new Set(project.state.profiles.map(a=>a.id))
      for(const a of project.state.profiles.filter(a=>!a.bot))
        await q("INSERT INTO account(id,project,login,secret,role,disabled) VALUES($1,$2,$3,$4,'actor',$5)",[a.id,p.id,a.username.toLowerCase(),token(),!!a.archived])
      for(const row of m!.director||[]){
        await q('INSERT INTO director_revision VALUES($1,$2,$3,$4,$5,$6,$7)',[row.id,p.id,row.kind,row.title,row.body,row.created,row.retired])
        if(row.kind==='pack')await q("INSERT INTO director_name SELECT $1,lower(x->>'username'),x->>'id' FROM jsonb_array_elements($2::jsonb) x ON CONFLICT DO NOTHING",[p.id,JSON.stringify(row.body.people)])
      }
      for(const scene of scenes)
        await q('INSERT INTO scene VALUES($1,$2,$3,$4,$5,$6)',[scene.id,p.id,scene.title,scene.config,scene.baseline,scene.created])
      for(const t of takes)
        await q('INSERT INTO take VALUES($1,$2,$3,$4,$5,$6,$7)',[t.id,p.id,t.scene,t.epoch,t.run,t.state,t.created])
      for(const a of assets){
        check(!(await q('SELECT id FROM retired_asset WHERE id=$1',[a.id])).length,'A retired media ID cannot be reused')
        await q("INSERT INTO asset(id,project,owner,take,epoch,size,sha,video,options,status,versions,created) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'ready',$10,$11)",[a.id,p.id,actors.has(a.owner)?a.owner:user.id,a.take,a.epoch,a.size,a.sha,a.video,{...a.options,originalDevice:a.device||a.options?.originalDevice},a.versions,a.created])
        await mkdir(pathFor(a.id,''),{recursive:true})
        for(const [name,v] of Object.entries<Row>(a.versions)){
          const target=pathFor(a.id,name)
          await rename(join(dir,a.id,name),target)
          if(process.env.MEDIA_BUCKET)await version(a.id,name,v.type)
        }
      }
      project.state.settings.castOrigin??=project.id
      for(const item of m!.queues||[]){
        check(project.state.profiles.some(x=>x.id===item.body.target&&!x.bot),'Invalid queue recipient')
        await q('INSERT INTO queue_revision VALUES(gen_random_uuid(),$1,$2,$3,now())',[p.id,item.series,{...item.body,device:''}])
      }
      p.state=project.state;p.epoch=project.epoch
      await persist(q,p,'restore',user.id)
      await q('INSERT INTO mutation(account,key,hash,result) VALUES($1,$2,$3,$4)',[user.id,key,digest,result])
      return result
    })
  }catch(e){
    extract.destroy()
    if(e instanceof Problem)throw e
    throw new Problem('Cannot restore bundle. Check the archive, references and available storage.')
  }finally{await rm(dir,{recursive:true,force:true})}
}
