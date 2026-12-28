import {fractal,noise,clamp,sequence,smooth} from './relief.js';

const sea=`
  uniform float uTime,uN;
  uniform vec3 uSun,uEye,uAim;
  uniform vec2 uWind;
  uniform mat4 uProject;
  uniform sampler2D uWeather;
  uniform highp sampler2DShadow uWorldShadow;
  float sq(float f){return f*f;}
  float lum(vec3 c){return dot(c,vec3(.238,.656,.106));}
  vec3 shadowPos(vec3 p){return (uProject*vec4(p,1.)).xyz;}
  float clearRay(vec3 q){
    return textureLod(uWorldShadow,vec3(clamp(q.xy,vec2(.001),vec2(.999)),q.z),0.);
  }
  float shade(vec3 p,vec3 n){
    vec3 pos=shadowPos(p+n*(792./uN)+uSun*(523./uN));
    if(max(abs(pos.x-.5),abs(pos.y-.5))>.499)return 1.;
    float a=clearRay(pos);
    #if CHEAP
    return a;
    #else
    vec3 off=vec3(.71,.47,0.)/uN;
    return (a*2.+clearRay(pos+off)+clearRay(pos-off)+clearRay(pos+vec3(-off.y,off.x,0.))+clearRay(pos+vec3(off.y,-off.x,0.)))/6.;
    #endif
  }
  vec4 strata(vec2 p){return texture2D(uWeather,p);}
  float direct(vec3 dir){return max(0.,dot(dir,uSun));}
  vec2 overcast(vec3 p){return (p.xz-p.y*(uSun.xz/uSun.y)-uWind)/428.;}
  float cloudLight(vec2 q){
    return smoothstep(.19,.686,textureLod(uWeather,q,0.).r);
  }
  float randomFrag(){
    return fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  }
  // Integrating in light space allows the mountain silhouettes and narrow
  // gaps between the voussoirs to cast moving shafts through cloud.
  float shafts(vec3 eye,vec3 interval,float d){
    vec3 start=shadowPos(eye);
    vec3 end=shadowPos(eye+interval);
    vec2 ws=overcast(eye),wd=overcast(eye+interval)-ws;
    float illumination=0.;
    float count=float(SHAFT_STEPS);
    float phase=(randomFrag()-.5)*.293;
    // Fixed samples avoid implicit comparison gradients inside a dynamic
    // loop when WebGL translates the depth sampler to a D3D shadow fetch.
    ${Array.from({length:11},(_,i)=>`
      #if SHAFT_STEPS > ${i}
        {
          float t=(${i}.5+phase)/count;
          vec3 q=mix(start,end,t);
          float shad=clearRay(q);
          float open=cloudLight(ws+t*wd);
          illumination+=open*shad;
        }
      #endif
    `).join('')}
    return illumination/count;
  }
  vec3 opticalDepth(vec3 p,vec3 dir,float d){
    float basin=exp(-.011*max(-27.,mix(uEye.y,p.y,.51)));
    float sun=direct(dir);
    float f=exp(-(.00114+.00147*smoothstep(121.,424.,d))*max(0.,d-16.)*(.66+.51*basin));
    float low=(1.-smoothstep(-27.,8.,p.y))*(1.-.63*smoothstep(0.,83.,uEye.y));
    float valley=textureLod(uWeather,(p.xz-uWind*1.2)*.003,1.).g;
    f*=1.-low*.169*smoothstep(9.,159.,d)*(.23+valley*1.087);
    vec3 light=mix(vec3(.245,.36,.512),vec3(.87,.748,.616),pow(sun,4.));
    float thickness=1.-f;
    vec3 fog=light*thickness;
    // A radiant inversion layer above the lava seams.
    float steam=1.-smoothstep(-31.,-7.,p.y);
    fog+=vec3(.096,.024,.005)*steam*(.24+.76*valley)*smoothstep(5.,151.,d);
    return fog;
  }
  vec3 drift(vec3 c,vec3 p){
    vec3 path=p-uEye;
    float d=max(length(path),.001);
    vec3 dir=path/d;
    if(d<9.)return c;
    float sun=direct(dir);
    vec3 fog=opticalDepth(p,dir,d);
    vec3 hue=mix(vec3(.245,.36,.512),vec3(.87,.748,.616),pow(sun,4.));
    float depth=min(.984,fog.b/hue.b);
    float influence=smoothstep(9.,198.,d);
    float travel=min(d,427.);
    float volume=shafts(uEye,dir*travel,travel);
    vec3 col=c*(1.-depth)+fog;
    float warmth=pow(sun,3.);
    col+=vec3(.56,.398,.225)*(volume-.4)*(.18+.72*warmth)*influence;
    return max(vec3(0.),col);
  }
`;
export {sea};

export async function lighting(E){
  const {T,V,add,texture,own,data,sun,high,low,uniform:U,material}=E;
  const [a,b,basalt,rock,court,frieze,plume,ice,mist]=await Promise.all([
    texture('Saffron'),texture('Isobar'),texture('Clinker',true),texture('Escarpment',true),
    texture('Azimuth'),texture('Cache',true),texture('Fumarole'),texture('Thaw'),texture('Ashcloud')
  ]);
  for(const [name,t] of Object.entries({uSunward:a,uLeeward:b,uAsh:basalt,uStone:rock,uCourt:court,uRelief:frieze,uPlume:plume,uIce:ice,uMist:mist})){
    U[name]={value:t};
  }
  const N=512,sample=new Uint8Array(N*N*4),rng=sequence(21);
  // Tile the noise field itself, so the weather can drift without a reset or
  // a discontinuity across the sky. Channels contain separate octaves.
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x=(i+.5)/N,y=(j+.5)/N;
    const bell=(rate,u=x,v=y)=>{
      const p=u*rate+17,q=v*rate+101;
      return (noise(p,q)*(1-x)+noise(p-rate,q)*x)*(1-y)+
        (noise(p,q-rate)*(1-x)+noise(p-rate,q-rate)*x)*y;
    };
    const a=bell(5),b=bell(11),c=bell(26),d=bell(59),e=bell(153);
    const k=4*(i+j*N);
    sample[k]=Math.round(clamp(.527+.49*a+.26*b+.18*c+.087*d+.044*e)*255);
    sample[k+1]=Math.round(clamp(.5+.34*b+.29*c+.21*d+.109*e)*255);
    sample[k+2]=Math.round(clamp(.5+e*.46+.17*c)*255);
    sample[k+3]=rng(0,256)|0;
  }
  U.uWeather.value=data(sample,N,N);
  const key=add(new T.DirectionalLight(0xffd5a3,3.45),'White gold');
  add(key.target,'Eye of the sun');
  key.castShadow=true;
  const extent=16.5;
  const map=high?2048:1024;
  Object.assign(key.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent,near:.8,far:310});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(map,map);key.shadow.bias=-.000023;key.shadow.normalBias=.012;
  add(new T.HemisphereLight(0xc3d8f2,0xcba994,1.46),'Ambient sky');
  const rim=add(new T.DirectionalLight(0xadccff,1.31),'Snow light');
  rim.position.set(.58,.246,-.64);
  const bounce=add(new T.DirectionalLight(0xffe5cc,.54),'Warm reflected light');
  bounce.position.set(.27,-.012,.74);
  const across=new V().crossVectors(new V(0,1,0),sun).normalize();
  const up=new V().crossVectors(sun,across);
  const q=2*extent/map,round=a=>Math.round(a/q)*q;
  const target=key.target.position;
  let last=0;
  const probe=new V();
  function aim(t,p){
    target.copy(across).multiplyScalar(round(across.dot(p))).addScaledVector(up,round(up.dot(p))).addScaledVector(sun,sun.dot(p));
    key.position.copy(sun).multiplyScalar(137).add(target);
    U.uWind.value.set(t*2.47,t*.489);
    const dt=Math.min(.4,Math.abs(t-last));last=t;
    // Placing only the actor in the moving map keeps contact resolution high.
    // A cheap geometric probe carries ambient shadow onto the moving body.
    probe.copy(p);
    probe.y=Math.max(probe.y,E.land.heightAt(probe.x,probe.z)+1.73);
    const occluded=E.physics.raycast(probe,sun,153,.3)<152;
    const light=occluded?1.06:3.45;
    key.intensity+=(light-key.intensity)*(1-Math.exp(-dt*7));
  }
  E.aim=aim;
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const sky=add(new T.Mesh(geom,material(`
    varying vec3 vR;
    void main(){
      vec3 v=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
      vR=v*mat3(viewMatrix);
      gl_Position=vec4(position.xy,1.,1.);
    }
  `,sea+`
    varying vec3 vR;
    uniform sampler2D uSunward,uLeeward,uPlume,uIce;
    vec3 panorama(vec3 d){
      // The angular projection shifts at each mountain's range. Parallax
      // tapers off smoothly above the last summit and at the poles.
      vec3 far=normalize(d+uEye/2970.);
      float h=asin(clamp(far.y,-1.,1.));
      float a=atan(-far.x,far.z+.000001);
      float b=a<0.?a+6.2831853:a;
      float north=smoothstep(-.808,-.581,a)*(1.-smoothstep(1.685,1.965,a));
      float east=smoothstep(1.685,1.965,b)*(1.-smoothstep(3.421,3.692,b));
      float south=smoothstep(3.421,3.692,b)*(1.-smoothstep(4.703,5.016,b));
      float west=max(.0,1.-north-east-south);
      vec2 uv=vec2(.332+(.963-a)*.329,.367+.723*h);
      vec2 uv2=vec2(.50+(b-2.684)*.469,.301+1.01*h);
      vec2 uv3=vec2(.50+(b-4.23)*.576,.372+1.091*h);
      vec2 uv4=vec2(.629+(b-5.238)*.619,.328+1.226*h);
      vec3 light=texture2D(uSunward,uv).rgb;
      vec3 dark=texture2D(uPlume,uv2).rgb*vec3(.974,.932,.931);
      vec3 winter=texture2D(uIce,uv3).rgb*vec3(.889,.939,.973);
      vec3 rock=texture2D(uLeeward,uv4).rgb*vec3(.855,.906,.961);
      vec3 c=light*north+dark*east+winter*south+rock*west;
      float cap=uv.y*north+uv2.y*east+uv3.y*south+uv4.y*west;
      float sun=direct(d);
      vec2 cloudUv=(uEye.xz+d.xz*.41*2427./max(.115,d.y+.116)-uWind*3.7)/2240.;
      vec4 n=strata(cloudUv);
      float cloud=smoothstep(.28,.684,n.r+.21*(n.g-.45));
      vec3 blue=mix(vec3(.067,.172,.303),vec3(.243,.343,.457),cloud);
      blue+=vec3(.582,.39,.218)*pow(sun,12.);
      c=mix(c,blue,smoothstep(.85,1.117,cap));
      c=mix(c,vec3(.254,.356,.461),.87*(1.-smoothstep(-.44,-.132,h)));
      c=mix(c,vec3(.658,.742,.81),.106*cloud*smoothstep(.084,.56,h));
      c+=vec3(.31,.17,.07)*pow(sun,53.);
      return c;
    }
    void main(){
      vec3 dir=normalize(vR);
      vec3 c=panorama(dir);
      float sun=direct(dir);
      float sh=shafts(uEye,dir*427.,427.);
      float haze=(1.-smoothstep(.011,.29,abs(dir.y)))*.396;
      float ridge=dir.y+clamp(uEye.y,-30.,135.)*.00199;
      haze=mix(haze,.964,1.-smoothstep(-.015,.152,ridge));
      vec3 hue=mix(vec3(.245,.36,.512),vec3(.87,.748,.616),pow(sun,4.));
      c=mix(c,hue,haze);
      c+=vec3(.56,.398,.225)*(sh-.4)*(.13+.67*pow(sun,3.));
      gl_FragColor=vec4(max(vec3(.015),c),1.);
      #include <colorspace_fragment>
    }
  `,{depthWrite:false})), 'The range');
  sky.frustumCulled=false;sky.renderOrder=500;
  E.fullscreen=geom;
}

// Bake the highland shadow volume once. The WebGL2 depth comparison sampler
// provides bilinear PCF with negligible memory traffic in the aerial pass.
export function shadow(E){
  const {T,renderer,uniform:U,hard,own,sun}=E;
  const N=U.uN.value;
  const depth=new T.DepthTexture(N,N,T.UnsignedIntType);
  depth.minFilter=depth.magFilter=T.LinearFilter;
  depth.compareFunction=T.LessEqualCompare;
  const target=own(new T.WebGLRenderTarget(N,N,{
    depthTexture:depth,format:T.RedFormat,type:T.UnsignedByteType,
    generateMipmaps:false,minFilter:T.NearestFilter,magFilter:T.NearestFilter
  }));
  const camera=new T.OrthographicCamera(-423,423,423,-423,.2,1460);
  camera.position.copy(sun).multiplyScalar(703);
  camera.lookAt(0,0,0);camera.updateMatrixWorld();
  U.uProject.value.makeScale(.5,.5,.5).setPosition(.5,.5,.5).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
  const previous=renderer.getRenderTarget();
  const m=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide});
  hard.overrideMaterial=m;
  try{
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(hard,camera);
  }finally{
    renderer.setRenderTarget(previous);
    m.dispose();hard.overrideMaterial=null;hard.clear();
  }
  U.uWorldShadow.value=depth;
}
