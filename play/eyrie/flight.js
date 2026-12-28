import {launch,$,lerp,damp,clamp,V} from '../src/adventure.js'
import {createEyrie} from './world.js'
import {makeBraziers} from './braziers.js'
import {makeDragonSound} from './audio/dragon.js'
import {createMount} from './runtime.js'
import {makePyre} from './pyre.js'

const start=[-.86,.14]
const ease=x=>(x=clamp(x,0,1),x*x*(3-2*x))
const angle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const curve=(a,b,k,dt)=>a+angle(a,b)*(1-Math.exp(-k*dt))
const up=V(0,1,0)
function setup({A,model,arena,scene,renderer,camera,sound,notify,settings}){
 const fires=makeBraziers(Three,scene,arena)
 const root=model.scene
 root.traverse(o=>{if(o.isSkinnedMesh){
   o.frustumCulled=false;o.castShadow=true;o.receiveShadow=true
   o.material.map&&(o.material.map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy()))
 }})
 const m=createMount(model,A.gaits,arena,fires,sound,notify)
 const pyre=makePyre(scene,m,arena,fires,sound,notify)
 const aim=V(),goal=V(),eye=V(),offset=V(),ray=V(),turn=V()
 const meter=$('clock'),title=meter.querySelector('b'),detail=meter.querySelector('span')
 let distance=13,yaw=start[0],pitch=start[1],fov=35,dutch=0,airshow=0,behind=false
 let previous='',rise=0
 function frame(dt,instant,held,buttons,time){
   const pos=m.position,front=m.forward(),flying=m.air,launch=m.mode==='lifting',land=m.mode==='landing'
   const mode=settings.mode,chase=mode==='chase',user=held||settings.manual>0
   const flight=flying||launch||land
   const prev=airshow
   const glide=flight?(launch?ease((m.t/(m.name==='Launch'?5:1.5)-.32)*1.66):land?1-ease(m.t/1.7):1):0
   airshow=instant?glide:damp(airshow,glide,3.8,dt)
   // Start broadside with the entire wing arc readable. Follow forward steer
   // from above the tail. A manually placed camera always takes precedence.
   const moving=['TurnLeft','TurnRight','Walk','Gallop','PivotLeft','PivotRight'].includes(m.name)
   if(!held){
     if(moving||flight)behind=true
     else if(['Fire','Flare','Crown','Roar'].includes(m.name))behind=false
   }
   let tYaw=(behind||chase)?m.yaw+Math.PI:m.yaw+start[0]
   let tPitch=(behind||chase)?.324:start[1]
   let dist=14.42,vertical=2.22,lead=.72
   const tick=instant?8:dt
   if(m.name==='Fire'){
    const f=m.t*24,spread=ease((f-19)/30)*(1-ease((f-96)/25))
    const r=ease((f-31)/67)
    if(!chase){tYaw=m.yaw-.92+1.10*r;tPitch=.143+.089*spread}
    vertical+=.59*spread
    lead+=2.31*spread;dist+=6.46*spread
   }else if(m.name==='Crown'||m.name==='Flare'){
    const k=ease(m.t/.82)*ease((5-m.t)/.78)
    dist+=4.24*k;vertical+=1.46*k;tPitch+=.052*k
   }else if(m.name==='Roar'){dist+=2.48*ease(m.t/.69)*ease((2.625-m.t)/.73)}
   if(flight||airshow>.001){
    let d=m.name==='Launch'?ease(m.t/2.15):1
    dist=lerp(dist,17.12+2.82*clamp(m.speed/31,0,1),Math.max(d*airshow,d*.68))
    vertical=lerp(vertical,2.34,airshow)
    lead=lerp(lead,3.75,airshow)
    tPitch=lerp(tPitch,.222-m.pitch*.63,airshow)
    if(m.name==='Launch'&&!chase){
      tYaw=m.yaw-lerp(.96,Math.PI,ease((m.t-1.42)/3.69))
      tPitch=lerp(.05,.218,ease(m.t/5))
      vertical+=1.14*ease(m.t/1.5)*(1-ease((m.t-3.2)/1.8))
    }
   }
   if(user){
    tYaw=settings.heading;tPitch=settings.pitch
   }
   if(!held){
    yaw=curve(yaw,tYaw,user?17:flight?4.6:moving?3.1:3.6,tick)
    pitch=damp(pitch,tPitch,user?17:4.5,tick)
    dutch=damp(dutch,flying&&!user?m.bank*.163:0,4,tick)
    goal.copy(pos).addScaledVector(front,lead);goal.y+=vertical
    if(m.name==='Fire'&&!chase&&!user){
      const f=m.t*24,w=ease((f-18)/31)*(1-ease((f-92)/26))
      const bias=lerp(3.68,-2.92,ease((f-47)/35))
      goal.x+=Math.cos(m.yaw)*bias*w;goal.z-=Math.sin(m.yaw)*bias*w
    }
    if(flying)goal.y+=Math.sin(m.pitch)*2.25
    aim.lerp(goal,1-Math.exp(-tick*(flight?13:8)))
    const narrow=Math.min(1,Math.max(.34,camera.aspect/1.58))
    distance=damp(distance,(mode==='free'?dist*1.55:dist)/Math.pow(narrow,.77),5.43,tick)
    fov=damp(fov,35+airshow*(8+6*ease((m.speed-18)/15)),3,tick)
    if(!user){settings.heading=yaw;settings.pitch=pitch}
   }else{yaw=tYaw;pitch=tPitch}
   const length=distance*settings.zoom,flat=Math.cos(pitch)
   ray.set(flat*Math.sin(yaw),Math.sin(pitch),flat*Math.cos(yaw))
   eye.copy(aim).addScaledVector(ray,length)
   const gap=Math.min(arena.cameraDistance(aim,eye,.3),fires.cameraDistance(aim,eye,.34))
   camera.position.copy(aim).addScaledVector(ray,Math.max(1.22,gap))
   camera.position.y=Math.max(camera.position.y,arena.heightAt(camera.position.x,camera.position.z)+.38)
   camera.fov=fov;camera.updateProjectionMatrix()
   camera.up.copy(up);camera.lookAt(aim);camera.rotateZ(dutch)
   camera.updateMatrixWorld()
   arena.contacts(m.feet,pos,front)
   arena.update(time,camera,m.thorax)
   fires.update(dt,camera)
   pyre.update(dt,time,camera,settings.effects)
   sound.update(dt,{position:m.thorax,mouth:m.mouth,air:airshow,fire:m.aux.jet,glow:m.aux.glow,
     bellows:m.aux.heat,bank:m.bank,speed:flight?m.speed/35:m.velocity.length()/18})
   if(flying){
     const g=arena.gates[m.gate]
     turn.copy(m.home?V():g.center).sub(pos)
     const a=angle(m.yaw,Math.atan2(turn.x,turn.z))
     const arrow= Math.abs(a)<.15?'↑':a>0?'↖':'↗'
     title.textContent=m.home?'Returning':arrow+'  '+g.name
     detail.textContent=Math.round(turn.length())+' m'+(m.home?'':'   ·   '+m.passed+(m.passed===1?' gate':' gates'))
     meter.hidden=false
   }else{
     const n=fires.items.filter(v=>v.lit).length
     meter.hidden=launch||land||n===0
     if(n){title.textContent=n+' / 3';detail.textContent='beacons lit'}
   }
   if(previous!==m.mode){
     previous=m.mode
     buttons.Space.lastChild.nodeValue=flying?'Land':'Fly'
     buttons.Space.classList.toggle('active',m.home)
   }
 }
 const tick=(dt,time)=>pyre.step(dt,time)
 const change=mode=>{if(mode==='duel')behind=false}
 return {driver:m,fires,pyre,aim,tick,frame,change,
   hold(h){if(h){settings.heading=yaw;settings.pitch=pitch}},
   reset(){behind=false;airshow=0;pyre.reset()},
   state:()=>({mode:m.mode,home:m.home,gate:m.passed,lit:fires.items.filter(v=>v.lit).length,heading:m.yaw,bank:m.bank,
     air:m.air,mouth:m.mouth.toArray(),axis:m.axis.toArray(),...m.aux})}
}
import * as Three from 'three'
launch({start,far:4200,world:createEyrie,audio:makeDragonSound,setup,move:'Steer',sprint:'Boost',effects:'Embers',
 actions:[['J','Fire'],['K','Roar'],['L','Crown'],['I','Launch'],['O','Flare'],['Space','Space','Fly']],
 instructions:'Light the three braziers with one sweep of fire. Take off and thread five gates over the caldera. Press Space in flight to return and land, or press again to cancel.',
 legend:[['Walk / steer','W A D'],['Turn back','S'],['Climb / dive','W / S'],['Gallop / boost','Shift'],['Fly / land','Space'],['Fire / roar','J / K'],['Crown / flare','L / O'],['Long takeoff','I'],['Follow from behind','Q']]})

