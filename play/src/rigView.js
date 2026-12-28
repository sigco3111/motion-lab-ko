// A second view of the existing skin. The rig uses world-space joint
// centres from the live skeleton, including animation, IK and cloth drivers.
// update() takes wall time, so a paused frame can still be dissected.
export function createRigView(T,scene,actor,{overlay=false}={}) {
  actor=actor.scene??actor
  const skins=[],jointSet=new Set()
  actor.traverse(o=>{
    if(!o.isSkinnedMesh||!o.skeleton||!o.material||o.userData?.rigHelper)return
    skins.push(o)
    for(const b of o.skeleton.bones)jointSet.add(b)
  })
  // Some glTFs have two sibling primitives referring to the same skeleton.
  // When given an individual primitive, include the rest of that one body.
  if(actor.isSkinnedMesh&&actor.parent){
    for(const o of actor.parent.children){
      if(o!==actor&&o.isSkinnedMesh&&o.skeleton===actor.skeleton&&!o.userData?.rigHelper)skins.push(o)
    }
  }
  const vector=()=>new T.Vector3()
  const excluded=/helper|marker|(?:^|_)ik(?:$|_)|aimtarget|aimpoint|polevector|sockettarget|contactpad|^rootmotion|(?:^|_)end(?:site)?$|^(?:left|right)?(?:lid|eye|lash|iris|naris|rim|gastrocnemius|vastus|gular|diaphragm)/i
  const fine=/claw|spur|finger|digit|frill|tongue|toe|tail|ear|pennant|streamer|mandible|bell|throat|jaw|fang|thumb|pinky|phalange/i
  const jointMap=new Map()
  for(const bone of jointSet){
    const name=bone.name||''
    if(excluded.test(name)||bone.userData?.rigHelper)continue
    const detail=fine.test(name)
    const hub=/^(?:hips|pelvis|prosoma|carriage|chest|head|skull|mask)$/i.test(name)||/wingsocket|wingwrist/i.test(name)
    const radius=hub?1.22:/claw|spur|tongue|toe|pennant|streamer/i.test(name)?.53:
      detail?.69:/neck|spine/i.test(name)?.87:1
    jointMap.set(bone,{bone,hub,detail,radius,point:vector(),distance:0,x:0,y:0,pin:0,fade:1})
  }
  const joints=[...jointMap.values()]
  const primitives=[]
  for(const j of joints){
    let p=j.bone.parent
    while(p&&!jointMap.has(p))p=p.parent
    const parent=jointMap.get(p)
    if(parent)primitives.push({a:parent,b:j,node:false,order:0})
    primitives.push({a:j,b:j,node:true,order:0})
  }
  const sweep={value:new T.Vector4()}
  const range={value:new T.Vector4()}
  const field=makeField(T,primitives.length,sweep,range,overlay)
  const plane=new T.Group()
  plane.name='Rig · radiograph'
  plane.renderOrder=32765
  plane.add(field.mesh)
  scene.add(plane)
  plane.visible=false
  let active=false,clock=0,weight=0,attached=false,dead=false
  const shells=[]
  const variants=new Map()
  function shell(source) {
    if(variants.has(source))return variants.get(source)
    const glass=source.clone()
    const key=source.customProgramCacheKey()
    glass.transparent=true
    glass.forceSinglePass=true
    glass.depthWrite=false
    glass.depthTest=true
    glass.depthFunc=T.LessEqualDepth
    glass.onBeforeCompile=function(shader,renderer) {
      // Keep game-specific colour, light, cutout and morph hooks. Operate
      // on the rendered colour, after lighting and colour conversion.
      source.onBeforeCompile.call(this,shader,renderer)
      installSkin(shader,sweep)
    }
    glass.customProgramCacheKey=()=>key+'|rig-radiograph-1'
    variants.set(source,glass)
    return glass
  }
  function layer(o){
    const source=o.material
    const glass=Array.isArray(source)?source.map(shell):shell(source)
    // Only the nearest piece of shell is allowed to transmit. Otherwise
    // a folded wing or several layers of fabric rapidly become opaque.
    const depth=o.customDepthMaterial?.clone()??new T.MeshDepthMaterial()
    if(o.customDepthMaterial){
      depth.onBeforeCompile=o.customDepthMaterial.onBeforeCompile
      depth.customProgramCacheKey=o.customDepthMaterial.customProgramCacheKey.bind(o.customDepthMaterial)
    }
    const first=Array.isArray(source)?source[0]:source
    depth.side=first.side
    depth.alphaTest=first.alphaTest
    if(first.alphaTest){depth.map=first.map;depth.alphaMap=first.alphaMap}
    depth.depthWrite=true
    depth.transparent=true
    depth.forceSinglePass=true
    depth.colorWrite=false
    const mask=new T.SkinnedMesh(o.geometry,depth)
    mask.name='Rig · nearest surface'
    mask.userData.rigHelper=true
    mask.frustumCulled=false
    mask.skeleton=o.skeleton
    mask.bindMatrix.copy(o.bindMatrix)
    mask.bindMatrixInverse.copy(o.bindMatrixInverse)
    mask.bindMode=o.bindMode
    mask.morphTargetInfluences=o.morphTargetInfluences
    mask.morphTargetDictionary=o.morphTargetDictionary
    mask.layers.mask=o.layers.mask
    mask.renderOrder=-32000
    mask.raycast=()=>{}
    return {o,source,glass,mask,depth}
  }
  function attach(){
    if(attached)return
    if(overlay){attached=true;return}
    if(!shells.length)for(const o of skins)shells.push(layer(o))
    for(const {o,glass,mask,source} of shells){o.rigSource=source;o.material=glass;o.add(mask)}
    attached=true
  }
  function restore(){
    if(!attached)return
    for(const {o,source,glass,mask} of shells){
      if(o.material===glass)o.material=source
      delete o.rigSource
      delete o.rigAmount
      mask.removeFromParent()
    }
    plane.visible=attached=false
  }
  function set(value){
    active=!dead&&!!joints.length&&!!value
    return active
  }
  // During loading, warm only the alternate materials. r170 queues the
  // compilation synchronously before polling KHR_parallel_shader_compile.
  // Restore the scene immediately, including if the caller doesn't await.
  async function prime(renderer,camera,draw=true){
    if(dead||!joints.length)return
    const live=attached
    let pending
    try{
      attach()
      const queue=new T.Group()
      // A temporary traversal list, without reparenting any scene node.
      queue.children.push(...skins,field.mesh)
      const compile=renderer.compileAsync??renderer.compile
      pending=compile.call(renderer,queue,camera,scene)
    }finally{
      if(!live)restore()
    }
    await pending
    // ANGLE can defer native pipeline specialization until a real draw.
    // Do it behind the loading curtain, limited to a tiny corner of the
    // back buffer. Set draw=false for a compile-only call outside loading.
    if(!draw||active||attached||dead||renderer.getRenderTarget())return
    const scissor=renderer.getScissor(new T.Vector4())
    const test=renderer.getScissorTest()
    try{
      active=true
      update(1,camera)
      renderer.setScissor(0,0,2,2)
      renderer.setScissorTest(true)
      renderer.render(scene,camera)
    }finally{
      renderer.setScissor(scissor)
      renderer.setScissorTest(test)
      restore()
      active=false
      clock=weight=0
    }
  }
  function update(dt,camera){
    if(dead||!active&&!clock)return
    clock=Math.max(0,Math.min(1,clock+Math.max(0,dt||0)*(active?1.37:-1.78)))
    weight=clock*clock*(3-2*clock)
    if(!clock){restore();return}
    attach()
    if(!overlay)for(const o of skins)o.rigAmount=weight
    camera.updateWorldMatrix(true,false)
    if(actor.isSkinnedMesh){
      actor.updateWorldMatrix(true,false)
      for(const b of jointSet)if(!jointSet.has(b.parent))b.updateWorldMatrix(true,true)
    }else actor.updateWorldMatrix(true,true)
    const view=camera.matrixWorldInverse.elements
    const proj=camera.projectionMatrix.elements
    const aspect=camera.aspect||proj[5]/proj[0]
    let bottom=Infinity,top=-Infinity,near=Infinity,far=-Infinity
    for(const j of joints){
      const p=j.point.setFromMatrixPosition(j.bone.matrixWorld)
      j.distance=-(view[2]*p.x+view[6]*p.y+view[10]*p.z+view[14])
      const scale=camera.isPerspectiveCamera?.5*proj[5]/Math.max(.001,j.distance):.5*proj[5]
      j.x=(view[0]*p.x+view[4]*p.y+view[8]*p.z+view[12])*scale
      j.y=(view[1]*p.x+view[5]*p.y+view[9]*p.z+view[13])*scale
      bottom=Math.min(bottom,p.y);top=Math.max(top,p.y)
      near=Math.min(near,j.distance);far=Math.max(far,j.distance)
    }
    plane.visible=far>0&&skins.some(o=>o.visible)
    for(let p=actor;p&&plane.visible;p=p.parent)plane.visible=p.visible
    if(!plane.visible)return
    const height=Math.max(.0001,top-bottom)
    const span=Math.max(.0001,2*(camera.isPerspectiveCamera?.5*(near+far):1)/proj[5])
    const depth=Math.max(.17*span,far-near)
    range.value.set((near+far)*.5,1/depth,span,camera.isPerspectiveCamera?1:0)
    sweep.value.set(top+(.34-weight*1.68)*height,1/height,weight,aspect)
    // Use projected spacing rather than a distance cutoff. A foreshortened
    // tail or a cluster of knuckles quietly recedes behind the main joints.
    // The marks remain centred on the bone origins at every camera angle.
    const portrait=Math.min(1,Math.sqrt(Math.max(.44,aspect)))
    const scale=portrait*(joints.length>80?.91:1)*(overlay?1.16:1)
    const center=(near+far)*.5
    for(const a of joints){
      let room=1
      const base=.00427*scale*a.radius
      const relative=camera.isPerspectiveCamera?Math.max(.87,Math.min(1.17,1+(center-a.distance)/depth*.30)):1
      const size=base*relative
      const reach=size+.0095*scale
      for(const b of joints){
        if(b===a)continue
        const dx=b.x-a.x,dy=b.y-a.y
        if(Math.abs(dx)>reach||Math.abs(dy)>reach)continue
        const gap=Math.sqrt(dx*dx+dy*dy)/Math.max(.00001,size+.00427*scale*b.radius)
        if(gap>1.54)continue
        // Smooth priority through a depth crossing. A limb endpoint never
        // moves to compensate for a crowded marker.
        const rival=Math.max(0,Math.min(1,.56+(b.radius-a.radius)*1.6+(a.distance-b.distance)/depth*5))
        const space=Math.max(0,Math.min(1,(gap-.23)/1.31))
        room=Math.min(room,1-rival*(1-space*space*(3-2*space)))
      }
      a.fade=(a.hub?.43:a.detail?.15:.23)+(a.hub?.57:a.detail?.85:.77)*room
      a.pin=size*(.53+.47*room)
    }
    let count=0
    for(const p of primitives){
      const {a,b,node}=p
      p.order=(a.distance+b.distance)*.5-(node?.024*depth:0)
      p.length=node?0:Math.hypot(a.x-b.x,a.y-b.y)
    }
    // Back to front for hidden-line tint. Pin circles sort just in front of
    // their shafts, never in front of another limb on the camera side.
    primitives.sort((a,b)=>b.order-a.order)
    for(const p of primitives){
      if(!p.node&&p.length<.0002)continue
      field.write(p,count++,scale)
    }
    field.submit(count)
  }
  function dispose(){
    if(dead)return
    restore()
    scene.remove(plane)
    field.dispose()
    for(const m of variants.values())m.dispose()
    for(const s of shells)s.depth.dispose()
    active=false
    clock=weight=0
    dead=true
  }
  return {set,toggle:()=>set(!active),update,prime,dispose,
    get active(){return active},get weight(){return weight},
    get count(){return joints.length},get total(){return jointSet.size}}
}

const reveal=`
  uniform vec4 uRigScan;
  float rigHeight(float y){return (y-uRigScan.x)*uRigScan.y;}
  float rigFade(float h) {
    return max(smoothstep(-.201,.195,h)*smoothstep(.0,.122,uRigScan.z),smoothstep(.86,1.,uRigScan.z));
  }
  float rigFlash(float h){
    return (exp(-abs(h)*82.)*.83+.28*exp(-abs(h)*13.))*4.*uRigScan.z*(1.-uRigScan.z);
  }
`
function installSkin(shader,sweep){
  const key='#include <project_vertex>'
  const varying='varying vec3 vRigView; varying float vRigAltitude;\n'
  if(!shader.vertexShader.includes(key))return
  shader.uniforms.uRigScan=sweep
  shader.vertexShader=varying+shader.vertexShader.replace(key,key+'\nvRigView=-mvPosition.xyz;vRigAltitude=(modelMatrix*vec4(transformed,1.)).y;')
  const body=shader.fragmentShader
  const hasNormal=body.includes('normal_fragment_begin')
  const end=body.lastIndexOf('}')
  shader.fragmentShader=varying+reveal+body.slice(0,end)+`
    {
      vec3 N=${hasNormal?'normalize(normal)':'normalize(cross(dFdx(vRigView),dFdy(vRigView)))'};
      vec3 E=normalize(vRigView);
      float high=rigHeight(vRigAltitude);
      float w=rigFade(high);
      float shine=rigFlash(high);
      float m=1.-clamp(abs(dot(N,E)),0.,1.);
      float rim=m*m*(.44+.56*m);
      float key=max(0.,dot(N,vec3(-.601,.739,.294)));
      float luma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
      vec3 dye=vec3(.009,.036,.099)+vec3(.042,.134,.225)*luma;
      dye+=vec3(.037,.112,.181)*key;
      dye+=vec3(.151,.397,.488)*rim+vec3(.38,.72,.92)*pow(m,8.);
      dye+=gl_FragColor.rgb*.079;
      vec3 col=mix(gl_FragColor.rgb,dye,w)+vec3(.27,.798,.978)*shine;
      float alpha=mix(gl_FragColor.a,.856+.125*rim,w);
      gl_FragColor=vec4(col,alpha);
    }
  `+body.slice(end)
}

function makeField(T,maxCount,sweep,range,overlay){
  const geometry=new T.InstancedBufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array([
    0,-1,0, 1,-1,0, 1,1,0, 0,1,0
  ]),3))
  geometry.setIndex([0,1,2,0,2,3])
  function channel(id){
    const a=new T.InstancedBufferAttribute(new Float32Array(4*maxCount),4)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(id,a)
    return a
  }
  const start=channel('rigA'),end=channel('rigB'),params=channel('rigParams')
  const style=channel('rigStyle')
  const material=new T.ShaderMaterial({
    uniforms:{uRigScan:sweep,uRigDepth:range,uRigOverlay:{value:+overlay}},
    vertexShader:segments,fragmentShader:paint,
    depthTest:false,depthWrite:false,transparent:true,
    toneMapped:false,side:T.DoubleSide,forceSinglePass:true
  })
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Rig · live joints'
  mesh.renderOrder=32765
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  return {mesh,
    write(p,i,scale){
      const {a,b,node,length}=p
      const u=a.point,v=b.point
      const width=Math.min(1,Math.max(.45,length*44))
      const adjusted=node?b.pin:.00258*scale*width*b.radius
      const strength=node?b.fade:Math.min(1,length/(.008*scale))*(.46+.54*Math.max(a.fade,b.fade))
      start.setXYZW(i,u.x,u.y,u.z,a.distance)
      end.setXYZW(i,v.x,v.y,v.z,b.distance)
      params.setXYZW(i,node?1:0,adjusted,node?+b.hub:a.pin,node?+b.detail:b.pin)
      style.setXYZW(i,strength,b.radius,a.fade,b.fade)
    },
    submit(n){
      start.needsUpdate=end.needsUpdate=params.needsUpdate=style.needsUpdate=true
      geometry.instanceCount=n
    },
    dispose(){geometry.dispose();material.dispose()}
  }
}

// Project the actual two endpoints before expanding the silhouette.
// Widths and antialiasing are stable for a thin wing tip and a close-up.
const vars=`
  uniform vec4 uRigDepth;
  uniform float uRigOverlay;
  varying vec2 vCoord;
  varying vec4 vLine;
  varying vec4 vFlags;
  varying vec4 vStyle;
  varying vec4 vRange;
`
const segments=vars+reveal+`
  attribute vec4 rigA;
  attribute vec4 rigB;
  attribute vec4 rigParams;
  attribute vec4 rigStyle;
  void main(){
    vec4 a=projectionMatrix*viewMatrix*vec4(rigA.xyz,1.);
    vec4 b=projectionMatrix*viewMatrix*vec4(rigB.xyz,1.);
    if(a.w<=.0001||b.w<=.0001){gl_Position=vec4(3.,3.,3.,1.);return;}
    vec2 metric=vec2(uRigScan.w,1.)*.5;
    vec2 p=a.xy/a.w*metric;
    vec2 q=b.xy/b.w*metric;
    vec2 d=q-p;
    float len=length(d);
    vec2 dir=len>.00001?d/len:vec2(1.,0.);
    float node=rigParams.x;
    vec2 perspective=clamp(.5*uRigDepth.z*projectionMatrix[1][1]/vec2(a.w,b.w),vec2(.65),vec2(1.34));
    vec2 r=rigParams.y*mix(perspective,vec2(1.),node);
    float pad=max(max(r.x,r.y)*2.8,.010);
    vec2 uv=vec2(mix(-pad,len+pad,position.x),position.y*pad);
    vec2 pt=p+dir*uv.x+vec2(-dir.y,dir.x)*uv.y;
    gl_Position=vec4(pt/metric,0.,1.);
    vCoord=uv;
    vLine=vec4(len,r.x,r.y,node);
    vFlags=rigParams;
    vStyle=rigStyle;
    vRange=vec4(rigA.w,rigB.w,rigA.y,rigB.y);
  }`
const paint=vars+reveal+`
  void main(){
    float len=vLine.x;
    float joint=vLine.w;
    float t=clamp(vCoord.x/max(.00005,len),0.,1.);
    float z=mix(vRange.x,vRange.y,t);
    float h=rigHeight(mix(vRange.z,vRange.w,t));
    float reveal=rigFade(h);
    if(reveal<.001)discard;
    float front=clamp(.5-(z-uRigDepth.x)*uRigDepth.y,0.,1.);
    float importance=smoothstep(.45,1.,vStyle.y);
    float hub=vFlags.z;
    float fade=(.804+.19*front+.082*uRigOverlay)*vStyle.x;
    float pixel=length(vec2(dFdx(vCoord.x),dFdy(vCoord.x)));
    float base=mix(vLine.y,vLine.z,t);
    float small=(.48+.23*importance+.15*uRigOverlay)*pixel;
    float pinSize=(.97+.82*importance+.3*hub+.32*uRigOverlay)*pixel;
    float r=max(base,mix(small,pinSize*mix(.51,1.,vStyle.x),joint));
    float taper=.31+.69*min(t/.195,(1.-t)/.805);
    float radius=mix(max(small,r*taper),r,joint);
    vec2 p=vCoord-vec2(t*len,0.);
    float d=length(p);
    float core=1.-smoothstep(-.57*pixel,.57*pixel,d-radius);
    float border=(.68+.22*uRigOverlay)*pixel;
    float outline=1.-smoothstep(border-.53*pixel,border+.53*pixel,d-radius);
    float halo=.125*exp(-1.63*max(0.,d-radius)/max(.84*r,pixel));
    float peak=rigFlash(h);
    vec3 dark=vec3(.005,.049,.099);
    vec3 frost=mix(vec3(.20,.659,.836),vec3(.47,.943,1.),front);
    vec3 white=mix(vec3(.67,.928,.977),vec3(1.,1.,1.),front);
    frost=mix(frost,vec3(.38,1.,.714),uRigOverlay);
    white=mix(white,vec3(.851,1.,.932),uRigOverlay);
    vec3 stroke;
    if(joint>.5){
      float q=d/r;
      vec2 U=p/r;
      float roundness=sqrt(max(.0,1.-q*q));
      float gloss=max(.0,dot(vec3(U,roundness),vec3(-.34,.51,.79)));
      float ring=smoothstep(.60,.91,q);
      float pin=1.-smoothstep(.32,.61,q);
      stroke=frost*(.46+.47*gloss)+vec3(.43,.42,.36)*pin+.53*pow(gloss,8.);
      stroke=mix(stroke,white,ring);
      stroke=mix(stroke,mix(vec3(1.,.647,.26),vec3(1.,.943,.762),pin),hub*(1.-ring));
    }else{
      float side=clamp(p.y/max(radius,pixel),-1.,1.);
      float lobe=.41+.33*(1.-abs(side))+.17*side;
      float glint=1.-smoothstep(.0,.38,abs(side-.11));
      stroke=mix(frost*lobe,white,.65+.19*glint+.09*importance-.29*uRigOverlay);
      stroke+=.125*(1.-smoothstep(.0,.11,abs(t-.195)));
    }
    float alpha=mix(halo*vStyle.x,min(fade,1.),outline);
    if(joint<.5){
      // Keep both anchor circles complete even on a steep trajectory
      // where the nearer half of a shaft sorts ahead of its endpoint.
      float gap=min(length(vCoord)-vFlags.z,length(vCoord-vec2(len,0.))-vFlags.w);
      alpha*=smoothstep(.18*pixel,1.22*pixel,gap);
    }
    vec3 col=mix(vec3(.05,.625,1.),dark,outline);
    col=mix(col,stroke+peak*.51,core);
    gl_FragColor=vec4(col,alpha*reveal);
  }`

