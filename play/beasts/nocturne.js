import { MathUtils, PropertyBinding, Quaternion, Vector3 } from 'three'
import { approach, smooth, saturate, wrap } from './motion.js'
import { spiderLegs, Scuttle, LegArches } from './arachnid.js'
import { Pounce } from './pounce.js'

const vec=()=>new Vector3()
const quat=()=>new Quaternion()
const up=new Vector3(0,1,0),right=new Vector3(1,0,0),front=new Vector3(0,0,1)
const {sin,cos,min,max,sqrt,abs,atan2,PI}=Math
const {clamp}=MathUtils
const into=(x,a,b)=>smooth((x-a)/(b-a))
const pulse=(x,a,b,c,d)=>into(x,a,b)*(1-into(x,c,d))
const ground=(p,yaw)=>p.set(sin(yaw),0,cos(yaw))

export function createNocturne(model,meta,events={}){
  return new Nocturne(model,meta,events)
}

class Nocturne {
  constructor(model,meta,events){
    this.name='Nocturne'
    this.events=events
    this.scene=model.scene
    this.radius=events.radius??31
    this.speedMax=7.5
    this.controls={jab:'Fang',kick:'Pounce',spin:'Threat',dodge:'Skitter'}
    this.pos=vec();this.vel=vec();this.input=vec();this.forward=vec();this.pelvis=vec()
    this.from=vec();this.prior=vec();this.inertia=vec();this.local=vec()
    this.temp=vec();this.target=vec();this.dash=vec()
    this.yawQ=quat();this.body=quat();this.adjust=quat();this.delta=quat()
    this.scene.traverse(o=>{if(o.isSkinnedMesh)o.frustumCulled=false})
    this.scene.updateMatrixWorld(true)
    this.bones=meta.names.map((name,i)=>{
      const node=this.scene.getObjectByName(PropertyBinding.sanitizeNodeName(name))
      if(!node)throw Error('Missing Nocturne joint '+name)
      return {node,parent:meta.parents[i],rest:node.position.clone(),bind:node.quaternion.clone(),
        world:node.getWorldQuaternion(quat()),q:quat(),frame:quat()}
    })
    this.root=this.bones[0]
    this.tracking={root:this.root.node}
    this.restHeight=this.root.rest.y
    this.legs=spiderLegs(meta,this.bones)
    this.solver=new LegArches()
    this.feet=new Scuttle(this)
    const take=model.animations.find(c=>c.name===(meta.attack??'Pounce'))
    this.pounce=take?new Pounce(this,take,meta):null
    this.reset()
  }
  get cycling(){return this.mode==='cycle'}
  get lastName(){return this.action?.name||(this.cycling?this.running?'Scuttle':'Walk':'Idle')}
  reset(position,yaw=0){
    if(position)this.pos.copy(position).setY(0).clampLength(0,this.radius)
    else this.pos.set(0,0,0)
    this.yaw=wrap(yaw)
    this.yawQ.setFromAxisAngle(up,yaw)
    ground(this.forward,yaw)
    for(const v of [this.vel,this.input,this.inertia,this.local,this.dash])v.set(0,0,0)
    for(const b of this.bones){b.node.position.copy(b.rest);b.node.quaternion.copy(b.bind)}
    this.mode='idle'
    this.time=this.phase=this.age=this.turn=this.spin=this.speed=this.lift=0
    this.motion=this.run=this.error=this.follow=this.brace=this.sign=0
    this.lean=this.pitch=this.lead=this.sway=this.gaze=this.sink=0
    this.alternate=1
    this.airborne=this.prowling=this.running=false
    this.pending=this.action=this.buffer=this.assist=null
    this.feet.reset()
    this.pose(0)
    return this
  }
  strike(l,power){
    this.events.footstep?.(l.point,l.direction,clamp(power,.01,1),l.rear)
    if(l.i<2&&power>.19)this.events.sound?.step?.(power*.83,l.side)
  }
  trigger(key){
    const id=String(key).toLowerCase()
    const k=Object.keys(this.controls).find(k=>k===id||id===this.controls[k].toLowerCase())
    if(!k||k==='kick'&&!this.pounce)return false
    if(this.action){
      if(this.action.duration-this.action.t>.37)return false
      this.buffer=k
      return true
    }
    this.pending=k
    this.assist=null
    this.events.move?.(k)
    if(k==='dodge')this.begin()
    return true
  }
  begin(){
    const key=this.pending,name=this.controls[key]
    const duration=key==='jab'?1.077:key==='dodge'?.712:key==='spin'?2.835:this.pounce.length
    const a=this.action={key,name,duration,t:0,phase:0}
    this.mode='action'
    this.pending=this.assist=null
    this.phase=this.age=0
    if(key==='dodge'){
      // A sidestep keeps the fangs on target. A held direction takes
      // precedence over the alternating automatic left/right choice.
      if(this.input.lengthSq()>.008)this.dash.copy(this.input).setY(0).normalize()
      else{
        ground(this.dash,this.yaw+this.alternate*PI*.5)
        if(this.pos.dot(this.dash)>0&&this.pos.length()>this.radius-4)this.dash.negate()
        this.alternate*=-1
      }
      this.events.sound?.dash?.()
    }else{
      this.turn=this.spin=this.speed=this.error=0
      this.vel.set(0,0,0)
      if(key==='kick')this.pounce.start(a)
      if(key==='spin')for(const l of this.legs)l.from.copy(l.point)
    }
    this.events.action?.(name,'start')
  }
  end(){
    this.events.action?.(this.action.name,'end')
    this.action=null
    this.airborne=false
    this.phase=this.age=0
    this.mode='idle'
    const next=this.buffer
    this.buffer=null
    if(next)this.trigger(next)
    else this.events.move?.(null)
  }
  perform(dt){
    const a=this.action
    const previous=a.t
    a.t=min(a.duration,a.t+dt)
    a.phase=this.phase=a.t/a.duration
    if(a.key==='kick'){this.pounce.advance(a,previous);return}
    if(a.key==='dodge'){this.motor(dt,false,a);return}
    if(a.key==='jab'&&previous<.397&&a.t>=.397){
      this.events.action?.(a.name,'strike')
      this.events.sound?.swing?.('cross',.88)
    }
    if(a.key==='spin'){
      if(previous<.81&&a.t>=.81)this.events.action?.(a.name,'rise')
      for(let i=0;i<2;i++){
        const l=this.legs[i],t=a.t-i*.092
        const lift=pulse(t,.241,.852,1.617,2.139)
        const flare=pulse(t,.456,1.052,1.429,1.94)
        const high=lift*(2.64+.134*sin(11*t-i))
        const flareX=lift*(.70-.49*flare+.077*cos(9*t+i))
        l.point.copy(l.from).add(this.temp.set((i?-1:1)*flareX,high,.163*lift-.26*flare).applyQuaternion(this.yawQ))
        l.weight=1-lift
        l.lift=lift
        const planted=!lift
        if(planted&&!l.planted){
          this.strike(l,.94)
          if(i===1)this.events.land?.(this.pos,.83)
        }
        l.planted=planted
        l.locked=+planted
      }
    }
  }
  motor(dt,running,dodge=null){
    const crawl=!!this.pending
    const magnitude=crawl||dodge?0:min(1,this.input.length())
    this.running=running&&magnitude>.035
    if(this.pending==='kick'&&this.assist===null&&this.speed<.032)
      this.assist=this.pounce.chooseHeading()
    const turning=this.assist!==null||magnitude>.035
    const aim=this.assist??(turning?atan2(this.input.x,this.input.z):this.yaw)
    let error=wrap(aim-this.yaw)
    if(abs(error)>2.85&&this.sign)error=this.sign*abs(error)
    if(abs(error)>.07)this.sign=Math.sign(error)
    if(!turning)this.sign=0
    const distance=abs(error)
    const back=into(distance,.91,2.93)
    const cap=this.running?this.speedMax:3.48
    let speed=cap*magnitude*(1-.82*back)
    const desired=ground(this.target,this.yaw+clamp(error,-1.48,1.48))
    if(this.assist!==null){
      desired.subVectors(this.pounce.room,this.pos)
      speed=desired.length()<.0008?0:min(1.61,desired.length()*9)
      desired.normalize()
    }
    if(dodge){
      desired.copy(this.dash)
      speed=7.19*pulse(dodge.t,.012,.173,.422,.682)
    }
    const dot=this.pos.dot(desired)
    if(dot>0) {
      const room=max(0,sqrt(max(0,dot*dot+this.radius**2-this.pos.lengthSq()))-dot)
      speed=min(speed,sqrt(26.8*room))
    }
    desired.multiplyScalar(speed)
    const force=dodge?32:crawl?18.5:this.speed>speed?15.1:12.7
    this.vel.add(desired.sub(this.vel).clampLength(0,force*dt))
    const capYaw=1.689-.79*into(this.speed,.91,7.3)
    const spin=this.assist!==null&&distance<.0008?0:Math.sign(error)*min(capYaw,6.31*distance,sqrt(7.81*distance))
    const limit=(this.turn*spin>=0&&abs(spin)>abs(this.turn)?3.94:5.03)*dt
    this.turn+=clamp(spin-this.turn,-limit,limit)
    if(abs(this.turn)<.004)this.turn=0
    this.error=error
    this.spin=spin
    this.follow=approach(this.follow,.94-.87*into(distance,.44,1.48),11,dt)
    this.brace=approach(this.brace,max(back,.86*saturate((this.speed-speed)*.215)),11,dt)
    const gain=this.feet.gain(dt)
    this.vel.multiplyScalar(gain)
    this.turn*=gain
    this.pos.addScaledVector(this.vel,dt).clampLength(0,this.radius)
    this.yaw=wrap(this.yaw+this.turn*dt)
    this.yawQ.setFromAxisAngle(up,this.yaw)
    ground(this.forward,this.yaw)
    this.speed=this.vel.length()
    const active=this.speed>.012||abs(this.turn)>.011
    this.feet.step(dt,active)
    if(dodge)return
    this.mode=active?'cycle':'idle'
    this.phase=active?this.feet.phase:(this.phase+dt/5.9)%1
    const ready=this.pending!=='kick'||this.assist!==null&&distance<.003&&this.pounce.room.distanceTo(this.pos)<.002
    if(this.pending&&ready&&!active&&this.feet.touching){
      if(this.pending==='kick'){
        if(this.speed>1.e-7||abs(this.turn)>1.e-7)return
        for(const l of this.legs)if(this.feet.project(l,0).distanceToSquared(l.point)>1.e-12)return
      }
      this.begin()
    }
  }
  step(dt,input,running=false){
    if(!(dt>0)||!Number.isFinite(dt))return this
    if(dt>1/120+1.e-10){
      const n=Math.ceil(dt*120)
      for(let i=0;i<n;i++)this.step(dt/n,input,running)
      return this
    }
    this.input.copy(input).setY(0)
    this.time+=dt
    this.age+=dt
    this.from.copy(this.pos)
    this.prior.copy(this.vel)
    if(this.action?.phase>=1)this.end()
    if(this.action)this.perform(dt)
    else this.motor(dt,running)
    this.vel.subVectors(this.pos,this.from).multiplyScalar(1/dt)
    this.speed=this.vel.length()
    this.local.copy(this.vel).applyAxisAngle(up,-this.yaw)
    this.temp.subVectors(this.vel,this.prior).multiplyScalar(1/dt).clampLength(0,18).applyAxisAngle(up,-this.yaw)
    this.inertia.lerp(this.temp,1-Math.exp(-dt*8.95))
    this.pose(dt)
    return this
  }
  // Each delta is expressed in the anatomical frame, independent of
  // glTF's rest-bone roll. Local rotations are derived from the resulting
  // world orientations to avoid mixing body motion into the gaze twice.
  orient(i,yaw,pitch,roll=0){
    const b=this.bones[i],parent=this.bones[b.parent]
    b.frame.copy(parent.frame).multiply(this.delta.setFromAxisAngle(up,yaw))
      .multiply(this.delta.setFromAxisAngle(right,pitch))
      .multiply(this.delta.setFromAxisAngle(front,roll))
    b.q.copy(b.frame).multiply(b.world)
    b.node.quaternion.copy(parent.q).invert().multiply(b.q).normalize()
  }
  pose(dt){
    const a=this.action,t=this.time
    const dash=a?.key==='dodge'?pulse(a.t,0,.135,.456,.708):0
    const hunt=a?.key==='jab'?a.t:0,raise=a?.key==='spin'?a.t:0
    const bite=pulse(hunt,.204,.407,.451,.834)
    const snap=pulse(hunt,.29,.407,.429,.566)
    const tense=pulse(hunt,0,.176,.192,.323)
    const alarm=pulse(raise,.242,.805,1.72,2.184)
    const brace=pulse(raise,0,.175,.205,.502)+pulse(raise,1.965,2.246,2.31,2.794)
    const beat=this.feet.phase*PI*2
    const pulseSide=sin(beat+.25),pulseUp=cos(2*beat-.59)
    const active=!a||a.key==='dodge'
    this.motion=approach(this.motion,active?saturate(max(this.speed/3.15,.62*abs(this.turn))):0,10,dt)
    this.run=approach(this.run,active?into(this.speed,3.3,this.speedMax):0,8,dt)
    const move=this.motion
    const lean=-.042*this.turn-.008*this.inertia.x+.019*move*pulseSide
    const pitch=.009*sin(t*1.593)+move*(.017*pulseUp+.014)+.012*this.local.z+.004*this.inertia.z
    this.lean=approach(this.lean,clamp(lean,-.138,.138),15,dt)
    this.pitch=approach(this.pitch,clamp(pitch,-.093,.135),14,dt)
    this.lead=approach(this.lead,clamp(this.error*.172+.062*this.turn,-.224,.224),11,dt)
    this.sway=approach(this.sway,clamp(-this.turn*.193-.78*this.lead,-.36,.36),6.43,dt)
    this.gaze=approach(this.gaze,clamp(this.error*.019+.004*this.turn,-.021,.021),16,dt)
    const yaw=this.lead+.012*sin(t*.721)+.053*alarm*sin(6.1*t)
    const rise=this.pitch+.151*bite-.068*tense-.298*alarm+.072*brace
    const roll=this.lean+.009*cos(t*1.347)+.046*alarm*sin(6.1*t)
    const height=.032*sin(t*1.83)+move*(.037+.024*this.run)*pulseUp-.148*this.brace
      -.195*dash-.218*bite+.084*tense+.247*alarm-.204*brace
    const root=this.root
    this.scene.position.copy(this.pos)
    this.scene.quaternion.copy(this.yawQ)
    root.node.position.copy(root.rest).add(this.temp.set(.056*move*pulseSide-.067*this.lean,height,
      .416*bite-.19*tense-.191*alarm-.105*Math.tanh(.082*this.inertia.z)))
    this.body.copy(this.yawQ).multiply(this.delta.setFromAxisAngle(up,yaw))
      .multiply(this.delta.setFromAxisAngle(right,rise))
      .multiply(this.delta.setFromAxisAngle(front,roll))
    root.frame.copy(this.body)
    root.q.copy(this.body).multiply(root.world)
    root.node.quaternion.copy(this.yawQ).invert().multiply(root.q)
    this.pelvis.copy(root.node.position).applyQuaternion(this.yawQ).add(this.pos)
    // First move the shell a little lower if a planted tip would otherwise
    // be pulled away. Solve all eight chains from that same corrected root.
    let lower=0
    for(const l of this.legs){
      const hip=l.p[0].copy(l.socket).applyQuaternion(this.body).add(this.pelvis)
      const joint=this.temp.copy(l.coxa).applyQuaternion(this.body).add(hip)
      const planar=(joint.x-l.point.x)**2+(joint.z-l.point.z)**2
      lower=max(lower,joint.y-l.point.y-sqrt(max(0,(l.length[1]+l.shin-.018)**2-planar)))
    }
    this.sink=max(lower,approach(this.sink,0,11,dt))
    root.node.position.y-=this.sink
    this.pelvis.y-=this.sink
    for(const l of this.legs){
      l.p[0].y-=this.sink
      this.solver.pose(l,this.body,root.q)
    }
    const abdomen=-.049+.047*cos(t*1.83-.77)-.37*rise+.031*move*sin(beat*2-.81)+.089*bite
    this.orient(1,this.sway,abdomen,-.58*roll+.021*sin(t*2.425))
    this.orient(2,this.gaze+.015*sin(t*1.217),-.09*this.pitch+.011*cos(t*2.46)-.078*alarm+.035*bite)
    const display=.048+.037*sin(t*3.6)+.214*alarm+.217*tense-.055*snap
    for(let j=0;j<2;j++){
      const index=3+2*j,s=j?-1:1
      const twitch=.022*sin(t*7.51+j*.49)+.013*cos(t*11.93+j)
      this.orient(index,s*(display+twitch),-.061*alarm-.16*tense+.084*snap)
      this.orient(index+1,0,-.19*tense+.197*snap-.11*alarm,s*(display+.091*alarm-.098*snap))
    }
    if(a?.key==='kick')this.pounce.pose(a)
    this.scene.updateMatrixWorld(true)
    if(a?.key==='kick')this.pounce.record(a)
    this.lift=max(0,this.pelvis.y-this.restHeight)
  }
}
