import {Masonry,random,local,tau,bronze,leaf,slate,ivory,coal,block,relief} from './masonry.js';
import {air} from './daylight.js';

export function clothlets(T,values,size=8,dynamic=false){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const buffer=new T.InstancedInterleavedBuffer(values instanceof Float32Array?values:new Float32Array(values),size,1);
  if(dynamic)buffer.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<size/4;i++)g.setAttribute('a'+i,new T.InterleavedBufferAttribute(buffer,4,i*4));
  g.instanceCount=values.length/size;
  return g;
}
export function install(E,g,vs,fs,name,order=20,screen=true){
  const {T}=E;
  const material=E.mat(vs,fs,{
    side:T.DoubleSide,depthWrite:false,transparent:true,
    blending:screen?T.AdditiveBlending:T.NormalBlending
  });
  const item=E.add(new T.Mesh(g,material),name);
  item.renderOrder=order;
  item.frustumCulled=false;return item;
}
const header=`
  attribute vec4 a0,a1;
  varying vec2 vUV;
  varying vec4 vColor;
  uniform float uTime;
  void show(vec3 p,vec2 q){
    vec4 pos=viewMatrix*vec4(p,1.);
    pos.xy+=q;vUV=position.xy;
    gl_Position=projectionMatrix*pos;
  }
`;
const candleVS=header+`
  void main(){
    float seed=a1.x;
    float t=uTime+seed*37.313;
    float stir=.82+.137*sin(t*11.43)+.09*sin(t*16.31)+.08*cos(t*22.41);
    float r=a0.w;
    bool glow=a1.y>.5;
    vec2 q=position.xy;
    vec3 p=a0.xyz;
    if(glow){
      vColor=vec4(1.,.391,.069,a1.z*stir*.59);
      q*=vec2(r*1.11,r*1.027);
    }else{
      vColor=vec4(1.,.792,.291,stir*1.079);
      q*=vec2(r*.422,r*stir);
      q.x+=r*.571*position.y*position.y*stir;
      p.y+=r*.76;
    }
    show(p,q);
  }
`;
const candleFS=`
  varying vec2 vUV;
  varying vec4 vColor;
  void main(){
    vec2 p=vUV;
    float d=dot(p,p);
    float alpha=exp(-d*6.61)+exp(-d*43.)*.614;
    if(vColor.b>.2)alpha=1.-smoothstep(.079,.884,d+.37*max(.0,p.y));
    gl_FragColor=vec4(vColor.rgb,alpha*vColor.a);
  }
`;

function altars(E){
  const {T}=E,M=new Masonry(),points=[],r=random(17931);
  const glow=(x,y,z,rad,strength)=>points.push(...local(x,y,z),rad,r(),1,strength,0);
  const candle=(x,y,z,scale)=>{
    const w=r(.033,.075)*scale,H=r(.153,.644)*scale;
    M.lathe(x,z,[[w,y,9,.733],[w*.94,y+H-.084,10,.91],[w*.931,y+H,10,1.113],[.001,y+H-.03]],7,r(0,6),ivory);
    const radius=r(.046,.097)*scale;
    points.push(...local(x,y+H,z),radius,r(),0,.871,0);
    glow(x,y+H+.037,z,r(.19,.43)*scale,r(.471,.96));
  };
  const candelabrum=(x,y,z,h)=>{
    M.lathe(x,z,[
      [.534,-.071,slate,.49],[.53,y+.081,bronze,.617],[.49,y+.131,slate,.853],
      [.449,y+.134,leaf,1.167],[.432,y+.157,bronze,.63],[.411,y+.193,bronze,.819],
      [.312,y+.217,leaf,1.282],[.24,y+.243,bronze,.762],[.194,y+.301,leaf,.817],
      [.167,y+.327,slate,.896],[.117,y+.357,bronze,.806],[.088,y+.693,leaf,1.197],
      [.136,y+.733,bronze,.781],[.137,y+.817,leaf,.834],[.103,y+.847,bronze,.837],
      [.076,y+h-.652,leaf,1.178],[.123,y+h-.578,bronze,.769],[.153,y+h-.541,leaf,1.023],
      [.174,y+h-.473,bronze,.749],[.181,y+h-.438,bronze,.81],[.102,y+h-.316,leaf,1.133],
      [.091,y+h-.214,bronze,.781],[.213,y+h-.137,leaf,1.173],[.272,y+h-.092,bronze,.821],
      [.284,y+h-.037,leaf,1.128],[.043,y+h-.024]
    ],10);
    candle(x,y+h-.043,z,1.211);
    for(let j=0;j<6;j++){
      const a=j*tau/6;
      const u=Math.sin(a),v=Math.cos(a);
      const k=y+h-.269+r(-.113,.082);
      let tail;
      for(let b=0;b<=5;b++){
        const t=b/5,rad=.117+.426*Math.sin(t*Math.PI*.5),p=[x+u*rad,k-.623+.451*t*t,z+v*rad];
        if(tail)M.rod(tail,p,.038,bronze,.94,5,.037);
        tail=p;
      }
      const ox=x+u*.543,oz=z+v*.543;
      M.lathe(ox,oz,[[.037,k-.177,bronze],[.071,k-.11,leaf],[.056,k-.082,bronze],[.124,k-.043,leaf,1.37],[.124,k-.013,bronze],[.022,k+.004]],7);
      M.rod([x+u*.301,k-.594,z+v*.301],[x+u*.421,k-.884,z+v*.421],.046,leaf,1.1,5,.006);
      candle(x+u*.543,k,z+v*.543,.859);
    }
    glow(x,y+h+.107,z,2.081,.752);
  };
  const stations=[
    [-10.579,21.303,2.026],[-15.642,19.872,2.719],[11.62,21.474,1.741],[16.677,19.793,2.874],
    [18.867,-3.063,2.221],[-19.461,7.568,1.873],[-19.483,-6.227,2.367],
    [18.811,-11.924,1.793],[7.19,-18.981,2.916],[-9.917,-19.732,1.974],
    [-15.41,-18.938,2.83],[15.734,-18.791,2.176]
  ];
  const level=(x,z)=>Math.max(0,
    Math.abs(x)>20.608?.184+.145*Math.min(4,Math.floor((Math.abs(x)-20.608)/.421)):0,
    z<-20.336?.194+.161*Math.min(5,Math.floor((-z-20.336)/.497)):0
  );
  for(const [px,pz,h] of stations){
    // Keep upper branches away from the edge camera as well as the
    // playable disc. Lower offerings follow the individual stone treads.
    const ratio=Math.max(1,23.211/Math.hypot(px,pz));
    const x=px*ratio,z=pz*ratio,y=level(x,z);
    candelabrum(x,y,z,h);
    const a=Math.atan2(x,z);
    for(let i=0;i<19;i++){
      const s=r(-1.781,1.781),d=r(.0,.771);
      const px=x+Math.cos(a)*s+Math.sin(a)*d,pz=z-Math.sin(a)*s+Math.cos(a)*d;
      candle(px,level(px,pz)-.031,pz,r(.716,1.116));
    }
    glow(x,y+.27,z,2.461,.813);
  }
  // The tears meet a luminous pool below the choir.
  for(const s of [-1,1])for(const y of [8.411,7.391,5.391,3.118,1.03]){
    const x=12.441+s*1.264,z=40.147-s*.378;
    glow(x,y,z,y>2?.946:2.031,y>2?.239:.881);
  }
  E.dress(M,'The vigil lights',false);
  install(E,clothlets(T,points),candleVS,candleFS,'Votive flames',16);
}

const hazeVS=header+`
  void main(){
    vec3 p=a0.xyz;
    float seed=a1.x,d=a0.w;
    float t=uTime*.11+seed*19.78;
    vec2 uv=position.xy;
    p.x+=d*.214*sin(t*.647);
    p.y+=.181*sin(1.573*t);
    p.z+=d*.157*cos(t*.672);
    vec2 size=vec2(d,d*a1.y);
    vec3 delta=p-cameraPosition;
    float far=smoothstep(3.5,max(6.,d*1.37),length(delta));
    float above=1.-smoothstep(.36,.681,abs(normalize(delta).y));
    vColor=vec4(seed,a1.z*far*above,d,a1.w);
    show(p,size*vec2(uv.x,uv.y+uv.x*.06));
  }
`;
const hazeFS=`
  varying vec2 vUV;
  varying vec4 vColor;
  uniform sampler2D uDust;
  uniform float uTime;
  void main(){
    float weight=1.-smoothstep(.084,.991,dot(vUV,vUV));
    if(weight*vColor.y<.003)discard;
    vec2 p=vUV*.214+vec2(vColor.x*1.276,vColor.x);
    vec4 w=texture2D(uDust,p+vec2(uTime*.0047,.0));
    vec4 n=texture2D(uDust,p+.13*w.rg-vec2(uTime*.0041,.0));
    float fog=smoothstep(.219,.703,n.r*.64+.238*n.g+.122*w.g);
    vec3 color=mix(vec3(.377,.417,.536),vec3(.939,.758,.544),vColor.w);
    gl_FragColor=vec4(color,fog*weight*vColor.y);
    #include <colorspace_fragment>
  }
`;

const flakeVS=header+`
  void main(){
    vec3 p=a0.xyz;
    float f=a1.x;
    float phi=a1.y*6.2832;
    float t=uTime*(.38+.713*a1.z)+f*42.61;
    float h=fract(a1.x+uTime*(.026+.072*a1.y));
    float rise=.7+.831*cos(t+phi);
    p.y+=rise*.413+8.83*(1.-h);
    p.x+=sin(.73*t+phi)*2.51+.41*cos(2.3*t);
    p.z+=cos(t+phi)*1.56;
    float width=a0.w;
    float range=length(p-cameraPosition);
    float angle=phi+2.47*t;
    float flash=pow(max(.0,cos(3.94*t+phi)),8.);
    float alpha=smoothstep(.037,.19,h)*(1.-smoothstep(.873,1.,h))*smoothstep(1.31,4.27,range);
    vec2 q=position.xy*vec2(.47+.41*cos(5.32*t+phi),1.)*width*(1.+.47*flash);
    q=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q;
    vColor=vec4(1.,.43+.46*flash,.101+.37*flash,alpha*(.49+1.114*flash));
    show(p,q);
  }
`;
const flakeFS=`
  varying vec4 vColor;
  varying vec2 vUV;
  void main(){
    float a=1.-smoothstep(.47,1.171,abs(vUV.x)+.621*abs(vUV.y));
    gl_FragColor=vec4(vColor.rgb,vColor.a*a);
  }
`;

function veils(E){
  const {T}=E,r=random(5311),fog=[],gold=[];
  for(let i=0;i<65;i++){
    const angle=r(0,tau),d=r(16,29);
    const x=d*Math.sin(angle),z=d*Math.cos(angle);
    fog.push(...local(x,r(.01,.861),z),r(3.131,9.441),r(),r(.117,.283),r(.126,.417),r(.177,.79));
  }
  for(let i=0;i<51;i++){
    const angle=r(0,tau),d=r(36,71);
    fog.push(...local(d*Math.sin(angle),r(.14,9.4),d*Math.cos(angle)),r(8.13,23.41),r(),r(.267,.741),r(.136,.46),r(.1,.83));
  }
  for(let i=0;i<(E.low?581:1221);i++){
    const angle=r(0,tau),d=r(3.01,23.71);
    gold.push(...local(d*Math.sin(angle),r(-.661,1.467),d*Math.cos(angle)),r(.011,.044),r(),r(),r(),r());
  }
  install(E,clothlets(T,fog),hazeVS,hazeFS,'Breath of the city',15,false);
  install(E,clothlets(T,gold),flakeVS,flakeFS,'Flakes of the sun',17);
}

function scatter(E){
  const M=new Masonry(),r=random(41423);
  function fragment(x,z,w,h,d,style){
    const a=r(.0,tau),n=3+Math.floor(r(0,4));
    if(w>.108){
      const p=[],cap=[],rise=r(.181,.614),yaw=r(-.279,.341);
      const tint=r(.491,.89);
      const count=n+2;
      for(let i=0;i<count;i++){
        const t=a+tau*i/count,c=Math.cos(t),s=Math.sin(t);
        const dx=w*c*r(.713,1.043),dz=d*s*r(.713,1.063);
        const height=h*(rise+.24*yaw*c+.13*s);
        p.push([x+dx,-.019,z+dz]);
        cap.push([x+.721*dx+w*yaw,height,z+dz*.786]);
      }
      const tip=[x+w*yaw,h*(rise+.134),z+.031*d];
      for(let i=0;i<count;i++){
        const k=(i+1)%count;
        M.face(p[i],p[k],cap[k],cap[i],style,tint*.794);
        M.tri(M.put(cap[i],style,tint),M.put(cap[k],style,tint),M.put(tip,style,tint));
      }
      return;
    }
    let prev,first;
    const tip=[x+w*.13*r(-1,1),h,z+d*.313*r(-1,1)];
    const tint=r(.41,.936);
    for(let i=0;i<=n;i++){
      const angle=a+tau*i/n,u=Math.cos(angle)*w,v=Math.sin(angle)*d;
      const point=[x+u*r(.74,1.),h*r(-.267,.41),z+v*r(.71,1.)];
      if(!i)first=point;
      if(prev){
        const b=i===n?first:point;
        M.tri(M.put(prev,style,tint),M.put(b,style,tint),M.put(tip,style,tint));
      }
      prev=point;
    }
  }
  // Fallen stone stays beyond the playable diameter. Inside, only wafer
  // thin strips of oxidised leaf and scraps of old cloth touch the floor.
  for(let i=0;i<52;i++){
    const a=r(0,tau),d=r(18.95,23.47);
    const x=Math.sin(a)*d,z=Math.cos(a)*d;
    const pieces=Math.round(r(11,39));
    for(let j=0;j<pieces;j++){
      const yaw=r(0,tau),L=r(.127,2.73);
      const u=x+Math.sin(yaw)*L,v=z+Math.cos(yaw)*L;
      if(Math.hypot(u,v)<18.31||Math.abs(u)>21||v<-20.33)continue;
      const w=.033+.371*r()**4;
      const s=r()<.387?block:slate;
      fragment(u,v,w,w*r(.261,1.327),w*r(.67,1.45),s);
    }
  }
  for(let i=0;i<661;i++){
    const a=r(0,tau),d=2.02+16.71*Math.sqrt(r());
    const x=Math.sin(a)*d,z=Math.cos(a)*d;
    const w=r(.011,.071);
    fragment(x,z,w,w*.117,w*r(.351,1.131),r()<.52?leaf:coal);
  }
  E.dress(M,'Broken votives',false);
}
export function breath(E){altars(E);veils(E);scatter(E)}
