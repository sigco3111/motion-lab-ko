import { DynamicDrawUsage, MathUtils, Quaternion, Vector3 } from 'three'
import { smooth, saturate } from './motion.js'

const vec = () => new Vector3()
const quat = () => new Quaternion()
const up = new Vector3(0,1,0)
const right = new Vector3(1,0,0)
const clamp = MathUtils.clamp
const lerp = MathUtils.lerp
const arc = u => 16 * u*u * (1-u)*(1-u)

// Skyhook's cat shares every vertex of the fitted skin. Bake just the
// two surrounding exposure poses and prepare the next on the CPU. Keep the
// GPU morph array, material, shadow pass and strand atlas intact. Adding
// another 77 permanent GPU targets would tax every ordinary walking frame.
class CatSurface {
  constructor(mesh) {
    this.mesh=mesh
    this.position=mesh.geometry.attributes.position
    if (this.position.isInterleavedBufferAttribute || this.position.itemSize!==3)
      throw Error('Altai needs a contiguous position buffer')
    this.position.setUsage(DynamicDrawUsage)
    this.base=this.position.array.slice()
    this.length=this.base.length
    const slot=()=>({index:-1,through:0,data:new Float32Array(this.length)})
    this.a=slot()
    this.b=slot()
    this.c=slot()
    this.fan=mesh.userData.studyFan={amount:0,forward:0,back:0}
    this.last=null
  }
  reset(){
    if(!this.last)return
    this.position.array.set(this.base)
    this.position.needsUpdate=true
    this.fan.amount=0
    this.a.index=this.b.index=this.c.index=-1
    this.last=null
  }
  bake(slot,clip,frame,progress=1) {
    const delta=clip.delta, weights=clip.weights, n=this.length
    const channels=clip.live[frame]
    const end=Math.ceil(channels.length*progress)
    if(slot.index===frame&&slot.through>=end)return
    const start=frame*(clip.count+2), dst=slot.data
    if(slot.index!==frame) {
      slot.index=frame
      slot.through=0
      dst.fill(0)
    }
    while(slot.through<end) {
      const j=channels[slot.through++]
      const w=weights[start+j]
      const offset=j*n
      for(let i=0;i<n;i++)dst[i]+=delta[offset+i]*w
    }
  }
  update(clip,t,amount) {
    if(amount<=0){this.reset();return}
    if(this.last!==clip){
      this.a.index=this.b.index=this.c.index=-1
      this.last=clip
    }
    const raw=clamp(t*24,0,120)
    const x=Math.abs(raw-Math.round(raw))<1.e-7?Math.round(raw):raw
    const i=Math.floor(x),j=Math.min(i+1,120),fraction=x-i
    if(this.b.index===i){
      const a=this.a;this.a=this.b;this.b=this.c;this.c=a
    }
    this.bake(this.a,clip,i)
    // One 24 fps exposure spans five 120 Hz motor ticks. Spread the
    // following exposure's blend across them to avoid periodic stalls.
    if(j!==i)this.bake(this.b,clip,j,x===0?saturate(amount*3):1)
    if(j<120)this.bake(this.c,clip,j+1,x===0?saturate((amount-.5)*2):saturate(fraction+.2))
    const p=this.position.array, base=this.base
    const a=this.a.data,b=this.b.data
    const u=amount*(1-fraction),v=amount*fraction
    for(let k=0;k<this.length;k++)p[k]=base[k]+u*a[k]+v*b[k]
    this.position.needsUpdate=true
    const w=clip.weights,m=clip.count
    const k=i*(m+2)+m,h=j*(m+2)+m
    this.fan.amount=amount
    this.fan.forward=lerp(w[k],w[h],fraction)
    this.fan.back=lerp(w[k+1],w[h+1],fraction)
  }
}

function orientation(leg,pose) {
  const q=quat()
  for(const i of leg.path)q.multiply(pose.rot[i])
  return q.normalize()
}

// Entry and recovery use actual support changes. The cat gathers in
// staggered diagonal pairs. The theropod plants one leg at a time to
// span the substantially wider filmed stance.
function schedule(leg,cat,out) {
  if(!cat) {
    const first=(leg.side==='left')!==out
    return first ? [.046,.454] : [.515,.934]
  }
  const order=out
    ? {RightFront:0,LeftBack:1,LeftFront:2,RightBack:3}
    : {LeftBack:0,RightFront:1,RightBack:2,LeftFront:3}
  const start=[.048,.128,.499,.594][order[leg.name]]
  return [start,start+.335]
}

class Performance {
  constructor(driver,meta,info,at,surface) {
    this.signature=true
    this.cat=driver.cat
    this.name=info.name
    this.hz=meta.hz
    this.frames=5*this.hz
    this.arcs=info.events
    this.travel=at(info.travel,this.frames+1)
    this.stride=this.travel[this.frames]
    this.duration=info.lead+5+info.tail
    this.meta={studyStart:info.lead,studyDuration:5,studyToClip:info.studyToClip}
    this.lead=info.lead
    this.tail=info.tail
    this.rig=driver.rig
    this.map=meta.bones.map(name=>this.rig.nodes.indexOf(this.rig.find(name)))
    if(this.map.includes(-1))throw Error('Incorrect skeleton for '+this.name)
    const n=this.map.length*(this.frames+1)
    this.translation=at(info.position,n*3)
    this.rotation=at(info.rotation,n*4)
    this.scales=info.scale===undefined?null:at(info.scale,n*3)
    this.support=(info.arcs||[]).map(({node,offset})=>({node:this.map[node],delta:at(offset,360)}))
    this.surface=surface
    if(info.coat) {
      const {vertices,count,delta,weights}=info.coat
      if(!surface || vertices*3!==surface.length)throw Error('Unexpected signature skin')
      this.count=count
      this.delta=at(delta,count*vertices*3,Int16Array)
      this.weights=at(weights,(count+2)*121)
      this.live=Array.from({length:121},(_,frame)=>{
        const channels=[]
        for(let i=0;i<count;i++)if(this.weights[(count+2)*frame+i])channels.push(i)
        return channels
      })
    }
    this.tmp=vec()
    this.q=quat()
    this.first=this.rig.pose()
    this.last=this.rig.pose()
    this.idle=this.rig.pose()
    this.body(0,this.first)
    this.body(5,this.last)
    driver.clips.Idle.sample(0,this.idle)
    this.branch=this.rig.nodes.map(()=>null)
    this.legs=driver.legs.map(leg=>{
      const key=leg.name
      const branch={
        name:key,
        enter:schedule(leg,this.cat,false),exit:schedule(leg,this.cat,true),
        touches:info.plant[key],
        from:vec(),to:vec().fromArray(meta.idle[key]),
        first:vec().fromArray(info.feet[key][0]),last:vec().fromArray(info.feet[key][1]),
        initial:quat(),final:orientation(leg,this.idle),
        q0:orientation(leg,this.first),q1:orientation(leg,this.last),
        rotation:quat(),left:leg.side==='left',front:leg.fore
      }
      leg.upper.traverse(node=>{
        const j=this.rig.nodes.indexOf(node)
        if(j>=0)this.branch[j]=branch
      })
      return branch
    })
  }
  capture(driver) {
    // Capture the actual final IK pose, including a raised paw if the
    // performance starts during a turn or right after a sprint.
    this.incoming=this.rig.pose()
    for(const [i,item]of this.legs.entries()){
      item.from.copy(driver.legs[i].point).sub(driver.pos).applyAxisAngle(up,-driver.yaw)
      item.initial.copy(orientation(driver.legs[i],this.incoming))
    }
  }
  motion(t) {
    const x=clamp(t*this.hz,0,this.frames),i=Math.min(this.frames-1,Math.floor(x))
    return lerp(this.travel[i],this.travel[i+1],x-i)
  }
  path(phase,out) {
    out.set(0,0,this.motion(phase*this.duration-this.lead))
    return 0
  }
  body(t,pose) {
    pose.copy(this.rig.bind)
    const raw=clamp(t*this.hz,0,this.frames)
    const x=Math.abs(raw-Math.round(raw))<1.e-6?Math.round(raw):raw
    const n=this.map.length,i=Math.min(this.frames-1,Math.floor(x)),f=x-i
    const p=this.translation,q=this.rotation,s=this.scales
    for(let k=0;k<n;k++){
      const j=this.map[k],a=i*n+k,b=a+n
      pose.pos[j].fromArray(p,a*3).lerp(this.tmp.fromArray(p,b*3),f)
      // Near-identical float32 quaternions can have dot > 1 before
      // normalization. Normalize both before the shortest-arc test.
      pose.rot[j].fromArray(q,a*4).normalize()
      if(f)pose.rot[j].slerp(this.q.fromArray(q,b*4).normalize(),f).normalize()
      if(s)pose.scl[j].fromArray(s,a*3).lerp(this.tmp.fromArray(s,b*3),f)
    }
    pose.pos[this.rig.rootIndex].z-=this.motion(t)
    // The measured foot arc is zero at both source keys. Only the
    // intermediate trajectory changes, keeping loaded claws on the floor.
    const sample=clamp(24*t,0,120),index=Math.min(Math.floor(sample),119)
    const u=sample-index
    for(const {node,delta} of this.support){
      pose.pos[node].addScaledVector(this.tmp.fromArray(delta,index*3),4*u*(1-u))
    }
    for(const values of pose.shapes)if(values)values.fill(0)
  }
  bridge(out,f,pose) {
    const cat=this.cat
    const a=out?this.last:this.incoming,b=out?this.idle:this.first
    const weight=smooth(f)
    const root=this.rig.rootIndex
    let shift=0,bow=0,sway=0
    for(const [i,item] of this.legs.entries()) {
      const [t0,t1]=out?item.exit:item.enter
      const u=saturate((f-t0)/(t1-t0))
      const start=out?item.last:item.from,end=out?item.to:item.first
      const displacement=Math.hypot(end.x-start.x,end.z-start.z)
      const gain=arc(u)
      const height=cat?clamp(.012+displacement*.18,.015,.084):clamp(.07+displacement*.132,.08,.23)
      item.blend=smooth(u)
      const mark=pose.contacts[i]
      mark.point.lerpVectors(start,end,item.blend)
      mark.point.y+=gain*height
      mark.height=mark.point.y
      mark.locked=Number((u<=0||u>=1)&&mark.height<(cat?.0012:.0022))
      mark.weight=mark.locked||Math.max(0,1-Math.max(0,mark.height)/(cat?.016:.046))
      item.rotation.copy(out?item.q1:item.initial).slerp(out?item.final:item.q0,item.blend)
      const roll=(cat?.145:.111)*gain*Math.sin(u*2*Math.PI)
      item.rotation.premultiply(this.q.setFromAxisAngle(right,roll))
      const side=item.left?-1:1
      shift+=side*gain*(cat?.009:.112)
      bow+=gain*(cat?.006:.062)
      sway+=side*gain*(cat?.003:.068)
    }
    for(let j=0;j<pose.nodes.length;j++){
      const k=this.branch[j]?.blend??weight
      pose.pos[j].lerpVectors(a.pos[j],b.pos[j],k)
      pose.rot[j].copy(a.rot[j]).slerp(b.rot[j],k).normalize()
      pose.scl[j].lerpVectors(a.scl[j],b.scl[j],k)
      const morph=pose.shapes[j]
      if(morph)for(let l=0;l<morph.length;l++)morph[l]=lerp(a.shapes[j][l],b.shapes[j][l],k)
    }
    pose.pos[root].x+=shift
    pose.pos[root].y-=bow
    pose.pos[root].z-=sway
    this.surface?.update(this,out?5:0,out?1-weight:weight)
  }
  sample(phase,pose) {
    const t=phase*this.duration-this.lead
    this.matched=false
    if(t< -1.e-8)this.bridge(false,saturate(1+t/this.lead),pose)
    else if(t>5.00000001)this.bridge(true,saturate((t-5)/this.tail),pose)
    else {
      this.matched=true
      this.body(t,pose)
      this.surface?.update(this,t,1)
      const f=24*t
      for(let i=0;i<this.legs.length;i++){
        const mark=pose.contacts[i]
        mark.weight=mark.locked=Number(this.legs[i].touches.some(([a,b])=>f>=a-.00001&&f<=b+.00001))
      }
    }
    return pose
  }
}

export function readSignatures(driver,data) {
  if(!data)return null
  const view=new DataView(data)
  if(view.getUint32(0,true)!==0x31594b53)throw Error('Unsupported animal performance pack')
  const bytes=view.getUint32(4,true)
  const head=JSON.parse(new TextDecoder().decode(new Uint8Array(data,8,bytes)))
  if(head.actor!==driver.name || head.takes.length!==2)throw Error('Wrong animal performance pack')
  const at=(offset,n,Type=Float32Array)=>new Type(data,8+bytes+offset,n)
  const mesh=driver.cat?driver.rig.nodes.find(n=>n.isSkinnedMesh):null
  const surface=mesh?new CatSurface(mesh):null
  const [signature,encore]=head.takes.map(info=>new Performance(driver,head,info,at,surface))
  return {signature,encore,surface}
}

