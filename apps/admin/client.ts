import type {Row} from '../../packages/contracts/core.ts'
const base='/api/v1'
let refreshing:Promise<Response>|undefined
export async function api(path:string,b?:any,headers:Row={},repeat=true):Promise<Row>{
  const bytes=b instanceof Blob
  const init={method:bytes?'PUT':b?'POST':'GET',headers:{'x-instasnap':'1',...(b?{'Content-Type':bytes?'application/octet-stream':'application/json'}:{}),...headers},body:bytes?b:b?JSON.stringify(b):undefined}
  const r=await fetch(base+path,init)
  if(r.status===401&&repeat&&path!=='/login'){
    refreshing??=fetch(base+'/refresh',{method:'POST',headers:{'x-instasnap':'1'}}).finally(()=>{refreshing=undefined})
    if((await refreshing).ok)return api(path,b,headers,false)
    throw Error('Sign in again')
  }
  const data=await r.json()
  if(!r.ok)throw Error(data.message+(data.fields&&Object.keys(data.fields).length?'\n'+JSON.stringify(data.fields,null,2):''))
  return data
}
export function media(uid:string,type='poster'){return base+'/media/'+uid+'/'+type}
export function download(data:any,name:string){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
 link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000)
}
async function digest(blob:Blob){
 const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
export async function transfer(files:FileList,epoch:number,status:(s:string)=>void,options:Row){
 const failures:string[]=[]
 for(const f of Array.from(files)){
  try{
   const video=f.type.startsWith('video/'),size=f.size
   if(!size||size>(video?1073741824:26214400))throw Error('File exceeds limit')
   status('Checking '+f.name)
   const sha=await digest(f),key=sha+':'+epoch+':'+JSON.stringify(options)
   let uid=localStorage.getItem(key)
   if(!uid){
     const result=await api('/admin/actions',{op:'upload',size,sha,video,epoch,options},{'Idempotency-Key':crypto.randomUUID()})
     uid=result.id;localStorage.setItem(key,String(uid))
   }
   const {parts}=await api('/uploads/'+uid)
   const block=8388608
   for(let i=0;i*block<size;i++){
     if(parts.includes(i))continue
     const data=f.slice(i*block,(i+1)*block)
     status(f.name+' · '+Math.floor(i*block*100/size)+'%')
     await api('/admin/uploads/'+uid+'/'+i,data,{'Idempotency-Key':uid+'-'+i,'x-epoch':epoch,'x-checksum':await digest(data)})
   }
   await api('/admin/actions',{op:'complete',id:uid,epoch},{'Idempotency-Key':uid+'-finish'})
   localStorage.removeItem(key)
  }catch(e){failures.push(f.name+' · '+String(e))}
 }
 status(failures.join('\n')||'Upload queued for processing')
}
