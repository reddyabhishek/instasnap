import {unlink} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {beat,transaction,emit} from '../api/db.ts'
import {version,pathFor,block,removeRetired} from '../api/media.ts'
import {Problem} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import {convert} from './convert.ts'
setInterval(()=>beat('media').catch(()=>{}),2000)
for(;;){
  try{
    const [a]=await transaction(q=>q(`WITH idle AS (SELECT id FROM project WHERE run IS NULL FOR UPDATE SKIP LOCKED)
      UPDATE asset SET status='processing',tries=tries+1,lease=now()+interval '50 minutes'
      WHERE id=(SELECT id FROM asset WHERE (status='queued' OR (status='processing' AND lease<now()))
      AND EXISTS (SELECT FROM idle) ORDER BY created FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`))
    if(!a){
      await transaction(async q=>{
        const [retired]=await q('SELECT * FROM retired_asset WHERE removed IS NULL ORDER BY created FOR UPDATE SKIP LOCKED LIMIT 1')
        if(!retired)return
        await removeRetired(retired)
        await q('UPDATE retired_asset SET removed=now() WHERE id=$1',[retired.id])
      })
      await wait(500);continue
    }
    let versions:Row={},failure:string|null=null
    try{versions=await convert(a,version)}catch(e){failure=e instanceof Problem?e.message:'Cannot decode. Convert file or check storage and retry.'}
    await transaction(async q=>{
      await q('UPDATE asset SET status=$1,versions=$2,error=$3 WHERE id=$4',[failure?'failed':'ready',versions,failure,a.id])
      await emit(q,(await q('SELECT id,run,epoch,revision FROM project'))[0],'media',a.owner)
    })
    if(!failure)for(let i=0;i<Math.ceil(a.size/block);i++)await unlink(pathFor(a.id,'part'+i)).catch(()=>{})
  }catch(e){console.error('media job failed',e.code);await wait(1500)}
}
