'use strict'
;(() => {
 const $=id=>document.getElementById(id), all=selector=>[...document.querySelectorAll(selector)]
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
 const modal=$('guide'),body=document.body
 const manifest=window.MotionReel
 const clips=manifest?.clips
 const workspace=$('workspace'),shader=$('renderContent')
 const refCanvas=$('referenceCanvas'),ref=refCanvas.getContext('2d')
 const rail=$('rail'),seek=$('seek'),entry=$('frame'),progress=$('progress')
 const probe=$('probe'),probeLabel=$('probeLabel')
 const domVideo=document.querySelector('video')
 const isNarrow=matchMedia('(max-width:730px),(max-aspect-ratio:9/10)')
 const defaultPose=()=>({yaw:0,pitch:0,x:0,y:0,zoom:1})
 const fixedReference=Object.freeze(defaultPose())
 const pad=(i,n=3)=>String(i).padStart(n,'0')
 const pressed=(b,on)=>b.setAttribute('aria-pressed',String(on))
 const svg=(name)=>{const e=document.createElementNS('http://www.w3.org/2000/svg','svg')
   const u=document.createElementNS(e.namespaceURI,'use');u.setAttribute('href','#ico-'+name);e.append(u);return e}
 const make=(tag,cls,word)=>{const e=document.createElement(tag);e.className=cls;if(word)e.textContent=word;return e}
 let stage,video=domVideo,token=0,index=-1,clip=null,views=[],camera={},crop=[],frame=0,n=1,playing=false,loading=true
 let looping=true,from=0,to=0,rate=1,activeView=0,orbit=defaultPose(),turning=false,mode='split',wipe=.5,drag=null
 let dirty=true,lastTime=0,tabResume=false,videoResume=false,pendingSeek=false,frameHandle=null
 let renderWidth=1,renderHeight=1,boxLeft=0,boxTop=0,poseName='matched',visibleCrop=[],fullWidth=false
 let pair=null,stacked=false,difference=false,cancelLoad=null,presentedFrame=-1
 const touches=new Map()
 let pinch=null
 let budgetStart=0,samples=0,lag=0,tier=0,stillSince=0
 let markers=[]
 let scoreStatus=''
 const panelWidth=()=>renderWidth/(pair&&!stacked?2:1)
 const panelHeight=()=>renderHeight/(stacked?2:1)
 const two=()=>mode==='ghost'||mode==='wipe'
 function takeIndex(key){
   if(!key)return -1
   const slug=s=>String(s||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
   const id=slug(key)
   if(!id)return -1
   // IDs are stable even when a performer or an action has several takes.
   for(const from of [c=>c.id,c=>c.name,c=>c.name+' '+c.action,c=>c.action]){
     const i=clips.findIndex(c=>slug(from(c))===id)
     if(i!==-1)return i
   }
   return -1
 }
 function openLink(){
   const raw=location.hash.slice(1),split=raw.indexOf('?')
   let key=split<0?raw:raw.slice(0,split)
   try{key=decodeURIComponent(key)}catch{key=''}
   const params=new URLSearchParams(new URL(document.baseURI).search)
   if(split>=0)for(const [k,v] of new URLSearchParams(raw.slice(split+1)))params.set(k,v)
   const alias=takeIndex(key),query=takeIndex(params.get('take'))
   const target=alias>=0?alias:query>=0?query:Math.max(0,takeIndex(manifest.selected))
   const explicit=params.get('play')??params.get('autoplay')
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
   const play=explicit!==null?/^(1|true|yes|on)$/i.test(explicit):
     !params.has('frame')&&!reduced&&(alias>=0||manifest.autoplay)
   closeList()
   return load(target,{params,play})
 }
 function toolboxShare(take){
   const url=new URL('../',document.baseURI)
   const link=new URLSearchParams({take,frame:String(frame),angle:pair?'both':activeView===1?'second':'first'})
   if(mode!=='split')link.set('view',difference?'difference':mode)
   if(rate!==1)link.set('rate',rate)
   if(stage.skeleton)link.set('bones','1')
   url.search=link.toString()
   return url.href
 }
 function frameLink(){
   if(window.parent!==window)return toolboxShare(clip.id)
   const link=new URL(document.baseURI)
   link.search=''
   const params=new URLSearchParams({frame:String(frame),play:'0'})
   if(views.length>1)params.set('view',pair?'both':activeView)
   if(mode!=='split'||manifest.mode!=='split')params.set('mode',difference?'difference':mode)
   if(rate!==1)params.set('rate',rate)
   link.hash=encodeURIComponent(clip.id)+'?'+params
   return link.href
 }
 let linkTimer
 async function copyFrameLink(){
   if(loading)return
   const url=frameLink(),notice=$('linkNotice'),input=$('linkValue'),label=$('linkLabel')
   clearTimeout(linkTimer)
   input.hidden=true
   try{
     await navigator.clipboard.writeText(url)
     label.textContent=(location.protocol==='file:'?'로컬 링크 복사됨':'링크 복사됨')+' · 프레임 '+pad(frame)
     notice.hidden=false
     linkTimer=setTimeout(()=>{notice.hidden=true},2250)
   }catch{
     label.textContent='이 프레임 링크 복사'
     input.value=url
     notice.hidden=input.hidden=false
     input.focus();input.select()
   }
 }
 function showProgress(label,error=false){
   progress.hidden=false
   progress.classList.toggle('error',error)
   progress.querySelector('.loader').hidden=error
   $('progressText').textContent=label
 }
 function failed(error){
   console.error(error)
   loading=true
   pause()
   showProgress(error?.message||String(error),true)
 }
 function formatCount(i,number){return pad(i+1,2)+' / '+pad(number,2)}
 function title(c){return [c.name,c.action].filter(Boolean).join(' · ')}
 const search=$('takeSearch')
 const normalize=value=>String(value||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[-_.·]+/g,' ')
 let takeFilter=''
 function filterTakes(source=takeFilter){
   takeFilter=source
   const list=$('takeList'),terms=normalize(search.value).trim().split(/\s+/)
   const hits=clips.map((c,i)=>{
     const label=normalize([title(c),c.id,c.source,pad(i+1,2)].join(' '))
     return terms.every(term=>label.includes(term))
   })
   for(const button of $('takeFilters').children){
     const s=button.dataset.source
     pressed(button,s===source)
     button.querySelector('.mono').textContent=hits.filter((hit,i)=>hit&&(!s||s===clips[i].source)).length
   }
   for(const [i,b] of Array.from(list.children).entries())b.hidden=!hits[i]||!!source&&clips[i].source!==source
   $('noMatches').hidden=!!list.querySelector('button:not([hidden])')
   list.scrollTop=0
 }
 function refreshTakeList(){
   const list=$('takeList')
   search.oninput=()=>filterTakes()
   const sources=[...new Set(clips.map(c=>c.source).filter(Boolean))]
   for(const source of ['',...(sources.length>1?sources:[])]){
     const button=make('button','',source||'전체')
     button.type='button'
     button.dataset.source=source
     button.append(make('span','mono',String(clips.filter(c=>!source||c.source===source).length)))
     button.onclick=()=>filterTakes(source)
     $('takeFilters').append(button)
   }
   for(const [i,c] of clips.entries()){
     const row=make('button','take')
     row.type='button'
     const p=make(c.thumbnail?'img':'div','thumb mono',c.thumbnail?null:pad(i+1,2))
     if(c.thumbnail){p.src=c.thumbnail;p.alt=''}
     const desc=make('span','desc')
     const cameras=c.views?.length||1
     desc.append(make('strong','',title(c)),
       make('small','',[c.source,cameras>1?cameras+'개 시점':'1개 시점'].filter(Boolean).join('  ·  ')))
     row.append(p,desc,make('span','number mono',pad(i+1,2)),svg('check'))
     row.onclick=()=>{closeList();load(i)}
     list.append(row)
   }
   if(clips.length<=1){
     $('nextTake').hidden=$('prevTake').hidden=$('indexCount').hidden=true
     $('picker').querySelector('svg').style.display='none'
     $('picker').style.pointerEvents='none'
     $('picker').tabIndex=-1
   }
 }
 function closeList(){
   const focused=$('takes').contains(document.activeElement)
   $('picker').setAttribute('aria-expanded','false')
   $('takes').hidden=true
   if(focused)$('picker').focus({preventScroll:true})
 }
 function toggleList(){
   if(clips.length<2)return
   if(!$('takes').hidden)return closeList()
   $('takes').hidden=false
   $('picker').setAttribute('aria-expanded','true')
   search.value=''
   filterTakes('')
   $('takeList').children[index]?.scrollIntoView({block:'nearest'})
 }
 function openVideo(src){
   const old=video
   const next=document.createElement('video')
   next.preload='auto'
   next.playsInline=true;next.muted=true;next.disablePictureInPicture=true
   old.replaceWith(next)
   old.removeAttribute('src');old.load()
   video=next
   next.onended=()=>{
     if(next!==video||!playing)return
     if(looping){
       goTo(from)
       next.play().catch(e=>{if(next===video&&playing&&e.name!=='AbortError')failed(e)})
     }else{pause(false);goTo(to)}
   }
   next.onseeked=()=>{
     if(next!==video)return
     pendingSeek=false
     dirty=true
     if(!playing&&!loading)render()
   }
   return new Promise((resolve,reject)=>{
     next.onloadeddata=()=>resolve(next)
     next.onerror=()=>{
       const error=Error('원본 영상을 열지 못했습니다. 이 페이지 옆에 assets 폴더를 두고 MP4를 지원하는 브라우저를 사용하세요.')
       if(next===video&&!loading)failed(error)
       reject(error)
     }
     next.onabort=()=>reject(new Error('원본이 바뀌었습니다.'))
     next.src=src
     next.load()
   })
 }
 function firstFrame(media){
   if(!media.seeking)return Promise.resolve()
   return new Promise(resolve=>{
     const events=['seeked','error','abort','emptied']
     const done=()=>{for(const event of events)media.removeEventListener(event,done);resolve()}
     for(const event of events)media.addEventListener(event,done)
   })
 }
 async function load(i,route=null){
   const ticket=++token
   // A video removed before it starts fetching need not emit an abort
   // event. Resolve superseded opens explicitly for rapid take changes.
   cancelLoad?.()
   const superseded=new Promise(resolve=>{cancelLoad=()=>resolve(null)})
   const resume=route?route.play:playing
   const params=route?.params
   pause(false)
   $('share').disabled=true
   $('linkNotice').hidden=true
   loading=true
   budgetStart=samples=lag=tier=stillSince=0
   stage.resolution=1
   touches.clear()
   drag=pinch=null
   workspace.classList.remove('drag')
   if(turning)turn(false)
   presentedFrame=-1
   scoreStatus=''
   $('scores').hidden=true
   index=(i%clips.length+clips.length)%clips.length
   clip=clips[index]
   const median=clip.scoreMode==='median'
   $('scoreMode').textContent=median?'중앙 윤곽 오차':'평균 윤곽 오차'
   $('scoreDefinition').textContent=median
     ?'이 렌더는 양방향 최근접 경계 거리의 중앙값을 원본 픽셀 단위로 사용합니다.'
     :'윤곽 오차는 양방향 최근접 경계 거리의 평균을 원본 픽셀 단위로 나타냅니다.'
   $('cameraHint').hidden=false
   if(!route){
     // Keep the active take easy to bookmark without filling Back history.
     try{history.replaceState(null,'','#'+encodeURIComponent(clip.id))}catch{}
   }
   showProgress(clip.name+' 여는 중…')
   $('currentTake').textContent=title(clip)
   $('currentTake').title=title(clip)
   $('indexCount').textContent=formatCount(index,clips.length)
   document.title=title(clip)+' — 모션 랩'
   for(const [j,b] of Array.from($('takeList').children).entries()){
     pressed(b,j===index)
   }
   try{
     const result=await Promise.race([Promise.all([openVideo(clip.video),stage.open(clip)]),superseded])
     if(!result||ticket!==token)return
     const [media,info]=result
     const count=Math.round((media.duration-clip.videoStart)*clip.fps)
     n=Math.max(1, Math.min(clip.frames??count,count))
     markers=(clip.markers||[]).map(m=>typeof m==='number'?{frame:m}:m)
       .filter(m=>m.frame>=0&&m.frame<n).sort((a,b)=>a.frame-b.frame)
     probe.hidden=true
     $('lastFrame').textContent='/ '+pad(n-1)
     entry.max=seek.max=n-1
     entry.style.width=(Math.max(3,String(n-1).length)+2.5)+'ch'
     $('srcLabel').textContent=clip.source||'원본 영상'
     $('srcMeta').textContent=Number(clip.fps.toFixed(3))+' fps'
     $('modelMeta').textContent=info.bones?info.bones+'개 본':(clip.static?'바인드 포즈':'GLB')
     $('material').value=stage.shading
     $('wind').hidden=$('windGuide').hidden=!stage.effect
     const fire=clip.effect==='pyre'
     const effectName=fire?'불꽃 숨결':'바람과 먼지'
     $('wind').title=effectName+' (W)'
     $('wind').setAttribute('aria-label',effectName)
     $('wind').replaceChildren(svg(fire?'fire':'wind'))
     $('windGuide').textContent='W를 누르면 '+(fire?'시로코의 불꽃 숨결이 켜지고 꺼집니다.':'크레센트의 바람과 먼지가 켜지고 꺼집니다.')+' 2D 점수는 몸 실루엣만 측정합니다.'
     pressed($('wind'),stage.wind)
     $('fur').hidden=$('coatGuide').hidden=!stage.coat
     refreshCoat()
     $('bones').disabled=!info.bones
     if(!info.bones){stage.skeleton=false;pressed($('bones'),false)}
     views=clip.views||[{}]
     const menu=$('angles')
     menu.replaceChildren()
     menu.hidden=views.length<2
     const ratios=views.map(v=>{
       const r=v.crop||clip.crop||[0,0,video.videoWidth,video.videoHeight]
       return r[2]/r[3]
     })
     const dual=views.length===2&&Math.abs(ratios[0]-ratios[1])<.0005
     const choices=dual?[...views,{label:'둘 다'}]:views
     choices.forEach((v,i)=>{
       const button=make('button','',v.label||'View '+(i+1))
       button.onclick=()=>selectView(i)
       menu.append(button)
     })
     from=0;to=n-1
     const requested=params?.has('frame')?Number(params.get('frame')):resume?0:Number(clip.start)
     frame=clamp(Math.round(Number.isFinite(requested)?requested:0),0,n-1)
     const requestedRate=Number(params?.get('rate'))
     setRate(route?([.25,.5,1].includes(requestedRate)?requestedRate:1):rate)
     loading=false
     const view=params?.get('view')??clip.view
     selectView(view==='both'&&dual?views.length:Math.trunc(Number(view)||0))
     setMode(route?params.get('mode')||manifest.mode||'split':difference?'difference':mode)
     goTo(frame)
     await Promise.race([firstFrame(media),superseded])
     if(ticket!==token||media.error)return
     if(dirty)render()
     $('share').disabled=false
     if(resume)play()
   }catch(e){if(ticket===token)failed(e)}
   finally{if(ticket===token)cancelLoad=null}
 }
 function viewDetails(v){
   const crop=v.crop||clip.crop||[0,0,video.videoWidth,video.videoHeight]
   const [x,y,w,h]=crop
   if(x+w>video.videoWidth+1||y+h>video.videoHeight+1)throw Error('선택한 영역이 원본 프레임을 벗어났습니다.')
   return {crop,camera:{...clip.camera,...v.camera}}
 }
 function selectView(i){
   activeView=clamp(i,0,$('angles').children.length-1)
   pair=activeView===views.length?views.map(viewDetails):null
   stacked=!!pair&&Math.abs(pair[0].crop[1]-pair[1].crop[1])>Math.abs(pair[0].crop[0]-pair[1].crop[0])
   const v=views[activeView]||views[0]
   const data=viewDetails(v)
   if(!pair&&clip.overrun?.[activeView]){
     // In the sword studies each original calibration has a 960-pixel
     // aperture. The weapon can enter the neighbouring half of the plate.
     const [x,y,w,h]=data.crop,extra=clip.overrun[activeView]
     const dir=activeView===0?1:-1
     data.crop=[x-(dir<0?extra:0),y,w+extra,h]
     data.camera.frustumX=-dir*.5*extra/(w+extra)
   }
   const [,,w,h]=data.crop
   crop=stacked?[0,0,w,h*2]:pair?[0,0,w*2,h]:data.crop
   camera=data.camera
   body.dataset.paired=String(!!pair)
   body.dataset.overrun=String(!!clip.overrun)
   body.dataset.stacked=String(stacked)
   $('wipeSecond').hidden=!pair||stacked
   const gallery=['#2a3446 0%','#2b3647 40%','#2e394a 50%','#344152 60%','#49576c 70%','#758299 80%','#9fa9b9 90%','#bbbfcb 100%']
   const bg=v.background||clip.background||(clip.light?.preset==='gallery'?gallery:'#d9d9da')
   shader.style.background=Array.isArray(bg)?'linear-gradient(180deg,'+bg.join(',')+')':bg
   shader.style.setProperty('--backdrop',shader.style.background)
   for(const [j,b]of Array.from($('angles').children).entries())pressed(b,j===activeView)
   resetCamera()
   layout()
 }
 function layout(){
   if(loading)return
   const pane=$('modelPane')
   const w=pane.clientWidth,h=pane.clientHeight
   if(!w||!h)return
   const focus=pair||clip.overrun?1:window.reviewFocus(clip,views[activeView]?.focus||clip.focus||1)
   const ratio=mode==='split'?clamp(w*crop[3]/(h*crop[2]),focus,1):1
   $('framing').hidden=ratio>=.999
   const used=fullWidth?1:ratio
   visibleCrop=[crop[0]+crop[2]*(1-used)*.5,crop[1],crop[2]*used,crop[3]]
   const aspect=visibleCrop[2]/visibleCrop[3]
   renderWidth=Math.min(w,h*aspect);renderHeight=renderWidth/aspect
   for(const id of ['videoFrame','modelFrame']){
     const f=$(id)
     Object.assign(f.style,{width:renderWidth+'px',height:renderHeight+'px',
       left:((f.parentElement.clientWidth-renderWidth)*.5)+'px',top:window.reviewTop(clip,mode,f.parentElement.clientHeight-renderHeight)+'px'})
   }
   boxLeft=(w-renderWidth)/2;boxTop=window.reviewTop(clip,mode,h-renderHeight)
   stage.size(renderWidth,renderHeight)
   if(refCanvas.width!==stage.canvas.width||refCanvas.height!==stage.canvas.height){
     refCanvas.width=stage.canvas.width
     refCanvas.height=stage.canvas.height
   }
   setWipe(wipe)
   drawTicks()
   dirty=true
 }
 function drawTicks(){
   const cvs=$('ticks'),ctx=cvs.getContext('2d')
   const w=rail.clientWidth,h=rail.clientHeight,r=Math.min(3,devicePixelRatio)
   cvs.width=Math.round(w*r);cvs.height=Math.round(h*r)
   ctx.setTransform(r,0,0,r,0,0)
   ctx.font='11px Plex, monospace'
   ctx.textBaseline='middle'
   const last=Math.max(1,n-1),step=[1,2,4,5,10,12,15,20,24,30,40,50,60,80,100,120,240,500,1000].find(t=>w*t/last>54) || Math.ceil(last*54/w)
   const showEvery=Math.max(1,Math.ceil(3*last/w))
   ctx.lineWidth=1
   for(let i=0;i<=last;i++){
     const x=Math.round((i/last)*w)+.5
     const major=i%step===0||i===last
     if(!major&&i%showEvery)continue
     ctx.strokeStyle=major?'#747983':'#42454e'
     ctx.beginPath();ctx.moveTo(x,h-20);ctx.lineTo(x,h-(major?31:25));ctx.stroke()
     if(major&&(i===last||w-x>=38||!i)){
       ctx.fillStyle='#a6abb3'
       ctx.textAlign=i===last?'right':!i?'left':'center'
       ctx.fillText(i,Math.min(w,x),Math.max(6,(h-31)*.45))
     }
   }
   for(const {frame:f} of markers){
     ctx.save();ctx.translate(w*f/last,h-26);ctx.rotate(Math.PI/4);ctx.fillStyle='#eda977'
     ctx.fillRect(-3.2,-3.2,6.4,6.4);ctx.restore()
   }
 }
 function hoverFrame(e){
   if(loading||e.pointerType==='touch')return
   const bounds=rail.getBoundingClientRect()
   const f=Math.round(clamp((e.clientX-bounds.left)/bounds.width,0,1)*(n-1))
   const x=bounds.width*f/Math.max(1,n-1)
   const tag=markers.find(m=>m.frame===f)
   probe.hidden=false
   probe.dataset.marker=String(!!tag)
   probe.style.left=x+'px'
   probeLabel.textContent=[tag?.label,pad(f),(f/clip.fps).toFixed(3)+' s'].filter(Boolean).join(' · ')
   const w=probeLabel.offsetWidth
   probeLabel.style.left=clamp(-w*.5,-x,bounds.width-x-w)+'px'
 }
 function jumpMarker(forward){
   if(!markers.length)return
   const choices=forward?markers:[...markers].reverse()
   const dst=choices.find(m=>forward?m.frame>frame:m.frame<frame)||choices[0]
   step(dst.frame)
 }
 function setWipe(n){
   wipe=clamp(n,.002,.998)
   $('modelFrame').style.setProperty('--wipe',wipe*100+'%')
   for(const [i,id] of ['wipeHandle','wipeSecond'].entries())
     Object.assign($(id).style,{left:(boxLeft+(i+wipe)*panelWidth())+'px',top:boxTop+'px',height:renderHeight+'px'})
   $('wipeHandle').setAttribute('aria-valuenow',Math.round(wipe*100))
 }
 function setMode(value){
   body.dataset.flip=''
   const diff=value==='difference'
   if(diff)value='ghost'
   if(!['split','ghost','wipe','solo'].includes(value))value='split'
   mode=value;body.dataset.mode=value
   for(const b of all('button[data-mode]'))pressed(b,b.dataset.mode===mode)
   for(const b of [$('spin')])b.disabled=two()
   $('angleTools').hidden=two()
   $('blend').hidden=mode!=='ghost'
   difference=diff
   body.dataset.difference=String(diff)
   pressed($('difference'),diff)
   const zoom=stage.touch?'두 손가락으로 확대':'스크롤로 확대'
   $('cameraHint').textContent=diff?'검은 픽셀은 일치 · '+zoom:mode==='ghost'?zoom+(stage.touch?' · 두 손가락으로 이동':' · Shift+드래그로 이동'):mode==='wipe'?'경계선을 끌어 비교 · '+zoom:'3D 모델을 끌어 회전 · '+zoom
   if(two()){turn(false);orbit.yaw=orbit.pitch=0;poseName='matched'}
   layout();refreshCamera()
 }
 function refreshCamera(){
   const label=turning?'턴테이블':poseName==='matched'?'일치 카메라':Math.round((camera.yaw||0)+orbit.yaw)+'° 회전'
   $('modeInfo').textContent=label+'  ·  '+(orbit.zoom*100).toFixed(0)+'%'
   for(const b of all('[data-angle]'))pressed(b,!turning&&poseName===b.dataset.angle)
   showScore()
   dirty=true
 }
 function showScore(){
   const match=clip?.scores&&!loading&&!turning&&poseName==='matched'&&presentedFrame>=0&&
     presentedFrame===frame&&Math.abs(orbit.yaw)<1e-6&&Math.abs(orbit.pitch)<1e-6
   const key=match?activeView+'-'+presentedFrame:'off'
   if(scoreStatus===key)return
   scoreStatus=key
   const order=pair?[0,1]:[activeView]
   const entries=match?order.map(i=>clip.scores[views[i]?.scoreView??i]?.[presentedFrame]):[]
   const visible=entries.length>0&&entries.every(v=>v&&Number.isFinite(v[0])&&Number.isFinite(v[1]))
   $('scores').hidden=!visible
   $('cameraHint').hidden=visible
   if(!visible){
     $('scoreIoU').textContent=$('scoreOutline').textContent=$('scoreLabel').textContent=''
     return
   }
   const names=order.map(i=>views[i].label||(views.length===1?'원본 카메라':(i+1)+'번 시점')).join(' / ')
   $('scoreLabel').textContent='프레임 '+pad(presentedFrame)+' · '+names
   $('scoreIoU').textContent=entries.map(v=>(v[0]*100).toFixed(1)+'%').join(' / ')
   $('scoreOutline').textContent=entries.map(v=>v[1].toFixed(1)).join(' / ')+' px'
 }
 function resetCamera(){
   turn(false)
   poseName='matched'
   orbit=defaultPose()
   refreshCamera()
 }
 function turn(on){
   turning=on&&!two()
   pressed($('spin'),turning)
   if(turning)poseName=''
   refreshCamera()
 }
 function preset(name){
   if(name==='matched')return resetCamera()
   if(two())setMode('split')
   turn(false)
   orbit=defaultPose()
   orbit.yaw={side:90,back:180,top:0}[name]
   if(name==='top')orbit.pitch=89.95-(camera.pitch||0)
   poseName=name;refreshCamera()
 }
 function setRate(next){
   rate=next;video.playbackRate=rate
   for(const b of all('[data-rate]'))pressed(b,+b.dataset.rate===rate)
 }
 function setLoop(on){
   looping=on
   pressed($('loop'),on)
   refreshFrame()
 }
 function limits(a,b){
   if(loading)return
   from=clamp(Math.round(a),0,n-1);to=clamp(Math.round(b),from,n-1)
   if(to===from&&n>1){if(from<n-1)to++;else from--}
   if(from>0||to<n-1)setLoop(true)
   refreshFrame()
 }
 function refreshFrame(){
   if(loading)return
   const last=Math.max(1,n-1)
   if(document.activeElement!==entry)entry.value=pad(frame)
   seek.value=frame
   $('time').textContent=(frame/clip.fps).toFixed(3)+' s'
   $('cursor').style.left=(100*frame/last)+'%'
   $('range').style.left=(100*from/last)+'%'
   $('range').style.right=(100*(last-to)/last)+'%'
   $('range').style.setProperty('--until',100*clamp((frame-from)/Math.max(1,to-from),0,1)+'%')
   $('rangeValue').textContent=from===0&&to===n-1?n+' 프레임':pad(from)+' – '+pad(to)
   $('clear').disabled=from===0&&to===n-1
   dirty=true
 }
 function goTo(f){
   if(loading||!Number.isFinite(f))return
   frame=clamp(Math.round(f),0,n-1)
   const t=clip.videoStart+(frame+.25)/clip.fps
   pendingSeek=true
   video.currentTime=clamp(t,0,Math.max(0,video.duration-.00001))
   // Leave the saved scores attached to the visible pose until the new
   // reference and pose are both ready to draw.
   refreshFrame()
 }
 function step(f){pause(false);goTo(f)}
 async function inspect(f){
   if(loading||!Number.isFinite(f))return false
   const active=video
   step(f)
   const requested=frame
   // Waiting for rVFC alone is insufficient during a seek. Decoders may
   // notify the next frame before the HTML media seek has committed.
   await firstFrame(active)
   if(active!==video||loading||active.error||requested!==frame)return false
   if(dirty)render()
   return !pendingSeek&&presentedFrame===requested
 }
 function playingFrame(time,decoded=false){
   if(loading||!playing||pendingSeek)return
   const p=(time-clip.videoStart)*clip.fps
   const next=decoded?Math.round(p):Math.floor(p+.0001)
   if(next>to){
     if(looping)goTo(from)
     else{pause(false);goTo(to)}
   }else if(next!==frame){frame=clamp(next,0,n-1);refreshFrame()}
 }
 function frameCallback(_time,meta){
   if(!playing||loading)return
   playingFrame(meta.mediaTime,true)
   if(playing)frameHandle=video.requestVideoFrameCallback(frameCallback)
   // During orbit the animation tick also owns the live camera. Draw
   // there once instead of submitting a duplicate full GPU frame.
   if(dirty&&!turning)render()
 }
 function play(){
   if(loading)return
   if(frame>=to||frame<from)goTo(from)
   if(playing)return
   playing=true
   $('play').replaceChildren(svg('pause'));$('play').setAttribute('aria-label','일시정지')
   const on=token
   video.play().catch(e=>{if(playing&&token===on&&e.name!=='AbortError')failed(e)})
   if(video.requestVideoFrameCallback)frameHandle=video.requestVideoFrameCallback(frameCallback)
 }
 function pause(snap=true){
   const active=playing
   playing=false;video.pause()
   if(frameHandle!==null)video.cancelVideoFrameCallback?.(frameHandle)
   frameHandle=null
   $('play').replaceChildren(svg('play'));$('play').setAttribute('aria-label','재생')
   if(active&&snap&&!loading)goTo(frame)
 }
 function toggle(){playing?pause():play()}
 function drawReference(){
   // Draw the decoded video and rig within one callback. A visible video
   // element could advance independently in the browser's compositor.
   const w=refCanvas.width,h=refCanvas.height
   const panels=pair||[{crop}]
   // In split view the film keeps its own framing. Overlay modes need a shared camera.
   const referenceView=mode==='split'?fixedReference:orbit
   const projection=window.reviewShift(clip,mode,crop,visibleCrop,referenceView,frame),zoomX=projection.zoom*crop[2]/visibleCrop[2]
   ref.clearRect(0,0,w,h)
   for(const [i,{crop:[x,y,cw,ch]}] of panels.entries()){
     const left=stacked?0:Math.round(i*w/panels.length)
     const span=stacked?w:Math.round((i+1)*w/panels.length)-left
     const top=stacked?Math.round(i*h/panels.length):0
     const high=stacked?Math.round((i+1)*h/panels.length)-top:h
     ref.save()
     ref.translate(left,top)
     ref.beginPath();ref.rect(0,0,span,high);ref.clip()
     const u=(.5+projection.x-zoomX*.5)*span,v=(.5+projection.y-projection.zoom*.5)*high
     ref.drawImage(video,x,y,cw,ch,u,v,span*zoomX,high*projection.zoom)
     ref.restore()
   }
 }
 function render(){
   if(!stage||loading)return
   if(mode!=='solo'){
     if(!video.videoWidth||video.readyState<2||pendingSeek)return
     drawReference()
   }
   stage.render(frame,camera,visibleCrop,window.reviewShift(clip,mode,crop,visibleCrop,orbit,frame),pair,stacked,mode!=='solo')
   window.reviewPlate(clip,mode,frame,n);presentedFrame=frame
   showScore()
   dirty=false
   progress.hidden=true
 }
 function adapt(now,dt){
   // Only reduce fill rate after a sustained slowdown. A pause always
   // restores the full pixel count for close inspection and scrubbing.
   let scale=1
   if(playing||turning||drag){
     stillSince=0
     if(!budgetStart)budgetStart=now
     samples++
     if(dt>.028)lag++
     if(now-budgetStart>1100){
       const avg=(now-budgetStart)/samples
       if(tier<2&&(avg>35||avg>25&&lag>samples*.28))tier++
       budgetStart=now;samples=lag=0
     }
     scale=[1,.80,.61][tier]
   }else{
     samples=lag=budgetStart=0
     if(!stillSince)stillSince=now
     if(now-stillSince<240)return
   }
   if(stage.resolution!==scale&&!pendingSeek){
     stage.resolution=scale
     layout()
   }
 }
 function tick(now){
   requestAnimationFrame(tick)
   if(loading||document.hidden)return
   const dt=Math.min(.06,(now-(lastTime||now))/1000)
   lastTime=now
   adapt(now,dt)
   if(playing&&!video.requestVideoFrameCallback)playingFrame(video.currentTime)
   if(turning){orbit.yaw=(orbit.yaw+dt*31)%360;refreshCamera()}
   if(dirty)render()
 }
 function setMix(){
   const opacity=+$('mix').value
   $('modelFrame').style.setProperty('--mix',opacity/100)
   $('mixValue').textContent=opacity+'%'
 }
 function shiftBlend(step){
   if(mode==='wipe')return setWipe(step?wipe+step/100:.5)
   if(mode!=='ghost')return
   if(difference)setMode('ghost')
   $('mix').value=step?clamp(+$('mix').value+step,0,100):50
   setMix()
 }
 function changeMaterial(next){
   if(!stage||loading)return
   $('material').value=next
   stage.setMaterial(next);dirty=true
   refreshCoat()
 }
 function refreshCoat(){
   const available=stage.shading==='matched'
   $('fur').disabled=!available
   $('fur').title=available?'보호 털 (H)':'매칭 재질에서 보호 털을 볼 수 있습니다'
   pressed($('fur'),available && stage.fur)
 }
 function full(){
   if(document.fullscreenElement)document.exitFullscreen?.()
   else document.documentElement.requestFullscreen?.().catch(()=>{})
 }
 function pivot(clientX,clientY){
   const screen=$('modelFrame').getBoundingClientRect()
   const px=clientX-screen.left,py=clientY-screen.top,w=panelWidth(),h=panelHeight()
   return [clamp(px/w-(pair&&!stacked&&px>=w?1:0)-.5,-.5,.5),
     clamp(py/h-(stacked&&py>=h?1:0)-.5,-.5,.5)]
 }
 function zoomFrom(old,anchor,zoom,dx=0,dy=0){
   const [x,y]=anchor
   orbit.zoom=clamp(zoom,.5,8)
   const ratio=orbit.zoom/old.zoom,limit=orbit.zoom*.65
   orbit.x=clamp(x+(old.x-x)*ratio+dx/panelWidth(),-limit,limit)
   orbit.y=clamp(y+(old.y-y)*ratio+dy/panelHeight(),-limit,limit)
   refreshCamera()
 }
 function fingers(){
   const [a,b]=touches.values()
   return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,d:Math.max(4,Math.hypot(a.x-b.x,a.y-b.y))}
 }
 function bindings(){
   for(const b of all('button[data-mode]'))b.onclick=()=>setMode(b.dataset.mode)
   for(const b of all('[data-rate]'))b.onclick=()=>setRate(+b.dataset.rate)
   for(const b of all('[data-angle]'))b.onclick=()=>preset(b.dataset.angle)
   $('picker').onclick=toggleList
   $('share').onclick=copyFrameLink
   window.addEventListener('hashchange',openLink)
   $('closeTakes').onclick=closeList
   document.addEventListener('pointerdown',e=>{
     if(!$('takes').contains(e.target)&&!$('picker').contains(e.target))closeList()
     if(!$('linkNotice').contains(e.target)&&!$('share').contains(e.target))$('linkNotice').hidden=true
   })
   $('prevTake').onclick=()=>load(index-1)
   $('nextTake').onclick=()=>load(index+1)
   $('mix').oninput=setMix;setMix()
   $('difference').onclick=()=>setMode(difference?'ghost':'difference')
   $('material').onchange=e=>changeMaterial(e.target.value)
   $('wind').onclick=()=>{
     if(!stage.effect||loading)return
     stage.wind=!stage.wind
     pressed($('wind'),stage.wind)
     dirty=true
   }
   $('fur').onclick=()=>{
     if(!stage.coat||loading)return
     stage.fur=!stage.fur
     refreshCoat()
     dirty=true
   }
   $('grid').onclick=()=>{stage.ground=!stage.ground;pressed($('grid'),stage.ground);dirty=true}
   $('bones').onclick=()=>{stage.skeleton=!stage.skeleton;pressed($('bones'),stage.skeleton);dirty=true}
   $('spin').onclick=()=>turn(!turning)
   $('reset').onclick=resetCamera
   $('framing').onclick=()=>{
     if($('framing').hidden)return
     fullWidth=!fullWidth
     pressed($('framing'),fullWidth)
     layout()
   }
   $('play').onclick=toggle
   $('back').onclick=()=>step(frame-1)
   $('forward').onclick=()=>step(frame+1)
   $('loop').onclick=()=>setLoop(!looping)
   $('begin').onclick=()=>limits(frame,frame<to?to:n-1)
   $('end').onclick=()=>limits(frame>from?from:0,frame)
   $('clear').onclick=()=>limits(0,n-1)
   entry.onfocus=()=>{pause();entry.select()}
   entry.onchange=()=>{if(entry.value!=='')step(+entry.value)}
   entry.onblur=()=>{entry.value=pad(frame)}
   entry.onkeydown=e=>{if(e.key==='Enter'){if(entry.value!=='')step(+entry.value);entry.blur()}else if(e.key==='Escape'){entry.value=pad(frame);entry.blur()}}
   seek.oninput=()=>step(+seek.value)
   rail.onpointermove=hoverFrame
   rail.onpointerleave=rail.onpointercancel=()=>{probe.hidden=true}
   $('full').onclick=full
   $('help').onclick=()=>{videoResume=playing;pause();modal.showModal()}
   modal.onclose=()=>{if(videoResume)play()}
   $('closeGuide').onclick=()=>modal.close()
   const cameraTarget=e=>{
     if(mode!=='split')return true
     // Pointer capture can retarget a double-click to the workspace.
     const r=$('modelPane').getBoundingClientRect()
     return e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom
   }
   workspace.ondblclick=e=>{if(cameraTarget(e))resetCamera()}
   workspace.oncontextmenu=e=>e.preventDefault()
   workspace.onpointerdown=e=>{
     if(loading||!cameraTarget(e))return
     if(e.pointerType==='touch'&&touches.size===1&&drag){
       touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
       workspace.setPointerCapture(e.pointerId)
       const p=fingers()
       pinch={...p,anchor:pivot(p.x,p.y),initial:{...orbit}}
       turn(false)
       return
     }
     if(drag)return
     const divider=e.target.closest('.wipeBar')
     if(!divider&&!e.target.closest('.screen'))return
     const pan=e.shiftKey||e.button!==0||two()
     if(e.pointerType==='touch')touches.set(e.pointerId,{x:e.clientX,y:e.clientY})
     drag={type:divider?'wipe':pan?'pan':'orbit',second:divider?.id==='wipeSecond',x:e.clientX,y:e.clientY,initial:{...orbit},id:e.pointerId}
     if(!pan&&!divider)turn(false)
     workspace.classList.add('drag')
     workspace.setPointerCapture(e.pointerId)
   }
   workspace.onpointermove=e=>{
     const pt=touches.get(e.pointerId)
     if(pt){
       pt.x=e.clientX;pt.y=e.clientY
       if(pinch){
         const p=fingers()
         zoomFrom(pinch.initial,pinch.anchor,pinch.initial.zoom*p.d/pinch.d,p.x-pinch.x,p.y-pinch.y)
         return
       }
     }
     if(!drag||drag.id!==e.pointerId)return
     const dx=e.clientX-drag.x,dy=e.clientY-drag.y
     if(drag.type==='wipe')return setWipe((e.clientX-workspace.getBoundingClientRect().left-boxLeft)/panelWidth()-(drag.second?1:0))
     if(drag.type==='orbit'){
       poseName=''
       orbit.yaw=(drag.initial.yaw-dx*.41)%360
       const base=camera.pitch||0
       orbit.pitch=clamp(drag.initial.pitch+dy*.31,-89.5-base,89.5-base)
     }else{
       orbit.x=clamp(drag.initial.x+dx/panelWidth(),-orbit.zoom*.65,orbit.zoom*.65)
       orbit.y=clamp(drag.initial.y+dy/panelHeight(),-orbit.zoom*.65,orbit.zoom*.65)
     }
     refreshCamera()
   }
   workspace.onpointerup=workspace.onpointercancel=workspace.onlostpointercapture=e=>{
     if(touches.delete(e.pointerId)&&pinch){
       pinch=null
       const [id,p]=touches.entries().next().value
       drag={type:'pan',x:p.x,y:p.y,initial:{...orbit},id}
       return
     }
     if(drag?.id===e.pointerId){drag=null;workspace.classList.remove('drag')}
   }
   workspace.addEventListener('wheel',e=>{
     if(loading||!cameraTarget(e))return
     e.preventDefault()
     const p=pivot(e.clientX,e.clientY)
     const sensitivity=e.deltaMode===1 ? .04 : .0014
     zoomFrom({...orbit},p,orbit.zoom*Math.exp(-e.deltaY*sensitivity))
   },{passive:false})
   document.addEventListener('keydown',e=>{
     if(e.ctrlKey||e.metaKey||e.altKey||modal.open||e.isComposing)return
     const k=e.key.toLowerCase()
     if(k==='escape'){
       if(e.target===$('linkValue'))$('share').focus()
       $('linkNotice').hidden=true
       return closeList()
     }
     if(k==='/'&&clips.length>1&&!['INPUT','SELECT'].includes(e.target.tagName)){
       e.preventDefault()
       if($('takes').hidden)toggleList()
       search.focus({preventScroll:true});search.select()
       return
     }
     if(!$('takes').hidden){
       if(e.target===search){
         if(k==='enter'){
           e.preventDefault()
           $('takeList').querySelector('button:not([hidden])')?.click()
           return
         }
         if(k!=='arrowdown'&&k!=='arrowup')return
       }
       if(e.target!==search&&k.length===1&&/[a-z0-9]/i.test(k)){
         e.preventDefault()
         search.focus({preventScroll:true})
         search.value+=e.key
         filterTakes()
         return
       }
       if(k.startsWith('arrow')||k==='home'||k==='end'){
         e.preventDefault()
         const list=$('takeList')
         const items=Array.from(list.children).filter(b=>!b.hidden)
         const j=items.indexOf(document.activeElement)
         const cols=getComputedStyle(list).gridTemplateColumns.split(' ').length
         const dx={arrowright:1,arrowleft:-1,arrowdown:cols,arrowup:-cols}[k]
         const target=k==='home'?0:k==='end'?items.length-1:e.target===search?(k==='arrowdown'?0:items.length-1):
           j<0?Math.max(0,items.indexOf(list.children[index])):clamp(j+dx,0,items.length-1)
         items[target]?.focus({preventScroll:true})
         items[target]?.scrollIntoView({block:'nearest'})
       }
       return
     }
     if(e.target===entry||e.target===$('linkValue')||e.target.tagName==='SELECT')return
     if(e.target===$('wipeHandle')&&['arrowleft','arrowright'].includes(k)){
       e.preventDefault();setWipe(wipe+(k==='arrowleft'?-.01:.01));return
     }
     if(e.target===$('mix')&&k.startsWith('arrow'))return
     if(k==='?')return $('help').click()
     if(k==='f')return full()
     if(loading)return
     if(mode==='ghost'&&(k==='q'||k==='e')){
       e.preventDefault()
       body.dataset.flip=k==='q'?'source':'model'
       return
     }
     if(two()&&['-','_','=','+','0'].includes(k)){
       e.preventDefault()
       shiftBlend(k==='0'?0:(k==='-'||k==='_'?-1:1)*(e.shiftKey?1:5))
       return
     }
     const jump=e.shiftKey?10:1
     const keys={
       ' ':toggle,arrowleft:()=>step(frame-jump),arrowright:()=>step(frame+jump),home:()=>step(0),end:()=>step(n-1),
       '1':()=>setMode('split'),'2':()=>setMode('ghost'),'3':()=>setMode('wipe'),'4':()=>setMode('solo'),
       r:resetCamera,t:()=>turn(!turning),b:()=>$('bones').click(),g:()=>$('grid').click(),c:()=>$('framing').click(),
       v:()=>{if(views.length>1)selectView((activeView+1)%$('angles').children.length)},
       d:()=>$('difference').click(),
       w:()=>$('wind').click(),
       h:()=>$('fur').click(),
       y:copyFrameLink,
       ',':()=>jumpMarker(false),'.':()=>jumpMarker(true),
       m:()=>{const sel=$('material');changeMaterial(sel.options[(sel.selectedIndex+1)%sel.options.length].value)},
       l:()=>$('loop').click(),i:()=>$('begin').click(),o:()=>$('end').click(),u:()=>$('clear').click(),
       '[':()=>load(index-1),']':()=>load(index+1)
     }
     if(Object.hasOwn(keys,k)){e.preventDefault();if(!e.repeat||k.startsWith('arrow'))keys[k]()}
   })
   document.addEventListener('keyup',e=>{
     const released={q:'source',e:'model'}[e.key.toLowerCase()]
     if(released===body.dataset.flip)body.dataset.flip=''
   })
   window.addEventListener('blur',()=>{body.dataset.flip=''})
   new ResizeObserver(layout).observe(workspace)
   isNarrow.addEventListener('change',layout)
   window.onresize=layout
   document.fonts.ready.then(layout)
   document.addEventListener('visibilitychange',()=>{
     if(document.hidden){tabResume=playing;pause()}
     else{layout();if(tabResume)play()}
   })
   $('gl').addEventListener('webglcontextlost',()=>failed(Error('그래픽 컨텍스트가 끊겼습니다. 이 페이지를 새로 고쳐 뷰어를 다시 시작하세요.')))
 }
 function boot(){
   if(!clips?.length)throw new Error('테이크를 찾지 못했습니다. clips.js와 assets 폴더를 이 페이지 옆에 두세요.')
   stage=new MotionStage($('gl'),$('shadows'))
   bindings()
   refreshTakeList()
   openLink()
   requestAnimationFrame(tick)
   window.MotionLab={
     get state(){return {loading:loading||!progress.hidden,id:clip?.id,mode,difference,view:activeView,frame,presentedFrame,n,playing,rate,looping,from,to,pendingSeek,
       camera:{...orbit},skeleton:stage.skeleton,material:stage.shading,ground:stage.ground,
       wind:stage.effect?stage.wind:null,
       fur:stage.coat?(stage.fur&&stage.shading==='matched'):null,
       time:video.currentTime,modelTime:stage.action?.time,duration:video.duration,quality:[stage.canvas.width,stage.canvas.height],crop:[...visibleCrop]}},
     get link(){return frameLink()},
     open:id=>{const i=takeIndex(id);if(i>=0)return load(i)},
     view:id=>{
       if(loading)return false
       const i=id==='both'?views.length:id
       if(!Number.isInteger(i)||i<0||i>=$('angles').children.length)return false
       selectView(i)
       render()
       return true
     },
     mode:setMode, frame:inspect, play,pause,reset:resetCamera
   }
 }
 try{boot()}catch(e){failed(e)}
})()

