import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {sha,password,matches,token} from '../services/api/secrets.ts'

test('salted credentials and exact sign-in comparison',async()=>{
 const phrase=token()
 const secret=await password(phrase)
 assert.notEqual(secret,await password(phrase))
 assert.ok(await matches(phrase,secret))
 assert.equal(await matches(phrase+'x',secret),false)
 await assert.rejects(password(''))
})
test('AC27 interrupted multi-chunk source, corruption, checksum and reassembly',async t=>{
 const temp=await mkdtemp(join(tmpdir(),'instasnap-upload-'))
 t.after(()=>rm(temp,{recursive:true}))
 process.env.MEDIA_DIR=temp
 const {block,pathFor,assemble,hashFile,verifyPart}=await import('../services/api/storage.ts')
 const id=crypto.randomUUID(),input=Buffer.alloc(block+93,0x12)
 input[block]=0x34
 const asset={id,size:input.length,sha:sha(input)}
 await mkdir(pathFor(id,''))
 const part=input.subarray(0,block),tail=input.subarray(block)
 verifyPart(input.length,0,part,sha(part))
 assert.throws(()=>verifyPart(input.length,1,tail,sha(part)))
 assert.throws(()=>verifyPart(input.length,1,part,sha(part)))
 await writeFile(pathFor(id,'part0'),part)
 await assert.rejects(assemble(asset))
 verifyPart(input.length,1,tail,sha(tail))
 await writeFile(pathFor(id,'part1'),tail)
 await assemble(asset)
 await assemble(asset)
 assert.equal(await hashFile(pathFor(id,'source')),asset.sha)
 await assert.rejects(assemble({...asset,sha:'bad'}))
})
