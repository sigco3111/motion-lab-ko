import * as T from 'three'
import {fetchBytes} from '../src/stream.js'

// Ordinary playback never fetches the high-detail guide pack or allocates
// the floating-point render targets used to attach the coat.
async function readGuides(id) {
  if(globalThis.SKYHOOK?.packs)return fetchBytes({url:'packs/'+id+'.hair.bin'})
  const raw=await new Promise((resolve,reject)=>{
    const tag=document.createElement('script')
    const done=()=>{
      const bytes=globalThis.SKYHOOK_HAIR?.[id]
      tag.remove()
      if(bytes){
        delete globalThis.SKYHOOK_HAIR
        resolve(bytes)
      }else reject(Error('The high-detail coat pack for '+id+' could not be opened.'))
    }
    tag.onload=tag.onerror=done
    tag.src='packs/'+id+'.hair.js'
    document.head.appendChild(tag)
  })
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(raw):Uint8Array.from(atob(raw),c=>c.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}

const skinVertex=`
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>
  out vec3 worldP;
  out vec3 worldN;
  uniform ivec2 sheet;
  void main() {
    #include <skinbase_vertex>
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>
    worldP=(modelMatrix*vec4(transformed,1.)).xyz;
    worldN=normalize(mat3(modelMatrix)*objectNormal);
    ivec2 tc=ivec2(gl_VertexID%sheet.x,gl_VertexID/sheet.x);
    gl_Position=vec4((vec2(tc)+.5)*2./vec2(sheet)-1.,0.,1.);
    gl_PointSize=1.;
  }
`
const skinFragment=`
  in vec3 worldP;
  in vec3 worldN;
  layout(location=0) out vec4 coords;
  layout(location=1) out vec4 normals;
  void main() {
    coords=vec4(worldP,1.);
    normals=vec4(worldN,1.);
  }
`

// Vertex IDs and barycentric coordinates remain valid through every
// morph target and skeletal pose. Reconstruct just the tangent basis.
const hairHeader=`
  attribute uvec3 faceIDs;
  attribute vec2 rootUV;
  attribute vec3 handle,endOffset;
  attribute vec4 stain;
  uniform highp sampler2D skinnedP,skinnedN;
  uniform vec3 curveScale,gust;
  uniform float strength;
  varying vec3 fiberColor;
  ivec2 cell(int i) {
    int w=textureSize(skinnedP,0).x;
    return ivec2(i%w,i/w);
  }
`
const curve=`
  ivec3 ids=ivec3(faceIDs);
  ivec2 a=cell(ids.x),b=cell(ids.y),c=cell(ids.z);
  vec3 p0=texelFetch(skinnedP,a,0).xyz;
  vec3 p1=texelFetch(skinnedP,b,0).xyz;
  vec3 p2=texelFetch(skinnedP,c,0).xyz;
  vec3 weights=vec3(rootUV,1.-rootUV.x-rootUV.y);
  vec3 root=mat3(p0,p1,p2)*weights;
  vec3 n=normalize(mat3(texelFetch(skinnedN,a,0).xyz,texelFetch(skinnedN,b,0).xyz,texelFetch(skinnedN,c,0).xyz)*weights);
  vec3 u=p1-p0;
  vec3 x=normalize(u-n*dot(n,u)+1e-12);
  mat3 basis=mat3(x,cross(n,x),n);
  vec3 tip=basis*(endOffset*curveScale.y);
  vec3 bend=length(tip)*(gust-n*dot(n,gust));
  vec3 mid=root+basis*(handle*curveScale.x)+bend*.26;
  vec3 endPos=root+tip+bend;
  mid.y=max(.0001,mid.y);
  endPos.y=max(.0001,endPos.y);
  float t=position.x;
  vec3 a0=mix(root,mid,t),b0=mix(mid,endPos,t);
  vec3 tangent=normalize(b0-a0+1e-11);
  vec3 center=mix(a0,b0,t);
  vec3 ray=normalize(cameraPosition-center);
  vec3 crossSection=normalize(cross(ray,tangent)+1e-11);
  float radius=stain.w*curveScale.z*strength;
  vec3 strandPosition=center+crossSection*position.y*radius;
  vec3 objectNormal=normalize(n+.10*tangent*t);
  fiberColor=stain.rgb*position.z;
`

function strandMaterial(mesh,target,params) {
  const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.91,metalness:0})
  const source=mesh.rigSource??mesh.material
  const style=source.onBeforeCompile?.bind(source)
  material.customProgramCacheKey=()=> 'skyhook-coat-v1'
  material.onBeforeCompile=(shader,renderer)=>{
    style?.(shader,renderer)
    shader.uniforms.skinnedP={value:target.textures[0]}
    shader.uniforms.skinnedN={value:target.textures[1]}
    Object.assign(shader.uniforms,params)
    shader.vertexShader=hairHeader+shader.vertexShader
      .replace('#include <beginnormal_vertex>',curve)
      .replace('#include <begin_vertex>','vec3 transformed=strandPosition;')
    shader.fragmentShader='varying vec3 fiberColor;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','diffuseColor.rgb*=sRGBTransferEOTF(vec4(fiberColor,1.)).rgb;')
  }
  return material
}

function strandGeometry(data,count){
  const g=new T.InstancedBufferGeometry()
  g.setIndex([0,2,1,1,2,3,2,4,3,3,4,5])
  const profile=[0,-.87,.93, 0,.87,.93, .52,-.64,1, .52,.64,1, 1,-.04,1.047, 1,.04,1.047]
  g.setAttribute('position',new T.BufferAttribute(Float32Array.from(profile),3))
  const attr=(name,Type,base,dim,normalized=true)=>{
    const values=new Type(data,32+base*count,dim*count)
    g.setAttribute(name,new T.InstancedBufferAttribute(values,dim,normalized))
  }
  attr('faceIDs',Uint32Array,0,3,false)
  attr('rootUV',Uint16Array,12,2)
  attr('handle',Int16Array,16,3)
  attr('endOffset',Int16Array,22,3)
  attr('stain',Uint8Array,28,4)
  g.instanceCount=count
  return g
}

function addWhiskers(mesh,data,offset,count) {
  const skeleton=mesh.skeleton,head=skeleton.getBoneByName('Head')
  if(!head||count!==2640)return
  const g=new T.BufferGeometry()
  const section=i=>new T.BufferAttribute(new Float32Array(data,offset+i*12*count,3*count),3)
  g.setAttribute('position',section(0))
  g.setAttribute('normal',section(1))
  g.morphTargetsRelative=true
  g.morphAttributes.position=[section(2),section(3)]
  const rgb=new Float32Array(count*3),indices=[]
  const tone=new T.Color()
  for(let j=0;j<44;j++){
    const shade=.89+.18*Math.sin(j*1.92)**2
    for(let k=0;k<12;k++){
      const u=(.30+.61*T.MathUtils.smoothstep(k,0,7))*shade
      tone.setRGB(u,u,u*1.026,T.SRGBColorSpace)
      for(let side=0;side<5;side++){
        const a=j*60+k*5+side,b=j*60+k*5+(side+1)%5
        tone.toArray(rgb,a*3)
        if(k<11)indices.push(a,b,a+5,b,b+5,a+5)
      }
    }
  }
  g.setAttribute('color',new T.BufferAttribute(rgb,3))
  g.setIndex(indices)
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.59,metalness:.005,side:T.DoubleSide})
  const fan=new T.Mesh(g,material)
  fan.name='Whiskers'
  fan.frustumCulled=false
  fan.matrixAutoUpdate=false
  fan.matrix.multiplyMatrices(skeleton.boneInverses[skeleton.bones.indexOf(head)],mesh.bindMatrix)
  fan.receiveShadow=true
  head.add(fan)
  return fan
}

// Restrict wet highlights to the small eye regions in bind space.
// Retain the scene's existing material and rim shader on the entire body.
function catchlights(mesh,cat){
  const m=mesh.rigSource??mesh.material
  const compile=m.onBeforeCompile,key=m.customProgramCacheKey
  const oldKey=key.call(m)
  m.customProgramCacheKey=()=>oldKey+'-eyes-'+(cat?'Altai':'Votive')
  m.onBeforeCompile=(shader,renderer)=>{
    compile.call(m,shader,renderer)
    const radius=cat?'.014,.014,.016':'.10,.113,.137'
    const a=cat?'.13674,.63366,.53056':'.380,1.857,2.820'
    const b=cat?'.04793,.63460,.57418':'.139,1.857,2.906'
    shader.vertexShader='varying float eyeMask;\n'+shader.vertexShader.replace('#include <begin_vertex>',[
      '#include <begin_vertex>',
      'vec3 lens=vec3('+radius+');',
      'float eyeDistance=min(length((position-vec3('+a+'))/lens),length((position-vec3('+b+'))/lens));',
      'eyeMask=1.-smoothstep(.68,1.30,eyeDistance);'
    ].join('\n'))
    shader.fragmentShader='varying float eyeMask;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',[
      'if(eyeMask>.001){',
      '  vec3 eyeN=normalize(normal);',
      '  float flash=pow(max(0.,dot(eyeN,normalize(vec3(-.33,.38,.99)))),63.);',
      '  float fill=pow(max(0.,dot(eyeN,normalize(vec3(-.22,.54,.92)))),12.);',
      cat?'  outgoingLight+=vec3(.59,.78,.92)*eyeMask*(.43*flash+.063*fill);':
          '  outgoingLight+=vec3(.68,.12,.021)*eyeMask*smoothstep(.10,.56,diffuseColor.r-diffuseColor.g);',
      '}',
      '#include <opaque_fragment>'
    ].join('\n'))
  }
  m.needsUpdate=true
  return ()=>{m.onBeforeCompile=compile;m.customProgramCacheKey=key;m.needsUpdate=true}
}

class Coat {
  constructor(renderer,scene,mesh,id,data) {
    const header=new DataView(data)
    const count=header.getUint32(8,true)
    const whiskers=header.getUint32(28,true)
    const vertices=mesh.geometry.attributes.position.count
    if(header.getUint32(0)!==0x434f4154||header.getUint32(4,true)!==1||
       data.byteLength!==32+32*count+48*whiskers||header.getUint32(12,true)>=vertices){
      throw Error('Hair pack does not match '+id)
    }
    this.scene=scene
    this.renderer=renderer
    this.surface=mesh
    this.cat=id==='Altai'
    this.count=count
    this.center=new T.Vector3()
    this.gust=new T.Vector3()
    this.aim=new T.Vector3()
    this.time=-1
    const width=512,height=Math.ceil(vertices/width)
    const target=this.target=new T.WebGLRenderTarget(width,height,{
      count:2,type:T.FloatType,depthBuffer:false,stencilBuffer:false,
      minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
    })
    this.pass=new T.Scene()
    this.camera=new T.OrthographicCamera()
    if(this.cat) {
      // In r170 the previous shadow pass can mark the body's geometry
      // current for this frame. Give the changing position attribute a
      // separate upload ticket before sampling the coat. It shares the
      // same GPU buffer and submits no draw or extra morph texture.
      const sync=new T.BufferGeometry()
      sync.setAttribute('position',mesh.geometry.attributes.position)
      sync.setDrawRange(0,0)
      sync.boundingSphere=new T.Sphere(new T.Vector3(),1)
      const upload=this.upload=new T.Points(sync,new T.PointsMaterial({visible:false}))
      upload.frustumCulled=false
      this.pass.add(upload)
    }
    const skin=new T.ShaderMaterial({
      uniforms:{sheet:{value:[width,height]}},
      vertexShader:skinVertex,fragmentShader:skinFragment,glslVersion:T.GLSL3,
      toneMapped:false,depthTest:false,depthWrite:false,blending:T.NoBlending
    })
    const points=this.points=new T.Points(mesh.geometry,skin)
    Object.assign(points,{
      isSkinnedMesh:true,frustumCulled:false,matrixAutoUpdate:false,
      skeleton:mesh.skeleton,bindMatrix:mesh.bindMatrix,bindMatrixInverse:mesh.bindMatrixInverse,
      morphTargetInfluences:mesh.morphTargetInfluences
    })
    this.pass.add(points)
    const scales=new T.Vector3(...[16,20,24].map(i=>header.getFloat32(i,true)))
    this.params={curveScale:{value:scales},gust:{value:this.gust},strength:{value:1}}
    const g=strandGeometry(data,count)
    const material=strandMaterial(mesh,target,this.params)
    const strand=this.strand=new T.Mesh(g,material)
    strand.name=id+' · guard hairs'
    strand.frustumCulled=false
    strand.receiveShadow=true
    strand.castShadow=false
    strand.renderOrder=2
    strand.visible=false
    scene.add(strand)
    if(whiskers)this.fan=addWhiskers(mesh,data,32+count*32,whiskers)
    this.removeHighlights=catchlights(mesh,this.cat)
  }
  update(camera,time,velocity){
    const {surface,points,renderer,cat}=this
    // Retract fibres during the live radiograph so the fur does not
    // obscure a transparent skin. Keep the groom and gust state intact.
    const reveal=T.MathUtils.smoothstep(surface.rigAmount??0,.025,.66)
    if(this.fan)this.fan.visible=reveal<.84
    if(reveal>=1){this.strand.visible=false;return}
    // Keep a hint of wind at rest. Forward velocity lays the longer
    // hairs back against the animal as it reaches a full run.
    const dt=time-this.time
    const air=cat?.084:.132
    this.aim.set(-air+.04*Math.cos(time*2.73),.015*Math.sin(time*3.3),.025*Math.sin(time*1.74))
    if(velocity)this.aim.addScaledVector(velocity,cat?-.032:-.016)
    this.aim.clampLength(0,.32)
    if(dt<0||dt>.25||this.time<0)this.gust.copy(this.aim)
    else this.gust.lerp(this.aim,-Math.expm1(-dt*13))
    this.time=time
    if(this.fan){
      const pull=T.MathUtils.smoothstep(velocity?.length()??0,.45,4.4)
      const fan=surface.userData.studyFan
      const forward=(.35+.15*Math.sin(2.72*time))*(1-pull)
      const back=.82*pull+.05*Math.sin(3.85*time)**2
      this.fan.morphTargetInfluences[0]=fan?T.MathUtils.lerp(forward,fan.forward,fan.amount):forward
      this.fan.morphTargetInfluences[1]=fan?T.MathUtils.lerp(back,fan.back,fan.amount):back
    }
    const base=cat?.97:.90
    const distance=camera.position.distanceTo(this.center.setFromMatrixPosition(surface.skeleton.bones[0].matrixWorld))
    const far=distance/(cat?2.4:8.84)
    const amount=T.MathUtils.clamp(2.1-far*.75,.33,1)
    this.strand.geometry.instanceCount=Math.round(this.count*amount)
    this.params.strength.value=base*(1-reveal)/Math.sqrt(amount)
    points.matrix.copy(surface.matrixWorld)
    points.matrixWorldNeedsUpdate=true
    // A previous shadow pass can mark the skeleton current before
    // Three advances the render frame. The skin pass must always see
    // today's pose, including after a fast seek or teleport.
    surface.skeleton.update()
    const prev=renderer.getRenderTarget()
    try{
      renderer.setRenderTarget(this.target)
      renderer.render(this.pass,this.camera)
    }finally{renderer.setRenderTarget(prev)}
    this.strand.visible=true
  }
  dispose(){
    this.removeHighlights()
    if(this.fan){
      this.fan.removeFromParent()
      this.fan.geometry.dispose()
      this.fan.material.dispose()
    }
    this.scene.remove(this.strand)
    if(this.upload){
      this.upload.geometry.deleteAttribute('position')
      this.upload.geometry.dispose()
      this.upload.material.dispose()
    }
    this.strand.geometry.dispose()
    this.strand.material.dispose()
    this.points.material.dispose()
    this.target.dispose()
  }
}

export function createCoat(renderer,scene,model,id){
  let body
  if(id==='Altai'||id==='Votive')model.scene.traverse(o=>{if(o.isSkinnedMesh&&!body)body=o})
  const available=!!body&&renderer.extensions.has('EXT_color_buffer_float')
  let active=null,ticket=0,pending=null
  function clear(){
    active?.dispose()
    active=null
  }
  return {
    available,
    get active(){return !!active},
    async setQuality(setting){
      const serial=++ticket
      if(!available||setting!=='high'){clear();return false}
      if(active)return true
      try{
        if(!pending)pending=readGuides(id).finally(()=>{pending=null})
        const data=await pending
        if(serial!==ticket)return false
        active=new Coat(renderer,scene,body,id,data)
        return true
      }catch(e){
        if(serial===ticket)console.warn('Using the standard coat.',e.message)
        return false
      }
    },
    update(camera,time,velocity){active?.update(camera,time,velocity)},
    dispose(){ticket++;clear()}
  }
}
