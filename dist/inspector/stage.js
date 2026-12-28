'use strict'
// File-URL compatible loading. Decode only the selected model and release the previous GPU data.
const MotionStage = (() => {
  const {Vector3} = T
  const rad = Math.PI / 180
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
  const vector = (x=0,y=0,z=0) => new Vector3(x,y,z)
  const waiting = new Map()
  function decode(s) {
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s).buffer
    const count = s.length * 3 / 4 - (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0)
    const out = new Uint8Array(count)
    for (let i=0, j=0; i<s.length; i+=0x40000) {
      const part = atob(s.slice(i,i+0x40000))
      for (let k=0;k<part.length;k++) out[j++] = part.charCodeAt(k)
    }
    return out.buffer
  }
  async function unpack(clip,active){
    const {model:id,modelBytes:size,modelParts:count,suffix='glb'}=clip
    if(!count)return bytes(id,suffix)
    if(typeof DecompressionStream!=='function')
      throw new Error('This browser cannot unpack compressed models. Open the page in a recent Chrome or Edge browser.')
    // Pipeline nearby script parts with the native decoder. Never keep an
    // encoded copy of the entire model or preload any other take.
    let offset=0, cursor=0, index=0, data=null
    const queue=[]
    const chunks=new ReadableStream({async pull(controller){
      if(!active())throw new Error('The selected take changed.')
      if(!data){
        while(queue.length<4&&index<count){
          const key=id+(index?'.'+index:'')
          queue.push(bytes(key,suffix).then(value=>({value}),error=>({error})))
          index++
        }
        if(!queue.length)return controller.close()
        const result=await queue.shift()
        if(result.error)throw result.error
        data=new Uint8Array(result.value)
        cursor=0
      }
      const block=data.subarray(cursor,cursor+0x40000)
      controller.enqueue(block)
      cursor+=block.length
      if(cursor===data.length)data=null
    }})
    let out
    const reader=chunks.pipeThrough(new DecompressionStream('gzip')).getReader()
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      out??=new Uint8Array(size)
      if(offset+value.length>size){
        await reader.cancel()
        throw new Error('The model file is larger than expected. Rebuild the viewer.')
      }
      out.set(value,offset)
      offset+=value.length
    }
    if(offset!==size)throw new Error('The model file is incomplete. Extract the entire viewer folder before opening it.')
    return out.buffer
  }
  window.__motionBytes = (id, payload) => {
    const task = waiting.get(id)
    if (!task) return
    try { task.resolve(decode(payload)) } catch(e) { task.reject(e) }
  }
  function bytes(id,suffix) {
    if (waiting.has(id)) return waiting.get(id).promise
    const script = document.createElement('script')
    const task = {}
    task.promise = new Promise((resolve,reject) => {
      task.resolve = resolve
      task.reject = reject
      script.onerror = () => reject(new Error('Cannot open the GLB. Keep the assets folder beside the page.'))
      script.onload = () => reject(new Error('The model wrapper did not load. Rebuild this take.'))
    }).finally(() => {script.remove();waiting.delete(id)})
    script.src = 'assets/'+id+'.'+suffix+'.js'
    waiting.set(id,task)
    document.head.append(script)
    return task.promise
  }
  function discard(root) {
    if (!root) return
    const geo = new Set(), mats = new Set(), tex = new Set(), bones = new Set()
    root.traverse(o => {
      if (o.geometry) geo.add(o.geometry)
      if (o.skeleton) bones.add(o.skeleton)
      const add = m => (Array.isArray(m)?m:[m]).forEach(a => {if(a)mats.add(a)})
      add(o.material)
      if (o.userData.__ml) Object.values(o.userData.__ml).forEach(add)
    })
    for (const mesh of geo) mesh.dispose()
    for (const s of bones) s.dispose()
    for (const m of mats) {
      for (const t of Object.values(m)) if (t?.isTexture) tex.add(t)
      m.dispose()
    }
    for (const t of tex) {
      t.image?.close?.()
      t.dispose()
    }
  }
  function colorMaterial(src) {
    return new T.MeshBasicMaterial({
      color:src.color || 0xffffff, map:src.map || null, vertexColors:!!src.vertexColors,
      side:src.side, transparent:src.transparent, opacity:src.opacity,
      alphaTest:src.alphaTest,alphaMap:src.alphaMap || null,depthWrite:src.depthWrite,
      toneMapped:false
    })
  }
  // Match the view-relative key, cool fill, and edge response used by the
  // tracking renderer. Use the normal AFTER skinning and light in sRGB.
  function matchedMaterial(src, ground, soft, satin, occlusion,wardrobe,orbit){
    const m=colorMaterial(src)
    m.customProgramCacheKey=()=>'motion-lab-matched-v4-'+!!occlusion+'-'+!!occlusion?.eyes+'-'+(wardrobe||'')+'-'+!!src.normalMap
    m.onBeforeCompile=shader=>{
      const varying='varying vec3 vMLN;\nvarying float vMLY;\nvarying float vMLEye;\nvarying float vMLLight;\n'
      shader.uniforms.mlGround=ground
      shader.uniforms.mlSoft=soft
      shader.uniforms.mlSatin=satin
      if(occlusion){shader.uniforms.mlVisibility=occlusion.image;shader.uniforms.mlShadowed=occlusion.enabled}
      if(occlusion?.eyes)shader.uniforms.mlEyes={value:occlusion.eyes}
      shader.vertexShader=varying+(occlusion?'uniform highp sampler2D mlVisibility;\nuniform bool mlShadowed;\n':'')+
        (occlusion?.eyes?'uniform vec3 mlEyes[2];\n':'')+shader.vertexShader
        .replace('#if defined ( USE_ENVMAP ) || defined ( USE_SKINNING )','#if 1')
        .replace('#include <project_vertex>',[
          '#include <project_vertex>',
          'vMLN = transformedNormal;',
          'float eyeD=min(distance(position,vec3(-2.820,1.857,.380)),distance(position,vec3(-2.906,1.857,.139)));',
          'vMLEye=clamp((.115-eyeD)/.041,0.,1.);',
          'vMLLight=1.;',
          occlusion?[
            'if(mlShadowed){',
            '  int w=textureSize(mlVisibility,0).x;',
            '  vMLLight=texelFetch(mlVisibility,ivec2(gl_VertexID%w,gl_VertexID/w),0).w;',
            '}'
          ].join('\n'):'',
          occlusion?.eyes?[
            'vec3 pupilSize=vec3(.016,.014,.014);',
            'float pupilD=min(length((position-mlEyes[0])/pupilSize),length((position-mlEyes[1])/pupilSize));',
            'vMLEye=-1.-clamp((1.20-pupilD)/.51,0.,1.);'
          ].join('\n'):'',
          'vMLY = (modelMatrix * vec4(transformed,1.)).y;'
        ].join('\n'))
      shader.fragmentShader=varying+'uniform float mlGround;\nuniform float mlSoft;\nuniform vec3 mlSatin;\n'+shader.fragmentShader
        .replace('#include <colorspace_fragment>',[
          'vec3 n=normalize(vMLN);',
          'vec3 col=sRGBTransferOETF(gl_FragColor).rgb;',
          'float lit=clamp(dot(n,normalize(vec3(-.48,.87,.78)))*.58+.42,0.,1.);',
          'float side=pow(clamp(1.-abs(n.z),0.,1.),3.);',
          'float fres=side*smoothstep(.0,.86,dot(n,normalize(vec3(.7,.6,-.16))));',
          'float sheen=pow(max(0.,dot(n,normalize(vec3(-.26,.46,.85)))),24.);',
          'vec3 rgb=col*mix(vec3(.68,.71,.78),vec3(1.13,1.095,1.05),lit)+vec3(.047,.043,.04)*sheen+vec3(.19,.204,.226)*fres;',
          'if(mlSoft>0.){',
          '  vec3 gray=vec3(.2126,.7152,.0722);',
          '  float luma=dot(col,gray);',
          '  float dark=1.-smoothstep(.20,.64,luma);',
          '  float warm=smoothstep(.04,.25,col.r-col.b);',
          '  float key=pow(max(0.,dot(n,normalize(vec3(-.26,.58,.76)))),13.);',
          '  float fill=pow(max(0.,dot(n,normalize(vec3(.53,.33,.85)))),17.);',
          '  float rim=side*(.32+.68*smoothstep(.0,.82,n.y));',
          '  vec3 shaded=col*mix(vec3(.54,.56,.65),vec3(1.13,1.07,1.03),lit);',
          '  shaded=mix(vec3(dot(shaded,gray)),shaded,.90-.14*dark);',
          '  shaded+=vec3(.072,.043,.038)*dark*warm;',
          '  shaded+=vec3(.07,.075,.083)*(key+.65*fill)*(.33+dark*(.6+warm));',
          '  shaded+=vec3(.16,.17,.20)*rim+vec3(.016,.011,.012);',
          '  rgb=mix(rgb,shaded,mlSoft);',
          '}',
          'gl_FragColor.rgb=rgb*(.81+.19*smoothstep(.0,.035,vMLY-mlGround));',
          'if(mlSatin.y>0.){',
          '  float light=clamp(dot(n,normalize(vec3(-.48,.89,.74)))*.58+.42,0.,1.);',
          '  float edge=side*smoothstep(.0,.84,dot(n,normalize(vec3(.78,.58,-.23))));',
          '  vec3 coat=col*mix(vec3(.68,.71,.78),vec3(1.13,1.095,1.05),light)+vec3(.049,.044,.039)*sheen+vec3(.18,.20,.22)*edge;',
          '  float gold=smoothstep(.056,.148,col.r-col.b)*smoothstep(.015,.082,col.g-col.b);',
          '  float gloss=pow(max(0.,dot(n,normalize(vec3(-.26,.59,.93)))),49.);',
          '  float hot=pow(max(0.,dot(n,normalize(vec3(.73,.26,.83)))),68.);',
          '  float ember=mlSatin.z*vMLEye*smoothstep(.46,.72,col.r)*smoothstep(.146,.329,col.r-col.g);',
          '  vec3 base=mix(coat,col,mlSatin.x)*(.78+.22*smoothstep(.0,.044,(vMLY-mlGround)/mlSatin.y));',
          '  gl_FragColor.rgb=base+gold*(vec3(.33,.24,.11)*gloss+vec3(.19,.16,.12)*hot+.025*edge)+vec3(.42,.096,.024)*ember;',
          '  if(vMLEye<-.01){',
          '    float wet=pow(max(0.,dot(n,normalize(vec3(-.34,.21,.92)))),37.);',
          '    float soft=pow(max(0.,dot(n,normalize(vec3(-.36,.48,.78)))),9.);',
          '    vec3 glint=vec3(.72,.87,1.)*clamp(-1.-vMLEye,0.,1.)*(.166*wet+.064*soft);',
          '    gl_FragColor.rgb=((base+glint-.462)*1.058+.466)*vec3(vMLLight,vMLLight,.955*vMLLight+.045);',
          '  }else gl_FragColor.rgb*=vec3(vMLLight,vMLLight,.955*vMLLight+.045);',
          '}'
        ].join('\n'))
      if(wardrobe)MotionWardrobe(shader,src,wardrobe,orbit)
    }
    return m
  }
  // A facial or scarf target usually leaves a sole completely untouched.
  // Store only nonzero deltas for these probes and still apply every shape
  // that reaches the sampled vertex, before the standard skin transform.
  function probe(m,i) {
    const geo=m.geometry,deltas=geo.morphAttributes.position
    const v=vector()
    if(!deltas?.length || !geo.morphTargetsRelative) return [m,i,v,null]
    const values=[]
    for(let k=0;k<deltas.length;k++) {
      v.fromBufferAttribute(deltas[k],i)
      if(v.x||v.y||v.z)values.push(k,v.x,v.y,v.z)
    }
    return [m,i,v,Float32Array.from(values)]
  }
  function measure([m,i,v,deltas]){
    if(!deltas)return m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)
    v.fromBufferAttribute(m.geometry.attributes.position,i)
    const w=m.morphTargetInfluences
    for(let j=0;j<deltas.length;j+=4) {
      const k=w[deltas[j]]
      v.x+=k*deltas[j+1]
      v.y+=k*deltas[j+2]
      v.z+=k*deltas[j+3]
    }
    return m.applyBoneTransform(i,v).applyMatrix4(m.matrixWorld)
  }
  // Group a small sample of foot surfaces per side. Projecting the actual
  // animated soles keeps the shadow in sync during pivots and heel lifts.
  function collectFeet(meshes, light) {
    const limbs=new Map()
    const foot=light?.preset==='sweep' ? /foot|ankle|toe|tarsal|paw|hoof|pad|digit|claw/i
      :light?.palms ? /foot|ankle|toe|hand|wrist/i : /foot|ankle|toe|tarsal|tarsus|paw|hoof/i
    for(const m of meshes){
      if(!m.isSkinnedMesh)continue
      const {skinIndex:ids,skinWeight:weights}=m.geometry.attributes
      if(!ids||!weights)continue
      const names=m.skeleton.bones.map(b=>{
        if(!foot.test(b.name))return null
        let root=b
        while(root.parent?.isBone&&foot.test(root.parent.name))root=root.parent
        return root.name
      })
      if(!names.some(Boolean))continue
      for(let i=0;i<ids.count;i++){
        let key=null,weight=.28
        for(let k=0;k<4;k++){
          const n=names[ids.getComponent(i,k)]
          if(!n)continue
          const p=weights.getComponent(i,k)
          if(p>weight){weight=p;key=n}
        }
        if(!key)continue
        if(!limbs.has(key))limbs.set(key,[])
        limbs.get(key).push([m,i])
      }
    }
    return [...limbs.values()].map(points=>{
      const count=Math.min(points.length,260)
      return Array.from({length:count},(_,j)=>probe(...points[Math.floor(j*points.length/count)]))
    })
  }
  function sampled(base, frame) {
    const a = base.track
    if (!a?.length) return base
    const at = i => {
      const f=a[clamp(i,0,a.length-1)]
      return Array.isArray(f)?{x:f[0],y:f[1],height:f[2]}:f
    }
    const i = Math.floor(frame)
    const c = {...base, ...at(i)}
    if (frame>i) {
      const b=at(i+1)
      for(const k in b) if(Number.isFinite(c[k]) && Number.isFinite(b[k])) c[k]+=(b[k]-c[k])*(frame-i)
    }
    return c
  }
  // Equivalent of the five studio softboxes in the mechanical bird shoot,
  // converted from Blender (+Z up) to glTF (+Y up). Values are linear RGB.
  const gallery=[
    [[-3.4,5.6,3.8],3.52,.76,556,[1,.854,.725]],
    [[3.8,3.6,3.3],3.2,.51,305,[.714,.873,1]],
    [[1.2,4.7,-2.8],2.04,1.25,469,[.89,.92,1]],
    [[4.4,1.9,-.6],.62,5,131,[1,.734,.51]],
    [[-2.82,2.9,-.68],.56,5,141,[.68,.8,1]]
  ]
  // Wider warm cyclorama used for the large theropod. Each box has its
  // own aim point to keep the eye glint and dorsal highlights separate.
  const sweep=[
    [[-4.52,8.32,3.12],4.55,.76,790,[1,.942,.903],[-1.7,2.1,.2]],
    [[3.42,5.1,2],4,.78,355,[.85,.92,1],[.5,1.8,0]],
    [[-.62,6.25,-3.25],2.25,1.32,1300,[1,.93,.873],[-.7,1.75,0]],
    [[-4.82,4.5,-1.5],1.3,1.4,396,[1,.94,.89],[-2.8,2.68,.3]],
    [[-5.22,3.2,3.62],.72,.5,41,[.99,.97,.94],[-2.9,2.7,.28]]
  ]
  // A wider rig for the bell sculpture. The narrow source across the top
  // picks out the polished high points of the mask and the gold trim.
  const linen=[
    [[-4,8.2,4.5],3.85,3.31/3.85,820,[1,.942,.862],[0,2.38,0]],
    [[4,5.3,6],2.9,4.98/2.9,310,[.813,.889,1],[0,2.38,0]],
    [[3.2,5.6,-3.6],2,3.85/2,780,[1,.836,.684],[0,2.38,0]],
    [[-4.25,4,-1.93],1.5,4.58/1.5,448,[.759,.821,1],[0,2.38,0]],
    [[.42,6.18,5.01],1.12,3.3/1.12,141,[1,.967,.915],[0,2.38,0]],
    [[-1.75,10,-3.6],5,1,363,[.915,.912,1],[0,2.38,0]]
  ]
  // High narrow strips light the curved chitin without lifting the
  // whole shell. The back panel catches the abdomen during the recoil.
  const obsidian=[
    [[-4.08,7.9,4.34],3.47,.68,640,[.946,.96,1],[0,2.38,0]],
    [[4.6,5.72,5.85],2.48,1.86,473,[.926,.932,1],[0,2.6,-1.5]],
    [[3.67,6.25,-3.21],2.05,2.14,1140,[1,.931,.902],[0,2.77,-2.7]],
    [[-4.19,3.57,-1.51],1.28,3.48,585,[.74,.78,1],[0,2.77,-2.8]],
    [[.6,6.21,4.84],.946,2.7,110,[1,.972,.954],[0,2.38,0]],
    [[-1.86,9.21,-3.18],3.1,.91,274,[.915,.912,1],[0,2.38,0]]
  ]
  function panelOcclusion(m,enabled,linen,ground) {
    const mode=linen?'linen-key':enabled?'soft-key-v1':'standard'
    if(!m.isMeshStandardMaterial||(m.userData.softKey||'standard')===mode)return
    m.userData.softKey=mode
    m.customProgramCacheKey=()=>mode
    m.onBeforeCompile=shader=>{
      if(!enabled)return
      // Rectangular lights in Three don't directly support shadows.
      // Sample the shadow map of a co-located key over a small disk.
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',[
        '#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0',
        'DirectionalLightShadow d=directionalLightShadows[0];',
        'float vis=0.;',
        'for(int j=0;j<10;j++){',
        '  float a=float(j)*2.399963, r=sqrt(float(j))*0.00115;',
        '  vec4 coord=vDirectionalShadowCoord[0];',
        '  coord.xy+=vec2(cos(a),sin(a))*r;',
        '  vis+=.10*getShadow(directionalShadowMap[0],d.shadowMapSize,d.shadowIntensity,d.shadowBias,d.shadowRadius,coord);',
        '}',
        'outgoingLight*=.53+.47*vis;',
        '#endif',
        '#include <opaque_fragment>'
      ].join('\n'))
      if(linen) {
        // The light floor crosses the lower tips at a grazing angle.
        // Desaturate their reflections in world space as they approach it.
        const varying='varying float vMLFloor;\n'
        shader.uniforms.mlGround=ground
        shader.vertexShader=varying+'uniform float mlGround;\n'+shader.vertexShader.replace('#include <project_vertex>',[
          '#include <project_vertex>',
          'vMLFloor=(modelMatrix*vec4(transformed,1.)).y-mlGround;'
        ].join('\n'))
        shader.fragmentShader=varying+shader.fragmentShader.replace('#include <colorspace_fragment>',[
          '#include <colorspace_fragment>',
          'float floorFill=1.-smoothstep(.0,.81,vMLFloor);',
          'gl_FragColor.rgb=mix(gl_FragColor.rgb, vec3(.816,.772,.742), .40*floorFill);'
        ].join('\n'))
      }
    }
    m.needsUpdate=true
  }
  function projectedSamples(meshes,size) {
    const p=vector(),voxels=new Map()
    for(const m of meshes){
      const n=m.geometry.attributes.position.count
      for(let i=0;i<n;i+=Math.max(1,Math.floor(n/6000))){
        m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld)
        const key=p.toArray().map(x=>Math.floor(x*30/size)).join(',')
        if(!voxels.has(key))voxels.set(key,[m,i])
      }
    }
    return [...voxels.values()]
  }
  // The reference lens can point away from the actor (for example the
  // middle of a stream of fire). Rotating around that point can carry
  // the whole body off screen. Only when the user leaves the reference
  // angle, protect a margin around the actual posed mesh. Never move
  // the video, change the pose or undo a manual pan / zoom.
  function orbitSamples(meshes){
    const points=[]
    const total=meshes.reduce((n,m)=>n+Math.sqrt(m.geometry.attributes.position.count),0)
    for(const mesh of meshes){
      const pos=mesh.geometry.attributes.position,n=pos.count
      const step=Math.max(1,Math.floor(total*Math.sqrt(n)/2450))
      const picks=new Set()
      const lo=[Infinity,Infinity,Infinity],hi=lo.map(x=>-x),tips=[]
      for(let i=0;i<n;i+=step)picks.add(i)
      // Preserve narrow extremities such as a blade, primary feather
      // or tail tip even in a model with many dense separate pieces.
      for(let i=0;i<n;i++){
        for(let k=0;k<3;k++){
          const x=pos.getComponent(i,k)
          if(x<lo[k]){lo[k]=x;tips[k]=i}
          if(x>hi[k]){hi[k]=x;tips[k+3]=i}
        }
      }
      for(const i of tips)picks.add(i)
      for(const i of picks)points.push(probe(mesh,i))
    }
    return {points,matrix:new T.Matrix4(),p:vector(),saved:new Float32Array(points.length*3),frame:-1}
  }
  function readBounds(path){
    const raw=Uint8Array.from(atob(path.hull),c=>c.charCodeAt(0))
    const q=new DataView(raw.buffer)
    const frames=[]
    let at=0
    while(at<raw.length){
      const n=q.getUint16(at,true);at+=2
      const vertices=new Float32Array(3*n)
      for(let i=0;i<n*3;i++,at+=2)vertices[i]=path.lo[i%3]+q.getUint16(at,true)*path.scale[i%3]
      frames.push(vertices)
    }
    return {frames,stride:path.stride,matrix:new T.Matrix4(),p:vector()}
  }
  function orbitWindow(b,frame,m){
    // Blend support limits over overlapping 3D envelopes. The camera
    // begins to widen before the arm extends or the blade crosses the
    // image. The path is a pure function of frame and viewing angle.
    const pos=frame/b.stride,i=Math.floor(pos),f=pos-i
    const weights=[(1-f)**3,4+f*f*(-6+3*f),1+f*(3+f*(3-3*f)),f**3]
    let left=0,right=0,bottom=0,top=0
    for(let j=0;j<4;j++){
      const w=weights[j]/6
      if(!w)continue
      const sample=b.frames[clamp(i+j-1,0,b.frames.length-1)]
      let l=Infinity,r=-Infinity,lo=Infinity,hi=-Infinity
      for(let k=0;k<sample.length;k+=3){
        const p=b.p.fromArray(sample,k).applyMatrix4(m)
        l=Math.min(l,p.x);r=Math.max(r,p.x)
        lo=Math.min(lo,p.y);hi=Math.max(hi,p.y)
      }
      left+=l*w;right+=r*w;bottom+=lo*w;top+=hi*w
    }
    return [left,bottom,right,top]
  }
  function frameOrbit(stage,frame,camera,orbit){
    const angle=Math.hypot((orbit.yaw+540)%360-180,orbit.pitch)
    if(angle<1e-5)return 1
    const samples=stage.orbitBody??=stage.clip.motionBounds?readBounds(stage.clip.motionBounds):orbitSamples(stage.materials)
    camera.updateMatrixWorld(true)
    const m=samples.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const userX=(orbit.panX??orbit.x)*2,userY=-(orbit.panY??orbit.y)*2
    let l=Infinity,b=Infinity,r=-Infinity,t=-Infinity
    if(samples.frames){
      ;[l,b,r,t]=orbitWindow(samples,frame,m)
    }else{
      if(frame!==samples.frame){
        for(let i=0;i<samples.points.length;i++)measure(samples.points[i]).toArray(samples.saved,i*3)
        samples.frame=frame
      }
      for(let i=0;i<samples.saved.length;i+=3){
        const p=samples.p.fromArray(samples.saved,i).applyMatrix4(m)
        l=Math.min(l,p.x);r=Math.max(r,p.x);t=Math.max(t,p.y);b=Math.min(b,p.y)
      }
    }
    if(!(r>l&&t>b))return 1
    const halfX=(r-l)*.5/orbit.zoom,halfY=(t-b)*.5/orbit.zoom
    const cx=((l+r)*.5-userX)/orbit.zoom,cy=((t+b)*.5-userY)/orbit.zoom
    const soft=x=>Math.abs(x)>.065?Math.max(0,x):(x+.065)**2/.26
    const fade=T.MathUtils.smoothstep(angle,0,15)
    const follow=.72*T.MathUtils.smoothstep(angle,0,50)
    const radius=Math.max(halfX,halfY)
    const ratio=1-fade*soft(radius-.886)/Math.max(radius,.001)
    function shift(c,h,manual){
      const focus=ratio*c*(1-follow)
      const edge=Math.sign(focus)*soft(Math.abs(focus)+h*ratio-.905)
      return (1-ratio)*manual-(ratio*c*follow+fade*edge)*orbit.zoom
    }
    const dx=shift(cx,halfX,userX),dy=shift(cy,halfY,userY)
    const e=camera.projectionMatrix.elements
    for(let i=0;i<16;i+=4){
      e[i]=e[i]*ratio+dx*e[i+3]
      e[i+1]=e[i+1]*ratio+dy*e[i+3]
    }
    return ratio
  }
  class Stage {
    constructor(canvas,shadows) {
      this.canvas=canvas
      this.overlay=new T.Scene()
      this.shadowCtx=shadows.getContext('2d')
      this.groundY={value:0}
      this.soft={value:0}
      this.orbit={value:0}
      this.satin={value:vector()}
      this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
      const r=this.renderer
      r.setClearColor(0,0)
      r.outputColorSpace=T.SRGBColorSpace
      r.shadowMap.enabled=true
      r.shadowMap.type=T.PCFSoftShadowMap
      // One light-space render per new pose. All comparison angles and
      // orbit positions use the same light-space geometry.
      r.shadowMap.autoUpdate=false
      this.touch=matchMedia('(pointer:coarse)').matches
      this.resolution=1
      this.scene=new T.Scene()
      this.ortho=new T.OrthographicCamera()
      this.perspective=new T.PerspectiveCamera()
      this.camera=this.ortho
      this.token=0
      this.skeleton=false
      this.ground=false
      this.wind=true
      this.effect=null
      this.fur=true
      this.coat=null
      this.shading='studio'
      this.scene.add(this.floor=new T.Mesh(new T.PlaneGeometry(80,80),new T.ShadowMaterial({color:0x26303e,opacity:.20,depthWrite:false})))
      this.floor.rotation.x=-Math.PI/2
      this.floor.receiveShadow=true
      this.scene.add(this.grid=new T.GridHelper(30,120,0x3a6577,0x677382))
      this.grid.material.transparent=true
      this.grid.material.opacity=.34
      this.grid.material.depthWrite=false
      this.scene.add(this.scaleGrid=new T.GridHelper(30,120,0x356976,0x677382))
      this.scaleGrid.material.transparent=true
      this.scaleGrid.material.depthWrite=false
      const hemi = new T.HemisphereLight(0xfffdf8,0xe7ebff,1.58)
      const key = new T.DirectionalLight(0xfff6e8,1.36)
      const fill = new T.DirectionalLight(0xe4efff,.57)
      const edge = new T.DirectionalLight(0xe9f0ff,1.4)
      key.position.set(-3,5,4)
      key.castShadow=true
      key.shadow.mapSize.setScalar(this.touch?1024:2048)
      key.shadow.normalBias=.0014
      key.shadow.bias=-.00008
      fill.position.set(3,2,3)
      edge.position.set(1,4,-3)
      this.lights={hemi,key,fill,edge}
      this.boxes=[]
      this.scene.add(hemi,key,key.target,fill,edge)
      const pmrem=new T.PMREMGenerator(r)
      const room=new T.RoomEnvironment()
      this.env=pmrem.fromScene(room,.04)
      this.scene.environment=this.env.texture
      room.dispose()
      pmrem.dispose()
    }
    studio(light) {
      const panels=light.preset==='sweep'?sweep:light.preset==='obsidian'?obsidian:light.preset==='linen'?linen:light.preset==='gallery'?gallery:[]
      this.gallery=panels.length>0
      this.sweep=panels===sweep
      this.linen=panels===linen||panels===obsidian
      this.pendant=this.linen?this.root.getObjectByName('Bell'):null
      for(const o of this.materials)
        for(const m of [o.userData.__ml.studio].flat()){
          panelOcclusion(m,this.gallery,this.linen,this.groundY)
          if(light.preset==='armour'&&m.isMeshStandardMaterial&&m.map&&!m.userData.armour){
            // Studio soft boxes broaden the polished metal response.
            // Respect the asset's ORM breakup and engraved normal relief.
            const steel=m.name.includes('Honed steel')
            const red=m.name==='Ashweave'
            m.userData.armour=true
            m.metalness*=steel?.52:.78
            m.roughness*=steel?1.4:1.14
            if(m.normalMap)m.normalScale.multiplyScalar(.73)
            m.emissiveMap=m.map
            m.emissive.setRGB(1,steel?1:.92,steel?1:.83)
            m.emissiveIntensity=steel?.29:red?.023:.075
            if(red)m.color.setRGB(.77,.76,.76)
            m.needsUpdate=true
          }
          if(light.preset==='ivory'&&m.isMeshStandardMaterial&&m.map&&!m.userData.ivory){
            // A little through-light softens the thin wing webbing. Sample
            // its own albedo, preserving every tendon and vein in the map.
            const web=m.name.toLowerCase().includes('membrane')
            m.userData.ivory=true
            m.emissiveMap=m.map
            m.emissive.setRGB(1,web?.48:.88,web?.68:.77)
            m.emissiveIntensity=web?.166:.152
            if(web)m.color.setRGB(.967,.68,.81)
            else m.color.setRGB(.949,.929,.911)
            m.needsUpdate=true
          }
          if(m.isMeshStandardMaterial&&panels===obsidian){
            m.userData.mlRoughness??=m.roughness
            m.roughness=.885*m.userData.mlRoughness
          }
          if(m.emissiveMap){
            m.userData.mlEmission??=m.emissiveIntensity
            m.emissiveIntensity=m.userData.mlEmission*(light.emission??1)
          }
        }
      this.shadowPoints=this.gallery&&!this.linen?projectedSamples(this.materials,this.span):[]
      this.shadowCtx.canvas.style.filter=this.linen?'blur(1.2px)':this.sweep?'blur(1.2px) opacity(.65)':this.gallery?'blur(1.7px) opacity(.38)':'none'
      if(this.boxes.length<panels.length) {
        if(!this.boxes.length)T.RectAreaLightUniformsLib.init()
        for(let i=this.boxes.length;i<panels.length;i++) {
          const panel=new T.RectAreaLight()
          this.scene.add(panel)
          this.boxes.push(panel)
        }
      }
      for(const [i,b] of this.boxes.entries()){
        b.visible=i<panels.length
        if(!b.visible)continue
        const [pos,size,ratio,power,color,aim]=panels[i]
        b.position.fromArray(pos)
        b.lookAt(...(aim??[0,1.3,0]))
        b.width=size
        b.height=size*ratio
        b.color.setRGB(...color)
        b.power=power*(light.boxes??1)
      }
      const {hemi,key,fill,edge}=this.lights
      hemi.color.setHex(this.sweep?0xfff4e6:0xfffdf8)
      hemi.groundColor.setHex(this.linen?0xffe1cb:this.sweep?0xeca56d:0xe7ebff)
      hemi.intensity=light.hemi??(this.gallery ? .44 : 1.58)
      key.intensity=light.key??(this.gallery?0:1.36)
      fill.intensity=light.fill??(this.gallery?0:.57)
      edge.intensity=light.edge??(this.gallery?0:1.4)
      this.scene.environmentIntensity=light.env??(this.gallery ? .18 : .42)
      this.floor.material.opacity=light.shadow??(this.gallery?0:.20)
    }
    async open(clip) {
      const pending=++this.token
      const cfg=clip.groom
      const available=cfg&&this.renderer.extensions.has('EXT_color_buffer_float')
      if (clip.model!==this.modelId||JSON.stringify(cfg)!==JSON.stringify(this.clip?.groom)) {
        this.close()
        const [data,guides]=await Promise.all([
          clip.web?MotionWeb.load(clip,()=>pending===this.token):unpack(clip,()=>pending===this.token),
          available?(clip.web?MotionWeb.guides(cfg,()=>pending===this.token):unpack({model:cfg.id,modelParts:cfg.parts,modelBytes:cfg.bytes,suffix:'hair'},()=>pending===this.token)):null
        ])
        if(pending!==this.token)return
        const packed=clip.web?data:MotionShape.extract(data)
        const gltf=await new T.GLTFLoader().parseAsync(packed.data,'')
        if(pending!==this.token){discard(gltf.scene);return}
        try{
          // A failed image decode can otherwise produce silent all-white
          // materials, particularly after a series of large model imports.
          gltf.scene.traverse(o=>{
            if(!o.isMesh)return
            for(const m of [o.material].flat()){
              const id=gltf.parser.associations.get(m)?.materials
              const cfg=gltf.parser.json.materials?.[id]
              if(cfg?.pbrMetallicRoughness?.baseColorTexture&&!m.map)throw Error('Texture unavailable. Reload this take to retry.')
            }
          })
          const ahead=clip.web&&typeof MotionAhead==='function'?MotionAhead(gltf,packed.targets,clip):null
          this.deform=MotionShape.install(gltf,packed.targets,ahead)
        }catch(err){discard(gltf.scene);throw err}
        // The parser keeps a complete copy of the binary chunk. Retain
        // only the live scene and actions once the accessors are loaded.
        this.animations=gltf.animations
        this.root=gltf.scene
        this.modelId=clip.model
        this.scene.add(this.root)
        this.bones=[]
        this.materials=[]
        let surface
        this.root.traverse(o=>{if(!surface&&o.isSkinnedMesh)surface=o})
        if(guides)this.coat=new MotionCoat(this.scene,surface,cfg,guides)
        this.occlusion=this.coat?.occlusion?{image:{value:this.coat.occlusion.image.texture},enabled:{value:true},
          eyes:cfg.eyes?.map(p=>vector().fromArray(p))}:null
        this.root.traverse(o=>{
          if(o.isBone)this.bones.push(o)
          if(!o.isMesh)return
          o.frustumCulled=false
          o.castShadow=true
          o.receiveShadow=true
          // Three shares the opaque depth pass between models. On a swap
          // from a textured body to a plain one it can otherwise try to
          // sample the previous take's already closed ImageBitmap.
          o.onBeforeShadow=(renderer,mesh,camera,shadow,geometry,depth)=>{
            if(!depth.alphaTest)depth.map=depth.alphaMap=null
          }
          const matched=m=>matchedMaterial(m,this.groundY,this.soft,this.satin,o===surface?this.occlusion:null,clip.light?.wardrobe,this.orbit)
          const variants={
            studio:o.material,
            matched:Array.isArray(o.material)?o.material.map(matched):matched(o.material),
            color:Array.isArray(o.material)?o.material.map(colorMaterial):colorMaterial(o.material),
            clay:new T.MeshStandardMaterial({color:0xb8bbbf,roughness:.8,side:T.DoubleSide}),
            wire:new T.MeshBasicMaterial({color:0x214a42,side:T.DoubleSide,wireframe:true,toneMapped:false})
          }
          o.userData.__ml=variants
          this.materials.push(o)
          for(const m of [o.material].flat()){
            for(const item of Object.values(m)) if(item?.isTexture)item.anisotropy=Math.min(this.renderer.capabilities.getMaxAnisotropy(),8)
          }
        })
        this.feet=collectFeet(this.materials,clip.light)
        this.mix=new T.AnimationMixer(this.root)
      }else if(this.clip?.light?.palms!==clip.light?.palms || this.clip?.light?.preset!==clip.light?.preset){
        this.feet=collectFeet(this.materials,clip.light)
      }
      // Toll plants the sword in the stage. The reference and the studio
      // shot only show the part above the stone. Keep the whole asset
      // in the file and let the wireframe reveal the buried steel.
      this.renderer.localClippingEnabled=clip.id==='vigil-toll'
      if(this.renderer.localClippingEnabled){
        const stone=new T.Plane(vector(0,1,0),.0005-(clip.floor??0))
        for(const mesh of this.materials){
          const set=mesh.userData.__ml
          if(![set.studio].flat().some(m=>m.name?.startsWith('Meridian')))continue
          for(const m of [set.studio,set.color,set.matched,set.clay].flat()){
            m.clippingPlanes=[stone];m.clipShadows=true;m.needsUpdate=true
          }
        }
      }
      this.clip=clip
      this.footFrame=null
      this.satin.value.set(cfg?.unlit??.776,cfg?.scale??(cfg?1:0),cfg?.glints?1:0)
      if(this.coat)this.coat.lastFrame=null
      this.effect?.dispose()
      this.effect=clip.effect==='gale'?window.MotionWind(T,this.scene)
        :clip.effect==='pyre'?MotionPyre.createStudyPyre(this.scene,this.root,this.materials):null
      this.obstacle?.dispose()
      this.obstacle=clip.obstacle?new MotionObstacle(T,this.scene,clip.obstacle):null
      this.mix.stopAllAction()
      const anim=typeof clip.animation==='string'?this.animations.find(a=>a.name===clip.animation):this.animations[clip.animation??0]
      this.anim=anim
      this.action=anim?this.mix.clipAction(anim):null
      if(this.action){
        this.action.setLoop(T.LoopOnce,1)
        this.action.clampWhenFinished=true
        this.action.reset().play()
        this.action.paused=true
      }
      this.applyFrame(0)
      this.follow=clip.light?.follow?this.root.getObjectByName(clip.light.follow):null
      this.origin=this.follow?vector().setFromMatrixPosition(this.follow.matrixWorld):null
      const box=new T.Box3().setFromObject(this.root,true)
      const dims=box.getSize(vector())
      this.orbitBody=null
      this.fit={center:box.getCenter(vector()),size:dims}
      const span=Math.max(.1,dims.y,dims.x,dims.z)
      this.span=span
      const light=clip.light||{}
      this.studio(light)
      this.blueStage=light.seamless?new MotionSweep(light.seamless,this.materials.find(m=>m.isSkinnedMesh),probe):null
      const {key}=this.lights
      key.target.position.copy(this.fit.center)
      key.position.fromArray(light.direction||(this.gallery?[-3.4,4.3,3.8]:[-3,5,4])).normalize().multiplyScalar(4*span).add(this.fit.center)
      this.keyHome=key.position.clone()
      Object.assign(key.shadow.camera,{left:-1.35*span,right:1.35*span,top:1.35*span,bottom:-1.35*span,near:.01,far:8*span})
      key.shadow.camera.updateProjectionMatrix()
      key.shadow.normalBias=span*.00085
      this.floor.position.y=clip.floor??0
      this.groundY.value=this.floor.position.y
      const unit=span>12?10**Math.ceil(Math.log10(span/12)):span<.5?.1:1
      this.grid.scale.setScalar(unit)
      this.scaleGrid.scale.setScalar(unit)
      this.floor.scale.setScalar(Math.max(1,unit))
      this.grid.position.y=this.floor.position.y+unit*.001
      const grid=document.getElementById('grid')
      if(grid)grid.title='Grid · '+(unit<4?25*unit+' cm':unit/4+' m')+' spacing (G)'
      this.setMaterial(clip.material || 'studio')
      return {bones:this.bones.length, duration:anim?.duration??0}
    }
    close(){
      this.deform?.dispose?.()
      this.heat?.dispose()
      this.heat=null
      this.trace?.dispose()
      this.trace=null
      this.coat?.dispose()
      this.coat=null
      this.occlusion=null
      this.effect?.dispose()
      this.effect=null
      this.obstacle?.dispose()
      this.obstacle=null
      if(this.root){
        this.mix.stopAllAction()
        this.mix.uncacheRoot(this.root)
        this.scene.remove(this.root)
        discard(this.root)
      }
      this.mix=this.action=this.anim=this.root=this.animations=this.modelId=this.deform=null
      this.bones=[]
      this.feet=[]
      this.pendant=null
      this.follow=this.origin=null
      this.orbitBody=null
      this.shadowPoints=[]
      this.blueStage=null
      this.materials=[]
      this.renderer.renderLists.dispose()
    }
    setMaterial(value){
      this.renderer.shadowMap.needsUpdate=true
      this.shading=value
      const pbr=value==='studio'||value==='clay'
      const mode=value==='softbox'?'matched':value
      this.soft.value=value==='softbox'?1:0
      this.renderer.toneMapping=pbr?(this.gallery?T.AgXToneMapping:T.NeutralToneMapping):T.NoToneMapping
      const light=this.clip?.light||{}
      this.renderer.toneMappingExposure=light.exposure??(this.gallery ? .80 : 1)
      const contrast=light.contrast??(this.gallery&&pbr?1.12:1)
      const saturation=light.saturation??(this.gallery&&pbr?1.19:1)
      const brightness=light.brightness??1
      const grade=value!=='color'&&value!=='wire'&&(contrast!==1||saturation!==1||brightness!==1)
      this.displayGrade=grade?'brightness('+brightness+') contrast('+contrast+') saturate('+saturation+')':'none'
      this.canvas.style.filter=this.displayGrade
      for(const o of this.materials||[])o.material=o.userData.__ml[mode]||o.userData.__ml.studio
      this.lights.key.castShadow=pbr
    }
    applyFrame(frame){
      this.frame=frame
      const secs=(this.clip.modelStart??0)+(frame/this.clip.fps)*(this.clip.modelSpeed??1)
      if(this.clip.effect==='gale')this.effect?.update(secs,null,this.wind?1:0)
      if(this.action){
        // glTF key times are float32. A double-precision i/fps can be just
        // below that key, selecting the previous pose on STEP tracks.
        this.action.time=clamp(Math.fround(secs),0,this.anim.duration)
        this.action.enabled=true
        this.mix.update(0)
      }
      this.deform?.(frame)
      this.root.updateMatrixWorld(true)
    }
    size(w,h) {
      this.w=w;this.h=h
      const cap=Math.min(this.touch?2:2.5,Math.max(2,window.devicePixelRatio||1),4096/w,3072/h,Math.sqrt(8700000/(w*h)))*this.resolution
      const W=Math.max(1,Math.round(w*cap)),H=Math.max(1,Math.round(h*cap))
      if(this.canvas.width!==W||this.canvas.height!==H) {
        this.renderer.setSize(W,H,false)
        this.shadowCtx.canvas.width=W
        this.shadowCtx.canvas.height=H
      }
    }
    render(frame,calibration,crop,orbit,pair,stacked=false,comparison=true){
      if(!this.root||!this.w)return
      if(this.frame!==frame)this.renderer.shadowMap.needsUpdate=true
      this.applyFrame(frame)
      // Finite image response is measured in source pixels. Return to
      // the native surface detail when zooming, orbiting or viewing 3D.
      this.coat?.update(this.renderer,frame,this.fur && this.shading==='matched')
      if(this.occlusion)this.occlusion.enabled.value=this.coat.mesh.visible
      const lens=this.clip.light?.lens
      this.radius=0
      if(lens&&this.coat?.mesh.visible&&comparison&&!pair&&!this.ground){
        const easing=clamp(1-(Math.abs(orbit.yaw)+Math.abs(orbit.pitch))/10-Math.abs(1-orbit.zoom)*1.7,0,1)
        this.radius=easing*lens*this.canvas.height/crop[3]
      }
      this.grid.visible=this.ground
      const r=this.renderer,w=this.canvas.width,h=this.canvas.height
      r.setScissorTest(!!pair)
      // Both angles refer to the very same deformed scene and animation.
      // Only the viewport and camera change between the two draws.
      const views=pair||[{camera:calibration,crop}]
      for(const [i,view] of views.entries()){
        const left=stacked?0:Math.round(i*w/views.length)
        const right=stacked?w:Math.round((i+1)*w/views.length)
        const top=stacked?Math.round(i*h/views.length):0
        const bottom=stacked?Math.round((i+1)*h/views.length):h
        const span=this.panelWidth=right-left
        const high=this.panelHeight=bottom-top
        r.setViewport(left,h-bottom,span,high)
        if(pair)r.setScissor(left,h-bottom,span,high)
        const ctx=this.shadowCtx
        ctx.save()
        ctx.translate(left,top)
        ctx.beginPath();ctx.rect(0,0,span,high);ctx.clip()
        this.panel(frame,view.camera,view.crop,orbit)
        ctx.restore()
      }
      // Reproject only the part of a calibrated frustum that crosses the
      // seam. Preserve the other view's color and clear depth inside this
      // narrow strip. The same live skin and attachment supply the pixels.
      if(pair&&!stacked&&this.clip.overrun&&Math.abs(orbit.yaw)+Math.abs(orbit.pitch)+
        Math.abs(orbit.x)+Math.abs(orbit.y)+Math.abs(1-orbit.zoom)<1e-5){
        const auto=r.autoClear
        const edge=Math.round(w*.5)
        try{
          r.autoClear=false
          for(let i=1;i>=0;i--){
            const extra=this.clip.overrun[i]
            if(!extra)continue
            const v=views[i],cw=v.crop[2],ch=v.crop[3]
            const pixels=Math.max(1,Math.round(extra*(i?w-edge:edge)/cw))
            const left=i?edge-pixels:edge
            const correction=(i?1:-1)*.5*(cw+extra)/extra
            r.setViewport(left,0,pixels,h)
            r.setScissor(left,0,pixels,h)
            r.clearDepth()
            this.panel(frame,{...v.camera,frustumX:correction},[0,0,extra,ch],orbit,true)
          }
        }finally{r.autoClear=auto}
      }
      if(pair){r.setScissorTest(false);r.setViewport(0,0,w,h)}
    }
    panel(frame,calibration,crop,orbit,seam=false){
      const cfg=sampled(calibration,frame)
      this.orbit.value=T.MathUtils.smoothstep(Math.hypot(orbit.yaw,orbit.pitch),.02,37)
      const aspect=crop[2]/crop[3],box=this.fit
      const baseline=cfg.height??(cfg.scale?crop[3]/cfg.scale:Math.max(box.size.y,box.size.x/aspect)*1.18)
      const height=Math.max(.0001,baseline)
      const yaw=((cfg.yaw??0)+orbit.yaw)*rad
      const pitch=clamp((cfg.pitch??0)+orbit.pitch,-89.99,89.99)*rad
      const v=vector(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      const aim=vector(cfg.x??box.center.x,cfg.y??box.center.y,cfg.z??(Object.keys(cfg).length?0:box.center.z))
      if(cfg.space==='image'){
        // Tracking offsets describe the centre in rotated camera space.
        // Undo the base rotation once so orbiting keeps the same pivot.
        const a=(cfg.yaw??0)*rad,b=(cfg.pitch??0)*rad
        aim.set(cfg.x??0,cfg.y??0,cfg.z??0)
          .applyAxisAngle(vector(0,0,1),(cfg.roll??0)*rad)
          .applyAxisAngle(vector(1,0,0),-b)
          .applyAxisAngle(vector(0,1,0),a)
        if(this.follow&&!cfg.fov&&!cfg.distance){
          // The orthographic take records X/Y camera travel only. Follow
          // the live hips along the original optical axis to keep the
          // performer centred when orbiting a long flight.
          const delta=vector().setFromMatrixPosition(this.follow.matrixWorld).sub(this.origin)
          const axis=vector(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b))
          aim.addScaledVector(axis,axis.dot(delta))
          this.lights.key.target.position.copy(this.fit.center).add(delta)
          this.lights.key.position.copy(this.keyHome).add(delta)
        }
      }
      // Solver cameras give the vertical extent at image-space z=0.
      // At depth z the projection divides x/y by (1 - z / distance).
      const perspective=!!(cfg.fov||cfg.distance)
      const camera=this.camera=perspective?this.perspective:this.ortho
      const distance=cfg.distance??(cfg.fov?height/(2*Math.tan(cfg.fov*rad/2)):Math.max(height,this.span)*4)
      camera.position.copy(aim).addScaledVector(v,distance)
      camera.lookAt(aim)
      if(cfg.roll)camera.rotateZ(cfg.roll*rad)
      camera.near=Math.max(.0001,distance/1000)
      camera.far=distance+this.span*28
      if(perspective) {
        camera.fov=cfg.fov??(2*Math.atan(height/(2*distance))/rad)
        camera.aspect=aspect
      }else{
        camera.left=-height*aspect*.5
        camera.right=-camera.left
        camera.top=height*.5
        camera.bottom=-camera.top
      }
      camera.zoom=orbit.zoom
      camera.updateProjectionMatrix()
      const mat=camera.projectionMatrix.elements
      // Anamorphic source correction changes only the camera projection.
      // Frame transforms, vertices and animation stay in world units.
      mat[5]*=cfg.stretchY??1
      const tx=orbit.x+(cfg.frustumX??0)*orbit.zoom
      if(perspective){mat[8]-=2*tx;mat[9]+=2*orbit.y}
      else{mat[12]+=2*tx;mat[13]-=2*orbit.y}
      const lens=seam?1:frameOrbit(this,frame,camera,orbit)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      if(this.clip.effect==='pyre'){
        camera.updateMatrixWorld(true)
        this.effect?.update(this.action?.time??this.frame/this.clip.fps,this.wind,camera)
        // The thin membrane picks up the heat pulse from the jaw.
        const light=this.effect.fx.warmth.value
        for(const m of this.materials)if(m.material.name?.toLowerCase().includes('membrane'))
          m.material.emissiveIntensity=.166+.391*light
      }
      // A horizontal floor viewed edge-on collapses to one line. Fade
      // in a measured backdrop for near-level orthographic comparisons.
      const backdrop=perspective?0:clamp(1-Math.abs(pitch)/.22,0,1)
      this.scaleGrid.visible=this.ground&&backdrop>0
      if(this.scaleGrid.visible){
        this.scaleGrid.position.set(0,this.floor.position.y,0).addScaledVector(v,-2*this.span)
        this.scaleGrid.quaternion.copy(camera.quaternion)
        this.scaleGrid.rotateX(Math.PI/2)
        this.scaleGrid.material.opacity=.26*backdrop
      }
      this.grid.visible=this.ground&&backdrop<.98
      this.grid.material.opacity=.34*(1-backdrop)
      const pbr=this.shading==='studio'||this.shading==='clay'
      this.floor.visible=pbr&&this.floor.material.opacity>0&&(pitch>.002||perspective)
      if(seam)this.grid.visible=this.scaleGrid.visible=this.floor.visible=false
      if(this.obstacle){
        this.obstacle.update(v,this.feet,measure,this.footFrame===this.frame,this.shading==='wire')
        this.footFrame=this.frame
      }
      if(this.radius>.1)this.coat.composite(this.renderer,this.scene,camera,this.panelWidth,this.panelHeight,this.radius)
      else this.renderer.render(this.scene,camera)
      if(this.clip.effect==='pyre'){
        const bloom=this.wind&&this.shading==='studio'&&this.frame>=18
        this.canvas.style.filter=bloom?'none':this.displayGrade
        if(bloom){
          this.heat??=new MotionBloom()
          const fire=T.MathUtils.smoothstep(frame,45,72)*(1.-.76*T.MathUtils.smoothstep(frame,110,120))
          this.heat.apply(this.renderer,this.panelWidth,this.panelHeight,lens*orbit.zoom,this.clip.light||{},this.effect.fx.warmth.value,fire)
        }
      }
      if(!seam)this.drawContacts(pitch,lens*orbit.zoom/height,aim,orbit)
      this.drawBones()
    }
    drawContacts(pitch,pixels,aim,orbit) {
      const ctx=this.shadowCtx,w=this.panelWidth,h=this.panelHeight
      ctx.clearRect(0,0,w,h)
      const pool=this.clip.light?.pool
      if((!this.feet.length&&!pool)||this.shading==='color'||this.shading==='wire')return
      this.blueStage?.draw(ctx,this.camera,pitch,pixels,this.groundY.value,w,h,aim,this.frame,measure)
      const strength=this.clip.light?.contact??(this.gallery ? .40 : (this.shading==='matched' ? .42 : .34))
      if(strength<=0||pitch<-.02)return
      const density=pixels*h,base=this.groundY.value
      const size=this.span*(this.clip.light?.contactSize??(this.gallery ? .35 : 1))
      if(!(size>0))return
      const ellipse=(x,y,rx,ry,alpha,angle)=>{
        ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(rx,ry)
        const ink=ctx.createRadialGradient(0,0,0,0,0,1)
        ink.addColorStop(0,'#211e29');ink.addColorStop(1,'#211e2900')
        ctx.globalAlpha=clamp(alpha,0,1)
        ctx.fillStyle=ink
        ctx.fillRect(-1,-1,2,2)
        ctx.restore()
      }
      const c=this.camera
      this.obstacle?.floor(ctx,c,w,h)
      const axis=vector(1,0,0).applyQuaternion(c.quaternion)
      const angle=Math.atan2(axis.y,Math.sqrt(axis.x*axis.x+axis.z*axis.z))
      const p=vector()
      if(pool){
        // The levitating subject has no floor. Project a soft ellipsoid at
        // the studio's nominal ground level, preserving the shaft of light
        // even when the long body dives below it or the camera turns.
        const [x,z,a,b,r,alpha]=pool
        const m=c.matrixWorld.elements
        const xx=(a*m[0])**2+(r*m[1])**2+(b*m[2])**2
        const xy=-(a*a*m[0]*m[4]+r*r*m[1]*m[5]+b*b*m[2]*m[6])
        const yy=(a*m[4])**2+(r*m[5])**2+(b*m[6])**2
        const d=Math.hypot(xx-yy,2*xy)
        const rx=Math.sqrt(Math.max(0,(xx+yy+d)*.5))
        const ry=Math.sqrt(Math.max(0,(xx+yy-d)*.5))
        p.set(x,base,z).project(c)
        ellipse((1+p.x)*w*.5,(1-p.y)*h*.5,rx*density,ry*density,alpha,.5*Math.atan2(2*xy,xx-yy))
      }
      // An edge-on camera collapses the ground plane. For a jump, add
      // the reference light's moving penumbra relative to the live hips.
      // Fade residual framing corrections as soon as we leave that view.
      const flight=this.clip.light?.flight
      if(flight&&this.frame>=flight[0][0]&&this.frame<flight[flight.length-1][0]){
        const i=flight.findIndex(k=>k[0]>this.frame)
        const a=flight[i-1],b=flight[i],t=(this.frame-a[0])/(b[0]-a[0])
        const at=k=>a[k]+(b[k]-a[k])*t
        const lock=clamp(1-Math.hypot(orbit.pitch,orbit.yaw*.3)/9,0,1)
        const span=Math.max(Math.sin(pitch),0)
        const anchor=this.root.getObjectByName('Hips')??this.bones[0]
        if(anchor){
          p.setFromMatrixPosition(anchor.matrixWorld).addScaledVector(axis,at(1)*lock)
          p.y=base-at(2)*lock
          p.project(c)
          const r=density*at(3)
          ellipse((1+p.x)*w*.5,(1-p.y)*h*.5,r,Math.max(1.4,.010*density)+.53*r*span,at(4),angle)
        }
      }
      if(this.pendant) {
        // Project the centre of the bell over the floor. While the bell
        // hangs or swings the footprint changes width and density.
        p.set(0,1.45,0).applyMatrix4(this.pendant.matrixWorld)
        const gap=Math.max(.15,p.y-base-1.02)
        const power=.58*Math.exp(-gap*.57)
        p.y=base
        const angleToFloor=clamp((c.position.y-base)/Math.max(.1,c.position.distanceTo(p)),.04,1)
        p.project(c)
        const x=(1+p.x)*w*.5,y=(1-p.y)*h*.5
        const radius=density*(1.13+.41*gap)
        ellipse(x,y,radius*1.35,radius*(.05+angleToFloor),power*.84,angle)
        ellipse(x,y,radius*.75,radius*(.031+.64*angleToFloor),power*.67,angle)
      }
      // Broad fill under a body held above the floor. Each lobe follows
      // its own moving joint and softens as that section rises.
      for(const [joint,along,bodyRadius,alpha] of this.clip.light?.shadows??[]) {
        const b=this.root.getObjectByName(joint)
        if(!b)continue
        p.set(0,along,0).applyMatrix4(b.matrixWorld)
        const gap=Math.max(.025,p.y-base-bodyRadius)
        p.y=base
        const span=clamp((c.position.y-base)/Math.max(.01,c.position.distanceTo(p)),.04,1)
        const power=alpha*Math.exp(-.68*gap)
        p.project(c)
        const x=(1+p.x)*w*.5,y=(1-p.y)*h*.5
        const r=density*(bodyRadius+.49*gap)
        ellipse(x,y,r*1.44,r*(.068+span)*1.29,power*.63,angle)
        ellipse(x,y,r*.98,r*(.032+span)*.93,power*.89,angle)
      }
      if(this.shadowPoints.length&&pitch>.005) {
        const scale=Math.max(.035,Math.sin(pitch))
        const alpha=clamp(5/this.shadowPoints.length,.009,.034)
        for(const [m,i] of this.shadowPoints){
          m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld)
          const elevation=Math.max(0,p.y-base)
          const r=density*(.22+.37*elevation)
          p.x+=(this.sweep ? .56 : .12)*elevation
          p.z+=(this.sweep ? -.5 : .5)*elevation
          p.y=base
          p.project(c)
          ellipse((1+p.x)*w*.5,(1-p.y)*h*.5,r,r*scale,alpha,angle)
        }
      }
      for(const points of this.feet){
        let low=Infinity
        const cached=this.footFrame===this.frame
        for(const point of points)low=Math.min(low,(cached?point[2]:measure(point)).y)
        const clearance=Math.max(0,(low-base)/size)
        const opacity=strength*Math.exp(-clearance*21)
        if(opacity<.004)continue
        let weight=0
        p.set(0,0,0)
        for(const [,,v]of points){
          const t=Math.exp(-85*(v.y-low)/size)
          p.addScaledVector(v,t)
          weight+=t
        }
        p.divideScalar(weight)
        p.y=base
        p.project(c)
        const x=(1+p.x)*w*.5,y=(1-p.y)*h*.5
        const scale=density*size*(1+clearance*3)
        const narrow=Math.max(1.5,scale*(.0057+.10*Math.sin(pitch)))
        const broad=Math.max(3,scale*(.010+.226*Math.sin(pitch)))
        ellipse(x,y,scale*.30,broad,opacity*.46,angle)
        ellipse(x,y,scale*.14,narrow,opacity*.79,angle)
        if(this.linen)ellipse(x+scale*.29,y-scale*.036,scale*.55,narrow*.89,opacity*.16,angle-.12)
      }
      this.footFrame=this.frame
    }
    drawBones(){
      if(!this.skeleton)return
      // Keep the color pass intact for comparisons. Drawing the thin
      // skeleton after lens effects keeps every projected joint crisp.
      this.trace??=MotionRig.createRigView(T,this.overlay,this.root,{overlay:true})
      this.trace.set(true)
      this.trace.update(1,this.camera)
      const r=this.renderer,auto=r.autoClear
      try{r.autoClear=false;r.render(this.overlay,this.camera)}
      finally{r.autoClear=auto}
    }
  }
  return Stage
})()

