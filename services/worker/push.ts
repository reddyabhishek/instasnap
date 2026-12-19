import {db,transaction} from '../api/db.ts'
import {setTimeout as sleep} from 'node:timers/promises'
import {initializeApp,applicationDefault} from 'firebase-admin/app'
import {getMessaging} from 'firebase-admin/messaging'
if(process.env.GOOGLE_APPLICATION_CREDENTIALS){
  const messaging=getMessaging(initializeApp({credential:applicationDefault()}))
  for(;;){
    try{
      const item=await transaction(async q=>{
        const [job]=await q(`SELECT d.*,s.push FROM delivery d JOIN session s ON d.session=s.hash
          WHERE d.status='queued' AND s.until_at>now() AND d.created>now()-interval '2 minutes'
          ORDER BY d.created FOR UPDATE OF d SKIP LOCKED LIMIT 1`)
        if(job)await q("UPDATE delivery SET status='sending' WHERE id=$1 AND session=$2",[job.id,job.session])
        return job
      })
      if(!item){await sleep(1000);continue}
      const status=await messaging.send({token:item.push,data:{id:item.id,account:item.account},android:{priority:'high',ttl:60000}}).then(()=>'accepted',()=> 'failed')
      await db.query("UPDATE delivery SET status=$1 WHERE id=$2 AND session=$3 AND status='sending'",[status,item.id,item.session])
    }catch{await sleep(3000)}
  }
}else console.log('Native push not configured')
