// Rebuild browser-side code only. Assets, camera calibration and clips are data.
'use strict'
const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild')
process.chdir(__dirname)
const text=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const dir='dist/arena'
const alias=p=>path.resolve(p)
const extra=process.argv.includes('--readable')
const bundle=(input,output,opt={})=>esbuild.build({
  absWorkingDir:__dirname,entryPoints:[input],bundle:true,format:'iife',
  minify:!extra,legalComments:'inline',outfile:output,target:'es2021',logLevel:'warning',...opt
})
const morphMemory={
 name:'release-upload-buffer',
 setup(b){
  b.onLoad({filter:/[\\/]three[\\/]build[\\/]three\.module\.js$/},async x=>{
    // This renderer can keep many poses on one large vertex set. The GPU
    // owns the uploaded texture. The source attributes remain available.
    const source=text(x.path)
    const line='const texture = new DataArrayTexture( buffer, width, height, morphTargetsCount );'
    if(source.split(line).length!==2)throw Error('Use Three r170 for the inspector.')
    return {contents:source.replace(line,line+'\ntexture.onUpdate = function ( tex ) { tex.image.data = null; tex.onUpdate = null; };'),loader:'js'}
  })
 }
}
async function build(){
 const {actors,runway,packs}=require('./dist/arena/actors.json')
 const html=text('play/src/index.html')
 if(!packs||actors.some(a=>!packs[a.id]))throw Error('Missing arena packs')
 const write=(file,body)=>fs.writeFileSync(path.join(dir,file),body)
 for(const a of actors){
   let page=html.replace('<html lang="en">','<html lang="en" data-actor="'+a.id+'">')
      .replace(/<title>.+?<\/title>/,'<title>'+a.name+' · '+a.zone+' · Skyhook</title>')
   if(a.special)page=page.replace('src="skyhook.js"','src="'+a.id+'.js"')
   write(a.id+'.html',page)
   if(!a.beast)write(a.id+'-Run.html',page.replace('data-actor=','data-runway="true" data-actor=').replace('Sparring deck','Windway'))
   if(a.id==='Mira')write('index.html',page)
 }
 write('main.css',text('play/src/main.css'))
 write('cargo.js','globalThis.DECK_ASSETS={};globalThis.SKYHOOK='+JSON.stringify({actors,runway,packs})+';')
 await bundle('play/src/main.js',dir+'/skyhook.js',{alias:{
    'target-control':alias('play/target/target.js'),soundscape:alias('play/audio/audio.js')
 }})
 for(const a of actors.filter(a=>a.special))await bundle('play/'+a.entry,dir+'/'+a.id+'.js')
 await bundle('viewer/bundle-entry.js','dist/inspector/vendor/three-motion.js',{globalName:'T',plugins:[morphMemory]})
 await bundle('viewer/pyre/study.js','dist/inspector/pyre.js',{globalName:'MotionPyre',alias:{three:alias('viewer/pyre/three-global.js')}})
 await bundle('viewer/rigView.js','dist/inspector/rig.js',{globalName:'MotionRig'})
 require('./build.cjs')
 console.log('Ready to preview with node serve.cjs')
}
build().catch(e=>{console.error(e.message);process.exitCode=1})
