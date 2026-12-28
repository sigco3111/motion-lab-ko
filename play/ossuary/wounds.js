import {clothlets,install} from './breath.js';
import {random,tau} from './masonry.js';

const rakeVS=`
  attribute vec4 a0,a1;
  uniform float uTime,uMirror;
  varying vec4 vData;
  varying vec2 vP;
  varying float vSeed;
  void main(){
    float age=uTime-a0.w;
    bool ring=a1.z<.0;
    float duration=ring?.731:3.84;
    if(uMirror>.5||age<-.008||age>duration||a1.z==.0){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    vec2 a=a0.xy,b=a1.xy,v=b-a;
    float l=length(v);
    vec2 u=l>.0001?v/l:vec2(.0,1.);
    float width=abs(a1.z)*.241+.134;
    if(ring)width=.213+.481*abs(a1.z);
    vec2 q=vec2(.5*l+width,width)*position.xy;
    vec2 p=(a+b)*.5+q.x*u+q.y*vec2(u.y,-u.x);
    vP=q;
    vData=vec4(.5*l,a1.z,age,width);
    vSeed=a1.w;
    gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.007,p.y,1.);
  }
`;
const rakeFS=`
  uniform sampler2D uDust;
  varying vec2 vP;
  varying vec4 vData;
  varying float vSeed;
  void main(){
    float halfLen=vData.x,gain=vData.y,age=vData.z,width=vData.w;
    vec2 q=vec2(vP.x+vSeed,vP.y);
    vec4 grain=texture2D(uDust,q*.631);
    if(gain<.0){
      float t=max(age,.0)/.731;
      float p=length(vP/width);
      float wave=1.-pow(1.-t,2.);
      float r=abs(p+.011*grain.g-wave*.817);
      float crest=(1.-smoothstep(.0,.037+t*.044,r))*(1.-t)*(1.-t);
      float second=1.-smoothstep(.0,.042,abs(p-wave*.532));
      float opacity=(crest+.48*second*(1.-t))*smoothstep(.0,.17,t);
      gl_FragColor=vec4(.88,.774,.687,opacity*.346*abs(gain));
    }else{
      float s=clamp(vP.x,-halfLen,halfLen);
      float warp=.024*(grain.g-.5)+.037*(grain.r-.5);
      float r=length(vP-vec2(s,warp));
      float crack=max(.0,.014*(.116+.9*grain.g+.47*grain.r)*gain);
      float ember=exp(-age*(1.071+.72*grain.r));
      float glow=exp(-7.81*r/width)*ember;
      float white=exp(-age*6.783)*exp(-18.71*r/width);
      float ridge=1.-smoothstep(crack*.421,crack+.009,r);
      float fading=1.-smoothstep(2.96,3.83,age);
      float line=ridge*fading*(.3+.78*grain.a);
      float k=(line*(.33+.67*ember)+.637*glow)*gain;
      vec3 amber=vec3(1.,.208,.027)+vec3(.19,.491,.073)*glow;
      vec3 c=amber*k+vec3(1.,.852,.67)*white;
      gl_FragColor=vec4(c,clamp(glow+.78*line+.86*white,.0,1.)*fading);
    }
  }
`;
const sprayVS=`
  attribute vec4 a0,a1,a2;
  uniform float uTime,uMirror;
  varying vec2 vUV;
  varying vec4 vTint;
  void main(){
    float dt=uTime-a0.w;
    float lengthSec=a1.w;
    if(lengthSec<=.0||dt<.0||dt>lengthSec){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    vec3 start=a0.xyz;
    vec3 velocity=a1.xyz;
    float kind=a2.z;
    float gravity=kind<.0?1.89:9.812;
    float launch=velocity.y;
    float impact=(launch+sqrt(max(.0,launch*launch+2.*gravity*start.y)))/gravity;
    float t=dt;
    if(dt>impact){
      start+=velocity*impact;
      start.y=.011;
      velocity.xz*=.417;
      velocity.y=(impact*gravity-launch)*.324;
      t-=impact;
    }
    vec3 p=start+velocity*t;
    p.y-=.5*gravity*t*t;
    if(p.y<.0){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    float age=dt/lengthSec;
    vec2 motion=(mat3(viewMatrix)*(velocity-vec3(0.,t*gravity,0.))).xy;
    float speed=length(motion);
    vec2 dir=motion/max(.0001,speed);
    vec2 right=vec2(-dir.y,dir.x);
    float width=a2.x*(1.-age*.731);
    vec2 uv=position.xy;
    vec2 q=uv.x*width*right+uv.y*(width+min(width*17.,speed*.0071))*dir;
    float flash=(1.-smoothstep(.227,1.,age))*(.83+.17*sin(43.731*dt+a2.w));
    vec3 c=mix(vec3(1.,.271,.061),vec3(1.,.939,.73),a2.y*(1.-age*.71));
    float alpha=flash;
    if(kind<.0){
      c=vec3(.514,.614,.69);
      alpha*=.53;
    }
    vUV=uv;vTint=vec4(c,alpha*(1.-.614*uMirror));
    vec4 view=viewMatrix*vec4(p,1.);view.xy+=q;
    gl_Position=projectionMatrix*view;
  }
`;
const sprayFS=`
  varying vec4 vTint;
  varying vec2 vUV;
  void main(){
    float q=1.-smoothstep(.21,1.,dot(vUV,vUV));
    gl_FragColor=vec4(vTint.rgb,vTint.a*q);
  }
`;

export function wounds(E){
  const {T,uniform:U}=E;
  const randomRange=random(5419);
  const count=E.low?340:911,lines=E.low?74:174;
  const sparks=new Float32Array(count*12),scratches=new Float32Array(lines*8);
  const plume=clothlets(T,sparks,12,true),seams=clothlets(T,scratches,8,true);
  install(E,seams,rakeVS,rakeFS,'Cuts and ripples',19);
  install(E,plume,sprayVS,sprayFS,'Struck gold',21);
  let head=0,point=0,last=-1;
  const mark=seams.attributes.a0.data,dust=plume.attributes.a0.data;
  const scale=x=>Number.isFinite(x)?Math.min(2.33,Math.max(.0,x)):1;
  function reset(){
    head=0;point=0;last=-1;
    sparks.fill(0);scratches.fill(0);mark.needsUpdate=dust.needsUpdate=true;
  }
  function record(a,b,gain){
    const k=head*8;head=(head+1)%lines;
    scratches[k]=a.x;scratches[k+1]=a.z;scratches[k+2]=0;scratches[k+3]=U.uTime.value;
    scratches[k+4]=b.x;scratches[k+5]=b.z;scratches[k+6]=gain;scratches[k+7]=randomRange(0,19);
    mark.needsUpdate=true;
  }
  function spray(p,velocity,gain,total,water=false){
    const mag=Math.hypot(velocity?.x||0,velocity?.z||0);
    const u=mag>.0001?velocity.x/mag:0,v=mag>.0001?velocity.z/mag:0;
    const x=p.x,y=Math.max(.023,p.y||0),z=p.z;
    const w=Math.sqrt(gain);
    for(let i=0;i<total;i++){
      const k=point*12;point=(point+1)%count;
      const a=randomRange(0,tau),speed=w*randomRange(.387,water?.941:3.871);
      const spread=water?.024:.083;
      const dx=Math.sin(a),dz=Math.cos(a);
      const rise=water?randomRange(.046,.619):randomRange(.527,3.42);
      sparks[k]=x+dx*spread;sparks[k+1]=y;sparks[k+2]=z+dz*spread;
      sparks[k+3]=U.uTime.value+randomRange(.0,water?.022:.067);
      sparks[k+4]=speed*(dx+.63*u);sparks[k+5]=rise*w;sparks[k+6]=speed*(dz+.63*v);
      sparks[k+7]=water?randomRange(.091,.364):randomRange(.191,1.119);
      sparks[k+8]=randomRange(.0029,.0123)*w*(water?.681:1);
      sparks[k+9]=randomRange(.17,1);sparks[k+10]=water?-1:1;
      sparks[k+11]=randomRange(0,tau);
    }
    dust.needsUpdate=true;
  }
  function impact(p,direction,strength=1){
    const gain=scale(strength);
    if(gain<.01)return;
    if(p.y<.176)record(p,p,gain*1.73);
    spray(p,direction,gain,Math.ceil(67*gain));
  }
  function cut(a,b,strength=1){
    const gain=scale(strength);
    if(gain<.01)return;
    record(a,b,gain);
    const d=Math.hypot(b.x-a.x,b.z-a.z);
    const number=Math.floor(Math.min(21,d*31+1)*gain);
    const direction={x:b.x-a.x,z:b.z-a.z};
    const p={x:0,y:.016,z:0};
    for(let i=0;i<number;i++){
      const f=randomRange();
      p.x=a.x+f*direction.x;p.z=a.z+f*direction.z;
      spray(p,direction,gain*.769,1);
    }
  }
  function step(p,direction,pressure=1){
    const gain=scale(pressure);
    if(gain<.01)return;
    record(p,p,-gain);
    spray(p,direction,gain,Math.ceil(13*gain),true);
  }
  function update(t){
    if(t+.4<last)reset();
    last=t;
  }
  return {impact,cut,reset,step,update};
}
