// Run inside the release container before reopening the gateway. All fixture writes
// target connection-local shadow tables, with no film credentials or file access.
import assert from 'node:assert/strict'
import {db,type Query} from './db.ts'
import {blank,resolveWorld} from '../../packages/contracts/director.ts'
import {empty,id,type Row} from '../../packages/contracts/core.ts'
import {comments,generate,inbox} from '../../packages/contracts/crowd.ts'
import {apply} from './actions.ts'
import {page,revision} from './director.ts'
import {pathToFileURL} from 'node:url'

export async function smoke(){
 const client=await db.connect()
 const q:Query=async(sql,params)=>(await client.query(sql,params)).rows
 try{
   await q('BEGIN')
   for(const table of ['project','account','scene','take','device','asset','director_revision','director_name']){
     await q('CREATE TEMP TABLE '+table+' (LIKE public.'+table+' INCLUDING ALL) ON COMMIT DROP')
   }
   const viewer=id(),device=id(),post=id(),asset=id(),owner={role:'owner',id:id()},actor={role:'actor',id:viewer,device}
   const s=empty(),at=Date.now(),seed='verification'
   s.profiles=[{id:viewer,username:'neutral'}]
   s.posts=[{id:post,author:viewer,at,kind:'Post',assets:[asset]}]
   s.settings.director=true
   const [p]=await q('INSERT INTO project(state) VALUES($1) RETURNING *',[s])
   const variant={size:1,sha:'a'.repeat(64)}
   await q("INSERT INTO asset(id,project,owner,size,sha,video,status,versions) VALUES($1,$2,$3,1,$4,false,'ready',$5)",[asset,p.id,owner.id,variant.sha,{play:variant,small:variant,poster:variant}])
   const people=generate({seed}),ref=people[0].id,draft=blank(),title='Neutral'
   const admin=(b:Row)=>apply(q,p,owner,b)
   const pack=await admin({op:'savePack',title,pack:{people}})
   draft.metrics[post+'/comments']={mode:'fixed',amount:'15000'}
   draft.comments=comments(people,post,{seed,at})
   draft.alerts=[{type:'follow',author:ref,at,id:'follow'}]
   draft.badges.main={mode:'decrement',amount:'247'}
   draft.threads=inbox(people,{seed,at})
   const config={target:viewer,route:'Post',ref:post,primary:device,devices:[device],cues:[]}
   const scene=await admin({op:'publishWorld',pack:pack.id,title,draft,config})
   await admin({op:'prepare',id:scene.id})
   const w=await revision(q,p.id,scene.world)
   const open=async(action:string,ref:string)=>apply(q,p,actor,{op:'perform',action,ref,on:true,world:scene.world,take:p.run.id})
   const view=()=>resolveWorld(p.state,w,viewer,p.run.changes)
   assert.equal(view().numbers[post+'/comments'].total,'15000')
   assert.equal(page(w,p.run,'comments').items.length,20)
   assert.equal(new Set(w.comments.map(c=>c.text)).size,60)
   assert.equal(view().badges.main.total,'247')
   await open('open','follow');await open('follow',ref);await open('read',draft.threads[0].id)
   await q('UPDATE project SET state=$1,run=$2,workspace=$3,epoch=$4',[p.state,p.run,p.workspace,p.epoch])
   Object.assign(p,(await q('SELECT * FROM project'))[0])
   assert.equal(view().relationships[ref].following,true)
   assert.equal(view().badges.main.total,'246')
   assert.equal(p.state.edges.length,0)
   await admin({op:'reset'})
   assert.equal(view().badges.main.total,'247')
   assert.equal(view().relationships[ref].following,false)
   assert.equal((await q('SELECT * FROM account')).length,0)
   assert.equal((await q('SELECT * FROM take')).length,1)
 }finally{
   await client.query('ROLLBACK')
   client.release()
 }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{await smoke();console.log('Director isolated project verified and rolled back')}
 finally{await db.end()}
}
