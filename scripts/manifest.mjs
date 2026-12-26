import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const dir=process.argv[2]
const files=['package-lock.json','apps/android/settings-gradle.lockfile','apps/android/app/gradle.lockfile']
const apks={}
for(const variant of ['cloud','set']){
  const root='apps/android/app/build/outputs/apk/'+variant+'/release/'
  const file=dir?dir+'/'+variant+'.apk':root+'app-'+variant+'-release.apk'
  if(!existsSync(file))continue
  const {versionCode,versionName}=JSON.parse(readFileSync(root+'output-metadata.json')).elements[0]
  apks[variant]={versionCode,versionName}
  files.push(file)
}
if(!apks.cloud||Object.values(apks).some(x=>x.versionCode!==apks.cloud.versionCode))throw Error('Check APK versions')
const commit=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const result={commit,feature:"instasnap-4.0",version:apks.cloud.versionName,code:apks.cloud.versionCode,apks,api:1,schema:2,
  previousApi:1,previousSchema:1,image:dir?readFileSync(dir+'/image.id','utf8').trim():null,
  sha256:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))}
mkdirSync('artifacts',{recursive:true})
writeFileSync('artifacts/version.json',JSON.stringify(result,null,2)+'\n')
console.log(result)
