#!/usr/bin/env node
// No packages needed. This exporter reads only the local release.
'use strict'
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const arena=path.join(__dirname,'dist/arena'),inspector=path.join(__dirname,'dist/inspector')
const {unpack,prepareGame}=require('./dist/portable.js')
const library=require('./dist/library.json')
const {actors}=require('./dist/arena/actors.json')
const text=p=>fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')
const {clips}=JSON.parse(text(path.join(inspector,'clips.js')).split(/=(.*)/s)[1].trim().replace(/;$/,''))
const inside=(dir,file)=>{
 const name=path.resolve(dir,file)
 if(!name.startsWith(dir+path.sep))throw Error('File outside the asset directory.')
 return name
}
function bytes(name,size){
 const data=fs.readFileSync(inside(inspector,name))
 if(size==null)return data
 const a=zlib.gunzipSync(data,{maxOutputLength:size})
 if(a.byteLength!==size)throw Error('Incomplete data for '+name)
 return a
}
const resolveActor=name=>actors.find(x=>[x.name,x.id].map(s=>s.toLowerCase()).includes(name.toLowerCase()))
async function study(name,progress){
 const clip=clips.find(c=>c.id===name)
 if(!clip)throw Error('Unknown take. Run node export.cjs list')
 const data=await unpack(clip,bytes,progress)
 return Buffer.concat(data)
}
function game(id){
 const actor=resolveActor(id)
 if(!actor)throw Error('Unknown character. Run node export.cjs list')
 const files={}
 for(const [k,p]of Object.entries(library[actor.id])){
    const src=fs.readFileSync(inside(arena,p.url))
    if(src.length!==p.size)throw Error('Incomplete asset')
    const name=actor.id+(k==='hero'?'':'-'+k)+'.'+(p.type==='bytes'?'bin':p.type)
    const raw=zlib.gunzipSync(src)
    files[name]=k==='hero'?Buffer.concat(prepareGame(raw,actor.id)):raw
 }
 return files
}
async function run(){
 const [cmd='list',name,folder='exports']=process.argv.slice(2)
 if(cmd==='list'){
   console.log('Study clips\n'+clips.map(s=>'  '+s.id.padEnd(19)+s.name+' / '+s.action).join('\n'))
   console.log('\nGame characters\n  '+actors.map(a=>a.id).join(', '))
   console.log('\nnode export.cjs study ash [folder]\nnode export.cjs game Sirocco [folder]')
   return
 }
 if(!['study','game'].includes(cmd)||!name)throw Error('Use node export.cjs list for valid IDs.')
 const dir=path.resolve(folder)
 const files=cmd==='game'?game(name):{[name+'-study.glb']:await study(name)}
 fs.mkdirSync(dir,{recursive:true})
 for(const key of Object.keys(files)){
   if(fs.existsSync(inside(dir,key)))throw Error('File already exists. Choose a new folder for '+key)
 }
 for(const [key,content] of Object.entries(files)){
   fs.writeFileSync(inside(dir,key),content,{flag:'wx'})
   console.log(key,(content.length/1048576).toFixed(1),'MiB')
 }
}
module.exports={study,game,clips,actors}
if(require.main===module)run().catch(e=>{console.error(e.message);process.exitCode=1})
