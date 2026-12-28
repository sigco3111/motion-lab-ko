import {Vector3 as Vec, Quaternion} from 'three'
import {Pose,angle} from './motion.js'
import {fitProp,propLayouts} from './props.js'
import {signature} from '../audio/signatures.js'

const pi=Math.PI,up=new Vec(0,1,0),zero=new Vec(),forward=new Vec(0,0,1)
const clamp=v=>Math.max(0,Math.min(1,v))
const ease=v=>{let t=clamp(v);return t*t*(3-2*t)}
const flat=v=>new Vec(v.x,0,v.z)
const rot=(v,a)=>flat(v).applyAxisAngle(up,a)
const yaw=a=>new Quaternion().setFromAxisAngle(up,a)
// Entry and exit work on fully skinned poses at either end. Inside the
// performance, keep the authored clip clock, contact path and yaw intact.
const catalogue=[
 ['Lotus','U',0,[[29,'step'],[42,'plant'],[54,'spin'],[78,'spin'],[94,'land']]],
 ['Twist','I',-.50614548,[[26,'step'],[36,'step'],[43,'flash'],[52,'spin'],[66,'land'],[70,'step']]],
 ['Vault','O',propLayouts.Vault.view,[[10,'step'],[21,'step'],[29,'plant'],[44,'flash'],[73,'land']]],
 ['Bank','P',propLayouts.Bank.view,[[26,'step'],[35,'step'],[43,'plant'],[51,'land'],[57,'spin'],[78,'land']]],
 ['Seal','Y',0,[[28,'step'],[52,'plant'],[79,'flash']]],['Dawn','B',-1.012290966,[[20,'step'],[34,'spin'],[61,'flash'],[85.5,'land']]],['Storm','N',-.50614548,[]],
 ['Slip','I',-38*pi/180,[[25,'step'],[36,'flash'],[71,'flash'],[88,'flash']]],
 ['Anvil','I',-42*pi/180,[[14,'step'],[27,'flash'],[57,'land']]],
 ['Cyclone','I',-43*pi/180,[[24.25,'spin'],[61,'flash'],[71,'spin'],[75,'land']]],
 ['Dive','U',-pi/2,[]]
]
export function forms(driver,course){
 return catalogue.filter(([k])=>driver.clips?.[k]&&course===(k==='Dive'))
}
export function makeAcrobat(d,list,notify){
 const moves=Object.fromEntries(list.map(([name,key,view,sfx])=>[name,{name,key,view,sfx}]))
 const pose=()=>new Pose(d.bones.length,d.morphCount)
 const scratch=pose(),temp=pose()
 let current=null,next=null,queue=null
 function reset(){current=next=queue=d.performance=null}
 function pick(name,orbit){
  const ready=moves[name]
  if(!ready&&!current&&!next)return false
  if(current||next){
   queue=name
   notify('Next · '+(ready?name:({jab:'Jab',kick:'Kick',spin:'Spin',dodge:'Dash'})[name]))
  }else next=name
  return true
 }
 function feet(){
  return d.legs.map(l=>{
   const ball=d.anchor(l.s+'Ball')
   return {p:flat(ball),y:d.floorY(l,ball),q:l.foot.getWorldQuaternion(new Quaternion())}
  })
 }
 function snapshot(){
  const p=pose().copy(d.pose)
  for(let i=0;i<d.bones.length;i++)p.q[i].copy(d.bones[i].quaternion)
  return {p,pos:d.pos.clone(),yaw:d.yaw,feet:feet()}
 }
 function write(f){
  d.pos.copy(f.pos);d.yaw=f.yaw;d.apply(d.pose.copy(f.p))
 }
 function layout(name,orbit){
  const aim=orbit-moves[name].view
  const c=d.clips[name]
  d.sample(scratch,name,0)
  const start=d.pos.clone().add(rot(d.pose.r,d.yaw))
  if(propLayouts[name])return fitProp(name,start,aim,4.63)
  const initial=scratch.r.clone(),offsets=[]
  for(let i=0;i<=40;i++){
   d.sample(scratch,name,c.duration*i/40)
   offsets.push(flat(scratch.r).sub(flat(initial)))
  }
  let score=Infinity,best
  for(let i=-40;i<=40;i++){
   const a=aim+pi*i/40
   let margin=0
   for(const r of offsets)margin=Math.max(margin,start.clone().add(rot(r,a)).length()-4.53)
   const cost=margin*35+Math.abs(i)*.025+.045*Math.abs(angle(a-d.yaw))
   if(cost<score){score=cost;best={origin:start.clone().sub(rot(initial,a)),yaw:a}}
   if(i===0&&margin<1e-5&&Math.abs(angle(a-d.yaw))<1.4)break
  }
  return best
 }
 function take(a,f){
  const p=d.sample(d.pose,a.name,f/24)
  d.yaw=a.yaw;d.pos.copy(a.origin).add(rot(p.r,a.yaw))
  p.r.x=p.r.z=0;d.apply(p)
 }
 function plan(a,to,duration,enter){
  const from=snapshot()
  to()
  const dest=snapshot()
  write(from)
  const travel=dest.feet.map((e,i)=>e.p.distanceTo(from.feet[i].p))
  // Stepping into a turn, release the outside boot first. Restore the
  // support heel before swinging the second foot. Short shuffles overlap.
  const diff=angle(dest.yaw-from.yaw)
  const first=Math.abs(diff)>.55?+(diff<0):+(travel[1]+.2*(from.feet[1].y||0)>travel[0])
  const period=Math.max(duration,.32+Math.abs(diff)*.109,.31+Math.max(...travel)*.36)
  a.link={from,dest,first,travel,diff,period,t:0,enter}
  return period
 }
 function transition(b,t){
  const {from,dest,diff,travel}=b
  const u=clamp(t/b.period),k=ease(u)
  d.yaw=from.yaw+k*diff
  const a=rot(from.p.r,from.yaw).add(from.pos),z=rot(dest.p.r,dest.yaw).add(dest.pos)
  d.pos.copy(from.pos).lerp(dest.pos,k)
  d.pose.copy(from.p).blend(dest.p,k)
  const flatRoot=rot(a.lerp(z,k).sub(d.pos),-d.yaw)
  d.pose.r.x=flatRoot.x;d.pose.r.z=flatRoot.z
  d.pose.r.y-=(.023+.025*clamp(Math.max(...travel)))*Math.sin(pi*u)**2
  d.apply(d.pose)
  for(let i=0;i<2;i++){
   const l=d.legs[i],A=from.feet[i],Z=dest.feet[i]
   const p=clamp((u-(i===b.first?0:.448))/.552)
   const weight=ease(p),high=Math.sin(pi*p)**2
   const floor=A.y*(1-weight)+Z.y*weight+(.022+.121*clamp(travel[i]*1.8))*high
   const step=A.p.clone().lerp(Z.p,weight)
   const arc=rot(new Vec(i===0?1: -1,0,0),d.yaw)
   step.addScaledVector(arc,high*Math.min(.094,travel[i]*.19))
   // Keep both foot orientations in world space while the pelvis turns.
   l.foot.quaternion.copy(l.lower.getWorldQuaternion(new Quaternion()).invert()
       .multiply(A.q.clone().slerp(Z.q,weight)))
   l.foot.updateMatrixWorld(true)
   const ball=d.anchor(l.s+'Ball'),delta=step.sub(flat(ball))
   delta.y=floor-d.floorY(l,ball)
   if(delta.lengthSq()>.0000000001)d.solveLeg(l,delta)
  }
  if(u===1)write(dest)
  return k
 }
 function clearGait(){
  d.action=d.dash=d.buffer=d.settle=null
  d.vel.setScalar(0);d.turn=d.twist=d.weight=d.cadence=d.stanceBias=d.stopping=d.recovery=d.attackWeight=d.slide=0
  d.started=false
  for(const l of d.legs){
   l.planted=false;l.w=l.free=l.after=l.cooldown=l.previousDrift=0
   l.shift=l.heelLock=null;d.anchor(l.s+'Ball',l.previous)
  }
  for(const n in d.gaitMix)d.gaitMix[n]=0
 }
 function start(name,orbit){
  const setup=layout(name,orbit),clip=d.clips[name]
  const a=current=d.performance={name,...setup,frame:0,weight:0,cue:0,phase:'in',duration:clip.duration,t:0}
  next=null
  clearGait()
  plan(a,()=>take(a,0),.5,true)
  d.events.move(name)
 }
 function finish(a,orbit,lookAt){
  a.phase='out'
  if(queue&&moves[queue]){
   // A queued performance flows straight through a single change of support.
   // Keep the old and new transforms separately to avoid rotating the stage.
   const name=queue
   queue=null
   const follow={name,...layout(name,orbit),frame:0,weight:0,cue:0,phase:'in',duration:d.clips[name].duration,t:0}
   a.pending=follow
   plan(a,()=>take(follow,0),.55,false)
   return
  }
  const hold=.54
  d.sample(temp,'Idle',(d.time+hold)%d.clips.Idle.duration)
  const dir=forward.clone().applyQuaternion(temp.q[0].clone().invert()).applyQuaternion(d.pose.q[0])
  let nextYaw=a.yaw+Math.atan2(dir.x,dir.z)
  if(lookAt&&flat(lookAt).distanceTo(d.pos)>.96){
   const targetYaw=Math.atan2(lookAt.x-d.pos.x,lookAt.z-d.pos.z)
   nextYaw+=angle(targetYaw-nextYaw)
  }
  plan(a,()=>{
   d.yaw=nextYaw
   d.pose.copy(temp)
   d.pos.sub(rot(temp.r,d.yaw)).clampLength(0,4.63);d.apply(d.pose)
  },hold,false)
 }
 function cue(a,orbit){
  const voiced=signature(d,a,orbit)
  const hits=moves[a.name].sfx
  while(a.cue<hits.length&&a.frame>=hits[a.cue][0]){
   const type=hits[a.cue++][1],s=d.events.sound
   if(voiced&&type!=='land')continue
   if(type==='step')s.step(.46,'left')
   if(type==='plant')s.step(.58,'right')
   if(type==='land'){
    if(!voiced)s.step(.88,'right')
    const foot=d.anchor('RightBall')
    d.events.land(foot,.76)
   }
   if(type==='flash'||type==='spin')s.swing('spin',type==='flash'?.95:.55)
  }
 }
 function step(dt,orbit,lock,has,target,pad,visible){
  if(!current){
   if(!next)return false
   if(d.action||d.dash||d.settle||d.vel.length()>.035||d.weight>.05){
    d.step(dt,zero,false,lock,has,target,pad);return true
   }
   start(next,orbit)
  }
  let a=current
  d.time+=dt
  let elapsed=dt
  for(let i=0;i<3&&elapsed>1e-9;i++){
   if(a.phase==='play'){
    let use=Math.min(elapsed,a.duration-a.t)
    a.t+=use;elapsed-=use
    a.frame=a.t*24;take(a,a.frame);cue(a,orbit)
    if(a.t>=a.duration-1e-8)finish(a,orbit,lock&&visible?target:null)
   }else{
    const b=a.link,use=Math.min(elapsed,b.period-b.t)
    b.t+=use;elapsed-=use
    const strength=transition(b,b.t)
    if(a.pending){
     const u=b.t/b.period
     a.weight=1-ease(2*u);a.pending.weight=ease(2*u-1)
     if(u>=.5&&d.performance===a){
      d.performance=a.pending;d.events.move(a.pending.name)
     }
    }else a.weight=b.enter?strength:1-strength
    if(d.performance?.name==='Dawn')signature(d,d.performance,orbit)
    if(b.t>=b.period-1e-8){
     if(a.pending){a=current=d.performance=a.pending;a.phase='play';a.weight=1}
     else if(b.enter){a.phase='play';a.weight=1;a.link=null}
     else{
      d.performance=current=null;clearGait();d.events.move(null)
      if(queue){const n=queue;queue=null;if(moves[n])next=n;else d.trigger(n)}
      break
     }
    }
   }
  }
  return true
 }
 return {pick,reset,step,get active(){return !!current},get waiting(){return next},get queued(){return queue}}
}

