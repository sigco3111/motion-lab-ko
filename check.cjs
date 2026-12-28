// Run with plain Node from a freshly extracted copy, without installing dependencies.
'use strict'
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {actors,clips,game,study}=require('./export.cjs')
const {packs}=require('./dist/arena/actors.json')
const preview=require('./serve.cjs')
const root=path.join(__dirname,'dist')
function checkFile(dir,name,expected){
 const file=path.resolve(root,dir,name)
 assert.ok(file.startsWith(root+path.sep),name)
 const actual=fs.statSync(file).size
 assert.ok(actual>0)
 if(expected!=null)assert.equal(actual,expected,name)
 return actual
}
function inspect(bytes){
 assert.equal(bytes.readUInt32LE(0),0x46546c67)
 assert.equal(bytes.readUInt32LE(4),2)
 assert.equal(bytes.readUInt32LE(8),bytes.length)
 const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
 assert.ok(doc.animations.length&&doc.skins.length)
 assert.ok(doc.materials?.length,'Missing materials')
 assert.ok((doc.images||[]).every(i=>i.bufferView!==undefined))
 for(const seq of doc.animations)assert.ok(seq.channels.length)
 return doc.animations.length
}
async function main(){
 const taken=new Set()
 for(const t of clips){
   assert.ok(!taken.has(t.id));taken.add(t.id)
   checkFile('inspector',t.video)
   checkFile('inspector',t.thumbnail)
   if(t.motionBounds){
     const {lo,scale,stride,hull}=t.motionBounds
     assert.ok(Number.isInteger(stride)&&stride>0&&lo.length===3&&scale.length===3)
     assert.ok(lo.every(Number.isFinite)&&scale.every(x=>Number.isFinite(x)&&x>0))
     const data=Buffer.from(hull,'base64')
     let at=0,count=0
     while(at<data.length){
       const n=data.readUInt16LE(at)
       assert.ok(n>0)
       at+=2+n*6;count++
     }
     assert.equal(at,data.length,t.id)
     assert.ok((count-1)*stride>=t.frames-1,t.id)
   }
   const bank=t.web
   for(const spec of [bank.body,bank.shapes,...bank.images])if(spec)checkFile('inspector',spec.file,spec.wire)
 }
 for(const pack of Object.values(packs))for(const f of Object.values(pack))checkFile('arena',f.url,f.size)
 const controls=require('./patch.json').recipe.block.controls
 const featured=JSON.parse(fs.readFileSync(path.join(root,'inspector/featured.js'),'utf8').split(/=(.*)/s)[1].trim().replace(/;$/,''))
 const ids=controls.find(c=>c.id==='take').options.map(v=>v.value)
 assert.deepEqual(ids,featured.clips.map(c=>c.id))
 assert.deepEqual(featured.clips,clips.filter(t=>ids.includes(t.id)))
 assert.ok(ids.every(id=>taken.has(id)))
 assert.ok(fs.readFileSync(path.join(root,'inspector/block.html'),'utf8').includes('src="featured.js"'))
 const full=process.argv.includes('--all')
 let actions=0
 for(const x of actors){
   checkFile('arena',x.id+'.html')
   if(full||x.id==='Sirocco')actions+=inspect(game(x.id)[x.id+'.glb'])
 }
 for(const c of clips)if(full||c.id==='ash')assert.equal(inspect(await study(c.id)),1)
 const server=preview(root)
 await new Promise(r=>server.listen(0,'127.0.0.1',r))
 try{
   const base='http://127.0.0.1:'+server.address().port+'/'
   const res=await fetch(base+'inspector/'+clips[0].video,{headers:{Range:'bytes=16-31'}})
   assert.equal(res.status,206)
   assert.equal((await res.arrayBuffer()).byteLength,16)
   assert.equal((await fetch(base,{method:'HEAD'})).status,200)
   assert.equal((await fetch(base+'package.json')).status,404)
 }finally{server.close()}
 console.log('Verified',clips.length,'takes,',actors.length,'arena characters, assets, MP4 seeking and',
     full?'all exports ('+actions+' game clips).':'representative GLB exports. Use --all for every rig.')
}
main().catch(e=>{console.error(e);process.exitCode=1})
