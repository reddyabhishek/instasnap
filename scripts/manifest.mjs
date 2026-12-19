import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const checksum=file=>existsSync(file)?createHash('sha256').update(readFileSync(file)).digest('hex'):null
const files=['package-lock.json','apps/android/settings-gradle.lockfile','apps/android/app/gradle.lockfile',...['cloud','set'].map(v=>`apps/android/app/build/outputs/apk/${v}/release/app-${v}-release.apk`)]
const commit=execFileSync('git',[...(!existsSync('.git')?['--git-dir=artifacts/instasnap.git']:[]),'rev-parse','HEAD'],{encoding:'utf8'}).trim()
const result={commit,version:'1.0.0',code:1,api:1,schema:1,sha256:Object.fromEntries(files.map(f=>[f,checksum(f)]))}
result.complete=Object.values(result.sha256).every(Boolean)
mkdirSync('artifacts',{recursive:true})
writeFileSync('artifacts/version.json',JSON.stringify(result,null,2)+'\n')
console.log(result)
