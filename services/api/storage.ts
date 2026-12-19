import {createReadStream,createWriteStream} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {check} from '../../packages/contracts/core.ts'
import type {Row} from '../../packages/contracts/core.ts'
import {sha} from './secrets.ts'
export const root=resolve(process.env.MEDIA_DIR||'.data')
export const block=8388608
export const pathFor=(uid:string,name:string)=>join(root,uid,name)
export async function hashFile(path:string){
  const h=createHash('sha256')
  for await(const part of createReadStream(path))h.update(part)
  return h.digest('hex')
}
export async function assemble(a:Row){
  async function* chunks(){
    for(let i=0;i<Math.ceil(a.size/block);i++)yield* createReadStream(pathFor(a.id,'part'+i))
  }
  const file=pathFor(a.id,'source')
  await pipeline(chunks(),createWriteStream(file))
  check(await hashFile(file)===a.sha,'Original checksum failed')
}

export function verifyPart(size:number,part:number,data:Buffer,checksum:string){
  check(Number.isInteger(part)&&part>=0&&data.length===Math.min(block,size-part*block)&&sha(data)===checksum,'Corrupt upload chunk')
}
