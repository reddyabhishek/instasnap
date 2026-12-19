import {check,str} from './core.ts'
import type {Row} from './core.ts'

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
export function normalizeImport(items:Row[]){
  check(Array.isArray(items)&&items.length<=10000,'Supply up to 10,000 operations')
  const names=new Set<string>()
  return items.map((input,index)=>{
    const row='Row '+(index+1)+' · '
    check(input&&typeof input==='object'&&!Array.isArray(input),row+'Object required')
    const item:Row={...input}
    check(!Object.hasOwn(item,'password')&&!Object.hasOwn(item,'secret'),row+'Set credentials in Profiles')
    check(['profile','comment','message','publish','feed','metric','scene'].includes(item.op),row+'Unsupported operation')
    for(const k of ['assets','tags','entries','config'])if(typeof item[k]==='string'){
      if(!item[k]){delete item[k];continue}
      try{item[k]=JSON.parse(item[k])}catch{check(false,row+'Invalid JSON in '+k)}
    }
    if(item.at!=null&&item.at!==''){
      item.at=Number(item.at)
      check(Number.isSafeInteger(item.at)&&Number.isFinite(new Date(item.at).getTime()),row+'Invalid timestamp')
    }else delete item.at
    for(const k of ['verified','online','hidden','hideSeen','read','loop','publish'])if(typeof item[k]==='string'){
      check(['','true','false'].includes(item[k]),row+'Use true or false in '+k)
      item[k]=item[k]==='true'
    }
    for(const k of ['id','author','to','parent','asset','avatar','ref'])if(item[k])check(uuid.test(item[k]),row+'Invalid UUID in '+k)
    if(item.op==='profile'){
      const name=str(item.username,30,true).toLowerCase()
      check(!names.has(name),row+'Duplicate username')
      names.add(name)
    }
    if(['publish','message','comment'].includes(item.op))check(item.author,row+'Missing author')
    if(item.op==='message')check(item.to,row+'Missing recipient')
    if(item.op==='comment')check(item.ref,row+'Missing post')
    if(item.op==='publish')check(Array.isArray(item.assets)&&item.assets.every(uid=>uuid.test(uid)),row+'Choose existing assets')
    if(item.op==='feed')check(Array.isArray(item.entries)&&item.entries.every(e=>e&&uuid.test(e.post)),row+'Choose existing posts')
    return item
  })
}
