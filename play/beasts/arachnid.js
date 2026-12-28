import { MathUtils, Quaternion, Vector3 } from 'three'
import { approach, smooth, saturate } from './motion.js'

const vec=()=>new Vector3()
const rot=()=>new Quaternion()
const up=new Vector3(0,1,0)
const zones=[[.29,1.28],[-.19,.706],[-.41,.27],[-2.11,-1.05]]
const minus=(a,b)=>vec().subVectors(a,b)
const {min,max,sqrt,abs,sin}=Math
const {clamp}=MathUtils

// Five rigid links with a shoulder socket and three connected triangles.
// The rest pole of each triangle belongs to the mesh, including the unequal sweep of the two
// outside pairs. Parallel transport keeps the knees on that same side
// through a turn without a world-space pole or a single stretched link.
function bend(p,first,middle,last) {
  const axis=minus(p[last],p[first]).normalize()
  const pole=minus(p[middle],p[first])
  pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  return {first,middle,last,axis,pole}
}
export function spiderLegs(meta,bones){
  return meta.legs.map((name,i)=>{
    const p=meta.stance[i].map(x=>vec().fromArray(x))
    const chain=meta.links.map(key=>bones[meta.names.indexOf(name+key)])
    if(chain.length!==5||chain.some(b=>!b))throw Error('Incomplete Nocturne leg '+name)
    const length=chain.map((b,j)=>p[j+1].distanceTo(p[j]))
    const axes=chain.map((b,j)=>minus(p[j+1],p[j]).normalize())
    const bends=[bend(p,1,2,5),bend(p,2,3,5),bend(p,3,4,5)]
    const socket=minus(p[0],bones[0].rest)
    const foot=minus(p[5],p[4]).applyQuaternion(chain[4].world.clone().invert())
    const arm=p[0].distanceTo(p[2]),shin=p[2].distanceTo(p[5]),hook=p[3].distanceTo(p[5])
    const coxa=minus(p[1],p[0])
    if(i>=4)coxa.addScaledVector(new Vector3(0,0,1),i>=6?-.081:.081).setLength(length[0])
    return {name,i,side:i%2?'right':'left',rear:i>=4,chain,axes,bends,socket,foot,length,
      coxa,shin,hook,reach:arm+shin,home:p[5],p:p.map(x=>x.clone()),
      point:p[5].clone(),from:vec(),to:vec(),direction:vec(),planted:true,weight:1,locked:1,
      lift:0,t:0,duration:0,rate:1,rest:0,arc:0,height:0,settle:false}
  })
}

export class LegArches {
  constructor(){
    this.u=vec();this.v=vec();this.axis=vec();this.tangent=vec()
    this.delta=rot();this.previous=rot()
  }
  joint(points,bend,a,b,turn,zone) {
    const {first,middle,last,axis,pole}=bend
    const {u,v}=this
    const d=max(.00001,u.subVectors(points[last],points[first]).length())
    u.multiplyScalar(1/d)
    this.delta.setFromUnitVectors(v.copy(axis).applyQuaternion(turn),u)
    v.copy(pole).applyQuaternion(turn).applyQuaternion(this.delta)
    const along=clamp((a*a-b*b+d*d)/(2*d),-a,a)
    const radius=sqrt(max(0,a*a-along*along))
    if(zone) {
      const limits=zones[zone.i>>1]
      // Four neighbouring sockets barely clear one another at the body.
      // Rotate the upper knee around its reachable circle to keep each
      // femur in a separate depth band in the moving thorax frame.
      const z=this.axis.set(0,0,1).applyQuaternion(turn)
      const f=z.dot(u)
      z.addScaledVector(u,-f)
      const s=z.length()
      if(s*radius>.0001){
        z.multiplyScalar(1/s)
        const x=z.dot(v),profile=along*f+x*radius*s
        const dst=clamp(profile,limits[0],limits[1])
        const sweep=clamp((dst-along*f)/(s*radius),-.946,.946)
        this.tangent.crossVectors(z,u)
        v.copy(z).multiplyScalar(sweep)
          .addScaledVector(this.tangent,(zone.i%2?-1:1)*sqrt(1-sweep*sweep))
      }
    }
    points[middle].copy(points[first]).addScaledVector(u,along).addScaledVector(v,radius)
  }
  pose(leg,frame,parent) {
    const {bends,p,coxa,shin,hook,length,lift}=leg
    p[1].copy(coxa).applyQuaternion(frame).add(p[0])
    p[5].copy(leg.point)
    // Curl the very long last three segments over the air. All five
    // lengths are invariant. Only their interior diagonals can change.
    const slack=max(0,length[1]+shin-p[1].distanceTo(p[5])-.018)
    const curl=min(.62*slack,lift*(leg.i<2?.405:.29))
    const ideal=this.axis.copy(leg.axes[1]).applyQuaternion(frame).multiplyScalar(length[1]).add(p[1])
    const radial=ideal.distanceTo(p[5])
    const sum=length[2]+length[3]+length[4]
    const fold=clamp(shin-curl+.47*min(0,radial-shin+curl),sum*.525,sum-.07)
    const toe=clamp(hook+.80*(fold-shin),max(abs(length[3]-length[4]),fold-length[2])+.018,min(fold+length[2],length[3]+length[4])-.018)
    this.joint(p,bends[0],length[1],fold,frame,leg)
    this.joint(p,bends[1],length[2],toe,frame)
    this.joint(p,bends[2],length[3],length[4],frame)
    this.bones(leg,frame,parent)
  }
  bones(leg,frame,parent) {
    const {chain,p}=leg
    const {u,v,delta,previous}=this
    previous.copy(parent)
    for(let i=0;i<5;i++) {
      const b=chain[i]
      u.copy(leg.axes[i]).applyQuaternion(frame)
      v.subVectors(p[i+1],p[i]).normalize()
      delta.setFromUnitVectors(u,v)
      b.q.copy(frame).multiply(b.world).premultiply(delta).normalize()
      b.node.quaternion.copy(previous).invert().multiply(b.q).normalize()
      previous.copy(b.q)
    }
  }
}

// Contralateral pairs. Legs at neighbouring sockets take turns carrying
// the shell. The hind pair starts each push a little before the forelegs.
const groups=[[6,5,3,0],[7,4,2,1]]
const rank=[.09,.09,.056,.056,.026,.026,0,0]
export class Scuttle {
  constructor(driver) {
    this.d=driver
    this.target=vec()
    this.motion=vec()
    this.outward=vec()
  }
  reset(){
    const d=this.d
    this.phase=0
    this.count=this.next=0
    this.period=.394
    for(const l of d.legs){
      l.point.copy(l.home).applyQuaternion(d.yawQ).add(d.pos)
      l.to.copy(l.point);l.from.copy(l.point)
      l.direction.copy(d.forward)
      l.t=l.duration=l.lift=0
      l.planted=true
      l.weight=l.locked=1
    }
  }
  get touching(){return this.d.legs.every(l=>l.duration===0)}
  // Predict the point under the middle of the upcoming stance. Angular
  // travel changes the outside stride more than the front-to-back stride.
  // Integrating the arc also keeps the inside feet from crossing the body.
  project(l,horizon) {
    const d=this.d
    const rate=d.turn+clamp(d.spin-d.turn,-1.65*horizon,1.65*horizon)
    let arc=rate*horizon
    if(arc*d.error>=0)arc=Math.sign(arc)*min(abs(arc),abs(d.error)+.032)
    const half=.5*arc*d.follow
    const len=abs(half)>.0001 ? sin(half)/half : 1
    this.motion.copy(d.vel).applyAxisAngle(up,half).multiplyScalar(len*horizon)
      .add(d.pos).clampLength(0,d.radius)
    const home=d.assist!==null&&d.pending==='kick'&&abs(d.turn)<.08&&d.speed<.15?l.open:l.home
    const dest=this.target.copy(home).applyAxisAngle(up,d.yaw+arc).add(this.motion)
    if(horizon>0&&home===l.home){
      // Each airborne leg lands between its planted neighbours. A sudden
      // reversal can otherwise ask the crown and fore hooks to cross.
      for(let i=l.i-2;i<=l.i+2;i+=4) {
        const mate=d.legs[i]
        if(!mate||!mate.planted)continue
        const axis=this.outward.subVectors(home,mate.home).normalize().applyAxisAngle(up,d.yaw+arc*.65)
        const gap=this.motion.subVectors(dest,mate.point).dot(axis)
        const limit=i<4&&l.i<4?1.45:1.09
        if(gap<limit)dest.addScaledVector(axis,limit-gap)
      }
    }
    return dest
  }
  gain(dt) {
    const d=this.d
    let limit=1
    for(const l of d.legs){
      if(!l.planted)continue
      const h=this.motion.copy(l.socket).applyQuaternion(d.yawQ)
      const dx=d.pos.x+h.x-l.point.x,dz=d.pos.z+h.z-l.point.z
      const flat=Math.hypot(dx,dz)
      const reach=l.reach-.19,y=h.y+d.restHeight+.13
      const available=sqrt(max(.01,reach*reach-y*y))-flat
      const v=(dx*(d.vel.x+d.turn*h.z)+dz*(d.vel.z-d.turn*h.x))/max(.01,flat)
      if(v>0)limit=min(limit,clamp(available/(v*max(.052,2*dt)),.02,1))
    }
    return limit
  }
  schedule(l,delay,duration,rest,settle=false) {
    l.t=-delay
    l.duration=duration
    l.rest=rest
    l.rate=1
    l.settle=settle
    l.from.copy(l.point)
    l.to.copy(this.project(l,delay+duration+rest))
    const stride=saturate(l.from.distanceTo(l.to)/2.06)
    const outside=clamp(-this.d.turn*l.home.x*.21,-1,1)*saturate(this.d.speed/2.4)
    const length=l.i<2?1.13:l.i<4?1.05:l.i<6?.80:.97
    l.height=settle?.102+.106*stride:length*(.20+.086*this.d.run+.257*stride+.052*outside)
    l.arc=settle?.042:(.084+.165*stride-.045*outside)*length
  }
  fire(active) {
    const d=this.d
    const precise=d.pending==='kick'&&d.assist!==null
    let group=this.count%2
    if(!active || !this.count){
      // Set the first lifted group from the stance at this instant.
      // At rest, take only the recovery steps the next pose requires.
      let largest=active?-Infinity:precise?1.e-6:.057
      let any=active
      for(const l of d.legs){
        const error=this.project(l,active?.18:0).distanceTo(l.point)
        const need=active?error-.24*this.outward.copy(l.home).normalize().applyQuaternion(d.yawQ).dot(d.vel):error
        if(need>largest){
          group=groups[0].includes(l.i)?0:1
          largest=need
          any=true
        }
      }
      if(!any){
        this.count=this.next=0
        return
      }
    }
    for(const i of groups[group]){
      const l=d.legs[i]
      if(active) {
        const t=this.period
        this.schedule(l,t*rank[i],.862*t,.573*t)
      }else{
        const distance=this.project(l,0).distanceTo(l.point)
        if(distance>(precise?1.e-6:.027))this.schedule(l,.45*rank[i],.177+.127*saturate(distance/1.35),0,true)
      }
    }
    this.count=active?group+1:0
    this.next=active?this.period:0
  }
  step(dt,active) {
    const d=this.d
    const motion=d.speed+abs(d.turn)*4.25
    const old=this.period
    this.period=clamp((1.24+.13*d.run)/max(.1,motion),.146,.435)
    this.next=min(this.next,this.next*this.period/old)-dt
    if(active)this.phase=(this.phase+dt/(2*this.period))%1
    if(this.touching && (!active||this.next<=0))this.fire(active)
    for(const l of d.legs){
      if(!l.duration){l.weight=approach(l.weight,1,36,dt);continue}
      const factor=active?clamp(l.duration/(.862*this.period),1,1.87):1
      l.rate=approach(l.rate,factor,24,dt)
      l.t+=dt*l.rate
      if(l.t<=0)continue
      l.planted=false;l.locked=0
      const u=saturate(l.t/l.duration)
      if(u<.88) {
        const goal=this.project(l,(l.duration-l.t+l.rest)/l.rate)
        l.to.lerp(goal,1-Math.exp(-dt*36*(1-smooth((u-.45)/.43))))
      }
      const lift=l.lift=16*(u*(1-u))**2
      this.outward.copy(l.home).normalize().applyQuaternion(d.yawQ)
      l.point.lerpVectors(l.from,l.to,smooth(u)).addScaledVector(this.outward,-lift*l.arc)
      l.point.y=lift*l.height
      l.weight=1-smooth(u/.17)*smooth((1-u)/.12)
      if(u>=1){
        l.planted=true;l.locked=1;l.duration=0
        l.direction.subVectors(l.to,l.from)
        if(l.direction.lengthSq()<.001)l.direction.copy(d.forward)
        else l.direction.normalize()
        d.strike(l,l.settle?.15:.235+.54*d.speed/d.speedMax+.09*abs(d.turn))
      }
    }
  }
}
