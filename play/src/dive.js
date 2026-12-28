import {Vector3,Quaternion} from 'three'
import {Pose,face,angle} from './motion.js'
import {signature} from '../audio/signatures.js'

const up=new Vector3(0,1,0),pi=Math.PI
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x))
const flat=p=>new Vector3(p.x,0,p.z)
const turn=(p,a)=>flat(p).applyAxisAngle(up,a)
const lerp=(a,b,t)=>a+(b-a)*t
const ease=v=>{v=clamp(v);return v*v*(3-2*v)}
const entry=6/54,exit=45/54

// The Windway is a measured 90 m lane. Dive carries actual forward travel.
// Align the sprint cycle first, then let each action's own root drive it.
export function makeDive(d,corners,notify){
 const tp=()=>new Pose(d.bones.length,d.morphCount)
 const raw=tp(),p0=tp(),blend=tp(),last=new Vector3()
 let state=null,want=false,queued=null
 function reset(){state=null;d.performance=null;want=false;queued=null}
 function pick(key){
  if(key!=='Dive'&&!state&&!want)return false
  if(!state&&!want)want=true
  else if(queued!==key){queued=key;notify('Next · '+(key==='Dive'?'Dive':key))}
  return true
 }
 function release(){
  d.action=d.buffer=d.dash=d.settle=null;d.attackWeight=d.recovery=d.stanceBias=d.slide=d.twist=d.turn=d.stopping=0
  for(const l of d.legs){
   l.planted=false;l.w=l.free=l.after=l.cooldown=l.previousDrift=0
   l.shift=l.heelLock=null;d.anchor(l.s+'Ball',l.previous)
  }
 }
 function start(name){
  const a=state
  a.clip=name;a.t=0;a.duration=d.clips[name].duration;a.frame=0
  a.phase=name==='Dive'?'play':name==='RunDive'?'in':'out'
  a.name=name;a.cue=0;a.weight=1
  if(name==='RunDive'||name==='Dive'&&a.entering){
   a.lead.copy(d.pose)
   a.entering=false
  }
  d.sample(p0,name,0)
  a.origin.copy(d.pos).add(turn(d.pose.r,d.yaw)).sub(turn(p0.r,a.yaw))
  a.ref.copy(d.pos)
  d.performance=a
  release()
 }
 function cue(a,orbit){
  const voiced=signature(d,a,orbit)
  if(a.name!=='Dive')return
  const markers=[[3,0],[9,1],[14,0],[19,1],[24,0],[29,1],[35,0],[41,1],[49,3],[63,2],[71,4],[81,1],[91,3]]
  while(a.cue<markers.length&&a.frame>=markers[a.cue][0]){
   const code=markers[a.cue++][1]
   if(voiced&&code!==2)continue
   if(code<2)d.events.sound.step(.37,code?'right':'left')
   if(code===2)d.events.land(d.anchor('RightWrist'),.65)
   if(code===3)d.events.sound.swing('spin',.74)
   if(code===4)d.events.sound.step(.38,'left')
  }
 }
 function finish(run){
  const a=state
  const name=run?'Run':'Idle'
  const phase=run?exit:0
  d.sample(raw,name,0,run?phase:null)
  d.pos.add(turn(d.pose.r,d.yaw)).sub(turn(raw.r,d.yaw))
  d.pose.copy(raw);d.apply(raw)
  release()
  d.started=run;d.lastName=name;d.phase=run?(phase+.5)%1:.75
  d.vel.copy(a.dir).multiplyScalar(run?d.steps.Run.speed:0)
  d.weight=+run;d.cadence=run?1/d.clips.Run.duration:0
  if(!run)d.idleEpoch=d.time
  d.prevTravel.copy(a.dir)
  for(const k in d.gaitMix)d.gaitMix[k]=+(k==='Run'&&run)
  d.events.move(null);state=d.performance=null
  corners.reset()
  if(queued){const k=queued;queued=null;if(k==='Dive')want=true;else d.trigger(k)}
 }
 function step(dt,orbit,lock,has,target,pad,visible,input,running){
  if(!state){
   if(!want||d.action||d.dash)return false
   want=false
   const sign=Math.abs(input.z)>.4?Math.sign(input.z):Math.cos(d.yaw)<-.44?-1:1
   const room=sign>0?d.bounds.maxZ-d.pos.z:d.pos.z-d.bounds.minZ
   if(room<29.5){
    notify('Dive needs 30 m of clear runway');return false
   }
   const a=sign>0?0:pi
   state={phase:'run',yaw:a,dir:face(a),origin:new Vector3(),ref:new Vector3(),lead:tp(),entering:true,t:0}
   d.events.move('Dive')
  }
  const a=state
  if(a.phase==='run'){
   // Wait until our loaded leg is in phase. Never stun a moving actor.
   const ph=d.clips.RunDive?entry:.115
   const actual=(d.phase+.5)%1
   const wait=(1+ph-actual)%1*d.clips.Run.duration
   const pre=d.gaitMix.Run>.994&&Math.abs(angle(a.yaw-d.yaw))<.015
   if(!pre||wait>dt){
    corners.step(dt,a.dir,true,false,false,target,pad)
    if((a.dir.z>0?d.bounds.maxZ-d.pos.z:d.pos.z-d.bounds.minZ)<24.9){
     state=null;queued=null;d.events.move(null);notify('More run-up needed')
    }
    return true
   }
   if(wait>1e-7){corners.step(wait,a.dir,true,false,false,target,pad);dt-=wait}
   d.yaw=a.yaw
   start(d.clips.RunDive?'RunDive':'Dive')
  }
  for(let i=0;i<3&&dt>1e-9&&state;i++){
   const s=Math.min(dt,a.duration-a.t)
   a.t+=s;dt-=s;d.time+=s
   last.copy(d.pos)
   a.frame=24*a.t
   d.sample(d.pose,a.clip,a.t)
   d.pos.copy(a.origin).add(turn(d.pose.r,a.yaw))
   d.pose.r.x=d.pose.r.z=0
   const soft=a.clip==='RunDive'?.06:a.clip==='Dive'&&!d.clips.RunDive?.165:0
   if(a.t<soft){
    const k=ease(a.t/soft)
    blend.copy(a.lead).blend(d.pose,k)
    const start=a.ref.clone().addScaledVector(a.dir,d.steps.Run.speed*a.t)
    const finish=d.pos.clone().sub(turn(blend.r,a.yaw))
    d.pos.copy(start).lerp(finish,k)
    d.pose.copy(blend)
   }
   d.yaw=a.yaw;d.apply(d.pose)
   if(s>1e-7)d.vel.subVectors(d.pos,last).divideScalar(s)
   cue(a,orbit)
   if(a.t<a.duration-1e-8)break
   if(a.clip==='RunDive')start('Dive')
   else if(a.clip==='Dive'){
    const moving=queued==='Dive'||input.dot(a.dir)>.3
    start(moving?'RiseRun':'RiseIdle')
   }else finish(a.clip==='RiseRun')
  }
  return true
 }
 return {pick,step,reset,get active(){return !!state},get waiting(){return want},get queued(){return queued}}
}
