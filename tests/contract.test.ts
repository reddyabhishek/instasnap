import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {normalizeImport} from '../packages/contracts/import.ts'
import {timeline} from '../packages/contracts/takes.ts'
import {empty} from '../packages/contracts/core.ts'
const json=(name:string)=>JSON.parse(readFileSync(name,'utf8'))
test('OpenAPI covers command methods, chunk parameters and isolated admin endpoints',()=>{
 const spec=json('packages/contracts/openapi.json')
 assert.equal(spec.servers[0].url,'/api/v1')
 for(const base of ['','/admin']){
  assert.ok(spec.paths[base+'/actions'].post.parameters.some(x=>x.name==='Idempotency-Key'&&x.required))
  assert.ok(spec.paths[base+'/sync'].get.security.length)
  const names=spec.paths[base+'/uploads/{id}/{part}'].put.parameters.map(p=>p.name)
  for(const key of ['id','part','Idempotency-Key','X-Epoch','X-Checksum'])assert.ok(names.includes(key))
 }
 for(const [path,item] of Object.entries<any>(spec.paths))if(path.startsWith('/admin/'))assert.ok(Object.values<any>(item).every(op=>op.security.length))
})
test('Empty templates contain no accounts or media, unbound configurations fail validation',()=>{
 const presets=json('docs/templates/scenes.json')
 assert.equal(presets.length,9)
 for(const p of presets){
   assert.equal(p.config.devices.length,0)
   assert.equal(p.config.cues.length,0)
   assert.throws(()=>timeline(empty(),p.config))
 }
 const metadata=json('docs/templates/metadata.json')
 assert.deepEqual(normalizeImport(metadata.items),[])
 for(const name of ['profiles','posts','feeds','messages','comments','cues']){
   const csv=readFileSync('apps/admin/public/templates/'+name+'.csv','utf8').trim()
   assert.ok(csv.startsWith('op,')&&!csv.includes('\n'))
 }
})
test('App identity, API level and permission boundaries',()=>{
 const root='apps/android/app/'
 const manifest=readFileSync(root+'src/main/AndroidManifest.xml','utf8')
 const gradle=readFileSync(root+'build.gradle.kts','utf8')
 assert.match(gradle,/applicationId = "com.instasnap.film"/)
 assert.match(gradle,/applicationIdSuffix = ".set"/)
 assert.match(gradle,/minSdk = 29/)
 assert.match(manifest,/usesCleartextTraffic="false"/)
 assert.doesNotMatch(manifest,/READ_CONTACTS|SYSTEM_ALERT_WINDOW|USE_FULL_SCREEN_INTENT|BIND_ACCESSIBILITY_SERVICE/)
})
