import * as T from 'three'
import {launch,$,lerp,damp,clamp,V} from '../src/adventure.js'
import {createOssuary} from './world.js'
import {makeWardenSound} from './audio/warden.js'
import {makeEdge} from './edge.js'
import {createGuard} from './guard.js'
const start=[-Math.PI/3,.067]
const ease=x=>(x=clamp(x,0,1),x*x*(3-2*x))
const turn=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
function setup({model,A,scene,renderer,arena,camera,sound,settings,notify}){
 const actor=model.scene,aniso=Math.min(8,renderer.capabilities.getMaxAnisotropy())
 actor.traverse(o=>{
    if(!o.isMesh)return
    o.frustumCulled=false;o.castShadow=true;o.receiveShadow=true
    if(o.material.map)o.material.map.anisotropy=aniso
    if(o.material.normalMap)o.material.normalMap.anisotropy=Math.min(4,aniso)
 })
 const edge=makeEdge(T,scene,arena)
 const m=createGuard(model,A.gaits,arena,sound,notify)
 const {position:pos,tip,hilt,axis,sharp,feet}=m
 const look=V(),aim=V(),eye=V(),ray=V(),follow=V(),motion=V(),head=V(),lead=V()
 let yaw=start[0],pitch=start[1],dist=4.6,fov=36,hit=0,lock=0,impact=-9,effects=true
 const tick=(dt,t)=>{
   if(effects&&!settings.effects)edge.reset()
   effects=settings.effects
   const n=m.name,f=m.t*24
   if(n==='Toll'&&f>47.62&&f<48.1&&t-impact>.5)impact=t
   if(n==='Eclipse'&&f>46.43&&f<47&&t-impact>.5)impact=t
   if(settings.effects)edge.update(t,hilt,tip,{name:n,frame:f,axis,edgeNormal:sharp,swing:m.strike})
 }
 function frame(dt,snap,held,buttons,t){
   const a=m.name,f=m.t*24,manual=held||settings.manual>0,chase=settings.mode==='chase'
   const k=snap?8:dt
   const fwd=m.forward()
   // Keep the hilt, lead boot and sword in the same composition. Ease the
   // lens toward the impact, leaving a margin for the rising pommel.
   let az=m.yaw+start[0],elevation=.067,radius=4.85,height=1.112,advance=.31
   let field=36
   let xoff=0,bob=.18
   if(a==='Toll'){
     const spring=ease((f-2)/24)*(1-ease((f-44)/9))
     const plunge=ease((f-35)/15)*(1-ease((f-75)/23))
     const extract=ease((f-74)/14)*(1-ease((f-95)/20))
     az+=-.46*ease(f/49)+.42*ease((f-50)/62)
     elevation+=-.045*spring+.126*plunge
     radius+=1.6*spring-.08*plunge+.64*extract
     height+=.37*spring-.314*plunge+.18*extract
     advance+=.38*spring+.53*plunge
     bob=.49
   }else if(a==='Eclipse'){
     const draw=ease(f/21)*(1-ease((f-87)/32))
     const sweep=ease((f-32)/11)*(1-ease((f-56)/14))
     const arc=ease((f-61)/12)*(1-ease((f-90)/26))
     az+=draw*.48-.56*arc
     elevation+=sweep*.192+arc*.034
     radius+=.87*draw+.51*arc
     height+=.135*draw-.27*sweep+.26*arc
     advance+=.118*draw+.163*sweep
     xoff=.54*sweep
   }else if(a==='Requiem'){
     const charge=ease(f/13)*(1-ease((f-47)/19))
     const thrust=ease((f-52)/16)*(1-ease((f-94)/17))
     height+=.226*charge-.182*thrust
     advance+=-.14*charge+.626*thrust
     radius+=.966*charge+.16*thrust
     az-=.34*thrust
   }else if(a==='Ready'){height+=.13;radius+=.64}
   else if(a==='Run'||a==='Charge'||a.startsWith('Brake')){radius+=.51;advance+=.32;elevation+=.12}
   if(chase){
    az=m.yaw+Math.PI+.21
    elevation=.19+elevation*.567;radius+=.44
   }
   if(manual){az=settings.heading;elevation=settings.pitch}
   if(!held){
    yaw+=turn(yaw,az)*(1-Math.exp(-k*(manual?21:chase?5.7:5.05)))
    pitch=damp(pitch,elevation,manual?21:7.27,k)
    if(!manual){settings.heading=yaw;settings.pitch=pitch}
    const ratio=clamp(1.39/camera.aspect,1,1.89)
    dist=damp(dist,radius*Math.pow(ratio,.71)*(settings.mode==='free'?1.36:1),6.4,k)
    fov=damp(fov,field,7,k)
    head.setFromMatrixPosition(m.B.Head.matrixWorld)
    look.copy(pos).addScaledVector(fwd,advance)
    look.x+=xoff*fwd.z;look.z-=xoff*fwd.x
    look.y=height+bob*clamp(head.y-1.704,-.81,1.05)
    aim.lerp(look,1-Math.exp(-k*(m.strike?14:10)))
   }else{yaw=az;pitch=elevation}
   const l=dist*settings.zoom,flat=Math.cos(pitch)
   ray.set(flat*Math.sin(yaw),Math.sin(pitch),flat*Math.cos(yaw))
   eye.copy(aim).addScaledVector(ray,l)
   const span=arena.cameraDistance(aim,eye,.128)
   camera.position.copy(aim).addScaledVector(ray,Math.max(.42,span))
   const age=t-impact
   const shake=age>0&&age<.53&&settings.effects?(a==='Toll'?.078:.024)*Math.exp(-age*8.7):0
   follow.copy(aim)
   follow.x+=shake*Math.cos(71*age);follow.y+=shake*Math.sin(54*age)
   camera.fov=fov;camera.updateProjectionMatrix()
   camera.lookAt(follow);camera.updateMatrixWorld()
   edge.group.visible=settings.effects
   arena.contacts(feet,m.hips,fwd)
   arena.update(t,camera,aim)
   sound.update(dt,{position:pos,bladeTip:tip,hilt,forward:fwd,speed:Math.min(1,m.velocity.length()/4.2),action:a,frame:f})
 }
 return {driver:m,aim,edge,tick,frame,
   reset(){edge.reset();arena.reset();impact=-9},
   hold(h){if(h){settings.heading=yaw;settings.pitch=pitch}},
   state:()=>({blade:tip.toArray(),hilt:hilt.toArray(),placement:m.placement.toArray(),error:m.grip,pre:m.before,
      embedded:edge.embedded,skim:edge.skimming,queued:m.next})}
}
launch({start,world:createOssuary,far:650,audio:makeWardenSound,setup,
 move:'Move',sprint:'Run',effects:'Steel trails and impact',
 actions:[['J','Eclipse'],['K','Toll'],['L','Requiem'],['I','Ready','Ward'],['O','Approach','Step'],['Space','Dodge','Evade']],
 instructions:'Strike with the two-handed greatsword. Tap the next action during a move to queue it. Hold Shift and tap A or D to pivot. Freeze the plunge with Z and orbit the embedded blade.',
 legend:[['Advance / retreat','W / S'],['Sidestep / steer','A / D'],['Run','Shift W'],['Quarter turn','Shift A / D'],['Eclipse / Toll','J / K'],['Requiem / ward','L / I'],['Step / evade','O / Space'],['Follow from behind','Q']]})

