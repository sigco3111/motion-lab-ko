import { MathUtils, PropertyBinding, Quaternion, Vector3 } from 'three'
import { approach, saturate, smooth, wrap } from './motion.js'

const v3=()=>new Vector3()
const q4=()=>new Quaternion()
const {sin,cos,PI,sqrt}=Math
const up=new Vector3(0,1,0), right=new Vector3(1,0,0), front=new Vector3(0,0,1)
const clamp=MathUtils.clamp
const between=(t,a,b)=>smooth((t-a)/(b-a))
const pulse=(u,a,b,c,d)=>between(u,a,b)*(1-between(u,c,d))
const get=v=>v3().fromArray(v)
const difference=(a,b)=>v3().subVectors(a,b)
const unit=(a,b)=>difference(a,b).normalize()
const project=(v,n)=>v.addScaledVector(n,-v.dot(n)).normalize()
const tripod=[[0,3,4],[1,2,5]]
const wave=[4,1,2,5,0,3]
const lookAngle=PI/3
const beakSide=new Vector3(cos(lookAngle),0,-sin(lookAngle))
const beakFront=new Vector3(sin(lookAngle),0,cos(lookAngle))
const launch=.285, touch=.935, flight=touch-launch

// Parallel-transport both original bend planes. The two triangles share
// the diagonal from knee to tip, preserving all three segment lengths.
function limb(name,i,info,bones) {
  const [h,k,a,p]=info.stance[i].map(get)
  const axis=unit(p,h), second=unit(p,k)
  const upper=h.distanceTo(k), lower=k.distanceTo(a), distal=a.distanceTo(p)
  const start=info.names.indexOf(name+'.Hip')
  const chain=bones.slice(start,start+3)
  return {
    name,i,start,chain,side:i%2 ? 'left' : 'right',rear:i>3,
    home:p, hip:difference(h,get(info.joints[0])),
    length:upper+lower+distal, upper, lower, distal, diagonal:k.distanceTo(p),
    axis, second, pole:project(difference(k,h),axis), pole2:project(difference(a,k),second),
    segments:[unit(k,h),unit(a,k),unit(p,a)], points:[v3(),v3(),v3(),v3()],
    tip:difference(p,a).applyQuaternion(chain[2].restQ.clone().invert()),
    point:v3(), direction:v3(), from:v3(), to:v3(), homeWorld:v3(),
    weight:1,locked:1,planted:true,age:0,delay:0,duration:0
  }
}

class LegSolver {
  constructor(){
    this.axis=v3();this.normal=v3();this.from=v3();this.delta=q4()
    this.old=[v3(),v3(),v3(),v3()]
    this.pole=v3();this.previousAxis=v3()
    this.parent=q4();this.neutral=q4()
  }
  triangle(root,end,joint,restAxis,pole,a,b,yaw) {
    const {axis,from,normal,delta}=this
    axis.subVectors(end,root)
    const distance=Math.max(1e-8,axis.length())
    axis.multiplyScalar(1/distance)
    from.copy(restAxis).applyQuaternion(yaw)
    normal.copy(pole).applyQuaternion(yaw).applyQuaternion(delta.setFromUnitVectors(from,axis))
    const x=(a*a-b*b+distance*distance)/(2*distance)
    joint.copy(root).addScaledVector(axis,x).addScaledVector(normal,sqrt(Math.max(0,a*a-x*x)))
  }
  place(leg,yaw,body) {
    const {upper,lower,distal,diagonal,points,chain,segments}=leg
    const [h,k,a,p]=points
    p.copy(leg.point)
    const reach=h.distanceTo(p)
    const diagonalMax=Math.min(reach+upper,lower+distal)-.00004
    const diagonalMin=Math.max(Math.abs(reach-upper),Math.abs(lower-distal))+.00004
    const tuck=1-saturate(leg.point.y*.69)
    const d=clamp(diagonal-.087*(1-tuck),diagonalMin,diagonalMax)
    this.triangle(h,p,k,leg.axis,leg.pole,upper,d,yaw)
    this.triangle(k,p,a,leg.second,leg.pole2,lower,distal,yaw)
    let parent=body
    for(let j=0;j<3;j++) {
      const b=chain[j]
      this.from.copy(segments[j]).applyQuaternion(yaw)
      this.axis.subVectors(points[j+1],points[j]).normalize()
      b.q.setFromUnitVectors(this.from,this.axis).multiply(yaw).multiply(b.restQ)
      b.node.quaternion.copy(parent).invert().multiply(b.q).normalize()
      parent=b.q
    }
  }
  // The captured leg has its own bend plane. Preserve that plane when
  // restoring a fixed toe after quaternion interpolation or a crossfade.
  pin(leg,target) {
    const {chain,points,upper,lower,distal}=leg
    const [h,k,a,p]=this.old
    for(let i=0;i<3;i++) this.old[i].setFromMatrixPosition(chain[i].node.matrixWorld)
    p.copy(leg.tip).applyMatrix4(chain[2].node.matrixWorld)
    if(p.distanceToSquared(target)<1e-16)return
    const reach=h.distanceTo(target)
    const d=clamp(k.distanceTo(p),
      Math.max(Math.abs(reach-upper),Math.abs(lower-distal))+1e-7,
      Math.min(reach+upper,lower+distal)-1e-7)
    points[0].copy(h)
    points[3].copy(target)
    for(let i=0;i<2;i++){
      this.previousAxis.subVectors(p,this.old[i]).normalize()
      project(this.pole.subVectors(this.old[i+1],this.old[i]),this.previousAxis)
      this.triangle(points[i],target,points[i+1],this.previousAxis,this.pole,i?lower:upper,i?distal:d,this.neutral)
    }
    this.parent.setFromRotationMatrix(chain[0].node.parent.matrixWorld)
    for(let i=0;i<3;i++) {
      const b=chain[i]
      this.from.subVectors(this.old[i+1],this.old[i]).normalize()
      this.axis.subVectors(points[i+1],points[i]).normalize()
      b.q.setFromRotationMatrix(b.node.matrixWorld).premultiply(this.delta.setFromUnitVectors(this.from,this.axis)).normalize()
      b.node.quaternion.copy(this.parent.invert()).multiply(b.q).normalize()
      this.parent.copy(b.q)
    }
    chain[0].node.updateMatrixWorld(true)
  }
}

// Each wave of feet targets the middle of its *next* support interval.
// Late steering can adjust an airborne destination, never a planted tip.
class Tripods {
  constructor(driver) {
    this.d=driver
    this.future=v3()
    this.adjustment=v3()
    this.reset()
  }
  reset(){
    this.next=0;this.count=0;this.crawl=false
    this.phase=0;this.period=.44
    for(const l of this.d.legs) {
      l.point.copy(l.home).applyAxisAngle(up,this.d.yaw).add(this.d.pos)
      l.to.copy(l.point);l.from.copy(l.point)
      l.planted=true;l.weight=l.locked=1
      l.age=l.delay=l.duration=0
      l.direction.copy(this.d.forward)
    }
  }
  place(l,future) {
    const d=this.d
    // Integrate the turning support arc up to the *middle* of the next
    // stance. Projecting only today's tangent leaves outside legs trailing.
    const rate=d.turn+clamp(d.spin-d.turn,-1.6*future,1.6*future)
    let yaw=rate*future
    if(yaw*d.error>=0)yaw=Math.sign(yaw)*Math.min(Math.abs(yaw),Math.abs(d.error)+.032)
    const half=.5*yaw*d.follow
    const sinc=Math.abs(half)>.0001 ? sin(half)/half : 1
    this.future.copy(d.vel).applyAxisAngle(up,half).multiplyScalar(future*sinc).add(d.pos).clampLength(0,d.radius)
    return this.future.add(l.homeWorld.copy(l.home).applyAxisAngle(up,d.yaw+yaw))
  }
  get touching(){return this.d.legs.every(l=>!l.duration)}
  get settled(){return this.touching&&this.d.legs.every(l=>this.error(l)<.000015)}
  error(l){
    return this.place(l,0).distanceTo(l.point)
  }
  // A moving tripod never gets pulled taut. Brake only when the next
  // fraction of a second would run the last stance leg out of clearance.
  // This matters when a sprint is requested halfway through a slow step.
  leverage(velocity,turn) {
    let gain=1
    for(const l of this.d.legs) {
      if(!l.planted)continue
      const h=this.adjustment.copy(l.hip).applyQuaternion(this.d.yawQ)
      const dx=this.d.pos.x+h.x-l.point.x,dz=this.d.pos.z+h.z-l.point.z
      const r=Math.hypot(dx,dz)
      const length=l.length-.036,height=h.y+this.d.restHeight+.047
      const budget=sqrt(Math.max(.01,length*length-height*height))-r
      const rate=(dx*(velocity.x+turn*h.z)+dz*(velocity.z-turn*h.x))/Math.max(.01,r)
      if(rate>.002)gain=Math.min(gain,clamp(budget/(rate*.046),.06,1))
    }
    return gain
  }
  schedule(l,delay,duration,rest,settle=false) {
    if (l.duration) return
    l.duration=duration;l.age=-delay;l.rest=rest;l.from.copy(l.point);l.settle=settle;l.rate=1
    l.to.copy(this.place(l,duration+delay+rest))
    const amplitude=Math.min(1,l.from.distanceTo(l.to)/1.4)
    const side=clamp(this.d.turn*l.home.x*.23,-1,1)
    const outside=-side*Math.min(1,this.d.speed/1.4)
    l.height=(settle ? .075 : .173+.09*this.d.gallop+.047*outside)+amplitude*(this.crawl ? .075 : .214)
    l.arc=settle ? .02 : (.077+.116*amplitude-.052*outside)
  }
  step(dt,active) {
    const d=this.d,legs=d.legs
    const desired=d.prowling && !d.running && d.speed<1.04
    if (desired!==this.crawl && this.touching) {
      this.next=0;this.count=0;this.crawl=desired
    }
    const effective=Math.max(d.vel.length()+Math.abs(d.turn)*3.72,d.footSpeed)
    const stride=this.crawl ? .213 : .844
    const previous=this.period
    this.period=clamp(stride/Math.max(.01,effective),this.crawl ? .098 : .139,this.crawl ? .298 : .449)
    this.next=Math.min(this.next,this.next*this.period/previous)-dt
    if (active) this.phase=(this.phase+dt/(this.period*(this.crawl ? 6 : 2)))%1
    if (active && this.next<=0 && desired===this.crawl) {
      const t=this.period
      if (this.crawl && legs.reduce((n,l)=>n+Number(!!l.duration),0)<2) {
        const l=legs[wave[this.count%6]]
        this.schedule(l,0,t*1.79,t*1.98)
        this.count++
        this.next=t
      } else if (this.touching) {
        if (this.count===0) {
          // Give the first lift to the side that would otherwise stretch
          // away from the commanded path while the body gains speed.
          let best=-Infinity
          for (const l of legs) {
            const offset=this.adjustment.copy(l.home).applyAxisAngle(up,d.yaw).normalize()
            const need=this.error(l)-offset.dot(d.input)*.16
            if (need>best){this.count=tripod[0].includes(l.i)?0:1;best=need}
          }
        }
        for (const i of tripod[this.count%2]) {
          const l=legs[i],delay=(i>>1)*.04*t
          this.schedule(l,delay,.904*t,.536*t)
        }
        this.count++
        this.next=t
      }
    } else if (!active && this.touching) {
      const prepare=d.pending==='spin'&&d.toll
      const limit=prepare ? .000015 : .042
      let candidate=0,largest=limit
      for (const l of legs) {
        const error=this.error(l)
        if(error>largest){candidate=tripod[0].includes(l.i)?0:1;largest=error}
      }
      if (largest>limit) {
        for(const i of tripod[candidate]) {
          const l=legs[i]
          if (this.error(l)>(prepare ? .00001 : .024)) this.schedule(l,(i>>1)*.029,.195+Math.min(.143,.154*largest),0,true)
        }
      } else {
        this.count=0
        this.next=0
      }
    }
    for (const l of legs) {
      if (!l.duration) {l.weight=approach(l.weight,1,31,dt);continue}
      const ideal=this.period*(this.crawl ? 1.79 : .904)
      const rate=active?clamp(l.duration/ideal,1,1.78):1
      l.rate=approach(l.rate,rate,24,dt)
      l.age+=dt*l.rate
      if (l.age<=0) continue
      const u=Math.min(1,l.age/l.duration)
      l.planted=false;l.locked=0
      if (u<.86) {
        const destination=this.place(l,(l.duration-l.age+l.rest)/l.rate)
        const rate=1-Math.exp(-dt*30*(1-between(u,.46,.86)))
        l.to.lerp(destination,rate)
      }
      const height=16*(u*(1-u))**2
      const s=smooth(u)
      l.point.lerpVectors(l.from,l.to,s)
      this.adjustment.copy(l.home).applyAxisAngle(up,d.yaw).normalize()
      l.point.addScaledVector(this.adjustment,-l.arc*height)
      l.point.y=l.height*height
      l.weight=1-pulse(u,0,.18,.87,1)
      if (u>=1) {
        l.duration=0
        l.direction.subVectors(l.to,l.from)
        if(l.direction.lengthSq()<.001)l.direction.copy(d.forward)
        else l.direction.normalize()
        l.planted=true;l.locked=1
        d.strikeGround(l,l.settle?.12:.24+.51*d.vel.length()/d.speedMax+.13*Math.abs(d.turn))
      }
    }
  }
}

// Hang the bell and the clapper as separate damped pendulums. The bell's
// main axle swings fore/aft. The clapper can also sway across the shell.
class Pendulum {
  constructor(){this.reset()}
  reset(){this.pitch=this.roll=this.vx=this.vz=0}
  update(dt,pitch,roll,spring,damping) {
    this.vx+=((pitch-this.pitch)*spring-this.vx*damping)*dt
    this.vz+=((roll-this.roll)*spring-this.vz*damping)*dt
    this.pitch+=this.vx*dt
    this.roll+=this.vz*dt
  }
}

// Damped angular waves propagate down the two trailing silk strips.
// A tether to the sculpted curve keeps them clear of the legs when the
// direction of travel changes. Every link keeps its original arc length.
class Streamer {
  constructor(index){
    this.index=index
    this.links=Array.from({length:12},()=>new Pendulum())
  }
  reset(){for(const l of this.links) l.reset()}
  update(d,dt) {
    const k=this.index, t=d.time, flow=d.localSpeed
    const a=.17+.11*d.gallop
    let lift=0, sway=0
    for(let j=0;j<12;j++) {
      const link=this.links[j], u=(j+1)/12
      const wave=sin(6.8*t-u*9.6-k*.63)+.46*sin(11.1*t-u*15.3)
      const flutter=sin(7.9*t-u*8.2-k*.55)+.56*cos(12.7*t-u*11)
      const targetLift=u*(-.027-.085*flow.length()+a*wave-.14*d.bound)
      const targetSway=u*(clamp(-flow.z*.19,-.54,.47)-.37*d.turn+.169*flutter+.1*flow.x)
      link.update(dt,.43*lift+.57*targetLift,.43*sway+.57*targetSway,206,18.4)
      lift=link.pitch;sway=link.roll
      const q=d.tempQ.setFromAxisAngle(up,sway).multiply(d.adjust.setFromAxisAngle(front,lift))
      d.orient(31+12*k+j,q,d.body)
    }
  }
}

// Sample the authored special at the game clock, including the six leg
// chains and secondary motion. The procedural rig continues underneath,
// providing a continuous return to control at the end of the performance.
class Toll {
  constructor(d,clip,info) {
    this.duration=clip.duration
    this.impact=info.impact ?? this.duration*.5625
    this.strikes=info.strikes||[this.impact]
    this.q=q4();this.p=v3()
    this.tracks=clip.tracks.map(t=>{
      const binding=PropertyBinding.parseTrackName(t.name)
      const node=d.scene.getObjectByName(binding.nodeName)
      if(!node) throw new Error('Unknown Toll binding '+t.name)
      return {target:node[binding.propertyName],sample:t.createInterpolant(),node}
    })
    this.supports=this.contacts(d)
  }
  contacts(d) {
    // Read actual hold intervals from the articulated tips once. A low
    // sweeping foreleg is free to move until its landing pose stabilizes.
    const nodes=new Set([d.root.node,...d.legs.flatMap(l=>l.chain.map(b=>b.node))])
    const tracks=this.tracks.filter(t=>nodes.has(t.node))
    const intervals=d.legs.map(()=>[])
    const samples=Math.round(this.duration*96)
    for(let i=0;i<=samples;i++) {
      const t=i*this.duration/samples
      for(const {target,sample} of tracks)target.fromArray(sample.evaluate(Math.fround(t)))
      d.scene.updateMatrixWorld(true)
      for(const l of d.legs){
        const p=this.p.copy(l.tip).applyMatrix4(l.chain[2].node.matrixWorld)
        if(Math.abs(p.y)>.000025)continue
        const runs=intervals[l.i],previous=runs[runs.length-1]
        if(previous && t-previous.end<.012 && p.distanceTo(previous.anchor)<.00008) previous.end=t
        else runs.push({start:t,end:t,anchor:p.clone().setY(0)})
      }
    }
    return intervals.map(runs=>runs.filter(r=>r.end-r.start>.05))
  }
  apply(time){
    const w=pulse(time,0,.33,this.duration-.56,this.duration)
    for(const track of this.tracks) {
      const dst=track.target,src=track.sample.evaluate(time)
      if(dst.isQuaternion)dst.slerp(this.q.fromArray(src),w).normalize()
      else if(dst.isVector3)dst.lerp(this.p.fromArray(src),w)
      else for(let j=0;j<dst.length;j++) dst[j]+=(src[j]-dst[j])*w
    }
  }
  project(d,l,time) {
    const was=l.planted
    const anchor=this.supports[l.i].find(p=>time>=p.start-1e-7 && time<=p.end+1e-7)
    const tip=l.chain[2].node
    l.point.copy(l.tip).applyMatrix4(tip.matrixWorld)
    if(anchor || l.point.y<0) {
      if(anchor)l.point.copy(anchor.anchor).applyQuaternion(d.yawQ).add(d.pos)
      else l.point.y=0
      d.solver.pin(l,l.point)
    }
    l.weight=1-between(l.point.y,.006,.098)
    l.planted=!!anchor
    l.locked=+l.planted
    if (l.planted && !was && time>.32)d.strikeGround(l,.94)
  }
}

class WidowDriver {
  constructor(model,info,events) {
    this.name='Widow'
    this.events=events
    this.scene=model.scene
    this.scene.traverse(n=>{if(n.isSkinnedMesh)n.frustumCulled=false})
    this.scene.updateMatrixWorld(true)
    this.radius=events.radius ?? 31
    this.controls={jab:'Strike',kick:'Bound',spin:'Toll',dodge:'Crawl'}
    this.speedMax=3.6
    this.pos=v3();this.vel=v3();this.input=v3();this.forward=v3()
    this.pelvis=v3();this.localSpeed=v3();this.inertia=v3()
    this.yawQ=q4();this.body=q4();this.tempQ=q4();this.adjust=q4()
    this.offset=v3();this.temp=v3();this.begin=v3();this.before=v3()
    this.bones=info.names.map((name,i)=>{
      const node=this.scene.getObjectByName(PropertyBinding.sanitizeNodeName(name))
      if (!node) throw new Error('Missing Widow joint '+name)
      return {node,parent:info.parents[i],rest:node.position.clone(),bind:node.quaternion.clone(),restQ:node.getWorldQuaternion(q4()),q:q4()}
    })
    this.root=this.bones[0]
    this.tracking={root:this.root.node}
    this.restHeight=this.root.rest.y
    this.legs=info.legs.map((name,i)=>limb(name,i,info,this.bones))
    this.feet=new Tripods(this)
    this.solver=new LegSolver()
    this.bell=new Pendulum()
    this.clapper=new Pendulum()
    this.silk=[new Streamer(0),new Streamer(1)]
    const clip=model.animations.find(c=>c.name==='Toll')
    this.toll=clip ? new Toll(this,clip,info) : null
    this.reset()
  }
  get cycling(){return this.mode==='cycle'}
  get lastName(){return this.action?.name || (this.cycling ? this.running?'Scuttle':this.prowling?'Crawl':'Walk' : 'Idle')}
  reset(position,yaw=0){
    if (position)this.pos.copy(position)
    else this.pos.set(0,0,0)
    this.pos.y=0
    this.yaw=wrap(yaw)
    this.forward.set(sin(yaw),0,cos(yaw))
    this.yawQ.setFromAxisAngle(up,yaw)
    this.input.set(0,0,0);this.vel.set(0,0,0);this.inertia.set(0,0,0);this.localSpeed.set(0,0,0)
    this.turn=this.time=this.phase=this.speed=this.age=this.lift=this.bound=0
    this.gallop=this.gaze=this.move=this.roll=this.pitch=this.sink=this.crouch=0
    this.spin=this.lead=this.error=this.follow=this.brace=this.side=0
    this.prowling=this.running=this.airborne=false
    this.mode='idle'
    this.action=this.pending=this.buffer=null
    for(const b of this.bones){b.node.position.copy(b.rest);b.node.quaternion.copy(b.bind)}
    this.feet.reset()
    this.bell.reset();this.clapper.reset()
    for(const strip of this.silk)strip.reset()
    this.pose(0)
    return this
  }
  strikeGround(leg,power){
    this.events.footstep?.(leg.point,leg.direction,power,leg.rear)
    if (!leg.rear && power>.19)this.events.sound?.step?.(power*.76,leg.side)
  }
  trigger(key) {
    const id=String(key).toLowerCase()
    const command=Object.keys(this.controls).find(k=>k===id || this.controls[k].toLowerCase()===id)
    if (!command) return false
    if (command==='dodge') {
      this.prowling=!this.prowling
      this.events.action?.('Crawl',this.prowling?'start':'end')
      if(!this.action && !this.pending)this.events.move?.(this.prowling?'dodge':null)
      return true
    }
    if(this.action){
      if(this.action.duration-this.action.t>.36)return false
      this.buffer=command
      return true
    }
    this.pending=command
    this.events.move?.(command)
    if(this.speed<.01 && this.ready())this.start()
    return true
  }
  ready(){
    return this.pending==='spin' && this.toll ? this.feet.settled : this.feet.touching
  }
  start(){
    const key=this.pending, name=this.controls[key]
    const duration=key==='kick'?1.455:key==='spin'?(this.toll?.duration || 2.86):1.02
    this.action={name,key,t:0,duration,phase:0}
    this.pending=null
    this.phase=this.age=this.turn=this.speed=0
    this.vel.set(0,0,0)
    this.mode='action'
    if (key==='kick') {
      const a=this.action
      a.from=this.pos.clone()
      a.direction=this.input.lengthSq()>.1 ? this.input.clone().normalize() : this.forward.clone()
      const x=this.pos.dot(a.direction)
      const range=sqrt(Math.max(0,x*x+this.radius*this.radius-this.pos.lengthSq()))-x
      a.distance=clamp(range,0,2.88)
      for(const l of this.legs) {
        l.from.copy(l.point)
        l.to.copy(l.home).applyQuaternion(this.yawQ).add(this.pos).addScaledVector(a.direction,a.distance)
      }
    }
    this.events.action?.(name,'start')
  }
  end(){
    this.events.action?.(this.action.name,'end')
    this.action=null;this.mode='idle'
    this.age=this.speed=this.phase=0
    this.airborne=false
    this.vel.set(0,0,0)
    if (this.buffer) {
      this.pending=this.buffer
      this.buffer=null
      this.events.move?.(this.pending)
      if(this.ready())this.start()
    } else this.events.move?.(this.prowling?'dodge':null)
  }
  boundMotion(previous,t) {
    const a=this.action
    // Constant horizontal flight speed with grounded ease-in and braking.
    const before=.121,after=.175,interval=flight+.5*(before+after)
    const u=saturate((t-launch)/flight),v=saturate((t-touch)/after)
    const distance=.5*before*saturate(1+(t-launch)/before)**2+flight*u+after*v*(1-.5*v)
    this.pos.copy(a.from).addScaledVector(a.direction,a.distance*distance/interval)
    this.bound=4*u*(1-u)
    this.airborne=t>=launch && t<touch
    if(previous<launch && t>=launch){
      this.events.action?.(a.name,'launch')
      this.events.sound?.dash?.()
    }
    if (previous<touch && t>=touch) {
      this.events.action?.(a.name,'land')
      this.events.land?.(this.pos,1)
    }
    for(const l of this.legs) {
      const rank=(l.i>>1), begin=launch-.039*(2-rank), end=touch+.032*rank
      const f=saturate((t-begin)/(end-begin)), arc=4*f*(1-f)
      const step=f*(.8+f*(.6-.4*f))
      l.point.lerpVectors(l.from,l.to,step)
      l.point.addScaledVector(this.temp.copy(l.home).applyQuaternion(this.yawQ).normalize(),-.364*arc)
      l.point.y=arc*(.781+.118*(2-rank))
      l.planted=t<=begin || t>=end
      l.locked=+l.planted
      l.weight=1-pulse(t,begin-.052,begin,end,end+.081)
      if(previous<end && t>=end)this.strikeGround(l,.98-rank*.067)
    }
  }
  perform(dt){
    const a=this.action
    const previous=a.t
    const leave=a.key==='spin' && this.toll && this.input.lengthSq()>.05
    const rate=leave ? 1+.74*between(a.t,a.duration-1.11,a.duration-.56) : 1
    a.t=Math.min(a.duration,a.t+dt*rate)
    a.phase=this.phase=a.t/a.duration
    if (a.key==='kick') this.boundMotion(previous,a.t)
    else {
      const impact=a.key==='jab' ? .416 : this.toll?.impact ?? 1.41
      if(a.key==='spin' && this.toll){
        for(const strike of this.toll.strikes)
          if(strike<impact-.001 && previous<strike && a.t>=strike)this.events.land?.(this.pos,.68)
      }
      if (previous<impact && a.t>=impact) {
        this.events.action?.(a.name,a.key==='jab'?'strike':'chime')
        this.events.sound?.swing?.(a.key==='jab'?'cross':'finisher',.94)
        if (a.key==='spin') this.events.land?.(this.pos,1)
      }
    }
  }
  motor(dt,running){
    const magnitude=this.pending ? 0 : Math.min(1,this.input.length())
    this.running=running && magnitude>.035
    const crawl=this.prowling && !this.running
    const cap=this.feet.crawl && !crawl?.95:this.running?this.speedMax:crawl?.73:1.7
    const aim=magnitude>.035 ? Math.atan2(this.input.x,this.input.z) : this.yaw
    let error=wrap(aim-this.yaw)
    if(Math.abs(error)>2.78 && this.side)error=this.side*Math.abs(error)
    if(Math.abs(error)>.09)this.side=Math.sign(error)
    if(magnitude<.035)this.side=0
    const size=Math.abs(error)
    const back=between(size,.96,2.89)
    // The Widow can still sidestep. On a hard reversal the forward
    // tripod braces, the free three catch the turn, then the body pushes.
    const course=this.yaw+clamp(error,-1.485,1.485)
    const request=this.temp.set(sin(course),0,cos(course))
    const d=this.pos.dot(request)
    const room=d>0 ? Math.max(0,sqrt(Math.max(0,d*d+this.radius**2-this.pos.lengthSq()))-d) : Infinity
    const desired=magnitude>.035 ? Math.min(cap*magnitude*(1-.864*back),sqrt(13.4*room)) : 0
    request.multiplyScalar(desired)
    const delta=request.sub(this.vel)
    const rate=this.pending?12.6:desired<this.speed ? 8.4 : crawl?3.2:6.7
    this.vel.add(delta.clampLength(0,rate*dt))
    const maxTurn=crawl||this.feet.crawl?.417:1.36-.53*between(this.speed,.43,3.5)
    const spin=magnitude>.035 ? Math.sign(error)*Math.min(maxTurn,size*5.38,sqrt(5.86*size)) : 0
    const rise=Math.sign(this.turn)===Math.sign(spin)&&Math.abs(spin)>Math.abs(this.turn)
    const angular=(rise?3.12:3.99)*dt
    this.turn+=clamp(spin-this.turn,-angular,angular)
    this.error=error
    this.spin=spin
    this.follow=approach(this.follow,.86-.68*between(size,.53,1.5),10,dt)
    this.brace=approach(this.brace,Math.max(back,clamp((this.speed-desired)*.41,0,1)),7.4,dt)
    this.footSpeed=Math.min(desired,this.speed+.82)+Math.max(Math.abs(this.turn),.84*Math.abs(spin))*3.72
    const gain=this.feet.leverage(this.vel,this.turn)
    this.vel.multiplyScalar(gain)
    this.turn*=gain
    this.pos.addScaledVector(this.vel,dt).clampLength(0,this.radius)
    if(Math.abs(this.turn)<.007)this.turn=0
    this.yaw=wrap(this.yaw+this.turn*dt)
    this.yawQ.setFromAxisAngle(up,this.yaw)
    this.forward.set(sin(this.yaw),0,cos(this.yaw))
    const active=this.vel.lengthSq()>.0004 || Math.abs(this.turn)>.015
    this.feet.step(dt,active)
    this.mode=active ? 'cycle' : 'idle'
    this.phase=active?this.feet.phase:(this.phase+dt/5.9)%1
    if (this.pending && !active && this.ready())this.start()
  }
  step(dt,input,running=false){
    if(!(dt>0) || !Number.isFinite(dt))return this
    if(dt>1/120+1e-10) {
      const count=Math.ceil(dt*120)
      for(let i=0;i<count;i++)this.step(dt/count,input,running)
      return this
    }
    this.input.copy(input);this.input.y=0
    this.time+=dt;this.age+=dt
    this.begin.copy(this.pos);this.before.copy(this.vel)
    if(this.action && this.action.phase>=1)this.end()
    if(this.action)this.perform(dt)
    else this.motor(dt,running)
    this.vel.subVectors(this.pos,this.begin).multiplyScalar(1/dt)
    this.speed=this.vel.length()
    this.localSpeed.copy(this.vel).applyAxisAngle(up,-this.yaw)
    this.temp.subVectors(this.vel,this.before).multiplyScalar(1/dt).clampLength(0,15).applyAxisAngle(up,-this.yaw)
    this.inertia.lerp(this.temp,1-Math.exp(-8*dt))
    this.pose(dt)
    return this
  }
  orient(i,delta,frame) {
    const b=this.bones[i]
    b.q.copy(frame).multiply(delta).multiply(b.restQ)
    b.node.quaternion.copy(this.bones[b.parent].q).invert().multiply(b.q).normalize()
  }
  carriage(dt,strike,wind,toll) {
    const a=this.action,t=a?.t ?? 0
    const sway=this.feet.phase*2*PI, wave=sin(sway), step=cos(sway*2)
    const pace=saturate(Math.max(this.speed/1.7,.69*Math.abs(this.turn)))
    this.move=approach(this.move,a ? 0 : pace,9,dt)
    this.gallop=approach(this.gallop,a ? 0 : saturate((this.speed-1.7)/1.9),7,dt)
    this.crouch=approach(this.crouch,this.prowling && !this.running && !a ? 1 : 0,7,dt)
    const {move,gallop,crouch}=this
    const pitch=.008*sin(1.93*this.time)+.017*move*step+.009*this.inertia.z+.015*this.localSpeed.z
    const roll=.012*sin(1.31*this.time)+.026*move*wave-.012*this.inertia.x-(.046+.037*gallop)*this.turn
    this.pitch=approach(this.pitch,clamp(pitch,-.115,.115),13,dt)
    this.roll=approach(this.roll,clamp(roll,-.109,.109),14,dt)
    let height=.027*sin(1.64*this.time)+move*(.039+.027*gallop)*step-.177*crouch-.109*this.brace
    let inclination=this.pitch
    if(a?.key==='kick'){
      // Dip, push, 9.81 m/s² flight, then absorb the landing. Both
      // grounded cubics meet the parcel of free fall at its true speed.
      const h=9.81*flight*.5
      if (t<.162) height-=.279*between(t,0,.162)
      else if (t<launch) {
        const u=(t-.162)/(launch-.162)
        height-=.279*(1-smooth(u))+h*(launch-.162)*u*u*(1-u)
      } else if(t<touch) height+=.5*9.81*(touch-t)*(t-launch)
      else if(t<1.091) {
        const u=(t-touch)/(1.091-touch)
        height-=.306*smooth(u)+h*(1.091-touch)*u*(1-u)*(1-u)
      } else height-=.306*(1-between(t,1.091,1.422))
      inclination+=-.12*pulse(t,.106,.32,.387,.635)+.144*pulse(t,.642,.89,1.03,1.29)
    }
    height+=.09*wind-.321*strike-.397*toll
    this.offset.set(.066*move*wave-.105*Math.tanh(.12*this.inertia.x),height,-.088*Math.tanh(.13*this.inertia.z))
    this.offset.addScaledVector(beakFront,.269*strike-.134*wind)
    const root=this.root
    root.node.position.copy(root.rest).add(this.offset)
    this.lead=approach(this.lead,a?0:clamp(this.error*.116+.056*this.turn,-.146,.146),8.6,dt)
    root.node.quaternion.setFromAxisAngle(up,this.lead)
      .multiply(this.tempQ.setFromAxisAngle(right,inclination)).multiply(this.tempQ.setFromAxisAngle(front,this.roll))
      .multiply(this.tempQ.setFromAxisAngle(beakSide,.127*strike-.081*wind)).multiply(root.bind)
    this.body.copy(this.yawQ).multiply(root.node.quaternion)
    root.q.copy(this.body)
    this.pelvis.copy(root.node.position).applyQuaternion(this.yawQ).add(this.pos)
    // Any residual approach to full extension is shared by the carriage.
    // A tiny crouch protects rigid joints even during a stick reversal.
    let lower=0
    for(const l of this.legs) {
      const h=l.points[0].copy(l.hip).applyQuaternion(this.body).add(this.pelvis)
      const side=(h.x-l.point.x)**2+(h.z-l.point.z)**2
      const reach=sqrt(Math.max(0,(l.length-.024)**2-side))
      lower=Math.max(lower,h.y-l.point.y-reach)
    }
    this.sink=Math.max(lower,approach(this.sink,0,13,dt))
    root.node.position.y-=this.sink
    this.pelvis.y-=this.sink
    for (const l of this.legs) {
      l.points[0].y-=this.sink
      this.solver.place(l,this.yawQ,this.body)
    }
  }
  ornaments(dt,strike,wind,toll) {
    const t=this.time
    const pitch=clamp(.036*this.inertia.z+.043*this.localSpeed.z+.076*wind-.194*strike+.395*toll,-.34,.39)
    const tilt=clamp(-.018*this.inertia.x+.037*this.turn+.047*strike,-.117,.117)
    this.bell.update(dt,pitch,tilt,19,3.42)
    const bellX=clamp(this.bell.pitch,-.40,.41), bellZ=clamp(this.bell.roll,-.13,.13)
    this.clapper.update(dt,1.14*pitch,.14*wind+2.16*tilt,11.2,1.62)
    const clapperX=bellX+clamp(this.clapper.pitch-bellX,-.22,.22)
    const clapperZ=bellZ+clamp(this.clapper.roll-bellZ,-.23,.23)
    this.orient(1,this.tempQ.setFromAxisAngle(right,bellX).multiply(this.adjust.setFromAxisAngle(front,bellZ)),this.yawQ)
    this.orient(2,this.tempQ.setFromAxisAngle(right,clapperX).multiply(this.adjust.setFromAxisAngle(front,clapperZ)),this.yawQ)
    const watch=this.action?0:Math.max(this.move,between(Math.abs(this.error),.015,.48))
    const turn=clamp(this.error-lookAngle+.24*this.turn,-.91,.51)
    const look=turn*watch + .068*sin(1.54*t)+.048*sin(3.91*t)
    this.gaze=approach(this.gaze,look,8.2,dt)
    // Turn before lowering the beak, then hold that line through the
    // recoil. A simultaneous turn and peck would hit the near foreleg.
    const aim=this.action?.key==='jab' ? pulse(this.action.t,.035,.244,.694,.978) : 0
    // Keep the point of the mask above the rising starboard shoulder.
    // A forward gaze already carries it well to the inside of the knee.
    const clearance=(.171*this.move+.091*this.crouch)*(1-between(-this.gaze,.43,.79))
    for(let j=0;j<10;j++) {
      const u=(j+1)*.1
      const follow=.032*sin(3.25*t-2.1*u)+.021*sin(1.7*t-1.64*u)
      const pitch=follow + .041*this.move*sin(this.feet.phase*PI*4-2*u)+.108*this.crouch-clearance
      const curl=neckCurve[j]*strike-.364*wind*(.54+.46*u)+.46*toll
      const tilt=(1-strike)*(pitch+.046*this.turn)+curl
      const yaw=this.gaze*u*(1-aim)-1.126*aim
      const q=this.tempQ.setFromAxisAngle(up,yaw).multiply(this.adjust.setFromAxisAngle(beakSide,tilt))
      this.orient(3+j,q,this.yawQ)
    }
    for(const strip of this.silk)strip.update(this,dt)
  }
  pose(dt) {
    this.scene.position.copy(this.pos)
    this.scene.quaternion.copy(this.yawQ)
    const a=this.action,t=a?.t ?? 0
    const strike=a?.key==='jab'?pulse(t,.221,.414,.449,.838):0
    const wind=a?.key==='jab'?pulse(t,0,.162,.205,.322):0
    const toll=a?.key==='spin'&&!this.toll?pulse(t,.946,1.398,1.504,2.276):0
    this.carriage(dt,strike,wind,toll)
    this.ornaments(dt,strike,wind,toll)
    const special=a?.key==='spin' && this.toll
    if (special) {
      this.toll.apply(t)
      this.scene.updateMatrixWorld(true)
      this.pelvis.setFromMatrixPosition(this.root.node.matrixWorld)
      for (const l of this.legs) this.toll.project(this,l,t)
    } else this.scene.updateMatrixWorld(true)
    this.lift=Math.max(0,this.pelvis.y-this.restHeight)
  }
}

const neckCurve=[1.1,1.29,1.4,1.42,1.37,1.26,1.13,.83,.56,.38]

export function createWidow(model,info,events={}) {
  return new WidowDriver(model,info.rig || info,events)
}
