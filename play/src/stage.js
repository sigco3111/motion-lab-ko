import * as T from 'three'
import {shadowBlob} from './deck.js'
const v=(...a)=>new T.Vector3(...a)
const {clamp,lerp}=T.MathUtils
const opt={
 Altai:{r:2.51,h:.486,l:.56,span:2.15,unit:.24,yaw:-1.26},
 Caldera:{r:9.9,h:1.63,l:2.13,span:8,unit:.88,yaw:-1.29},
 Votive:{r:8.91,h:1.43,l:1.93,span:6.92,unit:.98,yaw:-1.26},
 Nocturne:{r:16.4,h:2.12,l:2.36,span:11.22,unit:.525,yaw:-.23},
 Widow:{r:13.7,h:2.23,l:2.1,span:9.95,unit:.48,yaw:-.91}
}
const exp=(rate,t)=>1-Math.exp(-rate*t)
export function fieldOfView(id,stage,scene,camera,driver){
 const cfg=opt[id]
 const aim=v(),goal=v(),eye=v()
 const foot=driver.legs.map(()=>shadowBlob(scene,cfg.unit,.78))
 const shade=shadowBlob(scene,cfg.span*.493,.4)
 let extra=0,elevation=0
 let duration=0
 function reset(){extra=0;elevation=0;duration=0;driver.reset(v(),cfg.yaw)}
 function render(dt,sync,mode,orbit,pitch,zoom,time,shake=0){
  const airborne=driver.action?.name==='Jump'||driver.action?.name==='Bound'
  const leap=airborne?Math.max(0,driver.lift):0
  const f=(driver.action?.studyTime||0)*24
  const rear=driver.action?.name==='Crescent'?T.MathUtils.smoothstep(f,22,59)*(1-T.MathUtils.smoothstep(f,96,119)):driver.action?.name==='Rear'?1:0
  const wide=mode==='free'
  const w=camera.aspect
  const side=Math.max(.01,Math.abs(Math.sin(orbit-driver.yaw)))
  const spread=cfg.span*(.47+.53*side)/(Math.min(2.6,w)*.561)
  const r=Math.max(cfg.r,spread)
  let target=Math.max(0,leap*.64)
  if(driver.action?.name==='Bellow')target=.28*T.MathUtils.smoothstep(f,53,72)*(1-T.MathUtils.smoothstep(f,86,105))
  if(id==='Widow')target=Math.max(target,.4*driver.lift)
  if(id==='Nocturne')target=Math.max(target,.41*driver.lift)
  if(rear)target=Math.max(target,(.949-.51*T.MathUtils.smoothstep(f,77,92))*rear)
  elevation=sync?target:lerp(elevation,target,exp(13,dt))
  goal.copy(driver.pos).addScaledVector(driver.vel,.079);goal.y=cfg.h+elevation
  const anticipated=airborne?Math.min(.31*cfg.r,leap*1.12+.085*cfg.r):2.02*rear
  extra=sync?anticipated:lerp(extra,anticipated,exp(anticipated>extra?9.5:4.27,dt))
  aim.lerp(goal,sync?1:exp(11,dt))
  let distance=Math.max(cfg.r*(.77+.226*rear),r*zoom)*(wide?1.61:1)+extra
  let phi=wide?Math.max(pitch,.36):pitch
  const len=distance*Math.cos(phi)
  eye.set(Math.sin(orbit)*len,Math.sin(phi)*distance,Math.cos(orbit)*len)
  camera.position.copy(aim).add(eye);camera.position.y=Math.max(camera.position.y,cfg.h*.27)
  camera.position.x+=Math.sin(132*time)*shake
  camera.position.y+=Math.cos(98*time)*shake
  camera.lookAt(aim);camera.updateMatrixWorld(true)
  stage.update(time,camera,aim)
  for(let i=0;i<foot.length;i++){
   let leg=driver.legs[i],p=leg.point
   const o=foot[i],y=Math.max(0,p.y)
   o.position.set(p.x,.004,p.z)
   o.rotation.order='YXZ';o.rotation.y=Math.atan2(leg.direction.x,leg.direction.z)
   o.material.opacity=.79*Math.exp(-(6/cfg.unit)*y)
   o.scale.set(.93,1.26,1)
  }
  shade.position.set(driver.pos.x,.003,driver.pos.z)
  shade.rotation.order='YXZ';shade.rotation.y=driver.yaw
  shade.material.opacity=.37*Math.exp(-Math.max(0,driver.lift)*5/cfg.h)
  shade.scale.set(.81,1.73,1)
 }
 return {reset,render}
}
export function windway(stage,camera,driver,timebox,notify){
 const center=v(),aim=v()
 const bounds=stage.bounds
 const from=stage.startZ,to=stage.finishZ
 let running=false,done=false,t=0,previous=from,best=0,updateAt=0
 let reached=0
 function reset(){
  driver.bounds={minX:bounds.minX+.73,maxX:bounds.maxX-.73,minZ:bounds.minZ+.71,maxZ:bounds.maxZ-.71}
  driver.reset()
  driver.pos.set(0,0,from);driver.yaw=0;driver.apply(driver.pose)
  running=done=false;t=updateAt=0;previous=from;reached=0
  timebox.hidden=false;display()
 }
 function display(){
  timebox.firstChild.textContent=Math.min(to-from,reached).toFixed(0)+' m'
  timebox.lastChild.textContent=t.toFixed(2)+' s'+(best?'   /   best '+best.toFixed(2):'')
 }
 function step(dt){
  const z=driver.pos.z
  reached=Math.max(0,z-from)
  if(!done){
   if(previous<=from&&z>from){running=true;t=dt*(z-from)/(z-previous)}
   else if(running)t+=dt
   if(z<from-.005){running=false;t=0}
   if(running&&z>=to){
    t-=dt*(z-to)/Math.max(.001,z-previous);done=true
    best=best?Math.min(best,t):t
    notify('90 m  ·  '+t.toFixed(2)+' s    /    R to run again');display()
   }
   if(updateAt<=0){display();updateAt=.045}
   updateAt-=dt
  }
  previous=z
 }
 function frame(dt,sync,mode,az,pitch,zoom,time){
  const w=camera.aspect,wide=mode==='free'
  const a0=driver.performance, f=a0?.frame||0
  const dive=a0?.name==='Dive'
  const airborne=dive?T.MathUtils.smoothstep(f,27,46)*(1-T.MathUtils.smoothstep(f,49,70)):0
  const roll=dive?T.MathUtils.smoothstep(f,50,68):a0?.phase==='out'?1-T.MathUtils.smoothstep(a0.t,0,a0.duration):0
  const dist=Math.max(4.57+1.49*airborne+.45*roll,(3.02+1.14*airborne+.9*roll)/w)*zoom*(wide?1.93:1)
  center.copy(driver.pos).addScaledVector(driver.vel.clone().clampLength(0,7.55),.093)
  center.y=.948+.56*airborne-.235*roll
  aim.lerp(center,sync?1:exp(11.6,dt))
  const a=wide?Math.max(.34,pitch):pitch
  const len=dist*Math.cos(a)
  const shift=mode==='chase'?(dive?T.MathUtils.smoothstep(f,0,44):roll):0
  const orbit=az+.94*shift
  camera.position.set(Math.sin(orbit)*len,dist*Math.sin(a),Math.cos(orbit)*len).add(aim)
  camera.lookAt(aim);camera.updateMatrixWorld()
  stage.update(time,camera,aim)
 }
 return {reset,frame,step,get elapsed(){return t},get distance(){return reached},get done(){return done}}
}
