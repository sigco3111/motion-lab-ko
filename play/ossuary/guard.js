// Material-space poses and measured footfalls from Vigil's motion library.
// The steel and articulated hands are carried by one closed kinematic chain.
import * as T from 'three'
const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion()
const up=V(0,1,0),tmp=V(),tv=V(),qt=Q(),b0=V(),b1=V()
const {lerp,clamp}=T.MathUtils
const ease=t=>(t=clamp(t,0,1),t*t*(3.-2.*t))
const field=(x,z,a,out=V())=>out.set(Math.cos(a)*x+Math.sin(a)*z,0,Math.cos(a)*z-Math.sin(a)*x)
const LOOP=new Set(['Walk','Run','Back','Left','Right'])
const entry={Walk:'WalkIn',Back:'BackIn',Run:'Charge',Left:'LeftIn',Right:'RightIn'}
const exit={Walk:'WalkOut',Back:'BackOut',Left:'LeftOut',Right:'RightOut'}
const blows=new Set(['Eclipse','Toll','Requiem'])
function compile(model,meta){
 const bones=[],slots={},clips={}
 model.scene.traverse(o=>{if(o.isBone){slots[o.name]=bones.length;bones.push(o)}})
 const pos=['Hips','LeftPauldron','RightPauldron'].map(n=>bones[slots[n]])
 function blank(){return {r:new Float32Array(4*bones.length),p:pos.map(()=>V())}}
 function save(pose){
   bones.forEach((b,i)=>b.quaternion.toArray(pose.r,4*i))
   pos.forEach((b,i)=>pose.p[i].copy(b.position))
 }
 const ref=blank();save(ref)
 for(const clip of model.animations){
   const m=meta.clips[clip.name],end=m.frames-1,cols=bones.length*4
   const rot=new Float32Array((end+1)*cols),moves=[]
   for(let i=0;i<=end;i++)rot.set(ref.r,i*cols)
   for(const tr of clip.tracks){
     const k=tr.name.lastIndexOf('.'),field=tr.name.slice(k+1),id=slots[tr.name.slice(0,k)]
     if(id==null)continue
     if(tr.times.length!==m.frames)throw Error('Unexpected sample spacing '+clip.name+' '+tr.name)
     if(field==='quaternion')for(let i=0;i<=end;i++)rot.set(tr.values.subarray(i*4,i*4+4),i*cols+4*id)
     if(field==='position')moves[pos.indexOf(bones[id])]=tr.values
   }
   if(!moves[0])throw Error('Missing pelvis track')
   const path=(i,v)=>{i=clamp(i,0,end);const j=Math.min(end-1,i|0);return v.fromArray(m.travel[j]).lerp(tmp.fromArray(m.travel[j+1]),i-j)}
   const turn=i=>{i=clamp(i,0,end);const j=Math.min(end-1,i|0);return lerp(m.yaw[j],m.yaw[j+1],i-j)}
   const pose=(f,from,alpha)=>{
     const j=clamp(f|0,0,end-1),a=clamp(f-j,0,1)
     for(let i=0;i<bones.length;i++){
       const offset=j*cols+4*i,b=bones[i]
       b.quaternion.fromArray(rot,offset).slerp(qt.fromArray(rot,offset+cols),a)
       if(alpha<1)b.quaternion.slerp(qt.fromArray(from.r,4*i),1-alpha)
     }
     for(let i=0;i<pos.length;i++){
       const values=moves[i]
       if(!values)continue
       const v=pos[i].position
       v.fromArray(values,j*3).lerp(tmp.fromArray(values,j*3+3),a)
       if(alpha<1)v.lerp(from.p[i],1-alpha)
     }
   }
   clips[clip.name]={pose,path,turn,m,end,fps:m.fps,travel:m.space!=='world'}
 }
 return {bones,slots,clips,blank,save}
}
function grasp(root,B){
 const hand=B.LeftHand,fore=B.LeftForeArm,arm=B.LeftArm,steel=root.getObjectByName('Meridian')
 // The second wrist's pose in sword space is measured once in guard.
 const socket=new T.Matrix4().copy(steel.matrixWorld).invert().multiply(hand.matrixWorld)
 const h=V(),elbow=V(),end=V(),target=V(),wanted=V(),a=V(),b=V(),x=V(),y=V(),delta=V(),scale=V()
 const rot=Q(),q=Q(),inv=Q(),pose=new T.Matrix4()
 const upper=fore.position.length(),lower=hand.position.length()
 function swing(j,p,start,dest){
   inv.setFromRotationMatrix(j.parent.matrixWorld).invert()
   a.subVectors(start,p).normalize().applyQuaternion(inv)
   b.subVectors(dest,p).normalize().applyQuaternion(inv)
   q.setFromUnitVectors(a,b)
   j.quaternion.premultiply(q)
   j.updateMatrixWorld(true)
 }
 function close(){
   pose.multiplyMatrices(steel.matrixWorld,socket)
   pose.decompose(target,rot,scale)
   h.setFromMatrixPosition(arm.matrixWorld)
   elbow.setFromMatrixPosition(fore.matrixWorld)
   end.setFromMatrixPosition(hand.matrixWorld)
   const error=end.distanceTo(target)
   if(error>1e-6){
    x.subVectors(target,h)
    const d=clamp(x.length(),.00001,upper+lower-.0000001);x.normalize()
    const u=(d*d+upper*upper-lower*lower)/(2*d)
    y.subVectors(elbow,h);y.addScaledVector(x,-x.dot(y)).normalize()
    wanted.copy(h).addScaledVector(x,u).addScaledVector(y,Math.sqrt(Math.max(0,upper*upper-u*u)))
    swing(arm,h,elbow,wanted)
    end.setFromMatrixPosition(hand.matrixWorld)
    elbow.setFromMatrixPosition(fore.matrixWorld)
    swing(fore,elbow,end,target)
   }
   hand.quaternion.setFromRotationMatrix(fore.matrixWorld).invert().multiply(rot)
   hand.updateMatrixWorld(true)
   return [error,V().setFromMatrixPosition(hand.matrixWorld).distanceTo(target)]
 }
 return close
}
export function createGuard(model,meta,arena,sound,notify){
 const root=model.scene,{bones,slots,clips,blank,save}=compile(model,meta)
 const B=Object.fromEntries(bones.map(b=>[b.name,b]))
 const blade=root.getObjectByName(meta.sword.node)
 const from=blank(),base=V(),offset=V(),pos=V(),hips=V(),velocity=V(),last=V(),front=V()
 const feet=[V(),V()],heel=[V(),V()],ball=[V(),V()],tip=V(),hilt=V(),axis=V(),sharp=V(),face=V(),left=V(),right=V()
 const holdTimes=[-1,-1]
 let frame=0,name='Idle',yaw=0,blend=0,age=1,time=0,next=null,brake=null,button=false,contact=0,room=0
 let desired=null,turnRequest=0,foot=0,pending=0,previous=-1,stiff=0,urgent=false
 let close=null,gap=0,slip=0,impact=0,attackStart=0
 const forward=()=>field(0,1,yaw,front)
 function place(side,label,out){
   const {node,xyz}=meta.landmarks[side+label];out.fromArray(xyz).applyMatrix4(B[node].matrixWorld)
 }
 function publish(){
   const clip=clips[name]
   clip.pose(frame,from,blend>1e-7?ease(age/blend):1)
   root.position.copy(base);root.rotation.set(0,yaw,0)
   root.updateMatrixWorld(true)
   if(close){
     const v=close();gap=v[1];slip=v[0]
   }
   hips.setFromMatrixPosition(B.Hips.matrixWorld)
   pos.copy(hips);pos.y=0
   for(let i=0;i<2;i++){
     const s=i?'Right':'Left'
     place(s,'Ball',ball[i]);place(s,'Heel',heel[i])
     feet[i].copy(ball[i].y<heel[i].y?ball[i]:heel[i])
   }
   const p=meta.sword.landmarks
   tip.fromArray(p.Tip).applyMatrix4(blade.matrixWorld)
   hilt.fromArray(p.Hilt).applyMatrix4(blade.matrixWorld)
   left.fromArray(p.LeftGrip).applyMatrix4(blade.matrixWorld)
   right.fromArray(p.RightGrip).applyMatrix4(blade.matrixWorld)
   axis.subVectors(tip,hilt).normalize();sharp.set(1,0,0).transformDirection(blade.matrixWorld)
   face.set(0,0,1).transformDirection(blade.matrixWorld);forward()
 }
 function start(n,at=0,fade=0){
   if(!clips[n])throw Error('Unavailable motion '+n)
   if(fade>0)save(from)
   name=n;frame=at;blend=fade;age=0;contact=0;previous=at-1e-4;brake=null
   const c=clips[n]
   while(contact<c.m.contacts.length&&c.m.contacts[contact].frame<at-1e-5)contact++
   if(n==='Ready')sound.cue('guard',.75,pos)
   if(blows.has(n))attackStart=time
 }
 function reset(){
   name='Idle';frame=yaw=blend=time=contact=stiff=impact=0;age=1;attackStart=-5
   base.set(0,0,0);next=brake=desired=null;button=urgent=false;turnRequest=0;holdTimes.fill(-1)
   publish()
   if(!close)close=grasp(root,B)
   last.copy(pos);velocity.set(0,0,0)
 }
 function commit(n){
   // Root motion remains in the clip until its last sample. Fold only its
   // horizontal exit transform into the gameplay placement before the next pose.
   const c=clips[n]
   if(!c.travel){
     offset.fromArray(c.m.exitOffset);offset.y=0
     // Rebase the saved transition pose as well. Otherwise a crossfade
     // from a world-space attack applies terminal travel twice.
     B.Hips.position.sub(offset)
     base.add(offset.applyAxisAngle(up,yaw));yaw+=c.m.exitYaw||0
   }
 }
 // Test where each move would actually put the actor. Leave room to finish
 // the next stride and brake instead of sliding in place against the rim.
 const runout={WalkIn:2.93,Charge:5.39,BackIn:-1.56,LeftIn:1.49,RightIn:-1.49,
               Run:3.48,Walk:2.24,Back:-1.22,Left:.98,Right:-.98,Requiem:2.21}
 function roomFor(n){
   const travel=clips[n].m.exitOffset
   const side=/^(Left|Right)/.test(n)
   const dist=runout[n]
   const x=dist&&side?dist:travel[0]
   const z=dist&&!side?dist:travel[2]
   const margin=n==='Requiem'?.47:n==='Toll'?2.4:n==='Eclipse'?2.24:1.72
   if(field(x,z,yaw,tv).add(base).length()<=arena.radius-margin)return null
   // Turning by the sign of the shortest angle is sufficient on the circle.
   // A pivot, short evade or weight shift never requires a redirect.
   if(dist===undefined&&!blows.has(n))return null
   const dir=Math.atan2(-base.x,-base.z)-yaw-Math.atan2(x,z)
   return Math.sin(dir)>=0?'PivotLeft':'PivotRight'
 }
 function fromGuard(n){
   const pivot=roomFor(n)
   if(pivot){
      if(blows.has(n))next=n
      start(pivot,0,.085)
      notify('Turning back into the court')
      return
   }
   start(n,0,name==='Idle'&&frame>.02?.153:.048)
 }
 function trigger(n){
   if(!clips[n])return
   if(name==='Idle')fromGuard(n)
   else{
    next=n
    notify('Next  ·  '+n)
   }
 }
 function course(input){
   const d=(input.left?1:0)-(input.right?1:0),f=(input.forward?1:0)-(input.back?1:0)
   if(!d)button=false
   if(!f&&input.sprint&&d&&!button){
     if(name==='Idle'||LOOP.has(name)){
       button=true;trigger(d>0?'PivotLeft':'PivotRight')
     }
   }
   turnRequest=f?d:0
   if(f)return f<0?'Back':input.sprint?'Run':'Walk'
   if(!d||input.sprint||button)return null
   return d>0?'Left':'Right'
 }
 function shift(c,t0,t1,dt){
   const a=c.turn(t0)
   offset.copy(c.path(t1,b1)).sub(c.path(t0,b0)).applyAxisAngle(up,yaw-a)
   base.add(offset);yaw+=c.turn(t1)-a
   if((LOOP.has(name)||['Charge','WalkIn','BackIn'].includes(name))&&turnRequest&&dt>0){
    // Turn around the nearer loaded forefoot rather than spinning at the hip.
    const p=feet[feet[0].y<feet[1].y?0:1]
    const delta=dt*turnRequest*(name==='Run'?1.91:1.46)
    tv.subVectors(base,p);tv.y=0
    base.add(tv.applyAxisAngle(up,delta).sub(b1.subVectors(base,p).setY(0)))
    yaw+=delta
   }
   if(!blows.has(name)){
     const h=arena.resolve(base,1.7)
     if(h&&name!=='Idle'&&!name.startsWith('Pivot')&&LOOP.has(name)){
       urgent=true
       if(!next){next=Math.sin(Math.atan2(-base.x,-base.z)-yaw)>0?'PivotLeft':'PivotRight';notify('Edge of the court')}
     }
   }
 }
 function touches(c){
   for(;contact<c.m.contacts.length;contact++){
    const e=c.m.contacts[contact]
    if(e.frame>frame+1e-5)break
    const i=e.side==='Left'?0:1
    if(e.event!=='strike'||holdTimes[i]>time||name==='Idle')continue
    const point=e.pivot==='heel'?heel[i]:feet[i]
    const force=name==='Run'?.87:blows.has(name)?.89:name.startsWith('Brake')?.96:.52
    holdTimes[i]=time+.112
    if(name!=='Eclipse')sound.footstep(point,front,force)
    arena.step(point,front,force)
   }
 }
 function finish(){
   const n=name,c=clips[n]
   commit(n)
   const exit=c.m.exit
   if(LOOP.has(n)){start(n,0);return}
   if(n==='Idle'){start('Idle',0);return}
   if(exit&&exit.clip!=='Idle'&&clips[exit.clip]){
     start(exit.clip,exit.sample);return
   }
   start('Idle',0,blows.has(n)?.175:0)
   urgent=false
   if(next){
     const q=next;next=null
     fromGuard(q)
     if(blows.has(n))blend=.17
   }
 }
 function stopPlan(c){
   if(name==='Run'){
    const l=clips.BrakeLeft?.m.entry.sample||0,r=clips.BrakeRight?.m.entry.sample||34
    const plans=[[l,'BrakeLeft'],[r,'BrakeRight']].map(([at,to])=>({at:at<frame-1e-5?at+c.end:at,to}))
    return plans.sort((a,b)=>a.at-b.at)[0]
   }
   const to=exit[name],toClip=clips[to]
   if(!toClip)return null
   const q=toClip.m.entry.sample
   return {at:q<frame-1e-5?q+c.end:q,to}
 }
 function step(dt,input={}){
  if(dt<=0)return
  time+=dt;age+=dt;impact=Math.max(0,impact-dt)
  last.copy(pos);desired=course(input)
  if(name==='Idle'){
   if(next){const n=next;next=null;fromGuard(n)}
   else if(desired)fromGuard(clips[entry[desired]]?entry[desired]:desired)
  }
  let c=clips[name]
  if(LOOP.has(name)){
    if(!next&&desired===name&&!brake){
      const pivot=roomFor(name)
      if(pivot){next=pivot;notify('Edge of the court')}
    }
    if(next||desired!==name){
      if(!brake)brake=stopPlan(c)
    }else brake=null
  }
  const end=brake?Math.min(c.end,brake.at):c.end
  let rate=1
  if(LOOP.has(name)&&brake)rate=next?1.37:1.26
  if(name.endsWith('Out')||name.startsWith('Brake'))rate=desired||next?1.39:1.17
  if(!blows.has(name)&&name!=='Idle'&&!LOOP.has(name)&&next)rate=Math.max(rate,1.22)
  if(name.endsWith('In')&&name!=='Charge'&&desired!==name.slice(0,-2)&&!next&&frame<c.end*.57){
    rate=-1.032
  }
  if(name==='Charge'&&desired!=='Run'&&!next&&frame<26)rate=-1.13
  const f0=frame
  frame=clamp(frame+dt*rate*c.fps,0,end)
  if(c.travel)shift(c,f0,frame,dt)
  publish();touches(c)
  velocity.subVectors(pos,last).divideScalar(dt)
  if(name==='Toll'&&f0<47.68*c.fps/24&&frame>=47.68*c.fps/24)impact=.535
  if(name==='Eclipse'&&f0<46.5*c.fps/24&&frame>=46.5*c.fps/24)impact=.187
  if(rate<0&&frame<=.00001){start('Idle',0);return}
  if(brake&&frame>=brake.at-1e-5){start(brake.to,0);return}
  if(frame>=c.end-1e-5){
    const p=brake
    finish()
    if(p&&p.at>c.end)brake={...p,at:p.at-c.end}
  }
 }
 function seek(n,t,origin=V(),angle=0){
   base.copy(origin);yaw=angle;start(n);frame=clamp(t*clips[n].fps,0,clips[n].end);time=t
   if(clips[n].travel)shift(clips[n],0,frame,0)
   publish();velocity.set(0,0,0)
 }
 reset()
 return {root,bones,B,clips,feet,blade,tip,hilt,axis,sharp,face,left,right,hips,
    position:pos,placement:base,forward,velocity,seek,trigger,step,reset,
    get t(){return frame/clips[name].fps},get name(){return name},get next(){return next},get impact(){return impact},
    get time(){return time},get yaw(){return yaw},get grip(){return gap},get before(){return slip},get strike(){return blows.has(name)}}
}
