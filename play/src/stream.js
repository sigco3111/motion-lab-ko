// A loading boundary for the hosted demo. No requests are issued by
// the standalone edition. A stream is usable outside Patch as well.
const stage=()=>globalThis.SKYHOOK
export function signal(msg){
 if(window.parent!==window)window.parent.postMessage({channel:'motion-arena',...msg},'*')
}
function progress(t,label){
 const box=document.getElementById('meter')
 if(box)box.firstChild.style.width=Math.round(t*100)+'%'
 signal({type:'progress',value:t,label})
}
export async function fetchBytes(spec,onBytes){
 const response=await fetch(spec.url)
 if(!response.ok)throw Error('Unable to open '+spec.url+' ('+response.status+')')
 const stream=response.body
 if(!stream||!globalThis.DecompressionStream)throw Error('An up-to-date browser with gzip support is required')
 const inStream=onBytes?stream.pipeThrough(new TransformStream({transform(v,c){onBytes(v.byteLength);c.enqueue(v)}})):stream
 const data=inStream.pipeThrough(new DecompressionStream('gzip'))
 return new Response(data).arrayBuffer()
}
export async function fetchArena(names,output,label){
 const all=names.flatMap(n=>Object.entries(stage().packs[n]))
 let n=0
 const wire=all.reduce((s,[,file])=>s+file.size,0)
 progress(.014,'Loading '+label)
 const add=bytes=>{n+=bytes;const r=.014+.58*Math.min(1,n/wire)
  if(Math.floor((n-bytes)*90/wire)!==Math.floor(n*90/wire))progress(r,'Loading '+label)}
 await Promise.all(all.map(async([k,file])=>{
  if(file.type==='image'){output[k]=file.url;add(file.size);return}
  const raw=await fetchBytes(file,add)
  output[k]=file.type==='json'?JSON.parse(new TextDecoder().decode(raw)):raw
 }))
 progress(.62,'Building '+label)
}
export function connect(sky){
 if(window.parent===window)return
 const {actor}=sky.state()
 const allowed={Sirocco:['Fire','Launch'],Vigil:['Toll','Eclipse','Requiem'],Ninja:['Storm','Twist','Lotus','Dawn','Bank','Vault','Seal'],Mira:['Anvil','kick','jab'],Ash:['spin','Slip'],Volt:['Cyclone'],Altai:['signature','encore'],Caldera:['signature','encore'],Votive:['crescent'],Widow:['spin'],Nocturne:['kick']}
 let old='',visible=true
 const values=()=>({actor,bones:sky.rig.active,paused:sky.state().held===true})
 const send=()=>{
  const v=values(),k=JSON.stringify(v)
  if(k!==old){old=k;signal({type:'state',values:v})}
 }
 const ready=()=>signal({type:'ready',values:values()})
 addEventListener('message',e=>{
  if(e.source!==window.parent||e.data?.channel!=='motion-arena')return
  const {type,id,value}=e.data
  if(type==='hello'){ready();return}
  if(type==='visible'){
   visible=!!e.data.visible;sky.pause(!visible);return
  }
  if(type==='set'&&id==='paused')sky.inspect(!!value)
  if(type==='set'&&id==='bones'){sky.rig.set(!!value);document.getElementById('rigMode').setAttribute('aria-pressed',String(!!value))}
  if(type==='trigger'&&id==='reset')sky.reset()
  if(type==='perform'&&allowed[actor]?.includes(id)){
   const bones=sky.rig.active
   sky.reset();sky.action(id)
   // The training controller buffers a cross and finisher on a triple tap.
   if(actor==='Mira'&&id==='jab'){sky.action(id);sky.action(id)}
   sky.rig.set(bones);document.getElementById('rigMode').setAttribute('aria-pressed',String(bones))
   document.getElementById('board').focus({preventScroll:true})
  }
  if(type==='focus'&&visible)document.getElementById('board').focus({preventScroll:true})
  send()
 })
 document.addEventListener('click',()=>queueMicrotask(send))
 window.addEventListener('keyup',send)
 document.addEventListener('keydown',()=>queueMicrotask(send))
 ready()
}

