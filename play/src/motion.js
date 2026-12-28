import * as T from 'three'
const basis=new T.Vector3(0,1,0),aligned=new T.Quaternion().setFromAxisAngle(basis,-Math.PI*.5)
const dir=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),q=()=>new T.Quaternion()
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x))
const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
export function angle(a){return Math.atan2(Math.sin(a),Math.cos(a))}
export const face=y=>dir(Math.sin(y),0,Math.cos(y))
const flat=p=>dir(p.x,0,p.z)
const twopi=Math.PI*2
function curve(points,t){
 let i=1
 while(i<points.length-1&&t>points[i][0])i++
 let [a,f]=points[i-1],[b,g]=points[i],u=clamp((t-a)/(b-a))
 let slope=(l,r)=>(r[1]-l[1])/(r[0]-l[0])
 let base=(g-f)/(b-a)
 function tangent(m,n){return m*n<=0?0:(2*m*n)/(m+n)}
 let u0=i===1?base:tangent(slope(points[i-2],points[i-1]),base)
 let u1=i===points.length-1?base:tangent(base,slope(points[i],points[i+1]))
 return f+(g-f)*u*u*(3-2*u)+(b-a)*u*(1-u)*(u0*(1-u)-u1*u)
}
// Seconds and original 24 Hz source frame numbers. Retiming leaves the recorded pose arcs intact.
const ATTACKS={
 jab:{label:'Jab',track:'Combo',limb:'Left',strength:.43,distance:.928,radius:.127,swing:.075,start:29,end:36,
      path:[[0,25],[.07,28.5],[.14,33.5],[.186,39],[.295,44.5]],enter:.105,out:.123},
 cross:{label:'Cross',track:'Combo',limb:'Right',strength:.68,distance:1.05,radius:.124,swing:.035,start:45,end:55,
        path:[[0,43],[.066,46],[.14,50],[.183,58],[.32,63.3]],enter:.096,out:.131},
 finisher:{label:'Finish',track:'Combo',leg:true,limb:'Left',strength:.91,distance:.806,radius:.145,swing:.244,start:79,end:90,
          path:[[0,62.9],[.163,70],[.29,78],[.385,82],[.484,92],[.63,98],[.895,109]],enter:.115,out:.199},
 kick:{label:'High kick',track:'Kick',leg:true,limb:'Left',strength:.89,distance:1.024,radius:.138,swing:.201,start:62,end:76,
       path:[[0,44],[.105,50],[.267,59.5],[.355,64],[.506,86],[.655,94],[.9,107]],enter:.165,out:.171},
 spin:{label:'Spin kick',track:'Spin',leg:true,limb:'Right',strength:1,distance:1.429,radius:.151,swing:.322,start:80,end:86,
       path:[[0,56],[.135,65],[.299,73],[.451,81],[.563,86],[.753,95],[.98,109]],enter:.169,out:.174}
}
for(const a of Object.values(ATTACKS))a.duration=a.path.at(-1)[0]
// Map each shoe to its own support-to-swing phase. The mixed stride
// travels the weighted stance distances of the authored walk and sprint.
function pacePhase(t,hold,original){
 const before=original/hold,after=(1-original)/(1-hold)
 const m=2*before*after/(before+after)
 let u,offset,width,travel
 if(t<hold){u=t/hold;offset=0;width=hold;travel=original}
 else{u=(t-hold)/(1-hold);offset=original;width=1-hold;travel=1-original}
 return offset+u*u*(3-2*u)*travel+u*(1-u)*(1-2*u)*width*m
}
function sampleArray(a,f){
 if(!a)return 0
 const x=clamp(f)*(a.length-1),i=Math.floor(x)
 return T.MathUtils.lerp(a[i],a[Math.min(i+1,a.length-1)],x-i)
}
export class Pose {
 constructor(count,morphs){this.r=dir();this.q=Array.from({length:count},q);this.m=new Float32Array(morphs)}
 blend(p,k){
  if(k<=0)return this
  this.r.lerp(p.r,k)
  for(let i=0;i<this.q.length;i++)this.q[i].slerp(p.q[i],k)
  for(let i=0;i<this.m.length;i++)this.m[i]+=k*(p.m[i]-this.m[i])
  return this
 }
 copy(p){
  this.r.copy(p.r);for(let i=0;i<this.q.length;i++)this.q[i].copy(p.q[i]);this.m.set(p.m)
  return this
 }
}
export class Driver {
 constructor(file,meta,anchors,events){
  this.scene=file.scene;this.steps=meta;this.events=events;this.clips={}
  this.bones=[];this.byName={};this.meshes=[];this.morphs=[];this.morphCount=0
  this.scene.traverse(node=>{
   if(node.isBone){this.byName[node.name]=node;this.bones.push(node)}
   if(node.isSkinnedMesh){
    this.meshes.push(node)
    if(!this.mesh||node.name==='HazeBody')this.mesh=node
    node.frustumCulled=false
    const count=node.morphTargetInfluences?.length||0
    if(count){this.morphs.push({mesh:node,offset:this.morphCount,count});this.morphCount+=count}
   }
  })
  this.root=this.byName.Hips
  if(this.bones[0]!==this.root)throw Error('Unexpected skeleton root')
  for(let c of file.animations){
   const samplers=[]
   for(let track of c.tracks){
    const [name,type]=track.name.split('.'),idx=this.bones.indexOf(this.byName[name])
    if(type==='quaternion'&&idx<0)throw Error('Missing '+name)
    const weights=type==='morphTargetInfluences'
    const slot=weights?(this.morphs.find(x=>x.mesh.name===name)||(this.morphs.length===1?this.morphs[0]:null)):null
    if(weights&&(!slot||slot.count!==track.getValueSize()))throw Error('Weight track mismatch on '+name)
    samplers.push({type,idx,offset:slot?.offset||0,interp:track.createInterpolant()})
   }
   this.clips[c.name]={duration:c.duration,samplers}
  }
  this.anchors={}
  for(let [key,a]of Object.entries(anchors.anchors)){
   this.anchors[key]={node:this.byName[a.bone],local:dir(...a.local),radius:a.radius}
  }
  const pose=()=>new Pose(this.bones.length,this.morphCount)
  this.pose=pose();this.raw=pose();this.idle=pose();this.extra=pose();this.previous=pose();this.last=pose();this.brace=pose()
  this.legs=['Left','Right'].map(s=>({s,upper:this.byName[s+'UpLeg'],lower:this.byName[s+'Leg'],foot:this.byName[s+'Foot'],planted:false,anchor:dir(),previous:dir(),w:0,cooldown:0,free:0}))
  for(const n of ['Walk','Run']){
   const g=this.steps[n],samples=g.contacts.Left.locked.slice(0,-1)
   // Locked samples include both endpoints. Measure the interval in cycles.
   this.clips[n].support=(samples.filter(Boolean).length-1)/samples.length
   this.clips[n].legs=this.legs.map(l=>{
    const indices=[l.upper,l.lower,l.foot,this.byName[l.s+'ToeBase']].map(j=>this.bones.indexOf(j))
    return this.clips[n].samplers.filter(t=>t.type==='quaternion'&&indices.includes(t.idx))
   })
  }
  this.pos=dir();this.vel=dir();this.input=dir()
  this.reset()
 }
 anchor(name,dst=dir()){
  const a=this.anchors[name];return dst.copy(a.local).applyMatrix4(a.node.matrixWorld)
 }
 sample(p,name,t,phase=null){
  const c=this.clips[name]
  if(!c)throw Error('Missing motion '+name)
  if(phase!==null)t=phase*c.duration
  p.m.fill(0)
  for(let {type,idx,interp,offset} of c.samplers){
   const data=interp.evaluate(t)
   if(type==='position')p.r.fromArray(data)
   else if(type==='quaternion')p.q[idx].fromArray(data)
   else if(type==='morphTargetInfluences')p.m.set(data,offset)
  }
  if(phase!==null){
   const delta=this.steps[name].displacement;p.r.x-=delta[0]*phase;p.r.z-=delta[2]*phase
  }
  if(name==='Kick'||name==='Spin'){p.r.applyQuaternion(aligned);p.q[0].premultiply(aligned)}
  return p
 }
 apply(p){
  this.scene.position.copy(this.pos)
  this.scene.rotation.y=this.yaw;this.root.position.copy(p.r)
  for(let i=0;i<this.bones.length;i++)this.bones[i].quaternion.copy(p.q[i])
  for(const {mesh,offset,count} of this.morphs){
   const weights=mesh.morphTargetInfluences
   for(let i=0;i<count;i++)weights[i]=p.m[offset+i]
  }
  this.scene.updateMatrixWorld(true)
 }
 reset(){
  this.pos.set(-.54,0,0);this.vel.set(0,0,0);this.yaw=Math.PI/2
  this.phase=.75;this.time=0;this.idleEpoch=0;this.action=null;this.buffer=null;this.lastName='Idle';this.recovery=0
  this.dash=null;this.turn=0;this.slide=0;this.weight=0;this.attackWeight=0;this.airtime=0;this.stanceBias=0
  this.gaitMix={Walk:0,Back:0,Left:0,Right:0,Run:0}
  this.settle=null
  this.twist=0;this.cadence=0;this.stopping=0;this.started=false;this.prevTravel=dir()
  for(let leg of this.legs){leg.w=0;leg.planted=false;leg.cooldown=0;leg.free=0;leg.shift=null;leg.after=0;leg.heelLock=null;leg.previousDrift=0}
  this.sample(this.pose,'Idle',0);this.apply(this.pose)
 }
 trigger(key){
  if(!this.action&&!this.dash){this.begin(key);return}
  const t=this.action
  if(t&&key==='jab'&&(t.key==='jab'||t.key==='cross')){
   const triple=t.key==='jab'&&this.buffer?.key==='cross'
   this.buffer={key:t.key==='jab'?'cross':'finisher',expiry:this.time+.47,triple}
  }else this.buffer={key,expiry:this.time+.27}
 }
 begin(key){
  // Preserve the actual applied stance, including any foot locks, on interrupts.
  this.previous.copy(this.pose);this.settle=null
  for(let i=0;i<this.bones.length;i++)this.previous.q[i].copy(this.bones[i].quaternion)
  for(let l of this.legs){l.shift=null;l.planted=false;l.w=0;l.after=0;l.heelLock=null;l.previousDrift=0}
  for(let k in this.gaitMix)this.gaitMix[k]=0
  this.cadence=0;this.weight=0;this.started=false;this.twist=0;this.recovery=0;this.stanceBias=0
  if(key==='dodge'){
   let d=this.input.clone()
   let back=this.clips.Dodge&&(d.lengthSq()<.03||d.dot(face(this.yaw))<-.76)
   if(d.lengthSq()<.03)d=face(this.yaw).negate()
   let length=back?Math.abs(this.steps.Dodge?.displacement?.[2]||1.12):1.06
   this.dash={t:0,dir:d.normalize(),length,last:0,back,duration:back?this.clips.Dodge.duration:.46}
   if(back&&this.vel.lengthSq()>.055){
    // A moving actor may be in the opposite stance when the backward
    // catch starts. Replant the nearest shoe before the recorded push.
    const feet=this.dash.replant=this.legs.map(l=>{
     const ball=this.anchor(l.s+'Ball'),y=Math.max(0,this.floorY(l,ball))
     const start=this.steps.Dodge.contacts[l.s].ball[0]
     const home=dir(...start).applyAxisAngle(basis,this.yaw).add(this.pos)
     const delta=flat(home).sub(flat(ball))
     const cost=delta.lengthSq()+y*2.15
     const len=delta.length()
     const press=clamp((len-.165)/Math.max(.01,len))
     const shift=Math.max(press,ease((y-.012)/.05))
     const finish=ball.clone().addScaledVector(delta,shift)
     return {ball,y,finish,cost,press}
    })
    this.dash.supportIndex=feet[0].cost<feet[1].cost?0:1
   }
   if(!back){
    this.dash.start=this.pos.clone()
    const feet=this.dash.feet=this.legs.map(l=>{
     const ball=this.anchor(l.s+'Ball')
     return {ball,y:Math.max(0,this.floorY(l,ball))}
    })
    // Push from the loaded rear foot. If we interrupt a run mid-step,
    // continue the existing swing instead of dropping it to the floor.
    const score=p=>p.ball.dot(d)+3*p.y
    this.dash.lead=score(feet[0])>score(feet[1])?0:1
   }
   this.events.move('dodge');this.events.sound.dash()
   return
  }
  let a=ATTACKS[key];if(!a)return
  let outgoing=this.action
  this.action={a,key,t:0,f:a.path[0][1],landed:false,whoosh:false,early:outgoing?.key==='jab'&&key==='cross'||outgoing?.key==='cross'&&key==='finisher',previous:{},from:this.pos.clone(),step:null}
  this.vel.set(0,0,0)
  this.events.move(key)
 }
 ground(target,has){
  if(has){
   let dx=this.pos.x-target.x,dz=this.pos.z-target.z,d=Math.hypot(dx,dz)
    if(d<.805){
    if(d<.001){dx=-1;dz=0;d=1}
    this.pos.x=target.x+dx*.805/d;this.pos.z=target.z+dz*.805/d
   }
  }
  if(this.bounds){
   this.pos.x=clamp(this.pos.x,this.bounds.minX,this.bounds.maxX)
   this.pos.z=clamp(this.pos.z,this.bounds.minZ,this.bounds.maxZ)
  }else if(this.pos.length()>4.63)this.pos.setLength(4.63)
 }
 step(dt,input,running,locked,has,target,det){
  this.time+=dt;this.input.copy(input);this.last.copy(this.pose)
  const old=this.pos.clone()
  let speed=this.vel.length()
  const desired=target.clone().sub(this.pos);desired.y=0
  const toward=Math.atan2(desired.x,desired.z)
  const steer=locked&&has&&(!running||!!this.action)&&speed<this.steps.Walk.speed*1.35
  let a=this.action,d=this.dash
  let yaw=steer?toward:input.lengthSq()>.01?Math.atan2(input.x,input.z):this.yaw
  if(d||(a&&a.t>.1)||(!a&&input.lengthSq()<.0001&&(this.settle||speed>.09)))yaw=this.yaw
  const limit=(a?10.6:running?8.45:6.3)*dt
  const change=clamp(angle(yaw-this.yaw),-limit,limit)
  this.yaw=angle(this.yaw+change)
  this.turn=change/dt
  if(!a&&!d){
   const z=input.dot(face(this.yaw)),x=input.dot(face(this.yaw+Math.PI/2))
   const sz=this.steps[z<0?'Back':'Walk'].speed,sx=this.steps[x<0?'Right':'Left'].speed
   const speedHeld=running?this.steps.Run.speed:Math.sqrt((sz*sz*z*z+sx*sx*x*x)/Math.max(.0001,input.lengthSq()))
   const want=input.clone().multiplyScalar(speedHeld)
   if(!steer)want.multiplyScalar(.12+.88*ease(1-Math.abs(angle(yaw-this.yaw))/1.75))
   // Brake before the board's edge and the post instead of snapping to idle on impact.
   const u=want.clone().normalize(),dot=this.pos.dot(u)
   const bound=Math.sqrt(Math.max(0,4.63**2-this.pos.lengthSq()+dot*dot))-dot
   let clearance=bound
   if(this.bounds){
    const b=this.bounds
    const toEdge=(q,d,min,max)=>Math.abs(d)<1e-7?1e4:((d>0?max:min)-q)/d
    clearance=Math.min(toEdge(this.pos.x,u.x,b.minX,b.maxX),toEdge(this.pos.z,u.z,b.minZ,b.maxZ))
   }
   if(has){
    const s=desired.dot(u),perp=desired.lengthSq()-s*s
    if(s>0&&perp<.805**2)clearance=Math.min(clearance,s-Math.sqrt(.805**2-perp))
   }
   const accel=running?18.5:11.7,brake=speed>1.55?21:11.7
   want.clampLength(0,Math.sqrt(Math.max(0,2*17*clearance)))
   const dv=want.sub(this.vel),max=(dv.dot(this.vel)<0?brake:accel)*dt
   if(dv.length()>max)dv.setLength(max)
   this.vel.add(dv);this.pos.addScaledVector(this.vel,dt)
  }else if(d){
   if(!d.back&&!d.goal){
    this.pos.addScaledVector(d.dir,d.length);this.ground(target,has)
    d.goal=this.pos.clone();this.pos.copy(old)
    d.range=clamp(d.goal.distanceTo(old)/d.length)
   }
   d.t+=dt;let z=clamp(d.t/d.duration)
   let progress=ease(z)
   if(d.back&&this.steps.Dodge?.travel){
    const path=this.steps.Dodge.travel,index=z*(path.length-1),i=Math.floor(index)
    progress=-T.MathUtils.lerp(path[i][2],path[Math.min(i+1,path.length-1)][2],index-i)/d.length
   }
   this.pos.addScaledVector(d.dir,(progress-d.last)*d.length);d.last=progress
   this.vel.set(0,0,0)
  }else{
   a.t+=dt
   if(a.step===null){
    // The short reach correction never teleports a distant striker into range.
    const step=desired.length()-a.a.distance
    const max=a.key==='spin'?.49:a.key==='jab'?.198:.263
    a.step=has&&locked&&desired.length()<=1.85&&Math.abs(angle(toward-this.yaw))<.66?
     desired.normalize().multiplyScalar(clamp(step,-max,max)):dir()
    // Anticipate the strike's outward reach at the railing.
    if(!this.bounds&&this.pos.length()>3.8){
     const axis=this.pos.clone().normalize()
     const reach=face(this.yaw).multiplyScalar(a.key==='spin'?1.6:a.a.leg?1.26:.955)
     const spill=this.pos.clone().add(reach).add(a.step).length()-5.48
     if(spill>0)a.step.addScaledVector(axis,-Math.min(.52,spill))
    }
   }
   this.pos.copy(a.from).addScaledVector(a.step,ease(a.t/(a.a.swing+.054)))
   a.f=curve(a.a.path,a.t)
   if(!a.whoosh&&a.t>=a.a.swing){a.whoosh=true;this.events.sound.swing(a.key,a.a.strength)}
  }
  this.ground(target,has)
  const actual=this.pos.clone().sub(old).multiplyScalar(1/dt)
  if(!a&&!d)this.vel.copy(actual).clampLength(0,this.steps.Run.speed)
  // A planted right foot can be half a metre from its position in guard.
  // A single whole-body crossfade would exchange both feet through the floor.
  // Release the trailing foot first, then transfer load and collect the other.
  const v0=actual.length()
  const resume=!a&&!d&&this.settle&&(v0>this.settle.speed+.02||Math.abs(this.turn)>1)
  if(resume){
   this.previous.copy(this.pose)
   for(let i=0;i<this.bones.length;i++)this.previous.q[i].copy(this.bones[i].quaternion)
   this.settle=null;this.recovery=.118
  }
  if(!a&&!d&&!this.settle&&speed>.05&&v0<.97&&speed-v0>.006&&Math.abs(this.turn)<1.1&&
    (input.lengthSq()<.0001||v0<.035||this.pos.length()>4.49||(has&&this.pos.distanceTo(target)<.92))){
   this.brace.copy(this.last)
   for(let i=0;i<this.bones.length;i++)this.brace.q[i].copy(this.bones[i].quaternion)
   const feet=this.legs.map(l=>{
    const ball=this.anchor(l.s+'Ball')
    const y=this.floorY(l,ball)
    return {ball,y,w:l.w}
   })
   this.settle={t:0,feet,speed:v0}
  }
  this.sample(this.idle,'Idle',(this.time-this.idleEpoch)%this.clips.Idle.duration)
  this.pose.copy(this.idle)
  let contact=[1,1],travel=0,ikBlend=1
  this.rear=[0,0];this.clearance=[0,0]
  if(a){
   const clip=a.a
   const enter=ease(a.t/(a.early?.049:clip.enter))
   const out=1-ease((a.t-(clip.duration-clip.out))/clip.out)
   this.sample(this.raw,clip.track,a.f/24)
   this.pose.copy(this.previous).blend(this.raw,enter).blend(this.idle,1-out)
   this.attackWeight=enter*out;ikBlend=1-this.attackWeight
   contact[0]=contact[1]=ikBlend
   travel=a.step.length()/Math.max(.12,clip.swing+.054)
  }else if(d&&d.back){
   let u=clamp(d.t/d.duration)
   this.sample(this.raw,'Dodge',u*this.clips.Dodge.duration)
   // Rebase the sampled root to the actual, possibly clamped floor displacement.
   this.raw.r.z+=d.length*d.last
   this.pose.copy(this.previous).blend(this.raw,ease(u/.193)).blend(this.idle,1-ease((1-u)/.12))
   ikBlend=0;contact=[0,0]
  }else{
   this.attackWeight=0
   const move=d?d.dir.clone().multiplyScalar(1.8):actual.clone()
   let z=move.dot(face(this.yaw)),x=move.dot(face(this.yaw+Math.PI/2))
   let v=move.length()
   // Choose a launch phase nearest to the asymmetrical fighting guard.
   // At a direct reversal, retain the stance while changing which foot swings.
   if(v>.035&&(resume||!this.started||this.prevTravel.dot(move)<-.56*v)){
    let start=running?.405:Math.abs(z)>=Math.abs(x)?z>=0?.475:.68:x>0?.96:.46
    if((this.started||resume)&&!d){
     // A guard step, a backward pass and a sidestep have different base
     // widths. Match both boots, giving the planted one priority when
     // interrupted mid-recovery by a new forward step.
     const clip=Math.abs(z)>=Math.abs(x)?(z>=0?'Walk':'Back'):(x>0?'Left':'Right')
     const track=this.steps[clip],len=track.times.length-1
     const prior=this.legs.map(l=>this.anchor(l.s+'Ball').sub(this.pos).applyAxisAngle(basis,-this.yaw))
     const restarting=resume&&clip==='Walk'&&!locked
     const phaseOffset=clip==='Back'||clip==='Right' ? .5 : 0
     let best=Infinity
     for(let i=0;i<len;i+=2){
      const t=i/len
      let score=0
      for(let k=0;k<2;k++){
       const sole=track.contacts[this.legs[k].s],v=sole.ball[i],p=prior[k]
       const dx=v[0]-t*track.displacement[0]-p.x,dz=v[2]-t*track.displacement[2]-p.z
       const load=restarting ? .34+sole.weight[i] : 1
       score+=(dx*dx+dz*dz)*load*(1+this.legs[k].w)+2*(v[1]-p.y)**2
       score+=.043*(sole.weight[i]-this.legs[k].w)**2
      }
      if(score<best){best=score;start=(t+phaseOffset)%1}
     }
    }
    if(this.started){
     // A reversal starts at the actual pose after both IK corrections.
     this.previous.copy(this.last)
     for(let i=0;i<this.bones.length;i++)this.previous.q[i].copy(this.bones[i].quaternion)
     for(let n in this.gaitMix)this.gaitMix[n]=0
     this.recovery=.118
    }
    this.phase=start;this.started=true
   }
   if(v>.035)this.prevTravel.copy(move).normalize()
   const sprint=d?0:clamp((z-this.steps.Walk.speed)/(this.steps.Run.speed-this.steps.Walk.speed))
   const inv=1/Math.max(.001,Math.abs(x)+Math.abs(z))
   const targetMix={Walk:0,Back:0,Left:0,Right:0,Run:sprint}
   targetMix[z>=0?'Walk':'Back']=Math.abs(z)*inv*(1-sprint)
   targetMix[x>=0?'Left':'Right']=Math.abs(x)*inv*(1-sprint)
   const mass=d?ease(d.t/.117)*ease((d.duration-d.t)/.127):ease(v/.88)
   const rate=d?1:1-Math.exp(-dt*(v>1.45?28:20))
   const weights=[];let total=0,step=0
   for(const n of Object.keys(targetMix)){
    let w=this.gaitMix[n]=T.MathUtils.lerp(this.gaitMix[n],mass*targetMix[n],rate)
    if(w<.00015){this.gaitMix[n]=0;continue}
    const delta=this.steps[n].displacement
    weights.push([n,w]);total+=w
    step+=w*Math.max(0,(x*delta[0]+z*delta[2])/Math.max(v,.001))
   }
   this.weight=clamp(total)
   if(total>.0001){
    travel=step/total
    // Integrate covered distance, projecting diagonal and mixed strides into the travel direction.
    const freq=d?2.21:Math.min(1.95,v/Math.max(.24,travel))
    this.cadence=T.MathUtils.lerp(this.cadence,freq,1-Math.exp(-dt*49))
    this.phase=(this.phase+dt*this.cadence)%1
    let sum=0,c=[0,0]
    const walk=this.gaitMix.Walk*this.steps.Walk.displacement[2]
    const run=this.gaitMix.Run*this.steps.Run.displacement[2]
    const mix=!d&&walk>0&&run>0
    const hold=mix?(walk*this.clips.Walk.support+run*this.clips.Run.support)/(walk+run):0
    for(let [n,w]of weights){
     let phase=(this.phase+(['Right','Back','Run'].includes(n)?.5:0))%1
     let gait=this.steps[n]
     this.sample(this.extra,n,0,phase)
     for(let i=0;i<2;i++){
      const sole=gait.contacts[this.legs[i].s],clip=this.clips[n]
      let u=phase
      if(mix&&clip.legs){
       const delta=i===0 ? .5 : 0
       const p=pacePhase((this.phase+delta)%1,hold,clip.support)
       u=(p+delta+(n==='Run' ? .5 : 0))%1
       for(let t of clip.legs[i])this.extra.q[t.idx].fromArray(t.interp.evaluate(u*clip.duration))
      }
      c[i]+=w*sampleArray(sole.weight,u)
      this.rear[i]+=w*sampleArray(sole.rearfoot,u)
      this.clearance[i]+=w*sampleArray(sole.clearance,u)
     }
     this.raw.blend(this.extra,w/(sum+w));sum+=w
    }
    for(let i=0;i<2;i++)contact[i]=1-this.weight+this.weight*c[i]/sum
    this.pose.blend(this.raw,this.weight)
    if(d){
     const p=clamp(d.t/d.duration)
     const weight=ease(d.t/.158)
     this.pose.blend(this.idle,.44)
     this.pose.copy(this.last.copy(this.previous).blend(this.pose,weight))
     const pulse=t=>Math.sin(Math.PI*clamp(t))**2
     const load=pulse(p/.47)+pulse((p-.53)/.47)
     const axis=basis.clone().cross(d.dir).applyAxisAngle(basis,-this.yaw)
     const lean=.126*pulse(p/.7)-.052*pulse((p-.53)/.47)
     this.pose.q[0].premultiply(q().setFromAxisAngle(axis,lean*d.range))
     this.pose.r.y=T.MathUtils.lerp(this.previous.r.y,this.idle.r.y,weight)-.069*load+.008*pulse((p-.22)/.56)
    }
   }else {this.cadence=0;this.started=false;if(d&&d.t<.121)this.pose.copy(this.previous).blend(this.idle,ease(d.t/.121))}
   if(!d&&this.recovery>0){
    this.recovery=Math.max(0,this.recovery-dt)
    this.pose.copy(this.last.copy(this.previous).blend(this.pose,ease(1-this.recovery/.118)))
   }
   // A short compressive step as the body absorbs a quick stop or a change of facing.
   this.stopping=T.MathUtils.lerp(this.stopping,clamp((speed-v)/dt/18),1-Math.exp(-dt*23))
   this.twist=T.MathUtils.lerp(this.twist,clamp(this.turn/7,-1,1),1-Math.exp(-dt*17))
   this.pose.r.y-=.033*this.stopping+.026*Math.abs(this.twist)
  }
  if(this.settle){this.stanceBias=0;this.collect(dt)}
  else if(d&&!d.back)this.propel(d,dt)
  else{
   this.apply(this.pose)
   this.feet(dt,contact,ikBlend,!!d,actual.length())
  }
  if(a&&has)this.strike(a,det)
  if(this.buffer?.expiry<this.time)this.buffer=null
  let done=(a&&a.t>=a.a.duration)||(d&&d.t>=d.duration)
  let combo=a&&(this.buffer?.key==='cross'&&a.t>=.244||this.buffer?.key==='finisher'&&a.t>=.275)
  if(done||combo){
   const k=this.buffer?.key,triple=this.buffer?.triple;this.buffer=null
   this.dash=null
   if(k){this.begin(k);if(k==='dodge')this.action=null}
   else{this.action=null;this.events.move(null)}
   if(k==='cross'&&triple)this.buffer={key:'finisher',expiry:this.time+.41}
  }
 }
 strike(a,target){
  const {limb,leg,strength,start,end}=a.a
  if(a.landed||a.f>end)return
  const names=leg?['ToeCenter','Instep','HeelCenter']:['Knuckle','Fist']
  let best=.0,contact=null
  for(let n of names){
   let name=limb+n
   const now=this.anchor(name)
   const prev=a.previous[name]||now,last=prev.clone(),d=now.clone().sub(last)
   a.previous[name]=now
   if(a.f<start)continue
   const rad=this.anchors[name].radius||.058
   for(let zone of target.zones){
    let center=dir(...zone.center).applyMatrix4(zone.node.matrixWorld)
    let t=clamp(center.clone().sub(last).dot(d)/Math.max(d.lengthSq(),1e-10))
    let x=last.clone().addScaledVector(d,t)
    const gap=x.distanceTo(center)-zone.radius-rad-(leg?.022:.004)
    if(gap<=best){
     const norm=x.clone().sub(center).normalize()
     const point=center.addScaledVector(norm,zone.radius)
     const heading=d.clone().normalize().lerp(face(this.yaw),.46).normalize()
     contact={point,heading,zone:zone.tag};best=gap
    }
   }
  }
  if(contact){a.landed=true;this.events.hit(a.key,strength,contact)}
 }
 floorY(l,ball){
  return Math.min(ball.y,...['Heel','BigToe','SmallToe','ToeTip'].map(k=>this.anchor(l.s+k).y))
 }
 propel(d,dt){
  // The directional dodge travels farther than a regular guard step.
  // Drive and land with separate feet, preserving the authored backstep.
  const p=clamp(d.t/d.duration)
  this.apply(this.idle)
  const ends=this.legs.map(l=>this.anchor(l.s+'Ball').add(d.goal).sub(this.pos))
  this.apply(this.pose)
  for(let i=0;i<2;i++){
   const l=this.legs[i],start=d.feet[i],lead=i===d.lead
   const ball=this.anchor(l.s+'Ball'),y=this.floorY(l,ball)
   const u=clamp((p-(lead?0:.198))/.802)
   const cast=ends[i].clone().sub(d.goal).add(d.start)
   const airborne=ease((start.y-.013)/.084)
   const target=start.ball.clone().lerp(cast,airborne*ease(p/(lead ? .31 : .18))).lerp(ends[i],ease(u))
   target.addScaledVector(d.dir,d.range*(lead ? -.079 : .095)*Math.sin(Math.PI*u)**2)
   const lift=start.y*(1-ease(p/(lead ? .25 : .174)))+(lead ? .145 : .157)*Math.sin(Math.PI*u)**1.38
   const offset=target.clone().sub(ball);offset.y=lift-y
   if(offset.lengthSq()>.00000001)this.solveLeg(l,offset)
   this.anchor(l.s+'Ball',l.previous);l.anchor.copy(target)
   l.planted=lift<.0006&&(u<=.015||u>=.985)
   l.w=l.planted?1:0;l.free=l.planted?0:l.free+dt
   l.cooldown=Math.max(0,l.cooldown-dt)
   if(lead&&u>.95&&!d.sound){
    d.sound=true;l.cooldown=.19
    this.events.sound.step(.56,l.s.toLowerCase())
    this.events.footstep?.(this.anchor(l.s+'Ball'),face(this.yaw),.56)
   }
  }
 }
 rollHeel(l,ball,y,target,time,u){
  // Roll a high trailing heel down as the body brakes. Keep the loaded
  // forefoot's orientation and leave the knee enough room to flex.
  const toe=this.byName[l.s+'ToeBase'],heel=this.anchor(l.s+'Heel')
  const step=heel.y-ball.y-.054
  if(step<=.001)return false
  const hip=l.upper.getWorldPosition(dir()),knee=l.lower.getWorldPosition(dir()),ankle=l.foot.getWorldPosition(dir())
  const joint=toe.getWorldPosition(dir())
  const axis=basis.clone().cross(heel.sub(joint)).normalize()
  const arm=ankle.clone().sub(joint)
  const length=hip.distanceTo(knee)+knee.distanceTo(ankle)
  const reach=ankle.clone().sub(hip).add(flat(target)).sub(flat(ball));reach.y-=y
  const tilt=clamp(step/.165,0,.34)*ease(time/.107)*(1-ease(u/.65))
  const change=arm.clone().applyAxisAngle(axis,tilt).sub(arm)
  const reserve=length*length*.956-reach.lengthSq()
  const factor=clamp(reserve/Math.max(.0001,2*reach.dot(change)+change.lengthSq()))
  if(factor<=0)return false
  const world=l.foot.getWorldQuaternion(q()).premultiply(q().setFromAxisAngle(axis,tilt*factor))
  const tip=toe.getWorldQuaternion(q())
  l.foot.quaternion.copy(l.lower.getWorldQuaternion(q()).invert().multiply(world))
  toe.quaternion.copy(world.invert().multiply(tip))
  l.foot.updateMatrixWorld(true)
  return true
 }
 collect(dt){
  const f=this.settle
  this.apply(this.idle)
  const end=this.legs.map(l=>this.anchor(l.s+'Ball'))
  if(f.t===0){
   let first=0,best=-1e9
   for(let i=0;i<2;i++){
    const o=f.feet[i],l=this.legs[i]
    const d=o.d=flat(end[i]).distanceTo(flat(o.ball))
    const score=d*.53+o.y*4+1-o.w
    if(score>best){best=score;first=i}
    o.length=d>.033||o.y>.015?clamp(.096+.164*d,.116,.214):.082
    o.h=clamp(.149*d,.0,.076)
    o.at=0
    l.shift=null;l.after=0;l.heelLock=null;l.previousDrift=0
   }
   const a=f.feet[first],b=f.feet[1-first]
   b.at=a.d<.035&&a.y<.012?0:a.length*.986
   // Land the load-bearing shoe before the other foot recovers. If braking
   // caught both feet midair, do not park the second one above the ground.
   b.land=clamp(.028+Math.max(0,b.y)*.48,.028,.081)
   f.duration=Math.max(.195,b.at+b.length,a.length)+.021
  }
  f.t+=dt
  const t=clamp(f.t/f.duration),load=ease(t)
  this.pose.copy(this.brace).blend(this.idle,load)
  const pulse=Math.sin(t*Math.PI)
  this.pose.r.y-=.029*pulse*pulse
  for(let i=0;i<2;i++){
   const l=this.legs[i],o=f.feet[i]
   const u=clamp((f.t-o.at)/o.length)
   o.u=u
   for(let n of [l.upper,l.lower,l.foot,this.byName[l.s+'ToeBase']]){
    const j=this.bones.indexOf(n)
    this.pose.q[j].copy(this.brace.q[j]).slerp(this.idle.q[j],ease(u))
   }
  }
  this.apply(this.pose)
  for(let i=0;i<2;i++){
   const l=this.legs[i],o=f.feet[i],u=o.u
   let ball=this.anchor(l.s+'Ball'),y=this.floorY(l,ball)
   const target=o.ball.clone().lerp(end[i],ease(u))
   if(o.at>.06&&u<.65&&this.rollHeel(l,ball,y,target,f.t,u)){
    ball=this.anchor(l.s+'Ball')
    y=this.floorY(l,ball)
   }
   const fall=o.land?ease(f.t/o.land):ease(u)
   const lift=Math.max(0,o.y)*(1-fall)+o.h*Math.sin(Math.PI*u)**2
   const offset=target.clone().sub(ball);offset.y=lift-y
   if(offset.lengthSq()>.00000001)this.solveLeg(l,offset)
   l.planted=lift<.0006&&(u<=.015||u>=.985)
   l.w=l.planted?1:0;l.free=l.planted?0:l.free+dt
   this.anchor(l.s+'Ball',l.previous);l.anchor.copy(target)
   l.cooldown=Math.max(0,l.cooldown-dt)
   if(!o.done&&u>.88&&o.d>.195&&l.cooldown===0){
    o.done=true;this.events.sound.step(.32,l.s.toLowerCase());l.cooldown=.174
   }
  }
  if(t>=1)this.settle=null
 }
 feet(dt,contact,ikBlend,dash,speed){
  let needed=0
  // Pin the pressure point only through a stance. Swing phases and captured pivots stay free.
  for(let j=0;j<2;j++){
   const l=this.legs[j];l.cooldown=Math.max(0,l.cooldown-dt)
   const ball=this.anchor(l.s+'Ball'),heel=this.anchor(l.s+'Heel')
   const y=Math.min(ball.y,heel.y,...['BigToe','SmallToe','ToeTip'].map(k=>this.anchor(l.s+k).y))
   // Recover the clearance lost to quaternion interpolation in mixed strides.
   const stepY=this.clearance[j]
   // A rapid reduction of speed must not re-load the trailing boot
   // when the blended stance becomes longer than the current step.
   const transition=clamp(this.gaitMix.Run*5)*clamp((1-this.gaitMix.Run)*5)
   const toeOff=((this.phase+(j===0?.5:0))%1)-.224
   const lift=transition*ease(toeOff/.084)*ease((.54-toeOff)/.13)*.048*this.stopping*ease((speed-1.28)/1.36)
   // Swing under steering needs some clearance even where the two poses
   // would individually both be at floor height.
   const free=.016*ease((.82-contact[j])/.78)*ease((speed+.2)/1.1)
   const targetY=Math.max(lift,free,stepY*.79)
   const stick=contact[j]>.48&&y<.039&&targetY<(l.planted?.027:.009)&&ikBlend>.42&&!dash&&!l.shift
   if(stick&&!l.planted){
    l.anchor.copy(ball);l.planted=true
    l.heelLock=this.rear[j]>.4?heel.clone():null
    if(l.cooldown<=0&&l.free>.063&&speed>.12){
     this.events.sound.step(clamp(speed/3.45),l.s.toLowerCase());l.cooldown=.22
     this.events.footstep?.(this.rear[j]>.4?heel:ball,face(this.yaw),clamp(speed/5))
    }
   }
   if(!stick&&l.planted){
    // A pinned foot may be far from the animation after a turn. Continue
    // from its solved position instead of popping back to the free pose.
    const reach=flat(ball).distanceTo(flat(l.anchor))
    if(!dash&&!this.action&&speed<2.15&&reach>.19){
     const from=l.previous.clone()
     l.shift={t:0,dt:.105,from,h:.038}
    }
    l.planted=false
   }
   // During a heel strike the forefoot travels through an arc. Move the effective
   // constraint to the ball only once the sole has rolled flat, with zero jump.
   if(stick&&l.heelLock){
    if(Math.abs(this.turn)<1.2)l.anchor.copy(l.heelLock).sub(heel).add(ball)
    if(this.rear[j]<.5||Math.abs(this.turn)>1.2)l.heelLock=null
   }
   l.free=stick?0:l.free+dt
   l.w=stick?Math.min(1,l.w+dt*65):Math.max(0,l.w-dt*27)
   let offset=l.anchor.clone().sub(ball);offset.y=0
   l.after=Math.max(0,l.after-dt)
   const drift=offset.length(),other=this.legs[1-j]
   const pivot=Math.abs(this.turn)>2.1
   // Do not start a corrective step if the other shoe is already
   // rolling off the ground and would lose support mid-transfer.
   const otherPhase=(this.phase+(j===0?0:.5))%1
   const secure=this.weight<.6||pivot||otherPhase+this.cadence*.112<.56
   const ready=contact[1-j]>(pivot&&drift>.21 ? .49 : .75)
   const growing=l.previousDrift>.06&&drift-l.previousDrift>2.72*dt
   l.previousDrift=stick?drift:0
   const urgent=pivot&&contact[1-j]<.61&&(drift>.395||growing&&drift>.244)&&!other.planted&&(!other.shift||other.shift.t>.81*other.shift.dt)
   const canLift=urgent||!other.shift&&(speed>1.85||secure&&ready&&other.planted)
   if(stick&&!this.action&&!l.shift&&l.after===0&&
     (drift>(pivot?.057:speed<.085?.069:.132))&&canLift){
    // An anchor can't remain under load across an arbitrary yaw or gait change.
    // Unweight and arc one foot back under the hip, rather than dragging it on the floor.
    const racing=speed>1.65
    const duration=urgent ? .087 : racing ? .097 : pivot ? .112 : speed>.72 ? .134 : .152
    const height=urgent ? .015 : racing ? .024 : pivot ? .065 : speed>.75 ? .047 : .042
    l.shift={t:0,dt:duration,from:l.anchor.clone(),h:height}
    l.planted=false
   }
   if(l.shift){
    const sh=l.shift;sh.t+=dt
    let u=clamp(sh.t/sh.dt)
    l.w=1-ease(u)
    offset.copy(sh.from).sub(ball).multiplyScalar(l.w)
    offset.y=Math.max(-y,0)+Math.sin(Math.PI*u)**1.25*sh.h*ease((contact[j]-.05)/.5)
    if(u===1){l.shift=null;l.after=.046;l.anchor.copy(ball)}
   }else{
    if(l.w===0)l.anchor.copy(ball)
    offset.multiplyScalar(l.w*ikBlend)
    offset.y=y<-.0005?-.0001-y:Math.max(-.041,-y)*l.w*ikBlend
   }
   // Smoothly bound the positional correction when the requested stance
   // exceeds the leg's functional reach, while keeping the sole above deck.
   const len=Math.hypot(offset.x,offset.z)
   const turning=ease((Math.abs(this.twist)-.08)/.56)
   const limit=.164+.138*ease((2.18-speed)/.86)+.112*turning*ease((3.25-speed)/1.65)
   if(len>limit){
    const k=(limit+.059*Math.tanh((len-limit)/.059))/len
    offset.x*=k;offset.z*=k
   }
   if(!this.action&&!dash&&targetY>.0005)offset.y=Math.max(offset.y,targetY-y)
   if(!this.action&&!dash&&speed<2.05&&offset.lengthSq()>.0025){
    const hip=l.upper.getWorldPosition(dir()),knee=l.lower.getWorldPosition(dir()),ankle=l.foot.getWorldPosition(dir())
    const a=hip.distanceTo(knee),b=knee.distanceTo(ankle)
    const step=hip.sub(ankle).sub(offset)
    // Preserve some flexion at full reach. A straight knee can no longer
    // keep a loaded boot down and a hovering boot cannot brake the body.
    const h=Math.sqrt(Math.max(0,a*a+b*b+1.90*a*b-step.x*step.x-step.z*step.z))
    needed=Math.max(needed,(step.y-h)*ease((2.05-speed)/.64))
   }
   if(dash&&this.dash.replant&&this.dash.t<.25){
    // Roll onto the receiving shoe, unweight the other, then hand both
    // legs back to the authored air pose before its landing.
    const d=this.dash,t=d.t,o=d.replant[j]
    if(j===d.supportIndex){
     const u=clamp((t-.106)/.141)
     const v=clamp(t/.1)
     const end=o.ball.clone().lerp(o.finish,ease(v))
     offset.copy(end).sub(ball).multiplyScalar(1-ease(u))
     const lift=o.y*(1-ease(v))+.03*Math.sqrt(o.press)*Math.sin(Math.PI*v)
     offset.y=Math.max(y*ease(u),lift,.045*Math.sin(Math.PI*u)**2)-y
    }else{
     const u=clamp(t/.156)
     offset.y=Math.max(offset.y,.052*Math.sin(Math.PI*u)**2-y)
    }
   }
   l.delta=offset
  }
  this.stanceBias=this.action||dash ? 0 :
   Math.max(this.stanceBias-dt*.46,Math.min(needed,.074,this.stanceBias+dt*.76))
  if(this.stanceBias>.0001){
   this.pose.r.y-=this.stanceBias
   this.root.position.y=this.pose.r.y;this.root.updateMatrixWorld(true)
   for(const l of this.legs)l.delta.y+=this.stanceBias
  }
  for(const l of this.legs){
   if(l.delta.lengthSq()>.0000001)this.solveLeg(l,l.delta)
   this.anchor(l.s+'Ball',l.previous)
  }
 }
 solveLeg(l,delta){
  const hip=l.upper.getWorldPosition(dir()),knee=l.lower.getWorldPosition(dir()),ankle=l.foot.getWorldPosition(dir())
  const a=knee.distanceTo(hip),b=knee.distanceTo(ankle)
  const axis=ankle.clone().add(delta).sub(hip)
  const len=clamp(axis.length(),Math.abs(a-b)+.00001,a+b-.00001)
  axis.normalize()
  const height=(a*a+len*len-b*b)/(2*len),depth=Math.sqrt(Math.max(0,a*a-height*height))
  // Parallel transport the knee pole. Projecting the old knee directly onto
  // the new plane flips it when the target crosses the thigh axis.
  const old=ankle.clone().sub(hip).normalize()
  const pole=knee.clone().sub(hip);pole.addScaledVector(old,-pole.dot(old))
  pole.applyQuaternion(q().setFromUnitVectors(old,axis))
  if(pole.lengthSq()<1e-8)return
  const bend=hip.clone().addScaledVector(axis,height).addScaledVector(pole.normalize(),depth)
  const end=hip.clone().addScaledVector(axis,len)
  const org=l.foot.getWorldQuaternion(q())
  function aim(bone,child,here,there){
   const from=child.getWorldPosition(dir()).sub(here).normalize()
   const rot=q().setFromUnitVectors(from,there.clone().sub(here).normalize())
   let world=bone.getWorldQuaternion(q()).premultiply(rot)
   bone.quaternion.copy(bone.parent.getWorldQuaternion(q()).invert().multiply(world))
   bone.updateMatrixWorld(true)
  }
  aim(l.upper,l.lower,hip,bend);aim(l.lower,l.foot,bend,end)
  l.foot.quaternion.copy(l.lower.getWorldQuaternion(q()).invert().multiply(org))
  l.foot.updateMatrixWorld(true)
 }
}
