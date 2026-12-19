import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {unlink} from 'node:fs/promises'
import {setTimeout as wait} from 'node:timers/promises'
import {beat,db,transaction,emit} from '../api/db.ts'
import {assemble,version,pathFor,block} from '../api/media.ts'
import {check,Problem} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
const exec=promisify(execFile)
async function convert(a:Row){
  await assemble(a)
  const path=(key:string)=>pathFor(a.id,key)
  const source=path('source')
  const common=['-protocol_whitelist','file','-format_whitelist','mov,image2,jpeg_pipe,png_pipe,webp_pipe']
  const {streams,format}=JSON.parse((await exec('ffprobe',['-v','error',...common,'-show_format','-show_streams','-of','json',source])).stdout)
  const v=streams.find(x=>x.codec_type==='video')
  check(v&&v.width*v.height<=50000000,'Use a file under 50 megapixels')
  check(a.video?format.format_name.includes('mov')&&format.duration>0&&format.duration<=600:
    ['mjpeg','png','webp'].includes(v.codec_name)&&!format.format_name.includes('mov'),'Convert to JPEG, PNG, WebP, MP4 or MOV')
  const opts=a.options
  const start=Number(opts.start||0),end=Number(opts.end||format.duration)
  if(a.video)check(start>=0&&end<=Number(format.duration)+0.05&&end-start>=0.95,'Invalid video trim')
  const result:Row={source:await version(a.id,'source','application/octet-stream')}
  const run=(args:string[])=>exec('ffmpeg',['-nostdin','-y','-v','error','-xerror','-threads','2',...common,'-i',source,'-map_metadata','-1','-map_chapters','-1',...args],{timeout:1200000})
  const crop=opts.crop==='square'?"crop='min(iw,ih)':'min(iw,ih)',":opts.crop==='portrait'?"crop='min(iw,ih*4/5)':'min(ih,iw*5/4)',":opts.crop==='reel'?"crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',":''
  const scale=(w:number,h:number)=>crop+`scale='min(iw,${w})':'min(ih,${h})':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1`
  for(const name of ['poster','small','play',...(a.video?['fallback']:[])]){
    const video=a.video&&['play','fallback'].includes(name)
    const cover=Math.min(end||0,Math.max(start,Number(opts.cover||start)))
    await run([...(a.video?['-ss',String(video?start:cover)]:[]),'-vf',name==='small'?'scale=256:256:force_original_aspect_ratio=increase,crop=256:256':name==='poster'?scale(512,512):name==='fallback'?scale(720,1280):scale(1080,1920),
      ...(video?['-t',String(end-start),'-c:v','libx264','-preset','veryfast','-threads','2','-pix_fmt','yuv420p',...(opts.mute?['-an']:['-c:a','aac']),'-movflags','+faststart','-f','mp4']:['-frames:v','1','-c:v','mjpeg','-f','image2']),path(name)])
    result[name]=await version(a.id,name,video?'video/mp4':'image/jpeg')
  }
  result.play.duration=a.video?end-start:0
  return result
}
setInterval(()=>beat('media').catch(()=>{}),2000)
for(;;){
  try{
    const [a]=await transaction(q=>q(`UPDATE asset SET status='processing',tries=tries+1,lease=now()+interval '50 minutes'
      WHERE id=(SELECT id FROM asset WHERE status='queued' OR (status='processing' AND lease<now()) ORDER BY created FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`))
    if(!a){await wait(500);continue}
    let versions:Row={},failure:string|null=null
    try{versions=await convert(a)}catch(e){failure=e instanceof Problem?e.message:'Cannot decode. Convert file or check storage and retry.'}
    await transaction(async q=>{
      await q('UPDATE asset SET status=$1,versions=$2,error=$3 WHERE id=$4',[failure?'failed':'ready',versions,failure,a.id])
      await emit(q,(await q('SELECT id,run,epoch,revision FROM project'))[0],'media',a.owner)
    })
    if(!failure)for(let i=0;i<Math.ceil(a.size/block);i++)await unlink(pathFor(a.id,'part'+i)).catch(()=>{})
  }catch(e){console.error('media job failed',e.code);await wait(1500)}
}
