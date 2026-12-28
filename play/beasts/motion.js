import { MathUtils, PropertyBinding, Quaternion, Vector3 } from 'three'

const up = new Vector3(0, 1, 0)
const remapName = n => PropertyBinding.sanitizeNodeName(n)
const tau = 2 * Math.PI
const v3 = () => new Vector3()
const quat = () => new Quaternion()
export const saturate = x => Math.min(1, Math.max(0, x))
export function smooth(u) {
  u=saturate(u)
  return u*u*(3-2*u)
}
export const wrap = a => {
  const angle=a - tau * Math.floor(a / tau + .5)
  return Math.abs(angle)>Math.PI-1e-8 ? -Math.PI : angle
}
export const approach = (v, target, rate, dt) => v + (target-v) * -Math.expm1(-rate*dt)

// Bend a straight travel strip into an arc with signed curvature (radians
// per metre). A pad sliding backwards at the straight stride velocity will
// then remain stationary in world space throughout a constant-radius turn.
export function bendPath(p, curvature) {
  if (Math.abs(curvature) < 1e-5) return p
  const radius=1/curvature, turn=p.z*curvature
  const s=Math.sin(turn), c=Math.cos(turn), side=radius-p.x
  return p.set(radius-side*c,p.y,side*s)
}

function blendScalar(a, b, k) {
  return (1-k)*Number(a) + k*Number(b)
}

function lookup(array, index, fraction, fallback = 0) {
  if (!array?.length) return fallback
  return blendScalar(array[index], array[Math.min(index+1, array.length-1)], fraction)
}

function vectorAt(array, i, f, dst) {
  if (!array) return dst.set(0, 0, 0)
  const a = array[i], b = array[Math.min(i+1, array.length-1)]
  return dst.set(blendScalar(a[0], b[0], f), blendScalar(a[1], b[1], f), blendScalar(a[2], b[2], f))
}

// Complete local transforms are necessary here. Both rigs animate joint
// translations as well as rotations. A channel dropped from a clip must go
// back to its bind value, never to the previous frame's IK result.
class Pose {
  constructor(library) {
    this.nodes = library.nodes
    this.pos = this.nodes.map(n => n.position.clone())
    this.rot = this.nodes.map(n => n.quaternion.clone())
    this.scl = this.nodes.map(n => n.scale.clone())
    this.shapes = this.nodes.map(n => n.morphTargetInfluences?.slice())
    this.contacts = library.legs.map(() => ({ point: v3(), locked: 0, weight: 0, height: 0, turn:0 }))
    this.delta = quat()
  }
  copy(other) {
    for (let i=0; i<this.nodes.length; i++) {
      this.pos[i].copy(other.pos[i])
      this.rot[i].copy(other.rot[i])
      this.scl[i].copy(other.scl[i])
      const shape = this.shapes[i]
      if (shape) for (let j=0; j<shape.length; j++) shape[j]=other.shapes[i][j]
    }
    for (let i=0; i<this.contacts.length; i++) {
      const a=this.contacts[i], b=other.contacts[i]
      a.point.copy(b.point)
      a.locked=b.locked
      a.weight=b.weight
      a.height=b.height
      a.turn=b.turn
    }
    return this
  }
  // Blend an incoming sample with the outgoing pose and a short prediction of
  // its velocity. This keeps both position and angular velocity continuous at
  // the switch, even if the blend itself gets interrupted by another command.
  fade(source, before, u, duration, previousDt) {
    if (u >= 1) return this
    const fade = 1 - smooth(u)
    const predict = previousDt > .0001 ? Math.min(4, duration / previousDt * u / (1+2*u)) : 0
    const delta = this.delta
    for (let i=0; i<this.nodes.length; i++) {
      const p=source.pos[i], q=source.rot[i]
      if (predict) {
        this.pos[i].lerp(p, fade).addScaledVector(p, fade*predict).addScaledVector(before.pos[i], -fade*predict)
        const angular=Math.abs(before.rot[i].dot(q))
        delta.copy(before.rot[i]).slerp(q, 1+predict*smooth((angular-.97)/.028)).normalize()
        this.rot[i].slerp(delta, fade).normalize()
      } else {
        this.pos[i].lerp(p, fade)
        this.rot[i].slerp(q, fade)
      }
      this.scl[i].lerp(source.scl[i], fade)
      const shape = this.shapes[i]
      if (shape) for (let j=0; j<shape.length; j++) shape[j] += fade*(source.shapes[i][j] - shape[j])
    }
    for (let i=0; i<this.contacts.length; i++) {
      const a=this.contacts[i], b=source.contacts[i]
      a.point.lerp(b.point,fade)
      a.locked += (b.locked-a.locked)*fade
      a.weight += (b.weight-a.weight)*fade
      a.height += (b.height-a.height)*fade
      a.turn += (b.turn-a.turn)*fade
    }
    return this
  }
  apply() {
    for (let i=0; i<this.nodes.length; i++) {
      const n=this.nodes[i]
      n.position.copy(this.pos[i])
      n.quaternion.copy(this.rot[i])
      n.scale.copy(this.scl[i])
      const shape=this.shapes[i]
      if (shape) for(let j=0; j<shape.length; j++) n.morphTargetInfluences[j]=shape[j]
    }
  }
}

// Contact profiles are baked in the original travelling frame. Cache the
// pressure marker in de-travelled rig coordinates for phase matching.
class Motion {
  constructor(library, clip, data) {
    this.rig=library
    this.name=clip.name
    this.meta=data
    this.duration=data.duration || clip.duration
    this.loop=!!data.loop
    this.frames=data.travel.length-1
    this.motion=data.travel
    this.heading=data.heading || data.yaw
    this.arc=this.heading?.[this.frames] || 0
    this.stride=Math.hypot(this.motion[this.frames][0]-this.motion[0][0], this.motion[this.frames][2]-this.motion[0][2])
    this.speed=this.stride/this.duration
    this.step=v3()
    this.unturn=quat()
    this.channels=clip.tracks.map(track => {
      const path=PropertyBinding.parseTrackName(track.name)
      const node=library.find(path.nodeName)
      const i=library.nodes.indexOf(node)
      if (i<0) throw new Error('Unknown bone in '+clip.name+' / '+track.name)
      const field=({position:'pos',quaternion:'rot',scale:'scl',morphTargetInfluences:'shapes'})[path.propertyName]
      if (!field) throw new Error('Unsupported animation channel '+track.name)
      return { i, field, sample:track.createInterpolant() }
    })
    this.marks=library.legs.map(leg => {
      const c=data.contacts[leg.name]
      const points=c.pad || c.ball
      const local=[]
      for (let i=0; i<=this.frames; i++) {
        const p=v3().fromArray(points[i]).sub(this.step.fromArray(this.motion[i]))
        p.applyAxisAngle(up, -(this.heading?.[i] || 0))
        local.push(p.toArray())
      }
      return { ...c, local }
    })
    this.lift=1
    this.touch=0
    for (let i=0; i<=this.frames; i++) {
      if (this.marks.every(m => !m.locked[i] && m.weight[i]<.15)) {
        this.lift=Math.min(this.lift, i/this.frames)
        this.touch=Math.max(this.touch, i/this.frames)
      }
    }
    this.touch=Math.min(1, this.touch+1/this.frames)
    if (data.airborne) {
      this.lift=data.airborne[0]/this.duration
      this.touch=data.airborne[1]/this.duration
    }
  }
  path(phase, dst) {
    const f=saturate(phase)*this.frames, i=Math.floor(f)
    vectorAt(this.motion, i, f-i, dst)
    return lookup(this.heading, i, f-i)
  }
  sample(phase, pose) {
    const rig=this.rig
    pose.copy(rig.bind)
    const t=saturate(phase)*this.duration
    for (const channel of this.channels) {
      const dst=pose[channel.field][channel.i], value=channel.sample.evaluate(t)
      if (channel.field==='shapes') {
        for(let j=0;j<dst.length;j++) dst[j]=value[j]
      } else dst.fromArray(value)
    }
    // The animation owns the body rise, pitch, lateral sway and gait yaw.
    // Only the explicit sidecar translation and heading belong to the motor.
    const yaw=this.path(phase, this.step)
    this.unturn.setFromAxisAngle(up,-yaw)
    pose.pos[rig.rootIndex].sub(this.step).applyQuaternion(this.unturn)
    pose.rot[rig.rootIndex].premultiply(this.unturn)
    const f=saturate(phase)*this.frames, index=Math.floor(f), k=f-index
    for (let i=0; i<this.marks.length; i++) {
      const src=this.marks[i], dst=pose.contacts[i]
      vectorAt(src.local,index,k,dst.point)
      dst.weight=lookup(src.weight,index,k)
      dst.locked=lookup(src.locked,index,k)
      dst.height=lookup(src.sole||src.clearance,index,k,dst.point.y)
    }
    return pose
  }
  // Compare load and pad locations, not a single arbitrary loop phase.
  // Quadruped gallop and walking can have different lead and support legs.
  match(pose, fallback=0) {
    let score=Infinity, phase=fallback
    const size=this.rig.cat ? .24*this.rig.scale : .75
    for (let i=0; i<this.frames; i++) {
      let value=0
      for (let j=0; j<this.marks.length; j++) {
        const m=this.marks[j], q=m.local[i], actual=pose.contacts[j], p=actual.point
        const load=m.weight[i], dx=q[0]-p.x, dy=q[1]-p.y, dz=q[2]-p.z
        value+=(dx*dx+dy*dy*1.6+dz*dz)*(.35+.42*actual.weight+2.9*actual.locked)
        value+=size*size*(.32*(actual.weight-load)**2+.09*(actual.locked-Number(m.locked[i]))**2)
      }
      if (value<score) {score=value; phase=i/this.frames}
    }
    return phase
  }
}

export class MotionLibrary {
  constructor(model, meta) {
    this.scene=model.scene
    this.nodes=[]
    this.byName=new Map()
    this.scene.traverse(n => {
      if (n.isSkinnedMesh) n.frustumCulled=false
      if (n.isBone || n.morphTargetInfluences) {
        this.nodes.push(n)
        this.byName.set(remapName(n.name), n)
      }
    })
    const root=this.find('Hips') || this.find('Pelvis')
    if (!root) throw new Error('Expected Altai or Caldera skeleton')
    this.cat=root.name==='Hips'
    this.rootIndex=this.nodes.indexOf(root)
    const tracks=meta.gaits || meta.clips || meta.actions || meta
    const idle=tracks.Idle
    if (!idle?.contacts) throw new Error('Idle with foot contacts is required')
    this.legs=Object.entries(idle.contacts).map(([name,c]) => {
      const pad=this.find(c.bone)
      if (!pad) throw new Error('Missing pad '+c.bone)
      const ankle=pad.parent, lower=ankle.parent, upper=lower.parent
      return {name,pad,ankle,lower,upper,local:v3().fromArray(c.local)}
    })
    this.bind=new Pose(this)
    this.clips={}
    for (const clip of model.animations) {
      const data=tracks[clip.name]
      if (data) this.clips[clip.name]=new Motion(this,clip,data)
    }
    for (const id of ['Idle','Walk','Run']) {
      if (!this.clips[id]) throw new Error('Missing '+id+' locomotion data')
    }
    this.wolf=this.cat && !!(this.clips.Howl || meta.character==='Votive' || this.scene.getObjectByName('Votive'))
    const arm=this.legs.find(l=>l.name.endsWith('Front')) || this.legs[0]
    const reach=arm.lower.position.length()+arm.ankle.position.length()+arm.pad.position.length()
    this.scale=this.wolf ? (meta.sizeScale || Math.max(1,reach/.415)) : 1
  }
  find(name) {return this.byName.get(remapName(name))}
  pose() {return new Pose(this)}
}

