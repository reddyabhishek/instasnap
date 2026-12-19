import {randomBytes,createHash,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {check} from '../../packages/contracts/core.ts'
export const token=()=>randomBytes(32).toString('hex')
export const sha=(data:string|Buffer)=>createHash('sha256').update(data).digest('hex')
const derive=promisify(scrypt)
export async function password(input:string,salt=token()){
  check(typeof input==='string'&&input.length>=8&&input.length<=256,'Use 8–256 characters')
  return salt+':'+(await derive(input,salt,64) as Buffer).toString('hex')
}
export async function matches(input:string,secret:string){
  if(!input||input.length<8||input.length>256)return false
  return timingSafeEqual(Buffer.from(await password(input,secret.split(':')[0])),Buffer.from(secret))
}
