'use strict'
// Optional host integration. An unframed Inspector is a complete viewer.
window.MotionBridge=(()=>{
  const channel='motion-inspector',host=window.parent
  const embedded=host!==window
  const progressNode=document.getElementById('progress'),labelNode=document.getElementById('progressText')
  const ids=MotionReel.clips.map(c=>c.id)
  const modes=['split','solo','ghost','wipe','difference']
  let shown=true,resume=false,ready=false,last='',previousError='',fraction=0
  let opening=null,transport=0,spinning=false
  let hostOrigin=''
  if(document.referrer)try{hostOrigin=new URL(document.referrer).origin}catch{}
  const pending=new Map()
  const post=(type,extra={})=>{
    if(embedded)host.postMessage({channel,type,...extra},!hostOrigin||hostOrigin==='null'?'*':hostOrigin)
  }
  function progress(label,value){
    const next=Math.max(0,Math.min(1,Math.round(value*100)/100))
    if(next===fraction||next<fraction&&next>.02)return
    fraction=next
    post('progress',{value:next,label})
    if(!progressNode.hidden&&next<1&&!progressNode.classList.contains('error'))
      labelNode.textContent=label+' · '+Math.round(next*100)+'%'
  }
  function values(){
    const state=MotionLab.state
    return {take:state.id,view:state.difference?'difference':state.mode,
      speed:state.rate,paused:!state.playing,frame:state.frame,frames:state.n,
      bones:state.skeleton,angle:state.view,wind:state.wind,fur:state.fur}
  }
  function announce(force=false){
    const api=window.MotionLab
    if(!api)return
    if(progressNode.classList.contains('error')){
      const message=labelNode.textContent
      if(message!==previousError||force)post('error',{message})
      previousError=message
      return
    }
    if(opening||api.state.loading)return
    previousError=''
    if(!shown&&api.state.playing){resume=true;api.pause()}
    const state=values(),key=JSON.stringify(state)
    if(!ready){
      ready=true
      post('ready',{takes:ids,values:state})
    }
    if(force||last!==key)post('state',{values:state})
    last=key
  }
  function visible(value){
    if(value===shown)return
    shown=value
    const api=window.MotionLab
    if(!api)return
    const turn=document.getElementById('spin')
    if(!shown){
      resume=opening?.playing??api.state.playing
      spinning=turn.getAttribute('aria-pressed')==='true'
      if(spinning)turn.click()
      if(resume)api.pause()
    }else{
      if(resume&&!opening&&!api.state.loading)api.play()
      else if(resume)pending.set('paused',false)
      if(spinning&&!opening&&!api.state.loading&&turn.getAttribute('aria-pressed')!=='true')turn.click()
      spinning=false
      resume=false
    }
    announce()
  }
  async function set(id,value){
    const api=window.MotionLab
    if(!api){pending.set(id,value);return}
    if(id==='take'&&ids.includes(value)){
      if(api.state.id===value&&!progressNode.classList.contains('error'))return
      const request=opening={playing:opening?.playing??api.state.playing}
      transport++
      await api.open(value)
      if(opening!==request)return
      opening=null
      if(request.playing&&api.state.id===value&&shown&&!api.state.loading&&!api.state.playing&&
          !pending.has('paused')&&!pending.has('frame'))api.play()
      // A host can change the take and immediately ask for an exact frame
      // or pause. Apply these controls only after the player's own autoplay.
      update()
      return
    }
    if(opening||api.state.loading){
      if(id==='paused'||id==='frame'||id==='trigger')pending.delete(id)
      pending.set(id,value)
      return
    }
    if(id==='view'&&modes.includes(value))api.mode(value)
    else if(id==='angle'&&(Number.isInteger(value)||value==='both'))api.view(value)
    else if(id==='speed'&&[1,.5,.25].includes(+value)){
      for(const button of document.querySelectorAll('[data-rate]'))if(+button.dataset.rate===+value)button.click()
    }else if(id==='paused'&&typeof value==='boolean'){
      transport++
      if(value){resume=false;api.pause()}
      else if(shown)api.play()
      else resume=true
    }else if(id==='frame'&&Number.isFinite(value)){
      transport++
      resume=false
      await api.frame(Math.max(0,Math.min(api.state.n-1,Math.round(value))))
    }else if(['bones','wind','fur'].includes(id)&&typeof value==='boolean'){
      const button=document.getElementById(id)
      if(!button.hidden&&!button.disabled&&value!==(button.getAttribute('aria-pressed')==='true'))button.click()
    }else if(id==='trigger'&&value==='reset')api.reset()
    else if(id==='trigger'&&value==='replay'){
      const intent=++transport
      if(await api.frame(api.state.from)&&transport===intent)await set('paused',false)
    }
    announce()
  }
  function update(){
    const api=window.MotionLab
    if(!api||opening||api.state.loading){announce();return}
    progress('Ready',1)
    if(pending.size){
      const queued=[...pending]
      pending.clear()
      for(const [id,value] of queued)set(id,value)
    }
    announce()
  }
  if(embedded){
    window.addEventListener('message',event=>{
      const msg=event.data
      if(event.source!==host||msg?.channel!==channel)return
      if(msg.type==='hello'){
        if(ready)post('ready',{takes:ids,values:values()})
        announce(true)
      }else if(msg.type==='visible'&&typeof msg.visible==='boolean')visible(msg.visible)
      else if(msg.type==='set'&&['take','view','angle','bones','wind','fur','speed','paused','frame'].includes(msg.id))set(msg.id,msg.value)
      else if(msg.type==='take')set('take',msg.id??msg.value)
      else if(msg.type==='pause'||msg.type==='play')set('paused',msg.type==='pause')
      else if(msg.type==='trigger')set('trigger',msg.id)
    })
    new MutationObserver(update).observe(progressNode,{attributeFilter:['class','hidden']})
    setInterval(()=>{if(shown&&!document.hidden)announce()},180)
  }else{
    new MutationObserver(()=>{if(progressNode.hidden)fraction=0}).observe(progressNode,{attributeFilter:['hidden']})
  }
  return {progress}
})()
