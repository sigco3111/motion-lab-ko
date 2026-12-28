import { wildlifeEffects } from './effects.js';
import { buildCloister, inlay, ashlar, rainLight } from './cloister.js';

/**
 * The wildlife reserves and the fallen cloister
 * All distance arguments and output positions are in metres. One terrain unit
 * is a metre on Khüiten and 33/13 metres at the cataracts. Gameplay stays at y=0.
 */
const PI=Math.PI, TAU=PI*2;
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const mix=(a,b,t)=>a+(b-a)*t;

function seeded(n){
  return function random(){
    n=(n+0x6d2b79f5)|0;
    let a=Math.imul(n^(n>>>15),1|n);
    a^=a+Math.imul(a^(a>>>7),61|a);
    return ((a^(a>>>14))>>>0)/4294967296;
  };
}

function noise(x,y){
  const hash=(i,j)=>{
    let k=Math.imul(1376312589,i)+Math.imul(-1013904223,j)|0;
    k=Math.imul(k^(k>>>16),0x45d9f3b);
    k=Math.imul(k^(k>>>16),0x45d9f3b);
    return ((k^(k>>>16))>>>0)/4294967296;
  };
  let i=Math.floor(x), j=Math.floor(y);
  const u=smooth(i,i+1,x),v=smooth(j,j+1,y);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}

class Batch{
  constructor(){this.pos=[];this.data=[];this.index=[]}
  vertex(x,y,z,a=0,b=0,c=0,d=0){
    this.pos.push(x,y,z);
    this.data.push(a,b,c,d);
    return this.pos.length/3-1;
  }
  face(...ab){this.index.push(...ab)}
  strip(a,b,c,d){this.index.push(a,b,c,b,d,c)}
  geometry(T){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('detail',new T.Float32BufferAttribute(this.data,4));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

export async function createReserve(T,scene,renderer,A,loadModel,animal='Altai'){
  const lush=animal==='Caldera',abbey=animal==='Votive'||animal==='Widow'||animal==='Nocturne';
  const radius=abbey?(animal!=='Votive'?31:23):lush?33:13, unit=radius/13;
  const group=new T.Group(), V=T.Vector3, random=seeded(lush?38942:248);
  const range=(a,b)=>mix(a,b,random());
  group.name=abbey?'The hour of bells':lush?'Cataracts · Caldera':'Khüiten · Altai';
  group.scale.setScalar(unit);
  const images=new T.TextureLoader(), resources=new Set();
  const track=q=>(resources.add(q),q);
  const texture=async(name,ground=false)=>{
    const key='reserve'+name;
    if(!A[key])throw Error('Reserve requires '+key);
    const q=track(await images.loadAsync(A[key]));
    q.colorSpace=T.SRGBColorSpace;
    if(ground){
      q.wrapS=q.wrapT=T.MirroredRepeatWrapping;
      q.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    }
    return q;
  };
  const [panA,panB,panW,panE,stone,soil,botany,spurModel]=await Promise.all([
    texture(abbey?'Vespers':lush?'Roraima':'Khuiten'),
    texture(abbey?'Nocturne':lush?'Patagonia':'Bastion'),
    texture(abbey?'Bastion':lush?'Nimbus':'Aureole'),
    texture(lush?'Karst':'Serac'),
    texture(abbey?'Paving':'Slate',true),texture(abbey?'Slate':'Alluvium',true),texture(lush?'Zamites':'Tussock'),
    !abbey&&A.reserveSpur&&loadModel?loadModel(A.reserveSpur):null
  ]);

  const field=(pixels,n,repeat)=>{
    const q=track(new T.DataTexture(pixels,n,n,T.RedFormat,T.UnsignedByteType));
    q.wrapS=q.wrapT=repeat?T.RepeatWrapping:T.ClampToEdgeWrapping;
    q.minFilter=T.LinearMipmapLinearFilter;q.magFilter=T.LinearFilter;
    q.generateMipmaps=true;q.needsUpdate=true;return q;
  };
  const source=seeded(14);
  const noiseTex=field(Uint8Array.from({length:256*256},()=>source()*256|0),256,true);
  const aoRes=512,ao=new Uint8Array(aoRes**2).fill(255),ambientTex=field(ao,aoRes,false);
  const cool= new T.Color(abbey?0x7b95b6:lush?0xa4b99f:0xb8c4d9);
  const uniforms={
    uPanA:{value:panA}, uPanB:{value:panB},uPanW:{value:panW},uPanE:{value:panE},
    uSlate:{value:stone},uSoil:{value:soil},uSlopes:{value:null},uBotany:{value:botany},
    uNoise:{value:noiseTex},uAO:{value:ambientTex},
    uWarm:{value:lush?1:0},uUnit:{value:unit},uTime:{value:0},uNight:{value:abbey?1:0},
    uEye:{value:new V()},uAim:{value:new V()},
    uFog:{value:cool},uSun:{value:(abbey?new V(-.394,.47,-.89):new V(-.76,.46,-.58)).normalize()}
  };

  function add(mesh,name){
    if(mesh.geometry)track(mesh.geometry);
    if(mesh.material)track(mesh.material);
    group.add(mesh);mesh.name=name;
    return mesh;
  }
  function dispose(){
    scene.remove(group);
    light.shadow.dispose(); 
    resources.forEach(o=>o.dispose());
    resources.clear();
  }
  function contacts(x,z,rx,rz,weight){
    const scale=aoRes/54;
    const cx=x*scale+aoRes*.5,cy=z*scale+aoRes*.5;
    const sx=rx*scale,sy=rz*scale;
    for(let iy=Math.max(0,Math.floor(cy-sy));iy<Math.min(aoRes,cy+sy);iy++){
      for(let ix=Math.max(0,Math.floor(cx-sx));ix<Math.min(aoRes,cx+sx);ix++){
        const rr=((ix+.5-cx)/sx)**2+((iy+.5-cy)/sy)**2;
        if(rr>=1)continue;
        const k=iy*aoRes+ix;
        ao[k]=Math.max(18,ao[k]*(1-weight*(1-rr)**2));
      }
    }
  }

  // The static shadow camera covers all playable ground. The stable projection
  // keeps little details, such as paw shadows, still when the camera moves.
  const light=add(new T.DirectionalLight(abbey?0xffe3bf:lush?0xffce94:0xffd09d,abbey?3.84:lush?4.6:4.3),'Low sun');
  light.position.copy(uniforms.uSun.value).multiplyScalar(41);
  light.castShadow=true;
  const d=16.2*unit;
  Object.assign(light.shadow.camera,{left:-d,right:d,top:d,bottom:-d,near:.1,far:76*unit});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.mapSize.set(2048,2048);
  light.shadow.normalBias=.006*unit;
  light.shadow.bias=-.000071;
  add(new T.HemisphereLight(abbey?0x98b9e8:lush?0xcfe5ef:0xafceff,abbey?0xb78872:lush?0xbcaa89:0xc4a897,abbey?1.14:lush?1.46:1.58),'Skylight');
  add(new T.DirectionalLight(abbey?0xd7edff:lush?0xc4e1f3:0xe2f2ff,abbey?1.11:.83),'Valley fill').position.set(4,4,7);
  add(new T.DirectionalLight(abbey?0x9ccfff:0xffe8bd,abbey?1.66:1.08),'Rim').position.set(abbey?6:.7,1.3,-5);

  const shader=(vertexShader,fragmentShader,opts={})=>new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms,...opts
  });

  const clearance=`
    float reserveClearance(vec3 eye, vec3 focus, vec3 p){
      vec2 dx=focus.xz-eye.xz;
      float progress=dot(p.xz-eye.xz,dx)/max(.01,dot(dx,dx));
      float side=length(p.xz-eye.xz-dx*progress);
      float radius=.41+clamp(progress,.0,1.)*1.37;
      float vertical=smoothstep(.17,1.8,eye.y-mix(focus.y,p.y,.53));
      float blend=1.-smoothstep(radius,radius+.64,side);
      return blend*smoothstep(-.29,.07,progress)*(1.-smoothstep(.77,1.05,progress))*(1.-.75*vertical);
    }
  `;
  const shared=clearance+`
    uniform float uTime,uUnit,uWarm,uNight;
    uniform vec3 uEye,uAim,uSun,uFog;
    uniform sampler2D uPanA,uPanB,uPanE,uPanW,uAO,uNoise;
    float vnoise(vec2 p){ return textureLod(uNoise,(p+.5)/256.,0.).r; }
    float weather(vec2 p){
      vec2 q=mat2(.866,-.5,.5,.866)*p;
      return vnoise(p)*.625+vnoise(q*2.94)*.25+vnoise(p*8.1)*.125;
    }
    float square(float v){return v*v;}
    float direct(vec3 dir){
      return max(0.,dot(dir,uSun));
    }
    vec3 air(vec3 radiance, vec3 p){
      vec3 delta=p-uEye;
      float d=length(delta),light=direct(delta/d);
      float f=clamp((d-8.0)*.024,0.,.81);
      float valley=1.-smoothstep(-1.,4.3,p.y+.7*weather(p.xz*.3+uTime*.04));
      vec3 glow=uFog*mix(.73,.52,uWarm)+vec3(.38,.20,.04)*pow(light,4.)*(1.-uNight*.63);
      return mix(radiance,glow, f*f*(.5+.29*valley));
    }
  `;
  // A sky ray points through each pixel. The upper atmosphere lies at
  // infinity, the nearer, mist-filled passes at a finite distance. The
  // moving atmospheric layers are procedural, independent of the artwork.
  const skyGeometry=new T.BufferGeometry();
  skyGeometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const sky=add(new T.Mesh(skyGeometry,shader(`
    varying vec3 ray;
    void main(){
      vec3 view=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
      ray=view*mat3(viewMatrix);
      gl_Position=vec4(position.xy,1.,1.);
    }
  `,shared+`
    varying vec3 ray;
    void main(){
      vec3 d=normalize(ray);
      float yaw=atan(d.x,-d.z),h=asin(clamp(d.y,-1.,1.));
      float bearing=yaw*.15915494-.042;
      float lat=h*mix(1.602,1.456,uNight)+.558;
      float prox=1.-smoothstep(.31,.63,lat);
      float parallax=prox*(.00046+.00044*uWarm);
      float shift=dot(uEye.xz,vec2(-d.z,d.x))*parallax;
      vec4 delta=(fract(vec4(bearing)+vec4(.5,0.,.25,.75))-.5)*4.;
      vec4 proj=.50+delta*.754+shift;
      vec4 blend=1.-smoothstep(.378,.622,abs(delta));
      float py=lat+parallax*uEye.y;
      // A common gradient on the far side of the caps conceals stretched
      // pole texels, even for a camera aimed straight at the zenith.
      vec3 day=mix(vec3(.095,.233,.418),vec3(.11,.286,.299),uWarm);
      vec3 mtnA=texture2D(uPanA,vec2(proj.x,py)).rgb;
      vec3 mtnB=texture2D(uPanB,vec2(proj.y,py)).rgb;
      vec3 east=texture2D(uPanE,vec2(proj.z,py)).rgb;
      vec3 west=texture2D(uPanW,vec2(proj.w,py)).rgb;
      vec3 cold=mix(vec3(1.),vec3(.389,.508,.669),uNight);
      vec3 mountain=mtnA*blend.x+mtnB*blend.y+cold*(east*blend.z+west*blend.w);
      float ev=1.-smoothstep(.0,.28,lat);
      mountain=mix(mountain,uFog,.66*ev);
      float sun=direct(d);
      float bright=square(square(sun));
      vec2 p=d.xz*7.+h*vec2(-.9,3.);
      float wisps=weather(p*vec2(.8,1.73)+vec2(uTime*.018,.0));
      vec3 zenith=mix(day,vec3(.023,.048,.099),uNight)+vec3(.7,.38,.17)*bright*bright*(1.-uNight*.93);
      mountain=mix(mountain,zenith,smoothstep(.87,1.14,lat));
      float veil=smoothstep(.27,.82,wisps)*(1.-smoothstep(.05,.65,abs(lat-.4)));
      mountain=mix(mountain,uFog+bright*vec3(.32,.16,.063),veil*.14);
      mountain+=vec3(.15,.078,.027)*bright*bright*(1.-uNight*.847);
      gl_FragColor=vec4(mountain,1.);
      #include <colorspace_fragment>
    }
  `,{depthWrite:false})), 'Snow line');
  sky.frustumCulled=false;
  sky.renderOrder=1000;

  // Bake filtered gradients of both surface scans once. Differentiating
  // individual screen pixels produces shimmering 2x2 quads under a moving
  // camera. Hardware now filters the tangent slopes just like the albedo.
  function bakeSlopes(){
    const w=stone.image.width;
    const rt=track(new T.WebGLRenderTarget(w,w,{
      wrapS:T.MirroredRepeatWrapping,wrapT:T.MirroredRepeatWrapping,
      minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,
      generateMipmaps:true,depthBuffer:false,
      anisotropy:Math.min(4,renderer.capabilities.getMaxAnisotropy())
    }));
    const mat=shader(`
      void main(){gl_Position=vec4(position.xy,0.,1.);}
    `,`
      uniform sampler2D uSlate,uSoil;
      float l(sampler2D map,vec2 uv){
        return dot(texture2D(map,uv).rgb,vec3(.25,.65,.1));
      }
      vec2 slope(sampler2D map,vec2 uv,vec2 d){
        return vec2(l(map,uv-d.xy)-l(map,uv+d.xy),l(map,uv-d.yx)-l(map,uv+d.yx));
      }
      void main(){
        float inv=1./float(textureSize(uSlate,0).x);
        vec2 uv=gl_FragCoord.xy*inv;
        vec2 d=vec2(inv*1.12,0.);
        gl_FragColor=.5+2.6*vec4(slope(uSlate,uv,d),slope(uSoil,uv,d));
      }
    `);
    const old=renderer.getRenderTarget();
    const quad=new T.Mesh(skyGeometry,mat);quad.frustumCulled=false;
    renderer.setRenderTarget(rt);
    renderer.render(quad,new T.Camera());
    renderer.setRenderTarget(old);
    mat.dispose();
    uniforms.uSlopes.value=rt.texture;
  }
  bakeSlopes();

  // Sculpted apron beyond the playable shelf. The first 13 terrain units
  // stay level so creature paws land exactly at y=0.
  function elevation(x,z,r=Math.hypot(x,z)){
    if(r<=13)return 0;
    if(abbey)return -.03*smooth(13,14,r)-.74*smooth(16.3,19,r)-smooth(22,27,r)*(r-22)*1.67;
    const envelope=smooth(13,17.8,r);
    const ridge=noise(x*.133,z*.133)*1.3+noise(x*.336,z*.336)*.46+noise(x,z)*.14;
    const rim=.54+Math.cos(Math.atan2(x,-z)*3-.8)*.22;
    return envelope*(ridge-rim)-smooth(17.8,24.6,r)*(r-17.8)*.61;
  }
  const apron=new Batch();
  const sectors=144;
  for(let j=0;j<=31;j++){
    for(let i=0;i<sectors;i++){
      const a=(i+range(-.16,.16))/sectors*TAU;
      const r=j===0?0:j===1?13:13+(j-1+range(-.29,.29))*.468;
      const x=r*Math.sin(a),z=r*Math.cos(a);
      const k=apron.vertex(x,elevation(x,z,r),z);
      const l=i===sectors-1?k-i:k+1;
      if(j>0)apron.strip(k-sectors,k,l-sectors,l);
    }
  }


  const stonePrelude=shared+`
    uniform sampler2D uSlate,uSoil,uSlopes;
    varying vec3 vLocal,vGeo;
    varying vec4 vDetail;
    vec2 offsetUV(vec2 id){
      return vec2(vnoise(id),vnoise(id+vec2(47.,-24.)))*1.81;
    }
    vec2 uvSlope(vec2 p,vec2 dx,vec2 dy,float soil){
      vec4 slopes=textureGrad(uSlopes,p,dx,dy)-.5;
      vec2 signUV=sign(.5-fract(p*.5));
      return signUV*mix(slopes.xy,slopes.zw,soil);
    }
    vec3 triangular(sampler2D img, vec2 uv,vec2 cell,float soil, out vec2 slopes){
      vec2 s=mat2(1.,0.,-.57735,1.1547)*cell;
      vec2 A=floor(s), f=fract(s);
      vec2 corner=vec2(step(1.,f.x+f.y));
      vec3 w=vec3(abs(1.-f.x-f.y),abs(f.x-corner.y),abs(f.y-corner.x));
      w*=w; w/=dot(w,vec3(1.));
      vec2 dx=dFdx(uv),dy=dFdy(uv);
      // Blend offset samples at adjacent triangle vertices. Gradients
      // belong to the unmodified UVs so cell edges never change mip.
      vec2 p1=uv+offsetUV(A+corner);
      vec2 p2=uv+offsetUV(A+vec2(1,0));
      vec2 p3=uv+offsetUV(A+vec2(0,1));
      vec3 a=textureGrad(img,p1,dx,dy).rgb;
      vec3 b=textureGrad(img,p2,dx,dy).rgb;
      vec3 c=textureGrad(img,p3,dx,dy).rgb;
      slopes=w.x*uvSlope(p1,dx,dy,soil)+w.y*uvSlope(p2,dx,dy,soil)+w.z*uvSlope(p3,dx,dy,soil);
      return w.x*a+w.y*b+w.z*c;
    }
    vec3 bedrock(vec3 p, vec3 n){
      vec3 blend=pow(abs(n),vec3(5.)); blend/=dot(blend,vec3(1.));
      vec3 a=texture2D(uSlate,p.zy*vec2(.43,.59)).rgb;
      vec3 b=texture2D(uSlate,p.xz*.51).rgb;
      vec3 c=texture2D(uSlate,p.xy*vec2(.47,.62)).rgb;
      return a*blend.x+b*blend.y+c*blend.z;
    }
    float valueOf(vec3 c){return dot(c,vec3(.24,.64,.12));}
    vec3 perturb(vec3 p,vec3 n,float bump){
      vec3 a=dFdx(p), b=dFdy(p);
      vec3 g=cross(b,n), h=cross(n,a);
      float det=dot(a,g);
      vec3 grad=dFdx(bump)*g+dFdy(bump)*h;
      return normalize(max(abs(det),1e-11)*n-sign(det)*grad);
    }
    vec3 frost(float rough,vec3 p){
      vec3 cold=mix(vec3(.38,.491,.64),vec3(.93,.959,1.),rough);
      return cold+vnoise(p.xz*24.)*.045;
    }
    vec3 moss(vec3 p,float shape){
      return mix(vec3(.04,.057,.017),vec3(.215,.274,.041),shape)
            *(.65+vnoise(p.xz*35.)*.61);
    }
  `;

  const floorSurface=`
    vec3 p=vLocal; vec2 q=p.xz;
    float dist=distance(uEye,p);
    float grain=vnoise(q*56.);
    float fine=weather(q*4.3);
    float drift=weather(mat2(.865,.5,-.5,.865)*q*vec2(.19,.47));
    float freeze=weather(q*.57);
    vec2 crags=mat2(.87,.49,-.49,.87)*q;
    vec2 warp=.058*vec2(weather(q*.91),weather(q*.7-17.));
    vec2 rockGrad,soilGrad;
    vec3 rock=triangular(uSlate,crags*.305+warp,crags*.34,0.,rockGrad);
    vec3 soil=triangular(uSoil,q*mix(.51,.36,uWarm)+warp,crags*.5,1.,soilGrad);
    float shard=valueOf(rock), loam=valueOf(soil);
    float lichen=smoothstep(.61,.76,fine*.52+drift*.48+grain*.075);
    float growth=clamp((grain*.11+fine*.48+.72*shard),0.,1.);
    float cover=drift*.64+freeze*.24+fine*.12;
    float damp=smoothstep(.29,.54,freeze)*(1.-smoothstep(.35,.56,drift));
    float earth=mix(smoothstep(.54,.69,cover+.2*loam),
                    smoothstep(.31,.53,cover+.32*loam), uWarm);
    float ice=smoothstep(.37,.48,cover+.16*shard-.17*loam);
    float snow=(1.-uWarm)*(1.-ice);
    float soothed=smoothstep(.48,.63,cover+.13*grain-.22*shard);
    float green=uWarm*smoothstep(.59,.69,cover+.11*fine-.1*loam);
    vec3 slate=rock*mix(vec3(.71,.74,.79),vec3(.58,.57,.46),uWarm);
    vec3 soilTint=soil*mix(vec3(.83,.80,.77),vec3(.75,.98,.85),uWarm);
    vec3 surface=mix(slate,soilTint,earth);
    surface=mix(surface,moss(p,growth),clamp(lichen*.13+green,0.,1.));
    surface=mix(surface,frost(.74*fine+.42*drift,p),snow*.985);
    float wet=damp*(1.-smoothstep(.02,.23,mix(shard,loam,earth)))*(1.-snow);
    float pool=uWarm*smoothstep(.855,1.016,damp+fine*.25-.77*loam);
    surface*=1.-.30*wet;
    float occluded=texture2D(uAO,q/54.+.5).r;
    float alt=clamp(.44+drift,0.,1.);
    float cloud=weather(q*.23+vec2(uTime*.055,.0));
    surface*=occluded*mix(.36,1.43,cloud)*mix(.75,1.11,alt);
    diffuseColor.rgb=surface;
    roughnessFactor=mix(.81,.27,clamp(wet+snow*.26+pool,0.,1.));
    vec2 slope=mix(rockGrad*mat2(.87,.49,-.49,.87),soilGrad,earth);
    slope*=1.72*(1.-snow)*(1.-pool);
    float bump=mix(shard*.004,loam*.004,earth)+green*.0026;
    bump=mix(bump,.006+.00125*fine+.00016*grain,snow);
    bump=mix(bump,.0,pool);
  `;

  const cliffSurface=`
    vec3 p=vLocal;
    vec3 geo=normalize(vGeo);
    float dist=distance(uEye,p);
    vec3 cliff=bedrock(p,geo);
    float strata=weather(vec2(p.x*.47+p.z*.51,p.y*4.+.32*p.z));
    float shape=weather(p.xz*1.13+p.y*.27);
    float fissures=valueOf(cliff);
    float shelf=geo.y*.83+strata*.15+.18*shape;
    float cap=smoothstep(.77,.96,shelf+fissures*.11-.077*vDetail.z);
    vec3 surface=cliff*mix(vec3(.63,.65,.69),vec3(.57,.535,.41),uWarm);
    surface*=mix(.51,1.22,strata)*vDetail.x;
    vec3 cover=mix(frost(.48*shape+.52*strata,p),moss(p,shape),uWarm);
    cover=mix(cover,cliff*.81,uNight);
    surface=mix(surface,cover,cap*(1.-vDetail.y*.42));
    float occluded=vDetail.w;
    surface*=occluded;
    diffuseColor.rgb=surface;
    roughnessFactor=mix(.68,.89,cap);
    float bump=fissures*.034+.0045*strata;
    bump*=1.-.88*cap;
  `;
  function stoneMaterial(isGround,scan=null){
    const material=new T.MeshStandardMaterial({roughness:.88,map:scan});
    material.customProgramCacheKey=()=>isGround?abbey?'reserve-abbey':'reserve-apron':scan?'reserve-spurs':'reserve-shale';
    material.onBeforeCompile=s=>{
      Object.assign(s.uniforms,uniforms);
      s.vertexShader=clearance+`
        uniform vec3 uEye,uAim;
        varying vec3 vLocal,vGeo;
        varying vec4 vDetail;
        attribute vec4 detail;
      `+s.vertexShader.replace('#include <begin_vertex>',scan?`
        #include <begin_vertex>
        vLocal=(instanceMatrix*vec4(position,1.)).xyz;
        vec3 origin=instanceMatrix[3].xyz;
        float t=reserveClearance(uEye,uAim,origin);
        transformed.y-=t*1.37;
        vGeo=transformedNormal*mat3(viewMatrix);
        vDetail=vec4(.90,.17,.08,.42+.58*smoothstep(-.48,-.05,position.y));
      `:`
        #include <begin_vertex>
        vLocal=position; vGeo=normal; vDetail=detail;
        float t=reserveClearance(uEye,uAim,position)*smoothstep(12.99,13.84,length(position.xz));
        transformed.y-=t*max(0.,position.y+.17);
      `);
      s.fragmentShader=stonePrelude+(abbey&&isGround?inlay:'')+s.fragmentShader
        .replace('#include <normal_fragment_maps>',(isGround?abbey?ashlar:floorSurface:scan?
          cliffSurface.replace('vec3 cliff=bedrock(p,geo);','vec3 cliff=diffuseColor.rgb*(.77+bedrock(p,geo)*1.08);'):
          cliffSurface)+`
          vec3 wn=normal*mat3(viewMatrix);
          vec3 fn=perturb(vLocal,wn,bump);
        `+(isGround?`
          fn=normalize(fn+vec3(slope.x,0.,slope.y));
        `:'')+`
          normal=normalize(mat3(viewMatrix)*fn);
        `)
        .replace('#include <opaque_fragment>',(isGround?abbey?rainLight:`
          vec3 incoming=normalize(p-uEye);
          vec3 r=reflect(incoming,fn);
          float grazing=pow(clamp(1.-dot(-incoming,fn),0.,1.),3.);
          float specular=pow(direct(r),35.);
          vec3 horizon=mix(uFog,vec3(.21,.37,.55),smoothstep(.2,.76,r.y));
          float dampEdge=.02+.12*wet+.082*snow;
          outgoingLight+=occluded*grazing*(dampEdge*horizon+vec3(.87,.575,.25)*specular*(.13+.75*wet));
          vec3 reflected=texture2D(uPanA,vec2(.45+.38*r.x,.65+.27*r.y)).rgb;
          outgoingLight=mix(outgoingLight,(.56*reflected+.44*horizon)+vec3(.43,.27,.13)*specular,pool*.32);
        `:'')+`
          outgoingLight=air(outgoingLight,p);
          #include <opaque_fragment>
        `);
    };
    return material;
  }
  const ground=add(new T.Mesh(apron.geometry(T),stoneMaterial(true)),'The shelf');
  ground.receiveShadow=true;



  // Weathered slabs share a geological dip within each outcrop. Start from
  // geodesic sampling points, intersect a stack of random cleavage planes
  // and chip the exposed surfaces. Neighbouring slivers create real ledges.
  const kernels=[0,1,2,3,4].map(level=>{
    const g=new T.IcosahedronGeometry(1,level);
    const v=g.getAttribute('position');
    const coords=[],facets=[],indices=new Map();
    for(let i=0;i<v.count;i++){
      const x=v.getX(i),y=v.getY(i),z=v.getZ(i);
      const key=[x,y,z].map(a=>Math.round(a*10000)).join();
      if(!indices.has(key)){
        indices.set(key,coords.length);
        coords.push([x,y,z]);
      }
      facets.push(indices.get(key));
    }
    g.dispose();return {coords,facets};
  });
  const boulders=new Batch();
  function slab(x,y,z,rx,ry,rz,turn,dip,level=1,shade=1){
    const kernel=kernels[level], start=boulders.pos.length/3;
    const ca=Math.cos(turn),sa=Math.sin(turn);
    const cuts=[[0,1,0,1],[0,-1,0,.96]];
    const count=5+(random()*3|0), rough=range(.052,.135);
    const lean=range(-.24,.24);
    const skew=range(-.18,.18);
    for(let j=0;j<count;j++){
      const a=(j+range(-.21,.21))/count*TAU;
      const top=range(.32,.78);
      cuts.push([Math.sin(a),range(-.18,.18),Math.cos(a),range(.76,1.18)]);
      cuts.push([Math.sin(a)*.75,top,Math.cos(a)*.75,range(.73,1.3)]);
    }
    const tint=shade*range(.65,1.22);
    for(const [i,j,k] of kernel.coords){
      let depth=.001;
      for(const [a,b,c,d] of cuts)depth=Math.max(depth,(a*i+b*j+c*k)/d);
      depth=(1+range(-rough,rough))/depth;
      const ux=(i+lean*j)*depth*rx;
      const uz=(k+skew*j)*depth*rz;
      const wy=y+j*depth*ry+dip*(.94*ux+.23*uz);
      const high=clamp((wy-y)/ry*.52+.56);
      boulders.vertex(x+ux*ca-uz*sa,wy,z+ux*sa+uz*ca,
        tint,1-high,level<1?1.9:.18,.26+.74*smooth(.1,.78,high));
    }
    for(const f of kernel.facets)boulders.index.push(start+f);
    const lateral=Math.abs(rx*ca)+Math.abs(rz*sa), longitudinal=Math.abs(rx*sa)+Math.abs(rz*ca);
    contacts(x,z,lateral*1.9,longitudinal*1.9,.52);
  }
  // Keep the low sun and both principal passes visible. Heights are
  // intentionally very different on either side of each pass.
  function spur(a,r,w,h,n,dip){
    const tangent=a+range(-.24,.24);
    for(let j=0;j<n;j++){
      const f=j===0?0:range(-.98,.98), layer=random();
      const angle=a+f*w/r, l=r+w*range(-.26,.51);
      const thick=w*range(.26,.53);
      const length=w*range(.37,.94);
      const x=l*Math.sin(angle),z=-l*Math.cos(angle);
      const ht=h*(1-.6*Math.abs(f))*range(.49,1.16);
      if(l-Math.max(length,thick)*1.7<13.4)continue;
      const base=elevation(x,z)-layer*.09;
      const level=w>2.4?(j===0?4:3):(j===0?2:1);
      slab(x,base+ht*.18,z,length,ht*.73,thick,tangent,dip,level);
      if(j%2===0)slab(x-.08*w,base+ht*.51,z,length*.82,ht*.36,thick*.85,
        tangent+.08,dip,level-1,1.08);
    }
  }
  const ridges=[
    [-1.06,21.5,3.33,8,7,-.30],[-.80,17.8,2.8,3.7,4,-.24],
    [-.56,16.7,2.3,1.66,6,-.23],[-.41,15.8,1.3,.59,5,.15],
    [-.22,18.1,1.2,.5,3,-.09],[.12,18.7,1.8,.75,4,.12],
    [.55,18.1,2.48,2.3,6,.14],[.87,19.,2.4,4.5,5,.28],
    [1.13,17.5,2.8,1.7,4,-.27],[1.62,17.5,2,.93,5,.14],
    [2.15,21.3,3.84,8.5,7,.21],[1.94,17.6,2.1,3.2,5,.15],
    [2.44,17,1.95,3.2,4,-.29],[2.78,18.7,2.08,1.2,5,-.14],
    [3.15,15.7,.78,.44,3,.13],[-2.64,17,1.2,1.01,5,.19],
    [-2.26,16.8,1.9,2.65,6,.28],[-1.84,18.2,2.4,1.6,4,-.12],
    [-1.45,20.5,2.87,4.03,4,.23]
  ];
  if(!abbey)for(const [a,r,w,h,n,dip] of ridges){
    const ht=spurModel?Math.min(2.22,h*.57):h;
    spur(a,r,w,ht,n,dip);
  }
  for(let i=0;i<(abbey?38:141);i++){
    const a=random()*TAU, r=range(13.95,18.5);
    const x=r*Math.sin(a),z=-r*Math.cos(a);
    const w=.13+.49*random()**2;
    slab(x,elevation(x,z)+w*.07,z,w,w*range(.34,.81),w*range(.4,.97),a,range(-.22,.22),1);
  }
  // Small, low scree is part of the ground surface. No obstacle or
  // collision proxy intersects the playable disc.
  for(let i=0;i<(abbey?91:164);i++){
    const a=random()*TAU,r=range(abbey?5.21:1.52,15.1);
    const ax=r*Math.sin(a),az=-r*Math.cos(a);
    for(let j=0;j<4;j++){
      const x=ax+range(-.43,.43),z=az+range(-.21,.21);
      const w=(.012+.065*random()**2)*(.62+Math.min(r/9,1));
      const h=Math.min(.023,w*range(.13,.53));
      slab(x,elevation(x,z),z,w,h,w*range(.34,.96),a,.08,0,range(.62,1.45));
    }
  }
  const rocks=add(new T.Mesh(boulders.geometry(T),stoneMaterial(false)),'Strata');
  rocks.receiveShadow=rocks.castShadow=true;



  if(spurModel){
    const scanned=spurModel.scene.getObjectByProperty('isMesh',true);
    const scan=track(scanned.material.map);
    scan.anisotropy=Math.min(6,renderer.capabilities.getMaxAnisotropy());
    track(scanned.material);
    const ring=[
      // bearing, distance, width, height, depth and rotation about the vertical
      [-1.105,21.8,10.8,8.7,5.1,.12],[-.795,18.9,6.2,4.1,3.6,-.56],
      [-.492,17.42,4.33,2.22,2.3,.17],[.461,18.66,6.9,2.7,4.02,2.97],
      [.946,19.68,8.93,5.27,3.8,-.9],
      [2.022,22.01,11.89,9.74,5.4,-.49],[1.82,18.4,5.31,3.78,3.29,3.72],
      [2.39,19.5,7.8,6.1,4.8,2.98],[2.82,17.4,4.2,1.76,2.42,-.31],
      [-2.43,18.3,6.33,4.34,3.58,-2.27],[-1.62,19.42,7.27,5.14,4.23,.39]
    ];
    const outcrops=add(new T.InstancedMesh(scanned.geometry,stoneMaterial(false,scan),ring.length),'Riven basalt');
    track(outcrops);
    outcrops.castShadow=outcrops.receiveShadow=true;
    const transform=new T.Object3D();
    ring.forEach(([a,d,w,h,l,turn],i)=>{
      const x=d*Math.sin(a),z=-d*Math.cos(a);
      transform.position.set(x,h*.32+Math.max(-.21,elevation(x,z)*.62),z);
      transform.rotation.set(i%3===0?.041:-.045,turn-a,i%2?.055:-.051);
      transform.scale.set(w/1.91,h/1.14,l/1.33);
      transform.updateMatrix();outcrops.setMatrixAt(i,transform.matrix);
      contacts(x,z,w*.98,w*.92,.76);
    });
  }


  // The meadow's brightest seed heads need very fine air gaps between
  // them. Draw a small atlas of individual stalks with absolutely clean
  // alpha, then interleave these cards with photographed flowers.
  function bentGrass(){
    const c=document.createElement('canvas');
    c.width=c.height=1024;
    const ctx=c.getContext('2d'),rand=seeded(27);
    for(let cell=0;cell<4;cell++){
      ctx.save();ctx.translate((cell%2)*512,(cell>>1)*512);
      const blades=cell===2?58:155;
      for(let i=0;i<blades;i++){
        const base=240+(rand()-.5)*97;
        const reed=i<14&&cell!==2;
        const tint=rand(), length=reed?rangeFrom(354,471):rangeFrom(114,352);
        function rangeFrom(a,b){return a+(b-a)*rand()}
        const dx=(rand()-.5)*372;
        const tipX=256+dx+rangeFrom(-9,24);
        const tipY=504-length*(1-.15*(dx/196)**2);
        const midX=(base+tipX)*.5-rangeFrom(-37,43);
        const midY=(510+tipY)*.5-rangeFrom(14,77);
        const w=reed?rangeFrom(1.7,3.2):rangeFrom(2.4,7.6);
        const shade=ctx.createLinearGradient(base,504,tipX,tipY);
        shade.addColorStop(0,'#45301d');
        shade.addColorStop(.34,cell===1?'#655c39':'#845432');
        shade.addColorStop(.76,tint>.5?'#b27e48':'#8e663a');
        shade.addColorStop(1,reed?'#ffdb94':cell===1?'#c39656':'#eeb675');
        ctx.fillStyle=shade;
        ctx.beginPath();
        ctx.moveTo(base-w,516);
        ctx.quadraticCurveTo(midX-w*.64,midY,tipX,tipY);
        ctx.quadraticCurveTo(midX+w*.48,midY,base+w,516);
        ctx.fill();
        if(!reed)continue;
        const angle=Math.atan2(tipY-midY,tipX-midX);
        ctx.save();ctx.translate(tipX,tipY);ctx.rotate(angle);
        for(let j=0;j<13;j++){
          const side=j%2===0?1:-1;
          ctx.fillStyle=rand()>.42?'#edbf76':'#ffdea1';
          ctx.beginPath();ctx.ellipse(-23+j*2.7,side*3.2,6.5,1.68,side*.41,0,TAU);ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
    }
    const tex=track(new T.CanvasTexture(c));
    tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    return tex;
  }
  uniforms.uStraw={value:lush?botany:bentGrass()};

  // Wind shares one velocity field across separated leaves, bent ribbons,
  // atmospheric motes, and the foreground snow. All roots stay planted.
  const wind=shared+`
    attribute vec4 detail;
    varying vec3 vPlant;
    varying vec4 vLeaf;
    void main(){
      vec3 p=position;
      float h=detail.z;
      float gust=vnoise(p.xz*.66-vec2(uTime*.76,uTime*.22))-.48;
      float breeze=sin(uTime*2.3-p.x*1.32-p.z*.58)+.45*sin(uTime*4.8-p.z*3.6-p.x*2.5);
      vec2 drift=vec2(.048*breeze+.19*gust,.082*gust+.012*breeze)*(1.-.43*uWarm);
      // The fourth attribute packs blade length in its integer part.
      float tall=floor(detail.w)*.01;
      p.xz+=drift*(h*h)*min(tall,.86);
      vec2 away=p.xz-uAim.xz;
      float touch=(1.-smoothstep(.15,.67+.22*uWarm,length(away)))*h;
      p.xz+=away*touch*.36;
      p.y-=min(tall,.53)*touch*.54;
      p.y-=min(tall,1.4)*h*(1.-smoothstep(.28,1.22,distance(p,uEye)));
      float path=reserveClearance(uEye,uAim,p);
      p.y-=1.35*path*max(0.,p.y+.059)*smoothstep(.071,.45,tall);
      vLeaf=vec4(detail.xyz,fract(detail.w)*1.79);
      vPlant=p;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }
  `;
  const greenFS=shared+`
    uniform sampler2D uBotany,uStraw;
    varying vec3 vPlant;
    varying vec4 vLeaf;
    void main(){
      vec3 ray=normalize(vPlant-uEye);
      float shine=pow(direct(ray),3.);
      float h=vLeaf.z;
      vec3 col; float a=1.;
      #ifdef PINNA
        // Pinnae branch from a continuous rachis. Vary their pitch and
        // spacing slightly along each arch instead of repeating a sawtooth.
        float spine=vLeaf.x,rad=abs(vLeaf.y*2.-1.);
        float bend=tanh((vLeaf.y-.5)*17.);
        float x=spine*33.7-1.27*rad+rad*rad*.47+.17*bend;
        float pinnae=fract(x);
        float fine=abs(pinnae-.5);
        float rachis=1.-smoothstep(.022,.06,rad);
        float margin=.51-.184*rad;
        a=max(rachis,1.-smoothstep(margin-.035,margin+.025,fine));
        if(a<.19)discard;
        float tip=rad*.48+spine*.32;
        col=mix(vec3(.008,.026,.014),vec3(.103,.191,.053),tip+.28*vLeaf.w);
        col*=.68+fine*.31+.21*rad+.18*sin(x*5.);
        col=mix(col,vec3(.125,.135,.024),rachis*.52);
      #elif defined(LAMINA)
        float k=vLeaf.x;
        float wet=mix(.87,.61,uWarm);
        vec3 base=mix(vec3(.135,.064,.027),vec3(.019,.038,.011),uWarm);
        vec3 tip=mix(vec3(.56,.28,.081),vec3(.153,.224,.032),uWarm);
        col=mix(base,tip,h);
        col*=mix(.63,1.33,k)+.32*square(1.-abs(vLeaf.y*2.-1.));
      #else
        vec4 t=vLeaf.x<0.?texture2D(uStraw,vec2(-vLeaf.x,vLeaf.y)):texture2D(uBotany,vLeaf.xy);
        if(vLeaf.x>.695&&vLeaf.y<.249&&uWarm>.5){
          t.a=1.;
          t.rgb=max(t.rgb,vec3(.052,.033,.013));
        }
        float f=max(.038,fwidth(t.a)*.66);
        float threshold=vLeaf.x<0.?.176:.438;
        a=smoothstep(threshold-f,threshold+f,t.a);
        if(a<.22)discard;
        col=t.rgb*mix(vec3(.88,.81,.84),vec3(.39,.48,.473),uWarm);
      #endif
      float cloud=weather(vPlant.xz*.23+vec2(uTime*.055,.0));
      float edge=smoothstep(.47,.9,h);
      float exposure=mix(.38,.92,clamp(.26+cloud*.54,0.,1.));
      float tint=clamp(vLeaf.w,.42,1.7);
      vec3 c=col*exposure*tint*(.2+.93*smoothstep(.02,.89,h));
      c*=mix(vec3(1.),vec3(.72,.75,.81),uNight);
      c+=shine*edge*(col*vec3(1.72,1.24,.71)+vec3(.041,.02,.007));
      gl_FragColor=vec4(air(c,vPlant),a);
      #include <colorspace_fragment>
    }
  `;
  const perennials=new Batch(),blades=new Batch();
  const cells=lush?[
    [.016,.557,.472,.994],[.501,.567,.988,.945],[.011,.056,.443,.487],[.466,.019,.986,.513]
  ]:[
    [.007,.589,.485,.968],[.505,.585,.993,.89],[.009,.104,.486,.386],[.518,.102,.992,.458]
  ];
  // Crossed, gently cupped fronds. They are not billboards and all cards
  // remain fixed in world space even on a full camera orbit.
  function frond(x,y,z,width,height,angle,species,tint,tree=false){
    let [u,v,s,t]=cells[species];
    if(!lush&&species!==2){
      const hx=(species%2)*.5,hy=(species>>1)*.5;
      u=-hx-.002;s=-hx-.498;
      v=hy+.002;t=hy+.498;
    }
    const cu=Math.cos(angle),su=Math.sin(angle), lean=range(-.21,.21);
    const nx=tree?4:2,ny=tree?4:2;
    const mirror=random()>.5, curve=range(-.13,.13)*width;
    const opacity=Math.round(height*100)+tint*.56;
    for(let j=0;j<=ny;j++){
      const h=j/ny;
      for(let i=0;i<=nx;i++){
        const f=i/nx;
        const lateral=(f-.5)*width;
        const arc=curve*Math.abs(f-.5)*2+lean*h*height;
        const k=perennials.vertex(x+cu*lateral-su*arc,y+height*h,z+su*lateral+cu*arc,
          mix(u,s,mirror?1-f:f),mix(v,t,h),h,opacity);
        if(i>0&&j>0)perennials.strip(k-nx-2,k-nx-1,k-1,k);
      }
    }
  }
  function clump(x,z,h,sp,extra=false){
    const base=elevation(x,z);
    const len=h*(lush?range(1.25,1.91):range(1.24,2.24));
    const a=random()*PI;
    const sun=range(.56,1.12);
    const y=base-h*(lush?.16:.128)-.004;
    const m=extra?3:2;
    for(let i=0;i<m;i++){
      const theta=a+i*PI/m+range(-.18,.18);
      frond(x,y,z,len*range(.83,1.21),h*range(.8,1.18),theta,sp,sun);
    }
    contacts(x,z,len*.73,len*.69,.74);
    contacts(x+len*.18,z+len*.1,len*.77,len*.63,.25);
  }

  // Each ribbon has an arcing spine with independent tip twist. This layer
  // breaks up the silhouette at ground level, including between a cat's paws.
  function blade(x,y,z,h,thick,angle,fall,tint){
    let ca=Math.cos(angle),sa=Math.sin(angle);
    const a=range(-.87,.87),cw=Math.cos(angle+a),sw=Math.sin(angle+a);
    const k=blades.pos.length/3,l=Math.round(h*100)+tint*.56;
    const kick=random();
    blades.vertex(x+thick*sw,y,z-thick*cw,kick,0,0,l);
    blades.vertex(x-thick*sw,y,z+thick*cw,kick,1,0,l);
    const r=fall*.29;
    blades.vertex(x+r*ca+thick*sa,y+h*.64,z+r*sa-thick*ca,kick,0,.63,l);
    blades.vertex(x+r*ca-thick*sa,y+h*.64,z+r*sa+thick*ca,kick,1,.63,l);
    blades.vertex(x+ca*fall,y+h,z+sa*fall,kick,.5,1,l);
    blades.strip(k,k+1,k+2,k+3);
    blades.face(k+2,k+3,k+4);
  }
  function meadow(level,count,length){
    for(let i=0;i<count;i++){
      const a=random()*TAU;
      const r=level?range(lush?13.7:12.7,18.5):range(abbey?9.77:1.4,13.4);
      const x=Math.sin(a)*r,z=-Math.cos(a)*r;
      const growth=noise(x*.41,z*.41);
      const pattern=noise(x*.85,z*.85);
      const bloom=growth*.73+pattern*.27;
      const factor=level?.37+.95*bloom:.18+.92*bloom;
      if(!level&&growth<.528)continue;
      const h=length*range(.35,1.18)*factor*smooth(.25,5.4,r)*(lush&&level?.31+.69*smooth(13.7,16.1,r):1);
      const sp=lush?(i%5===1?0:1+(i%2)):i%4===2&&i%17!==3?1:i%4;
      if(level||bloom>.61){
        clump(x,z,h,sp,!!level);
        if(level&&bloom>.51)clump(x+.22,z+.23,h*.66,sp);
        if(!level&&bloom>.656){
          clump(x-.12,z+.08,h*.72,sp);
          clump(x+.079,z-.16,h*.52,sp);
        }
      }
      if(i%2!==0)continue;
      const n=level?5:10;
      const y=elevation(x,z);
      for(let j=0;j<n;j++){
        const q=range(-.144,.144),s=range(-.16,.16);
        const l=h*range(.53,1.14);
        const theta=random()*TAU;
        const w=range(.009,.038)*l;
        blade(x+q,y-.006,z+s,l,w,theta,l*range(.27,1.15),range(.71,1.32));
      }
    }
  }
  meadow(1,abbey?376:1030,lush?.89:abbey?.64:.42);
  meadow(0,abbey?152:1090,lush?.264:.192);
  if(lush){
    const crowns=new Batch();
    function rosette(x,y,z,w,count,tall){
      const segments=tall?7:5;
      const theta=random()*PI;
      for(let j=0;j<count;j++){
        const angle=theta+j*2.399963;
        const ca=Math.cos(angle),sa=Math.sin(angle);
        const age=j/count;
        const len=w*range(.65,.95)*(.83+age*.46);
        const bow=range(.25,.48)*len;
        const droop=tall?mix(-.22,.63,age):mix(-.54,-.014,age);
        const twist=range(-.71,.71);
        const stem=.068+.093*random();
        const width=len*range(.107,.21);
        const local=Math.round(len*100)+range(.31,.82)*(.94-age*.12);
        for(let i=0;i<=segments;i++){
          const t=i/segments;
          const spine=len*t;
          const sag=bow*(4*t*(1-t))-droop*len*t;
          const b=width*(Math.sin(t*PI)**.64+.043);
          const roll=twist+.18*Math.sin(t*7+angle);
          const sx=sa*b*Math.cos(roll),sz=-ca*b*Math.cos(roll),sw=b*Math.sin(roll);
          const px=x+ca*spine-sa*stem*len*t*t,py=y+sag,pz=z+sa*spine+ca*stem*len*t*t;
          const k=crowns.vertex(px+sx,py+sw,pz+sz,t,0,t,local);
          crowns.vertex(px-sx,py-sw,pz-sz,t,1,t,local);
          if(i>0)crowns.strip(k-2,k-1,k,k+1);
        }
      }
    }
    function tree(x,z,h){
      const y=elevation(x,z)-.26;
      const tiltX=range(-.073,.073),tiltZ=range(-.087,.087);
      const radius=h*range(.049,.077),sides=7;
      for(let j=0;j<=3;j++){
        const f=j/3;
        for(let k=0;k<=sides;k++){
          const theta=k/sides*TAU;
          const r=radius*(1.03-f*.18+.13*Math.sin(10*theta));
          const px=x+tiltX*h*f*f+r*Math.cos(theta),pz=z+tiltZ*h*f+r*Math.sin(theta);
          const index=perennials.vertex(px,y+(h+.07)*f,pz,.704+.027*(k%2),.031+.217*f,.15+f*.56,.47);
          if(j>0&&k>0)perennials.strip(index-sides-2,index-sides-1,index-1,index);
        }
      }
      rosette(x+tiltX*h,y+h,z+tiltZ*h,h*range(.61,.96),16,true);
      contacts(x,z,2.6,2.12,.76);
    }
    for(let i=0;i<42;i++){
      const a=random()*TAU,r=range(16.91,19.83);
      const x=r*Math.sin(a),z=-r*Math.cos(a);
      if(Math.abs(Math.sin(a))<.34)continue;
      tree(x,z,range(1.7,4.68));
    }
    for(let i=0;i<116;i++){
      const a=random()*TAU,r=range(14.2,16.5);
      const x=r*Math.sin(a),z=-r*Math.cos(a);
      rosette(x,elevation(x,z),z,range(.41,1.12),9,false);
    }
    add(new T.Mesh(crowns.geometry(T),shader(wind,greenFS,{
      side:T.DoubleSide,alphaToCoverage:true,defines:{PINNA:1}
    })),'Tree fern crowns');
  }
  add(new T.Mesh(perennials.geometry(T),shader(wind,greenFS,{
    side:T.DoubleSide,alphaToCoverage:true
  })),lush?'Fern beds':'Alpine meadow');
  add(new T.Mesh(blades.geometry(T),shader(wind,greenFS,{
    side:T.DoubleSide,defines:{LAMINA:1}
  })),'New growth');

  if(abbey){
    await buildCloister({T,unit,renderer,uniforms,shared,shader,add,A,loadModel,track,contacts,
      seeded,Batch,clearance,stone,soil,field,smooth,noise});
  }
  ambientTex.needsUpdate=true;
  const effects=wildlifeEffects({T,animal,unit,uniforms,shader,shared,renderer,add,seeded});
  scene.add(group);
  function update(t,camera,aim){
    uniforms.uTime.value=t;
    uniforms.uEye.value.copy(camera.position).multiplyScalar(1/unit);
    uniforms.uAim.value.copy(aim).multiplyScalar(1/unit);
    effects.update();
  }
  return {radius,update,step:effects.step,dispose};
}

