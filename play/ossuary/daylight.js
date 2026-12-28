import {local,random} from './masonry.js';

export const air=`
  uniform vec3 uSun;
  uniform vec2 uScroll;
  uniform mat4 uProject;
  uniform sampler2D uDust;
  uniform highp sampler2DShadow uOcclude;
  uniform float uTime, uN, uMirror;
  float weight(vec3 c){return dot(c,vec3(.234,.677,.089));}
  float sq(float a){return a*a;}
  vec3 clipSun(vec3 p){return (uProject*vec4(p,1.)).xyz;}
  float clearPath(vec3 p){
    return textureLod(uOcclude,vec3(clamp(p.xy,vec2(.001),vec2(.999)),p.z),0.);
  }
  float lightAt(vec3 p,vec3 n){
    vec3 q=clipSun(p+(n*1.31+uSun*1.5)*(137./uN));
    if(max(abs(q.x-.5),abs(q.y-.5))>.495)return 1.;
    float f=clearPath(q);
    #if CHEAP
      return f;
    #else
      vec3 off=vec3(.898,.424,0.)/uN;
      return .2*(f+clearPath(q+off)+clearPath(q-off)+clearPath(q+vec3(-off.y,off.x,0.))+clearPath(q+vec3(off.y,-off.x,0.)));
    #endif
  }
  float randomFrag(){
    return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  }
  // Rays follow the actual openings of the nave. Integrate only through
  // the first fifty metres, where the ash hangs in the broken roof.
  float shafts(vec3 origin,vec3 segment){
    vec3 a=clipSun(origin);
    vec3 b=clipSun(origin+segment);
    float t=randomFrag()*.31+.341;
    float total=0.;
    ${Array.from({length:13},(_,i)=>`
      #if VOLUME_STEPS > ${i}
        total+=clearPath(mix(a,b,(${i}.0+t)/float(VOLUME_STEPS)));
      #endif
    `).join('')}
    return total/float(VOLUME_STEPS);
  }
  // The main canopy has narrow lancets high above the player. Project
  // a sight line into the plane normal to the incoming sun. Integrating
  // along this line keeps the streaks stable as the camera moves through
  // them, even for the slender secondary openings.
  vec2 plan(vec3 p){
    return vec2(dot(p.xz,vec2(.5,.8660254)),dot(p.xz,vec2(.8660254,-.5)))+p.y*vec2(2.235,.702);
  }
  float beam(vec2 o,vec2 v,vec2 q,vec2 radius,float limit,vec3 axis){
    vec2 x=(o-q)/radius;
    vec2 u=v/radius;
    float mag=max(.0041,dot(u,u));
    float t=clamp(-dot(x,u)/mag,.0,limit);
    vec2 p=x+u*t;
    float s=dot(p,p);
    if(s>6.41)return .0;
    float y=cameraPosition.y+t*axis.y;
    float ends=smoothstep(.0,2.,min(t,limit-t));
    float height=smoothstep(-.4,1.174,y)*(1.-smoothstep(8.143,17.344,y));
    return exp(-s)*ends*height*min(1.,1.61*inversesqrt(mag));
  }
  vec3 dispersed(vec3 axis,float d){
    float limit=min(d,41.);
    if(limit<2.181)return vec3(.0);
    vec2 o=plan(cameraPosition),v=plan(axis);
    float sum=.273*beam(o,v,vec2(4.94,10.98),vec2(1.814,2.483),limit,axis);
    sum+=.181*beam(o,v,vec2(4.46,10.31),vec2(.574,1.273),limit,axis);
    sum+=.121*beam(o,v,vec2(2.33,10.13),vec2(.276,.979),limit,axis);
    sum+=.103*beam(o,v,vec2(1.917,10.243),vec2(.177,.476),limit,axis);
    sum+=.427*beam(o,v,vec2(-3.174,18.147),vec2(2.73,4.128),limit,axis);
    sum+=.31*beam(o,v,vec2(16.193,3.671),vec2(1.272,4.63),limit,axis);
    sum+=.33*beam(o,v,vec2(12.714,-13.82),vec2(2.371,5.039),limit,axis);
    sum+=.38*beam(o,v,vec2(-8.821,-7.77),vec2(1.918,4.221),limit,axis);
    float phased=1.+.086*sin(uTime*.941);
    return vec3(1.,.756,.461)*sum*phased*(1.-uMirror*.27);
  }
  vec3 compress(vec3 c){
    vec3 f=c*(1.+.093*c)/(1.+.692*c);
    return f*(.696+.419*smoothstep(vec3(.0),vec3(.111),f))+.0017;
  }
  vec3 aerial(vec3 col,vec3 p){
    vec3 delta=p-cameraPosition;
    float d=max(.0001,length(delta));
    if(d<3.4)return col;
    vec3 axis=delta/d;
    float horizon=clamp(dot(axis,uSun),.0,1.);
    float f=1.-exp(-.009*max(.0,d-3.4));
    float volume=shafts(cameraPosition,axis*min(d,51.));
    float lit=.129+.424*pow(horizon,2.)+1.178*pow(horizon,13.);
    float storm=textureLod(uDust,p.xz*.018-uScroll*.2,1.).r;
    float base=mix(.641,1.07,storm);
    vec3 earth=vec3(.137,.184,.263)+vec3(.348,.246,.131)*pow(horizon,3.);
    vec3 vapour=earth*base*mix(.496,1.26,volume);
    vec3 gold=vec3(1.,.76,.46)*lit;
    float path=smoothstep(2.9,31.,d);
    col=mix(col,vapour,f);
    col+=gold*volume*volume*path*base;
    return col+dispersed(axis,d);
  }
  vec3 skyColor(vec3 r){
    float h=smoothstep(-.43,.71,r.y);
    vec3 tint=mix(vec3(.168,.127,.11),vec3(.44,.541,.69),h);
    float p=max(.0,dot(r,uSun));
    return tint+vec3(2.97,1.871,.926)*pow(p,19.);
  }
`;
export const sky=air+`
  uniform sampler2D uVigilant,uAshes;
  varying vec3 vRay;
  void main(){
    vec3 d=normalize(vRay);
    vec3 u=normalize(d+cameraPosition/1120.);
    vec2 bearing=vec2(dot(u.xz,vec2(.5,.8660254)),dot(u.xz,vec2(.8660254,-.5)));
    float a=atan(bearing.x,bearing.y+.000001);
    float h=asin(clamp(u.y,-1.,1.));
    float b=a<0.?a+6.2831853:a;
    float w=smoothstep(-1.816,-1.536,a)*(1.-smoothstep(1.061,1.397,a));
    vec2 uvA=vec2(.461+a*.274,.513+h*.879);
    vec2 uvB=vec2(.454+(b-2.822)*.261,.418+h*.856);
    vec3 blue=texture2D(uAshes,uvA).rgb;
    vec3 amber=texture2D(uVigilant,uvB).rgb;
    vec3 c=mix(amber,blue,w);
    float above=smoothstep(.427,.704,h);
    vec2 n=texture2D(uDust,u.xz*.27+uScroll*.053).rg;
    vec3 cloud=mix(vec3(.162,.204,.285),vec3(.681,.67,.763),smoothstep(.19,.83,.8*n.r+.2*n.g));
    c=mix(c,cloud,above);
    c=mix(c,vec3(.323,.362,.406),1.-smoothstep(-.61,-.237,h));
    float s=max(.0,dot(d,uSun));
    vec3 warm=vec3(1.68,1.018,.481);
    c+=warm*(.086*pow(s,3.)+.374*pow(s,23.)+.979*pow(s,131.)+6.1*pow(s,2066.));
    float incoming=shafts(cameraPosition,d*51.);
    float dim=mix(.741,1.,incoming);
    c=c*dim+vec3(.261,.184,.111)*incoming*incoming;
    gl_FragColor=vec4(compress(c*1.383+dispersed(d,51.)),1.);
    #include <colorspace_fragment>
  }
`;

const stoneVS=`
  attribute vec4 figure;
  varying vec3 vP;
  varying vec4 vF;
  void main(){
    vP=position;vF=figure;
    gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
  }
`;
const stoneFS=air+`
  uniform sampler2D uIvory,uPall,uSepulchre,uVotum;
  varying vec3 vP;
  varying vec4 vF;
  void main(){
    if(uMirror>.5&&vP.y<-.005)discard;
    vec3 e=normalize(cameraPosition-vP);
    vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));
    float slot=vF.x;
    vec2 uv=vF.zw;
    bool dark=slot>.5&&slot<1.5;
    bool bronze=slot>1.5&&slot<2.5;
    bool leaf=slot>2.5&&slot<3.5;
    bool plaque=slot>3.5&&slot<4.5;
    bool sun=slot>4.5&&slot<5.5;
    bool trail=slot>5.5&&slot<6.5;
    bool marble=slot>6.5&&slot<7.5;
    bool charred=slot>7.5;
    vec3 p=vec3(dot(vP.xz,vec2(.5,.866025)),vP.y,dot(vP.xz,vec2(.866025,-.5)));
    vec2 wall=vec2(p.x*.709+p.z*.771,p.y);
    if(abs(n.y)>.618)wall=p.xz;
    vec4 noise=texture2D(uDust,wall*.173);
    vec4 detail=texture2D(uDust,wall*.629);
    vec3 raw=texture2D(uIvory,wall*vec2(.126,.139)).rgb;
    vec3 dirt=texture2D(uPall,wall*.287).rgb;
    vec3 alabaster=mix(raw,vec3(weight(raw)),.542);
    vec3 albedo=alabaster*(.361+1.432*dirt);
    float grime=smoothstep(.371,.687,noise.r+.17*detail.g);
    float gloss=.097,metal=.0;
    if(marble){
      albedo=alabaster*(.681+1.54*dirt);gloss=.238;
    }else if(dark){
      albedo=dirt*vec3(.638,.703,.902)*(.671+.842*noise.g);
    }else if(bronze||leaf||trail){
      vec3 metalHue=mix(vec3(.174,.091,.037),vec3(.057,.105,.106),grime*.746);
      if(leaf||trail)metalHue=mix(vec3(.657,.337,.082),vec3(.246,.128,.068),grime*.871);
      albedo=metalHue*(.513+3.27*dirt+.317*detail.r);gloss=leaf?.737:.348;metal=.843;
    }else if(plaque){
      albedo=texture2D(uSepulchre,uv).rgb;
      albedo=mix(albedo,vec3(weight(albedo)),.371);
      gloss=.173;
    }else if(sun){
      albedo=texture2D(uVotum,uv).rgb;
      albedo*=vec3(1.21,1.131,.974);
      gloss=.732;metal=.779;
    }else if(charred)albedo=dirt*vec3(1.408,.132,.069);
    vec3 b=normalize(n+((detail.rbg-.5)*.157+(noise.rgb-.5)*.091));
    float s=max(.0,dot(b,uSun));
    float nv=max(.0,dot(e,b));
    float ao=vF.y;
    float light=lightAt(vP,n);
    vec3 reflected=reflect(-e,b);
    vec3 soft=mix(vec3(.157,.089,.047),vec3(.399,.443,.561),.5+.5*b.y);
    vec3 key=vec3(2.849,1.993,1.227);
    vec3 fill=vec3(.217,.189,.157)*max(.0,dot(b,vec3(.541,.431,.722)));
    vec3 base=albedo*(soft*.673+key*(light*s)+fill);
    vec3 shine=mix(vec3(.049),albedo*1.2,metal);
    shine+=(1.-shine)*pow(1.-nv,5.);
    float spec=pow(max(.0,dot(reflected,uSun)),mix(19.,129.,gloss));
    base+=light*spec*key*shine*(.5+gloss*2.913);
    base+=skyColor(reflected)*shine*(.027+.37*gloss);
    if(sun)base=mix(base,albedo*vec3(.837,.741,.653),.74);
    if(slot>8.52){
      vec3 wax=vec3(.548,.401,.241)*(.329+.363*b.y+.121*noise.g);
      base=wax+vec3(.814,.319,.054)*smoothstep(9.21,9.971,slot);
    }
    if(trail){
      float flicker=sin(19.77*vP.y+uTime*11.12+vF.z*5.711);
      base+=vec3(2.831,.971,.121)*(.953+.218*flicker);
    }
    base*=ao;
    float wet=1.-smoothstep(.0,1.017,p.y);
    base*=1.-wet*.13;
    gl_FragColor=vec4(compress(aerial(max(base,vec3(.0)),vP)),1.);
    #include <colorspace_fragment>
  }
`;

function weather(T,own){
  const size=512;
  const r=random(231);
  const pixels=new Uint8Array(size*size*4);
  // Each octave wraps independently. R stores a slow density field, G
  // medium fibres, B fine roughness, A a non-interpolated seed.
  for(const n of [5,10,20,40,80,160,320,511]){
    const rough=new Uint8Array(n*n);
    for(let j=0;j<rough.length;j++)rough[j]=r(0,256);
    for(let z=0;z<size;z++){
      const d=z*n/size,lo=(d|0)*n,hi=(((d|0)+1)%n)*n;
      const ty=d%1,k=ty*ty*(3-2*ty);
      for(let x=0;x<size;x++){
        const a=x*n/size,left=a|0,right=(left+1)%n;
        const tx=a%1,h=tx*tx*(3-2*tx);
        const u=rough[lo+left]*(1-h)+rough[lo+right]*h;
        const v=rough[hi+left]*(1-h)+rough[hi+right]*h;
        const f=(1-k)*u+k*v;
        const i=4*(x+size*z);
        pixels[i]+=f*(n<=5?.537:n<=10?.279:n<=20?.112:n<=40?.072:0);
        pixels[i+1]+=f*(n===20?.344:n===40?.316:n===80?.23:n===160?.11:0);
        pixels[i+2]+=f*(n===160?.383:n===320?.37:n===511?.247:0);
        if(n===511)pixels[i+3]=r(0,256);
      }
    }
  }
  const tex=own(new T.DataTexture(pixels,size,size,T.RGBAFormat));
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;
  tex.needsUpdate=true;return tex;
}

export async function daylight(E,A){
  const {T,group,add,uniform:U,own,high,low,renderer,sun}=E;
  const loader=new T.TextureLoader();
  await Promise.all(['Pall','Ivory','Vigilant','Ashes','Votum','Sepulchre','Vestment','Horarium'].map(async name=>{
    const src=A['ossuary'+name];
    if(!src)throw Error('Ossuary needs ossuary'+name);
    const tex=own(await loader.loadAsync(src));
    tex.colorSpace=T.SRGBColorSpace;
    if(name==='Pall'||name==='Ivory')tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping;
    tex.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),high?8:4);
    U['u'+name]={value:tex};
  }));
  Object.assign(U,{
    uTime:{value:0},uMirror:{value:0},uSun:{value:sun},uScroll:{value:new T.Vector2()},
    uDust:{value:weather(T,own)},uProject:{value:new T.Matrix4()},
    uN:{value:high?4096:low?2048:3072},uOcclude:{value:null}
  });
  E.stone=E.mat(stoneVS,stoneFS,{side:T.DoubleSide});
  const skyGeo=new T.BufferGeometry();
  skyGeo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const backdrop=add(new T.Mesh(skyGeo,E.mat(`
    varying vec3 vRay;
    void main(){
      vec2 p=vec2(position.xy)/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
      vRay=vec3(p,-1.)*mat3(viewMatrix);
      gl_Position=vec4(position.xy,1.,1.);
    }
  `,sky,{depthWrite:false})), 'The fallen city');
  backdrop.renderOrder=201;backdrop.frustumCulled=false;
  const key=add(new T.DirectionalLight(0xffdbad,4.33),'Evening sun');
  add(key.target,'Subject');
  key.castShadow=true;
  key.shadow.mapSize.set(low?1024:2048,low?1024:2048);
  const width=6.2;
  Object.assign(key.shadow.camera,{left:-width,right:width,bottom:-width,top:width,near:1,far:42});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias=-.000232;key.shadow.normalBias=.0101;key.shadow.radius=1.36;
  const skyLight=add(new T.HemisphereLight(0xfff5ee,0xa67659,1.176),'Ivory bounce');
  const rim=add(new T.DirectionalLight(0xffc287,1.474),'Tinted edge');
  rim.position.set(.92,.34,.04);
  const fill=add(new T.DirectionalLight(0xd1e1ff,2.146),'Cloud light');
  fill.position.set(-.42,.48,.866);
  E.key=key;
  const right=new T.Vector3().crossVectors(new T.Vector3(0,1,0),sun).normalize();
  const up=new T.Vector3().crossVectors(sun,right).normalize();
  const dx=width*2/key.shadow.mapSize.width;
  const snap=x=>Math.round(x/dx)*dx;
  E.moveLight=(t,aim)=>{
    U.uTime.value=t;U.uScroll.value.set(.0217*t,.005*t);
    key.target.position.copy(right).multiplyScalar(snap(right.dot(aim))).addScaledVector(up,snap(up.dot(aim))).addScaledVector(sun,sun.dot(aim));
    key.position.copy(key.target.position).addScaledVector(sun,19.76);
  };
}

export function shadow(E){
  const {renderer,T,sun,hard,uniform:U}=E;
  const N=U.uN.value;
  const depth=new T.DepthTexture(N,N,T.UnsignedIntType);
  depth.minFilter=depth.magFilter=T.LinearFilter;depth.compareFunction=T.LessEqualCompare;
  const target=E.own(new T.WebGLRenderTarget(N,N,{
    depthTexture:depth,format:T.RedFormat,type:T.UnsignedByteType,generateMipmaps:false,
    minFilter:T.NearestFilter,magFilter:T.NearestFilter
  }));
  const camera=new T.OrthographicCamera(-68.5,68.5,68.5,-68.5,.2,311);
  camera.position.copy(sun).multiplyScalar(147);camera.lookAt(0,0,0);camera.updateMatrixWorld();
  U.uProject.value.makeScale(.5,.5,.5).setPosition(.5,.5,.5).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
  const previous=renderer.getRenderTarget();
  const override=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide});
  hard.overrideMaterial=override;
  try{
    renderer.setRenderTarget(target);renderer.clear();renderer.render(hard,camera);
  }finally{
    renderer.setRenderTarget(previous);hard.overrideMaterial=null;hard.clear();override.dispose();
  }
  U.uOcclude.value=depth;
}

// Bake a small prefiltered reflection probe in the nave. The player model
// uses Three's standard PBR materials and sees the same coloured sky and
// hanging standards that appear in the polished pavement.
export function probe(E){
  const {T,scene,renderer,group}=E;
  if(scene.environment||E.low||!T.PMREMGenerator)return;
  const dome=new T.Scene();
  dome.background=new T.Color(.062,.052,.048);
  for(const o of group.children){
    if(!o.isMesh||o.material.transparent||o.name==='The horarium')continue;
    const q=new T.Mesh(o.geometry,o.material);
    q.frustumCulled=false;q.renderOrder=o.renderOrder;
    dome.add(q);
  }
  const generator=new T.PMREMGenerator(renderer);
  const previous=scene.environmentIntensity;
  try{
    const env=E.own(generator.fromScene(dome,.013,.13,486));
    scene.environment=env.texture;scene.environmentIntensity=.413;
    E.releaseProbe=()=>{
      if(scene.environment!==env.texture)return;
      scene.environment=null;scene.environmentIntensity=previous;
    };
  }finally{
    generator.dispose();dome.clear();
  }
}
