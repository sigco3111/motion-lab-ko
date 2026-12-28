// Standalone character stages share the same camera, input, clock and skeleton controls.
import * as T from 'three'
import {connect} from './stream.js'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {loadActor,current,attachChooser} from './roster.js'
import {createRigView} from './rigView.js'
export const $=id=>document.getElementById(id)
export const {lerp,damp,clamp}=T.MathUtils
export const V=(...a)=>new T.Vector3(...a)
const loading=(n,t)=>{$('meter').firstChild.style.width=n+'%';$('loading').lastElementChild.textContent=t}
export async function unzip(raw){
 if(raw instanceof ArrayBuffer)return raw
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(raw):Uint8Array.from(atob(raw),k=>k.charCodeAt(0))
 return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export async function readModel(raw){return new GLTFLoader().parseAsync(await unzip(raw),'')}
export function launch(options){boot(options).catch(e=>{console.error(e);loading(100,'Unable to load '+current.zone+' · '+e.message)})}
async function boot(opt){
 const board=$('board'),assets=loadActor()
 const renderer=new T.WebGLRenderer({canvas:board,antialias:true,powerPreference:'high-performance',alpha:false})
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.072,opt.far||650)
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
 renderer.toneMapping=T.NoToneMapping
 const help=$('help'),chooser=$('selectActor'),nav=$('actions')
 const keys=new Set(),touch=V(),stick=$('stick')
 const sound=opt.audio()
 let quality='auto',adaptive=1,scale=1,auto=true,held=false,slow=false,muted=true
 let time=0,count=0,interval=0,ups=0,tooltip,hidden=false,hostPause=false,dtRig=0
 const paused=()=>document.hidden||hostPause||help.open||chooser.open
 const audio=()=>sound.toggle(!muted&&!paused()&&!held)
 const notify=(s,t=1520)=>{
   clearTimeout(tooltip);$('readout').textContent=s;$('readout').style.opacity=1
   tooltip=setTimeout(()=>$('readout').style.opacity=0,t)
 }
 const settings={heading:opt.start[0],pitch:opt.start[1],zoom:1,manual:0,mode:'duel',effects:true}
 function resize(){
   const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
   const dpi=quality==='high'?Math.max(1.3,Math.min(2.25,devicePixelRatio)):quality==='low'?.83:Math.min(1.85,devicePixelRatio)*adaptive
   scale=Math.max(.37,Math.min(dpi,Math.sqrt((quality==='high'?9600000:5700000)/w/h)))
   renderer.setPixelRatio(scale);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
 }
 resize()
 loading(13,current.zone)
 const A=await assets
 loading(34,'Preparing '+current.name)
 const tier=matchMedia('(pointer:coarse)').matches?'medium':'high'
 const [arena,model]=await Promise.all([opt.world(T,scene,renderer,A,readModel,{quality:tier}),readModel(A.hero)])
 A.hero=null
 scene.add(model.scene)
 loading(61,'Preparing movement')
 const cfg=await opt.setup({A,model,arena,scene,renderer,camera,sound,notify,settings,keys})
 const {driver}=cfg,rig=createRigView(T,scene,model.scene)
 const binding={},buttons={}
 nav.innerHTML='<span class="hudgroup move"><kbd>WASD</kbd> '+opt.move+'</span><span class="hudgroup move"><kbd>Shift</kbd> '+opt.sprint+'</span><b class="rule"></b>'
 function action(id){
   if(held)inspect(false)
   if(held||paused())return
   driver.trigger(id)
 }
 for(const [key,name,label] of opt.actions){
   binding[key.length===1?'Key'+key:key]=name
   const btn=buttons[name]=document.createElement('button')
   btn.dataset.action=name;btn.innerHTML='<kbd>'+key+'</kbd>'+(label||name)
   btn.onpointerdown=e=>{e.preventDefault();action(name)}
   btn.onclick=e=>{if(e.detail===0)action(name)}
   nav.append(btn)
 }
 let lastBtn=null
 function render(){
   rig.update(dtRig,camera);dtRig=0
   cfg.beforeDraw?.(renderer)
   renderer.render(scene,camera)
 }
 function frame(dt=0,instant=false){
  if(!held)settings.manual=Math.max(0,settings.manual-dt)
  cfg.frame(dt,instant,held,buttons,time)
  if(lastBtn!==driver.name){
    lastBtn=driver.name
    for(const [n,b] of Object.entries(buttons))b.classList.toggle('active',n===lastBtn||(n==='Space'&&['Land','Takeoff'].includes(lastBtn)))
  }
  sound.listen(camera,driver.position)
 }
 const pressed=(k,alt)=>keys.has(k)||keys.has(alt)
 function input(){
   return {left:pressed('KeyA','ArrowLeft')||touch.x<-.29,right:pressed('KeyD','ArrowRight')||touch.x>.29,
    forward:pressed('KeyW','ArrowUp')||touch.z<-.22,back:pressed('KeyS','ArrowDown')||touch.z>.28,
    sprint:pressed('ShiftLeft','ShiftRight')||touch.y>1.42,jet:keys.has('KeyJ')}
 }
 function advance(dt,draw=true,fixedInput){
   if(held){frame(0);if(draw)render();return}
   const u=fixedInput||input()
   let remaining=dt
   while(remaining>1e-8){
    const h=Math.min(1/96,remaining)
    time+=h
    driver.step(h,u)
    cfg.tick?.(h,time)
    remaining-=h
   }
   frame(dt)
   if(draw)render()
 }
 function inspect(v=true){
   held=!!v;clear()
   $('hold').setAttribute('aria-pressed',String(held))
   $('hold').querySelector('use').setAttribute('href',held?'#proceed':'#still')
   if(!held)settings.manual=2.2
   cfg.hold?.(held)
   audio()
 }
 function direct(x,y=settings.pitch,z=settings.zoom){
   settings.heading=x;settings.pitch=y;settings.zoom=z;settings.manual=5
 }
 function turn(...a){direct(...a);frame(0,true);render()}
 function change(mode){
  settings.mode=mode;$('camera').value=mode
  $('aim').setAttribute('aria-pressed',String(mode==='chase'))
  settings.zoom=1;settings.manual=0;cfg.change?.(mode)
 }
 function reset(){
   time=0;clear();inspect(false);rig.set(false);slow=false;$('slow').style.display='none'
   $('rigMode').setAttribute('aria-pressed','false')
   driver.reset();cfg.reset?.()
   change('duel');settings.heading=opt.start[0];settings.pitch=opt.start[1]
   frame(0,true);render()
 }
 function clear(){keys.clear();touch.set(0,0,0);stick.firstChild.style.transform=''}
 function open(box){if(!paused()){box.showModal();clear();audio()}}
 function resume(){if(!paused()){audio();board.focus({preventScroll:true})}}
 $('help').querySelector('p').textContent=opt.instructions
 $('help').querySelector('dl').innerHTML=opt.legend.map(([n,k])=>'<div><dt>'+n+'</dt><dd>'+k+'</dd></div>').join('')
 $('resume').textContent='Return to '+current.zone
 $('dummy').closest('label').style.display='none'
 $('vfx').closest('label').lastChild.nodeValue=' '+(opt.effects||'Effects')
 $('vfx').onchange=e=>settings.effects=e.target.checked
 $('aim').title='Follow from behind (Q)';$('aim').setAttribute('aria-label',$('aim').title)
 $('aim').onclick=()=>{change(settings.mode==='chase'?'duel':'chase');notify($('camera').selectedOptions[0].textContent)}
 $('camera').options[0].textContent='Orbit'
 $('camera').options[1].textContent='Follow '+current.name
 $('camera').onchange=e=>change(e.target.value)
 $('quality').onchange=e=>{quality=e.target.value;resize()}
 $('restartBtn').onclick=reset
 $('hold').onclick=()=>inspect(!held)
 $('rigMode').onclick=()=>{rig.toggle();$('rigMode').setAttribute('aria-pressed',String(rig.active))}
 $('sound').onclick=()=>{muted=!muted;sound.unlock();audio()
  $('sound').setAttribute('aria-pressed',String(!muted));$('sound').querySelector('use').setAttribute('href',muted?'#soundOff':'#soundOn')}
 $('show').onclick=()=>open(help)
 $('hide').onclick=$('resume').onclick=()=>help.close()
 $('fullscreen').onclick=()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen())?.catch?.(()=>notify('Fullscreen unavailable'))}
 help.onclose=chooser.onclose=resume
 attachChooser(()=>{open(chooser);chooser.querySelector('[aria-current=true]')?.focus()},()=>chooser.close())
 const shortcuts={KeyC:'switcher',KeyQ:'aim',KeyM:'sound',KeyF:'fullscreen',KeyX:'rigMode',KeyZ:'hold',KeyR:'restartBtn',Escape:'show',Slash:'show'}
 const movement=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']
 addEventListener('keydown',e=>{
   if(e.ctrlKey||e.metaKey||e.altKey)return
   const k=e.code
   if(chooser.open){if(k==='KeyC'||k==='Escape'){e.preventDefault();chooser.close()}return}
   if(help.open){if(k==='Slash'||k==='Escape'){e.preventDefault();help.close()}return}
   if(paused())return
   if(movement.includes(k)){keys.add(k);e.preventDefault();return}
   if(k in binding){e.preventDefault();if(!e.repeat){keys.add(k);action(binding[k])}return}
   if(e.repeat)return
   if(k in shortcuts){e.preventDefault();$(shortcuts[k]).click()}
   if(k==='KeyT'){slow=!slow;$('slow').style.display=slow?'block':'none'}
   if(k==='KeyH')$('hud').classList.toggle('off')
 })
 addEventListener('keyup',e=>keys.delete(e.code))
 addEventListener('blur',clear)
 document.addEventListener('visibilitychange',()=>{clear();audio()})
 function joy(e){
  let r=stick.getBoundingClientRect(),d=V(e.clientX-r.left-r.width*.5,0,e.clientY-r.top-r.height*.5)
  const m=d.length()/43;d.clampLength(0,40)
  stick.firstChild.style.transform='translate('+d.x+'px,'+d.z+'px)'
  touch.set(d.x/40,m,d.z/40)
 }
 stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);joy(e)}
 stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))joy(e)}
 stick.onlostpointercapture=clear
 let drag=null
 board.onpointerdown=e=>{
   board.focus({preventScroll:true});board.setPointerCapture(e.pointerId)
   drag={x:e.clientX,y:e.clientY,travel:0,button:e.button}
   cfg.drag?.(held)
 }
 board.onpointermove=e=>{
  if(!drag)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  drag.x=e.clientX;drag.y=e.clientY;drag.travel+=Math.hypot(dx,dy)
  if(drag.travel>3)direct(settings.heading-dx*.0056,clamp(settings.pitch+dy*.0044,-1.08,1.49))
 }
 board.onpointerup=e=>{if(drag&&drag.travel<=3&&e.pointerType!=='touch'&&!held)action(drag.button===2?binding.KeyK:binding.KeyJ);drag=null}
 board.onlostpointercapture=()=>drag=null
 board.oncontextmenu=e=>e.preventDefault()
 board.onwheel=e=>{
   e.preventDefault()
   settings.zoom=clamp(settings.zoom*Math.exp(clamp(e.deltaY,-210,210)*.0012),held?.12:.32,2.28)
   settings.manual=4
 }
 addEventListener('resize',()=>{resize();frame(0,true);render()})
 let last=0
 function loop(now){
  requestAnimationFrame(loop)
  const real=clamp((now-last)/1000,.00001,.5),dt=Math.min(.1,real);last=now
  if(paused()||!auto)return
  if(quality==='auto'){
    count++;interval+=dt
    if(interval>1.68){
     const fps=count/interval
     if(fps<43&&adaptive>.62){adaptive=Math.max(.62,adaptive*.86);resize();ups=0}
     if(fps>56){ups++;if(ups>=3&&adaptive<1){adaptive=Math.min(1,adaptive+.065);resize();ups=0}}
     else ups=0
     count=interval=0
    }
  }
  dtRig=real;advance(slow?dt*.25:dt)
 }
 loading(87,'Lighting '+current.zone)
 change('duel');frame(0,true)
 if(renderer.compileAsync)await renderer.compileAsync(scene,camera)
 await rig.prime(renderer,camera)
 render()
 const state=()=>({time,held,rig:rig.weight,actor:current.id,action:driver.name,f:driver.t*24,pos:driver.position.toArray(),
   yaw:driver.yaw,clips:Object.keys(driver.clips),camera:camera.position.toArray(),scale,render:{...renderer.info.render},...cfg.state?.()})
 globalThis.sky={...cfg,rig,inspect,scene,arena,model,field:true,renderer,camera,driver,sound,action,advance,render,reset,keys,
  state,settings,direct,turn,change,frame,auto(v){auto=!!v},pause(v){hostPause=!!v;clear();audio()},
  sync(){frame(0,true);render()},atTime(t){time=t},rigTime(t){dtRig=t}}
 $('loading').classList.add('done')
 setTimeout(()=>$('loading').style.display='none',490)
 connect(globalThis.sky)
 board.focus({preventScroll:true});requestAnimationFrame(loop)
}

