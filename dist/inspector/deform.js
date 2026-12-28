'use strict'
// Keep the original GLB and native AnimationMixer bindings. On large skins,
// expand only the current pose. A single high-detail costume would otherwise
// allocate hundreds of MiB each for dense CPU and GPU morph target arrays.
const MotionShape = (() => {
  const align = n => (n+3)&~3
  const glb = (json,bin,skip) => {
    let size=0
    const parts=[]
    for(const [index,v] of json.bufferViews.entries()) {
      if(skip.has(index)){
        json.bufferViews[index]={buffer:0,byteOffset:0,byteLength:4}
        continue
      }
      const from=v.byteOffset||0
      parts.push([size,bin.subarray(from,from+v.byteLength)])
      v.byteOffset=size
      size+=align(v.byteLength)
    }
    json.buffers[0].byteLength=size
    const encoded=new TextEncoder().encode(JSON.stringify(json))
    const n=align(encoded.length)
    const data=new Uint8Array(28+n+size)
    const h=new DataView(data.buffer)
    for(const [i,x] of [0x46546c67,2,data.length,n,0x4e4f534a].entries())h.setUint32(4*i,x,true)
    data.set(encoded,20)
    data.fill(32,20+encoded.length,20+n)
    h.setUint32(20+n,size,true)
    h.setUint32(24+n,0x004e4942,true)
    for(const [offset,part] of parts)data.set(part,28+n+offset)
    return data.buffer
  }
  function extract(data){
    if(!(data instanceof ArrayBuffer)||data.byteLength<28)return {data}
    const header=new DataView(data)
    if(header.getUint32(0,true)!==0x46546c67)return {data}
    const n=header.getUint32(12,true)
    const json=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,n)))
    const primitives=json.meshes?.flatMap((m,i)=>m.primitives.map((p,j)=>({i,j,p}))).filter(({p})=>p.targets?.length)
    if(!primitives?.length||json.buffers?.length!==1||json.buffers[0].uri||json.extensionsUsed?.some(x=>['EXT_meshopt_compression','KHR_draco_mesh_compression'].includes(x)))return {data}
    const zeros=new Map(),used=new Set(),ids=new Set()
    let triples=0
    for(const {p} of primitives)for(const t of p.targets){
      const count=json.accessors[p.attributes.POSITION].count
      for(const [name,id]of Object.entries(t)){
        const a=json.accessors[id]
        if(name!=='POSITION'&&name!=='NORMAL'||a.componentType!==5126||a.type!=='VEC3'||a.count!==count||a.sparse&&a.bufferView!=null)return {data}
        if(a.bufferView!=null&&![12,undefined].includes(json.bufferViews[a.bufferView].byteStride))return {data}
        ids.add(id)
        triples+=a.count
      }
    }
    if(triples<450000)return {data}
    const seen=new Set()
    for(const node of json.nodes??[])if(node.mesh!=null){
      if(seen.has(node.mesh)&&primitives.some(({i})=>i===node.mesh))return {data}
      seen.add(node.mesh)
    }
    // Complex GLBs may reuse morph accessors as other geometry attributes.
    // Leave such assets on the regular loader path.
    for(const mesh of json.meshes)for(const p of mesh.primitives)if(Object.values(p.attributes).some(id=>ids.has(id)))return {data}
    for(const a of json.animations||[])if(a.samplers.some(s=>ids.has(s.input)||ids.has(s.output)))return {data}
    const bin=new Uint8Array(data,28+n)
    for(const [id,a] of json.accessors.entries())if(!ids.has(id)){
      if(a.bufferView!=null)used.add(a.bufferView)
      if(a.sparse){used.add(a.sparse.indices.bufferView);used.add(a.sparse.values.bufferView)}
    }
    for(const im of json.images||[])used.add(im.bufferView)
    const skip=new Set()
    function array(type,ref,len){
      const id=ref.bufferView,b=json.bufferViews[id]
      if(!used.has(id))skip.add(id)
      return new type(data,bin.byteOffset+(b.byteOffset||0)+(ref.byteOffset||0),len)
    }
    function read(id){
      const a=json.accessors[id]
      if(a.sparse) {
        const s=a.sparse
        const type=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array})[s.indices.componentType]
        return {idx:array(type,s.indices,s.count),delta:array(Float32Array,s.values,s.count*3)}
      }
      if(a.bufferView==null)return null
      return {idx:null,delta:array(Float32Array,a,a.count*3)}
    }
    const targets={}
    for(const {i,j,p} of primitives){
      const count=json.accessors[p.attributes.POSITION].count
      // Reuse one zero accessor for binding the original number of weights.
      if(!zeros.has(count))zeros.set(count,json.accessors.push({count,componentType:5126,type:'VEC3',min:[0,0,0],max:[0,0,0]})-1)
      const channels={}
      for(const tag of ['POSITION','NORMAL'])if(p.targets.some(t=>t[tag]!=null)){
        channels[tag.toLowerCase()]=p.targets.map(t=>t[tag]==null?null:read(t[tag]))
      }
      targets[i+':'+j]=channels
      p.targets=p.targets.map(()=>({POSITION:zeros.get(count)}))
    }
    for(const id of ids){
      const a=json.accessors[id]
      delete a.sparse;delete a.bufferView;delete a.byteOffset
    }
    return {data:glb(json,bin,skip),targets}
  }
  function accumulate(dst,delta,idx,w){
    if(idx){
      for(let i=0,j=0,n=idx.length;i<n;i++,j+=3){
        const k=idx[i]*3
        dst[k]+=delta[j]*w
        dst[k+1]+=delta[j+1]*w
        dst[k+2]+=delta[j+2]*w
      }
    }else{
      for(let k=0,n=delta.length;k<n;k++)dst[k]+=delta[k]*w
    }
  }
  function sum(dst,base,deltas,weights){
    dst.set(base)
    for(let j=0;j<weights.length;j++){
      const d=deltas[j],w=weights[j]
      if(w&&d)accumulate(dst,d.delta,d.idx,w*(d.scale??1))
    }
    // At tightly curled knuckles and fabric folds a unit normal can
    // cancel almost to zero. Reproduce those source sums in float32.
    if(deltas.exact){
      const {idx,values}=deltas.exact
      let v=0
      for(let i=0;i<idx.length;i++){
        const k=idx[i]*3
        dst[k]=values[v++];dst[k+1]=values[v++];dst[k+2]=values[v++]
        for(let j=0;j<weights.length;j++,v+=3){
          const w=weights[j]
          dst[k]+=values[v]*w;dst[k+1]+=values[v+1]*w;dst[k+2]+=values[v+2]*w
        }
      }
    }
  }
  function channel(mesh,name,deltas,cache){
    const g=mesh.geometry,orig=g.getAttribute(name)
    if(!orig)throw Error('Missing '+name+' attribute for shape animation.')
    const data=new Float32Array(3*orig.count)
    if(!orig.isInterleavedBufferAttribute&&orig.array instanceof Float32Array)data.set(orig.array)
    else for(let k=0;k<orig.count;k++){data[3*k]=orig.getX(k);data[3*k+1]=orig.getY(k);data[3*k+2]=orig.getZ(k)}
    const changed=new T.BufferAttribute(new Float32Array(data.length),3)
    changed.setUsage(35048) // DYNAMIC_DRAW
    g.setAttribute(name,changed)
    const prev=new Float64Array(deltas.length).fill(NaN)
    const ready=cache?.register(data,deltas)
    return function pose(frame){
      const weights=mesh.morphTargetInfluences
      let dirty=false
      for(let j=0;j<deltas.length;j++)if(weights[j]!==prev[j]){dirty=true;break}
      if(!dirty)return
      prev.set(weights)
      const dst=changed.array
      const next=ready?.(frame,weights)
      if(next)dst.set(next)
      else sum(dst,data,deltas,weights)
      changed.needsUpdate=true
    }
  }
  function install(gltf,targets,cache){
    if(!targets)return null
    const jobs=[],seen=new Set()
    gltf.scene.traverse(mesh=>{
      if(!mesh.isMesh)return
      const ref=gltf.parser.associations.get(mesh)
      const channels=targets[ref?.meshes+':'+ref?.primitives]
      if(!channels)return
      const g=mesh.geometry
      if(seen.has(g))throw Error('Duplicate shape instance in GLB')
      seen.add(g)
      g.morphAttributes={}
      for(const [name,deltas] of Object.entries(channels)){
        if(deltas.length!==mesh.morphTargetInfluences?.length)throw Error('Shape count mismatch in GLB')
        jobs.push(channel(mesh,name,deltas,cache))
      }
    })
    if(!jobs.length)throw Error('Shape animation is missing its mesh.')
    const update=frame=>{for(const pose of jobs)pose(frame)}
    if(cache){
      cache.start()
      update.dispose=cache.dispose
    }
    return update
  }
  return {extract,install,sum}
})()
