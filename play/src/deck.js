import * as T from 'three'
import {createRailFilter} from './rail.js'
import {createHarbor} from '../port/port.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
const tau=Math.PI*2, v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), up=v(0,1,0), right=v(1,0,0), front=v(0,0,1)
function rng(seed=29173){return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)}
const material=(color,metalness=.16,roughness=.65)=>new T.MeshStandardMaterial({color,metalness,roughness})
const polar=(a,r,h)=>v(Math.sin(a)*r,h,-Math.cos(a)*r)
const rim=5.65
export function shadowBlob(parent,sz=1,alpha=.52){
 const c=document.createElement('canvas');c.width=c.height=128
 const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,1,64,64,64)
 for (let [d,k] of [[0,1],[.24,.83],[.5,.46],[.77,.12],[1,0]])g.addColorStop(d,'rgba(9,2,19,'+k+')')
 ctx.fillStyle=g;ctx.fillRect(0,0,128,128)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
 const m=new T.MeshBasicMaterial({transparent:true,map,depthWrite:false,opacity:alpha,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
 let o=new T.Mesh(new T.PlaneGeometry(sz,sz),m);o.rotation.x=-Math.PI/2;parent.add(o);o.position.y=.003;o.renderOrder=1;return o
}
export async function setupDeck(scene,renderer,A,readModel){
 let rand=rng(),sampler=new T.TextureLoader(),textures=await Promise.all(['port','hills','deck'].map(k=>sampler.loadAsync(A[k])))
 let [bay,hills,boards]=textures
 for(let t of textures){t.colorSpace=T.SRGBColorSpace;t.anisotropy=4}
 boards.anisotropy=Math.min(16,renderer.capabilities.getMaxAnisotropy())
 const sky=new T.Mesh(new T.SphereGeometry(83,64,36),new T.ShaderMaterial({
  depthWrite:false,side:T.BackSide,toneMapped:false,
  uniforms:{sea:{value:bay},valley:{value:hills}},
  vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec3 dir;uniform sampler2D sea;uniform sampler2D valley;'+
  'void main(){vec3 r=normalize(dir);float a=atan(r.x,-r.z)/3.14159265;float u=a*.89+.5;float v=.556+asin(r.y)*.918;'+
  'float q=fract(a*.5)*2.;vec3 warm=texture2D(sea,vec2(u,v),1.13).rgb;vec3 cool=texture2D(valley,vec2((q-1.)*.89+.5,v),1.19).rgb;'+
  'vec3 sky=mix(warm,cool,smoothstep(.453,.545,abs(a)));sky=mix(sky,vec3(.68,.7,.83),.095+.13*(1.-smoothstep(.18,.56,v)));'+
  'sky=mix(sky,vec3(.165,.493,.722),smoothstep(.84,1.15,v));sky=mix(sky,vec3(.45,.52,.65),1.-smoothstep(-.16,.17,v));'+
  // At steep viewing angles the panorama ends above the foot of the deck.
  // Reproject two patches of its painted water on a plane below the harbor.
  `if(v<.055){
    vec2 p=cameraPosition.xz+r.xz*((cameraPosition.y+28.)/max(.1,-r.y));
    vec2 tile=p*vec2(.027,.035)+vec2(.22,.17);
    tile+=.025*sin(tile.yx*13.+tile*4.);
    tile=abs(fract(tile)*2.-1.)*2.-1.;
    vec3 farWater=texture2D(sea,vec2(.5,.489)+vec2(.061,.052)*tile,.33).rgb;
    vec2 ripple=abs(fract(p*vec2(.051,.071)+vec2(.061,.32))*2.-1.)*2.-1.;
    vec3 nearWater=texture2D(sea,vec2(.49,.491)+vec2(.051,.044)*ripple,.45).rgb;
    vec3 haze=mix(vec3(.516,.57,.693),mix(farWater,nearWater,.41)*vec3(.63,.9,1.14),.55);
    sky=mix(sky,haze,1.-smoothstep(-.265,.055,v));
  }`+
  'gl_FragColor=vec4(sky,1.);'+ "\n#include <colorspace_fragment>\n}"
 }))
 sky.renderOrder=-200;sky.frustumCulled=false;scene.add(sky)
 scene.fog=new T.FogExp2(0xdabeaf,.026)
 const sun=new T.DirectionalLight(0xffddab,2.6)
 sun.position.set(-5.6,7.2,-4.0);sun.castShadow=true
 Object.assign(sun.shadow.camera,{near:.12,far:24,left:-7.1,right:7.1,top:7.1,bottom:-7.1})
 sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.011;sun.shadow.bias=-.00018;sun.shadow.radius=2.4
 const horizon=new T.HemisphereLight(0xfff7f2,0x9f849a,1.72)
 const key=new T.DirectionalLight(0xffeee2,1.23);key.position.set(4,6,4)
 const edge=new T.DirectionalLight(0x8fdff9,.76);edge.position.set(6,1,-3)
 scene.add(horizon,sun,key,edge)
 const floorMat=new T.MeshStandardMaterial({map:boards,color:0xe4eeff,metalness:.085,roughness:.65,bumpMap:boards,bumpScale:.009})
 floorMat.onBeforeCompile=s=>{
   s.vertexShader='varying vec3 posW;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n posW=(modelMatrix*vec4(position,1.)).xyz;')
   s.fragmentShader='varying vec3 posW;\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+
   'vec2 p=posW.xz;float a=atan(p.x,p.y),r=length(p); float vignette=1.-smoothstep(3.35,5.76,r)*.32;float shaft=.5+.5*cos(p.x*1.8-p.y*.98);'+
   'float sunlight=smoothstep(-2.,6.,-p.x-p.y+.4*shaft);diffuseColor.rgb*=vignette*mix(vec3(.76,.88,1.12),vec3(1.32,1.14,.9),sunlight);'+
   'diffuseColor.rgb+=sunlight*sunlight*vec3(.065,.033,.012);')
 }
 const plat=new T.Mesh(new T.CircleGeometry(rim,224),floorMat)
 plat.rotation.x=-Math.PI/2;plat.receiveShadow=true;scene.add(plat)
 // Batch the turned brass and timber pieces by material.
 const old=material(0x654022,.61,.48),gold=material(0xe9a553,.57,.44),brass=material(0xc98141,.56,.47),steel=material(0x20424a,.57,.59),green=material(0x327678,.4,.57),rope=material(0xb28a59,.04,.91),mahog=material(0x673430,.06,.67),ceram=material(0xead5a0,.23,.56),navy=material(0x152532,.42,.52),slate=material(0x313c52,.45,.55),scarlet=material(0x9d2924,.08,.89)
 const emit=new T.MeshBasicMaterial({color:0xffda7a,toneMapped:false})
 const rail=createRailFilter(T),batch=new Map()
 function push(geo,mat,at=v(),q=null){
  if(!batch.has(mat))batch.set(mat,[])
  if(q)geo.applyQuaternion(q)
  geo.translate(at.x,at.y,at.z)
  if(geo.index){const src=geo;geo=geo.toNonIndexed();src.dispose()}
  rail.mark(geo)
  batch.get(mat).push(geo)
 }
 function rod(x,y,r,m,sides=10,br=r){
  const d=y.clone().sub(x);let q=new T.Quaternion().setFromUnitVectors(up,d.clone().normalize())
  push(new T.CylinderGeometry(br,r,d.length(),sides),m,x.clone().lerp(y,.5),q)
 }
 function cap(at,r,h,mat,n=16,top=r){push(new T.CylinderGeometry(top,r,h,n),mat,at)}
 function bead(at,r,m,segments=10){push(new T.SphereGeometry(r,segments,7),m,at)}
 function ring(at,r,t,m,n=32,vertical=false){
  let g=new T.TorusGeometry(r,t,7,n)
  if(!vertical)g.rotateX(Math.PI*.5)
  push(g,m,at)
 }
 function box(at,s,m,yaw=0){const geo=new T.BoxGeometry(...s);geo.rotateY(yaw);push(geo,m,at)}
 function cord(x,y,sag,width,m,div=14){
   let mid=x.clone().lerp(y,.5);mid.y-=sag*2
   const c=new T.QuadraticBezierCurve3(x,mid,y)
   push(new T.TubeGeometry(c,div,width,6,false),m);return c
 }
 function flush(parent,shadows=true){
  for(let [m,parts]of batch){
   let g=mergeGeometries(parts,false)
   for(let p of parts)p.dispose()
   let b=new T.Mesh(g,m);b.receiveShadow=shadows;b.castShadow=shadows&&m!==emit;parent.add(b)
  }
  batch.clear()
 }
 cap(v(0,-.34,0),rim+.17,.65,steel,196)
 ring(v(0,-.48,0),rim+.155,.082,brass,196)
 ring(v(0,-.17,0),rim+.18,.12,mahog,196)
 ring(v(0,-.018,0),rim+.03,.045,gold,196)
 ring(v(0,-.036,0),rim+.12,.063,old,196)
 for(let j=0;j<96;j++){
  const a=tau*j/96
  cap(polar(a,rim+.102,.03),.028,.039,brass,6)
  if(j%4===0)box(polar(a,rim+.19,-.33),[.102,.5,.14],brass,-a)
 }
 flush(scene)
 const flags=[],sides=[]
 function cloth(base,dx,height,width,mat,offset,shape=0){
  let g=new T.PlaneGeometry(width,height,10,18)
  let attr=g.attributes.position,rest=attr.array.slice()
  let colors=[]
  for(let j=0;j<attr.count;j++){let y=1-g.attributes.uv.getY(j),u=g.attributes.uv.getX(j);let t=.72+.18*Math.cos(u*12+y*3)+.1*Math.sin(y*14-.3);colors.push(t+.14,t+.06,t-.03)}
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  let o=new T.Mesh(g,mat);o.position.copy(base);o.rotation.y=dx;o.castShadow=true;o.receiveShadow=true
  o.frustumCulled=false;scene.add(o)
  flags.push({o,g,rest,attr,offset,shape,height,width})
 }
 function flagMaterial(fill,trim,badge){
  let cn=document.createElement('canvas');cn.width=256;cn.height=512
  let x=cn.getContext('2d');x.fillStyle=fill;x.fillRect(0,0,256,512)
  x.fillStyle=trim;x.lineWidth=3;x.strokeStyle=trim
  x.strokeRect(15,-7,226,490);x.fillRect(25,0,5,478);x.fillRect(226,0,5,478)
  x.fillRect(0,59,256,8);x.fillRect(0,74,256,3)
  x.save();x.translate(128,212);
  if(badge){
   x.beginPath();x.arc(0,0,31,Math.PI,2*Math.PI);x.fill()
   for(let i=0;i<7;i++){let a=(i/6)*Math.PI-Math.PI/2;x.save();x.rotate(a);x.beginPath();x.moveTo(-6,-39);x.lineTo(0,-(i%2?90:69));x.lineTo(6,-39);x.fill();x.restore()}
   for(let s of [1,-1]){x.save();x.scale(s,1);x.beginPath();x.moveTo(0,12);x.lineTo(88,-2);x.quadraticCurveTo(67,21,27,27);x.lineTo(0,106);x.fill();x.restore()}
  }else{x.rotate(Math.PI/4);x.fillRect(-31,-31,62,62);x.strokeRect(-42,-42,84,84)}
  x.restore()
  for(let j=0;j<3500;j++){x.fillStyle=rand()>.5?'#14071312':'#ffdea40f';x.fillRect(256*rand(),512*rand(),1+rand()*5,.5+rand()*2)}
  let map=new T.CanvasTexture(cn);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  return new T.MeshStandardMaterial({map,side:T.DoubleSide,roughness:.92,vertexColors:true,metalness:0})
 }
 const wine=flagMaterial('#c33524','#f5bb68',true),jade=flagMaterial('#116164','#f2c274',true)
 const railStart=scene.children.length
 const posts=18,R=rim-.065
 for(let j=0;j<posts;j++){
  let a=(j+.5)*tau/posts,b=(j+1.5)*tau/posts
  let h=j%3===0?1.14:.845
  const p=y=>polar(a,R,y),q=y=>polar(b,R,y)
  rail.post(p(0))
  cap(p(.28),.126,.57,steel,8,.09)
  for(let [y,x,n,m]of [[.023,.206,.086,old],[.083,.167,.047,brass],[.145,.137,.094,green],[.35,.113,.047,brass],[.59,.108,.083,old],[.652,.136,.05,gold],[.729,.097,.12,green],[.804,.119,.053,brass],[.86,.094,.086,navy]])cap(p(y),x,n,m,12)
  bead(p(.901),.078,gold)
  for(let i=0;i<4;i++)ring(p(.47+i*.025),.105,.014,rope,14)
  if(j%3===0){
   cap(p(.942),.085,.28,emit,8,.112)
   cap(p(1.118),.167,.123,steel,8,.077)
   ring(p(1.065),.125,.019,gold,14)
   bead(p(1.19),.045,gold)
   for(let t=0;t<4;t++){
    const d=polar(a+t*Math.PI/2,.096,0);rod(p(.828).add(d),p(1.075).add(d),.012,old,6)
   }
  }
  rail.link()
  let top=cord(p(.711),q(.711),.099,.022,rope),btm=cord(p(.456),q(.456),.139,.013,old)
  for(let t of [.105,.895])rod(top.getPointAt(t-.033),top.getPointAt(t+.033),.029,mahog,8)
 }
 flush(scene)
 rail.register(scene.children.slice(railStart))
 // Spars stand off the floor, with heraldry free to move around the turned brass hardware.
 const N=8
 for(let k=0;k<N;k++){
  const a=tau*(k+.5)/N,r=6.75,H=4.52+rand()*.68,pt=(y,h=r)=>polar(a,h,y)
  const plus=(p,d)=>p.add(polar(a+Math.PI/2,d,0))
  cap(pt(-.25),.34,2,old,10,.201)
  cap(pt(H*.5),.115,H,mahog,12,.067)
  for(let y of [.37,.72,1.94,H-.75,H-.32,H])cap(pt(y),.142,.106,brass,12)
  bead(pt(H+.09),.134,gold)
  const side=k%2===0?-1:1,h=H-.46,L=.92+rand()*.09
  let arm=plus(pt(h),side*(L+.33))
  rod(pt(h),arm,.045,old,14);bead(arm,.067,gold)
  rod(pt(h-.69),plus(pt(h),side*.5),.026,brass)
  cloth(plus(pt(h),side*(L*.5+.207)),-a,2.55,L,(k%4===1||k%4===2)?jade:wine,a*17,1)
  const bottom=pt(-1.5);rod(bottom,pt(-.23,5.6),.113,steel)
  let sec=new T.Group();flush(sec);scene.add(sec)
  sides.push({mesh:sec,flag:flags.at(-1).o,p:pt(1.23),a})
 }
 const harbor=await createHarbor(T,scene,A,readModel)
 A.harbor=null
 // Lightweight banks of petals. The tiny inconsistencies are intentional.
 let n=180,P=new Float32Array(n*3),xyz=P.slice(),F=new Float32Array(n*3)
 for(let i=0;i<3*n;i+=3){P[i]=rand()*23-11.5;P[i+1]=rand()*7-.5;P[i+2]=rand()*20-10;new T.Color(i%3===0?0xe35a31:0xffcb64).toArray(F,i)}
 let pGeo=new T.BufferGeometry();pGeo.setAttribute('position',new T.BufferAttribute(xyz,3));pGeo.setAttribute('color',new T.BufferAttribute(F,3))
 let dots=new T.Points(pGeo,new T.PointsMaterial({size:.019,transparent:true,opacity:.83,vertexColors:true,depthWrite:false}));dots.frustumCulled=false;scene.add(dots)
 function update(t,camera,aim,fighter=aim,performanceWeight=0){
   rail.update(fighter,camera.position,performanceWeight)
   // The harbor shades its own haze. Keep the deck legible when wide framing
   // pulls the camera back several ring diameters on a narrow screen.
   scene.fog.density=.026*12/Math.max(12,camera.position.distanceTo(aim))
   sky.position.copy(camera.position)
   harbor.update(t,camera)
   let eye=camera.position
   // A banner can cross the fighter's outline even when its mast is clear
   // of the camera's aim. Test both height ranges along the sightline.
   const dx=eye.x-fighter.x,dz=eye.z-fighter.z,span=Math.max(.01,Math.hypot(dx,dz))
   function blocks(p,r,low,high){
    const x=p.x-fighter.x,z=p.z-fighter.z,f=(x*dx+z*dz)/(span*span)
    if(f<0)return false
    const width=r+.92*Math.max(0,1-f)
    const from=Math.max(0,f-width/span),to=Math.min(1,f+width/span)
    if(from>to||Math.abs(x*dz-z*dx)>span*width)return false
    const top=1.97+(eye.y-1.97)*(eye.y>1.97?to:from)
    return eye.y*from<high&&top>low
   }
   const ray=aim.clone().sub(eye),raySq=ray.lengthSq(),off=v()
   for(let f of sides){
    off.copy(f.p).sub(eye)
    const along=off.dot(ray),cloth=f.flag.position
    const close=off.lengthSq()<2.8*2.8||(along>0&&along<raySq&&off.cross(ray).lengthSq()<1.26*1.26*raySq)
    const hidden=close||blocks(f.p,.25,-.4,cloth.y+.69)||blocks(cloth,1.1,cloth.y-2.65,cloth.y+.16)
    f.mesh.visible=f.flag.visible=!hidden
   }
   for(let {o,g,attr,rest,offset,shape,height,width} of flags){
    if(!o.visible)continue
    for(let j=0;j<attr.count;j++){
     let i=3*j,dx=rest[i],y=rest[i+1]-.5*height
     let yk=-y/height,ss=t*3.4+offset+dx*1.8-yk*5
     let wave=Math.sin(ss)+.23*Math.sin(ss*2.2+dx*3)
     let tip=shape?Math.abs(dx)/width*yk*yk:0
     attr.setXYZ(j,dx+yk*yk*(.22+.15*Math.cos(ss*.62)),y+tip*.63+yk*(.045*wave+.08),.24*yk*wave+.035*Math.sin(19*dx+ss*.42)+yk*yk*.32)
    }
    attr.needsUpdate=true;g.computeVertexNormals()
   }
   for(let i=0;i<P.length;i+=3){
    let k=t*.82+i;xyz[i]=(P[i]+11.5+t*(.45+.12*(i%5)))%23-11.5;xyz[i+1]=(P[i+1]+140-(i%6?.15:.048)*t)%7-.5+Math.sin(k*2)*.09;xyz[i+2]=P[i+2]+Math.sin(k)*.23
   }
   pGeo.attributes.position.needsUpdate=true
 }
 return {sun,key,edge,horizon,update,floor:plat}
}
