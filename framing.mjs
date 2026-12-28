// Optional offline preparation for the free camera. Requires npm ci.
// Never edits rigs or source footage. Rebuilds the requested envelopes in
// dist/inspector/clips.js and refreshes the block with node build.cjs.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import * as THREE from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import kit from './export.cjs'

// Build a compact envelope for the free camera. Points are selected on
// the posed skinned surfaces, in the same space as the reference lenses.
function support(seq) {
 const dir=[]
 for(let n=0;n<3;n++)for(const k of [-1,1]){
   const t=[0,0,0];t[n]=k;dir.push(t)
 }
 for(let n=0;n<64;n++){
   const a=n*Math.PI*(3-Math.sqrt(5))
   const h=1-2*((n+.5)/64),r=Math.sqrt(1-h*h)
   dir.push([Math.cos(a)*r,h,Math.sin(a)*r])
 }
 // At 24 fps these windows are half a second wide with a sample every eighth of a second.
 const stride=3
 let lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v)
 const bank=seq.map(p=>{
  const part=new Float32Array(dir.length*3)
  dir.forEach(([x,y,z],d)=>{
    let peak=-Infinity,key=-1
    for(let i=0;i<p.length;i+=3){
      const m=x*p[i]+y*p[i+1]+z*p[i+2]
      if(m>peak){peak=m;key=i}
    }
    for(let j=0;j<3;j++){
      const c=part[3*d+j]=p[key+j]
      lo[j]=Math.min(lo[j],c);hi[j]=Math.max(hi[j],c)
    }
  })
  return part
 })
 const scale=lo.map((c,k)=>(hi[k]-c||1)/65535)
 const hull=[]
 for(let i=0;i<seq.length+stride-1;i+=stride){
   const keep=new Map()
   dir.forEach(([x,y,z],d)=>{
     let peak=-Infinity,index=-1
     for(let j=Math.max(0,i-6);j<=Math.min(bank.length-1,i+6);j++){
       const p=bank[j],a=3*d
       const m=x*p[a]+y*p[a+1]+z*p[a+2]
       if(m>peak){peak=m;index=j}
     }
     const values=Array.from(bank[index].subarray(d*3,d*3+3),(v,k)=>Math.round((v-lo[k])/scale[k]))
     keep.set(values.join('/'),values)
   })
   hull.push(keep.size)
   for(const xyz of keep.values())hull.push(...xyz)
 }
 const raw=Buffer.alloc(hull.length*2)
 hull.forEach((x,j)=>raw.writeUInt16LE(x,j*2))
 return {stride,lo,scale,hull:raw.toString('base64')}
}

function landmarks(scene) {
  const meshes=[]
  scene.traverse(obj=>{if(obj.isMesh)meshes.push(obj)})
  const total=meshes.reduce((n,m)=>n+Math.sqrt(m.geometry.attributes.position.count),0)
  const points=[]
  for(const mesh of meshes){
    const pos=mesh.geometry.attributes.position,n=pos.count
    const step=Math.max(1,Math.floor(total*Math.sqrt(n)/2450))
    const picks=new Set()
    const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),tips=[]
    for(let i=0;i<n;i+=step)picks.add(i)
    for(let i=0;i<n;i++){
      for(let k=0;k<3;k++){
        const x=pos.getComponent(i,k)
        if(x<lo[k]){lo[k]=x;tips[k]=i}
        if(x>hi[k]){hi[k]=x;tips[k+3]=i}
      }
    }
    for(const i of tips)picks.add(i)
    for(const i of picks)points.push([mesh,i])
  }
  const p=new THREE.Vector3()
  return ()=>{
    const packed=new Float32Array(points.length*3)
    points.forEach(([mesh,i],j)=>mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).toArray(packed,j*3))
    return packed
  }
}

async function bake(clip){
  const glb=await kit.study(clip.id)
  const loader=new GLTFLoader()
  // Only vertex positions and skin weights matter for this pass.
  loader.register(()=>({name:'BoundsOnly',loadTexture:()=>Promise.resolve(new THREE.Texture())}))
  const {scene,animations}=await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),'')
  const mix=new THREE.AnimationMixer(scene),anim=animations[0],action=mix.clipAction(anim)
  action.setLoop(THREE.LoopOnce,1)
  action.clampWhenFinished=true
  action.reset().play()
  action.paused=true
  const sample=landmarks(scene)
  const poses=[]
  for(let f=0;f<clip.frames;f++){
    const seconds=(clip.modelStart??0)+(f/clip.fps)*(clip.modelSpeed??1)
    action.time=Math.max(0,Math.min(Math.fround(seconds),anim.duration))
    action.enabled=true
    mix.update(0)
    scene.updateMatrixWorld(true)
    poses.push(sample())
  }
  return support(poses)
}

const selected=new Set(process.argv.slice(2))
const src=new URL('dist/inspector/clips.js',import.meta.url)
const reel=JSON.parse(readFileSync(src,'utf8').split(/=(.*)/s)[1].trim().replace(/;$/,''))
for(const id of selected)if(!reel.clips.some(c=>c.id===id))throw Error('No such motion '+id)
for(const c of reel.clips){
  if(selected.size&&!selected.has(c.id))continue
  c.motionBounds=await bake(c)
  console.log('Framed',c.id,c.frames,'poses')
}
writeFileSync(src,'window.MotionReel='+JSON.stringify(reel)+';\n')
execFileSync(process.execPath,[fileURLToPath(new URL('build.cjs',import.meta.url))],{stdio:'inherit'})

