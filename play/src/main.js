import * as T from 'three'
import {connect} from './stream.js'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {setupTarget} from 'target-control'
import {makeSound} from 'soundscape'
import {makeHabitat} from '../audio/habitat.js'
import {setupDeck,shadowBlob} from './deck.js'
import {createRigView} from './rigView.js'
import {Driver,angle,face} from './motion.js'
import {createLens} from './lens.js'
import {makeSignatureImpacts} from './impacts.js'
import {makeImpacts} from './impact.js'
import {loadActor,current,course,configure,attachChooser} from './roster.js'
import {createRunway} from '../reserve/runway.js'
import {createReserve} from '../reserve/reserve.js'
import {createBeast} from '../beasts/beast.js'
import {createGale} from '../beasts/gale.js'
import {createCoat} from '../beasts/coat.js'
import {forms,makeAcrobat} from './acrobat.js'
import {createCornering} from './cornering.js'
import {makeDive} from './dive.js'
import {equipBlade} from './sword.js'
import {makeSilk} from './silk.js'
import {createProps} from './props.js'
import {createSpecialLens} from './specialLens.js'
import {fieldOfView,windway} from './stage.js'
const $=s=>document.getElementById(s),v=(...a)=>new T.Vector3(...a)
const clamp=(a,min,max)=>Math.max(min,Math.min(a,max)),damp=(v,to,k,dt)=>T.MathUtils.lerp(v,to,1-Math.exp(-dt*k))
const status=(percent,txt)=>{$('meter').firstChild.style.width=percent+'%';$('loading').lastElementChild.textContent=txt}
const ready=()=>new Promise(r=>requestAnimationFrame(r))
async function unzip(raw){
  if(raw instanceof ArrayBuffer)return raw
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(raw):Uint8Array.from(atob(raw),k=>k.charCodeAt(0))
  const data=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(data).arrayBuffer()
}
async function readModel(raw){
  return new GLTFLoader().parseAsync(await unzip(raw),'')
}
async function launch(){
 const wild=current.beast,deck=!course&&!wild
 const selected=loadActor()
 let scene=new T.Scene()
 const board=$('board'),renderer=new T.WebGLRenderer({canvas:board,antialias:true,alpha:false,powerPreference:'high-performance'})
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.setClearColor(0x455968)
 renderer.toneMapping=T.NoToneMapping
 const camera=new T.PerspectiveCamera(35,1,.042,387)
 let time=0,aspect=1,scale=1,setting='auto',meterT=0,rate=0,good=0,adaptive=1
 function resize(){
  const w=innerWidth,h=innerHeight
  aspect=w/h
  const max=setting==='high'?Math.min(2.35,Math.max(1.25,devicePixelRatio)):setting==='low'?Math.min(.92,devicePixelRatio):Math.min(1.72,devicePixelRatio)*adaptive
  scale=Math.min(max,Math.sqrt((setting==='high'?9e6:setting==='low'?1.45e6:4.9e6)/(w*h)))
  renderer.setPixelRatio(scale);renderer.setSize(w,h,false)
  camera.aspect=aspect;camera.updateProjectionMatrix()
 }
 addEventListener('resize',resize);resize()
 status(12,'Setting the lights');await ready()
 let A=await selected
 const place=wild?createReserve(T,scene,renderer,A,readModel,current.id):course?createRunway(T,scene,renderer,A,readModel,current.id):setupDeck(scene,renderer,A,readModel)
 const [arena,model,target,cloth]=await Promise.all([place,readModel(A.hero),deck?readModel(A.target):null,A.silk?unzip(A.silk):null])
 status(68,'Binding moves')
 if(A.signature){A.gaits.signature=await unzip(A.signature);A.signature=null}
 A.hero=null;A.target=null;globalThis.DECK_ASSETS=null
 const spar=new T.Group();spar.position.set(.54,0,0);scene.add(spar)
 const targetObj=target?.scene
 if(deck)spar.add(targetObj)
 const pad=deck?setupTarget(T,targetObj):null
 const fighter=model.scene;scene.add(fighter)
 function style(g,hero){
  g.traverse(o=>{
   if(!o.isMesh)return
   o.castShadow=true;o.receiveShadow=true
   if(o.material.map)o.material.map.anisotropy=8
   if(!hero&&(current.id==='Votive'||current.id==='Altai')){
    o.material.onBeforeCompile=s=>{
     s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>', [
      'vec3 vF=normalize(vViewPosition);',
      'vec3 sun=normalize(mat3(viewMatrix)*vec3(-.39,.47,-.89));',
      'float phase=smoothstep(.48,1.,dot(-vF,sun));',
      'float sheen=pow(1.-max(dot(vF,normal),0.),3.1);',
      'float side=max(dot(normal,sun),0.);',
      'outgoingLight+=diffuseColor.rgb*(.108+vec3(.81,.62,.42)*sheen*(.35+phase+side*1.01));',
      '#include <opaque_fragment>'
     ].join('\n'))
    }
   }
   if(hero&&o.name!=='DawnBlade'&&o.material.name!=='Eclipse'){
    o.material.roughness=.81;o.material.metalness=.035
    o.material.onBeforeCompile=s=>{
     // A smoothed clothing normal can face into the surface during a hard
     // fold. Test grazing incidence against both normals. The rim can then
     // catch a real silhouette without painting warm light inside the cloth.
     s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',[
       'vec3 hv=normalize(vViewPosition);',
       'vec3 facet=cross(dFdx(vViewPosition),dFdy(vViewPosition));',
       'facet=facet*inversesqrt(max(dot(facet,facet),1.e-25));',
       'float nv=dot(hv,normal);',
       'float facing=clamp(max(nv,.82*dot(facet,hv)),0.,1.);',
       'float agreement=smoothstep(.02,.51,dot(facet,normal));',
       'float rim=pow(1.-facing,3.5)*agreement*smoothstep(-.15,.025,nv);',
       'outgoingLight+=rim*vec3(.21,.105,.048)*(.7+normal.y*.5);',
       '#include <opaque_fragment>'
     ].join('\n'))
    }
   }
  })
 }
 style(fighter,!wild)
 const coat=createCoat(renderer,scene,model,current.id)
 await coat.setQuality(setting)
 if(deck){style(targetObj,false);shadowBlob(spar,1.58,.77)}
 spar.visible=deck
 const startOrbit=course?Math.PI:wild?.08:.056
 const startPitch=course?.18:wild?.125:.196
 let orbit=startOrbit,pitch=startPitch,zoom=1,manual=0,inputFrame=null
 let hitT=0,hits=0,lastHit=-9,streak=0,freeze=0,shake=0,glow=0,slow=false
 let hostPause=false,paused=false,has=deck,lock=deck,sfx=false,fx=true,auto=true
 let noteTimer
 const notify=t=>{clearTimeout(noteTimer);$('readout').textContent=t;$('readout').style.opacity=1;noteTimer=setTimeout(()=>$('readout').style.opacity=0,1350)}
 const foot=wild?[]:[shadowBlob(scene,.63,.81),shadowBlob(scene,.63,.81)]
 const ambient=wild?null:shadowBlob(scene,1.9,.48)
 const sound=wild?makeHabitat(current.id):makeSound();sound.toggle(false)
 const bloom=wild?null:makeImpacts(scene)
 let active
 const keys=new Set(),pointer=v(),touch=v()
 const events={
   radius:arena.radius,
   footstep(...args){sound.footstep?.(...args);if(fx)arena.step?.(...args)},
   land(pos,power){sound.land?.(power);if(fx)arena.step?.(pos,face(driver.yaw),power,true)},
   action(name,event){
    sound.action?.(name,event)
    if(event==='land'&&fx)shake=.036
    if(name==='Crescent'&&event==='strike'&&fx)shake=.105
   },
   sound,
   move(id){active=id;const k=id==='cross'||id==='finisher'?'jab':id
     for(let b of document.querySelectorAll('[data-action]'))b.classList.toggle('active',b.dataset.action===k)
   },
   hit(kind,power,{point,heading,zone}){
    hits++;streak=(time-lastHit<1.85?streak+1:1);lastHit=time
    hitT=.96
    const z=pad.hit(point,heading,power)||zone
    sound.hit(kind,power,z==='torso'?'body':z)
    if(streak===3)sound.cue('combo')
    if(streak%10===0)sound.cue('success')
    $('hit').firstChild.textContent=streak+'×'
    $('hit').lastChild.textContent=z==='head'?'Head strike':'Body strike'
    $('hit').style.opacity=1
    if(fx){
     freeze=.024+power*.038;shake=.045*power;glow=power
     bloom.burst(point,heading,power,kind)
    }
   }
 }
 const driver=wild?createBeast(model,A.gaits,events):new Driver(model,A.gaits,A.anchors,events)
 const accents=deck?makeSignatureImpacts(scene,driver):null
 const corners=wild?null:createCornering(driver)
 const blade=wild?null:equipBlade(fighter)
 const rig=createRigView(T,scene,fighter)
 let dtRig=0,held=null
 const watch=()=>{$('rigMode').setAttribute('aria-pressed',String(rig.active))}
 $('rigMode').onclick=()=>{rig.toggle();watch()}
 function inspect(value){
   if(!value&&held){held=null;manual=2.3}
   else if(value&&!held){
    const pt=wild?driver.pos.clone().add(v(0,current.id==='Altai'?.46:1.78,0)):driver.anchor('Pelvis').clone()
    const dir=camera.getWorldDirection(v()),dist=Math.max(.4,pt.sub(camera.position).dot(dir))
    const focal=camera.position.clone().addScaledVector(dir,dist)
    held={focal,dist,az:Math.atan2(-dir.x,-dir.z),el:Math.asin(-dir.y),orbit,pitch,zoom,scale:1}
    keys.clear();touch.set(0,0,0)
   }
   $('hold').setAttribute('aria-pressed',String(!!held))
   $('hold').querySelector('use').setAttribute('href',held?'#proceed':'#still')
   $('hold').title=held?'Resume (Z)':'Freeze and orbit (Z)'
   $('hold').setAttribute('aria-label',held?'Resume':'Freeze and orbit')
   sound.toggle(sfx&&!paused&&!held)
 }
 $('hold').onclick=()=>inspect(!held)
 function heldFrame(){
   const a=held.az+orbit-held.orbit,b=held.el+pitch-held.pitch
   const d=held.dist*held.scale*zoom/held.zoom
   camera.position.copy(held.focal).addScaledVector(v(Math.cos(b)*Math.sin(a),Math.sin(b),Math.cos(b)*Math.cos(a)),d)
   camera.position.y=Math.max(.067,camera.position.y)
   camera.lookAt(held.focal);camera.updateMatrixWorld()
   render()
 }
 const tricks=wild?[]:forms(driver,course)
 const acro=tricks.length?(course?makeDive(driver,corners,notify):makeAcrobat(driver,tricks,notify)):null
 const silk=cloth?makeSilk(driver,A.guide,cloth):null
 const props=tricks.some(([id])=>id==='Bank'||id==='Vault')?createProps(scene):null
 let rack=0,park=false
 const aimActive=()=>has&&!park&&rack<.05
 function tidy(dt=0,immediate=false){
  if(!deck)return
  const hidden=!!(acro?.active||acro?.waiting)
  const dx=driver.pos.x-spar.position.x,dz=driver.pos.z-spar.position.z
  if(hidden)park=true
  else if(dx*dx+dz*dz>.96**2||!has)park=false
  else if(rack>.12||!spar.visible)park=true
  rack=immediate?+park:clamp(rack+(park?dt/.29:-dt/.39),0,1)
  spar.position.y=-2.6*rack*rack*(3-2*rack)
  spar.visible=has&&rack<1
 }
 A=null
 configure(driver,tricks)
 pad?.reset(-Math.PI/2)
 const look=v(),lens=deck?(acro?createSpecialLens:createLens)(camera,driver,pad,spar,look):null
 const field=wild?fieldOfView(current.id,arena,scene,camera,driver):null
 const gale=driver.controls?.crescent?createGale(T,scene):null
 const route=course?windway(arena,camera,driver,$('clock'),notify):null
 route?.reset()
 field?.reset()
 function frame(dt=0,immediate=false){
  const mode=$('camera').value
  if(manual>0)manual-=dt
  if(mode==='chase'&&manual<=0){
   let dst=driver.yaw+Math.PI
   orbit+=angle(dst-orbit)*(1-Math.exp(-3*dt))
  }
  if(field){
   if(gale){
    const a=driver.action
    if(fx&&a?.worldFromStudy)gale.update(a.studyTime,a.worldFromStudy,a.studyWeight*1.64)
    else gale.update(0,null,0)
   }
   field.render(dt,immediate,mode,orbit,pitch,zoom,time,fx?shake:0)
   sound.listen?.(camera,driver);return
  }
  silk?.draw()
  blade?.(driver.performance,fx)
  if(route)route.frame(dt,immediate,mode,orbit,pitch,zoom,time)
  else{lens.frame(dt,immediate,mode,aimActive(),orbit,pitch,zoom,shake,time,manual);arena.update(time,camera,look,driver.pos,driver.performance?.weight||0)}
  props?.update(driver.performance,dt,immediate,camera,driver.pos)
  accents?.update(dt,fx,immediate)
  for(let i=0;i<2;i++){
   let leg=driver.legs[i],b=driver.anchor(leg.s+'Ball'),h=driver.anchor(leg.s+'Heel')
   let y=Math.max(0,Math.min(b.y,h.y))
   const o=foot[i]
   o.position.set((b.x+h.x)*.5,.004,(b.z+h.z)*.5)
   o.rotation.order='YXZ';o.rotation.y=Math.atan2(b.x-h.x,b.z-h.z)
   o.material.opacity=.76*Math.exp(-6.2*y)
   o.scale.set(.65+y*.24,1.22+y*.3,1)
  }
  const hips=driver.anchor('Pelvis')
  ambient.position.set(hips.x,.002,hips.z);ambient.material.opacity=.51*Math.exp(-Math.max(0,hips.y-.88)*2)
  bloom.update(dt,camera)
 }
 function render(){rig.update(dtRig,camera);coat.update(camera,time,driver.vel);dtRig=0;renderer.render(scene,camera)}
 function getInput(){
  const x=(+keys.has('KeyD')+keys.has('ArrowRight')-keys.has('KeyA')-keys.has('ArrowLeft'))+touch.x
  const z=(+keys.has('KeyS')+keys.has('ArrowDown')-keys.has('KeyW')-keys.has('ArrowUp'))+touch.z
  // The tracking camera can pan without feeding its own rotation into held input.
  if(x*x+z*z<.0001)inputFrame=null
  else if(inputFrame===null||manual>0||$('camera').value!=='chase')inputFrame=orbit
  let u=v(x,0,z).applyAxisAngle(v(0,1,0),inputFrame??orbit)
  if(u.lengthSq()>1)u.normalize()
  return u
 }
 const runHeld=()=>keys.has('ShiftLeft')||keys.has('ShiftRight')||touch.y>1.13
 function step(dt){
  if(freeze>0){
   const freezeTime=Math.min(dt,freeze);freeze-=freezeTime;dt-=freezeTime
  }
  time+=dt
  hitT-=dt;shake*=Math.exp(-dt*22);glow*=Math.exp(-dt*18)
  if(hitT<0&&$('hit').style.opacity==='1')$('hit').style.opacity='0'
  if(dt<.000001)return
  const input=getInput(),speed=runHeld()&&input.lengthSq()>.001
  const aim=Math.atan2(driver.pos.x-spar.position.x,driver.pos.z-spar.position.z)
  if(wild){driver.step(dt,input,speed);return}
  if(deck){pad.update(dt,aim);spar.updateMatrixWorld(true)}
  if(!acro?.step(dt,orbit,lock,aimActive(),spar.position,pad,has,input,speed))corners.step(dt,input,speed,lock,aimActive(),spar.position,pad)
  tidy(dt)
  silk?.step(dt)
  route?.step(dt)
  if(fx)bloom.trace(driver)
 }
 function advance(dt,draw=true){
  let n=Math.ceil(dt*120)
  for(let i=0;i<n;i++)step(dt/n)
  sound.update(dt,clamp(driver.vel.length()/(wild?driver.speedMax:driver.steps.Run.speed),0,1))
  frame(dt);if(draw)render()
 }
 function reset(){
  if(held)inspect(false)
  orbit=course&&$('camera').value==='duel'?-Math.PI/2:startOrbit;pitch=startPitch;zoom=1;manual=0;inputFrame=null
  if(course)route.reset()
  else if(wild)field.reset()
  else driver.reset()
  keys.clear();touch.set(0,0,0)
  acro?.reset();corners?.reset();silk?.reset();rack=0;park=false;tidy(0,true)
  freeze=shake=hitT=glow=hits=streak=0;lastHit=-9
  pad?.reset(-Math.PI/2);bloom?.clear();accents?.clear();events.move(null);$('hit').style.opacity=0
  frame(0,true);render()
 }
 function dummy(flag){
  if(!deck)return
  has=flag;tidy(0,true);$('dummy').checked=flag;$('aim').style.display=flag?'grid':'none'
  if(!has){$('hit').style.opacity=0}
  if(aimActive()){driver.ground(spar.position,true);pad.reset(Math.atan2(driver.pos.x-spar.position.x,driver.pos.z-spar.position.z))}
 }
 function soundUI(){
  sfx=!sfx
  if(sfx)sound.unlock()
  sound.toggle(sfx&&!held);if(sfx&&!held)sound.cue('start')
  $('sound').setAttribute('aria-pressed',String(sfx));$('sound').firstElementChild.firstElementChild.setAttribute('href',sfx?'#soundOn':'#soundOff')
 }
 function toggleSlow(){slow=!slow;$('slow').style.display=slow?'block':'none'}
 function updateFraming(){
  manual=0
  const mode=$('camera').value
  if(!deck&&mode==='duel')orbit=course?-Math.PI*.5:.08
  if(!deck&&mode==='chase')orbit=driver.yaw+Math.PI
 }
 function toggleFocus(){
  if(!deck){const cam=$('camera');cam.value=cam.value==='chase'?'duel':'chase';updateFraming();notify(cam.selectedOptions[0].textContent);return}
  lock=!lock;$('aim').setAttribute('aria-pressed',String(lock));notify(lock?'Facing target':'Free movement')}
 const help=$('help'),chooser=$('selectActor')
 function modal(open){
  if(open&&!help.open){paused=true;keys.clear();touch.set(0,0,0);help.showModal();sound.toggle(false)}
  if(!open&&help.open){help.close();resume()}
 }
 function resume(){if(help.open||chooser.open||!paused)return;paused=false;sound.toggle(sfx&&!held);board.focus({preventScroll:true})}
 help.onclose=chooser.onclose=resume
 function closeList(){if(chooser.open)chooser.close();resume()}
 attachChooser(()=>{if(paused)return;paused=true;keys.clear();touch.set(0,0,0);chooser.showModal();sound.toggle(false);chooser.querySelector('[aria-current=true]')?.focus()},closeList)
 function action(k){
  if(paused||held)return
  driver.input.copy(getInput());if(!acro?.pick(k,orbit))driver.trigger(k)
 }
 function full(){(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>notify('Use the browser fullscreen shortcut'))}
 $('show').onclick=()=>modal(true);$('hide').onclick=$('resume').onclick=()=>modal(false)
 $('sound').onclick=soundUI;$('aim').onclick=toggleFocus;$('fullscreen').onclick=full
 $('restartBtn').onclick=()=>{reset();sound.cue('reset')}
 $('quality').onchange=async e=>{
  setting=e.target.value;adaptive=1;resize()
  try{await coat.setQuality(setting)}catch(err){console.warn(err);notify('Using the standard coat')}
  render()
 }
 $('dummy').onchange=e=>dummy(e.target.checked)
 $('camera').onchange=updateFraming
 $('vfx').onchange=e=>{fx=e.target.checked;if(!fx)bloom?.clear()}
 for(const b of document.querySelectorAll('[data-action]'))b.addEventListener('pointerdown',e=>{e.preventDefault();action(b.dataset.action)})
 for(const b of document.querySelectorAll('[data-action]'))b.addEventListener('click',e=>{if(e.detail===0)action(b.dataset.action)})
 const movement=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']
 const attacks={KeyJ:'jab',KeyK:'kick',KeyL:'spin',Space:'dodge'}
 if(gale)attacks.KeyI='crescent'
 if(driver.controls?.signature){attacks.KeyI='signature';attacks.KeyO='encore'}
 for(let [name,key] of tricks)attacks['Key'+key]=name
 addEventListener('keydown',e=>{
   if(e.ctrlKey||e.altKey||e.metaKey)return
   const k=e.code
   if(chooser.open){if(k==='Escape'||k==='KeyC'){e.preventDefault();closeList()}return}
   if(paused){if(k==='Escape'||k==='Slash'){e.preventDefault();modal(false)}return}
   if(e.target?.tagName==='BUTTON'&&k==='Enter')return
   if(movement.includes(k)){e.preventDefault();keys.add(k);return}
   if(e.repeat)return
   if(k in attacks){e.preventDefault();action(attacks[k]);return}
   if(k==='KeyC')$('switcher').click()
   if(k==='KeyQ')toggleFocus()
   if(k==='KeyM')soundUI()
   if(k==='KeyF')full()
   if(k==='KeyT')toggleSlow()
   if(k==='KeyX')$('rigMode').click()
   if(k==='KeyZ')inspect(!held)
   if(k==='KeyH')$('hud').classList.toggle('off')
   if(k==='KeyR')$('restartBtn').click()
   if(k==='Escape'||k==='Slash'){e.preventDefault();modal(true)}
 })
 addEventListener('keyup',e=>keys.delete(e.code))
 addEventListener('blur',()=>{keys.clear();touch.set(0,0,0)})
 document.addEventListener('visibilitychange',()=>{sound.toggle(sfx&&!paused&&!held&&!hostPause&&!document.hidden);keys.clear();touch.set(0,0,0)})
 const stick=$('stick')
 function joy(e){
  let b=stick.getBoundingClientRect(),d=v(e.clientX-b.left-b.width*.5,0,e.clientY-b.top-b.height*.5)
  const ratio=d.length()/43
  d.clampLength(0,40)
  stick.firstChild.style.transform='translate('+d.x+'px,'+d.z+'px)'
  touch.set(d.x/40,ratio,d.z/40)
 }
 stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);joy(e)}
 stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))joy(e)}
 stick.onlostpointercapture=()=>{touch.set(0,0,0);stick.firstChild.style.transform=''}
 let drag=null
 board.onpointerdown=e=>{board.focus({preventScroll:true});board.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,travel:0,button:e.button}}
 board.onpointermove=e=>{
   if(!drag)return
   let dx=e.clientX-drag.x,dy=e.clientY-drag.y
   drag.x=e.clientX;drag.y=e.clientY;drag.travel+=Math.hypot(dx,dy)
   if(drag.travel>3){
    orbit-=dx*.0056;pitch=clamp(pitch+dy*.0044,-.041,1.17);manual=5
   }
 }
 board.onpointerup=e=>{if(drag&&drag.travel<=3&&e.pointerType!=='touch')action(drag.button===2?'kick':'jab');drag=null}
 board.onlostpointercapture=()=>{drag=null}
 board.oncontextmenu=e=>e.preventDefault()
 board.onwheel=e=>{e.preventDefault()
  if(held){held.scale=clamp(held.scale*Math.exp(clamp(e.deltaY,-200,200)*.00135),.16,2.6);return}
  zoom=clamp(zoom*Math.exp(clamp(e.deltaY,-200,200)*.00115),.69,1.7) }
 let last=0
 function loop(now){
   requestAnimationFrame(loop)
   const rawDt=Math.min(.5,Math.max(.0001,(now-last)/1000)),dt=Math.min(.1,rawDt);last=now
   if(paused||hostPause||document.hidden||!auto)return
   if(setting==='auto'){
    rate++;meterT+=dt
    if(meterT>1.55){
     let val=rate/meterT
     if(val<44&&adaptive>.60){adaptive=Math.max(.6,adaptive*.87);resize();good=0}
     if(val>57){good++;if(good>3&&adaptive<.99){adaptive=Math.min(1,adaptive+.08);resize();good=0}}
     else good=0
     meterT=rate=0
    }
   }
   dtRig=rawDt
   if(held){heldFrame();return}
   advance(dt*(slow?.25:1))
 }
 status(87,deck?'Preparing the deck':course?'Clearing the course':'Opening the habitat')
 frame(0,true)
 await ready()
 if(renderer.compileAsync)await renderer.compileAsync(scene,camera)
 await rig.prime(renderer,camera)
 render()
 $('loading').classList.add('done')
 setTimeout(()=>$('loading').style.display='none',490)
 board.focus({preventScroll:true})
 const state=()=>({held:!!held,rig:rig.weight,time,hits,streak,actor:current.id,course,distance:route?.distance,elapsed:route?.elapsed,action:driver.performance?.name??driver.action?.key,queued:acro?.queued,weight:driver.performance?.weight,f:driver.performance?.frame??driver.action?.f??(driver.action?.worldFromStudy?driver.action.studyTime*24:undefined),pos:driver.pos.toArray(),yaw:driver.yaw,velocity:driver.vel.toArray(),phase:driver.phase,has,lock,render:{...renderer.info.render},scale,clips:Object.keys(driver.clips||driver.controls||{}),camera:camera.position.toArray()})
 globalThis.sky={state,rig,inspect,heldFrame,scene,arena,field,route,renderer,camera,driver,coat,pad,acro,corners,silk,spar,action,advance,render,dummy,reset,keys,
   sync(){frame(0,true);render()},auto(x){auto=!!x},pause(value){hostPause=!!value;keys.clear();touch.set(0,0,0);sound.toggle(sfx&&!paused&&!held&&!hostPause&&!document.hidden)},direct(x,y=pitch,z=zoom){orbit=x;pitch=y;zoom=z;manual=5},turn(x,y=pitch,z=zoom){orbit=x;pitch=y;zoom=z;frame(0,true);render()}}
 connect(globalThis.sky)
 requestAnimationFrame(loop)
}
launch().catch(e=>{console.error(e);status(100,'Unable to open the scene. '+e.message)})
