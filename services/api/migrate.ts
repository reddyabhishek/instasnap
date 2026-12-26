import {recover} from './access.ts'
import {readFileSync} from 'node:fs'
import {db,transaction,password} from './db.ts'
import {empty,check} from '../../packages/contracts/core.ts'
await transaction(async q=>{
  await q(readFileSync(new URL('./migrations/001.sql',import.meta.url),'utf8'))
  await q('INSERT INTO project(state) VALUES($1) ON CONFLICT(singleton) DO NOTHING',[empty()])
  if(process.argv[2]==='recover-owner'){
    const [p]=await q('SELECT run FROM project FOR UPDATE')
    check(!p.run,'Stop the active rehearsal first')
    await recover(q,process.argv[3],readFileSync(0,'utf8').trimEnd())
  }
  if(process.argv[2]==='owner'){
    const login=process.argv[3]?.trim().toLowerCase()
    const input=readFileSync(0,'utf8').trimEnd()
    check(login&&input.length>=12,'Supply a login and at least 12 password characters')
    const rows=await q("INSERT INTO account(project,login,secret,role) SELECT id,$1,$2,'owner' FROM project WHERE NOT EXISTS(SELECT FROM account WHERE role='owner') RETURNING id",[login,await password(input)])
    check(rows.length,'An owner already exists')
  }
})
await db.end()
