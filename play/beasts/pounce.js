import { MathUtils, PropertyBinding, Quaternion, Vector3 } from 'three'
import { smooth, wrap } from './motion.js'

const vec=()=>new Vector3()
const quat=()=>new Quaternion()
const up=new Vector3(0,1,0)
const {min,max,sin,cos,abs,PI}=Math
const {clamp}=MathUtils

// The baked action contains its own root travel, claws, body follow and
// landings. Sample its actual clock, extracting XZ once so the gameplay
// camera and the creature agree even on the long backward wind-up.
export class Pounce {
  constructor(d,clip,meta){
    this.d=d
    this.duration=clip.duration
    this.entry=39/120
    this.exit=54/120
    this.length=this.entry+this.duration+this.exit
    this.impact=meta.impact??85/24
    this.strikes=meta.strikes??[16/24,36/24,49/24,this.impact]
    this.point=vec();this.q=quat();this.local=vec();this.offset=vec()
    this.room=vec();this.anchor=vec()
    this.support=d.legs.map(l=>meta.contacts?.filter(c=>c.leg===l.name))
    this.a=vec();this.b=vec();this.parent=quat();this.delta=quat()
    this.poseBefore=Array.from({length:6},vec)
    this.tracks=clip.tracks.map(track=>{
      const parsed=PropertyBinding.parseTrackName(track.name)
      const node=d.scene.getObjectByName(PropertyBinding.sanitizeNodeName(parsed.nodeName))
      const target=node?.[parsed.propertyName]
      if(!target)throw Error('Unsupported Nocturne track '+track.name)
      const root=node===d.root.node&&parsed.propertyName==='position'
      const sample=track.createInterpolant()
      if(root)this.travel=sample
      return {target,sample,root}
    })
    if(!this.travel)throw Error('Pounce requires the Prosoma translation')
    this.route=[]
    for(let i=0;i<=Math.round(48*this.duration);i++)
      this.route.push(this.horizontal(i/48).clone())
    for(const l of d.legs){l.open=vec();l.close=vec()}
    for(const t of [0,this.duration]){
      this.apply(t,1,this.offset)
      d.scene.updateMatrixWorld(true)
      for(const l of d.legs)
        (t?l.close:l.open).copy(l.foot).applyMatrix4(l.chain[4].node.matrixWorld).setY(0)
    }
  }
  horizontal(t){
    return this.local.fromArray(this.travel.evaluate(Math.fround(t))).sub(this.d.root.rest).setY(0)
  }
  // Check the whole take against the reserve. A straight endpoint check
  // misses the withdrawal. When no heading fits at the rim, take a short
  // step away from it before turning into the closest clear direction.
  chooseHeading(){
    const d=this.d
    this.room.copy(d.pos)
    const distance=d.pos.length()
    if(!distance)return d.yaw
    const limit=(d.radius-.007)**2
    for(let i=0;i<=24;i++){
      this.room.copy(d.pos).setLength(max(0,distance-.235*i))
      for(let j=0;j<=72;j++){
        const yaw=d.yaw+(j%2?-1:1)*Math.ceil(j/2)*PI/36
        const c=cos(yaw),s=sin(yaw)
        let free=true
        for(const p of this.route){
          const x=this.room.x+c*p.x+s*p.z,z=this.room.z+c*p.z-s*p.x
          if(x*x+z*z>limit){free=false;break}
        }
        if(free)return wrap(yaw)
      }
    }
    throw Error('Pounce needs more room than this reserve allows')
  }
  start(a){
    a.origin=this.d.pos.clone()
    for(const l of this.d.legs)l.from.copy(l.point)
    this.advance(a,-1)
  }
  advance(a,previous){
    const d=this.d
    const t=clamp(a.t-this.entry,0,this.duration)
    a.f=24*t
    a.studyTime=t
    a.studyWeight=smooth(a.t/this.entry)*smooth((this.length-a.t)/this.exit)
    this.offset.copy(this.horizontal(t))
    if(a.t<this.entry)this.offset.multiplyScalar(a.studyWeight)
    d.pos.copy(this.offset).applyQuaternion(d.yawQ).add(a.origin)
    for(const time of this.strikes){
      const beat=this.entry+time-1.e-8
      if(previous>=beat||a.t<beat)continue
      const main=abs(time-this.impact)<.012
      d.events.land?.(d.pos,main?1:.45)
      if(main){
        d.events.action?.(a.name,'strike')
        d.events.sound?.swing?.('finisher',1)
      }
    }
  }
  apply(t,w,offset){
    for(const track of this.tracks){
      const q=track.sample.evaluate(Math.fround(t))
      const target=track.target
      if(target.isQuaternion){
        this.q.fromArray(q)
        if(w>=1)target.copy(this.q)
        else target.slerp(this.q,w)
        target.normalize()
      }else if(target.isVector3){
        this.point.fromArray(q)
        if(track.root)this.point.sub(offset)
        target.lerp(this.point,w)
      }else for(let i=0;i<target.length;i++)target[i]+=w*(q[i]-target[i])
    }
  }
  pose(a){
    this.apply(a.studyTime,a.studyWeight,this.offset)
  }
  // At the two joins, correct a few millimetres of residual drift from
  // rotation blending. This solver is never used within the source motion.
  hold(l,target) {
    const {chain,p}=l
    const old=this.poseBefore
    for(let i=0;i<5;i++)old[i].setFromMatrixPosition(chain[i].node.matrixWorld)
    old[5].copy(l.foot).applyMatrix4(chain[4].node.matrixWorld)
    if(old[5].distanceToSquared(target)<1.e-13)return
    for(let i=0;i<6;i++)p[i].copy(old[i])
    for(let pass=0;pass<14;pass++){
      p[5].copy(target)
      for(let i=4;i>=0;i--)p[i].sub(p[i+1]).setLength(l.length[i]).add(p[i+1])
      p[0].copy(old[0])
      for(let i=0;i<5;i++)p[i+1].sub(p[i]).setLength(l.length[i]).add(p[i])
      if(p[5].distanceToSquared(target)<1.e-13)break
    }
    this.parent.setFromRotationMatrix(chain[0].node.parent.matrixWorld).normalize()
    for(let i=0;i<5;i++){
      this.a.subVectors(old[i+1],old[i]).normalize()
      this.b.subVectors(p[i+1],p[i]).normalize()
      const b=chain[i]
      b.q.setFromRotationMatrix(b.node.matrixWorld).normalize()
        .premultiply(this.delta.setFromUnitVectors(this.a,this.b))
      b.node.quaternion.copy(this.parent.invert()).multiply(b.q).normalize()
      this.parent.copy(b.q)
    }
    chain[0].node.updateMatrixWorld(true)
  }
  record(a){
    const d=this.d
    d.pelvis.setFromMatrixPosition(d.root.node.matrixWorld)
    let down=0
    for(const l of d.legs){
      if(a.studyWeight<1){
        if(a.t<this.entry)this.anchor.copy(l.open).applyQuaternion(d.yawQ).add(a.origin).lerp(l.from,1-a.studyWeight)
        else this.anchor.copy(l.close).applyQuaternion(d.yawQ).add(a.origin)
        this.hold(l,this.anchor)
      }
      const prior=l.planted
      l.point.copy(l.foot).applyMatrix4(l.chain[4].node.matrixWorld)
      const support=this.support[l.i]
      l.planted=support?.length?support.some(c=>c.start<=a.f+1.e-5&&c.end>=a.f-1.e-5):l.point.y<.00003
      l.locked=+l.planted
      l.weight=1-smooth((l.point.y-.008)/.139)
      l.lift=smooth(l.point.y/.45)
      if(l.planted)down++
      if(l.planted&&!prior){
        l.direction.copy(d.forward)
        d.strike(l,.82)
      }
    }
    d.airborne=!down
  }
}
