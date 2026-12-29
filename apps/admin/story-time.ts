// datetime-local contains wall time only. Both the editor and Android use the project zone.
export function storyInput(at:number,zone:string){
 if(!Number.isFinite(at))return ''
 if(!clocks.has(zone))clocks.set(zone,new Intl.DateTimeFormat('en-GB',{
   timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
 }))
 const p=Object.fromEntries(clocks.get(zone)!.formatToParts(at).map(x=>[x.type,x.value]))
 return p.year.padStart(4,'0')+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second
}

export function storyLabel(at:number,zone:string){
 return storyInput(at,zone).replace('T',' ')||'No story date'
}

export function parseStory(input:string,zone:string){
 const local=input.length===16?input+':00':input
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(local))return NaN
 const wall=Date.parse(local+'Z')
 let at=wall
 // Recheck after crossing a daylight-saving boundary. Reject skipped local times.
 for(let i=0;i<3&&Number.isFinite(at);i++){
   const shown=storyInput(at,zone)
   if(shown===local)return at
   at+=wall-Date.parse(shown+'Z')
 }
 return NaN
}

const clocks=new Map<string,Intl.DateTimeFormat>()
