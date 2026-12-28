import * as T from 'three'
import {makeStream,noiseVolume} from './volume.js'
import {makeBrand} from './brand.js'
const V=(...a)=>new T.Vector3(...a)
const {lerp,clamp}=T.MathUtils
const ease=x=>(x=clamp(x,0,1),x*x*(3-2*x))
const temp=V(),target=V()
function lantern(group){
 const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
 const a=new T.InstancedBufferAttribute(new Float32Array(4*80),4)
 const c=new T.InstancedBufferAttribute(new Float32Array(4*80),4)
 g.setAttribute('origin',a);g.setAttribute('lamp',c)
 const m=new T.ShaderMaterial({transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
  vertexShader:`
  attribute vec4 origin,lamp;
  varying vec4 tint;
  varying vec2 delta;
  void main(){
   delta=uv*2.-1.;tint=lamp;
   vec4 p=viewMatrix*vec4(origin.xyz,1.);
   p.xy+=origin.w*delta;p.z+=origin.w*.20;
   gl_Position=projectionMatrix*p;
  }`,
  fragmentShader:`
   varying vec4 tint;
   varying vec2 delta;
   void main(){
    float f=dot(delta,delta);
    gl_FragColor=vec4(tint.rgb,tint.a*max(.0,exp(-f*5.6)-.004));
   }`})
 const glow=new T.Mesh(g,m)
 glow.frustumCulled=false;glow.renderOrder=52;glow.name='Pyre • bloom'
 group.add(glow)
 let k=0
 return {draw(p,size,power,green=.33,blue=.043){
   if(k>=80)return
   a.setXYZW(k,p.x,p.y,p.z,size)
   c.setXYZW(k,1,green,blue,power);k++
 },present(){glow.visible=k>0;g.instanceCount=k;k=0;a.needsUpdate=c.needsUpdate=true}}
}
function heat(m){
 const amplitude={value:0}
 for(const o of m.meshes){
   if(!o.geometry.attributes._heat)continue
   const mat=o.userData?.__ml?.studio||o.material
   if(!mat?.isMeshStandardMaterial)continue
   const wing=mat.name.includes('membrane')
   const prev=mat.onBeforeCompile
   const key=mat.customProgramCacheKey()
   mat.customProgramCacheKey=()=>key+(wing?'furnace_rib_wing':'furnace_rib_chest')
   mat.onBeforeCompile=(s,renderer)=>{
    prev.call(mat,s,renderer)
    s.uniforms.ribPower=amplitude
    s.vertexShader='attribute float _heat;\nvarying float heatMask;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n heatMask=_heat;')
    s.fragmentShader='uniform float ribPower;\nvarying float heatMask;\n'+s.fragmentShader.replace('#include <opaque_fragment>',(wing?`
    float hot=clamp(diffuseColor.r-diffuseColor.g*1.8,0.,1.);
    outgoingLight+=vec3(.49,.071,.012)*hot*ribPower;
    `:`
    float hot=pow(max(heatMask,.0),.74)*ribPower;
    float veins=clamp(diffuseColor.r*1.38+.21,.18,1.);
    outgoingLight+=vec3(2.73,1.08,.199)*pow(hot,1.14)*veins;
    outgoingLight+=vec3(.46,.076,.019)*pow(hot,.69);
    `)+'\n#include <opaque_fragment>')
   }
   mat.needsUpdate=true
 }
 return amplitude
}
export function makePyre(scene,m,arena,fires,audio,notify){
 const group=new T.Group();group.name='Pyre';scene.add(group)
 const tex=noiseVolume(),beam=makeStream(group,tex),brand=makeBrand(group,tex,m.film),halos=lantern(group)
 const warmth=heat(m)
 const light=(name,color,d)=>{
   const a=new T.PointLight(color,0,d,1.86);a.name=name;scene.add(a);return a
 }
 const maw=light('Incandescent breath',0xff873e,9.5)
 const strike=light('Contact glow',0xff6616,11)
 const track=Array.from({length:96},()=>({p:V(),d:0,r:0,strength:0,limit:0}))
 const jets=[],nodes=[],hit=V(),pos=V(),u=V(),mid=V(),start=V(),old=V(),pre=V()
 let previous=-10,trailTime=-1e3,last=-1e5,strength=0,idx=0
 let pulses=0,total=0,hitAt=null
 const pulse=(origin,axis,t,power)=>{
   let limit=m.air?37:15.8,tilt=0,plane=false
   if(m.name==='Fire'&&Math.hypot(m.position.x,m.position.z)<21){
     // The first lick outruns the stream, which settles toward the glowing
     // coals as the neck bends. Match the fan while retaining nozzle tangent.
     const f=m.t*24,k=ease((f-49)/11)
     const dx=origin.x-m.position.x,dz=origin.z-m.position.z
     const dot=axis.x*dx+axis.z*dz
     const r=15.34-.98*ease((f-63)/9)-1.18*ease((f-73)/7)
     const flat=1-axis.y*axis.y
     const goal=(Math.sqrt(dot*dot+flat*(r*r-dx*dx-dz*dz))-dot)/flat
     const d=lerp(limit-.1,goal,k)
     tilt=(lerp(Math.max(.61,origin.y+axis.y*d),.14,k)-(origin.y+axis.y*d))/(d*d)
     limit=d;plane=k>.96&&axis.y<-.134
   }
   const reach=plane||tilt!==0?limit:arena.raycast(origin,axis,limit,.155)
   const shot={origin:origin.clone(),axis:axis.clone(),tilt,plane,born:t,speed:m.air?104:81,limit,
    d:reach,strength:power,impact:false,led:false}
   let path=Infinity,which=-1
   for(let i=0;i<fires.items.length;i++){
     const {center,radius,lit}=fires.items[i]
     if(lit)continue
     const distance=clamp(temp.subVectors(center,origin).dot(axis),.1,reach)
     const margin=radius+.38+distance*.021
     if(temp.copy(origin).addScaledVector(axis,distance).distanceToSquared(center)<margin*margin&&distance<path){
      path=distance;which=i
     }
   }
   shot.lightAt=path;shot.which=which
   jets.push(shot)
 }
 const muzzle=V(),stop=V(),tangent=V(),vapor=V(),plume=V()
 function step(dt,time){
  const {mouth,axis,aux}=m
  if(m.film){
   const f=time*24
   brand.afterglow(m.arc,time)
   if(f>=54&&f<=91.3){
    const intensity=.82*ease((f-54)/7)*ease((92-f)/2)
    brand.hit(m.ash,axis,time,intensity,true)
   }
   if(f>=44.32&&f<=91.15){
    muzzle.copy(mouth)
    stop.copy(m.spot)
    tangent.copy(axis)
   }
   if(f>=45&&f<93){
    const k=(Math.sin(103.4*f)+1)*.34+.19
    const ray=vapor.subVectors(stop,muzzle)
    const d=ray.length()*k
    brand.trail({origin:muzzle,axis:ray.normalize(),tilt:0},d,time,.81)
   }
   return
  }
  // Subframe births keep the shock continuous even at low display rates.
  if(previous<time-dt-.004||previous>time){old.copy(mouth);pre.copy(axis);last=time-dt;strength=0}
  if(aux.jet>.006||strength>.006){
   if(time-last>dt+.00001)last=time-dt
   while(time-last>=1/192-.000001){
    last+=1/192
    const f=clamp((last-(time-dt))/dt,0,1)
    const power=lerp(strength,aux.jet,f)
    if(power<.006)continue
    pos.lerpVectors(old,mouth,f);u.lerpVectors(pre,axis,f).normalize()
    pulse(pos,u,last,power)
   }
  }
  old.copy(mouth);pre.copy(axis);strength=aux.jet;previous=time
  for(let j=jets.length-1;j>=0;j--){
    const shot=jets[j],d=(time-shot.born)*shot.speed
    if(!shot.led&&d>=shot.lightAt&&shot.strength>.29){
      shot.led=true
      if(fires.ignite(shot.which)){
       audio.cue('ignite',.86,fires.items[shot.which].center)
       if(fires.items.every(v=>v.lit))notify('All three beacons alight')
      }
    }
    if(d>=shot.d&&!shot.impact){
      shot.impact=true
      if((shot.plane||shot.d<shot.limit-.001)&&shot.strength>.075){
       hit.copy(shot.origin).addScaledVector(shot.axis,shot.d);hit.y+=shot.tilt*shot.d*shot.d
       const floor=Math.abs(hit.y)<.39&&Math.hypot(hit.x,hit.z)<39.9
       brand.hit(hit,shot.axis,time,shot.strength,floor);hitAt=hit;trailTime=time;pulses++
      }
    }
    if(d>shot.d+.41){jets.splice(j,1);continue}
    if((++total%7)===0&&shot.strength>.29&&d>1.1)brand.trail(shot,d,time,shot.strength)
  }
 }
 function update(dt,time,camera,enable){
   const {mouth,axis,thorax,head,aux}=m
   nodes.length=0;let i=0
   const push=(p,d,r,k,limit)=>{
    if(i>=track.length)return
    const node=track[i++];node.p.copy(p);node.d=d;node.r=r;node.strength=k;node.limit=limit;nodes.push(node)
   }
   if(m.film){
     const f=time*24,scatter=ease((f-90.9)/5.15)
     const radius=lerp(.727,1.154,ease((f-65)/18))
     if(f>44.32&&f<96){
       const spread=plume.subVectors(stop,muzzle).length()
       const ignition=ease((f-44.29)*1.52)
       const vent=Math.max(.042,ease((96.2-f)/1.59))
       const total=36
       for(let j=0;j<=total;j++){
        let k=lerp(-.33/Math.max(.54,spread),1,j/total)
        k=lerp(k,1,scatter)
        pos.lerpVectors(muzzle,stop,k)
        // Retain muzzle tangent under changing head yaw, then relax into
        // the measured jet with a small sweep delay near the front.
        const bend=.092*k*(1.-k)
        pos.addScaledVector(tangent,bend*spread).addScaledVector(plume,-bend)
        const core=Math.max(.0,k)*Math.min(spread,9.4)
        const r=.092+radius*(core*.072+.063*Math.sqrt(core))
        const bright=ignition*vent*(1.19-.11*ease(k))*(j===0?.59:1.)
        push(pos,k*spread,Math.max(.068,r*lerp(.77,1,ignition)),bright,11)
       }
     }
   }else if(aux.jet>.003){
     push(start.copy(mouth).addScaledVector(axis,-.338),-.338,.075,aux.jet*.65,17)
     push(mouth,0,.116,aux.jet,17)
   }
   for(let j=jets.length-1;j>=0;j--){
     const shot=jets[j],d=clamp((time-shot.born)*shot.speed,0,shot.d)
     if(d<.052&&nodes.length)continue
     pos.copy(shot.origin).addScaledVector(shot.axis,d);pos.y+=shot.tilt*d*d
     const v=shot.strength
     const radius=(.111+d*(m.air?.048:.073))*(.64+.36*Math.min(1,v*1.64))
     push(pos,d,radius,v,shot.limit)
   }
   const plane=!m.air&&Math.hypot(mouth.x,mouth.z)<22?.012:-3000
   beam.update(nodes,time,camera,plane,m.film?2.57:1.04)
   brand.update(time,enable)
   const hot=aux.jet
   warmth.value=aux.glow
   const flutter=1+.041*Math.cos(85.9*time)+.032*Math.sin(42.7*time+.4)
   maw.position.copy(mouth).addScaledVector(axis,.48)
   maw.intensity=(14.3*hot+aux.glow**3*.17)*flutter
   const age=time-trailTime
   strike.intensity=age<1?114*flutter*Math.exp(-3.4*age):0
   if(hitAt&&strike.intensity>.001){
     strike.position.copy(hitAt);strike.position.y+=1.14
     halos.draw(strike.position,5.9,strike.intensity*.00237)
   }
   if(nodes.length>1){
     for(let k=2;k<nodes.length;k+=2){
       const q=nodes[k]
       const p=q.strength*flutter
       if(m.film)halos.draw(q.p,q.r*4.7,p*.066,.45,.322)
       else halos.draw(q.p,q.r*4.95,p*Math.min(.198,.091/q.r),.35,.076)
     }
   }
   if(hot>.002){
     halos.draw(mouth,1.58,(m.film?.17:.314)*hot,.32,.067)
     halos.draw(mouth,.53,.92*hot,.74,.31)
   }
   if(aux.glow>.003){
     m.B.Throat.getWorldPosition(mid)
     mid.y-=.19
     halos.draw(mid,3.85,(m.film?.048:.16)*aux.glow,.25,.021)
     halos.draw(thorax,5.21,(m.film?.059:.17)*aux.glow)
   }
   if(m.film&&m.t*24>=55){
     const f=m.t*24
     for(let i=0;i<m.arc.length;i++){
       const point=m.arc[i]
       if(point.t>f)continue
       const v=ease((f-point.t)/2.4)
       halos.draw(point.p,2.17,.111*v,.49,.136)
       halos.draw(point.p,1.45,.139*v,.542,.17)
     }
   }
   halos.present()
 }
 function reset(){previous=last=trailTime=-1e4;strength=total=pulses=0;jets.length=0;brand.reset();hitAt=null;maw.intensity=strike.intensity=0}
 function dispose(){
   const mats=new Set(),surface=new Set()
   group.traverse(o=>{if(o.geometry)surface.add(o.geometry);if(o.material)mats.add(o.material)})
   for(const v of mats)v.dispose()
   for(const v of surface)v.dispose()
   tex.dispose();group.removeFromParent();maw.removeFromParent();strike.removeFromParent()
 }
 return {step,update,reset,dispose,group,beam,maw,strike,nodes,warmth,get hits(){return pulses},get shotCount(){return jets.length}}
}

