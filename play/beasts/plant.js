import { MathUtils, Quaternion, Vector3 } from 'three'
import { approach, bendPath, smooth, saturate, wrap } from './motion.js'
import { bindSoles } from './sole.js'

const v3=() => new Vector3()
const quat=() => new Quaternion()
const up=new Vector3(0,1,0)
const clamp=MathUtils.clamp

function limbState(bind,library) {
  const path=[]
  for(let n=bind.pad;n?.isBone;n=n.parent) path.unshift(library.nodes.indexOf(n))
  return {
    ...bind,
    scale:library.scale,
    path, orientation:quat(),
    chain:[bind.upper,bind.lower,bind.ankle,bind.pad],
    side:bind.name.startsWith('Left') ? 'left' : 'right',
    fore:bind.name.endsWith('Front'),
    rear:bind.name.endsWith('Back'),
    point:v3(), direction:v3(), anchor:v3(), offset:v3(), release:v3(), forward:v3(), raw:v3(),
    from:v3(), adjust:0, elapsed:0, constraint:v3(),
    planted:false, free:0, age:0, weight:0, locked:0, twist:0,
    lastStrike:-Infinity, anchorYaw:0
  }
}

// Solve the actual digitigrade chain. The wrist / hock keeps its authored
// inclination until reaching the requested pad would overextend the knee.
// Preserve each animated segment length and the pad's pitch and roll.
class LegSolver {
  constructor() {
    this.current=Array.from({length:4}, v3)
    this.result=Array.from({length:4}, v3)
    this.rot=Array.from({length:4}, quat)
    this.to=Array.from({length:4}, quat)
    this.axis=v3()
    this.side=v3()
    this.sole=v3()
    this.old=v3()
    this.next=v3()
    this.scale=v3()
    this.parent=quat()
    this.delta=quat()
  }
  solve(leg, desired, twist, yaw) {
    const chain=leg.chain
    const [h,k,a,p]=this.current, [start,knee,hock,pad]=this.result
    const {axis,side,sole,old,next,scale,parent,delta}=this
    for (let j=0; j<4; j++) chain[j].matrixWorld.decompose(this.current[j],this.rot[j],scale)
    this.to[3].setFromAxisAngle(up,twist).multiply(leg.orientation)
    pad.copy(desired).sub(sole.copy(leg.local).multiply(scale).applyQuaternion(this.to[3]))
    start.copy(h)
    const upper=h.distanceTo(k), lower=k.distanceTo(a), distal=a.distanceTo(p)
    const full=upper+lower+distal
    const limit=full*.99988
    axis.subVectors(pad,h)
    // A cat's scapula glides with its foreleg. When a curved stride would
    // otherwise pull a loaded paw off its anchor, protract the blade along
    // the limb before reaching the extension limit. Hip excursion stays
    // much smaller. Never stretch the three links themselves.
    const correction=desired.distanceTo(leg.raw)
    const compliance=smooth((correction/full-.01)/.21)
    const margin=.002+full*compliance*(leg.fore ? .071 : .025)
    const shortage=axis.length()-limit
    if (shortage>-margin && correction>.001) {
      const slide=leg.fore ? chain[0].parent : chain[0]
      const cap=leg.scale*(leg.fore ? .044 : leg.rear ? .013 : .028)
      const shift=Math.min(cap,shortage<margin ? (shortage+margin)**2/(4*margin) : shortage)
      parent.setFromRotationMatrix(slide.parent.matrixWorld).normalize().invert()
      next.copy(axis).setLength(shift)
      slide.position.add(old.copy(next).applyQuaternion(parent))
      slide.updateMatrixWorld(true)
      h.add(next)
      k.add(next)
      a.add(next)
      p.add(next)
      start.copy(h)
      axis.subVectors(pad,h)
    }
    if (axis.lengthSq()>limit*limit) {
      // Preserve floor clearance first. Slide back inside the reach sphere
      // instead of stretching through it or lifting the toes into the air.
      const margin=Math.sqrt(Math.max(0,limit*limit-axis.y*axis.y))
      const flat=Math.hypot(axis.x,axis.z)
      const factor=flat>.00001 ? Math.min(1,margin/flat) : 0
      axis.set(axis.x*factor,clamp(axis.y,-limit,limit),axis.z*factor)
      pad.copy(h).add(axis)
    }
    const range=axis.length()
    if (range<1e-6 || distal<1e-6) return
    axis.multiplyScalar(1/range)
    old.subVectors(p,a).normalize()
    // The third segment can swivel a little with a changing support vector.
    delta.setFromUnitVectors(next.subVectors(p,h).normalize(),axis)
    old.lerp(sole.copy(old).applyQuaternion(delta),.27).normalize()
    const axial=old.dot(axis)
    const allowed=(range*range+distal*distal-((upper+lower)*.99994)**2)/(2*range*distal)
    // Share the last few degrees of extension between the knee and
    // hock. A hard clamp here can unfold the entire knee in one tick
    // when the paw returns inside the reach sphere after a rapid turn.
    const bend=Math.max(0,1-axial),room=Math.max(0,1-allowed)
    const tangency=bend*room/Math.max(1e-8,bend+room)
    const fraction=1-MathUtils.lerp(Math.min(bend,room),tangency,compliance)
    side.copy(old).addScaledVector(axis,-axial)
    if (side.lengthSq()<.004) {
      next.set(Math.cos(yaw),0,-Math.sin(yaw))
      side.addScaledVector(sole.crossVectors(axis,next),.064-side.length())
    }
    hock.copy(pad).addScaledVector(axis,-distal*fraction)
      .addScaledVector(side.normalize(),-distal*Math.sqrt(Math.max(0,1-fraction*fraction)))
    axis.subVectors(hock,h)
    const d=axis.length()
    if (d<1e-6) return
    axis.multiplyScalar(1/d)
    // Parallel transport of the original knee plane avoids pole flips near
    // extension, including the opposite bend of a feline front leg.
    old.subVectors(a,h).normalize()
    side.subVectors(k,h)
    side.addScaledVector(old,-side.dot(old))
    const depth=side.length()
    if (depth<upper*.12) {
      next.set(Math.cos(yaw),0,-Math.sin(yaw))
      side.addScaledVector(sole.crossVectors(old,next),(upper*.12-depth)*(leg.fore ? -1 : 1))
    }
    side.normalize().applyQuaternion(delta.setFromUnitVectors(old,axis))
    const along=(upper*upper+d*d-lower*lower)/(2*d)
    knee.copy(h).addScaledVector(axis,along).addScaledVector(side,Math.sqrt(Math.max(0,upper*upper-along*along)))
    for (let j=0; j<3; j++) {
      old.subVectors(this.current[j+1],this.current[j]).normalize()
      next.subVectors(this.result[j+1],this.result[j]).normalize()
      this.to[j].setFromUnitVectors(old,next).multiply(this.rot[j])
    }
    parent.setFromRotationMatrix(chain[0].parent.matrixWorld).normalize()
    for (let j=0; j<4; j++) {
      chain[j].quaternion.copy(parent).invert().multiply(this.to[j]).normalize()
      parent.copy(this.to[j])
    }
    chain[0].updateMatrixWorld(true)
  }
}

export class FootPlants {
  constructor(library) {
    this.legs=library.legs.map(bind=>limbState(bind,library))
    bindSoles(library,this.legs)
    for (const leg of this.legs) leg.mate=this.legs.findIndex(x=>x.fore===leg.fore&&x.side!==leg.side)
    this.cat=library.cat
    this.wolf=library.wolf
    this.scale=library.scale
    this.tolerance=this.cat ? .0012*this.scale : .0022
    this.solver=new LegSolver()
    this.quat=quat()
    this.desired=v3()
    this.lead=v3()
    this.target=v3()
    this.balance=v3()
  }
  reset(yaw) {
    this.ready=0
    this.balance.set(0,0,0)
    for (const leg of this.legs) {
      leg.point.copy(leg.local).applyMatrix4(leg.pad.matrixWorld)
      leg.anchor.copy(leg.point)
      leg.offset.set(0,0,0)
      leg.planted=true
      leg.age=leg.free=leg.twist=leg.adjust=leg.elapsed=leg.flare=0
      leg.weight=leg.locked=1
      leg.anchorYaw=yaw
      leg.lastStrike=-Infinity
      this.quat.setFromRotationMatrix(leg.pad.matrixWorld).normalize().invert()
      leg.direction.set(Math.sin(yaw),0,Math.cos(yaw))
      leg.forward.copy(leg.direction).applyQuaternion(this.quat)
      leg.reach=leg.lower.position.length()+leg.ankle.position.length()+leg.pad.position.length()
    }
  }
  // Fast opposite commands can put a planted foot beyond the end of
  // the limb. Yield a few centimetres at the pelvis before solving the
  // separate legs. This is a world-space offset and decays after release.
  support(driver,dt,marks) {
    const shift=this.balance.multiplyScalar(Math.exp(-dt*17))
    const {target,lead,quat}=this
    for(let i=0;i<this.legs.length;i++) {
      const leg=this.legs[i],mark=marks[i]
      leg.orientation.setFromAxisAngle(up,driver.yaw)
      for(const index of leg.path)leg.orientation.multiply(driver.pose.rot[index])
      leg.orientation.normalize()
      if(!leg.planted || leg.adjust || mark.locked<=.41 || mark.point.y>this.tolerance)continue
      quat.setFromAxisAngle(up,leg.twist).multiply(leg.orientation)
      const offset=leg.constraint.copy(leg.anchor)
      offset.y=mark.point.y
      offset.sub(target.copy(leg.local).applyQuaternion(quat))
      offset.sub(target.setFromMatrixPosition(leg.upper.matrixWorld))
      lead.copy(offset).sub(shift)
      const allowed=leg.reach*.9995+this.scale*(leg.fore ? .034 : leg.rear ? .008 : .021)
      const gap=lead.length()-allowed
      if(gap>0) shift.add(lead.setLength(gap))
    }
    shift.clampLength(0,this.scale*(this.wolf ? .104 : this.cat ? .088 : .123))
    if(shift.lengthSq()>1e-12) {
      const root=driver.tracking.root
      root.position.add(lead.copy(shift).applyAxisAngle(up,-driver.yaw))
      root.updateMatrixWorld(true)
    } else shift.set(0,0,0)
  }
  // When two incompatible clips both claim the same paw is planted, a
  // crossfade alone can drag it from one footprint to another. Pick one
  // loaded paw at a time for a short physical recovery step instead.
  recover(driver,extent) {
    if (driver.time<this.ready || driver.airborne) return
    const settle=driver.mode==='idle' && driver.age>.12
    const blending=driver.fadeAge<=driver.fadeTime+.032
    if (!settle && !blending && !this.cat) return
    // Use the crouch to gather an overextended hind paw before push-off.
    const gather=this.cat && driver.action?.name==='Jump' && driver.phase<.123
    const threshold=(settle || gather ? .25 : blending ? .53 : .79)*extent
    const clip=driver.clip, frame=Math.round(driver.phase*clip.frames)
    let largest=threshold, candidate=null, grounded=0
    for (let i=0; i<this.legs.length; i++) {
      const leg=this.legs[i], mark=clip.marks[i]
      if (!leg.planted) continue
      grounded++
      if (!mark.locked[frame] || leg.adjust) continue
      if (gather && !leg.rear) continue
      const target=this.target.fromArray(mark.local[frame])
      bendPath(target,driver.curvature).applyAxisAngle(up,driver.yaw).add(driver.pos)
      const distance=Math.hypot(target.x-leg.anchor.x,target.z-leg.anchor.z)
      if (distance>largest) {candidate=leg;largest=distance}
    }
    if (!candidate || grounded<2) return
    candidate.from.copy(candidate.point)
    candidate.adjust=(this.cat ? .119 : .197)+Math.min(.076,.038*largest/extent)
    candidate.elapsed=0
    this.ready=driver.time+candidate.adjust*(this.cat ? .55 : .93)
  }
  // A matched interval already contains the original support constraints.
  // Keep those poses verbatim. Solve only the short placement steps at
  // either end, with an independent pad orientation in the motor's frame.
  study(driver,dt,marks) {
    const clip=driver.clip
    this.ready=0
    this.balance.set(0,0,0)
    for(const [i,leg]of this.legs.entries()) {
      const mark=marks[i]
      const {raw,point,direction}=leg
      raw.copy(leg.local).applyMatrix4(leg.pad.matrixWorld)
      if(clip.signature&&!clip.matched) {
        const live=clip.legs[i]
        const target=this.desired.copy(mark.point).applyAxisAngle(up,driver.yaw).add(driver.pos)
        leg.orientation.setFromAxisAngle(up,driver.yaw).multiply(live.rotation)
        this.quat.setFromRotationMatrix(leg.pad.matrixWorld).normalize()
        if(target.distanceToSquared(raw)>1.e-11||Math.abs(this.quat.dot(leg.orientation))<.999999999)
          this.solver.solve(leg,target,0,driver.yaw)
      }
      point.copy(leg.local).applyMatrix4(leg.pad.matrixWorld)
      direction.copy(leg.forward).transformDirection(leg.pad.matrixWorld)
      direction.y=0
      direction.normalize()
      const planted=mark.locked>.5
      const land=planted&&!leg.planted&&leg.free>.055&&driver.time-leg.lastStrike>.143
      if(planted) {
        leg.anchor.copy(point)
        leg.anchorYaw=Math.atan2(direction.x,direction.z)
        leg.age+=dt
        leg.free=0
      }else{
        leg.age=0
        leg.free+=dt
      }
      leg.offset.set(0,0,0)
      leg.release.set(0,0,0)
      leg.adjust=leg.elapsed=leg.twist=leg.flare=0
      leg.planted=planted
      leg.weight=mark.weight
      leg.locked=mark.locked
      if(land) {
        const frame=driver.action.studyTime*24
        const power=clip.name==='Leap'&&frame>80&&frame<96 ? .97 : this.cat?.33:.66
        leg.lastStrike=driver.time
        driver.events.footstep?.(point,direction,power,leg.rear)
        driver.events.sound?.step?.(power,leg.side)
      }
    }
  }
  update(driver, dt, marks) {
    const cat=this.cat
    const extent=cat ? .224*this.scale : .575
    const {desired,lead}=this
    this.recover(driver,extent)
    this.support(driver,dt,marks)
    const blending=driver.fadeAge<driver.fadeTime
    // A long running step interrupted by a stop can leave all feet
    // briefly suspended. Ease the nearest sole into support as we brake.
    const settle=blending&&!driver.action ?
      smooth((1.83-driver.speed/driver.clips.Walk.speed)/1.38) : 0
    let gap=Infinity
    for(let i=0;i<this.legs.length;i++){
      const leg=this.legs[i], mark=marks[i]
      if(!leg.sole || mark.height>.25*this.scale ||
          !(blending||leg.adjust||cat&&!driver.clip.meta.studyToClip&&mark.locked<.999)){
        leg.low=undefined
        continue
      }
      leg.raw.copy(leg.local).applyMatrix4(leg.pad.matrixWorld)
      leg.low=leg.sole.bottom(leg)
      if(!leg.adjust)gap=Math.min(gap,mark.point.y+leg.low)
    }
    const drop=gap<.61*extent ? settle*clamp(gap,0,.39*extent) : 0
    for (let i=0; i<this.legs.length; i++) {
      const leg=this.legs[i], mark=marks[i]
      const {raw,point,offset,anchor,direction}=leg
      raw.copy(leg.local).applyMatrix4(leg.pad.matrixWorld)
      // Reconstruct the original world pad orientation from the animation.
      // Torso banking and spinal tracking must not tip a planted sole.
      direction.copy(leg.forward).applyQuaternion(leg.orientation)
      const footYaw=Math.atan2(direction.x,direction.z)
      leg.weight=mark.weight
      leg.locked=mark.locked
      // A fading source may still report a locked pad after the blended
      // pose has already lifted it away from the ground.
      const stick=!leg.adjust && mark.locked > (leg.planted ? .41 : .64) && mark.point.y < this.tolerance
      const acquiring=stick && !leg.planted
      let touchdown=false
      if (!stick && leg.planted) leg.release.copy(offset)
      if (acquiring) {
        leg.anchorYaw=footYaw+leg.twist
        anchor.copy(raw).add(offset)
        touchdown=leg.free > .055 && driver.time-leg.lastStrike > .143
        leg.age=0
      }
      leg.planted=stick
      if (stick) {
        leg.free=0
        leg.flare=0
        leg.age+=dt
        offset.subVectors(anchor,raw)
        offset.y=0
        const limit=driver.mode==='turn'?.58:.28
        leg.twist=clamp(wrap(leg.anchorYaw-footYaw),-limit,limit)
      } else {
        leg.age=0
        leg.free+=dt
        // Project the pressure marker along the same arc as the torso,
        // interpolating off its old anchor while the paw is in flight.
        const curve=driver.curvature
        bendPath(lead.copy(mark.point),curve).applyAxisAngle(up,driver.yaw).add(driver.pos).sub(raw)
        lead.y=0
        lead.clampLength(0,extent)
        // Let the leg come back under the trunk at the top of its arc.
        // The curved trajectory still dictates the planted and rolling
        // portions. A long inside stride otherwise over-bends the knee.
        const arch=cat&&driver.cycling&&leg.rear?smooth(mark.height/(.095*this.scale)):0
        lead.multiplyScalar(1-.29*arch)
        const relax=cat?.113-.052*smooth((driver.speed/driver.clips.Run.speed-.91)/.37):.164
        offset.copy(leg.release).lerp(lead,smooth(leg.free/relax))
        leg.twist=approach(leg.twist,mark.turn+clamp(curve*mark.point.z*.5,-.22,.22),driver.mode==='turn'?35:20,dt)
      }
      desired.copy(raw).add(offset)
      // Keep the artist's rolling pad and toe height even during blends.
      // The ankle may need to bend if neighbouring poses have different arcs.
      const height=mark.point.y
      const depth=height-raw.y
      desired.y=raw.y+clamp(depth,-.68*extent,extent)
      if (leg.adjust) {
        leg.elapsed+=dt
        const u=Math.min(1,leg.elapsed/leg.adjust)
        const goal=bendPath(this.target.copy(mark.point),driver.curvature)
          .applyAxisAngle(up,driver.yaw).add(driver.pos)
        desired.lerpVectors(leg.from,goal,smooth(u))
        desired.y=Math.max(height,desired.y+extent*.22*16*(u*(1-u))**2)
        offset.subVectors(desired,raw)
        offset.y=0
        if (u>=1) leg.adjust=0
      }
      // Altai pivots quickly enough for the incoming hind paw to pass
      // through the outgoing one after a turn reversal. Recover the
      // authored spacing in flight, leaving a loaded sole undisturbed.
      if (this.cat && !this.wolf && !stick) {
        let push=0
        const sign=leg.side==='left'?1:-1
        const {yaw}=driver,c=Math.cos(yaw)*sign,s=Math.sin(yaw)*sign
        if (driver.mode==='turn' && leg.free>.042 && leg.mate>=0) {
          const partner=this.legs[leg.mate]
          const dx=desired.x-partner.point.x,dz=desired.z-partner.point.z
          const room=(mark.point.x-marks[leg.mate].point.x)*sign
          const gap=Math.min(.198,room)-(c*dx-s*dz)
          const near=smooth((.195-Math.abs(s*dx+c*dz))/.125)*smooth((.117-Math.abs(desired.y-partner.point.y))/.089)
          push=clamp(gap,0,.072)*near
        }
        leg.flare=approach(leg.flare,push,108,dt)
        desired.x+=leg.flare*c
        desired.z-=leg.flare*s
        offset.x+=leg.flare*c
        offset.z-=leg.flare*s
      }
      // In a crossfade, the interpolated marker height doesn't capture a
      // curling toe or the tip of a long digit. Project its actual skin.
      if(leg.low!==undefined) {
        if(drop>0&&!leg.adjust)desired.y-=drop*smooth(1-(desired.y+leg.low-gap)/(.26*extent))
        desired.y=Math.max(desired.y,.00004-leg.low)
      }
      this.quat.setFromRotationMatrix(leg.pad.matrixWorld).normalize()
      if (desired.distanceToSquared(raw)>1e-10 || Math.abs(leg.twist)>.0001 ||
          Math.abs(this.quat.dot(leg.orientation))<.99999999) {
        this.solver.solve(leg,desired,leg.twist,driver.yaw)
      }
      point.copy(leg.local).applyMatrix4(leg.pad.matrixWorld)
      if(acquiring)anchor.copy(point)
      direction.copy(leg.forward).transformDirection(leg.pad.matrixWorld)
      direction.y=0
      direction.normalize()
      if (touchdown) {
        leg.lastStrike=driver.time
        const power=driver.action?.name==='Jump' ? 1 : saturate(.19+.79*driver.vel.length()/driver.speedMax)
        driver.events.footstep?.(point,direction,power,leg.rear)
        driver.events.sound?.step?.(power,leg.side)
      }
    }
  }
}

