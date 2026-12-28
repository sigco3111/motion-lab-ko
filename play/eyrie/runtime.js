import {Vector3, Quaternion, MathUtils, Matrix4, Euler} from 'three'
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z)
const up=V(0,1,0),temp=V(),zaxis=V(0,0,1),xaxis=V(1,0,0)
const {clamp,lerp,degToRad:rad}=MathUtils
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)}
const damp=(val,to,s,dt)=>lerp(val,to,1-Math.exp(-s*dt))
const norm=a=>Math.atan2(Math.sin(a),Math.cos(a))
const fract=x=>x-Math.floor(x)
const closest=(a,b,d)=>a+clamp(norm(b-a),-d,d)
const heading=t=>V(Math.sin(t),0,Math.cos(t))
const space=(dx,dz,h)=>V(Math.cos(h)*dx+Math.sin(h)*dz,0,Math.cos(h)*dz-Math.sin(h)*dx)
const soles=['LeftFrontToe','RightFrontToe','LeftBackToe','RightBackToe']
const short={Walk:.25,Gallop:.19,Idle:.26,TurnLeft:.23,TurnRight:.23,PivotLeft:.13,PivotRight:.13,Glide:.39,Swoop:.36,Beat:.28}
const actions=['Fire','Flare','Roar','Launch','Crown','Takeoff','Land']
class Pose {
 constructor(n){this.q=new Float32Array(4*n);this.root=V();this.bellows=0;this.glow=0;this.jet=0}
 copy(r){this.q.set(r.q);this.root.copy(r.root);this.bellows=r.bellows;this.glow=r.glow;this.jet=r.jet;return this}
 blend(b,k){
   for(let j=0;j<this.q.length;j+=4)Quaternion.slerpFlat(this.q,j,this.q,j,b.q,j,k)
   this.root.lerp(b.root,k);this.bellows=lerp(this.bellows,b.bellows,k)
   this.glow=lerp(this.glow,b.glow,k);this.jet=lerp(this.jet,b.jet,k)
   return this
 }
}
function compile(clip,extra,bones){
 const byName=Object.fromEntries(bones.map((b,i)=>[b.name,i]))
 const n=bones.length*4
 const m=extra.times.length
 const rot=new Float32Array(n*m)
 let root
 const found=new Set()
 for(const tr of clip.tracks){
  let i=tr.name.lastIndexOf('.')
  const field=tr.name.slice(i+1),id=byName[tr.name.slice(0,i)]
  if(id==null)continue
  if(field==='position'&&id===0)root=tr.values
  if(field!=='quaternion')continue
  if(tr.times.length!==m)throw Error('Misaligned rotation in '+clip.name)
  for(let j=0;j<m;j++)rot.set(tr.values.subarray(j*4,j*4+4),n*j+id*4)
  found.add(id)
 }
 if(!root||found.size!==bones.length)throw Error('Incomplete pose in '+clip.name+' · '+found.size)
 const dur=clip.duration, ix=t=>clamp(t/dur,0,1)*(m-1)
 function sample(t,p){
  const r=ix(t),i=Math.min(r|0,m-2),s=r-i,j=i+1
  for(let a=0;a<n;a+=4)Quaternion.slerpFlat(p.q,a,rot,n*i+a,rot,n*j+a,s)
  p.root.fromArray(root,i*3).lerp(temp.fromArray(root,j*3),s)
  p.bellows=extra.bellows?lerp(extra.bellows[i],extra.bellows[j],s):0
  p.glow=extra.glow?lerp(extra.glow[i],extra.glow[j],s):0
  p.jet=extra.flame?lerp(extra.flame[i],extra.flame[j],s):0
  return p
 }
 const path=(t,out)=>{
  if(!extra.travel)return out.set(0,0,0)
  const w=ix(t),l=Math.min(w|0,m-2)
  return out.fromArray(extra.travel[l]).lerp(temp.fromArray(extra.travel[l+1]),w-l)
 }
 const angle=t=>{
  if(!extra.yaw)return 0
  const w=ix(t),l=Math.min(w|0,m-2)
  return rad(lerp(extra.yaw[l],extra.yaw[l+1],w-l))
 }
 const feet=t=>extra.stance?extra.stance[Math.round(ix(t))]:0
 return {dur,sample,path,angle,feet,extra}
}
export function createMount(model,meta,world,fires,audio,notify){
 const root=model.scene,meshes=[]
 root.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o)})
 const bones=meshes[0].skeleton.bones
 const B=Object.fromEntries(bones.map(b=>[b.name,b]))
 const clips={}
 for(const c of model.animations)clips[c.name]=compile(c,meta[c.name],bones)
 const pose=new Pose(bones.length),initial=new Pose(bones.length),tmp=new Pose(bones.length)
 const position=V(),velocity=V(),orient=new Euler(0,0,0,'YXZ'),before=V()
 const origin=V(),a=V(),b=V(),center=V(),look=V()
 const left=V(),right=V(),jaw=V(),mouth=V(),axis=V(),head=V(),thorax=V()
 const feet=soles.map(()=>V())
 const tv=V(),qv=new Quaternion(),inverse=new Quaternion()
 const mouthOffsets=model.parser.json.asset.extras.muzzle
 const U=V().fromArray(mouthOffsets.Head.local),L=V().fromArray(mouthOffsets.Jaw.local)
 const aux={}
 let name='Idle',timer=0,elapsed=0,air=false,yaw=0,bank=0,pitch=0,move=0,next=null
 let fromYaw=0,forwardSpeed=0,airjet=0,snap=0,stance=0,wind=0,home=false
 let mode='ground',phase=0,progress=0,hover=0,sizzle=0,pivotHold=null
 let age=100,fade=.2,footCooldown=[0,0,0,0],gate=0,loop=0,got=0,impact=0
 let followBias=0,prevAir=false,landing=null,elapsedFlight=0
 const markers=new Set(),flightDir=V(),target=V()
 const steering={left:false,right:false,forward:false,back:false,sprint:false,jet:false}
 let anchorClock=0,alive=false
 const at=(bone,d)=>B[bone].getWorldPosition(d)
 const localRoll=(node,axis,angle)=>{
  if(Math.abs(angle)<1e-7)return
  // Put axis into the parent bind frame using the inverse world orientation.
  node.parent.getWorldQuaternion(inverse).invert()
  tv.copy(axis).applyQuaternion(inverse).normalize()
  node.quaternion.premultiply(qv.setFromAxisAngle(tv,angle))
 }
 function publish(step=0){
  root.position.copy(position)
  root.rotation.copy(orient.set(-pitch,yaw,bank,'YXZ'))
  for(let i=0;i<bones.length;i++)bones[i].quaternion.fromArray(pose.q,i*4)
  bones[0].position.copy(pose.root)
  for(const mesh of meshes)if(mesh.morphTargetInfluences)mesh.morphTargetInfluences[0]=pose.bellows
  if(Math.abs(wind)>.008||airjet>.001){
   root.updateWorldMatrix(true,false)
   const h=heading(yaw),d=space(1,0,yaw)
   if(Math.abs(wind)>.008){
    // Gaze leads a flight turn while the heavy distal tail trails the bank.
    for(let i=0;i<7;i++)localRoll(B['Neck0'+i],up,wind*.029)
    localRoll(B.Head,up,wind*.039)
    if(air)localRoll(B.Head,h,-bank*.66)
    for(const n of bones)if(n.name.startsWith('Tail')&&!n.name.includes('Fin'))localRoll(n,up,wind*.012)
   }
   if(airjet>.001){
    for(let i=0;i<7;i++)localRoll(B['Neck0'+i],d,.072*airjet)
    localRoll(B.Head,d,-.16*airjet)
    localRoll(B.Jaw,d,.625*airjet)
   }
  }
  root.updateMatrixWorld(true)
  at('Chest',thorax);at('Head',head);at('Jaw',jaw)
  left.copy(U).applyMatrix4(B.Head.matrixWorld);right.copy(L).applyMatrix4(B.Jaw.matrixWorld)
  mouth.lerpVectors(left,right,.5);axis.subVectors(mouth,jaw).normalize()
  aux.aperture=left.distanceTo(right)
  mouth.addScaledVector(axis,.069)
  for(let k=0;k<4;k++){at(soles[k],feet[k]);feet[k].y-=.106}
  aux.jet=Math.max(pose.jet,ease((airjet-.31)/.68))
  aux.glow=Math.max(pose.glow,airjet*.75)
  aux.heat=pose.bellows
 }
 function cue(tag,k,time,fn){
   if(!markers.has(tag)&&k>=time){markers.add(tag);fn()}
 }
 function finish(){
   const last=name
   if(last==='Takeoff'||last==='Launch'){
    mode='air';air=true;forwardSpeed=last==='Launch'?14:8
    elapsedFlight=0;hover=last==='Launch'?0:.6
    start(last==='Launch'?'Glide':'Beat',last==='Takeoff'?0:.24)
   }else {
    if(last==='Land'){home=false;air=false;bank=pitch=wind=0;forwardSpeed=0;landing=null;notify('Back on the Weir')}
    mode='ground';start('Idle',last==='Land'||last==='Roar'||last.startsWith('Pivot')?0:.28)
   }
   const queued=next;next=null
   if(queued)trigger(queued)
 }
 function start(n,duration=.2,phase=0){
  if(!clips[n])return
  initial.copy(pose);name=n;timer=phase*clips[n].dur;age=0;fade=duration
  origin.copy(position);fromYaw=yaw;markers.clear()
  if(n==='Takeoff'||n==='Launch'){mode='lifting';home=false;landing=null}
  if(n==='Land')mode='landing'
  if(n==='Fire'||n==='Crown'||n==='Roar'||n==='Flare')mode='cast'
  if(n.startsWith('Pivot'))mode='pivot'
  if(n==='Launch'||n==='Takeoff')audio.cue('launch',.83,thorax)
 }
 function reset(){
  position.set(0,0,0);velocity.copy(position);origin.copy(position)
  name='Idle';timer=elapsed=yaw=bank=pitch=wind=airjet=gate=got=loop=0
  age=90;landing=next=pivotHold=null;air=home=false;mode='ground'
  impact=hover=snap=followBias=sizzle=forwardSpeed=0
  markers.clear();footCooldown.fill(0);for(const k of Object.keys(steering))steering[k]=false
  clips.Idle.sample(0,pose);initial.copy(pose);publish()
  stance=clips.Idle.feet(0);fires.reset()
 }
 function trigger(k){
  if(k==='Space')k=air||mode==='lifting'?'Return':'Takeoff'
  if(k==='Fire'&&mode==='air'){sizzle=1.75;return}
  if(k==='Return'&&mode==='air'){
    home=!home;landing=null;notify(home?'Returning to the court  ·  Space to cancel':'Free flight');return
  }
  if(mode!=='ground'&&mode!=='air'){
    next=k;notify('Next  ·  '+(k==='Takeoff'?'Take flight':k));return
  }
  if(k==='Return'||k==='Land')return
  if(air){notify('Land on the court to use this move');return}
  if(!actions.includes(k)||!clips[k])return
  next=null
  start(k,k==='Takeoff'?.13:k==='Fire'?.23:.21)
 }
 function surface(){
  position.y=0
  const r=Math.hypot(position.x,position.z)
  if(r>35.7)position.multiplyScalar(35.7/r)
  // Keep the shoulders as well as the hips away from the stone rims.
  const front=heading(yaw)
  for(const offset of [-.05,1.82,3.2]){
   center.copy(position).addScaledVector(front,offset);look.copy(center)
   fires.resolve(center,offset===3.2?.92:1.18,true)
   center.sub(look);center.y=0;position.add(center)
  }
 }
 function shift(t0,t1,rate=1){
  const c=clips[name]
  const reset=c.angle(t0)
  c.path(t1,a).sub(c.path(t0,b))
  a.applyAxisAngle(up,yaw-reset);a.x*=rate;a.z*=rate
  position.add(a);yaw+=c.angle(t1)-reset
 }
 function walk(dt,d,forward,back,run){
   if(!forward&&(Math.abs(d)>.2||back)){
    let side=d||1
    if(back)pivotHold=yaw+Math.PI*side
    start(side>0?'PivotLeft':'PivotRight',name==='Idle'?.082:.16);return
   }
   let n=!forward?'Idle':run?'Gallop':Math.abs(d)>.3?(d>0?'TurnLeft':'TurnRight'):'Walk'
   if(n!==name){
    const p=name!=='Idle'&&n!=='Idle'?timer/clips[name].dur:0
    start(n,short[n],p)
   }
   const c=clips[n],p0=timer
   const speed=n==='Idle'?1:run?1.17:1.19
   let nt=p0+dt*speed
   if(nt>=c.dur){shift(p0,c.dur);nt-=c.dur;shift(0,nt)}else shift(p0,nt)
   timer=nt
   if(run&&d&&n==='Gallop'){
    const prev=heading(yaw)
    yaw+=d*dt*.90
    position.addScaledVector(prev.sub(heading(yaw)),1.16)
   }
   wind=damp(wind,d*(run?.96:.39),6,dt)
   surface()
 }


 // Air uses the actual wing loop. The fixed court has a short final approach,
 // with enough room for the full claw plant and the folded-wing braking pose.
 function fly(dt,d,rise,run){
   elapsedFlight+=dt
   const r=Math.hypot(position.x,position.z)
   const bearing=Math.atan2(-position.x,-position.z)
   let lift=rise*.65, speed=run?35:18,turn=d, nose=0
   const ceiling=117
   if(!home&&r>251){
     const k=ease((r-251)/37)
     let correction=norm(bearing-yaw)
     if(Math.abs(correction)>2.7)correction=Math.sign(d||wind||1)*3
     turn=lerp(turn,clamp(correction*1.1,-1,1),k)
     speed=lerp(speed,14,k)
   }
   if(home){
     // A rider may call for a landing straight above the court, still
     // climbing. Fly a descending turn before committing to the short glide.
     // Reserve both the glide and the full roll-out for the landing clip.
     const lead=heading(yaw).multiplyScalar(12.75+Math.max(forwardSpeed-8,0)*.4).add(position)
     const clear=Math.hypot(lead.x,lead.z)<24.2
     const near=r<19 && position.y<10.6 && forwardSpeed<14.5 && Math.abs(pitch)<.583 && clear
     if(near&&!landing)landing={dir:yaw,at:position.clone(),duration:Math.max(.9,Math.abs(position.y-3.30)/6.1),age:0}
     if(landing){
       const f=ease((landing.age+=dt)/landing.duration)
       turn=lift=0;speed=lerp(7.2,4.32,f)
       position.y=lerp(landing.at.y,3.3,f)
       nose=lerp(-.18,0,f)
       if(f>=1&&Math.abs(bank)<.065){
         position.y=3.3;bank=0;pitch=0;airjet=sizzle=0;air=false
         start('Land',.24);return
       }
     }else{
       let delta=norm(bearing-yaw)
         if(Math.abs(delta)>2.89&&Math.abs(wind)>.15)delta=Math.sign(wind)*3.1
       turn=clamp(delta*1.75,-1,1)
       speed=lerp(8,32,ease((r-25)/55))*lerp(1,.24,ease(Math.abs(delta)*.76))
       const approach=3.3+Math.max(0,r-20)*.63
       const cruise=Math.max(38,world.heightAt(position.x,position.z)+11)
       const goal=r<55?approach:Math.min(approach,Math.max(cruise,Math.min(position.y,82)))
       lift=clamp((goal-position.y)*.105,-.66,.72)
         if(r<32&&position.y>10.54){
           const arc=Math.sign(delta||wind||1)
           turn=arc*clamp(1-(r-11)*.032,.67,1)
           speed=10.38;lift=-.63
         }
       if(r>72&&position.y<30)lift=.68
     }
   }else{
     // Climb cleanly off the platform, then relax to a level glide.
     const climb=elapsedFlight<2.6?.47*(1-ease((elapsedFlight-1.6))):0
     if(!rise)lift+=climb
     if(r<39.8&&rise<0&&position.y<12)lift=Math.max(lift,clamp((3.65-position.y)*.17,-.52,.36))
     if(!rise&&position.y<13)lift+=.22*ease((13-position.y)/9)
     if(position.y>ceiling-10)lift=Math.min(lift,(ceiling-position.y)*.064)
   }
   wind=damp(wind,turn,4.1,dt)
   yaw+=dt*(run&&!home?.876:1.16)*wind
   // The body leans into the curve. The neck compensates in publish().
   bank=damp(bank,-wind*(run?.94:.79),4.25,dt)
   pitch=damp(pitch,landing?nose:lift,3.23,dt)
   forwardSpeed=damp(forwardSpeed,speed,home?2.5:1.8,dt)
   flightDir.copy(heading(yaw)).multiplyScalar(Math.cos(pitch))
   flightDir.y=landing?0:Math.sin(pitch)
   position.addScaledVector(flightDir,forwardSpeed*dt)
   position.y=Math.min(ceiling,position.y)
   const radius=Math.hypot(position.x,position.z)
   if(radius>world.radius){
     position.z*=world.radius/radius;position.x*=world.radius/radius
   }
   a.copy(position);a.y+=1.77
   const spread=Math.min(elapsedFlight*3,1)*(landing?0:1)
   let hit=world.resolve(a,3.88+1.08*spread)
   if(!hit)hit=fires.resolve(a,2.3,false)
   if(hit){
    position.copy(a);position.y-=1.77
    if(hit.normal?.y>.58) pitch=damp(pitch,Math.max(.035,pitch),5.8,dt)
    else if(hit.normal){
      forwardSpeed=Math.max(6,forwardSpeed-dt*27)
      const avoid=Math.sign(space(1,0,yaw).dot(hit.normal))||1
      if(!turn||home)yaw+=dt*avoid*1.42
    }
    if(impact<=0&&hit.depth>.06){
     audio.cue('impact',.28,thorax);impact=1
    }
   }
   sizzle=Math.max(0,sizzle-dt)
   airjet=damp(airjet,((steering.jet||sizzle>0)&&!home)?1:0,8.7,dt)
   let flap=lift>.165||forwardSpeed<12||elapsedFlight<1.0||landing||hover>0
   const dive=!flap&&(lift<-.18||run&&!home)
   const nextAir=flap?'Beat':dive?'Swoop':'Glide'
   const c=clips[name],u=timer/c.dur
   // On release, finish the power stroke before shifting into a glide.
   if(name!==nextAir&&(name!=='Beat'||u>.48||u<.05)){
     start(nextAir,nextAir==='Beat'?.355:.395,nextAir==='Beat'?.739:0)
   }
   const rate=name==='Beat'?(run?1.14:1):1
   timer+=dt*rate
   if(timer>=clips[name].dur){timer-=clips[name].dur;markers.clear()}
   if(name==='Beat')cue('stroke',timer,.155,()=>audio.wing(.83,thorax))
   if(!home&&world.gates.length){
     const g=world.gates[gate]
     const begin=a.subVectors(before,g.center).dot(g.normal)
     const end=b.subVectors(position,g.center).dot(g.normal)
     if(begin*end<=0&&begin!==end&&b.length()<g.radius-1.85){
       ++got;gate=(gate+1)%world.gates.length
       if(gate===0)loop++
       audio.cue('gate',1,g.center)
       notify(gate?g.name+'   ·   '+gate+' / '+world.gates.length:'Circuit complete  ·  '+loop)
     }
   }
 }
 const scalar=(arr,u)=>{
   if(!arr)return 0
   const r=clamp(u,0,1)*(arr.length-1),i=Math.min(r|0,arr.length-2)
   return lerp(arr[i],arr[i+1],r-i)
 }
 function offset(c,t){
   const f=t/c.dur
   progress=scalar(c.extra.progress,f)
   const elevation=scalar(c.extra.elevation,f)
   if(c.extra.progress||c.extra.elevation){
     position.copy(origin).addScaledVector(heading(fromYaw),progress);position.y+=elevation
   }
   return elevation
 }
 function compose(){
  const c=clips[name]
  c.sample(timer,tmp)
  if(c.extra.progress||c.extra.elevation){
   tmp.root.z-=scalar(c.extra.progress,timer/c.dur)
   tmp.root.y-=scalar(c.extra.elevation,timer/c.dur)
  }
  if(fade>0&&age<fade)pose.copy(initial).blend(tmp,ease(age/fade))
  else pose.copy(tmp)
  publish()
 }
 function perform(dt){
   const c=clips[name],prior=timer
   timer=Math.min(c.dur,timer+dt)
   const u=timer/c.dur
   if(c.extra.travel)shift(prior,timer)
   if(c.extra.progress||c.extra.elevation)offset(c,timer)
   if(!['Launch','Crown','Takeoff','Land'].includes(name))surface()
   wind=damp(wind,0,7,dt);pitch=damp(pitch,0,9,dt);bank=damp(bank,0,9,dt)
   const buffet=(k,v,dust)=>cue('w'+k,u,k,()=>{
    audio.wing(v,thorax);if(dust)world.wash(position,9.4,dust)
   })
   if(name==='Takeoff'){buffet(.331,1,1)}
   if(name==='Launch'){buffet(.428,1,.85);buffet(.706,.9,.18);buffet(.936,.87,0)}
   if(name==='Crown'){buffet(.292,.92,.8);buffet(.502,1,.34);buffet(.733,.97,.61)}
   if(name==='Land'){
    buffet(.118,.92,.15)
    cue('landing',u,.544,()=>{audio.land(1,position);world.wash(position,10,1);impact=.59})
   }
   if(name==='Roar'||name==='Flare'){
     cue('roar',u,name==='Roar'?.316:.384,()=>audio.cue('roar',.95,head))
   }
   if(name==='Crown')cue('landing',u,.792,()=>{audio.land(.75,position);world.wash(position,9,.79)})
   if(name==='Fire')buffet(.214,.5,.21)
 }
 function step(dt,input={}){
    if(dt<=0)return
    before.copy(position);elapsed+=dt;age+=dt
    impact=Math.max(0,impact-dt);hover=Math.max(0,hover-dt)
    for(const k of Object.keys(steering))steering[k]=!!input[k]
    const d=(input.left?1:0)-(input.right?1:0),rise=(input.forward?1:0)-(input.back?1:0)
    const isAction=mode!=='ground'&&mode!=='air'
    if(isAction)perform(dt)
    else if(mode==='ground'){
      if(pivotHold!=null&&!d&&!input.forward&&Math.abs(norm(yaw-pivotHold))>.25){
       const k=norm(pivotHold-yaw)
       start(k>0?'PivotLeft':'PivotRight',.079)
      }else{
       pivotHold=null;walk(dt,d,input.forward,input.back,input.sprint)
      }
    }else fly(dt,d,rise,input.sprint)
    velocity.subVectors(position,before).divideScalar(dt)
    compose()
    const mask=clips[name].feet(timer)
    for(let j=0;j<4;j++){
     footCooldown[j]-=dt
     if((mask&~stance)&(1<<j)&&footCooldown[j]<=0&&feet[j].y<.35){
       const k=name==='Gallop'?.95:name==='Walk'?.64:.53,dir=heading(yaw)
       audio.footstep(feet[j],dir,k,j>1);world.step(feet[j],dir,k,j>1)
       footCooldown[j]=.24
     }
    }
    stance=mask
    if(isAction&&timer>=clips[name].dur-1e-6)finish()
 }
 function seek(n,t,anchor=V(),angle=0){
   if(!clips[n])throw Error('Missing clip '+n)
   name=n;timer=clamp(t,0,clips[n].dur);elapsed=timer;fade=0;age=10
   airjet=wind=bank=pitch=0;air=false;mode='study'
   origin.copy(anchor);position.copy(origin);fromYaw=yaw=angle
   const c=clips[n]
   if(c.extra.travel)shift(0,timer)
   offset(c,timer);compose();velocity.set(0,0,0)
 }
 reset()
 return {root,bones,B,clips,meshes,position,velocity,head,thorax,mouth,axis,feet,aux,
   step,seek,trigger,reset,forward:()=>heading(yaw),
   get name(){return name},get mode(){return mode},get air(){return air},get home(){return home},
   get yaw(){return yaw},get pitch(){return pitch},get bank(){return bank},get speed(){return forwardSpeed},
   get t(){return timer},get time(){return elapsed},get gate(){return gate},get passed(){return got},
   get impact(){return impact},get queued(){return next}}
}

