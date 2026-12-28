import * as T from 'three'
import drive from './fire.json'
import {makePyre} from './pyre.js'
// This is the exact same fire simulation as the game. The flame integrates
// the 96 Hz nozzle track exported by the solver, even when time is scrubbed.
export function createStudyPyre(scene,root,materials=[]){
 const source=new T.Vector3(),axis=new T.Vector3(),thorax=new T.Vector3(),head=new T.Vector3()
 const B=Object.fromEntries(['Chest','Throat','Head','Jaw'].map(k=>[k,root.getObjectByName(k)]))
 const meshes=materials.filter(m=>m?.isMesh)
 const restore=[]
 for(const mesh of meshes){
   const mat=mesh.userData?.__ml?.studio||mesh.material
   if(mat)restore.push([mat,mat.onBeforeCompile,mat.customProgramCacheKey])
 }
 const m={B,meshes,thorax,mouth:source,axis,head,position:new T.Vector3(),film:true,spot:new T.Vector3(),ash:new T.Vector3(),aux:{},name:'Fire',t:0}
 m.arc=Array.from({length:28},(_,i)=>{
   const x=50+Math.round(40*i/27)
   return {p:new T.Vector3().fromArray(drive.trace[4*x]).applyMatrix4(root.matrixWorld),t:x<64?(x-49)/1.67+54:x-1}
 })
 const empty={items:[]}
 const fx=makePyre(scene,m,{raycast:(o,a,limit)=>limit},empty,null,()=>{})
 const tmp=new T.Vector3()
 function place(t){
   const f=Math.max(0,Math.min(480,t*96)),i=Math.min(479,Math.floor(f)),k=f-i
   const scalar=p=>T.MathUtils.lerp(p[i],p[i+1],k)
   const vec=(v,a)=>v.fromArray(a[i]).lerp(tmp.fromArray(a[i+1]),k)
   vec(source,drive.nozzle).applyMatrix4(root.matrixWorld)
   vec(axis,drive.axis).normalize().transformDirection(root.matrixWorld)
   source.addScaledVector(axis,.069)
   m.position.setFromMatrixPosition(root.matrixWorld)
   m.aux.glow=scalar(drive.glow);m.aux.jet=scalar(drive.flame);m.aux.heat=scalar(drive.bellows)
   vec(m.spot,drive.target).applyMatrix4(root.matrixWorld)
   // Heat races both ways along the floor after the first jet impact.
   let r=T.MathUtils.clamp((t*24-54.)*1.67+49.,49.,64.)
   if(t*24>63.)r=t*24+1.
   const b=Math.min(479,Math.floor(r*4)),f0=r*4-b
   m.ash.fromArray(drive.trace[b]).lerp(tmp.fromArray(drive.trace[b+1]),f0).applyMatrix4(root.matrixWorld)
   m.t=t
 }
 let current=-1
 function update(seconds,visible,camera){
   if(!camera)throw Error('Pyre needs an active camera')
   fx.group.visible=fx.maw.visible=fx.strike.visible=visible
   if(!visible){fx.warmth.value=0;return}
   const end=Math.round(Math.min(5,Math.max(0,seconds))*192)
   if(current>end||current<0){fx.reset();current=Math.min(335,end)-1}
   while(current<end){const t=++current/192;place(t);fx.step(1/192,t)}
   place(seconds)
   B.Chest.getWorldPosition(thorax);B.Head.getWorldPosition(head)
   fx.update(0,seconds,camera,true)
 }
 function dispose(){
   fx.dispose()
   for(const [mat,compile,cache] of restore){mat.onBeforeCompile=compile;mat.customProgramCacheKey=cache;mat.needsUpdate=true}
 }
 return {update,dispose,fx}
}
