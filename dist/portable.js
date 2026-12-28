
'use strict'
// Rebuild a portable, ordinary glTF 2.0 file from an inspection take.
// The companion decoder comes from inspector/stream.js at build time.
;((root)=>{
 const fail=m=>{throw Error(m)}
 function decode(data){
    const u32=new Uint32Array(data), f32=new Float32Array(data)
    const targets={}
    if(u32[0]!==0x31524f4d)fail('Unknown animation compression.')
    let cursor=2
    for(let group=0;group<u32[1];group++){
      const key=u32[cursor++]+':'+u32[cursor++]
      const n=u32[cursor++],shapeCount=u32[cursor++],mask=u32[cursor++]
      if(n<1||n>5e6||shapeCount<1||shapeCount>512)fail('Invalid shape bank size.')
      const order=u32.subarray(cursor,cursor+n)
      cursor+=n
      const tmp=new Int16Array(3*n)
      const codes=new Uint32Array(4*n)
      const channels=targets[key]={}
      for(const field of ['position','normal']){
        if(field==='normal'&&!(mask&2))continue
        const bank=channels[field]=[]
        for(let t=0;t<shapeCount;t++){
          const scale=f32[cursor++],len=u32[cursor++],over=u32[cursor++],live=u32[cursor++]
          if(!len){bank.push(null);continue}
          if(len>n||live>n||over>len*4||cursor+len+over>u32.length)fail('Corrupt shape stream.')
          const packed=new Uint8Array(data,4*cursor,len*4)
          cursor+=len
          const end=cursor+over
          for(let i=0;i<packed.length;i++){
            const a=packed[i]
            codes[i]=a===255?u32[cursor++]:a
          }
          if(end!==cursor)fail('Shape stream is out of sync.')
          tmp.fill(0)
          let x=0,y=0,z=0,from=0,next=-1
          for(let j=0;j<=len;j++){
            next=j===len?n:next+codes[j]
            if(x||y||z)for(let i=from;i<next;i++){
              const k=3*order[i]
              tmp[k]=x;tmp[k+1]=y;tmp[k+2]=z
            }
            if(j===len)break
            const a=codes[j+len],b=codes[j+len*2],c=codes[j+len*3]
            x+=(a>>>1)^-(a&1)
            y+=(b>>>1)^-(b&1)
            z+=(c>>>1)^-(c&1)
            from=next
          }
          if(live>.52*n)bank.push({delta:tmp.slice(),idx:null,scale})
          else{
            const idx=n<65536?new Uint16Array(live):new Uint32Array(live)
            const delta=new Int16Array(3*live)
            let o=0,q=0
            for(let j=0,k=0;j<n;j++,k+=3)if(tmp[k]||tmp[k+1]||tmp[k+2]){
              idx[o++]=j
              delta[q++]=tmp[k];delta[q++]=tmp[k+1];delta[q++]=tmp[k+2]
            }
            if(o!==live)fail('Shape vertex count mismatch.')
            bank.push({delta,idx,scale})
          }
        }
      }
      if(mask&4){
        const count=u32[cursor++],size=3*(shapeCount+1)*count
        if(!count||count>n||!channels.normal||cursor+count+size>u32.length)fail('Corrupt hand normals.')
        const idx=u32.slice(cursor,cursor+count)
        cursor+=count
        if(idx[count-1]>=n)fail('Invalid normal index.')
        channels.normal.exact={idx,values:f32.slice(cursor,cursor+size)}
        cursor+=size
      }
    }
    if(cursor!==u32.length)fail('Unexpected trailing animation data.')
    return targets
  }

 const u8=x=>new Uint8Array(x.buffer,x.byteOffset,x.byteLength)
 const word=(...v)=>u8(new Uint32Array(v))
 function parse(buf){
   const bytes=new DataView(buf.buffer,buf.byteOffset,buf.byteLength)
   if(bytes.getUint32(0,true)!==0x46546c67||bytes.getUint32(4,true)!==2||bytes.getUint32(8,true)!==buf.length)fail('Invalid GLB body')
   const end=20+bytes.getUint32(12,true)
   const json=JSON.parse(new TextDecoder().decode(buf.subarray(20,end)))
   const data=buf.subarray(end+8)
   if(data.byteLength!==bytes.getUint32(end,true)||data.byteLength%4)fail('Invalid binary chunk')
   return [json,data]
 }
 function restore(bank,n,t,delta=false){
   const item=bank[t],output=new Float32Array(n*3)
   if(item){
     const {idx,scale,delta:q}=item
     if(idx){
       for(let i=0,j=0;i<idx.length;i++){
         const p=3*idx[i]
         output[p]=q[j++]*scale
         output[p+1]=q[j++]*scale
         output[p+2]=q[j++]*scale
       }
     }else{
       if(q.length!==output.length)fail('Delta length mismatch')
       for(let j=0;j<q.length;j++)output[j]=q[j]*scale
     }
   }
   if(delta&&bank.exact)applyExact(output,bank,t)
   return output
 }
 function applyExact(dst,bank,index){
   const {idx,values}=bank.exact
   for(let i=0;i<idx.length;i++){
     const a=(i*(bank.length+1)+index+1)*3
     dst.set(values.subarray(a,a+3),idx[i]*3)
   }
 }
 function vectors(json,bin,id){
   const a=json.accessors[id],v=json.bufferViews[a.bufferView]
   const size=a.type==='VEC4'?4:3
   const out=new Float32Array(a.count*size)
   if(a.componentType!==5122||!a.normalized)fail('Expected a packed unit vector')
   const array=new Int16Array(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),v.byteLength/2)
   const stride=v.byteStride?v.byteStride/2:size
   for(let i=0,j=0;i<a.count;i++)for(let k=0;k<size;k++)out[j++]=Math.max(-1,array[i*stride+k]/32767)
   return out
 }
 function boundsAndCount(vector,n){
   let x=Infinity,y=x,z=x,u=-x,v=u,w=u,count=0
   for(let i=0;i<vector.length;i+=3){
     const a=vector[i],b=vector[i+1],c=vector[i+2]
     if(a||b||c)count++
     x=Math.min(x,a);y=Math.min(y,b);z=Math.min(z,c)
     u=Math.max(u,a);v=Math.max(v,b);w=Math.max(w,c)
   }
   return {min:[x,y,z],max:[u,v,w],count}
 }
 function makeWriter(doc,buf){
   const parts=[buf]
   let total=buf.byteLength
   function append(data,target){
      const length=data.byteLength
      const spec={buffer:0,byteOffset:total,byteLength:length}
      if(target)spec.target=target
      const k=doc.bufferViews.push(spec)-1
      parts.push(data)
      total+=length
      if(total%4){const m=4-total%4;parts.push(new Uint8Array(m));total+=m}
      return k
   }
   function target(data,isPosition){
      const count=data.length/3
      const out={componentType:5126,type:'VEC3',count}
      const result=boundsAndCount(data)
      if(isPosition){out.min=result.min;out.max=result.max}
      const n=result.count
      if(n&&n<count*.64){
        const idx=count>65535?new Uint32Array(n):new Uint16Array(n)
        const values=new Float32Array(n*3)
        for(let i=0,j=0;i<count;i++){
          const p=i*3
          if(data[p]||data[p+1]||data[p+2]){
             idx[j]=i
             values[j*3]=data[p];values[j*3+1]=data[p+1];values[j*3+2]=data[p+2]
             j++
          }
        }
        out.sparse={count:n,indices:{bufferView:append(u8(idx)),componentType:idx.BYTES_PER_ELEMENT===4?5125:5123},values:{bufferView:append(u8(values))}}
      }else if(n)out.bufferView=append(u8(data),34962)
      return doc.accessors.push(out)-1
   }
   function finish(kind='study'){
      doc.buffers[0].byteLength=total
      doc.asset.generator='모션 랩 / '+kind+' export'
      for(const key of ['extensionsUsed','extensionsRequired']){
        if(doc[key])doc[key]=doc[key].filter(x=>x!=='KHR_mesh_quantization')
        if(!doc[key]?.length)delete doc[key]
      }
      let json=new TextEncoder().encode(JSON.stringify(doc))
      if(json.length%4){const aligned=new Uint8Array(json.length+4-json.length%4);aligned.fill(32);aligned.set(json);json=aligned}
      const length=28+json.length+total
      return [word(0x46546c67,2,length,json.length,0x4e4f534a),json,word(total,0x004e4942),...parts]
   }
   return {append,target,finish}
 }

 // Some exports retain nonzero padding indices in slots that have zero
 // influence. Clearing the unused slot leaves the deformed pose unchanged.
 function rawView(doc,bin,id,n){
    const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
    const C=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType]
    if(!C||v.byteStride&&v.byteStride!==n*C.BYTES_PER_ELEMENT)fail('Unexpected vertex layout')
    return new C(bin.buffer,bin.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*n)
 }
 function prepareSkin(doc,bin){
   const seen=new Set()
   for(const mesh of doc.meshes)for(const {attributes:a} of mesh.primitives){
     if(a.JOINTS_0==null||seen.has(a.JOINTS_0))continue
     const joints=rawView(doc,bin,a.JOINTS_0,4),weights=rawView(doc,bin,a.WEIGHTS_0,4)
     for(let i=0;i<joints.length;i++)if(weights[i]===0)joints[i]=0
     seen.add(a.JOINTS_0)
   }
 }
 // Supply tangents on Sirocco's two surfaces so an importer doesn't have
 // to derive a basis at runtime. Work on shared vertex sets together.
 function addTangents(doc,bin,append,normals){
   const sets=new Map()
   for(const m of doc.meshes)for(const p of m.primitives){
     const a=p.attributes
     if(a.TANGENT!=null||a.TEXCOORD_0==null||!doc.materials?.[p.material]?.normalTexture)continue
     const key=[a.POSITION,a.NORMAL,a.TEXCOORD_0].join('/')
     if(!sets.has(key))sets.set(key,[])
     sets.get(key).push(p)
   }
   for(const group of sets.values()){
     const attr=group[0].attributes
     const pos=rawView(doc,bin,attr.POSITION,3)
     const nor=normals.get(attr.NORMAL)||rawView(doc,bin,attr.NORMAL,3)
     const uv=rawView(doc,bin,attr.TEXCOORD_0,2)
     const a=new Float64Array(pos.length),b=new Float64Array(pos.length)
     const count=pos.length/3
     for(const p of group){
       const idx=rawView(doc,bin,p.indices,1)
       for(let i=0;i<idx.length;i+=3){
         const u=idx[i],v=idx[i+1],w=idx[i+2]
         const su=uv[2*v]-uv[2*u],sv=uv[2*w]-uv[2*u]
         const tu=uv[2*v+1]-uv[2*u+1],tv=uv[2*w+1]-uv[2*u+1]
         const det=su*tv-sv*tu
         if(Math.abs(det)<1e-14)continue
         for(let k=0;k<3;k++){
           const x=pos[3*v+k]-pos[3*u+k],y=pos[3*w+k]-pos[3*u+k]
           const dx=(x*tv-y*tu)/det,dy=(y*su-x*sv)/det
           a[3*u+k]+=dx;a[3*v+k]+=dx;a[3*w+k]+=dx
           b[3*u+k]+=dy;b[3*v+k]+=dy;b[3*w+k]+=dy
         }
       }
     }
     const out=new Float32Array(4*count)
     for(let j=0,i=0;j<count;j++,i+=3){
       const nx=nor[i],ny=nor[i+1],nz=nor[i+2]
       const d=(a[i]*nx+a[i+1]*ny+a[i+2]*nz)/Math.max(1e-15,nx*nx+ny*ny+nz*nz)
       let x=a[i]-nx*d,y=a[i+1]-ny*d,z=a[i+2]-nz*d,r=Math.hypot(x,y,z)
       if(r<1e-9){
          if(Math.abs(nx)>.7){x=-ny;y=nx;z=0}else{x=0;y=-nz;z=ny}
          r=Math.hypot(x,y,z)
          if(r<1e-9){x=1;y=z=0;r=1}
       }
       out[4*j]=x/r;out[4*j+1]=y/r;out[4*j+2]=z/r
       out[4*j+3]=(ny*z-nz*y)*b[i]+(nz*x-nx*z)*b[i+1]+(nx*y-ny*x)*b[i+2]<0?-1:1
     }
     const tangent=doc.accessors.push({bufferView:append(u8(out),34962),type:'VEC4',componentType:5126,count})-1
     for(const p of group)p.attributes.TANGENT=tangent
   }
 }
 function prepareGame(buffer,id){
   if(id!=='Votive'&&id!=='Sirocco')return [buffer]
   const [doc,bin]=parse(buffer)
   prepareSkin(doc,bin)
   if(id==='Votive')return [buffer]
   const {append,finish}=makeWriter(doc,bin)
   addTangents(doc,bin,append,new Map())
   return finish('game')
 }

 async function unpack(clip,read,report=()=>{},tick=async()=>{}){
   const {body,shapes}=clip.web
   const source=await read(body.file,body.size)
   const [doc,bin]=parse(source)
   prepareSkin(doc,bin)
   // Some exports group the rig and its skinned body under one empty.
   // Promote the body only for static identity roots. Transformed or
   // animated parents must keep their original hierarchy.
   const animated=new Set((doc.animations||[]).flatMap(a=>a.channels.map(c=>c.target.node)))
   for(const scene of doc.scenes||[]){
     for(const root of [...(scene.nodes||[])]){
       const node=doc.nodes[root]
       if(!node.children||animated.has(root)||node.matrix||node.rotation||node.scale||node.translation)continue
       node.children=node.children.filter(id=>{
         if(doc.nodes[id].skin==null)return true
         if(!scene.nodes.includes(id))scene.nodes.push(id)
         return false
       })
       if(!node.children.length)delete node.children
     }
   }
   const normals=new Map()
   const {append,target,finish}=makeWriter(doc,bin)
   let bank={}
   if(shapes){
     report('형상 타깃 여는 중')
     const blob=await read(shapes.file,shapes.size)
     if(blob.byteLength!==shapes.size)fail('Incomplete shape stream')
     bank=decode(blob.byteLength===blob.buffer.byteLength?blob.buffer:new Uint8Array(blob).buffer)
   }
   report('텍스처 넣는 중')
   for(const image of doc.images??[]){
      if(!image.uri)continue
      const media=await read(image.uri)
      image.mimeType=/\.png$/i.test(image.uri)?'image/png':'image/jpeg'
      image.bufferView=append(media)
      delete image.uri
   }
   const seen=new Set()
   const primitives=doc.meshes.flatMap((m,i)=>m.primitives.map((p,j)=>({p,key:i+':'+j})))
   for(const {p,key} of primitives){
      const channels=bank[key]
      for(const field of ['NORMAL','TANGENT']){
         const id=p.attributes[field]
         if(id==null||seen.has(id))continue
         const acc=doc.accessors[id]
         const data=vectors(doc,bin,id)
         if(field==='NORMAL'&&channels?.normal?.exact)applyExact(data,channels.normal,-1)
         if(field==='NORMAL')normals.set(id,data)
         acc.bufferView=append(u8(data),34962);acc.componentType=5126
         delete acc.normalized;delete acc.byteOffset
         seen.add(id)
      }
      if(!p.targets?.length)continue
      if(!channels||channels.position.length!==p.targets.length)fail('Missing morph channel '+key)
      const n=doc.accessors[p.attributes.POSITION].count
      for(let t=0;t<p.targets.length;t++){
        if(!(t%10)){
          report('형상 복원 중 · '+(t+1)+' / '+p.targets.length)
          await tick()
        }
        const out=p.targets[t]={POSITION:target(restore(channels.position,n,t),true)}
        if(channels.normal)out.NORMAL=target(restore(channels.normal,n,t,true),false)
      }
   }
   addTangents(doc,bin,append,normals)
   return finish()
 }
 const api={unpack,prepareGame}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else root.MotionFile=api
})(globalThis)

