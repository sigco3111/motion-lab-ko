'use strict'
// The embedded player applies the same optical window to both the video
// and the render. Entries are minimum width and centre in source pixels,
// with optional magnification and vertical centre. Paired views keep the
// original apertures so shared swords and alternate angles stay aligned.
const framing={
 'sirocco-fire':[1312,685], 'sirocco-launch':[1614,928],
 'vigil-toll':[1170,982], storm:[1080,998,1.133,593], twist:[1080,960],
 slip:[1080,920,1.15,604], ash:[1094,973,1.042,557],
 vault:[1390,793], bank:[1744,992], dawn:[1220,927],
 cyclone:[1048,951], lotus:[960,480,1.17,635], seal:[960,480,1.254,647],
 mira:[960,480,1.079,575], combo:[960,480,1.048,563], anvil:[960,480],
 'votive-crescent':[1600,996], 'caldera-bellow':[1610,1036], 'caldera-prowl':[1712,916],
 nocturne:[1630,1022], widow:[1410,898],
 vesper:[1040,936], pirouette:[1040,977,1.025,552], felt:[1034,1015],
 'sorrel-pounce':[1504,1168], 'sorrel-invitation':[1558,1140],
 rise:[1376,1010], arc:[1680,1016], fan:[1608,1064], fold:[1158,710], sweep:[1168,710],
 star:[1072,930], dive:[1248,612,1.1,586], 'drift-vault':[1652,956]
}
const paneVideo=document.getElementById('videoPane'),paneModel=document.getElementById('modelPane')
const lensFrame=document.getElementById('modelFrame')
const matchedBackground=document.getElementById('renderContent')
function reviewFocus(clip,base){
 const width=framing[clip.id]?.[0]
 if(!width)return base
 const sensor=clip.views?.[0]?.crop?.[2]||clip.crop?.[2]||paneVideo.querySelector('video')?.videoWidth||1920
 return Math.min(width/sensor,1)
}
function reviewShift(clip,mode,plate,sub,orbit,index){
 const crop=framing[clip.id],paired=document.body.dataset.paired==='true'
 const h=plate[3],w=plate[2],sw=sub[2],split=mode==='split'
 const cut=!paired&&w===960&&(split||(orbit.zoom===1&&!orbit.x))?(plate[0]?'left':'right'):''
 if(document.body.dataset.cut!==cut)document.body.dataset.cut=cut
 // Non-split modes normally contain the entire image. For tall screens,
 // expand into the empty side margins up to the same safe action width.
 const scale=!split&&crop&&!paired?Math.max(1,Math.min(w/crop[0],w*innerHeight/(h*innerWidth))):1
 if(scale!==apertureScale){
  apertureScale=scale
  document.body.style.setProperty('--aperture',(scale*100)+'vw')
 }
 if(!crop||paired||(!split&&scale===1&&w!==960))return orbit
 const ease=(a,b)=>{const t=Math.min(1,Math.max(0,(index-a)/(b-a)));return t*t*(3-2*t)}
 let [,cx,z=1,cy=plate[3]/2]=crop
 // Pan gently through long traversals, without moving individual joints.
 switch(clip.id){
  case 'sirocco-fire':cx-=29*ease(42,70);break
  case 'ash':cx+=189*(ease(59,81)-ease(83,102));break
  case 'vault':cx+=500*ease(0,68);break
  case 'dawn':cx+=-63*ease(16,40)+346*ease(52,83);break
  case 'slip':cx+=-100+232*ease(10,53);break
  case 'dive':cx+=293*ease(3,49)+442*ease(55,96);break
  case 'anvil':{
   // Widen just before each quick transition between takeoff, hang and
   // landing. The profile follows the approach from the side of its plate.
   const up=ease(24,33),down=ease(51,61)
   cx=plate[0]?322+165*ease(8,30)+118*ease(47,57):480+58*up-24*down
   cy=677-407*up+425*down
   z=1.50-.41*ease(23,30)+.785*ease(31,40)*(1-ease(45,55))+.436*ease(55,64)
   break
  }
  case 'nocturne':cx+=-90*ease(31,53)+115*ease(58,70)-176*ease(73,85)+46*ease(97,113);break
  case 'sorrel-pounce':cx-=104*(ease(54,76)-ease(93,114));break
 }
 const clamp=(a,high)=>Math.min(high,Math.max(-high,a))
 const x=clamp((w*.5-cx)*z/sw,(w*z/sw-1/scale)*.5)
 const y=clamp((h*.5-cy)*z/h,(z-1)*.5)
 return {...orbit,panX:orbit.x,panY:orbit.y,x:orbit.x+x*orbit.zoom,y:orbit.y+y*orbit.zoom,zoom:orbit.zoom*z}
}
function reviewTop(clip,mode,space){
 if(mode==='split'&&clip.id==='sirocco-fire')return space
 return space*.5
}

// Studio colour away from the subject. Continue just the cyclorama above
// and below the optical window. No reflection, blur, or video readback.
const edges={
 'sirocco-fire':['#83848f','#acacb5'], 'sirocco-launch':['#dddde1','#d3d2d7'],
 'vigil-toll':['#d6d6d6','#d7d7d7'],'vigil-eclipse':['#dcd9d9','#dad9d9'],'vigil-requiem':['#dddada','#dbd9d9'],
 storm:['#e0e0e0','#d9d9d9'], seal:['#e0e0e0','#d7d7d7'], anvil:['#eaeaeb','#dad8db'],
 combo:['#dddddf','#d2d1d3'], vesper:['#cbcdd3','#cbcdd3'], pirouette:['#d2d1d7','#d2d0d6'],
 'altai-leap':['#333e50,#3a4554,#394554,#394554,#323f50','#505c75,#58647c,#5c677f,#57627a,#4b5871','#364355,#3c495b,#3d495b,#3d4a5c,#374355','#566178,#5a657c,#5a647b,#5b667d,#566178'],
 'altai-prowl':['#405063,#425265,#3c4c5f','#5e6e8a,#65728d,#63718b,#60708b,#5b6a87','#3d4d62,#405065,#3d4d62','#62708a,#63728c,#62718b'],
 'caldera-bellow':['#95857b,#94837a,#97877b','#a3948a,#a6978d,#a5968c,#a39489,#9f9086'],
 'caldera-prowl':['#95857a,#958579,#96867a','#a09187,#a3948a,#a3948a,#9c8d83'],
 'sorrel-pounce':['#c1bdbc','#beb9b8'],'sorrel-invitation':['#c6c1c0','#bcb7b5'],
 nocturne:['#66666b,#78787d,#7b7a7f,#727277,#69686d','#76757a,#7e7e83,#818085,#7f7f84,#79797e','#68686d,#78787c,#7d7d81,#757579,#66666b','#76797a'],
 widow:['#857c77,#8a817a,#8b827b,#8a817b,#857d79','#aea9a6,#afa9a5,#ada6a3,#aea8a4,#aca5a1','#827a73,#867e77,#89817a,#89817a,#867e77','#b3aca8,#b8b1ac,#b6b0ab,#b1aaa5,#aca5a0'],
 star:['#e5e1de','#e5e1de'], felt:['#e5e3e3','#e2e1e1'],
 fold:['#5f7083','#5f7083'], sweep:['#627080','#627080'],
 rise:['#253143','#b2b9c4,#9ca8b7,#9aa6b5,#9ca8b7,#b2b9c4','#2a3446','#bbbfcb']
}
const gallery=['#263243','#b1b9c4,#a3aeb9,#a3aeb9,#a3aeb9,#b1b9c4','#2a3446','#bbbfcb']
const darkStudio=new Set(['altai-leap','altai-prowl','fold','sweep','arc','fan','rise'])
const ramp=row=>row.includes(',')?'linear-gradient(to right,'+row+')':'linear-gradient('+row+','+row+')'
let lastLayout='',apertureScale=1
function reviewPlate(clip,mode){
 const key=[clip.id,mode,document.body.dataset.difference,lensFrame.style.cssText,innerWidth,innerHeight].join('/')
 if(key===lastLayout)return
 lastLayout=key
 const style=getComputedStyle(paneModel)
 const pad=parseFloat(style.marginTop)||0
 const box=lensFrame.getBoundingClientRect(),area=paneModel.getBoundingClientRect()
 const top=Math.max(0,box.top-area.top+pad),bottom=Math.max(0,area.bottom-box.bottom)
 const v=edges[clip.id]||(clip.light?.preset==='gallery'?gallery:[])
 const bg=clip.background||'#d9d9da'
 const solid=Array.isArray(bg)?bg:[bg,bg]
 function paint(pane,first,last){
   pane.style.setProperty('--title-ink',darkStudio.has(clip.id)?'#fafafa':'#0d1017')
   const layers=[]
   if(top>.01)layers.push(ramp(first)+' center top / 100% '+(top+.5)+'px no-repeat')
   if(bottom>.01)layers.push(ramp(last)+' center bottom / 100% '+(bottom+.5)+'px no-repeat')
   const fill=pane===paneVideo&&box.width<area.width-.5
    ?'linear-gradient('+first.split(',')[0]+','+last.split(',')[0]+')'
    :matchedBackground.style.background
   layers.push(fill+' center '+top+'px / 100% '+box.height+'px no-repeat')
   pane.style.setProperty('--studio',layers.join(','))
 }
 const first=v[2]||solid[0],last=v[3]||solid.at(-1)
 paint(paneVideo,v[0]||first,v[1]||last)
 paint(paneModel,first,last)
}
// Patch owns the chooser. Avoid opening invisible menus, changing the
// material or losing the fire effect with an invisible toggle.
window.addEventListener('keydown',e=>{
 if(!e.metaKey&&!e.ctrlKey&&!e.altKey&&['[',']','?','/','c','p','f','l','y','h','w','m','i','o','u','g'].includes(e.key.toLowerCase()))e.stopImmediatePropagation()
},true)

