'use strict'
;(()=>{
 const $=id=>document.getElementById(id), query=new URL(location.href).searchParams
 const {items,block:recipe,catalog}=window.MOTION_DATA
 const embedded=parent!==window||query.get('embed')==='1'
 const takes=new Map(items.map(t=>[t.id,t]))
 const controls=Object.fromEntries(recipe.controls.map(c=>[c.id,c]))
 if(!embedded){
  controls.take.options=items.map(t=>({value:t.id,label:t.label,group:t.group,image:t.thumbnail}))
  controls.frame.max=Math.max(...items.map(t=>t.frames-1))
 }
 const defaults=Object.fromEntries(recipe.controls.map(c=>[c.id,c.default]))
 const views=controls.view.options.map(o=>o.value)
 const item=()=>takes.get(state.take)
 const boot=()=>query.get('take')
 const start=takes.get(boot())||takes.get(defaults.take)
 const directFrame=query.has('frame')?Number(query.get('frame')):null
 const validFrame=directFrame!==null&&Number.isInteger(directFrame)&&directFrame>=0
 const state={...defaults,take:start.id,
   angle:start.angles===2&&['first','second','both'].includes(query.get('angle'))?query.get('angle'):start.initial,
   frame:validFrame?Math.min(start.frames-1,directFrame):start.start,
   view:views.includes(query.get('view'))?query.get('view'):defaults.view,
   paused:query.has('play')?query.get('play')==='0':validFrame||matchMedia('(prefers-reduced-motion: reduce)').matches,
   bones:query.get('bones')==='1',
   speed:controls.speed.options.some(o=>o.value===query.get('rate'))?query.get('rate'):'1'}
 if(!start.actor&&state.view==='play')state.view='split'
 const block=window.__block=patchBlock({...recipe,onSet:set,onPreset:preset,onVisible:visibility,onTrigger:trigger})
 const screen=$('screen'),sheet=$('sheet')
 let iframe=null,mode='',lastDemo='split',handshake=false,ready=false,waiting='',loading=false
 let playOnReady=false,actor='',posted='',shown=block.visible,gen=0
 let seek=null,timer=0,abort=null
 const onStage=()=>shown&&!document.hidden&&!sheet.open
 const chan=()=>mode==='play'?'motion-arena':'motion-inspector'
 const send=data=>iframe?.contentWindow?.postMessage({channel:chan(),...data},location.origin)
 const apply=(id,value)=>send({type:'set',id,value})
 function visibility(visible){
   shown=visible
   send({type:'visible',visible:onStage()})
 }
 function clearFocus(){if(mode==='play')send({type:'focus'})}
 function setLabel(id,label){
   const a=$(id)
   if(a.textContent!==label)a.textContent=label
 }
 function shelf(){
   if(embedded)return
   setLabel('current',item().name+' · '+(mode==='play'?item().zone:item().move)+(item().actor?'':' · 스터디 전용'))
   $('demo').hidden=mode!=='play'
   const button=$('switch')
   button.hidden=!item().actor
   $('download').classList.toggle('main',!item().actor)
   button.querySelector('use').setAttribute('href',mode==='play'?'#split':'#game')
   const label=mode==='play'?'비교 화면':'플레이 · '+item().name
   if(button.lastElementChild.textContent!==label)button.lastElementChild.textContent=label
 }
 function reflect(){
   const next=JSON.stringify(state)
   if(next===posted)return
   posted=next
   shelf()
   block.state({...state})
 }
 function wait(x,line){
   if(!ready)block.progress(Math.min(.995,.016+.975*x),line)
   if(!loading)return
   $('pending').hidden=false
   $('preview').src=item().thumbnail
   $('bar').firstElementChild.style.transform='scaleX('+Math.max(.018,x)+')'
   setLabel('status',line)
   setLabel('percent',item().label+'   ·   '+Math.round(100*x)+'%')
 }
 function fail(message){
   clearTimeout(timer);loading=false
   $('pending').hidden=true;$('error').hidden=false
   setLabel('errorText',message||'캐릭터를 불러오지 못했습니다. 다시 시도해 주세요.')
 }
 function done(){
   clearTimeout(timer)
   loading=false;$('pending').hidden=true;$('error').hidden=true
   reflect()
   if(!ready){ready=true;block.ready()}
 }
 function watch(){
   clearTimeout(timer)
   timer=setTimeout(()=>{if(loading)fail('The file stopped loading. Try again with a stable connection and WebGL 2 enabled.')},54000)
 }
 function chooseArena(){
   if(!handshake){playOnReady=true;return}
   state.paused=false
   send({type:'perform',id:item().command})
   apply('bones',state.bones)
   clearFocus()
 }
 function trigger(id){
   if(id==='replay'){
    state.paused=false
    if(mode==='play')chooseArena()
    else if(handshake)send({type:'trigger',id:'replay'})
   }
   if(id==='reset'){
    if(mode==='play'){state.bones=false;state.paused=false}
    if(handshake)send({type:'trigger',id:'reset'})
   }
   reflect()
 }
 function angleIndex(){return state.angle==='first'?0:state.angle==='second'?1:'both'}
 function preset(_id,values){
   if(!takes.has(values.take))return
   const was=mode
   Object.assign(state,values)
   posted=''
   if(state.view==='play'||was==='play'||!handshake){
     lastDemo='split'
     renderMode(state.view)
     return
   }
   waiting=state.take
   loading=true
   watch()
   wait(.02,'Loading motion')
   seek=state.paused?state.frame:null
   apply('take',state.take)
   apply('angle',angleIndex())
   apply('view',state.view)
   apply('bones',state.bones)
   apply('speed',Number(state.speed))
   apply('frame',state.frame)
   apply('paused',state.paused)
   reflect()
 }
 function set(id,value){
   if(!controls[id])return
   if(id==='take'){
     if(!takes.has(value)||value===state.take)return
     state.take=value;state.angle=item().initial;state.frame=item().start
     if(mode==='play'){
      if(!item().actor){state.view=lastDemo;renderMode(lastDemo);return}
      if(actor===item().actor&&handshake){chooseArena();reflect();return}
      renderMode('play');return
     }
     if(!handshake){renderMode(state.view);return}
     waiting=value;loading=true;watch()
     wait(.02,'Loading motion')
     seek=null
     apply('take',value)
     apply('angle',angleIndex())
     apply('view',state.view)
     apply('bones',state.bones)
     apply('frame',state.frame)
     apply('paused',state.paused)
   }else if(id==='view'){
     if(!views.includes(value)||value===state.view)return
     if(value==='play'&&!item().actor){
       // A studio performance has no locomotion controller.
       state.view='solo';state.paused=false;seek=null;posted=''
       if(handshake){apply('view','solo');send({type:'trigger',id:'replay'});apply('paused',false)}
       reflect()
       return
     }
     const previous=state.view;state.view=value
     if(value==='play'||mode==='play'){
      if(value==='play'){lastDemo=previous;state.paused=false}
      renderMode(value);return
     }
     if(handshake)apply('view',value)
   }else if(id==='frame'){
     if(!Number.isFinite(value))return
     state.frame=Math.min(item().frames-1,Math.max(0,Math.round(value)))
     state.paused=true
     if(mode==='play'){state.view=lastDemo;renderMode(lastDemo);return}
     seek=state.frame
     if(handshake)apply('frame',state.frame)
   }else if(id==='angle'){
     if(!['first','second','both'].includes(value))return
     state.angle=item().angles===2?value:'first'
     posted=''
     if(mode==='play'){state.view=lastDemo;renderMode(lastDemo);return}
     if(handshake)apply('angle',angleIndex())
   }else if(id==='speed'){
     if(!controls.speed.options.some(o=>o.value===value))return
     state.speed=value
     if(mode!=='play'&&handshake)apply('speed',Number(value))
   }else if(id==='paused'||id==='bones'){
     state[id]=!!value
     if(id==='paused'&&!value)seek=null
     if(handshake)apply(id,state[id])
   }
   reflect()
 }
 function renderMode(view){
   const current=++gen
   mode=view==='play'?'play':'inspect'
   actor=mode==='play'?item().actor:''
   handshake=false;waiting=mode==='play'?'':state.take
   seek=null;playOnReady=mode==='play'&&!state.paused
   loading=true
   $('error').hidden=true
   wait(.015,mode==='play'?item().zone+' 여는 중':'모션 불러오는 중')
   reflect();watch()
   if(iframe){send({type:'visible',visible:false});iframe.remove()}
   const el=iframe=document.createElement('iframe')
   el.allow='autoplay; fullscreen'
   el.title=mode==='play'?'플레이 가능한 아레나':'영상과 리그 동기화 화면'
   el.addEventListener('load',()=>{
    if(current!==gen)return
    if(embedded&&mode==='play'){
      const doc=el.contentDocument
      if(doc){
       const style=doc.createElement('style')
       style.textContent='#hud header{display:none!important}#hud{background:none}#clock{top:14px!important}'
       doc.head.append(style)
      }
    }
    send({type:'hello'})
   })
   const lens=new URLSearchParams({take:state.take,mode:state.view,view:angleIndex(),
       play:state.paused?'0':'1',rate:state.speed,frame:String(state.frame)})
   // Patch serves each HTML response as a top-level block. Mount our two
   // bundled views as local documents within this one block instead.
   const path=mode==='play'?'arena/'+actor+'.html':'inspector/'+(embedded?'block':'index')+'.html'
   const base=new URL(path,document.baseURI)
   if(mode!=='play')base.search=lens.toString()
   const head='<head><base href="'+base.href.replaceAll('&','&amp;').replaceAll('"','&quot;')+'">'
   el.srcdoc=window.MOTION_PAGES[path].replace('<head>',head)
   screen.replaceChildren(el)
 }
 function sync(values){
  if(mode==='play'){
   if(values.actor&&values.actor!==actor){
    const first=items.find(t=>t.actor===values.actor)
    if(!first)return
    state.take=first.id;actor=first.actor;state.angle=first.initial;state.frame=first.start
   }
   state.bones=!!values.bones;state.paused=!!values.paused
  }else{
   if(!takes.has(values.take))return
   if(waiting&&waiting!==values.take)return
   if(waiting&&waiting===values.take){waiting='';done()}
   if(seek!==null&&values.paused&&values.frame!==seek)return
   if(values.frame===seek)seek=null
   state.take=values.take
   state.angle=['first','second','both'][values.angle]||'first'
   state.frame=values.frame
   if(views.includes(values.view))state.view=values.view
   state.speed=String(values.speed);state.bones=!!values.bones
   if(onStage())state.paused=!!values.paused
  }
  reflect()
 }
 window.addEventListener('message',e=>{
   if(!iframe||e.source!==iframe.contentWindow||e.origin!==location.origin||e.data?.channel!==chan())return
   const msg=e.data
   if(msg.type==='error')return fail(msg.message)
   if(msg.type==='progress'){
     if(loading){watch();wait(Math.max(0,Math.min(1,msg.value)),msg.label||'Loading')}
     return
   }
   if(msg.type==='ready'&&!handshake){
     handshake=true
     const incoming=msg.values
     if(mode==='play'){
      if(playOnReady)chooseArena()
      if(state.bones)apply('bones',true)
      if(state.paused)apply('paused',true)
      clearFocus()
     }else{
      if(item().angles===2&&(['first','second','both'][incoming.angle]!==state.angle))apply('angle',angleIndex())
      if(state.view!==incoming.view)apply('view',state.view)
      if(state.bones!==incoming.bones)apply('bones',state.bones)
      if(Number(state.speed)!==incoming.speed)apply('speed',+state.speed)
      if(state.paused&&state.frame!==incoming.frame)apply('frame',state.frame)
      if(state.paused!==incoming.paused)apply('paused',state.paused)
     }
     send({type:'visible',visible:onStage()})
     waiting='';done();return
   }
   if((msg.type==='state'||msg.type==='ready')&&handshake&&msg.values)sync(msg.values)
 })
 document.addEventListener('visibilitychange',()=>visibility(shown))
 $('again').onclick=()=>renderMode(state.view)
 $('switch').onclick=()=>set('view',mode==='play'?lastDemo:'play')
 $('demo').onclick=()=>trigger('replay')


 async function studyBlob(id,signal){
   const res=await fetch('performances.json',{signal})
   if(!res.ok)throw Error('스터디 목록을 불러오지 못했습니다')
   const clip=(await res.json()).find(c=>c.id===id)
   const read=async (key,n)=>{
     if(!key.startsWith('assets/')||key.includes('..'))throw Error('잘못된 파일')
     const r=await fetch('inspector/'+key,{signal})
     if(!r.ok)throw Error('에셋을 불러올 수 없습니다')
     const data=n?await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():await r.arrayBuffer()
     if(n&&data.byteLength!==n)throw Error('파일이 불완전합니다')
     return new Uint8Array(data)
   }
   const parts=await MotionFile.unpack(clip,read,line=>{signal.throwIfAborted();setLabel('outcome',line)},()=>new Promise(resolve=>setTimeout(resolve,0)))
   return new Blob(parts,{type:'model/gltf-binary'})
 }
 const names={matched:'매칭 테이크 · GLB',hero:'게임 리그 · GLB',gaits:'모션 메타데이터',anchors:'접지 마커',silk:'스카프 모션',guide:'스카프 가이드',signature:'시그니처 동작'}
 function showSheet(files){
   const {actor:character,name,id,move}=item()
   setLabel('heading',files?name+'  /  '+move:'사용법')
   $('method').hidden=files
   $('files').hidden=!files
   if(files){
     const data=catalog[character]||{}
     const description=!character?'이 모션 스터디는 클립 하나로 구성되며 아레나 컨트롤러가 없습니다.':
      data.signature?'게임 리그에 이동 동작이 들어 있고, 스터디 동작 두 개는 아레나 코드가 따로 읽는 파일에서 불러옵니다.':
      data.silk?'게임 리그에 몸 동작이 들어 있고, 흔들리는 스카프는 아레나의 가이드와 모션 파일이 따로 필요합니다.':
      ['Widow','Nocturne'].includes(character)?'게임 리그에 시그니처 동작이 들어 있고, 이동할 때 다리는 아레나가 절차적으로 움직입니다.':
      '게임 리그에 캐릭터의 전체 애니메이션이 들어 있습니다. 메타데이터로 타이밍과 전환을 엔진에서 재현하세요.'
     setLabel('explanation','매칭 테이크에는 비교 화면에서 보이는 애니메이션이 들어 있습니다. '+description)
     setLabel('outcome','')
     setLabel('notes','용량은 압축 전송 기준입니다. GLB에는 메시와 스킨, 재질, 애니메이션이 함께 들어 있습니다. 절차적 털과 이펙트, 배경 소품은 코드에서 따로 실행됩니다.')
     $('options').replaceChildren(...Object.entries({matched:{type:'glb'},...data}).map(([k,file])=>{
        const b=document.createElement('button'),sz=document.createElement('span')
        const ext=file.type==='bytes'?'bin':file.type
        const saveAs=k==='matched'?id+'-study.glb':character+(k==='hero'?'':'-'+k)+'.'+ext
        b.textContent=names[k]
        sz.textContent=k==='matched'?'클립 1개':file.size>=1e6?(file.size/1e6).toFixed(1)+' MB':Math.ceil(file.size/1e3)+' KB'
        b.append(sz)
        b.onclick=async()=>{
          for(const b of $('options').children)b.disabled=true
          const active=abort=new AbortController()
          try{
            setLabel('outcome',saveAs+' 준비 중…')
            let blob
            if(k==='matched')blob=await studyBlob(id,active.signal)
            else{
            const r=await fetch('arena/'+file.url,{signal:active.signal})
            if(!r.ok||!r.body||!window.DecompressionStream)throw Error('지원하지 않는 전송 방식')
            const stream=r.body.pipeThrough(new DecompressionStream('gzip'))
            const response=new Response(stream)
            if(k==='hero'&&['Sirocco','Votive'].includes(character)){
              const data=new Uint8Array(await response.arrayBuffer())
              blob=new Blob(MotionFile.prepareGame(data,character),{type:'model/gltf-binary'})
            }else blob=await response.blob()
            }
            if(active.signal.aborted)return
            const a=document.createElement('a')
            a.href=URL.createObjectURL(blob);a.download=saveAs
            sheet.append(a);a.click();a.remove()
            setTimeout(()=>URL.revokeObjectURL(a.href),60000)
            setLabel('outcome',saveAs+' 준비 완료. 다운로드 폴더를 확인하세요.')
          }catch(e){
            if(!active.signal.aborted)setLabel('outcome','다운로드에 실패했습니다. 연결을 확인하거나 원본 소스 패키지를 사용하세요.')
          }finally{if(abort===active)for(const b of $('options').children)b.disabled=false}
        }
        return b
     }))
   }
   sheet.showModal()
   sheet.scrollTop=0
   visibility(shown)
 }
 sheet.addEventListener('close',()=>{abort?.abort();visibility(shown);clearFocus()})
 sheet.addEventListener('click',e=>{
   const rect=sheet.getBoundingClientRect()
   if(e.target===sheet&&(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom))sheet.close()
 })
 if(!embedded){
   document.body.classList.add('direct')
   $('shelf').hidden=false
   $('story').onclick=()=>showSheet(false)
   $('download').onclick=()=>showSheet(true)
 }
 if(location.protocol==='file:')fail('This edition streams the rigs. Open it over HTTP or use the standalone offline player.')
 else renderMode(state.view)
})()

