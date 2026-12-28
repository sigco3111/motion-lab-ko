import {fetchArena} from './stream.js'
const $=k=>document.getElementById(k)
const {actors,runway}=globalThis.SKYHOOK
const root=document.documentElement
export const current=actors.find(a=>a.id===root.dataset.actor)||actors[0]
export const course=runway&&root.dataset.runway==='true'&&!current.beast
function loadPack(id){
 return new Promise((res,rej)=>{
  const el=document.createElement('script')
  el.onload=()=>{el.remove();res()}
  el.onerror=()=>rej(Error('Missing local pack '+id+'.js'))
  el.src='packs/'+id+'.js';document.head.appendChild(el)
 })
}
export async function loadActor(){
 const boot=$('loading')
 boot.querySelector('h1').textContent=current.name
 const zone=course?'Windway':current.zone
 boot.lastElementChild.textContent=zone
 $('location').textContent=zone
 $('switcher').querySelector('span').textContent=current.name
 $('board').setAttribute('aria-label',current.name+' in '+zone+'. Move with WASD. Press C to choose another character or ? for controls.')
 globalThis.DECK_ASSETS={}
 if(globalThis.SKYHOOK.packs){
   const names=current.special?[current.id]:[current.id,current.beast?'reserve':'port']
   await fetchArena(names,globalThis.DECK_ASSETS,current.name)
   return globalThis.DECK_ASSETS
 }
 await Promise.all(current.special?[loadPack(current.id)]:[loadPack(current.id),loadPack(current.beast?'reserve':'port')])
 return globalThis.DECK_ASSETS
}
export function attachChooser(open,close){
 const box=$('selectActor'),grid=$('portraits')
 let run=course
 const link=a=>a.id+(run&&!a.beast?'-Run':'')+'.html'
 function refresh(){
  $('train').setAttribute('aria-pressed',String(!run));$('race').setAttribute('aria-pressed',String(run))
  for(let i=0;i<actors.length;i++){
   const a=actors[i],tile=grid.children[i]
   const selected=a===current&&(a.beast||run===course)
   tile.setAttribute('aria-current',String(selected))
   tile.href=link(a)
   tile.querySelector('small').textContent=a.beast?a.zone:(run?'Windway':a.zone)
  }
 }
 if(!runway)$('routes').hidden=true
 $('train').onclick=()=>{run=false;refresh()}
 $('race').onclick=()=>{run=true;refresh()}
 const fragment=document.createDocumentFragment()
 actors.forEach((a,i)=>{
  const tile=document.createElement('a')
  tile.className='portrait '+(a.beast?'wild':'human')
  const photo=document.createElement('div');photo.className='crop'
  if(a.portrait)photo.style.backgroundImage='url("'+a.portrait+'")'
  const text=document.createElement('span'),name=document.createElement('b'),zone=document.createElement('small')
  name.textContent=a.name;text.append(name,zone)
  const num=document.createElement('kbd');if(i<10)num.textContent=(i+1)%10;else num.hidden=true
  tile.append(photo,text,num)
  tile.addEventListener('click',e=>{
   if(a===current&&(a.beast||run===course)){e.preventDefault();close()}
  })
  fragment.append(tile)
 })
 grid.append(fragment);refresh()
 $('switcher').onclick=()=>{run=course;refresh();open()}
 $('closeChooser').onclick=close
 box.addEventListener('keydown',e=>{
  if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return
  if(/^(Digit|Numpad)[0-9]$/.test(e.code)){
   e.preventDefault();grid.children[(Number(e.code.at(-1))||10)-1]?.click()
  }
 })
 box.addEventListener('click',e=>{if(e.target!==box)return;let b=box.getBoundingClientRect()
   if(e.clientX<b.left||e.clientY<b.top||e.clientX>b.right||e.clientY>b.bottom)close()})
}
export function configure(driver,forms=[]){
 let opts=$('camera').options
 opts[1].textContent='Follow '+current.name
 if(course||current.beast){
  $('aim').hidden=true;$('aim').style.display='none';$('dummy').checked=false;$('dummy').closest('label').hidden=true
  $('dummy').closest('label').style.display='none'
  $('location').textContent=course?'Windway':current.zone
  $('resume').textContent='Return to '+(course?'Windway':current.zone)
  opts[0].textContent=course?'Trackside':'Orbit'
  opts[2].textContent='Wide'
  if(course)$('camera').value='chase'
  const dl=$('help').querySelector('dl')
  dl.lastElementChild.querySelector('dt').textContent=course?'Follow / trackside':'Follow / orbit'
  $('help').querySelector('p').textContent=course?'Run from the starting line to the far arch. Hold W and Shift to sprint, or use Q to change the view. Press C to choose another character or return to the sparring deck.':'Press Shift to accelerate. Use Space to change gait. Drag to orbit, or press Q to follow from behind. Press C to switch characters.'
 }else{
  $('help').querySelector('p').textContent='Time your strikes against the pads to build a streak. Press C to change characters or switch to a 90 m sprint on the Windway.'
 }
 if(forms.length){
  const row=document.createElement('div')
  row.id='forms'
  row.setAttribute('aria-label','Signature moves')
  const caption=document.createElement('span')
  caption.textContent='Signature'
  row.append(caption)
  for(const [name,key] of forms){
   const b=document.createElement('button')
   b.dataset.action=name
   b.innerHTML='<kbd>'+key+'</kbd>'+name
   row.append(b)
   const div=document.createElement('div')
   div.innerHTML='<dt>'+name+'</dt><dd>'+key+'</dd>'
   $('help').querySelector('dl:first-child').append(div)
  }
  $('hud').append(row)
  if(course)$('help').querySelector('p').textContent='Press U with 30 m of clear runway to sprint into a diving roll. Keep moving forward through the landing to rise into a run. Release to stand. Press Q for a trackside view.'
  if(!course)$('help').querySelector('p').textContent='Try a signature move. Tap another during the performance to queue it. The training post lowers automatically. Drag to orbit or press T for slow motion.'
 }
 if(!current.beast)return
 const names={...driver.controls}
 if(names.dodge===names.encore&&names.encore==='Prowl')names.dodge='Stalk'
 if(names.crescent){
  const special=document.createElement('button')
  special.dataset.action='crescent'
  special.innerHTML='<kbd>I</kbd>Crescent'
  $('actions').append(special)
  const item=document.createElement('div')
  item.innerHTML='<dt>Crescent</dt><dd>I</dd>'
  $('help').querySelector('dl:first-child').append(item)
  $('help').querySelector('p').textContent='Press I to rear up and strike. Use Space to stalk or Shift to run. Drag to orbit, or press Q to follow from behind. Press C to switch characters.'
 }
 for(let b of document.querySelectorAll('[data-action]'))b.lastChild.nodeValue=names[b.dataset.action]
 if(names.signature){
  const row=document.createElement('div')
  row.id='forms';row.setAttribute('aria-label','Signature moves')
  row.innerHTML='<span>Signature</span>'
  for(const [k,key] of [['signature','I'],['encore','O']]){
   const b=document.createElement('button');b.dataset.action=k
   b.innerHTML='<kbd>'+key+'</kbd>'+names[k]
   row.append(b)
   const div=document.createElement('div')
   div.innerHTML='<dt>'+names[k]+'</dt><dd>'+key+'</dd>'
   $('help').querySelector('dl:first-child').append(div)
  }
  $('hud').append(row)
 }
 const labels=$('help').querySelectorAll('dl:first-child dt')
 labels[2].textContent=names.dodge;labels[3].textContent=names.jab
 labels[3].nextElementSibling.textContent='J'
 labels[4].textContent=names.kick;labels[5].textContent=names.spin
 $('vfx').closest('label').lastChild.nodeValue=' Particles'
}

