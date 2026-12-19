import {test} from 'node:test'
import {spawnSync,execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {sha} from '../services/api/secrets.ts'
const skip=spawnSync('ffmpeg',['-version']).status!==0
test('FFmpeg worker verifies neutral sources, trim, audio, poster and fallback',{skip},async t=>{
  const temp=await mkdtemp(join(tmpdir(),'instasnap-conversion-'))
  process.env.MEDIA_DIR=temp
  t.after(()=>rm(temp,{recursive:true}))
  const {convert}=await import('../services/worker/convert.ts')
  const {pathFor,hashFile}=await import('../services/api/storage.ts')
  async function ingest(video:boolean){
    const id=crypto.randomUUID()
    const file=join(temp,id+(video?'.mp4':'.png'))
    const args=video?['-f','lavfi','-i','smptebars=size=640x480:rate=30','-f','lavfi','-i','sine=frequency=440','-t','3','-c:v','libx264','-c:a','aac']:['-f','lavfi','-i','color=c=blue:size=800x640','-frames:v','1']
    execFileSync('ffmpeg',['-loglevel','error',...args,'-metadata','title=strip-me',file])
    await mkdir(pathFor(id,''))
    const bytes=await readFile(file)
    await writeFile(pathFor(id,'part0'),bytes)
    return {id,size:bytes.length,sha:sha(bytes),video,options:video?{start:0.5,end:2,cover:1,crop:'reel'}:{crop:'square'}}
  }
  function probe(file:string){
    return JSON.parse(execFileSync('ffprobe',['-v','error','-of','json','-show_format','-show_streams',file],{encoding:'utf8'}))
  }
  const video=await ingest(true)
  const versions=await convert(video)
  assert.equal(versions.source.sha,video.sha)
  for(const key of ['poster','small','play','fallback'])assert.equal(versions[key].sha,await hashFile(pathFor(video.id,key)))
  const playback=probe(pathFor(video.id,'play'))
  assert.deepEqual(playback.streams.map(s=>s.codec_name),['h264','aac'])
  assert.ok(Math.abs(Number(playback.format.duration)-1.5)<.12)
  assert.equal(playback.format.tags?.title,undefined)
  assert.equal(probe(pathFor(video.id,'small')).streams[0].width,256)
  const photo=await ingest(false)
  await convert(photo)
  const view=probe(pathFor(photo.id,'play')).streams[0]
  assert.equal(view.width,view.height)
  await assert.rejects(convert({...video,video:false}))
})
