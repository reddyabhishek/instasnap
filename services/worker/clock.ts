import {advance} from '../api/playback.ts'
import {beat,transaction,persist} from '../api/db.ts'
import {tick,elapsed} from '../../packages/contracts/takes.ts'
import {setTimeout as sleep} from 'node:timers/promises'
let pulse=0
for(;;){
  try{
    if(Date.now()-pulse>2000){await beat('clock');pulse=Date.now()}
    await transaction(async q=>{
      const [p]=await q("SELECT * FROM project WHERE EXISTS(SELECT 1 FROM playback WHERE ended IS NULL) FOR UPDATE SKIP LOCKED")
      if(p)await advance(q,p,Date.now())
    })
    await transaction(async q=>{
      const [p]=await q("SELECT * FROM project WHERE run->>'phase'='Running' FOR UPDATE SKIP LOCKED")
      if(!p)return
      const before=p.state.events.length,now=Date.now()
      try{if(!tick(p.state,p.run,now))return}
      catch(e){
        const [saved]=await q('SELECT state,run FROM project')
        p.state=saved.state;p.run=saved.run;p.run.elapsed=elapsed(p.run,now);p.run.phase='Failed';p.run.error=String(e)
      }
      for(const e of p.state.events.slice(before))await q('INSERT INTO effect(take,cue) VALUES($1,$2)',[p.run.id,e.id])
      await persist(q,p,'cue')
    })
  }catch(e){console.error('scheduler transaction failed',e.code);await sleep(1000)}
  await sleep(100)
}
