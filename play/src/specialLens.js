import {Vector3,Matrix4} from 'three'
import {createLens} from './lens.js'
import {propLayouts} from './props.js'

const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x))
const ease=x=>{const f=clamp(x);return f*f*(3-2*f)}
const mix=(a,b,t)=>a+(b-a)*t
const turn=a=>Math.atan2(Math.sin(a),Math.cos(a))
const vec=()=>new Vector3()

// Frame numbers here refer to the 24 Hz studies. In their original camera
// axes, plot a smooth dolly path through the takeoff, apex and recovery.
// Each key holds horizontal travel, height, depth, vertical and lateral span.
const lotus=[
  [0,   .00,.91,-.02,2.05,1.23],
  [12, -.01,.86,-.06,2.03,1.23],
  [27, -.03,.78,-.09,1.91,1.30],
  [36, -.01,.76, .01,1.98,1.64],
  [47,  .00,.87, .12,2.15,2.07],
  [62, -.04,.84, .19,2.05,2.13],
  [78, -.03,.91, .17,2.18,2.10],
  [86, -.01,.86, .07,2.15,1.85],
  [96,  .00,.76,-.03,1.99,1.43],
  [110,-.01,.84,-.10,1.94,1.23],
  [120,-.01,.85,-.10,1.94,1.23]
]
const twist=[
  [0,   .06,.91,-.04,2.02,1.24],
  [12,  .14,.90, .00,2.04,1.29],
  [24,  .54,.84, .23,2.06,1.55],
  [34, 1.09,.85, .54,2.17,1.83],
  [41, 1.44,.93, .59,2.33,2.21],
  [49, 1.84,1.40,.44,2.35,2.41],
  [55, 2.05,1.61,.36,2.26,2.54],
  [61, 2.33,1.33,.31,2.42,2.57],
  [68, 2.71,.82, .29,2.23,2.21],
  [76, 2.85,.71, .29,1.89,1.83],
  [91, 2.83,.84, .36,1.96,1.45],
  [105,2.82,.87, .36,1.96,1.24],
  [120,2.82,.87, .36,1.96,1.24]
]
// Lead the run into the wall, then widen across the rebound. The apex
// peaks at frame 66. Keep the deck in sight before landing at frame 78.
const bank=[
  [0,   .29,.76, .04,1.98,2.07],
  [18,  .32,.76, .04,1.96,2.09],
  [27,  .53,.75, .11,2.02,2.16],
  [36, 1.41,.79, .53,2.11,2.31],
  [43, 2.40,.92,1.02,2.36,2.36],
  [49, 3.05,1.18,1.39,2.64,2.47],
  [55, 3.27,1.74,1.54,2.53,2.58],
  [61, 2.98,2.16,1.38,2.53,2.75],
  [66, 2.44,2.31,1.02,2.94,2.77],
  [71, 1.90,2.01,.64,3.17,2.65],
  [77, 1.35,1.18,.36,2.91,2.43],
  [83, 1.13,.69, .28,2.27,2.12],
  [94, 1.09,.63, .26,1.90,1.81],
  [110,1.08,.62, .27,1.82,1.77],
  [120,1.08,.62, .27,1.82,1.77]
]
const vault=[
  [0,   .27,.74, .06,1.98,2.09],
  [8,   .60,.76, .11,2.01,2.07],
  [18, 1.36,.77, .33,2.02,1.96],
  [25, 1.68,.85, .46,2.08,1.98],
  [32, 1.87,1.05,.49,2.15,2.17],
  [40, 2.04,1.23,.91,2.19,2.36],
  [49, 2.29,1.32,1.14,2.21,2.39],
  [57, 2.66,1.32,1.17,2.25,2.42],
  [66, 3.08,1.16,1.18,2.38,2.49],
  [72, 3.34,.92,1.01,2.33,2.36],
  [80, 3.62,.68,1.14,2.03,2.03],
  [90, 3.69,.65,1.16,1.81,1.76],
  [109,3.71,.65,1.18,1.78,1.74],
  [120,3.71,.65,1.18,1.78,1.74]
]
const seal=[
  [0,    0,.90, .04,2.00,1.24],
  [22,   0,.90, .09,1.97,1.20],
  [35,   0,.85, .10,1.91,1.21],
  [45,   0,.90, .08,1.99,1.29],
  [56,-.01,.86, .10,1.91,1.23],
  [68,-.01,.85, .10,1.87,1.23],
  [75,-.01,.81, .13,1.87,1.31],
  [84,-.01,.86, .19,1.95,1.48],
  [102,-.01,.86,.21,1.93,1.52],
  [120,-.01,.86,.21,1.91,1.54]
]
// Aim between the hands and hips on the two quick flourishes. Do not
// chase the tip across every parry. Follow the actor through the leap.
const dawn=[
  [0,   .26,.79,.10,2.06,2.00],
  [14,  .17,.74,.14,2.02,2.09],
  [24,  .15,.76,.11,2.10,2.16],
  [38,  .01,.75,.08,2.18,2.39],
  [48, -.02,.79,.06,2.22,2.36],
  [58, -.05,.67,.10,2.28,2.21],
  [64,  .03,.80,.13,2.50,2.28],
  [69,  .29,1.13,.17,2.71,2.43],
  [76,  .65,1.34,.32,2.62,2.51],
  [82,  .86,1.18,.49,2.61,2.52],
  [89,  .94,.81,.67,2.17,2.49],
  [100, .91,.72,.69,1.94,2.45],
  [120, .90,.71,.69,1.89,2.44]
]
// Let both jabs cross the open side of the frame. Drop with the bob,
// then rise slightly ahead of the rear hand and hold through the hook.
const slip=[
  [0,   .09,.82,.02,1.91,1.24],
  [14,  .10,.82,.03,1.89,1.24],
  [21,  .19,.81,.10,1.89,1.35],
  [27,  .35,.82,.22,1.91,1.50],
  [33,  .54,.83,.39,1.93,1.54],
  [39,  .72,.84,.55,1.96,1.45],
  [48,  .77,.84,.56,1.92,1.35],
  [56,  .80,.80,.54,1.86,1.32],
  [65,  .79,.68,.56,1.68,1.33],
  [70,  .77,.72,.56,1.74,1.37],
  [77,  .75,.85,.53,1.93,1.39],
  [84,  .78,.84,.59,1.95,1.47],
  [92,  .77,.84,.61,1.94,1.47],
  [102, .75,.83,.56,1.91,1.33],
  [115, .71,.83,.51,1.91,1.27],
  [120, .70,.83,.50,1.92,1.27]
]
// Anticipate the lift and land a beat ahead of her hand. The camera
// stays low on contact before coming around to meet the final look.
const anvil=[
  [0,   .07,.84,.03,1.97,1.42],
  [8,   .11,.83,.06,1.95,1.42],
  [16,  .22,.66,.14,1.94,1.43],
  [23,  .48,.62,.30,2.06,1.46],
  [27,  .57,.72,.39,2.23,1.54],
  [30,  .60,1.28,.48,2.29,1.62],
  [33,  .60,1.89,.55,2.20,1.64],
  [37,  .59,2.05,.58,1.95,1.61],
  [44,  .60,2.11,.61,1.83,1.61],
  [49,  .68,2.14,.65,2.14,1.62],
  [52,  .78,2.00,.72,2.31,1.73],
  [55,  .87,1.31,.81,2.36,1.81],
  [58,  .92,.68,.85,2.22,1.82],
  [65,  .92,.61,.84,1.86,1.70],
  [84,  .90,.60,.84,1.79,1.57],
  [103, .88,.61,.86,1.72,1.48],
  [120, .88,.62,.86,1.73,1.48]
]
const cyclone=[
  [0,   .09,.84,.03,1.96,1.42],
  [14,  .13,.84,.05,1.97,1.48],
  [23,  .32,.88,.10,2.13,1.88],
  [29,  .32,.89,.18,2.14,1.93],
  [37,  .29,.86,.13,2.06,1.72],
  [44,  .28,.82,.13,2.03,1.73],
  [51,  .59,.80,.22,1.99,1.91],
  [56,  .86,.82,.39,2.11,1.98],
  [61,  .95,1.29,.54,2.21,2.12],
  [65,  .97,1.64,.59,2.16,2.29],
  [69,  .99,1.62,.61,2.14,2.29],
  [72, 1.03,1.35,.59,2.16,2.24],
  [75, 1.07,.90,.55,2.18,2.15],
  [80, 1.15,.73,.51,2.08,2.03],
  [85, 1.24,.81,.58,2.04,2.04],
  [92, 1.31,.72,.63,1.92,2.03],
  [108,1.31,.70,.63,1.83,1.97],
  [120,1.31,.70,.63,1.86,1.97]
]
const shots={
  Lotus:{keys:lotus,view:0},
  Twist:{keys:twist,view:-.50614548},
  Bank:{keys:bank,view:propLayouts.Bank.view},
  Vault:{keys:vault,view:propLayouts.Vault.view},
  Seal:{keys:seal,view:0},
  Dawn:{keys:dawn,view:-58*Math.PI/180},
  Slip:{keys:slip,view:-38*Math.PI/180},
  Anvil:{keys:anvil,view:-42*Math.PI/180},
  Cyclone:{keys:cyclone,view:-43*Math.PI/180}
}

function path(out,keys,f) {
  let i=1
  while(i<keys.length-1 && keys[i][0]<f) i++
  const a=keys[i-1], b=keys[i], prev=keys[i-2], next=keys[i+1]
  const span=b[0]-a[0], t=clamp((f-a[0])/span)
  for(let j=1;j<=5;j++){
    const u=prev?(b[j]-prev[j])/(b[0]-prev[0]):0
    const v=next?(next[j]-a[j])/(next[0]-a[0]):0
    out[j]=mix(a[j],b[j],ease(t))+span*t*(1-t)*((1-t)*u-t*v)
  }
}

// Read the skinned rig in actor space, apart from the active animation.
// Store marker motion relative to the dolly path at 48 Hz. A sliding
// window over this curve can ease back before a fast boot extension.
function preview(driver,markers){
  const cache=new Map(),bones=driver.bones
  const parent=bones.map(b=>bones.indexOf(b.parent))
  const transform=bones.map(()=>new Matrix4())
  const sample={r:vec(),q:bones.map(b=>b.quaternion.clone()),m:new Float32Array(driver.pose.m.length)}
  const local=markers.map(marker=>{
    const {name,r,only}=marker
    const {node,local}=marker.node?marker:driver.anchors[name]
    return {name,index:bones.indexOf(node),p:local,r,only}
  })
  const key=new Float64Array(6),point=vec()
  function profile(name){
    if(cache.has(name)) return cache.get(name)
    const {keys,view:ref}=shots[name]
    const c=Math.cos(ref),s=Math.sin(ref),rows=[]
    const bounds=local.filter(m=>!m.only||m.only===name)
    for(let i=0;i<=240;i++){
      const f=i*.5,values=new Float32Array(bounds.length*4)
      path(key,keys,f)
      driver.sample(sample,name,f/24)
      for(let j=0;j<bones.length;j++){
        const b=bones[j],m=transform[j]
        m.compose(b===driver.root?sample.r:b.position,sample.q[j],b.scale)
        if(parent[j]>=0)m.premultiply(transform[parent[j]])
      }
      let k=0
      for(const m of bounds){
        point.copy(m.p).applyMatrix4(transform[m.index])
        values[k++]=point.x*c-point.z*s-key[1]
        values[k++]=point.y-key[2]
        values[k++]=point.x*s+point.z*c-key[3]
        values[k++]=m.r
      }
      rows.push(values)
    }
    cache.set(name,rows)
    return rows
  }
  for(const key of Object.keys(shots))if(driver.clips?.[key])profile(key)
  return (name,f,rotation,up,half,aspect,top,bottom,target)=>{
    const data=profile(name)
    const c=Math.cos(rotation),s=Math.sin(rotation)
    const cy=Math.cos(up),sy=Math.sin(up)
    const bias=.5*(top-bottom)*half*target
    let floor=0
    for(let i=Math.max(0,Math.ceil(2*f-23));i<=Math.min(data.length-1,2*f+23);i++){
      const row=data[i]
      let d=0
      for(let j=0;j<row.length;j+=4){
        const x=row[j],y=row[j+1]+bias,z=row[j+2],r=row[j+3]
        const u=x*c-z*s,v=x*s+z*c,h=y*cy-v*sy
        d=Math.max(d,v*cy+y*sy+Math.max((Math.abs(u)+r)/(.925*aspect),
          (Math.abs(h)+r)/(h<0?bottom:top))/half)
      }
      const diff=i*.5-f
      const candidate=(d+.02)*Math.exp(-diff*diff/179)
      const round=Math.max(0,.115-Math.abs(floor-candidate))
      floor=Math.max(floor,candidate)+round*round/.46
    }
    const edge=Math.max(0,.26-Math.abs(floor-target))
    return Math.max(target,floor)+edge*edge/1.04
  }
}


export function createSpecialLens(camera,driver,pad,spar,look) {
  // Run the regular lens throughout the act, including its orbit and camera
  // mode transitions. This keeps the return shot live without a reset.
  const base=camera.clone(), baseLook=vec()
  const normal=createLens(base,driver,pad,spar,baseLook)
  const axis=vec(), aim=vec(), point=vec(), route=new Float64Array(6)
  const markers=[]
  for(const name of Object.keys(driver.anchors)){
    let r=0
    if(name==='HeadCenter') r=.221
    else if(name==='Pelvis'||name==='Chest') r=.18
    else if(/HeelCenter|ToeCenter|Knuckle|Elbow|Knee/.test(name)) r=.089
    else if(/ToeTip|PalmMiddle/.test(name)) r=.038
    if(r) markers.push({name,r})
  }
  if(driver.clips?.Dawn && driver.byName?.RightHand){
    // Eclipse's pommel, guard and rounded tip in the wrist's glTF axes.
    const node=driver.byName.RightHand
    for(const [x,y,z,r]of [[-.031902,-.03235,-.17404,.025],[-.068126,.087026,.033914,.058],
      [-.174929,.440983,.737243,.03]]){
      markers.push({node,local:new Vector3(x,y,z),r,only:'Dawn'})
    }
  }
  const study=preview(driver,markers)
  let scarf=null
  driver.scene?.traverse(o=>{if(o.name==='Scarf' && o.isSkinnedMesh)scarf=o})
  let act=null, featured=0, directed=0, delta=0, reserve=0
  let tookControl=false, viewZoom=1, side=1
  const lens={frame,lock:true}

  function frame(dt,immediate,mode,has,orbit,pitch,zoom,shake,time,manual=0){
    base.aspect=camera.aspect
    base.fov=camera.fov
    normal.frame(dt,immediate,mode,has,orbit,pitch,zoom,shake,time)
    const clip=driver.performance
    const perf=shots[clip?.name] && clip.origin && Number.isFinite(clip.frame)
      && Number.isFinite(clip.weight) && Number.isFinite(clip.yaw)?clip:null
    if(!perf){
      act=null
      reserve=0
    }
    const starting=perf && (act!==perf.name || immediate)
    viewZoom=immediate||!act||starting?zoom:mix(viewZoom,zoom,1-Math.exp(-13.2*dt))
    if(starting){
      act=perf.name
      delta=0
      reserve=0
      tookControl=false
      // At the far rail, run across the screen the other way if that
      // gives the shorter turn. Stick to that side for the whole move.
      const prop=propLayouts[act],d=perf.yaw-orbit
      side=prop && Math.abs(turn(d-prop.view))<Math.abs(turn(d+prop.view))?-1:1
    }
    // A drag wins immediately over authored angles and stays in control
    // until recovery. Keep Follow aligned with the user's movement frame.
    if(manual>0)tookControl=true
    const show=lens.lock && mode!=='free'?1:0
    const direct=mode==='duel'&&!tookControl?1:0
    featured=starting?show:featured+clamp(show-featured,-dt/.36,dt/.36)
    directed=starting?direct:directed+clamp(direct-directed,-dt/.24,dt/.24)
    const w=act?clamp(perf.weight)*ease(featured):0
    if(w<.00001){
      camera.position.copy(base.position)
      camera.quaternion.copy(base.quaternion)
      camera.updateMatrixWorld()
      look.copy(baseLook)
      return
    }

    const jump=act==='Twist', f=clamp(perf.frame,0,120)
    const {keys,view}=shots[act]
    path(route,keys,f)
    const angle=perf.yaw+view
    const c=Math.cos(angle), s=Math.sin(angle)
    aim.set(route[1]*c+route[3]*s,route[2],route[3]*c-route[1]*s).add(perf.origin)
    const phase=ease((f-5)/107)
    const rise=ease((f-17)/30)*(1-ease((f-67)/30))
    let arc=angle+(jump?.115-.223*phase:-.24+.48*phase)
    let tilt=jump?.147-.175*rise:.156-.136*rise
    if(act==='Bank'){
      // Swing level with the wall to reveal both soles on the strike face.
      const hit=ease((f-24)/27)*(1-ease((f-61)/37))
      arc=perf.yaw+side*(view-.335*hit+.095*phase)
      tilt=.128-.123*rise+.055*ease((f-67)/17)
    }else if(act==='Vault'){
      // Look down over the cap, retaining the palm pivot in silhouette.
      arc=perf.yaw+side*(view+.115-.245*phase)
      tilt=.162+.103*rise
    }else if(act==='Seal'){
      // See the fingerwork head-on, then reveal the length of the thrust.
      arc=angle-.205*(1-ease(f/46))+.47*ease((f-61)/52)
      tilt=.092-.118*ease((f-33)/41)+.052*ease((f-83)/36)
    }else if(act==='Dawn'){
      arc=angle+.132-.213*phase
      tilt=.138-.157*ease((f-50)/27)+.131*ease((f-77)/25)
    }else if(act==='Slip'){
      arc=angle-.226+.28*ease((f-11)/55)+.19*ease((f-76)/39)
      tilt=.132-.087*ease((f-12)/42)-.085*ease((f-58)/20)+.158*ease((f-79)/32)
    }else if(act==='Anvil'){
      // Keep the rear foot visible in the crossover, then reveal the
      // front of the body while she hangs for the hammer strike.
      arc=angle-.21-.29*ease((f-2)/23)+.64*ease((f-27)/33)+.60*ease((f-58)/56)
      tilt=.119-.063*ease((f-9)/17)-.176*ease((f-24)/14)-.03*ease((f-40)/12)
        +.075*ease((f-51)/10)+.108*ease((f-71)/41)
    }else if(act==='Cyclone'){
      // Track the outside shoulder so the kicking leg clears the face
      // in the second rotation instead of pointing straight at the lens.
      arc=angle-.16+.20*ease((f-12)/31)-.535*ease((f-42)/30)+.44*ease((f-74)/38)
      tilt=.115-.138*ease((f-31)/32)+.155*ease((f-68)/28)
    }

    axis.setFromMatrixColumn(base.matrixWorld,2)
    const baseYaw=Math.atan2(axis.x,axis.z)
    const basePitch=Math.asin(clamp(axis.y,-1,1))
    const dist=base.position.distanceTo(baseLook)
    look.copy(base.position).addScaledVector(axis,-dist)
    // Keep one branch of the angle across the back of the ring.
    delta+=turn(arc-baseYaw-delta)
    const yaw=baseYaw+delta*w*ease(directed)
    const requested=mix(basePitch,mix(pitch,tilt,ease(directed)),w)

    const width=globalThis.innerWidth||1280,h=globalThis.innerHeight||720
    const half=Math.tan(camera.fov*Math.PI/360),aspect=camera.aspect
    const top=clamp(1-2*(width>900?63:52)/h,.62,.86)
    const bottom=clamp(1-2*(width>900?89:width<=550?143:74)/h,.55,.825)
    const target=Math.max(route[4]/(top+bottom),route[5]/(1.84*aspect))*viewZoom/half
    // Raise the subject slightly when the action controls need the space.
    aim.y-=.5*(top-bottom)*half*target
    look.lerp(aim,w)
    // Keep the lens physically above the platform in narrow zoomed-out views.
    const minimum=Math.asin(clamp((.28-look.y)/mix(dist,target,w),-1,1))
    const elevation=Math.max(requested,minimum)
    const sy=Math.sin(yaw),cy=Math.cos(yaw)
    const sp=Math.sin(elevation),cp=Math.cos(elevation)
    axis.set(sy*cp,sp,cy*cp)
    const forecast=study(act,f,yaw-angle,elevation,half,aspect,top,bottom,target)
    const distance=mix(dist,forecast,w)

    // Evaluate the actual blended pose in camera axes. A conservative
    // silhouette guard also covers the palm, feet and moving scarf on orbit.
    let required=0
    function include(p,r){
      const x=p.x-look.x,y=p.y-look.y,z=p.z-look.z
      const horizontal=x*cy-z*sy,front=x*sy+z*cy
      const vertical=y*cp-front*sp,depth=y*sp+front*cp
      required=Math.max(required,depth+Math.max((Math.abs(horizontal)+r)/(.925*aspect),
        (Math.abs(vertical)+r)/(vertical<0?bottom:top))/half)
    }
    for(const m of markers){
      if(m.only&&m.only!==act)continue
      include(m.node?point.copy(m.local).applyMatrix4(m.node.matrixWorld):driver.anchor(m.name,point),m.r)
    }
    if(scarf && scarf.geometry.attributes.position.count===814){
      for(let i=0;i<=36;i+=3)for(let j=0;j<=10;j+=10){
        scarf.getVertexPosition(i*11+j,point)
        include(point.applyMatrix4(scarf.matrixWorld),.027)
      }
    }
    const correction=Math.max(0,required-distance)
    reserve=immediate?correction:Math.max(correction,reserve*Math.exp(-5*dt))
    camera.position.copy(look).addScaledVector(axis,distance+reserve*ease(w/.16))
    camera.position.y=Math.max(.22,camera.position.y)
    camera.lookAt(look)
    camera.updateMatrixWorld()
  }
  return lens
}
