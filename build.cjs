// Build against the checked-in, streamable game and inspection resources.
// No CDN, service credentials, host name or installed dependencies.
'use strict'
const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const read=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const save=(p,body)=>{
 fs.mkdirSync(path.dirname(p),{recursive:true})
 fs.writeFileSync(p,body)
}
const json=(p,x)=>save(p,JSON.stringify(x,null,2)+'\n')
const takeList=JSON.parse(read('dist/inspector/takes.json'))
const {actors,packs}=JSON.parse(read('dist/arena/actors.json'))
const actions={
 'sirocco-fire':['Sirocco','Fire','J'], 'sirocco-launch':['Sirocco','Launch','I'],
 'vigil-toll':['Vigil','Toll','K'], 'vigil-requiem':['Vigil','Requiem','L'], 'vigil-eclipse':['Vigil','Eclipse','J'],
 storm:['Ninja','Storm','N'],lotus:['Ninja','Lotus','U'],twist:['Ninja','Twist','I'],vault:['Ninja','Vault','O'],
 bank:['Ninja','Bank','P'],dawn:['Ninja','Dawn','B'],seal:['Ninja','Seal','Y'],
 ash:['Ash','spin','L'],slip:['Ash','Slip','I'],mira:['Mira','kick','K'],anvil:['Mira','Anvil','I'],combo:['Mira','jab','J'],
 cyclone:['Volt','Cyclone','I'],'votive-crescent':['Votive','crescent','I'],
 'altai-leap':['Altai','signature','I'],'altai-prowl':['Altai','encore','O'],
 'caldera-bellow':['Caldera','signature','I'],'caldera-prowl':['Caldera','encore','O'],
 nocturne:['Nocturne','kick','K'],widow:['Widow','spin','L']
}
const cues={'sirocco-fire':45,'sirocco-launch':22,'vigil-toll':34,'vigil-eclipse':44,
 'vigil-requiem':36,storm:32,lotus:27,twist:28,vault:12,bank:24,dawn:32,seal:27,
 ash:61,slip:18,mira:41,anvil:18,combo:19,cyclone:39,'votive-crescent':52,'altai-leap':39,
 'altai-prowl':48,'caldera-bellow':43,'caldera-prowl':15,nocturne:20,widow:63}
const reel=JSON.parse(read('dist/inspector/clips.js').split(/=(.*)/s)[1].trim().replace(/;$/,''))
const items=takeList.map(t=>{
 const [actor,command,key]=actions[t.id]||[],data=actors.find(a=>a.id===actor)
 const clip=reel.clips.find(c=>c.id===t.id)
 const thumbnail='inspector/'+t.thumbnail
 if(fs.statSync('dist/'+thumbnail).size>49152)throw Error('Oversized: '+thumbnail)
 const move=t.label.slice(t.label.indexOf('·')+1).trim()
 const timing={angles:clip.views?.length||1,initial:clip.view==='both'?'both':clip.view===1?'second':'first',bones:clip.bones??null}
 if(!actor)return {...t,actor:null,thumbnail,move,name:clip.name,start:clip.start||0,group:'리그 스터디',...timing}
 if(!data||cues[t.id]==null)throw Error('Incomplete arena mapping for '+t.id)
 const cast=actor==='Mira'||actor==='Volt'||actor==='Ash'||actor==='Ninja'?'격투가':
 ['Vigil','Sirocco'].includes(actor)?'용과 기사':'Creatures'
 return {...t,actor,command,key,thumbnail,move,name:data.name,zone:data.zone,
  start:cues[t.id],...timing,group:cast,portrait:'arena/'+data.portrait}
})
// Every comparison uses the same calibrated inspector. The last group has
// no player controller. Play runs these performances as full-size 3D studies.
const featured=items
const hostClips=reel.clips
save('dist/inspector/featured.js','window.MotionReel='+JSON.stringify({...reel,clips:hostClips})+';\n')
const essential=true
const choices=(id,label,options,value,hint)=>({id,label,type:'choice',options,default:value,essential,hint})
const controls=[
 choices('take','Performance',featured.map(t=>({value:t.id,label:t.label,image:t.thumbnail,group:t.group})),
  'sirocco-fire','비교할 동작을 고르세요. 게임 동작 25개는 아레나 조작이 있고, 리그 스터디는 3D로 재생됩니다.'),
 choices('view','View',[
  {value:'split',label:'나란히'},{value:'solo',label:'3D'},{value:'play',label:'플레이'},
  {value:'ghost',label:'겹치기'},{value:'wipe',label:'와이프'},{value:'difference',label:'차이'}
 ],'split','리그를 끌어 회전하세요. 더블클릭하면 초기화됩니다. 플레이는 게임 동작이면 아레나를 열고, 리그 스터디면 3D로 재생합니다.'),
 {id:'bones',label:'골격',type:'toggle',default:false,essential,hint:'움직이는 메시에서 관절을 확인합니다.'},
 {id:'paused',label:'일시정지',type:'toggle',default:false,essential,hint:'어느 화면이든 멈출 수 있고, 모델은 계속 회전시킬 수 있습니다.'},
 {id:'frame',label:'프레임',type:'number',default:45,min:0,max:Math.max(...featured.map(t=>t.frames-1)),step:1,essential,
  hint:'매칭 테이크를 24fps로 훑습니다. 짧은 테이크는 마지막 프레임에서 멈춥니다. 아레나에서 훑으면 비교 화면으로 돌아옵니다.'},
 {id:'angle',label:'원본 카메라',type:'choice',default:'first',
  options:[{value:'first',label:'첫 번째'},{value:'second',label:'두 번째'},{value:'both',label:'둘 다'}],
  hint:'테이크 11개에는 같은 자세를 찍은 두 시점이 있습니다. 나머지는 카메라가 하나입니다. 3D 모델을 끌어 어느 각도에서든 확인하세요.'},
 {id:'speed',label:'재생 속도',type:'choice',default:'1',options:[{value:'1',label:'1×'},{value:'0.5',label:'½×'},{value:'0.25',label:'¼×'}],
  hint:'매칭 영상과 리그를 함께 재생하는 속도입니다. 게임 동작은 자체 타이밍을 씁니다.'}
]
const pose=(id,label,take,frame,bones,paused,view='split',speed='1')=>({
 id,label,values:{take,view,frame,bones,paused,angle:'first',speed}
})
const block={controls,presets:[
 pose('wings','날개 골격','sirocco-fire',78,true,true),
 pose('hand','손가락 동작','star',18,true,false,'split','0.5'),
 pose('spider','거미 점프','nocturne',25,true,false),
 pose('wall','벽 반동 공중제비','bank',24,false,false,'play')
],triggers:[
 {id:'replay',label:'동작 다시 보기',hint:'원본과 매칭 영상을 다시 재생하거나 아레나에서 동작을 반복합니다.'},
 {id:'reset',label:'카메라 초기화',hint:'일치 시점으로 되돌리거나 플레이어를 시작 지점으로 옮깁니다.'}
]}
const manifest={project:'blendi/motion-lab',version:'1.0.0',channel:'private',files:'dist',recipe:{mode:'browser',block}}
json('patch.json',manifest)
const catalog=Object.fromEntries(actors.map(({id})=>[id,Object.fromEntries(
 ['hero','gaits','anchors','signature','silk','guide'].filter(k=>packs[id][k]).map(k=>[k,packs[id][k]])
)]))
json('dist/library.json',catalog)
json('dist/performances.json',reel.clips.map(c=>({id:c.id,name:c.name,action:c.action,web:c.web})))

for(const p of ['index.html','lab.js','shell.css','patch-block.classic.js','stage.css','stage.js','mobile.css'])save('dist/'+p,read('host/'+p))
// The desktop viewer also runs on its own. Patch gets a stage-only page
// with the same renderer and controls supplied by the page around it.
const decoder=read('dist/inspector/stream.js').split('  function decode(data){')[1]?.split('  function coat(')[0]
if(!decoder||!decoder.includes('return targets'))throw Error('Inspector decoder changed')
save('dist/portable.js',read('host/portable.js').replace('/* include MOR1 decoder */','function decode(data){'+decoder))
const inspect=read('dist/inspector/index.html')
if(!inspect.includes('../mobile.css'))save('dist/inspector/index.html',inspect.replace('</head>','<link rel="stylesheet" href="../mobile.css">\n</head>'))
const page=read('dist/inspector/index.html').replace('</head>','<link rel="stylesheet" href="../stage.css">\n</head>')
 .replace('<script src="clips.js"></script>', '<script src="featured.js"></script>')
 .replace('<body data-mode=', '<body class="stage-only" data-mode=')
 .replace('<script src="player.js"></script>', '<script src="../stage.js"></script>\n<script src="stage-player.js"></script>')
if(!page.includes('stage-only'))throw Error('Inspector mount not found')
save('dist/inspector/block.html',page)
const paths=['inspector/index.html','inspector/block.html',...actors.map(a=>'arena/'+a.id+'.html')]
const pages=Object.fromEntries(paths.map(p=>[p,read('dist/'+p)]))
save('dist/catalog.js','window.MOTION_DATA='+JSON.stringify({items,block,catalog})+';\nwindow.MOTION_PAGES='+JSON.stringify(pages)+';\n')
let player=read('dist/inspector/player.js')
if(!player.includes('function toolboxShare(')){
 const cut=player.indexOf(' function frameLink(){')
 if(cut<0)throw Error('Missing share route')
 const link=` function toolboxShare(take){
   const url=new URL('../',location.href)
   const link=new URLSearchParams({take,frame:String(frame),angle:pair?'both':activeView===1?'second':'first'})
   if(mode!=='split')link.set('view',difference?'difference':mode)
   if(rate!==1)link.set('rate',rate)
   if(stage.skeleton)link.set('bones','1')
   url.search=link.toString()
   return url.href
 }
 function frameLink(){
   if(window.parent!==window)return toolboxShare(clip.id)`
 player=player.replace(' function frameLink(){',link)
 save('dist/inspector/player.js',player)
}
player=player.replace('new URLSearchParams(location.search)','new URLSearchParams(new URL(document.baseURI).search)').replaceAll('location.href','document.baseURI')
save('dist/inspector/player.js',player)
for(const [look,put] of [
 ['const focus=pair||clip.overrun?1:views[activeView]?.focus||clip.focus||1',
  'const focus=pair||clip.overrun?1:window.reviewFocus(clip,views[activeView]?.focus||clip.focus||1)'],
 ['const zoomX=referenceView.zoom*crop[2]/visibleCrop[2]','const projection=window.reviewShift(clip,mode,crop,visibleCrop,referenceView,frame),zoomX=projection.zoom*crop[2]/visibleCrop[2]'],
 ['const u=(.5+referenceView.x-zoomX*.5)*span,v=(.5+referenceView.y-referenceView.zoom*.5)*high','const u=(.5+projection.x-zoomX*.5)*span,v=(.5+projection.y-projection.zoom*.5)*high'],
 ['span*zoomX,high*referenceView.zoom','span*zoomX,high*projection.zoom'],
 ['top:((f.parentElement.clientHeight-renderHeight)*.5)','top:window.reviewTop(clip,mode,f.parentElement.clientHeight-renderHeight)'],
 ['boxTop=(h-renderHeight)/2','boxTop=window.reviewTop(clip,mode,h-renderHeight)'],
 ['stage.render(frame,camera,visibleCrop,orbit,pair,stacked,mode', 'stage.render(frame,camera,visibleCrop,window.reviewShift(clip,mode,crop,visibleCrop,orbit,frame),pair,stacked,mode'],
 ['presentedFrame=frame','window.reviewPlate(clip,mode,frame,n);presentedFrame=frame']
]){
 if(!player.includes(look))throw Error('Viewer changed: '+look)
 player=player.replace(look,put)
}
save('dist/inspector/stage-player.js',player)
console.log(items.length,'performances,',actors.length,'actors,',controls.length,'controls.')

