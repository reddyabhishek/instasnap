import {check,str,type Row} from './core.ts'

// Order is part of the generator version. A saved pack contains values, never recipes alone.
const names={
  Global:'Nova Kai Ravi Vera Mira Alek Elio Noa Lian Mara Anya Nico Nila Sol Rhea Ira Luca Lila Sami Iona Yara Neel Mika Zara Remi Uma'.split(' '),
  India:'Tara Rohan Neha Nikhil Sana Kabir Leela Dev Asha Kiran Tara Anu Maya Ishan Diya Arun Varun Pari Om Aditi Ira Surya Swara'.split(' ')
}
const nouns='sky river coast day film light time trails studio frames bloom notes waves north lane cloud olive garden paper story town dawn rain moon lines pixel blue'.split(' ')
export const phrases=[
 'Love the colours','That light','Such a lovely frame','Great timing','This made me smile','What a view','So peaceful','Really nice shot','Those colours','The little details','Love this angle','My favourite today','That last bit','Beautifully captured','What a moment','Such a good vibe','The composition','This feels familiar','So much warmth','That perspective','Lovely tones','This one stands out','Great atmosphere','The whole mood','Beautiful light','Such a calm feeling','So much detail','Perfect timing','This looks amazing','Love how this turned out','The framing here','So good','What a nice surprise','This is lovely','That background','Love this','The texture','Such a nice balance','A little bit of magic','Really like this one','What a scene','The contrast','So soft','That glow','Looks great','Really cool','Very cinematic','Whoa','That focus','I keep coming back to this','This is so pretty','Really clean','Such a good eye','That colour palette','So dreamy','More of this please','What a mood','Nicely done','This feels like a postcard','How beautiful','Well spotted','Lovely work','This has so much character','That little detail','What a great find','Such a nice edit','The depth here','Looks so natural','That shade','So bright','Saving this one','This is a keeper','Beautiful as always','The lighting here','That feeling','Really well done','So relaxing','This could be a print','The way you framed this','What a beautiful day','So fresh','Love these tones','Just wow','Could look at this for hours','The colours work so well','New favourite','One for the album','Really like the light','This looks unreal','Good one','That soft light','A whole story in one frame','Made my day','How did you get that angle','Really enjoyed this','Something about this','That is gorgeous','Another lovely moment','Love the energy','What a shot','This is beautiful','This feels so warm','Very nice','Lovely perspective','Such a vibe','So vibrant','Amazing detail','So clear','Beautiful composition','The light is perfect','Really striking','This one feels special'
]
function generator(seed:string){
 let h=2166136261
 for(const c of str(seed,100,true))h=Math.imul(h^c.charCodeAt(0),16777619)
 return ()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296}
}
function shuffle<T>(pool:T[],random:()=>number){
 const a=pool.slice()
 for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
 return a
}
function quantity(n:number,max:number){
 check(Number.isInteger(n)&&n>0&&n<=max,'Choose 1–'+max+' rows')
 return n
}
export function generate(o:Row):Row[]{
 const random=generator(o.seed),count=quantity(o.count??200,1000)
 const first:string[]=names[o.locale==='India'?'India':'Global']
 const avatars=shuffle<string>(o.pool?.length?[...new Set<string>(o.pool)]:Array.from({length:count},(_,i)=>'art:'+i),random)
 const used=new Set<string>()
 const tag=Math.floor(random()*0xffffffff).toString(36)
 return Array.from({length:count},(_,i)=>{
   const name=first[Math.floor(random()*first.length)],noun=nouns[Math.floor(random()*nouns.length)]
   const join=o.pattern==='dots'?'.':o.pattern==='plain'?'':['.','_',''][Math.floor(random()*3)]
   let username=(name+join+noun+(i+Math.floor(random()*99))+tag.slice(-2)).toLowerCase()
   while(used.has(username))username+='_'
   used.add(username)
   return {id:'crowd:'+tag+'-'+i,username,name:o.names===false?'':name,bio:o.bio||'',verified:random()*100<(o.verified||0),avatar:avatars[i%avatars.length],tags:o.tags||[]}
 })
}
export function validatePack(rows:Row[],known:Row[]=[],license=''){
 quantity(rows.length,5000)
 const ids=new Set(),names=new Map(known.map(p=>[p.username.toLowerCase(),p.id]))
 for(const p of rows){
   check(/^crowd:[a-z0-9_-]{1,64}$/i.test(p.id)&&!ids.has(p.id),'Duplicate or invalid crowd ID')
   ids.add(p.id)
   check(/^[a-z0-9_.]{1,30}$/i.test(p.username),'Invalid crowd username')
   const name=p.username.toLowerCase()
   check(!names.has(name)||names.get(name)===p.id,'Username in use · '+name);names.set(name,p.id)
   str(p.name,64);str(p.bio,150)
   check(/^art:\d{1,5}$/.test(p.avatar)||(/^[a-f0-9-]{36}$/.test(p.avatar)&&license.trim()),'Choose artwork or add photograph provenance and licence')
   check(!p.tags||Array.isArray(p.tags)&&p.tags.every(t=>str(t,48,true)),'Invalid tags')
 }
 return new Set(rows.slice(0,60).map(p=>p.avatar)).size<Math.min(60,rows.length)?['Repeated avatars in the first 60. Add more approved images.']:[]
}
export function comments(people:Row[],ref:string,o:Row):Row[]{
 const count=quantity(o.count??60,5000),random=generator(o.seed)
 const pool=shuffle<string>([...new Set<string>(o.phrases?.length?o.phrases:o.language&&o.language!=='English'?[]:phrases)],random)
 const authors=shuffle(people,random)
 check(pool.length&&(pool.length>=count||o.repeat),'Add more approved phrases for this language or allow repetition')
 check(authors.length&&(authors.length>=count||o.reuse),'Add people or allow identity reuse')
 return Array.from({length:count},(_,i)=>{
   let text=pool[i%pool.length]
   if(o.vary!==false){
     if(random()<.28)text=text.toLowerCase()
     if(random()<.25)text+='!'
     if(random()*100<(o.emoji??30))text+=' '+['🤍','✨','👏','🙌','😊','🔥'][Math.floor(random()*6)]
   }
   return {id:'comment:'+ref+'-'+i,ref,author:authors[i%authors.length].id,text,at:o.at-i*67000,likes:'0',position:i}
 })
}
export function inbox(people:Row[],o:Row):Row[]{
 const count=quantity(o.count??24,500),random=generator(o.seed)
 check(people.length>=count,'Choose more distinct senders')
 const pool=shuffle(phrases,random)
 return shuffle(people,random).slice(0,count).map(({id},i)=>({
   id,tab:i<(o.requests||0)?'Requests':'Primary',unread:1,online:random()<.25,
   messages:[{text:pool[i%pool.length],at:o.at-i*261000}]
 }))
}
