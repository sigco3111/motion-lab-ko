import { Matrix4, Vector3 } from 'three'

const clamp = (v, a=0, b=1) => Math.max(a, Math.min(b, v))
const fade = x => { const t = clamp(x); return t*t*(3-2*t) }
const decay = (rate, dt) => 1-Math.exp(-rate*dt)
const vector = () => new Vector3()

// Cache the attacking limbs in character space at the original source frames.
// This uses the driver's samplers and a separate matrix chain. No scene transforms
// or solver poses are touched while previewing the arc.
function attackPreview(driver, markers) {
  const cache = new Map()
  const {bones, root} = driver
  const parents = bones.map(b => bones.indexOf(b.parent))
  const matrices = bones.map(() => new Matrix4())
  const scratch = {r:vector(), q:bones.map(b => b.quaternion.clone()), m:new Float32Array(driver.pose.m.length)}
  const moving = markers.filter(m => /ToeCenter|HeelCenter|Knuckle|Knee|Elbow|HeadCenter/.test(m.name))
  const point = vector()
  return function preview(clip) {
    if (cache.has(clip)) return cache.get(clip)
    const path = clip.path
    const samples = []
    let k=1
    for (let f=Math.ceil(path[0][1]); f<=path.at(-1)[1]; ++f) {
      while (k<path.length-1 && path[k][1]<f) ++k
      const [t0,f0]=path[k-1], [t1,f1]=path[k]
      const t = t0+(t1-t0)*(f-f0)/(f1-f0)
      if (t<clip.enter*.5 || t>clip.duration-clip.out*.32) continue
      driver.sample(scratch, clip.track, f/24)
      for (let i=0;i<bones.length;i++) {
        const b=bones[i], local=matrices[i]
        local.compose(b===root?scratch.r:b.position, scratch.q[i], b.scale)
        if (parents[i]>=0) local.premultiply(matrices[parents[i]])
      }
      for (const m of moving) {
        point.copy(m.local).applyMatrix4(matrices[m.index])
        samples.push({x:point.x,y:point.y,z:point.z,r:m.r,t})
      }
    }
    cache.set(clip,samples)
    return samples
  }
}

export function createLens(camera, driver, pad, spar, look) {
  const markers=[]
  for (const [name,anchor] of Object.entries(driver.anchors)) {
    if (!/HeadCenter|Knuckle|HeelCenter|ToeCenter|Elbow|Knee|Pelvis/.test(name)) continue
    const index=driver.bones.indexOf(anchor.node)
    if (index<0) continue
    const r=name==='HeadCenter' ? .205 : Math.max(.082,anchor.radius||0)
    markers.push({name,index,local:anchor.local,r})
  }
  const preview = attackPreview(driver,markers)
  const forward=vector(),right=vector(),eye=vector(),center=vector(),aim=vector(),point=vector(),local=vector()
  let strike=null, entry=0
  const oldLook=vector()
  let previousMode, blend=1, oldElevation=0, oldDistance=0
  let oldYaw=0, lastOrbit=0, yawTravel=0
  let distance=0, chaseDistance=0, safety=0, lift=0

  function frame(dt, immediate, mode, has, orbit, pitch, zoom, shake, time) {
    const free=mode==='free', duel=mode==='duel' && has
    // Begin each change from the actual shot, even if a previous transition
    // was interrupted. Follow the new camera's moving target during the arc.
    if (immediate) blend=1
    else if (mode!==previousMode && previousMode!==undefined) {
      oldLook.copy(look)
      oldYaw=lastOrbit=Math.atan2(camera.position.x-look.x,camera.position.z-look.z)
      yawTravel=0
      oldDistance=Math.max(.01,camera.position.distanceTo(look))
      oldElevation=Math.asin(clamp((camera.position.y-look.y)/oldDistance,-1,1))
      blend=0
    }
    previousMode=mode
    blend=Math.min(1,blend+dt/.42)
    const ease=fade(blend)
    if (blend<1) {
      // Unwrap incremental yaw, so a fast drag can pass through ±π.
      const turn=orbit-lastOrbit
      yawTravel+=Math.atan2(Math.sin(turn),Math.cos(turn))
      lastOrbit=orbit
      orbit=oldYaw+yawTravel*fade(blend*1.3)
    }
    const w=camera.aspect, half=Math.tan(camera.fov*Math.PI/360)
    const weight=duel ? .47 : 0
    // Leave space for the action strip and header in short windows.
    const hud=w>1.08?((globalThis.innerWidth||1280)>900?85:69):0
    const lower=clamp(1-2*hud/(globalThis.innerHeight||900),.575,.823)
    const upper=clamp(1-2*(w>1.08?57:40)/(globalThis.innerHeight||900),.54,.89)
    const inset=.823-lower
    const pos=driver.pos, vel=driver.vel
    const dx=spar.position.x-pos.x, dz=spar.position.z-pos.z
    const c=Math.cos(orbit),s=Math.sin(orbit)
    forward.set(s,0,c)
    right.set(c,0,-s)
    const across=dx*c-dz*s, near=Math.abs(dx*s+dz*c)
    const proj=Math.abs(across), spacing=Math.hypot(dx,dz)
    const speed=clamp(vel.length()/5.5)
    const opening=duel?clamp(-Math.sign(across)*vel.dot(right),0,7):0
    const active=driver.action
    let strikeDistance=0
    if (strike!==active || immediate) {
      strike=active
      entry=Math.max(distance,safety)
    }
    center.copy(pos).addScaledVector(vel,.059).lerp(spar.position,weight)
    // Keep the horizontal two-shot, but follow the nearer body in depth.
    if (duel) center.addScaledVector(forward,.35*near)
    center.y=.905-.60*inset
    if (free) center.set(0,-.62-1.72*inset,0)

    let span=duel?2.81+clamp(spacing-1.2,0,5)*.07+.086*near:2.72
    if (duel) {
      const width=proj+2.18+.72*fade((spacing-1.15)/1.9)+opening*.143
      span=Math.max(span,width/w+.082*near)
    } else if (!free) span=Math.max(span,(2.12+.52*speed)/w)
    const approach=clamp(Math.abs(vel.dot(forward))/4.6)
    span=Math.max(span,2.72+.57*approach)
    // The fixed wide shot includes the full ring, even on a portrait viewport.
    const deckDistance=Math.max(16.5+16*inset,1.26+5.76*Math.hypot(.82,1/(.923*w*half)))
    let goal=free?deckDistance:(span+1.45*inset)*zoom/(2*half)

    // At close zoom, reserve space for a full stride. Otherwise the final
    // guard repeatedly backs up as fists and feet alternate.
    if (!free && zoom<1) {
      const running=active?Math.max(speed,.51):speed
      const stride=2.37+.57*approach+.31*running+1.42*inset
      const reach=duel?(1.082*proj+1.355+.163*opening)/w+.07*near:(1.52+.86*running)/w
      goal=Math.max(goal,Math.max(reach,stride)/(2*half))
    }

    // Anticipate an extension before it crosses the edge. Cue a small pan into
    // the space used by a solo kick, especially on a tall screen.
    if (active && !free) {
      const {a,t,from,step}=active
      const samples=preview(a)
      const angle=driver.yaw-orbit, cos=Math.cos(angle),sin=Math.sin(angle)
      let left=-.39, rightmost=.39, front=.24, vertical=0
      const cy=Math.cos(pitch+lift), sy=Math.sin(pitch+lift)
      const dx0=from.x+(step?.x||0)-center.x, dz0=from.z+(step?.z||0)-center.z
      const x0=dx0*c-dz0*s, z0=dx0*s+dz0*c
      for (const p of samples) {
        if (p.t>.57) continue
        const x=p.x*cos+p.z*sin, z=p.z*cos-p.x*sin
        left=Math.min(left,x-p.r)
        rightmost=Math.max(rightmost,x+p.r)
        front=Math.max(front,z+p.r)
        const y=p.y-.935+.60*inset
        const v=y*cy-(z+z0)*sy
        vertical=Math.max(vertical,(z+z0)*cy+y*sy+(Math.abs(v)+p.r)/(half*(v<0?lower-.011:upper-.01)))
      }
      const shift=duel?0:clamp(.5*(left+rightmost),-.44,.44)
      center.addScaledVector(right,shift*fade(t/.155)*fade((a.duration-t)/.26))
      const far=Math.max(rightmost+x0-shift, -left-x0+shift)
      const forecast=Math.max(vertical,far/(half*w*.89)+.45*front)
      const release=fade((a.duration-t)/.28)
      goal+=Math.max(0,forecast-goal)*fade(t/.122)*release
      // Start from the actually visible distance. If a tight angle already
      // rests on the guard, filtering up from behind it delays the move.
      if (entry>0 && vertical>entry) {
        const ramp=fade(t/.192)*release
        strikeDistance=entry*Math.pow(vertical/entry,ramp)
      }
    }

    const response=duel?11.9:mode==='duel'?14.7:9
    if (blend<1) look.copy(oldLook).lerp(center,ease)
    else look.lerp(center,immediate?1:decay(response,dt))
    // The second stage spreads rapid dolly changes over several updates. Let
    // the view settle slowly after a strike, including during hit stop.
    if (blend<1) distance=chaseDistance=oldDistance+(goal-oldDistance)*ease
    else if (immediate || !distance) distance=chaseDistance=goal
    else {
      const rate=goal>distance?15:7.2
      chaseDistance+=(goal-chaseDistance)*decay(rate,dt)
      distance+=(chaseDistance-distance)*decay(rate,dt)
    }
    const rim=free?0:fade((look.dot(forward)-2.23)/2.07)
    const liftGoal=rim*clamp(.338-pitch,0,.166)
    lift=immediate?liftGoal:lift+(liftGoal-lift)*decay(8.5,dt)
    const targetPitch=free ? .61 : pitch+lift
    const elevation=blend<1 ? oldElevation+(targetPitch-oldElevation)*ease : targetPitch
    eye.copy(forward).multiplyScalar(Math.cos(elevation))
    eye.y=Math.sin(elevation)
    aim.copy(look)
    aim.y+=.105*clamp(1.3-zoom)
    if (shake>.0004) {
      aim.y+=shake*Math.sin(time*167)
      aim.x+=shake*Math.cos(time*113)
    }
    camera.position.copy(look).addScaledVector(eye,distance)
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    if (free && blend===1) { safety=0; return }

    // Exact final guard for the applied IK pose, the live pads and manual
    // orbit changes. Only move along the optical axis, preserving aim.
    const actual=camera.position.distanceTo(aim)
    let required=strikeDistance
    function include(p,r) {
      local.copy(p).applyMatrix4(camera.matrixWorldInverse)
      const horizontal=(Math.abs(local.x)+r)/(.912*w)
      const vertical=(Math.abs(local.y)+r)/(local.y<0?lower:upper)
      required=Math.max(required,actual+local.z+Math.max(horizontal,vertical)/half)
    }
    for (const m of markers) include(driver.anchor(m.name,point),m.r)
    if (duel && ease>.48) {
      // The target can start well outside the follow shot. Keep the fighter
      // protected throughout, easing the pad into the two-shot separately.
      const solo=required
      include(point.copy(spar.position).setY(.085),.11)
      for (const z of pad.zones) include(point.fromArray(z.center).applyMatrix4(z.node.matrixWorld),z.radius)
      if (blend<1) required=solo+(required-solo)*fade((ease-.48)/.52)
    }
    safety=immediate?required:Math.max(required,safety+(required-safety)*decay(3.5,dt))
    if (safety>actual) {
      eye.setFromMatrixColumn(camera.matrixWorld,2)
      camera.position.addScaledVector(eye,safety-actual)
      camera.updateMatrixWorld()
    }
  }
  return {frame}
}
