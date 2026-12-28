import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { MotionLibrary, approach, bendPath, smooth, wrap } from './motion.js'
import { FootPlants } from './plant.js'
import { createWidow } from './widow.js'
import { createNocturne } from './nocturne.js'
import { readSignatures } from './signature.js'
import { Corner, turnAnchors } from './corner.js'

const v3 = () => new Vector3()
const up = new Vector3(0,1,0)
const clamp = MathUtils.clamp
const pi = Math.PI
const rad=pi/180
const near = (v, target, step) => v + clamp(target-v,-step,step)
const side = d => d<0 ? -1 : 1
const rotation = () => new Quaternion()

// Integral of a smooth step. The width blends velocity continuously on
// both sides of lift-off and touchdown when shortening a jump at a wall.
function ramp(x,width) {
  if(x<=-width)return 0
  if(x>=width)return x
  const u=(x+width)/(2*width)
  return width*u*u*u*(2-u)
}
function airTravel(distance,a) {
  return ramp(distance-a.takeoff,a.edge)-ramp(distance-a.landing,a.edge)
}

// Offset the spine and head toward the next step. The delayed tail bends
// progressively, without replacing the captured tail motion in the clip.
class Tracking {
  constructor(library) {
    this.cat=library.cat
    const n=key => library.find(key)
    this.root=n(this.cat ? 'Hips' : 'Pelvis')
    this.back=(this.cat ? ['Spine','Spine1','Spine2'] : ['Lumbar','Thorax']).map(n).filter(Boolean)
    this.neck=(this.cat ? ['Neck','Nape','Head'] : ['Neck','Atlas','Skull']).map(n).filter(Boolean)
    this.tail=library.nodes.filter(node => /^Tail\d+$/.test(node.name)).sort((a,b)=>a.name.localeCompare(b.name))
    this.history=new Float32Array(this.tail.length)
    this.axis=v3()
    this.inverse=rotation()
    this.parent=rotation()
    this.adjust=rotation()
    this.forward=v3()
    this.headBasis=v3().set(0,0,1)
    this.headQ=rotation()
    const neutral=library.pose()
    library.clips.Idle.sample(0,neutral)
    for(const node of [this.root,...this.back,...this.neck])
      this.headQ.multiply(neutral.rot[library.nodes.indexOf(node)])
    this.headBasis.applyQuaternion(this.headQ.invert())
    this.reset()
  }
  reset() {
    this.lean=this.curve=this.look=this.focus=this.dip=this.driverLag=0
    this.history.fill(0)
  }
  yaw(node,radians) {
    this.axis.copy(up).applyQuaternion(this.inverse.copy(this.parent).invert())
    node.quaternion.premultiply(this.adjust.setFromAxisAngle(this.axis,radians))
    this.parent.multiply(node.quaternion)
  }
  apply(dt,driver,aim) {
    // A complete source take includes its own attention, lean and follow
    // through. Fade the steering history during its lead-in and keep the
    // matched interval unmodified even if a direction is still held.
    if (driver.clip.signature) {
      this.reset()
      return
    }
    if (driver.action?.worldFromStudy) {
      if (driver.action.studyWeight>=1) {
        this.reset()
        return
      }
      aim=0
    }
    const cat=this.cat, moving=driver.cycling, walking=moving || driver.mode==='start'
    const pivot=driver.mode==='turn'
    const p=driver.corner.profile
    const turn=driver.turn
    const speed=driver.vel.length()
    const load=driver.corner.brace
    const lateral=Math.atan2(speed*turn,9.81)
    const incline=walking ? -clamp(lateral*p.grip,-p.lean,p.lean) : pivot?-clamp(turn*.017,-.051,.051):0
    const bend=walking?clamp(driver.curvature*p.length,-p.curve,p.curve):pivot?clamp(turn*.021,-.082,.082):0
    const track=clamp(.71*aim+.125*turn,-p.lead*rad,p.lead*rad)*(driver.action ? .08 : 1)
    const chasing=(walking||pivot)&&!driver.pending&&!driver.action
    this.lean=approach(this.lean,incline,p.response*.69,dt)
    this.curve=approach(this.curve,bend,p.response*.78,dt)
    this.look=approach(this.look,track,p.response,dt)
    this.focus=approach(this.focus,chasing?smooth((Math.abs(track)+Math.abs(turn)*.24)/.29):0,p.response,dt)
    this.dip=approach(this.dip,(pivot?.36*smooth(Math.abs(turn)*.50):0)+.82*load+.27*Math.abs(this.lean)/p.lean,p.response,dt)
    this.root.position.y-=p.drop*this.dip
    this.root.position.x-=this.lean*p.length*.17
    this.root.quaternion.premultiply(this.adjust.setFromAxisAngle(this.axis.set(1,0,0),this.dip*(cat?.093:.069)))
    this.root.quaternion.premultiply(this.adjust.setFromAxisAngle(this.axis.set(0,0,1),this.lean))
    const arc=cat ? -.46*this.curve : 0
    if (cat) {
      bendPath(this.root.position,this.curve/p.length)
      this.root.quaternion.premultiply(this.adjust.setFromAxisAngle(up,arc))
    }
    this.parent.copy(this.root.quaternion)
    const shoulder=this.look*(pivot?.065:walking?.145:0)
    for(const [i,node]of this.back.entries())this.yaw(node,(this.curve+shoulder)*(i+1)/(this.back.length*(this.back.length+1)*.5))
    // Measure the authored gaze first. A pivot clip already leads with
    // the head, so adding a second full turn can make the neck overtwist.
    this.headQ.copy(this.parent)
    for(const node of this.neck)this.headQ.multiply(node.quaternion)
    this.forward.copy(this.headBasis).applyQuaternion(this.headQ)
    const baseGaze=Math.atan2(this.forward.x,this.forward.z)
    const trim=clamp(wrap(this.look-baseGaze),-.92,.92)*this.focus*(pivot?.78:.85)
    for(const node of this.neck)this.yaw(node,trim/this.neck.length)
    this.parent.copy(this.root.quaternion)
    const arcLag=clamp(-turn*p.lag,-.95,.95)
    this.driverLag=approach(this.driverLag,arcLag*(walking?1:pivot?(cat?.72:.43):0),p.response,dt)
    let lag=this.driverLag
    for(let i=0; i<this.tail.length; i++) {
      lag=approach(this.history[i],lag,driver.wolf?36:cat?52:34,dt)
      this.history[i]=lag
      this.yaw(this.tail[i],lag*(1.42-.84*i/(this.tail.length-1))/this.tail.length)
    }
  }
}

class BeastDriver {
  constructor(model, meta, events) {
    this.events=events
    this.rig=new MotionLibrary(model,meta)
    this.clips=this.rig.clips
    this.scene=model.scene
    this.cat=this.rig.cat
    this.wolf=this.rig.wolf
    this.name=this.wolf ? 'Votive' : this.cat ? 'Altai' : 'Caldera'
    this.corner=new Corner(this)
    this.radius=events.radius ?? (this.wolf ? 23 : this.cat ? 13 : 33)
    this.speedMax=(this.clips.Sprint || this.clips.Run).speed
    this.slow=this.clips.Prowl || this.clips.Stalk
    this.controls={
      jab:this.clips.Swipe ? 'Swipe' : 'Bite',
      kick:'Jump',
      spin:this.wolf ? 'Howl' : this.cat ? 'Shake' : 'Roar',
      dodge:this.slow?.name || 'Stalk'
    }
    if(this.clips.Crescent) this.controls.crescent='Crescent'
    this.pos=v3()
    this.vel=v3()
    this.pelvis=v3()
    this.input=v3()
    this.forward=v3()
    this.from=v3()
    this.delta=v3()
    this.source=v3()
    this.path=v3()
    this.pose=this.rig.pose()
    this.previous=this.rig.pose()
    this.outgoing=this.rig.pose()
    this.earlier=this.rig.pose()
    this.tracking=new Tracking(this.rig)
    this.feet=new FootPlants(this.rig)
    this.legs=this.feet.legs
    this.performances=readSignatures(this,meta.signature)
    if(this.performances){
      this.controls.signature=this.performances.signature.name
      this.controls.encore=this.performances.encore.name
    }
    this.reset()
  }
  get cycling() {return this.mode==='cycle'}
  get lastName() {return this.clip.name}
  reset(position, yaw=0) {
    if (position) this.pos.copy(position)
    else this.pos.set(0,0,0)
    this.pos.y=0
    this.yaw=wrap(yaw)
    this.forward.set(Math.sin(yaw),0,Math.cos(yaw))
    this.vel.set(0,0,0)
    this.input.set(0,0,0)
    this.phase=this.time=this.turn=this.speed=this.age=this.curvature=this.sprintTime=0
    this.fadeTime=this.fadeAge=this.previousDt=this.exitDt=0
    this.action=this.buffer=this.pending=null
    this.pivoting=false
    this.corner.reset()
    this.performances?.surface?.reset()
    this.crossing=null
    this.prowling=this.airborne=false
    this.mode='idle'
    this.clip=this.clips.Idle
    this.clip.sample(0,this.pose)
    this.previous.copy(this.pose)
    this.pose.apply()
    this.tracking.reset()
    this.scene.position.copy(this.pos)
    this.scene.rotation.y=this.yaw
    this.scene.updateMatrixWorld(true)
    this.pelvis.setFromMatrixPosition(this.tracking.root.matrixWorld)
    this.restHeight=this.pelvis.y
    this.lift=0
    this.feet.reset(this.yaw)
    return this
  }
  switchTo(mode, clip, duration, phase=0) {
    this.outgoing.copy(this.pose)
    this.earlier.copy(this.previous)
    this.crossing=mode==='cycle' && this.cycling && this.fadeAge>=this.fadeTime ? this.clip : null
    this.crossPhase=this.phase
    this.exitDt=this.fadeAge>.045 ? this.previousDt : 0
    this.fadeTime=duration
    this.fadeAge=0
    this.age=0
    this.mode=mode
    this.clip=clip
    this.phase=phase
  }
  trigger(key) {
    const id=String(key).toLowerCase()
    if (id==='dodge' || id==='prowl' || id==='stalk') {
      this.prowling=!this.prowling
      this.events.action?.(this.controls.dodge, this.prowling ? 'start' : 'end')
      if (!this.action && !this.pending) this.events.move?.(this.prowling ? 'dodge' : null)
      return true
    }
    const command=Object.keys(this.controls).find(k => k===id || this.controls[k].toLowerCase()===id)
    const name=this.controls[command]
    if (!this.clips[name] && !this.performances?.[command]) return false
    if (this.action) {
      const remaining=this.action.duration-this.age
      if (remaining<.32) this.buffer=command
      else if (this.action.key==='spin' && command!=='spin') {
        this.events.action?.(this.action.name,'end')
        this.begin(command)
      }
      else return false
    } else if (this.pivoting || this.performances?.[command] && this.mode!=='idle' ||
               this.speed>.45*this.clips.Walk.speed && this.mode!=='turn') {
      // Plant the last running step before the captured crouch. An instant
      // change to zero speed would throw both feet backwards on the cue.
      this.pending=command
      this.events.move?.(command)
    } else this.begin(command)
    return true
  }
  begin(key) {
    const name=this.controls[key],clip=this.performances?.[key]||this.clips[name]
    if(clip.signature){
      // A long take cannot be squashed into the rim without skating its
      // feet. Use a normal planted pivot toward the nearest free heading.
      const radius=this.pos.length(),stride=clip.stride
      if(stride>0 && radius+stride>this.radius-.01 && radius>.01){
        const theta=wrap(this.yaw-Math.atan2(this.pos.x,this.pos.z))
        const margin=Math.acos(clamp(((this.radius-.01)**2-radius**2-stride**2)/(2*radius*stride),-1,1))
        if(margin>Math.abs(theta)+.001 && this.turnInPlace(side(theta)*(margin-Math.abs(theta)+.02))){
          this.action=this.buffer=null
          this.pending=key
          this.pivoting=true
          this.events.move?.(key)
          return
        }
      }
      clip.capture(this)
    }
    this.switchTo('action',clip,clip.signature?0:Math.min(.17,clip.duration*.18))
    const d=this.pos.x*Math.sin(this.yaw)+this.pos.z*Math.cos(this.yaw)
    const room=Math.sqrt(Math.max(0,d*d+this.radius*this.radius-this.pos.lengthSq()))-d
    const scale=name==='Jump' ? clamp(room/Math.max(.01,clip.stride),0,1) : 1
    this.action={key,name,duration:clip.duration,t:0,phase:0,scale}
    if(clip.meta.studyToClip) {
      const a=this.action, lead=clip.meta.studyStart ?? 0
      a.studyStart=lead
      a.studyDuration=clip.meta.studyDuration ?? clip.duration-lead
      a.clipFromStudy=new Matrix4().set(...clip.meta.studyToClip.flat())
      a.worldFromStudy=new Matrix4()
      a.removeTravel=new Matrix4()
      // At the arena rim use the two opening recovery steps to make
      // room for the whole attack. This keeps the vortex and its fixed
      // rear paw together all the way through the strike.
      const yaw0=clip.path(0,this.source)
      clip.path(1,this.path)
      const end=this.path.sub(this.source).applyAxisAngle(up,this.yaw-yaw0).add(this.pos)
      if(lead>0 && end.length()>this.radius) a.retreat=end.clone().setLength(this.radius-end.length())
      this.placeStudy()
    }
    if(scale<1 && clip.touch>clip.lift) {
      const a=this.action
      clip.path(clip.lift,this.source)
      clip.path(clip.touch,this.path)
      const air=this.path.z-this.source.z
      if(air>.001) {
        // Spend any remaining room on the planted push and braking
        // steps first. Most of the retargeting happens in free flight.
        a.takeoff=this.source.z;a.landing=this.path.z
        a.edge=Math.max(.0001,Math.min(a.takeoff,clip.stride-a.landing,.088*air))
        const ground=clip.stride-air
        a.scale=Math.min(1,room/(ground+.18*air))
        a.flight=(room-a.scale*ground)/air
      }
    }
    this.speed=0
    this.buffer=null
    this.airborne=false
    if (!this.pending) this.events.move?.(key)
    this.pending=null
    this.events.action?.(name,'start')
  }
  // A captured effect lives in the original study camera's world, not
  // on a body bone. Reverse exactly the clip-space root extraction in
  // Motion.sample, including any edge clamp applied to this frame.
  placeStudy() {
    const a=this.action
    const yaw=this.clip.path(a.phase,this.path)
    a.studyTime=clamp(a.t-a.studyStart,0,a.studyDuration)
    const tail=a.duration-a.studyStart-a.studyDuration
    a.studyWeight=(a.studyStart>0 ? smooth(a.t/a.studyStart) : 1)*
      (tail>0 ? smooth((a.duration-a.t)/tail) : 1)
    a.removeTravel.makeTranslation(-this.path.x,-this.path.y,-this.path.z)
    a.worldFromStudy.makeRotationY(this.yaw-yaw).setPosition(this.pos)
      .multiply(a.removeTravel).multiply(a.clipFromStudy)
  }
  endAction() {
    const name=this.action.name, next=this.buffer
    this.action=this.buffer=null
    this.airborne=false
    this.events.action?.(name,'end')
    if (next) this.begin(next)
    else {
      this.events.move?.(this.prowling ? 'dodge' : null)
      this.idle()
    }
  }
  idle(coast=false) {
    this.switchTo('idle',this.clips.Idle,this.cat ? .147 : .19)
    this.speed=0
    if(!coast)this.turn=0
  }
  // Limit requested velocity at the edge, before the hard safety clamp.
  // Pressing into the edge brings the animal to rest instead of running
  // on the spot. Tangential and inward commands remain live.
  rimLimit(angle) {
    const x=this.pos.x,z=this.pos.z,r=this.radius
    const d=x*Math.sin(angle)+z*Math.cos(angle)
    if (d<=0) return Infinity
    const gap=Math.max(0,Math.sqrt(Math.max(0,d*d+r*r-x*x-z*z))-d)
    return Math.sqrt(2*(this.wolf ? 15.6 : this.cat ? 10 : 8)*gap)
  }
  steer(dt, error, limit) {
    this.corner.steer(dt,error,limit)
  }
  locomote(dt,wanted,error) {
    const c=this.clips, cat=this.cat
    const turning=Math.abs(error)
    const align=1-smooth((turning-.23)/1.64)
    const cruise=this.corner.braking?0:Math.min(wanted*align,this.rimLimit(this.yaw))
    const decel=this.pending ? (this.wolf ? 28 : cat ? 22 : 18) : this.corner.deceleration()
    const accel=this.wolf ? 18.8 : cat ? 12.1 : 10.6
    const old=this.speed
    this.speed=near(old,cruise,(cruise>old ? accel : decel)*dt)
    // Brake into a reversal before committing the planted shoulders to the
    // pivot. At speed the neck can lead much faster than the support leg.
    const pivot=turning>1.57 && this.speed>.62*c.Walk.speed
    this.steer(dt,wanted>.005?error:0,pivot ? (cat ? 2.1 : 1.55) : (cat ? 5.6 : 3.75))
    if (this.speed<.005 && cruise<.005) {
      this.speed=0
      if (this.mode!=='idle') this.idle(true)
      else this.phase=(this.phase+dt/c.Idle.duration)%1
      return
    }
    const slow=this.slow || c.Walk
    const runThreshold=Math.sqrt(c.Walk.speed*c.Run.speed)*(this.clip===c.Run ? .90 : 1)
    const slowThreshold=Math.sqrt(c.Walk.speed*slow.speed)*(this.clip===slow ? 1.06 : .88)
    let clip=c.Walk
    if (c.Sprint && this.speed>(c.Run.speed+c.Sprint.speed)*.5) clip=c.Sprint
    else if (this.speed>=runThreshold || (wanted>runThreshold && this.speed>c.Walk.speed*.78)) clip=c.Run
    else if (wanted<slowThreshold && this.speed<slowThreshold && wanted>.003 &&
        (this.clip===slow || this.clip===c.Start || (this.speed<=wanted+.02 && !this.blocked))) clip=slow
    else if (this.speed<slowThreshold && this.clip===slow && wanted>0) clip=slow
    if (!this.cycling || this.clip!==clip) {
      const linked=this.mode==='start' && this.phase>=.99 && clip===(this.clip===c.RunStart ? c.Run : c.Walk)
      const phase=linked ? this.clip.meta.exit?.phase ?? 0 : clip.match(this.pose)
      this.switchTo('cycle',clip,linked ? 0 : cat ? .127 : .175,phase)
    }
    const travel=(old+this.speed)*.5*dt
    this.phase=(this.phase+travel/clip.stride)%1
    const arc=this.yaw-.5*this.turn*dt
    this.pos.x+=Math.sin(arc)*travel
    this.pos.z+=Math.cos(arc)*travel
  }
  turnInPlace(error) {
    const clip=error>0 ? this.clips.TurnLeft : this.clips.TurnRight
    if (!clip || Math.abs(clip.arc)<.02) return false
    const prep=this.corner.pivot(error,clip)
    this.switchTo('turn',clip,prep)
    clip.turnAnchors??=turnAnchors(clip)
    this.speed=0
    return true
  }
  // Travel is sampled from the same time as the body. Removing it in
  // Motion.sample and then applying its increment here avoids double motion.
  authored(dt, error) {
    const clip=this.clip, mode=this.mode, a=this.action
    const t=this.phase
    const factor=mode==='turn' ? this.rotationScale : 1
    const yaw0=clip.path(t,this.source)
    const u=Math.min(1,(this.age+dt)/(mode==='action' ? clip.duration : this.playTime))
    const phase=mode==='start' ? u+(1-this.startSlope)*u*(1-u) : u
    const yaw1=clip.path(phase,this.path)
    const yaw=this.yaw
    this.delta.subVectors(this.path,this.source)
    if (a) this.delta.multiplyScalar(a.scale)
    if (a?.edge) this.delta.z+=(airTravel(this.path.z,a)-airTravel(this.source.z,a))*(a.flight-a.scale)
    this.delta.applyAxisAngle(up,yaw-yaw0)
    if(a?.retreat) {
      const scale=clip.duration/(.53*a.studyStart)
      this.delta.addScaledVector(a.retreat,smooth(phase*scale)-smooth(t*scale))
    }
    this.pos.x+=this.delta.x
    this.pos.z+=this.delta.z
    let change=(yaw1-yaw0)*factor
    if(mode==='turn'&&this.corner.carry)
      change+=this.corner.remainder(phase)-this.corner.remainder(t)
    this.yaw=wrap(yaw+change)
    if (mode!=='start'&&mode!=='stop') this.turn=change/dt
    this.speed=this.delta.length()/dt
    if(mode==='start' && phase>=1) {
      const exit=clip===this.clips.RunStart ? this.clips.Run : this.clips.Walk
      this.speed=exit.speed*this.startSlope*clip.duration/this.playTime
    }
    this.phase=phase
    if (mode==='start'||mode==='stop') this.steer(dt,mode==='stop'?0:error,this.cat ? 3.6 : 2.7)
    if (!a) return
    a.t=phase*clip.duration
    a.phase=phase
    const crossed=value => t<value && phase>=value
    if(clip.signature) {
      const frame=24*(a.t-clip.lead)
      this.airborne=a.name==='Leap'&&frame>=60-1.e-7&&frame<85-1.e-7
      for(const [index,event] of clip.arcs) {
        if(!crossed((clip.lead+index/24-1.e-8)/clip.duration))continue
        this.events.action?.(a.name,event)
        if(event==='launch')this.events.sound?.dash?.()
        if(event==='land')this.events.land?.(this.pos,1)
        if(event==='strike')this.events.sound?.swing?.('finisher',.93)
      }
    } else if (a.name==='Jump') {
      const launch=clip.lift<clip.touch ? clip.lift : .255
      const impact=clip.lift<clip.touch ? clip.touch : .74
      this.airborne=phase>=launch && phase<impact
      if (crossed(launch)) {
        this.events.action?.(a.name,'launch')
        this.events.sound?.dash?.()
      }
      if (crossed(impact)) {
        this.events.action?.(a.name,'land')
        this.events.land?.(this.pos,1)
      }
    } else if (a.key==='crescent' && crossed(clip.meta.impact/clip.duration || .62)) {
      this.events.action?.(a.name,'strike')
      this.events.sound?.swing?.('finisher',1)
    } else if (a.key==='jab' && crossed(clip.meta.impact/clip.duration || .42)) {
      this.events.action?.(a.name,'strike')
      this.events.sound?.swing?.(this.cat ? 'cross' : 'finisher',this.cat ? .68 : .92)
    }
  }
  decide(dt, wanted, error) {
    const c=this.clips, cat=this.cat
    const active=wanted>.005
    if(this.pivoting){
      if(this.phase<1){this.authored(dt,0);return}
      this.pivoting=false
    }
    if (this.pending) {
      if (this.speed>.45*c.Walk.speed) {this.locomote(dt,0,0);return}
      // The captured performance starts from a supported pose. Land
      // the current footfalls before deciding which paws can step out.
      if(this.performances?.[this.pending] &&
          (this.mode!=='idle' || this.age<.38 &&
           (this.fadeAge<this.fadeTime || this.legs.some(leg=>!leg.planted||leg.adjust)))){
        this.locomote(dt,0,0)
        return
      }
      this.begin(this.pending)
      if(this.pivoting){this.authored(dt,0);return}
    }
    if (this.action) {
      const recovered=(this.action.name==='Jump' && this.age>this.clip.touch*this.clip.duration+.36) ||
        (this.action.key==='spin' && this.phase>.55) || (this.action.key==='jab' && this.phase>.82)
      if (this.phase>=1 || (active && recovered)) this.endAction()
      if (this.action) {this.authored(dt,error);return}
    }
    if (this.mode==='turn' && this.phase<1 && this.corner.pivoting(dt,error,active)) {
      this.authored(dt,error)
      return
    }
    if (this.mode==='turn') this.idle()
    if (active && Math.abs(error)>.69 && this.speed<.03*c.Walk.speed && this.turnInPlace(error)) {
      this.authored(dt,error)
      return
    }
    const fast=wanted>1.32*c.Walk.speed
    if (this.mode==='start' && this.phase<1 && active && Math.abs(error)<.97 &&
        (fast===(this.clip===c.RunStart) || this.age<(cat ? .16 : .22))) {
      this.authored(dt,error)
      return
    }
    if (this.mode==='stop' && this.phase<1 && !active) {
      this.authored(dt,error)
      return
    }
    if (this.mode==='stop' && !active) this.idle()
    if (active && this.mode==='idle' && c.Start && Math.abs(error)<.70 &&
        wanted>.20*c.Walk.speed && this.rimLimit(this.yaw)>c.Walk.speed) {
      const clip=fast && c.RunStart && this.rimLimit(this.yaw)>c.Run.speed ? c.RunStart : c.Start
      this.switchTo('start',clip,.08)
      const ratio=wanted/c.Walk.speed
      this.playTime=clip.duration*(clip===c.RunStart ? 1 : ratio>1.32 ? .50 : ratio<.74 ? .92 : .70)
      this.startSlope=clamp(ratio,.25,1)*this.playTime/clip.duration
      this.authored(dt,error)
      return
    }
    const stop=this.clip===c.Run ? c.RunStop : this.clip===c.Walk ? c.Stop : null
    if (!active && stop && this.cycling && this.speed>.74*this.clip.speed && this.rimLimit(this.yaw)>this.clip.speed) {
      const p=stop.meta.entry?.phase ?? 0
      if (Math.abs(wrap((this.phase-p)*2*pi))<(stop===c.RunStop ? .37 : .89)) {
        this.switchTo('stop',stop,.116)
        this.playTime=stop.duration
        this.authored(dt,0)
        return
      }
    }
    this.locomote(dt,wanted,error)
  }
  step(dt, input, running=false) {
    if (!(dt>0) || !Number.isFinite(dt)) return this
    if (dt>1/120+1e-10) {
      const count=Math.ceil(dt*120)
      for(let i=0;i<count;i++) this.step(dt/count,input,running)
      return this
    }
    this.time+=dt
    this.input.copy(input)
    this.input.y=0
    this.from.copy(this.pos)
    const magnitude=Math.min(1,this.input.length())
    const active=magnitude>.035
    const angle=active ? Math.atan2(this.input.x,this.input.z) : this.yaw
    let error=wrap(angle-this.yaw)
    if (Math.abs(error)>pi-.033 && this.turn) error=side(this.turn)*Math.abs(error)
    error=this.corner.prepare(error,active)
    if (running && active && magnitude>.85 && Math.abs(error)<.34 && !this.action) this.sprintTime+=dt
    else this.sprintTime=0
    const fast=this.sprintTime>1.07 ? this.speedMax : this.clips.Run.speed
    const cap=running ? fast : (this.prowling && this.slow ? this.slow.speed : this.clips.Walk.speed)
    const wanted=active ? Math.min(cap*magnitude,this.rimLimit(angle)) : 0
    this.blocked=wanted<cap*magnitude-.001
    this.decide(dt,wanted,error)
    const length=this.pos.length()
    if (length>this.radius) this.pos.multiplyScalar(this.radius/length)
    if (this.action?.worldFromStudy) this.placeStudy()
    this.vel.subVectors(this.pos,this.from).multiplyScalar(1/dt)
    this.corner.update(dt)
    const bendLimit=this.cat ? 1.26/this.rig.scale : .5
    const bend=this.cycling || this.mode==='start' ? clamp(this.turn/Math.max(this.speed,.35),-bendLimit,bendLimit) : 0
    this.curvature=approach(this.curvature,bend,this.cat ? 25 : 19,dt)
    this.forward.set(Math.sin(this.yaw),0,Math.cos(this.yaw))
    this.previous.copy(this.pose)
    this.clip.sample(this.phase,this.pose)
    if(this.mode==='turn'&&this.clip.turnAnchors) {
      const raw=this.phase*this.clip.frames,j=Math.min(this.clip.frames-1,Math.floor(raw))
      for(const [i,mark] of this.pose.contacts.entries()){
        const yaw=this.clip.turnAnchors[i]
        mark.turn=(this.rotationScale-1)*MathUtils.lerp(yaw[j],yaw[j+1],raw-j)
        mark.point.applyAxisAngle(up,mark.turn)
      }
    }
    this.fadeAge+=dt
    this.age+=dt
    if (this.fadeAge<this.fadeTime) {
      // Advance both loops by the same distance. Freezing the source here
      // would peel a planted paw off the ground while the body moves on.
      if (this.crossing) {
        this.crossPhase=(this.crossPhase+this.vel.length()*dt/this.crossing.stride)%1
        this.crossing.sample(this.crossPhase,this.outgoing)
      }
      this.pose.fade(this.outgoing,this.earlier,this.fadeAge/this.fadeTime,this.fadeTime,this.crossing ? 0 : this.exitDt)
    }
    this.pose.apply()
    this.scene.position.copy(this.pos)
    this.scene.rotation.y=this.yaw
    this.tracking.apply(dt,this,error)
    this.scene.updateMatrixWorld(true)
    if(this.clip.signature||this.action?.studyWeight>=1)this.feet.study(this,dt,this.pose.contacts)
    else this.feet.update(this,dt,this.pose.contacts)
    this.pelvis.setFromMatrixPosition(this.tracking.root.matrixWorld)
    this.lift=Math.max(0,this.pelvis.y-this.restHeight)
    this.previousDt=dt
    return this
  }
}

export function createBeast(model, meta, events={}) {
  if(meta.names?.[0]==='Prosoma'||meta.character==='Nocturne'||model.scene.getObjectByName('Prosoma'))return createNocturne(model,meta,events)
  if (meta.names?.[0]==='Carriage' || meta.character==='Widow' || model.scene.getObjectByName('Carriage')) return createWidow(model,meta,events)
  return new BeastDriver(model, meta, events)
}

