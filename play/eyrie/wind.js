import {sequence,TAU,LAVA,smooth} from './relief.js';
import {sea} from './light.js';

// These vertex streams are shared by the smoke cards, ember beds and
// actual tessellated banners. All deformation runs at render time.
function stream(){
  const p=[],attrib=[],attrib2=[],indices=[];
  const vertex=(x,y,z,a,b,c,d,e,f,g,h)=>{
    p.push(x,y,z);attrib.push(a,b,c,d);attrib2.push(e,f,g,h);
    return p.length/3-1;
  };
  const quad=(x,y,z,...args)=>{
    const k=vertex(x,y,z,0,0,...args);
    vertex(x,y,z,1,0,...args);vertex(x,y,z,1,1,...args);vertex(x,y,z,0,1,...args);
    indices.push(k,k+1,k+2,k,k+2,k+3);
  };
  const geometry=T=>{
    const q=new T.BufferGeometry();
    q.setAttribute('position',new T.Float32BufferAttribute(p,3));
    q.setAttribute('ribbon',new T.Float32BufferAttribute(attrib,4));
    q.setAttribute('style',new T.Float32BufferAttribute(attrib2,4));
    q.setIndex(indices);q.computeBoundingSphere();
    return q;
  };
  return {vertex,quad,indices,geometry};
}

const input=`
  attribute vec4 ribbon,style;
  uniform float uTime;
  uniform vec3 uEye,uSun;
  varying vec2 vUV;
  varying vec4 vFlavor;
  varying vec3 vP;
`;

function cloth(E,r){
  const {T,banners,mesh,material}=E;
  const strips=stream();
  const across=E.low?4:8,down=E.low?17:31;
  for(const {x,y,z,w,length,style,yaw,seed,face} of banners){
    const flutter=r(.76,1.26)*face;
    for(let j=0;j<=down;j++)for(let i=0;i<=across;i++){
      const k=strips.vertex(x,y,z,i/across,j/down,w,length,yaw,style,seed,flutter);
      if(i&&j)strips.indices.push(k-across-2,k-across-1,k,k,k-1,k-across-2);
    }
  }
  const curtain=material(input+`
    void main(){
      vUV=ribbon.xy;vFlavor=style;
      float width=ribbon.z,len=ribbon.w;
      float c=cos(style.x),s=sin(style.x);
      float seed=6.283*style.z;
      vec3 rod=vec3(c,0.,-s),normal=vec3(s,0.,c)*sign(style.w);
      float u=vUV.x-.5;
      float f=vUV.y;
      float time=uTime*abs(style.w);
      float wind=.47+.114*sin(time*.823+seed)+.12*sin(time*1.573+.54*seed);
      vec3 air=normalize(vec3(1.,0.,.224));
      air=normalize(rod*dot(air,rod)+normal*max(.268,dot(air,normal)));
      float wave=seed+f*11.49-3.117*time;
      float crease=sin(wave+u*2.43);
      float secondary=sin(wave*1.915-u*1.7);
      float flutter=sin(f*23.13+u*3.1-time*7.2+seed);
      float twist=.85*f+.092*sin(wave+.79*u);
      vec3 axis=mix(rod,normalize(vec3(-.224,.0,1.)),twist*.369);
      vec3 p=position+axis*u*width;
      float swing=f*wind*.774*(.96+.17*crease);
      p.y-=f*len*(.922-.117*wind+.063*crease+.019*secondary+.015*flutter);
      p+=air*swing*len;
      p+=normal*f*(.126*secondary+.198*crease+.084*flutter)*width;
      p+=normal*width*.065*sin(vUV.x*13.+f*4.+time)*min(1.,f*7.);
      vP=p;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }
  `,sea+`
    varying vec2 vUV;
    varying vec4 vFlavor;
    varying vec3 vP;
    void main(){
      float edge=min(vUV.x,1.-vUV.x),v=vUV.y;
      vec4 grain=texture2D(uWeather,vUV*vec2(.311,.732)+vFlavor.z);
      float end=.98-.243*edge+.05*(grain.g-.5)-.073*abs(sin(vUV.x*8.+vFlavor.z*11.));
      if(v>end-.13*grain.b||edge<.016*grain.a||grain.g<.15&&v>.76)discard;
      vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));
      float fac=.571+.53*abs(dot(n,uSun))+.26*n.y;
      float pat=abs(fract((v-.182*edge)*6.4+.36)-.5);
      float band=1.-smoothstep(.021,.051,pat);
      float gilt=max(1.-smoothstep(.008,.022,abs(edge-.073)),.66*band);
      float feather=smoothstep(.02,.034,edge)*(1.-smoothstep(.21,.264,edge));
      vec3 dye=mix(vec3(.143,.008,.007),vec3(.588,.071,.011),grain.r+.14);
      if(vFlavor.y>1.5&&vFlavor.y<2.5)dye*=vec3(.71,1.1,2.6);
      if(vFlavor.y>2.5&&vFlavor.y<3.5)dye*=vec3(.68,.74,.94);
      float bright=max(.0,dot(normalize(vP-uEye),uSun));
      vec3 pigment=mix(dye,vec3(.831,.547,.206),gilt*(.18+.812*feather));
      pigment*=fac*(.71+.34*grain.b)*(.59+.56*shade(vP,n));
      pigment+=dye*.46*pow(bright,4.);
      gl_FragColor=vec4(drift(pigment,vP),1.);
      #include <colorspace_fragment>
    }
  `,{side:T.DoubleSide});
  const q=mesh(strips.geometry(T),curtain,'Windsocks',false);
  q.geometry.boundingSphere.radius+=29;
}

function beacons(E,r){
  const {T,mesh,material,fires}=E;
  const fire=stream(),ember=stream(),halo=stream();
  E.uniform.uBeacon.value.forEach((vector,index)=>{
    const p=fires[index];
    if(p)vector.set(p.x+.23*p.scale,p.y+1.063*p.scale,p.z,p.scale*p.scale);
  });
  for(const {x,y,z,scale,seed} of fires){
    halo.quad(x,y,z,scale,seed,0,0,0,0);
    for(let i=0;i<5;i++)fire.quad(x,y,z,scale,seed,i/5,r(.83,1.26),r(.581,1.216),r(.64,1.37));
    for(let i=0;i<(E.low?11:26);i++)ember.quad(x,y,z,scale,seed,r(),r(.2,.538),r(-1.2,1.2),r(-1.09,1.23));
  }
  const glow=material(input+`
    void main(){
      vUV=ribbon.xy;float scale=ribbon.z,seed=ribbon.w;
      float pulse=1.+.086*sin(5.12*uTime+seed*5.08)+.044*sin(8.3*uTime+seed);
      vec3 p=position+vec3(.22,.861,.064)*scale;
      vec3 delta=uEye-p;
      float d=length(delta);
      p+=delta/max(.01,d)*scale*.596;
      vec4 proj=viewMatrix*vec4(p,1.);
      proj.xy+=(vUV-.5)*13.*scale*pulse;
      vFlavor=vec4(smoothstep(.7,3.27,d)*(1.-smoothstep(96.,296.,d)),pulse,.0,.0);
      gl_Position=projectionMatrix*proj;
    }
  `,`
    varying vec2 vUV;
    varying vec4 vFlavor;
    void main(){
      vec2 p=2.*vUV-1.;
      float r=dot(p,p);
      float glow=.336*exp(-r*10.1)+.076*exp(-r*4.1);
      gl_FragColor=vec4(1.,.416,.106,glow*vFlavor.x*vFlavor.y);
    }
  `,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const firemat=material(input+`
    void main(){
      vUV=ribbon.xy;
      float seed=ribbon.w,scale=ribbon.z;
      float f=style.x,phase=f*6.283+6.*seed;
      vec3 p=position+vec3(.52*cos(phase),-.066,.532*sin(phase))*scale;
      float h=(2.14+.461*sin(uTime*4.08+phase)+.246*cos(5.69*uTime+seed*32.7))*style.w;
      float y=vUV.y;
      vec3 air=vec3(1.,0.,.218);
      vec4 proj=viewMatrix*vec4(p,1.);
      float q=sin(y*6.27-3.7*uTime+phase);
      proj.x+=(vUV.x-.5)*(1.243-y*.517)*scale*style.y;
      proj.y+=h*y*scale;
      proj.xyz+=(mat3(viewMatrix)*air)*scale*(y*y*.961+y*.418*q);
      vFlavor=vec4(phase,style.z,style.y,1.-smoothstep(126.,368.,length(p-uEye)));
      gl_Position=projectionMatrix*proj;
    }
  `,`
    varying vec2 vUV;
    varying vec4 vFlavor;
    uniform sampler2D uWeather;
    uniform float uTime;
    void main(){
      float y=vUV.y,x=vUV.x-.5;
      float t=uTime*vFlavor.y;
      vec2 flow=vec2(.09*x+.014*t,-.21*t+y*.246)+vFlavor.x*.422;
      vec4 f=texture2D(uWeather,flow);
      float dist=abs(2.*x+.47*(f.g-.5));
      float mass=1.088-dist-y*(.921+.56*f.r)+.78*(f.g-.45)+.26*(f.b-.45);
      float a=smoothstep(.031,.531,mass)*(1.-smoothstep(.568,1.,y))*(1.-smoothstep(.676,1.,2.*abs(x)));
      vec3 c=mix(vec3(.76,.087,.005),vec3(1.,.54,.093),smoothstep(.03,.834,mass));
      c+=vec3(.89,.386,.22)*smoothstep(.31,.816,mass);
      gl_FragColor=vec4(c,a*vFlavor.w*.731);
    }
  `,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  const points=material(input+`
    void main(){
      vUV=ribbon.xy;
      float phase=fract(style.x+uTime*style.y);
      float scale=ribbon.z;
      vec3 p=position+vec3(style.z*.712,phase*5.61,style.w*.618)*scale;
      p.x+=scale*(phase*phase*4.174+sin(phase*8.61+style.x*14.)*.338);
      p.z+=scale*phase*(.812+style.w*.51);
      float d=distance(uEye,p);
      float gain=.71+.23*sin(phase*22.+style.w*7.);
      vFlavor=vec4(smoothstep(.01,.17,phase)*(1.-smoothstep(.498,1.,phase))*gain,1.-smoothstep(81.,216.,d),0.,0.);
      vec4 proj=viewMatrix*vec4(p,1.);
      proj.xy+=(vUV-.5)*vec2(.051,.112)*max(scale,d*.022);
      gl_Position=projectionMatrix*proj;
    }
  `,`
    varying vec2 vUV;
    varying vec4 vFlavor;
    void main(){
      float d=length(2.*vUV-1.);
      gl_FragColor=vec4(1.,.653,.17,(1.-smoothstep(.094,1.,d))*vFlavor.x*vFlavor.y);
    }
  `,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  mesh(fire.geometry(T),firemat,'Brazier flames',false).renderOrder=24;
  mesh(halo.geometry(T),glow,'Aureoles',false).renderOrder=25;
  mesh(ember.geometry(T),points,'Sparks',false).renderOrder=26;
}

function draught(E,r){
  const {T,mesh,material,fires}=E;
  const banks=stream();
  const card=(x,y,z,width,height,gain,kind=0)=>banks.quad(x,y,z,width,height,r(),gain,r(-1,1),kind);
  for(const p of fires)card(p.x+1.122*p.scale,p.y+2.171*p.scale,p.z,8*p.scale,6.12*p.scale,.263,2);
  for(let i=0;i<62;i++){
    const a=r(0,TAU),d=r(44,58);
    card(Math.cos(a)*d,r(-.17,2.6),Math.sin(a)*d,r(21,47),r(3.1,8.8),r(.11,.289),3);
  }
  for(let i=0;i<(E.low?154:314);i++){
    const x=r(-373,373),z=r(-376,376),d=Math.hypot(x,z);
    if(d<57)continue;
    const h=E.land.bedAt(x,z);
    if(h<LAVA+5){
      const width=r(28,78);
      card(x,LAVA+r(6,18),z,width,width*r(.34,.73),r(.138,.524),1);
    }else if(h<23){
      card(x,r(-3,16),z,r(39,118),r(12,28),r(.17,.422));
    }else{
      card(x,h+r(-13,3),z,r(96,172),r(21,44),r(.19,.438));
    }
  }
  for(let i=0;i<107;i++){
    const a=r(0,TAU),d=r(327,547);
    card(Math.cos(a)*d,r(4,59),Math.sin(a)*d,r(154,361),r(22,71),r(.334,.738));
  }
  const fog=material(input+`
    void main(){
      float width=ribbon.z,height=ribbon.w;
      float seed=style.x;
      float kind=style.w;
      vec3 p=position;
      float t=fract(seed+uTime*(kind>1.5&&kind<2.5?.173:.011));
      float amt=style.y;
      if(kind>1.5&&kind<2.5){
        p.x+=3.61*t;
        p.y+=3.55*t;
        width*=1.+.632*t;
        amt*=smoothstep(.0,.26,t)*(1.-smoothstep(.45,1.,t));
      }else{
        p.x+=width*.157*sin(uTime*.171+seed*6.28);
        p.z+=height*.059*cos(uTime*.11+seed*3.14);
        p.y+=height*.07*sin(uTime*.14+seed*9.3);
      }
      vec3 dir=p-uEye;
      float d=length(dir);
      float close=smoothstep(height*.489,height*1.621,d);
      float above=1.-smoothstep(.54,.918,abs(dir.y)/max(d,.01));
      vec4 proj=viewMatrix*vec4(p,1.);
      vec2 uv=ribbon.xy-.5;
      proj.xy+=uv*vec2(width,height);
      proj.y+=uv.x*height*style.z*.27;
      float sun=pow(max(.0,dot(normalize(dir),uSun)),3.);
      vFlavor=vec4(amt*above*close,kind,seed,sun);
      vUV=vec2(style.z>.0?1.-ribbon.x:ribbon.x,ribbon.y);
      vP=p;
      gl_Position=projectionMatrix*proj;
    }
  `,`
    varying vec2 vUV;
    varying vec4 vFlavor;
    varying vec3 vP;
    uniform sampler2D uWeather,uMist;
    uniform float uTime;
    void main(){
      float gain=vFlavor.x;
      if(gain<.002)discard;
      float kind=vFlavor.y,seed=vFlavor.z;
      vec2 shift=texture2D(uWeather,vUV*.11+vec2(-uTime*.008,seed)).rg-.5;
      vec2 uv=vUV+.114*shift;
      float d=texture2D(uMist,uv).r;
      float b=texture2D(uMist,vec2(1.-vUV.x,vUV.y)-shift*.067).r;
      float alpha=(sqrt(d)*.67+sqrt(b)*.461)*gain;
      float border=1.-smoothstep(.413,.498,max(abs(vUV.x-.5),abs(vUV.y-.5)));
      vec3 c=mix(vec3(.306,.415,.571),vec3(.867,.777,.652),.271+vFlavor.w*.728);
      if(kind>.5&&kind<1.5)c=mix(c,vec3(.61,.269,.168),.837-.719*vUV.y);
      if(kind>1.5&&kind<2.5)c=vec3(.22,.187,.164);
      if(kind>2.5)c*=.691;
      gl_FragColor=vec4(c,alpha*border);
      #include <colorspace_fragment>
    }
  `,{transparent:true,depthWrite:false});
  const q=mesh(banks.geometry(T),fog,'Spindrift',false);
  q.geometry.boundingSphere.radius+=171;
  q.renderOrder=18;
}

export function wind(E){
  const r=sequence(8531);
  cloth(E,r);
  beacons(E,r);
  draught(E,r);
}
