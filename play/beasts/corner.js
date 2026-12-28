import { MathUtils } from 'three'
import { approach, smooth, wrap } from './motion.js'

const clamp=MathUtils.clamp
const sign=x=>x<0?-1:1
const rad=Math.PI/180

// Angles are in the travelling frame. Larger animals take longer to transfer
// weight and commit less yaw to each step. Acceleration is in m/s², steering
// rates in degrees/s and degrees/s². A pivot consumes one complete set of
// authored support exchanges.
const profiles={
  Altai:{rate:215,rise:1500,fall:2110,lateral:10.6,load:13.6,lead:48,response:19,
    step:108,minimum:.33,perRad:.187,end:.955,prep:.096,grip:.46,lean:.225,drop:.034,
    lag:.325,length:.47,curve:.490,replant:.124},
  Votive:{rate:137,rise:814,fall:1120,lateral:12.5,load:20.3,lead:42,response:13,
    step:102,minimum:.46,perRad:.255,end:.96,prep:.136,grip:.42,lean:.211,drop:.134,
    lag:.410,length:1.82,curve:.415,replant:.173},
  Caldera:{rate:108,rise:562,fall:792,lateral:9.25,load:12.2,lead:36,response:11,
    step:71,minimum:.374,perRad:.355,end:.846,prep:.158,grip:.38,lean:.155,drop:.104,
    lag:.355,length:1.24,curve:.228,replant:.194}
}
const toward=(a,b,amount)=>a+clamp(b-a,-amount,amount)

export class Corner {
  constructor(driver) {
    this.d=driver
    this.profile=profiles[driver.name]
    this.reset()
  }
  reset() {
    this.braking=false
    this.brace=0
    this.replant=0
    this.carry=0
    this.side=0
    this.speed=0
  }
  // Keep a single turning side at the discontinuity between -π and π.
  // Releasing input during an action never stores an old steering command.
  prepare(error,active) {
    const d=this.d,c=d.clips
    if(!active||d.pending||d.action) {
      this.braking=false;this.side=0
      return d.pending||d.action?0:error
    }
    if(Math.abs(error)>2.85&&this.side)error=this.side*Math.abs(error)
    if(Math.abs(error)>.085)this.side=sign(error)
    if(!this.braking&&d.mode!=='turn'&&Math.abs(error)>2.14&&d.speed>.66*c.Walk.speed)
      this.braking=true
    if(this.braking&&(Math.abs(error)<1.02||d.speed<.008))this.braking=false
    return error
  }
  deceleration() {
    const d=this.d
    if(!this.braking||!d.cycling||d.speed<1.34*d.clips.Walk.speed)return this.profile.load
    // Forepaws absorb most of a stop. A theropod loads a single leg.
    // Keep enough deceleration in flight to hit the next support window.
    let front=0,rear=0
    for(const leg of d.legs){
      if(leg.rear)rear+=leg.weight
      else front+=leg.weight
    }
    return this.profile.load*clamp(.73+.47*front+.21*rear,.73,1.32)
  }
  steer(dt,error,limit) {
    const d=this.d,p=this.profile
    const speed=d.speed,pace=d.clips.Walk.speed
    const brake=this.braking||!!d.pending
    const angle=Math.abs(error)
    const cap=Math.min(limit,rad*p.rate,p.lateral/Math.max(.05,speed))
    const desired=d.pending ? 0 : brake ?
      .53*cap*smooth((speed/pace-.26)/1.55) :
      Math.min(cap,Math.sqrt(angle*p.fall*rad*1.47),angle*p.response*.67)
    const goal=sign(error)*desired
    const accel=rad*(Math.sign(goal)!==Math.sign(d.turn)||Math.abs(goal)<Math.abs(d.turn)?p.fall:p.rise)
    d.turn=toward(d.turn,goal,accel*dt)
    if(Math.abs(d.turn)<.003)d.turn=0
    d.yaw=wrap(d.yaw+d.turn*dt)
  }
  pivot(error,clip) {
    const p=this.profile
    this.carry=this.d.turn*p.prep
    error-=.5*this.carry
    const size=Math.abs(error)
    const count=Math.max(1,Math.ceil(size/(p.step*rad)))
    const sweep=size/count
    this.replant=0
    this.d.rotationScale=error/(count*clip.arc)
    this.d.playTime=p.minimum+p.perRad*sweep
    return p.prep
  }
  remainder(phase) {
    const x=Math.min(1,phase*this.d.playTime/this.profile.prep)
    return this.carry*x*(1-x*x*(1-.5*x))
  }
  // A counter-steer during a pivot cannot throw the loaded diagonal
  // straight into the opposite turn. Finish transferring the remaining
  // angular momentum over a fraction of a step before changing supports.
  pivoting(dt,error,active) {
    const d=this.d,p=this.profile
    if(this.replant || (active && error*d.clip.arc<-.24)) {
      if(this.replant>=p.replant || Math.abs(d.turn)<.11)return false
      this.replant+=dt
      d.age=d.phase*d.playTime-dt*smooth(this.replant/p.replant)
      return true
    }
    return !active || d.phase<p.end
  }
  update(dt) {
    const d=this.d,speed=d.vel.length()
    const live=(d.mode==='cycle'||d.mode==='start')&&!d.action
    const drag=live?clamp((this.speed-speed)/(dt*this.profile.load),0,1):0
    const insist=live?Math.max(drag*smooth(this.speed/(d.clips.Walk.speed*1.55)),this.braking?.76:0):0
    this.brace=approach(this.brace,insist,insist>this.brace?15:8.5,dt)
    this.speed=speed
  }
}

// Each foot follows its own yaw curve. A planted pad holds its original
// heading, then takes up any difference in the next airborne arc.
export function turnAnchors(clip) {
  const y=clip.heading
  if(!y||Math.abs(clip.arc)<.05)return null
  return clip.marks.map(mark=>{
    const locks=mark.locked, curve=new Float32Array(locks.length)
    let j=0,base=0,previous=0
    while(j<locks.length) {
      while(j<locks.length&&!locks[j])j++
      if(j>=locks.length)break
      const start=j
      while(j<locks.length&&locks[j])j++
      const end=j-1
      const angle=start===0?0:end===clip.frames?clip.arc:y[Math.round(.5*(start+end))]
      for(let i=base;i<start;i++)
        curve[i]=previous+(angle-previous)*smooth((i-base+1)/(start-base+1))-y[i]
      for(let i=start;i<=end;i++)curve[i]=angle-y[i]
      previous=angle
      base=j
    }
    return curve
  })
}
