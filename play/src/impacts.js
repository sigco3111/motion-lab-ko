// Surface response and slipstream for the authored deck performances.
// Contacts and wakes live in take space (metres, Y up). Every value is a
// function of the source frame, so a held frame, a seek and a low-FPS replay
// agree. Never drive the effect from whichever pose happened to draw last.
import * as T from 'three'
import {Pose} from './motion.js'
import {propLayouts} from './props.js'

const v=(...xyz)=>new T.Vector3(...xyz),tau=2*Math.PI
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const up=v(0,1,0),front=v(0,0,-1),gravity=9.81
function sequence(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}

// Frame at 24 Hz, pressure marker, relative load, optional surface.
// The very fast Anvil downstroke finishes one exposure AFTER both boots.
const contacts={
  Anvil:[
    [28.5,'LeftToeTip',.36], [28.25,'RightToeTip',.24],
    [56,'RightBall',.49], [56,'LeftBall',.52], [57,'RightPunch',1.68,'knuckles']
  ],
  Vault:[
    [26,'LeftToeTip',.39], [29,'RightPalmMiddle',.68,'cap'],
    [69.5,'RightPalmMiddle',.35,'cap'], [73,'RightBall',.57], [76,'LeftBall',.4]
  ],
  Bank:[
    [48.5,'LeftToeTip',.49], [51,'RightBall',.82,'wall'],
    [57,'LeftBall',.8,'wall'], [60,'LeftToeTip',.49,'wall'],
    [78,'LeftBall',.62], [79,'RightBall',.53], [81,'RightPalmMiddle',.38]
  ],
  Lotus:[
    [39,'RightPalmIndexBase',.31], [41,'LeftToeTip',.29], [88,'RightBall',.46], [98,'LeftBall',.22]
  ],
  Twist:[[43,'RightToeTip',.56], [65,'RightToeTip',.71], [66,'RightHeel',.38]],
  Cyclone:[
    [34,'RightToeTip',.44], [58.5,'RightBall',.54], [75,'RightBall',.76],
    [76,'LeftBall',.59], [88,'RightBall',.33]
  ],
  Dawn:[[69,'RightBall',.4], [85,'LeftHeel',.54], [86,'RightToeTip',.42]],
  Slip:[[35,'LeftBall',.22], [40,'RightBall',.21]]
}

// Wake gates limit the gesture. Actual amplitude, orientation and reach
// come from the speed and curved path of the specified pair of anchors.
const heel=(side,a,b,power=1)=>[side+'ToeTip',side+'Ankle',a,b,power,'heel']
const glove=(side,a,b,power=1)=>[side+'Punch',side+'Wrist',a,b,power,'glove']
const wakes={
  Anvil:[glove('Right',55.35,57.3,1.35)],
  Slip:[glove('Left',31,39,.85),glove('Right',72,79,1.12),glove('Left',83,92,1.04)],
  Cyclone:[heel('Right',21,30,1.08),heel('Left',54,62,.7),heel('Left',67,75,1.2)],
  Lotus:[heel('Right',36,51,.7),heel('Left',41,54,.66),heel('Right',76,88,.8),heel('Left',80,94,.8)],
  Twist:[heel('Left',39,66,1.03),heel('Right',41,65,1.08)],
  Bank:[heel('Right',57,76,.65),heel('Left',61,73,.6)],
  Dawn:[['BladeNose','BladeTsuba',7,91,.8,'blade']]
}

// Evaluate only the parent chain of each marker. Sampling a private pose
// leaves live IK, root transforms, blending and scarf simulation untouched.
function study(driver){
  const temp=new Pose(driver.bones.length,driver.morphCount)
  const paths={}
  function marker(key){
    const {node,local}=driver.anchors[key],path=[]
    for(let bone=node;bone?.isBone;bone=bone.parent)
      path.push({index:driver.bones.indexOf(bone),offset:bone.position})
    return {local,path}
  }
  return function sample(name,frame,key,to,second,other){
    driver.sample(temp,name,Math.max(0,frame)/24)
    function read(id,p){
      const {local,path}=paths[id]??(paths[id]=marker(id))
      p.copy(local)
      for(const {index,offset} of path)p.applyQuaternion(temp.q[index]).add(index===0?temp.r:offset)
    }
    read(key,to)
    if(second)read(second,other)
  }
}

// Correlated lobes, including a faster low skirt on the heaviest strike.
// Each seed is made once per clip, independently of playback frequency.
function cast(name,sample,anchors){
  const events=[]
  for(const [frame,key,power,kind='sole'] of contacts[name]||[]){
    if(!anchors[key])continue
    const origin=v(),before=v()
    sample(name,frame,key,origin)
    sample(name,frame-.86,key,before)
    const wall=kind==='wall',cap=kind==='cap',fist=kind==='knuckles'
    const normal=wall?front:up
    if(wall)origin.z=propLayouts.Bank.z0
    else origin.y=cap?propLayouts.Vault.h:0
    // Centre of the compressed leather contact patch, offset from the
    // rig's uncompressed combat marker on the distal knuckle.
    if(fist)origin.set(-.028,0,1.326)
    const drift=origin.clone().sub(before)
    drift.addScaledVector(normal,-drift.dot(normal)).clampLength(0,.14).multiplyScalar(1.9)
    if(fist)drift.multiplyScalar(.42)
    const random=sequence((frame*1319|0)+key.charCodeAt(0)*1009)
    const clouds=[],chips=[],n=Math.round(3+power*7)
    const phase=random()*tau
    const dirs=[]
    for(let i=0;i<n;i++){
      const angle=phase+tau*(i+.56*random())/n
      const dir=wall?v(Math.cos(angle),Math.sin(angle),0):v(Math.cos(angle),0,Math.sin(angle))
      dir.addScaledVector(drift,1).normalize()
      dirs.push(dir)
      const amount=.68+random()*.67
      for(let k=0;k<(fist?3:power>.36?2:1);k++){
        const skirt=k===2
        const radial=dir.clone().applyAxisAngle(normal,(random()-.5)*.29)
        const tangent=v().crossVectors(normal,radial)
        const q=new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(tangent,normal,radial))
        clouds.push({
          q,dir:radial,skirt,jet:skirt&&i%3===1,delay:k===1?.019+random()*.032:skirt?0:random()*.006,
          speed:(skirt?9.3:k===0?4.15:2.4)*power*amount,
          life:(.4+.135*power)*(.72+random()*.55)*(skirt?.61:1),
          lift:(.065+.08*power)*(.57+random()*.91)*(skirt?.21:1),
          scale:amount*(.55+.36*power),seed:random(),alpha:(.121+power*.087)*(.57+random()*.81)*(skirt?1.3:1)
        })
      }
    }
    const colors=wall?[0x6e301c,0xae522c,0x653727,0xf9be78,0xe39d52]:[0x683c29,0xa45f34,0xcd8c52,0xedbd7e,0x674339]
    for(let i=0;i<Math.ceil((wall?26:18)*power);i++){
      const dir=dirs[i%n].clone().applyAxisAngle(normal,(random()-.5)*.65)
      const speed=(.76+random()*2.27)*Math.sqrt(power)*(fist?1.44:1)
      const launch=(.64+random()*1.5)*Math.sqrt(power)
      const velocity=dir.clone().multiplyScalar(speed).addScaledVector(normal,launch)
      if(wall)velocity.y=velocity.y*.58-.51
      const size=(.003+random()**2*.009)*(.65+power*.42)*(wall?1.38:1)
      const half=size*(1.2+random()*(wall||cap?2.7:1.5))
      const start=origin.clone().addScaledVector(dir,fist?.069:.044)
      const arcs=flight(start,velocity,cap)
      chips.push({arcs,half,width:size*(.35+.38*random()),curl:(random()-.5)*56,spin:random()*tau,
        delay:random()*.023,life:(wall?.88:.53)*(.72+random()*.58)*(.86+.2*power),
        color:new T.Color(colors[(random()*colors.length)|0])})
    }
    events.push({frame,origin,normal,power,wall,cap,fist,clouds,chips})
  }
  return events
}

// A tiny periodic volume. Ray integration through affine ellipsoids gives
// real parallax and keeps the dust flat against the deck at grazing angles.
function driftMaterial(){
  const data=new Uint8Array(32**3),rand=sequence(438167)
  for(let i=0;i<data.length;i++)data[i]=rand()*256|0
  const noise=new T.Data3DTexture(data,32,32,32)
  noise.format=T.RedFormat;noise.minFilter=noise.magFilter=T.LinearFilter
  noise.wrapR=noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.needsUpdate=true
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{noiseMap:{value:noise}},
    vertexShader:`
      attribute vec4 particle;
      varying vec3 cell,ray;
      varying vec4 grain;
      varying float incidence;
      void main(){
        mat4 shape=modelMatrix*instanceMatrix;
        vec4 world=shape*vec4(position,1.);
        vec3 direction=world.xyz-cameraPosition;
        cell=position;
        ray=inverse(mat3(shape))*direction;
        incidence=dot(normalize(direction),normalize(vec3(-.56,.72,-.4)));
        grain=particle;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:`
      precision highp sampler3D;
      uniform sampler3D noiseMap;
      varying vec3 cell,ray;
      varying vec4 grain;
      varying float incidence;
      float vapor(vec3 p){
        vec3 q=p*.114+grain.z+vec3(.033,-.077,.063)*grain.y;
        q.z+=.028*grain.y*p.y;
        float field=.64*texture(noiseMap,q).r
                   +.25*texture(noiseMap,q.yzx*2.31).r
                   +.11*texture(noiseMap,q.zxy*5.43).r;
        float envelope=max(0.,1.-dot(p,p));
        return envelope*smoothstep(.371+.083*grain.y,.601,field);
      }
      void main(){
        vec3 line=normalize(ray);
        vec3 p=cell-dot(cell,line)*line;
        vec3 ds=line*sqrt(max(0.,1.-dot(p,p)));
        float cover=(vapor(p-ds*.61)+vapor(p-ds*.2)+vapor(p+ds*.22)+vapor(p+ds*.63))*.58;
        float a=grain.x*cover;
        if(a<.002)discard;
        float phase=pow(max(incidence,0.),3.);
        vec3 shade=mix(vec3(.29,.158,.077),vec3(1.,.737,.419),
          clamp(.63+.43*p.y+phase*.38+grain.y*.14-.26*cover,0.,1.));
        gl_FragColor=vec4(shade*grain.w,min(.6,a));
        #include <colorspace_fragment>
      }
    `
  })
  material.addEventListener('dispose',()=>noise.dispose())
  return material
}

const flakeHull=[[1,.09,.13],[-.84,-.13,-.09],[-.3,.04,.93],[-.02,.38,-.12],[.12,.07,-.84],[-.23,-.32,-.22]]
function flake(){
  // Tapered, irregular chips with a pale split face.
  const [tip,end,...mid]=flakeHull
  const pos=[],rgb=[]
  for(let i=0;i<4;i++){
    const a=mid[i],b=mid[(i+1)%4]
    pos.push(...tip,...b,...a,...end,...a,...b)
    for(let j=0;j<6;j++)rgb.push(i===1?1.36:.91,i===1?1.29:.88,i===1?1.21:.89)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
  g.computeVertexNormals()
  return g
}
function shadowMaterial(){
  const layout=propLayouts.Vault
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{bounds:{value:new T.Vector4(layout.half,layout.h,layout.z0,layout.z1)}},
    vertexShader:`
      attribute float density;
      varying vec2 coord;varying float alpha;
      varying vec3 hit;
      varying vec2 deck;
      void main(){
        coord=position.xy;alpha=density;
        vec4 p=instanceMatrix*vec4(position,1.);
        hit=p.xyz;
        deck=(modelMatrix*p).xz;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }
    `,
    fragmentShader:`
      varying vec2 coord;varying float alpha;
      varying vec3 hit;
      varying vec2 deck;
      uniform vec4 bounds;
      void main(){
        if(dot(deck,deck)>5.65*5.65)discard;
        if(abs(hit.y-bounds.y)<.003 && hit.z<bounds.w+1. &&
          (abs(hit.x)>bounds.x || hit.z<bounds.z || hit.z>bounds.w))discard;
        float k=max(0.,1.-dot(coord,coord));
        gl_FragColor=vec4(.049,.018,.025,alpha*k*k);
        #include <colorspace_fragment>
      }
    `
  })
}

function batch(parent,id,geometry,material,count,layer=0){
  const m=new T.InstancedMesh(geometry,material,count)
  m.name=id;m.count=0;m.frustumCulled=false;m.renderOrder=layer
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(m)
  return m
}
function field(mesh,id,width){
  const attr=new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*width),width)
  mesh.geometry.setAttribute(id,attr.setUsage(T.DynamicDrawUsage))
  return attr
}
const cap=propLayouts.Vault
function onCap(p){return Math.abs(p.x)<cap.half&&p.z>cap.z0&&p.z<cap.z1}
// Integrate up to two small, damped skips. Test the cap at the exact
// downward crossing, so fragments leaving an edge fall all the way down.
function flight(start,velocity,top){
  const arcs=[]
  let begin=0,drag=1.48
  for(let i=0;i<3;i++){
    const at=h=>(velocity.y+Math.sqrt(velocity.y**2+2*gravity*(start.y-h)))/gravity
    let span=at(top?cap.h:0)
    const point=arcPoint(start,velocity,drag,span,v())
    if(top&&!onCap(point)){
      top=false
      span=at(0)
      arcPoint(start,velocity,drag,span,point)
    }
    point.y=top?cap.h:0
    arcs.push({start,velocity,begin,drag,span})
    begin+=span
    start=point
    const normal=(gravity*span-velocity.y)*(i===0?.28:.175)
    velocity=velocity.clone().multiplyScalar(.39*Math.exp(-drag*span))
    velocity.y=normal
    drag=7
  }
  return arcs
}
function arcPoint(p,velocity,drag,t,to){
  to.copy(p).addScaledVector(velocity,(1-Math.exp(-drag*t))/drag)
  to.y=p.y+t*(velocity.y-.5*gravity*t)
  return to
}
function makeGrit(parent){
  const vapor=batch(parent,'Displaced dust',new T.SphereGeometry(1,12,8),driftMaterial(),96,3)
  const chip=batch(parent,'Timber chips',flake(),new T.MeshLambertMaterial({vertexColors:true}),80)
  const contact=batch(parent,'Particle shadows',new T.PlaneGeometry(2,2),shadowMaterial(),176,2)
  // Allocate the color attribute before the first shader compilation.
  chip.setColorAt(0,new T.Color(0xffffff))
  const grain=field(vapor,'particle',4),density=field(contact,'density',1)
  const plane=new T.Quaternion().setFromAxisAngle(v(1,0,0),-Math.PI/2)
  const wallPlane=new T.Quaternion().setFromAxisAngle(up,Math.PI)
  const m=new T.Matrix4(),q=new T.Quaternion(),p=v(),r=v(),s=v(),deck=v()
  const euler=new T.Euler()
  function shade(wall,h,size,alpha){
    if(alpha<.004)return
    r.copy(p)
    if(wall)r.z=propLayouts.Bank.z0-.002
    else r.y=h+.0018
    contact.setMatrixAt(contact.count,m.compose(r,wall?wallPlane:plane,s.set(size,.86*size,1)))
    density.setX(contact.count++,alpha)
  }
  function plume(e,t){
    const {power,wall,cap,origin,normal}=e
    for(const a of e.clouds){
      const age=t-a.delay,col=age/a.life
      if(col<0||col>=1)continue
      const damp=1-Math.exp(-7.2*age)
      const distance=(e.fist?.078:.045)+a.speed*damp/7.2
      const spread=a.scale*(.27+.64*power)
      const width=(.039+.078*spread)*(.67+1.14*damp+.3*col)
      const height=.011*spread+a.lift*(.22+.72*damp+.19*col)*(e.fist?.66:.93)
      const ext=width*(a.jet?1.42:a.skirt?.55:.86)
      const lift=height*(1+.66*col*col)+.0001
      p.copy(origin).addScaledVector(a.dir,distance).addScaledVector(normal,lift)
      if(wall)p.y-=age*age*1.23
      const fade=(a.skirt?smooth(-.012,.008,age):smooth(-.007,.019,age))*(1-smooth(.075,.98,col))
      if(!wall&&(!cap||onCap(p)))shade(false,origin.y,1.35*width,.093*fade)
      if(wall&&Math.abs(p.x)<propLayouts.Bank.half-width*.91)shade(true,0,width,.081*fade)
      vapor.setMatrixAt(vapor.count,m.compose(p,a.q,s.set(width*(a.jet?.49:1),height,ext)))
      grain.setXYZW(vapor.count++,a.alpha*fade,col,a.seed,wall?.97:1)
    }
  }
  function splinters(e,t){
    const {wall,cap:top}=e
    for(const a of e.chips){
      const age=t-a.delay,f=age/a.life
      if(f<0||f>=1)continue
      const {arcs}=a,first=arcs[0].span
      const arc=age<first?arcs[0]:age<arcs[2].begin?arcs[1]:arcs[2]
      arcPoint(arc.start,arc.velocity,arc.drag,Math.min(age-arc.begin,arc.span),p)
      const base=top&&onCap(p)?cap.h:0
      const spinTime=Math.min(age,first)+Math.min(.17,Math.max(0,age-first))*.35
      const edge=1-smooth(5.31,5.59,Math.hypot(p.x-deck.x,p.z-deck.z))
      if(edge<.001)continue
      const scale=smooth(-.004,.016,age)*(1-smooth(.56,1,f))*edge
      const width=scale*a.width,half=scale*a.half
      const upright=1-smooth(first*.78,first+.08,age)
      euler.set(a.spin+a.curl*spinTime*.85,a.spin-a.curl*spinTime*.61,a.curl*spinTime*upright,'YZX')
      q.setFromEuler(euler)
      // Use the actual rotating convex hull as the contact offset. With
      // these small chips a bounding sphere would float visibly after rest.
      m.compose(p,q,s.set(half,width,width))
      const el=m.elements
      let lowest=0,nearest=0
      for(const [x,y,z] of flakeHull){
        lowest=Math.min(lowest,x*el[1]+y*el[5]+z*el[9])
        if(wall)nearest=Math.max(nearest,x*el[2]+y*el[6]+z*el[10])
      }
      el[13]=Math.max(base,p.y)-lowest+.00009
      if(wall)el[14]=Math.min(propLayouts.Bank.z0-nearest-.00009,p.z)
      chip.setMatrixAt(chip.count,m)
      chip.setColorAt(chip.count++,a.color)
      if(p.y-base<.2&&(!top||onCap(p)))shade(false,base,.022+half*.73,.31*scale*Math.exp(-15*(p.y-base)))
    }
  }
  function clear(){
    for(const mesh of [chip,vapor,contact]){mesh.count=0;mesh.visible=false}
  }
  function update(events,frame){
    clear()
    deck.copy(parent.position).negate().applyAxisAngle(up,-parent.rotation.y)
    for(const event of events){
      const t=(frame-event.frame)/24
      if(t<0||t>1.4)continue
      plume(event,t);splinters(event,t)
    }
    for(const mesh of [chip,vapor,contact]){
      if(!mesh.count)continue
      mesh.visible=true;mesh.instanceMatrix.needsUpdate=true
    }
    if(vapor.count)grain.needsUpdate=true
    if(contact.count)density.needsUpdate=true
    if(chip.count)chip.instanceColor.needsUpdate=true
  }
  return {clear,update}
}

function slipstream(parent,sample,anchors){
  // A moving limb pushes a narrow, tapered sheet of air. Sweep a strip
  // along its measured path, shortening the path on very fast motions.
  const segments=19,limit=2*segments
  const g=new T.BufferGeometry(),count=limit*2
  const points=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const field=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const indices=[]
  for(let k=0;k<2;k++)for(let j=1;j<segments;j++){
    const i=(k*segments+j)*2
    indices.push(i-2,i-1,i,i-1,i+1,i)
  }
  g.setAttribute('position',points);g.setAttribute('stream',field);g.setIndex(indices)
  const mat=new T.ShaderMaterial({
    transparent:true,side:T.DoubleSide,depthWrite:false,
    vertexShader:`
      attribute vec3 stream;
      varying vec3 slip;
      void main(){
        slip=stream;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec3 slip;
      void main(){
        float x=slip.x,u=slip.y;
        float falloff=smoothstep(.0,.13,u)*(1.-smoothstep(.14,1.,u));
        float rim=x-.22-.026*sin(u*8.);
        float w=max(.026,fwidth(rim));
        float flank=1.-smoothstep(.034,.14+w,abs(rim));
        float edge=(1.-smoothstep(.0,w,abs(rim)))*min(1.,.038/w);
        float centre=1.-smoothstep(.0,.49,abs(x-.5));
        float secondary=(1.-smoothstep(.018,.056+w,abs(x-.78+.13*u)))*smoothstep(.07,.33,u);
        float shadow=(1.-smoothstep(.006,.092+w,abs(rim-.092)))*.42;
        float fog=centre*.12+flank*.16+edge*.66+secondary*.29;
        vec3 air=mix(vec3(.083,.142,.17),vec3(.998,.96,.83),fog/(fog+shadow+.001));
        gl_FragColor=vec4(air,slip.z*falloff*(fog+shadow));
        #include <colorspace_fragment>
      }
    `
  })
  mat.forceSinglePass=true
  const ribbon=new T.Mesh(g,mat)
  ribbon.name='Air shear';ribbon.frustumCulled=false;ribbon.renderOrder=4;parent.add(ribbon)
  const tip=v(),base=v(),past=v(),span=v(),direction=v(),side=v(),last=v()
  function clear(){ribbon.visible=false;g.setDrawRange(0,0)}
  function update(name,f){
    clear()
    let n=0
    for(const [key,reference,start,end,power,kind] of wakes[name]||[]){
      if(f<=start||f>=end||!anchors[key]||!anchors[reference])continue
      const blade=kind==='blade',hand=kind==='glove'
      sample(name,f-.12,key,past)
      sample(name,f,key,tip,reference,base)
      const speed=tip.distanceTo(past)*200
      const volume=(hand?smooth(2.75,6.7,speed):blade?smooth(13,29,speed):smooth(4.3,10,speed))
        *smooth(start,start+.72,f)*(1-smooth(end-.85,end,f))
      if(volume<.02)continue
      const maxLength=blade?.91:hand?.46:.81
      const time=24*Math.min(.095,maxLength/speed)
      const alpha=(blade?.37:hand?.49:.66)*power*volume
      span.subVectors(tip,base).normalize()
      direction.subVectors(tip,past).normalize()
      let flowing=1
      for(let i=0;i<segments;i++){
        const u=i/(segments-1)
        if(i>0){
          sample(name,f-u*time,key,tip,reference,base)
          span.subVectors(tip,base).normalize()
          direction.subVectors(last,tip)
          const rate=direction.length()*(segments-1)*24/time
          flowing=Math.min(flowing,smooth(.7,3.6,rate))
          direction.normalize()
        }
        last.copy(tip)
        // Orthogonalize against flight. The strip can turn edge-on as
        // the boot rotates, preserving perspective on a free camera.
        side.copy(span).addScaledVector(direction,-span.dot(direction))
        const projection=side.length()
        side.divideScalar(Math.max(.26,projection))
        const bend=blade?.125:hand?.044:.079
        tip.addScaledVector(span,-bend*(1-.78*u))
        const width=(blade?.58:hand?.24:.344)*(1-u*.65)*(.66+.34*projection)
        for(let j=0;j<2;j++){
          const index=2*(n*segments+i)+j
          const q=(.43-j)*width
          const y=tip.y+q*side.y,z=tip.z+q*side.z
          const clearance=name==='Bank'?propLayouts.Bank.z0-z:1
          points.setXYZ(index,tip.x+q*side.x,Math.max(.007,y),z+Math.min(0,clearance-.002))
          field.setXYZ(index,j,u,alpha*flowing*smooth(.02,.31,projection)*smooth(0,.091,Math.min(clearance,y)))
        }
      }
      n++
    }
    if(!n)return
    points.needsUpdate=field.needsUpdate=true
    g.setDrawRange(0,n*(segments-1)*6)
    ribbon.visible=true
  }
  return {update,clear}
}

/**
 * One instance per deck actor. Call update after applying the performance
 * pose. The timeline comes directly from the clip, including slow motion.
 */
export function makeSignatureImpacts(scene,driver){
  const parent=new T.Group()
  parent.name='Signature contacts';parent.visible=false;scene.add(parent)
  const sample=study(driver),cache=new Map()
  const grit=makeGrit(parent),wake=slipstream(parent,sample,driver.anchors)
  function clear(){
    parent.visible=false
    grit.clear();wake.clear()
  }
  function update(dt,enabled=true,immediate=false){
    const a=driver.performance
    if(!enabled||!a?.origin||!Number.isFinite(a.yaw)||!Number.isFinite(a.frame)||!contacts[a.name]){
      if(parent.visible)clear()
      return
    }
    const {name,frame}=a
    if(!cache.has(name))cache.set(name,cast(name,sample,driver.anchors))
    parent.position.copy(a.origin);parent.rotation.y=a.yaw
    parent.visible=true
    grit.update(cache.get(name),frame)
    wake.update(name,frame)
  }
  function dispose(){
    clear()
    scene.remove(parent);cache.clear()
    for(const child of parent.children){
      child.geometry.dispose();child.material.dispose()
      if(child.isInstancedMesh)child.dispose()
    }
  }
  clear()
  return {update,clear,dispose}
}
