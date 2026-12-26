import {check,get,bump} from './core.ts'
import type {Row,State} from './core.ts'
import {snapshot} from './takes.ts'

const kinds=['posts','messages','comments','edges'] as const
export function candidates(base:State,take:State){
  return kinds.flatMap(table=>{
    const original=new Set(base[table].map(row=>row.id))
    return take[table].filter(row=>!original.has(row.id)&&!row.nativeRun&&!row.archived&&row.kind!=='view')
      .map(row=>({table,id:row.id,description:row.caption||row.text||row.kind||'Attachment',author:row.author}))
  })
}
export function promote(base:State,take:State,selected:string[]){
  check(Array.isArray(selected)&&selected.length>0,'Select results to promote')
  const next=structuredClone(base)
  const rows=candidates(base,take).filter(row=>selected.includes(row.id))
  check(rows.length===new Set(selected).size,'Unavailable selection. Refresh the preview.')
  for(const {table,id} of rows){
    const row:Row=structuredClone(get(take[table],id))
    get(next.profiles,row.author)
    if(table==='posts'){
      for(const user of row.tags)get(next.profiles,user)
      row.metrics={}
    }
    if(table==='comments'){
      if(row.parent)get(next.comments,row.parent)
      bump(get(next.posts,row.ref),'comments',1)
    }
    if(table==='messages'){
      get(next.profiles,row.to)
      if(row.ref)get(next.posts,row.ref)
    }
    if(table==='edges'){
      const target=get(row.kind==='follow'?next.profiles:row.kind==='commentLike'?next.comments:next.posts,row.ref)
      check(!next.edges.some(e=>e.kind===row.kind&&e.author===row.author&&e.ref===row.ref),'Interaction exists')
      if(row.kind==='follow')bump(get(next.profiles,row.author),'following',1)
      bump(target,({follow:'followers',commentLike:'likes',storyView:'views'})[row.kind]||row.kind+'s',1)
    }
    next[table].push(row)
  }
  return snapshot(next)
}
