// A bent jet, integrated in world space. Samples are actual ballistic parcels 
// from the jaw rig, ordered along a moving local axis. The camera is arbitrary.
import * as T from 'three'
const V=(...a)=>new T.Vector3(...a),U=value=>({value}),W=24
const vertexShader=`
 uniform mat4 invProjection;
 uniform mat4 eyeMatrix;
 uniform vec4 crop;
 varying vec3 vOrigin,vStep;
 void main(){
   vec2 p=mix(crop.xy,crop.zw,uv);
   vec4 a=invProjection*vec4(p,-1.,1.);
   vec4 b=invProjection*vec4(p,.8,1.);
   vOrigin=(eyeMatrix*vec4(a.xyz/a.w,1.)).xyz;
   vStep=mat3(eyeMatrix)*(b.xyz/b.w-a.xyz/a.w);
   gl_Position=vec4(p,0.,1.);
 }`;
const fragmentShader=`
 precision highp sampler3D;
 varying vec3 vOrigin,vStep;
 uniform mat4 lens;
 uniform mat3 align;
 uniform vec3 source;
 uniform vec3 lo,hi;
 uniform vec4 chain[25];
 uniform vec3 parameters;
 uniform float clock;
 uniform float power;
 uniform float floorY;
 uniform highp sampler3D pyro;
 float n(vec3 p){return texture(pyro,p*.015625).r-.5;}
 float plume(vec3 p){
   // Curl the large crests into each other before adding hot filaments.
   vec3 warp=vec3(n(p*.59),n(p.zxy*.628+7.1),n(p.yxz*.681+5.8));
   p+=warp*1.38;
   float f=n(p)*.563;
   p=vec3(p.y+p.z*.33,-p.z+p.x*.16,p.x+p.y*.18)*2.06+vec3(6.1,10.5,13.);
   f+=n(p)*.273;
   p=vec3(p.z+p.y*.34,p.x+p.z*.18,-p.y+p.x*.152)*2.074+vec3(3.11,7.,1.9);
   f+=n(p)*.144+n(p*2.11+7.91)*.087;
   return f;
 }
 float jitter(vec2 pix){return fract(52.982*fract(dot(pix,vec2(.06711056,.00583715))));}
 void main(){
   vec3 world=normalize(vStep);
   vec3 eye=align*(vOrigin-source),rd=align*world;
   vec3 inv=sign(rd)/max(abs(rd),vec3(.0000001));
   vec3 u=(lo-eye)*inv,v=(hi-eye)*inv;
   vec3 first=min(u,v),last=max(u,v);
   float a=max(.0,max(first.x,max(first.y,first.z)));
   float b=min(last.x,min(last.y,last.z));
   if(floorY>-1000.&&world.y<-.0001) b=min(b,(floorY-vOrigin.y)/world.y);
   if(b<=a)discard;
   float entry=a;
   float lengthM=parameters.x;
   float scaleM=24./lengthM;
   float march=a+min(.017,(b-a)*.012)*jitter(gl_FragCoord.xy);
   float peak=0.,smoke=0.,irrad=0.,weight=0.,front=0.;
   float mixT=clock*17.83;
   float side=sqrt(max(.001,1.-rd.z*rd.z));
   for(int i=0;i<72;i++){
     if(march>b||weight>4.6)break;
     vec3 q=eye+rd*march;
     float s=clamp(q.z*scaleM,0.,24.);
     int j=min(int(s),23);
     vec4 c=mix(chain[j],chain[j+1],s-float(j));
     vec3 d=vec3(q.xy-c.xy,q.z-clamp(q.z,0.,lengthM));
     float r=max(.047,c.z);
     float radial2=dot(d,d);
     float outside=sqrt(radial2)-1.91*r;
     float stepLen=max(.018,r*.157);
     if(outside>.0){march+=max(stepLen,.54*outside);continue;}
     float distanceM=parameters.y+q.z;
     float along=clamp(distanceM/parameters.z,0.,1.);
     // Turbulence is advected down the stream, independent of viewpoint.
     vec3 local=d/max(.185,.61*r+.108);
     vec3 seed=vec3(local.x*1.12+clock*.54,local.y*1.09-clock*.43,
        10.2*log(max(.82,1.03+distanceM*.25))-mixT);
     float eddy=plume(seed*vec3(1.31,1.31,.97)+vec3(.0,.15*along,3.21));
     float shear=n(vec3(6.*d.x,6.*d.y,distanceM*2.42-2.58*mixT));
     float wave=eddy*2.47+.4*shear;
     float streak=n(vec3(local.x*6.,local.y*6.,distanceM*1.11-1.73*mixT));
     float shred=n(vec3(14.*local.xy,distanceM*3.9-3.7*mixT)+wave);
     wave+=.33*streak+.14*shred;
     float radius=sqrt(radial2)/r;
     float fuel=(1.-radius)+wave*(.38+1.14*sqrt(along));
     float flame=c.w*smoothstep(-.12,.27,fuel);
     float coverage=stepLen/r;
     float nearHeat=max(.0,.86-radius*.89+wave*.86+streak*.27);
     float heat=flame*nearHeat*(1.18-.45*along);
     if(flame>.088&&front==.0)front=march;
     float layer=exp(-.46*weight);
     irrad+=coverage*layer*heat*1.53;
     weight+=coverage*flame*1.83;
     peak=max(peak,heat);
     smoke+=coverage*(1.-smoothstep(.0,.44,abs(fuel+.05)))*.28*c.w*along;
     march+=stepLen;
   }
   if(weight+.17*smoke<.012)discard;
   if(front==0.)front=entry;
   vec4 hit=lens*vec4(vOrigin+world*front,1.);
   gl_FragDepth=clamp(.5+.5*hit.z/hit.w,0.,1.);
   float heat=(irrad*.60+.54*peak)*power;
   float burn=1.-exp(-1.25*weight);
   float cover=burn+(1.-burn)*(1.-exp(-smoke*.52));
   vec3 C=vec3(.219,.114,.088);
   C=mix(C,vec3(.93,.203,.018),smoothstep(.004,.193,heat+.036*burn));
   C=mix(C,vec3(1.,.657,.122),smoothstep(.061,.389,heat));
   C=mix(C,vec3(1.,.936,.548),smoothstep(.258,.66,heat));
   C=mix(C,vec3(1.,.991,.935),smoothstep(.52,1.04,heat));
   if(power>2.){
     C=mix(vec3(1.,.424,.341),vec3(1.,.94,.801),smoothstep(.0,.34,heat+.13*burn));
     C=mix(C,vec3(1.,1.,.989),smoothstep(.135,.678,heat));
     cover=burn+(1.-burn)*(1.-exp(-smoke*.269));
   }
   gl_FragColor=vec4(C,cover);
 }`
export function noiseVolume(){
 let key=881121
 const pixels=new Uint8Array(64*64*64)
 for(let i=0;i<pixels.length;i++){
  key=(Math.imul(key,1664525)+1013904223)|0
  pixels[i]=(key>>>24)&255
 }
 const tex=new T.Data3DTexture(pixels,64,64,64)
 tex.format=T.RedFormat;tex.type=T.UnsignedByteType;tex.minFilter=T.LinearFilter
 tex.magFilter=T.LinearFilter;tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping
 tex.unpackAlignment=1;tex.needsUpdate=true
 return tex
}
export function makeStream(group,texture){
 const matrix=new T.Matrix3(),lens=new T.Matrix4()
 const lo=V(),hi=V(),source=V(),chain=Array.from({length:W+1},()=>new T.Vector4())
 const box=new T.Vector4(),params=V(),X=V(),Y=V(),Z=V(),up=V(0,1,0),tmp=V(),t=V()
 const u={lo:U(lo),hi:U(hi),source:U(source),chain:U(chain),parameters:U(params),pyro:U(texture),
  invProjection:U(null),eyeMatrix:U(null),crop:U(box),align:U(matrix),lens:U(lens),clock:U(0),power:U(1),floorY:U(-3000)}
 const mat=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:u,transparent:true,depthWrite:false,toneMapped:false})
 const mesh=new T.Mesh(new T.PlaneGeometry(2,2),mat)
 mesh.name='The furnace';mesh.renderOrder=47;mesh.frustumCulled=false
 group.add(mesh)
 const coords=Array.from({length:96},()=>new T.Vector4())
 function update(nodes,time,camera,floor,power=1){
   mesh.visible=nodes.length>1
   if(!mesh.visible)return
   const n=nodes.length,first=nodes[0],last=nodes[n-1]
   source.copy(first.p);Z.subVectors(last.p,source)
   const length=Z.length()
   if(length<.04){mesh.visible=false;return}
   Z.divideScalar(length);X.crossVectors(Math.abs(Z.y)>.99?V(1,0,0):up,Z).normalize()
   Y.crossVectors(Z,X).normalize()
   matrix.set(X.x,X.y,X.z,Y.x,Y.y,Y.z,Z.x,Z.y,Z.z)
   lens.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
   params.set(length,first.d,Math.max(10,last.d,first.limit||0))
   u.invProjection.value=camera.projectionMatrixInverse;u.eyeMatrix.value=camera.matrixWorld
   u.clock.value=time;u.floorY.value=floor;u.power.value=power
   lo.setScalar(Infinity);hi.setScalar(-Infinity)
   for(let i=0;i<n;i++){
     const k=nodes[i],c=coords[i]
     tmp.subVectors(k.p,source).applyMatrix3(matrix)
     const z=i===0?0:i===n-1?length:Math.max(coords[i-1].w+.00001,tmp.z)
     c.set(tmp.x,tmp.y,k.r,z)
     const pad=k.r*1.89+.03
     lo.min(t.copy(tmp).addScalar(-pad));hi.max(t.copy(tmp).addScalar(pad))
   }
   let j=1
   for(let i=0;i<=W;i++){
    const z=i/W*length
    while(j<n-1&&coords[j].w<z)j++
    const a=coords[j-1],b=coords[j],f=T.MathUtils.clamp((z-a.w)/Math.max(.00001,b.w-a.w),0,1)
    chain[i].lerpVectors(a,b,f);chain[i].w=T.MathUtils.lerp(nodes[j-1].strength,nodes[j].strength,f)
   }
   // Draw only the projected bounds, including when the eye enters the flame.
   let x0=1,y0=1,x1=-1,y1=-1
   for(let i=0;i<8;i++){
    tmp.copy(source).addScaledVector(X,(i&1)?hi.x:lo.x).addScaledVector(Y,(i&2)?hi.y:lo.y).addScaledVector(Z,(i&4)?hi.z:lo.z)
    if(!camera.isOrthographicCamera&&tmp.applyMatrix4(camera.matrixWorldInverse).z>=-.001){x0=y0=-1;x1=y1=1;break}
    tmp.applyMatrix4(camera.isOrthographicCamera?lens:camera.projectionMatrix)
    x0=Math.min(x0,tmp.x);x1=Math.max(x1,tmp.x);y0=Math.min(y0,tmp.y);y1=Math.max(y1,tmp.y)
   }
   x0=Math.max(-1,x0);y0=Math.max(-1,y0);x1=Math.min(1,x1);y1=Math.min(1,y1)
   box.set(x0,y0,x1,y1)
   if(x0>=x1||y0>=y1)mesh.visible=false
 }
 return {update,mesh,u}
}

