'use strict'
// A bounded lookahead for dense costume rigs. The synchronous path remains
// authoritative for seeks, reversals, dropped frames and unsupported workers.
function MotionAhead(gltf,targets,clip){
  if(!targets||typeof Worker==='undefined'||Object.keys(targets).length!==1)return
  const motion=gltf.animations[0]
  const tracks=motion?.tracks.filter(t=>t.name.endsWith('.morphTargetInfluences'))
  if(tracks?.length!==1)return
  const track=tracks[0],size=track.getValueSize()
  if(size<94||size>256||clip.frames>500)return
  const n=clip.frames,limit=3
  const sample=track.createInterpolant(new Float64Array(size))
  const table=new Float64Array(size*n)
  for(let f=0;f<n;f++){
    const time=(clip.modelStart??0)+f/clip.fps*(clip.modelSpeed??1)
    table.set(sample.evaluate(Math.min(Math.fround(time),motion.duration)),f*size)
  }
  let worker=null,current=0,timer,closed=false
  const modules=[],available=new Map(),inFlight=new Set(),free=[]
  // Reserve at most three future slots. Reuse the typed buffers by direct
  // transfer to avoid allocating per-frame copies or retaining whole takes.
  let bytes=(navigator.deviceMemory>=6?96:55)*1048576
  function dispose(){
    closed=true
    clearTimeout(timer)
    worker?.terminate()
    worker=null
    modules.length=free.length=0
    available.clear();inFlight.clear()
  }
  function queue(){
    if(!worker)return
    for(const [frame,slots] of available){
      if((frame-current+n)%n<=limit)continue
      available.delete(frame)
      free.push(slots)
    }
    for(let j=1;j<=limit&&inFlight.size+available.size<limit;j++){
      const frame=(current+j)%n
      if(inFlight.has(frame)||available.has(frame))continue
      const slots=free.pop()??[]
      inFlight.add(frame)
      worker.postMessage({frame,slots},slots.map(a=>a.buffer))
    }
  }
  function start(){
    if(!modules.length)return
    // Let the initial pose reach the screen before copying any channels.
    timer=setTimeout(()=>{
      if(closed)return
      try{
        worker=new Worker('ahead.js')
        worker.onerror=e=>{e.preventDefault();dispose()}
        worker.onmessage=({data})=>{
          if(closed)return
          const {frame,slots}=data
          inFlight.delete(frame)
          available.set(frame,slots)
          queue()
        }
        worker.postMessage({modules,table,size})
        modules.length=0
        queue()
      }catch{dispose()}
    },50)
  }
  function register(base,deltas){
    if(size!==deltas.length)return
    const needed=deltas.reduce((n,d)=>n+(d?.delta.byteLength??0)+(d?.idx?.byteLength??0),base.byteLength*(1+limit))
    if(needed>bytes)return
    bytes-=needed
    const channel=modules.push({base,deltas})-1
    return (frame,actual)=>{
      if(closed||!Number.isInteger(frame)||frame<0||frame>=n)return
      if(frame!==current){
        current=frame
        queue()
      }
      const value=available.get(frame)?.[channel]
      if(!value)return
      // Keep the actual AnimationMixer weights as the authority, including
      // cases where rounding or a nonstandard time mapping differs.
      for(let i=0;i<size;i++)if(actual[i]!==table[frame*size+i])return
      return value
    }
  }
  return {register,start,dispose}
}
if(typeof window==='undefined'){
  importScripts('deform.js')
  let state
  self.onmessage=({data})=>{
    if(data.modules){state=data;return}
    const {modules,table,size}=state
    const {frame,slots}=data
    const weights=table.subarray(frame*size,(frame+1)*size)
    for(const [i,bank] of modules.entries()){
      slots[i]??=new Float32Array(bank.base.length)
      MotionShape.sum(slots[i],bank.base,bank.deltas,weights)
    }
    self.postMessage({frame,slots},slots.map(view=>view.buffer))
  }
}
