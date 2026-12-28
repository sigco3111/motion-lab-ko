
import {Vector3 as V,Quaternion as Q} from 'three'
import {angle,face,Pose} from './motion.js'

const up=new V(0,1,0),pi=Math.PI
const flat=p=>new V(p.x,0,p.z)
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const ease=x=>clamp(x)**2*(3-2*clamp(x))
const mix=(a,b,w)=>a+(b-a)*w
const heading=p=>Math.atan2(p.x,p.z)
const turn=y=>new Q().setFromAxisAngle(up,y)
const rot=(p,y)=>p.clone().applyAxisAngle(up,y)
const yaw=(a,b,w)=>angle(a+w*angle(b-a))
const rate=(dt,k)=>1-Math.exp(-dt*k)
function applyWorld(b,q){
 const p=b.parent.getWorldQuaternion(new Q())
 b.quaternion.premultiply(p.clone().invert().multiply(q).multiply(p))
 b.updateMatrixWorld(true)
}
function cloneSole(b){
 return {p:b.p.clone(),h:b.h,q:b.q.clone(),toe:b.toe.clone()}
}
function between(a,b,u){
 return {p:a.p.clone().lerp(b.p,u),h:mix(a.h,b.h,u),q:a.q.clone().slerp(b.q,u),toe:a.toe.clone().slerp(b.toe,u)}
}
function damp(s,key,dst,k,dt){
 const slope=key+'Speed',v=s[slope]||0,x=s[key]-dst
 const t=Math.exp(-k*dt),m=v+k*x
 s[slope]=t*(v-m*k*dt)
 return s[key]=dst+t*(x+m*dt)
}

// Keep the input, collision and animation clocks in Driver. The corner layer
// controls only the visible pose between the last step and the next clean stride.
export function createCornering(d){
 const copy=()=>new Pose(d.bones.length,d.morphCount)
 const base=copy(),source=copy(),save=copy()
 const leg=d.legs.map((l,i)=>({l,i,toe:d.byName[l.s+'ToeBase'],
  ball:d.anchors[l.s+'Ball'].local,tip:d.anchors[l.s+'ToeTip'].local,heel:d.anchors[l.s+'Heel'].local,
  outer:d.anchors[l.s+'SmallToe'].local,inner:d.anchors[l.s+'BigToe'].local}))
 const pose=target=>{
  target.copy(d.pose)
  for(let j=0;j<d.bones.length;j++)target.q[j].copy(d.bones[j].quaternion)
  return target
 }
 function read({l,toe}){
  const p=d.anchor(l.s+'Ball')
  return {p:flat(p),h:d.floorY(l,p),q:l.foot.getWorldQuaternion(new Q()),toe:toe.quaternion.clone()}
 }
 function offsets(clip,phase){
  const p=copy();d.sample(p,clip,0,phase);d.apply(p)
  return leg.map(g=>{
   const b=read(g)
   b.p.sub(d.pos).applyAxisAngle(up,-d.yaw)
   b.q.premultiply(turn(-d.yaw))
   b.h=0
   return b
  })
 }
 pose(save)
 const home=offsets('Idle',null)
 const sole=[offsets('Run',.12)[0],offsets('Run',.62)[1]]
 d.apply(save)
 const sprint=d.steps.Run.speed
 let s=null,last=-1,rotation=0
 function reset(){s=null;last=-1;rotation=0}
 function start(y,speed,arc){
  const boots=leg.map(g=>{
   const a=read(g),down=a.h<.004||a.h<.018&&(g.l.planted||g.l.w>.52)
   a.h=Math.max(a.h,0)
   return {...a,down,age:.2,free:.3,sound:g.l.cooldown,shift:null,release:0}
  })
  return {body:y,lead:0,speed,arc,boots,load:0,bank:new V(),lift:d.root.position.y,
   pivot:speed<.2,turnStep:speed<1.86&&Math.abs(arc)>1.07,
   quiet:0,t:0,hip:new V(),first:true,over:0}
 }
 function swing(b,length,height){
  b.shift={from:cloneSole(b),length,height,time:0}
  b.press=null
  b.down=false;b.free=0;b.age=0
 }
 function ground(b,step){
  b.down=true;b.age=0;b.h=0;b.shift=null
  if(step&&b.sound<=0&&b.free>.074){
   const k=clamp(.23+.74*d.vel.length()/sprint)
   d.events.sound.step(k,step.l.s.toLowerCase());b.sound=.18
   d.events.footstep?.(b.p,face(s.body),k)
  }
 }
 function avoid(targets,dt){
  // Project both shoe axes onto the pelvis across the step. Allow the boots
  // to overlap in profile if there is room in depth. Only the free boot moves.
  const side=face(s.body+pi/2),forward=face(s.body)
  const axis=targets.map((b,i)=>{
   const g=leg[i],a=b.toe
   const center=g.ball.clone().applyQuaternion(a).add(g.toe.position)
   const heel=g.heel.clone().sub(center).applyQuaternion(b.q).add(b.p)
   const place=p=>p.clone().sub(g.ball).applyQuaternion(a).applyQuaternion(b.q).add(b.p)
   return [heel,place(g.tip),place(g.outer),place(g.inner),b.p]
  })
  const [l,r]=axis
  const low=(pair,n)=>Math.min(...pair.map(p=>p.dot(n)))
  const high=(pair,n)=>Math.max(...pair.map(p=>p.dot(n)))
  const depth=Math.max(0,low(l,forward)-high(r,forward),low(r,forward)-high(l,forward))
  const gap=low(l,side)-high(r,side)
  const overlap=ease((.3-depth)/.26)*ease((.26-Math.abs(targets[0].h-targets[1].h))/.17)
  const needs=clamp(.093-gap,0,.495)*overlap
  let total=0
  const freedom=s.boots.map(b=>{
   const free=b.release||b.down&&b.age>0?0:ease(b.free/.083)
   total+=free
   return free
  })
  for(let i=0;i<2;i++){
   const b=s.boots[i],target=targets[i]
   if(!freedom[i]){b.bias=0;continue}
   const weight=freedom[i]/Math.max(1,total)
   const length=needs*weight
   const old=b.bias||0
   const move=b.bias=b.down?old:clamp(length,old-3.1*dt,old+4.4*dt)
   target.p.addScaledVector(side,i?-move:move)
  }
 }
 function foot(g,b){
  const {l,toe}=g
  // Peel the heel while the other leg steps around. The toe pad stays
  // parallel to the boards even as the ankle turns above it.
  const boot=b.q.clone(),fore=boot.clone().multiply(b.toe)
  const mate=s.boots[1-g.i].shift
  if(b.down&&mate?.mark&&b.release===0){
   const center=g.ball.clone().applyQuaternion(b.toe).add(toe.position)
   const forward=center.sub(g.heel).applyQuaternion(boot)
   const side=up.clone().cross(forward).normalize()
   const rise=.21*Math.sin(pi*mate.time/mate.length)**2
   boot.premultiply(new Q().setFromAxisAngle(side,rise))
  }
  l.foot.quaternion.copy(l.lower.getWorldQuaternion(new Q()).invert().multiply(boot))
  toe.quaternion.copy(boot.invert().multiply(fore))
  l.foot.updateMatrixWorld(true)
  const ball=d.anchor(l.s+'Ball')
  if(b.down&&!b.release){
   const feet=['Heel','Ball','BigToe','SmallToe','ToeTip'].map(name=>d.anchor(l.s+name))
   let k=feet.reduce((a,p,j)=>p.y<feet[a].y?j:a,1)
   if(b.press&&feet[b.press.k].y<feet[k].y+.003)k=b.press.k
   const delta=flat(feet[k]).sub(flat(ball))
   if(!b.press||b.press.k!==k)b.press={k,at:b.p.clone().add(delta)}
   else b.p.copy(b.press.at).sub(delta)
  }
  const p=b.p.clone().sub(ball)
  p.y=b.h-d.floorY(l,ball)
  const hip=l.upper.getWorldPosition(new V()),knee=l.lower.getWorldPosition(new V()),ankle=l.foot.getWorldPosition(new V())
  const a=hip.distanceTo(knee),c=ankle.distanceTo(knee)
  const delta=hip.sub(ankle).sub(p)
  const reach=(a+c)**2-.007
  const excess=delta.y-Math.sqrt(Math.max(0,reach-delta.x*delta.x-delta.z*delta.z))
  // As a swinging leg reaches full extension the knee angle becomes
  // singular. Keep a little flexion in the air, unloading it on touchdown.
  const distance=delta.length(),straight=a+c-.028
  if(!b.down&&distance>straight&&b.release<.12){
   const excess=distance-straight
   const reserve=excess-.023*Math.tanh(excess/.023)
   const soften=ease(b.h/.035)*(1-ease(b.release/.116))
   p.addScaledVector(delta,reserve*soften/distance)
  }
  return {l,p,excess}
 }
 function animate(dt,goal,input,running,oldVelocity,active){
  const speed=d.vel.length(),run=ease((speed-1.35)/4.7)
  const turnError=angle(goal-s.body)
  const accel=d.vel.clone().sub(oldVelocity).multiplyScalar(1/dt)
  const sharp=clamp(Math.abs(turnError)/1.4)
  const brake=clamp(-accel.dot(oldVelocity.clone().normalize())/21)
  const steering=Math.abs(d.turn)>.4||Math.abs(angle(goal-d.yaw))>.15
  const hot=active||(steering||brake>.3)&&s.quiet<.06
  s.t+=dt;s.quiet=hot?0:s.quiet+dt
  const off=ease((s.quiet-.045)/.19)
  const fast=clamp(s.speed/sprint)
  const intensity=Math.max(sharp,clamp(Math.abs(d.turn)/7.5),brake)
  const weight=1-off
  // The pelvis follows momentum while the eyes pick out the exit. At a
  // complete reversal the shoulders can turn well before the rear foot lands.
  const target=yaw(d.yaw,heading(d.vel),.38*run*ease((2.8-Math.abs(angle(heading(d.vel)-d.yaw)))/1.4)*weight)
  s.body=yaw(s.body,target,rate(dt,18+7*run))
  s.body=yaw(s.body,d.yaw,off)
  const body=angle(s.body-d.yaw)
  const big=clamp(Math.abs(s.arc)/pi)
  const lead=clamp(turnError*.65,-1.02,1.02)
  damp(s,'lead',lead,22,dt)
  const glance=s.lead*weight
  const low=intensity*(.018+.042*fast+.014*big)
  damp(s,'load',low,26,dt)
  const bank=flat(accel).multiplyScalar(.0108).clampLength(0,.205)
  s.bank.lerp(bank,rate(dt,14))
  const pressure=s.bank.length()*weight
  const axis=up.clone().cross(s.bank).normalize()
  const y=d.root.position.y-s.load
  damp(s,'lift',y,42,dt)
  d.root.position.y=d.pose.r.y=mix(s.lift,d.root.position.y,off)
  const loaded=s.boots.filter(b=>b.down)
  const over=loaded.length===1?flat(loaded[0].p).sub(d.pos).clampLength(0,.39):new V()
  const weightShift=over.multiplyScalar(weight*.215*(1-run))
  damp(s.hip,'x',weightShift.x,27,dt);damp(s.hip,'z',weightShift.z,27,dt)
  d.root.position.add(rot(s.hip,-d.yaw).multiplyScalar(1-ease((s.quiet-.20)/.15)))
  d.pose.r.copy(d.root.position)
  d.root.quaternion.premultiply(turn(body))
  d.root.updateMatrixWorld(true)
  const torso=d.byName
  if(pressure>.0001)applyWorld(torso.Spine,new Q().setFromAxisAngle(axis,pressure*.75))
  for(const [j,f] of [['Spine',.15],['Spine1',.18],['Spine2',.16],['Neck',.29],['Head',.22]])applyWorld(torso[j],turn(glance*f))
  if(pressure>.0001){
   applyWorld(torso.Spine1,new Q().setFromAxisAngle(axis,pressure*.43))
   applyWorld(torso.Neck,new Q().setFromAxisAngle(axis,-pressure*.63))
  }
  for(let i=0;i<2;i++){
   const arm=torso[leg[i].l.s+'Arm'],v=i?-1:1
   const a=face(s.body).multiplyScalar(v)
   applyWorld(arm,new Q().setFromAxisAngle(a,weight*(.115+.121*fast)*s.load/.065))
   applyWorld(arm,new Q().setFromAxisAngle(face(s.body+pi/2),-v*.126*glance))
  }
  const raw=native.map(b=>cloneSole(b))
  const standing=speed<.2&&input.lengthSq()<.001&&s.pivot
  // During the first half of a pivot the destination of the flying shoe
  // already belongs to the new facing. Hold its counterpart in deck space.
  const pivot=standing||speed<1.9&&s.turnStep&&Math.abs(angle(goal-d.yaw))>.42&&s.t<.56
  const reach=running?.159:.195
  function mark(i,duration,short=false){
   const dir=i?-1:1,diff=angle(goal-d.yaw),inside=dir*Math.sign(s.arc)>0
   const end=short?.83:standing?1.97:inside?2.24:1.96
   const aim=angle(d.yaw+clamp(diff,-end,end))
   const b=standing?home[i]:sole[i]
   const p=d.pos.clone()
   const offset=b.p.clone()
   if(!standing){
    const mean=Math.abs(diff)-(running?8.45:6.3)*duration*.65
    const pace=(running?4.5:1.18)*(.12+.88*ease(1-mean/1.75))
    p.addScaledVector(d.vel,.26*duration).addScaledVector(input,pace*.74*duration)
    const ph=(d.phase+(i?0:.5)+Math.max(1.16,d.cadence)*duration)%1
    const fore=mix(clamp(.382-ph,.074,.378),.374,ease((ph-.57)/.21))
    offset.x=dir*(short?.164:.183)
    offset.z=short?.11:Math.abs(diff)>1.67?.224:fore
   }
   return {p:p.add(rot(offset,aim)),h:0,q:b.q.clone().premultiply(turn(aim)),toe:b.toe.clone()}
  }
  function place(i,short=false){
   const b=s.boots[i]
   // If the inside boot is already carrying the body, gather the outer
   // shoe before opening the turn. A full stride here crosses the ankles.
   short||=s.first&&!standing&&Math.sign(s.arc)===(i?1:-1)
   const length=short?.106:standing?reach+.032*big:running?.141:.173
   swing(b,length,short?.042:.047+.039*big)
   b.shift.mark=mark(i,length,short)
   const sweep=ease((b.p.distanceTo(b.shift.mark.p)-.37)/.37)
   b.shift.height+=.046*sweep
   b.shift.bow=.091*sweep
   s.first=false
  }
  const dest=raw.map((v,i)=>pivot?mark(i,reach):v)
  function release(b,x){
   // Freeze the seam at the rendered pose. A new input can arrive partway
   // through the handoff without exposing an old anchor from the turn.
   const f=clamp(b.release/.127),k=ease(f),a=b.bridge
   b.release+=dt
   const hand=between(a.shoe,x,k)
   if(a.air){
    hand.p.copy(x.p).addScaledVector(a.offset,1-k)
    hand.h=Math.max(0,x.h+a.lift*(1-k))
    hand.q.copy(a.rotate).slerp(new Q(),k).multiply(x.q)
    hand.toe.copy(a.tip).slerp(new Q(),k).multiply(x.toe)
   }else{
    // A toe-off that starts inside this short handoff still needs enough
    // height to clear the floor before the shoe starts to sweep forward.
    const distance=hand.p.distanceTo(a.shoe.p)
    const lift=.033*ease(distance/.074)*Math.sin(pi*f)
    hand.h=Math.max(hand.h,x.h*ease(f/.23),lift)
   }
   hand.h=Math.max(hand.h,a.arc*Math.sin(pi*f)**1.24)
   b.down=hand.h<.006;b.press=null;b.unbiased=null
   Object.assign(b,hand)
   return b
  }
  for(const b of s.boots){
   b.age+=dt;b.sound=Math.max(0,b.sound-dt)
   if(!b.down)b.free+=dt
   if(b.down)b.free=0
  }
  if(pivot&&s.first&&!s.boots.some(b=>b.release)){
   for(let i=0;i<2;i++)if(!s.boots[i].down)place(i,true)
  }
  if(pivot&&s.boots.every(b=>b.down&&!b.release)){
   let next=-1,best=.054
   for(const [i,b] of s.boots.entries()){
    const goal=dest[i],gap=goal.p.distanceTo(b.p)
    const score=gap+(s.first&&Math.sign(s.arc)===(i?-1:1)?.81:0)+.22*goal.h
    if(score>best&&b.age>.066){best=score;next=i}
   }
   if(next>=0)place(next)
  }
  const targets=s.boots.map((b,i)=>{
   const x=raw[i],y=b.shift?.mark||(b.down?dest[i]:x)
   if(b.release)return release(b,x)
   if(b.carry){
    const h=b.carry,k=ease((h.time+=dt)/.077)
    if(k>=1||b.down||b.shift)b.carry=null
    else{
     y.p.addScaledVector(h.offset,1-k)
     y.h=Math.max(0,y.h+h.lift*(1-k))
     y.q.premultiply(h.q.clone().slerp(new Q(),k))
     y.toe.premultiply(h.toe.clone().slerp(new Q(),k))
    }
   }
   const previous=b.unbiased?.clone()||b.p.clone()
   const previousQ=b.q.clone()
   const arriving=!b.down&&b.h<.007?cloneSole(b):null
   const mate=s.boots[1-i]
   const support=s.speed>2.3&&leg[i].l.w>.76&&!leg[i].l.shift&&x.h<.027
   const distance=y.p.distanceTo(b.p)
   if(b.down&&!pivot){
    const other=mate.down||speed>2.1&&dest[1-i].h<.05
    const soft=x.h>.017&&distance>.058
    const behind=speed>3.8&&previous.clone().sub(d.pos).dot(d.vel)<-.328*speed
    const urgent=x.h>.07||distance>.39||flat(b.p).distanceTo(d.pos)>.525||behind
    const exchange=other&&(!support||leg[1-i].l.w>.9&&mate.age>.039&&speed<1.6)
    if((soft&&(exchange||speed>3.85)||urgent&&(other||speed>2.1)||distance>.119&&exchange)&&b.age>.029){
     const dur=mix(.137,.085,run)
     swing(b,dur,mix(.048,.026,run))
    }
   }
   if(b.shift){
    const hold=b.shift
    const u=clamp((hold.time+=dt)/hold.length)
    const target=between(hold.from,y,ease(u))
    if(hold.bow)target.p.addScaledVector(face(s.body+pi/2),(i?-1:1)*hold.bow*Math.sin(pi*u)**2)
    target.h=Math.max(target.h,hold.from.h*(1-ease(u))+hold.height*Math.sin(pi*u)**1.08)
    Object.assign(b,target)
    if(u>=1){b.shift=null;if(y.h<.010||support)ground(b,standing?leg[i]:null)}
   }else if(!b.down){
    Object.assign(b,cloneSole(y))
    if((y.h<.010||support)&&b.free>.036)ground(b,null)
   }
   if(!b.down&&!b.shift?.mark&&s.speed>2.3){
    const free=clamp(speed/sprint)
    const limit=(10.6+4.56*free)*dt
    const delta=b.p.clone().sub(previous)
    if(delta.length()>limit)b.p.copy(previous).add(delta.setLength(limit))
   }
   if(!b.down){
    const step=previousQ.angleTo(b.q)
    if(step>dt*26)b.q.copy(previousQ.slerp(b.q,dt*26/step))
   }
   b.unbiased=b.down?null:b.p.clone()
   if(b.down){
    b.h=0
    if(arriving){
     b.p.copy(arriving.p);b.q.copy(arriving.q)
     b.toe.copy(arriving.toe);b.bias=0
    }
    // A planted shoe may swivel about its ball. Turning the whole boot
    // with the hips here would drag the contact across the boards.
    const desired=y.q
    const delta=desired.angleTo(b.q)
    const step=clamp(dt*(pivot?4.9:3.7)/Math.max(.02,delta))
    b.q.slerp(desired,step)
    b.toe.slerp(y.toe,step)
   }
   if(off>=1&&!b.shift){
    const gap=flat(x.p).distanceTo(b.p)
    const backup=mate.down&&raw[1-i].h<.008&&(!mate.release||mate.release>.126)
    const exit=!b.down&&x.h>.018||gap<.012&&x.h<.003&&!leg[i].l.shift
    if(exit||s.quiet>.35&&(speed>2.35||backup)||s.quiet>.73){
     b.bridge={shoe:cloneSole(b),offset:b.p.clone().sub(x.p),lift:b.h-x.h,air:!b.down,
      rotate:b.q.clone().multiply(x.q.clone().invert()),tip:b.toe.clone().multiply(x.toe.clone().invert()),
      arc:gap<.01?0:Math.min(.057,gap*.6)}
     b.release=dt
    }
   }
   return b
  })
  avoid(targets,dt)
  const solved=targets.map((b,i)=>foot(leg[i],b))
  const excess=Math.min(.084,Math.max(0,...solved.map(x=>x.excess)))
  damp(s,'over',excess,43,dt)
  s.over*=1-ease(Math.min(...s.boots.map(b=>b.release))/.124)
  if(s.over>.0001){
   d.root.position.y-=s.over;d.pose.r.y=d.root.position.y
   d.root.updateMatrixWorld(true)
  }
  for(const {l,p} of solved){
   p.y+=s.over
   if(p.lengthSq()>1e-9)d.solveLeg(l,p)
  }
  if(s.boots.every(b=>b.release>=.137))s=null
 }
 const native=[]
 function step(dt,input,running,locked,has,target,pad){
  if(!(dt>0))return
  if(d.action||d.dash||d.performance||last!==d.time){
   reset()
   if(d.action||d.dash||d.performance){d.step(dt,input,running,locked,has,target,pad);return}
  }
  const v=d.vel.length(),before=d.vel.clone(),y=d.yaw
  const steer=locked&&has&&!running&&v<d.steps.Walk.speed*1.35
  let goal=steer?heading(target.clone().sub(d.pos)):input.lengthSq()>.01?heading(input):y
  if(input.lengthSq()<.0001&&(d.settle||v>.09))goal=y
  const diff=angle(goal-y)
  const rotating=Math.abs(diff)>.43*dt
  rotation=rotating?rotation+Math.abs(diff):0
  const reverse=steer&&v>.48&&input.dot(before)<-.45*v
  const active=Math.abs(diff)>.235||rotation>.14||reverse
  const resume=s&&active&&(s.quiet>.055||s.goal!==undefined&&Math.abs(angle(s.goal-goal))>.75&&s.t>.12)
  if(s){
   if(resume&&s.quiet>.16){
    s.lift=d.root.position.y+s.over;s.load=s.liftSpeed=s.loadSpeed=0
    s.hip.set(0,0,0);s.hip.xSpeed=s.hip.zSpeed=0;s.bank.set(0,0,0)
   }
   // Let the base gait resume its own previous pose before sampling.
   // Attacks bypass this branch so their snapshot uses the visible stance.
   d.apply(base);d.pose.copy(source)
  }
  else if(active)s=start(y,v,diff)
  d.step(dt,input,running,locked,has,target,pad)
  last=d.time
  if(!s)return
  if(resume){
   s.arc=diff;s.speed=v;s.quiet=0;s.first=true
   s.t=0;s.pivot=v<.2;s.turnStep=v<1.86&&Math.abs(diff)>1.07
   for(let i=0;i<2;i++){
    const b=s.boots[i],x=native[i]
    if(b.release&&!b.down){
     b.carry={time:0,offset:b.p.clone().sub(x.p),lift:b.h-x.h,
      q:b.q.clone().multiply(x.q.clone().invert()),toe:b.toe.clone().multiply(x.toe.clone().invert())}
    }
    if(b.release)b.unbiased=null
    b.release=0
   }
  }
  s.goal=goal
  pose(base);source.copy(d.pose)
  native[0]=read(leg[0]);native[1]=read(leg[1])
  animate(dt,goal,input,running,before,active)
 }
 return {step,reset}
}

