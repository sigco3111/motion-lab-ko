// Meridian. All locations, including those in the history buffer, are in
// metres in world space. The caller owns the weapon and its animation clock.
import {clothlets} from './breath.js';
import {random,tau,ease,lerp,sat} from './masonry.js';

const sweepVS=`
  attribute vec4 sweep;
  varying vec4 v;
  varying vec3 p;
  void main(){
    p=position;v=sweep;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;
const sweepFS=`
  uniform sampler2D uDust;
  varying vec4 v;
  varying vec3 p;
  void main(){
    if(p.y<.002)discard;
    float fromTip=1.-v.x;
    float speed=v.z;
    float age=v.y/(.058+.068*speed);
    float fade=pow(max(.0,1.-age),1.67)*speed;
    vec4 wind=texture2D(uDust,vec2(v.w*.053,fromTip*.37));
    float w=fromTip+.010*(wind.g-.5)*age;
    float filament=exp2(-abs(w-.004)*139.)+.38*exp2(-abs(w-.055)*201.);
    float flare=exp2(-4.3*fromTip);
    float waviness=.47+.33*wind.g+.37*wind.b;
    float veil=pow(v.x,1.82)*(.048+.132*wind.g);
    float split=smoothstep(.24,.694,wind.r+.49*(wind.b-.5));
    float light=.75*filament*waviness+.138*flare+.19*veil+.061*split*flare;
    float glints=pow(max(.0,sin(fromTip*257.+wind.g*3.1)),17.)*flare;
    vec3 gold=vec3(1.,.619,.231)*(light+.107*glints*split);
    vec3 pearl=vec3(1.,.947,.824)*(.21*filament+.57*veil);
    gl_FragColor=vec4(gold+pearl,fade);
  }
`;
const glintVS=`
  attribute vec3 axis;
  attribute vec4 span;
  varying vec4 v;
  void main(){
    vec4 q=viewMatrix*vec4(position,1.);
    vec2 u=(mat3(viewMatrix)*axis).xy;
    vec2 d=vec2(-u.y,u.x)/max(.001,length(u));
    q.xy+=d*span.x*span.w;
    q.z+=.0027;
    v=vec4(span.xyz,position.y);
    gl_Position=projectionMatrix*q;
  }
`;
const glintFS=`
  uniform float uNow;
  varying vec4 v;
  void main(){
    if(v.w<.001)discard;
    float d=abs(v.x),u=v.y;
    float sparkle=.56+.44*sin(32.*u-11.*uNow+1.7*sin(uNow*4.1));
    float chase=exp2(-115.*pow(abs(u-.63-.27*sin(uNow*3.517)),2.));
    float glint=(.51+.41*chase+.22*sparkle);
    glint*=smoothstep(.0,.1,u)*smoothstep(.0,.047,1.-u);
    vec3 core=vec3(1.,.907,.671)*exp2(-147.*d*d);
    vec3 rim=vec3(1.,.533,.148)*.23*exp2(-6.*d*d);
    gl_FragColor=vec4(core+rim,glint*v.z);
  }
`;

// Half-width at the measured cutting edge, from Meridian's authored socket.
const outline=[
  [.233,.057],[.292,.060],[.376,.0583],[.465,.0514],
  [.613,.0502],[.828,.048],[1.104,.0442],[1.25,.0418],
  [1.338,.0396],[1.395,.0352],[1.46,.0234],[1.52,.0095],[1.56,0]
];

function tracks(E){
  const {T,add}=E;
  const rows=176,columns=outline.length;
  const sheet=new T.BufferGeometry(),wire=new T.BufferGeometry();
  function attr(geo,key,n,size){
    const a=new T.BufferAttribute(new Float32Array(n*size),size).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(key,a);return a;
  }
  const points=attr(sheet,'position',rows*columns,3),sweep=attr(sheet,'sweep',rows*columns,4);
  const edge=attr(wire,'position',columns*2,3),axis=attr(wire,'axis',columns*2,3),span=attr(wire,'span',columns*2,4);
  function grid(geo,h,w){
    const idx=[];
    for(let i=1;i<h;i++)for(let j=1;j<w;j++){
      const k=i*w+j;
      idx.push(k-w-1,k-1,k,k-w-1,k,k-w);
    }
    geo.setIndex(idx);
  }
  grid(sheet,rows,columns);grid(wire,columns,2);
  const veil=add('Swept cutting edge',sheet,sweepVS,sweepFS,23);
  const glint=add('Honed gold',wire,glintVS,glintFS,24);
  const h=new T.Vector3(),a=new T.Vector3(),e=new T.Vector3(),q=new T.Vector3();
  // Non-uniform cubic interpolation. Renormalize the transported blade
  // after every sample to prevent arcs cutting across a fast turn.
  function spline(v,k,p,b,c,d,u){
    const f=u*(1-u),dt=c.t-b.t;
    const before=f*(1-u)*dt/(c.t-p.t),after=f*u*dt/(d.t-b.t);
    const basis=u*u*(3-2*u);
    v.copy(b[k]).multiplyScalar(1-basis+after).addScaledVector(c[k],basis+before);
    v.addScaledVector(p[k],-before).addScaledVector(d[k],-after);
  }
  function draw(history,t,hot){
    const n=history.length-1,b=history[n];
    let arc=0,rowsUsed=0,positive=false;
    const section=(age,power,dist,len,live)=>{
      for(let i=0;i<columns;i++){
        const [y,x]=outline[i],u=(y-.233)/1.327;
        q.copy(h).addScaledVector(a,y*len/1.56).addScaledVector(e,x*len/1.56);
        const j=rowsUsed*columns+i;
        points.setXYZ(j,q.x,q.y,q.z);
        sweep.setXYZW(j,u,age,power,dist);
        if(live)for(let k=0;k<2;k++){
          const id=i*2+k,flame=power+.36*hot*ease(.41,.95,u);
          axis.setXYZ(id,a.x,a.y,a.z);edge.setXYZ(id,q.x,q.y,q.z);
          span.setXYZW(id,k*2-1,u,.147+.933*flame,.016+.025*flame);
        }
      }
      ++rowsUsed;positive ||= power>.006;
    };
    h.copy(b.h);a.copy(b.a);e.copy(b.e);section(0,b.power,b.dist,b.len,true);
    for(let j=n;j>0;j--){
      const p=history[j-2]||history[j-1],b=history[j-1],c=history[j],d=history[j+1]||c;
      if(t-c.t>.129||rowsUsed>=rows||arc>3.68)break;
      arc+=c.dist-b.dist;
      const samples=Math.min(rows-rowsUsed,Math.max(1,Math.ceil((c.dist-b.dist)/.102)));
      for(let i=1;i<=samples;i++){
        const u=1-i/samples;
        spline(h,'h',p,b,c,d,u);
        spline(a,'a',p,b,c,d,u);a.normalize();
        spline(e,'e',p,b,c,d,u);e.addScaledVector(a,-a.dot(e)).normalize();
        const dist=lerp(b.dist,c.dist,u);
        const taper=1.-ease(2.39,3.62,history[n].dist-dist);
        section(t-lerp(b.t,c.t,u),lerp(b.power,c.power,u)*taper,dist,lerp(b.len,c.len,u),false);
      }
    }
    sheet.setDrawRange(0,6*(columns-1)*(rowsUsed-1));
    veil.visible=positive&&rowsUsed>1;
    if(veil.visible)points.needsUpdate=sweep.needsUpdate=true;
    glint.visible=true;
    edge.needsUpdate=axis.needsUpdate=span.needsUpdate=true;
  }
  return {draw,reset(){veil.visible=glint.visible=false}};
}

const dustVS=`
  attribute vec4 a0,a1,a2;
  uniform float uNow;
  varying vec2 uvP;
  varying vec4 life;
  varying float ground;
  void main(){
    float t=uNow-a0.w;
    if(a1.w<=.0||t<.0||t>a1.w){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    float u=t/a1.w;
    vec2 q=position.xy;
    vec3 p=a0.xyz+a1.xyz*(1.-exp(-t*2.37))*.422;
    p.y*=1.-.81*u*u;
    float radius=a2.x*(1.-exp(-.17-4.6*u));
    float turn=a2.y+t*a2.z;
    uvP=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*q;
    life=vec4(u,t,a2.y,a2.w);
    vec4 view=viewMatrix*vec4(p,1.);
    ground=p.y+dot(viewMatrix[1].xy,q*radius);
    view.xy+=q*radius;
    gl_Position=projectionMatrix*view;
  }
`;
const dustFS=`
  uniform sampler2D uDust;
  varying vec2 uvP;
  varying vec4 life;
  varying float ground;
  void main(){
    float t=life.x;
    vec2 r=uvP*.081+vec2(life.z,.0031*life.y);
    vec3 n=texture2D(uDust,r).rgb;
    vec3 p=texture2D(uDust,r*3.3+vec2(-.017,life.y*.0071)).rgb;
    float cloud=.31*n.r+.23*p.r+.28*n.g+.117*p.g+.063*n.b;
    float d=length(uvP)+.49-1.03*cloud;
    float alpha=(1.-smoothstep(.1,.961,d))*smoothstep(.317,.64,cloud);
    float rise=smoothstep(.0,.068,t);
    float hot=exp2(-8.41*life.y);
    vec3 cool=mix(vec3(.344,.314,.281),vec3(.869,.837,.786),cloud);
    vec3 c=mix(cool,vec3(1.,.631,.249),hot);
    gl_FragColor=vec4(c,life.w*rise*alpha*(1.-t)*(1.-t)*smoothstep(.0,.048,ground));
  }
`;
const sparksVS=`
  attribute vec4 a0,a1,a2;
  uniform float uNow;
  varying vec2 uvP;
  varying vec4 v;
  varying float kind,ground;
  void main(){
    float t=uNow-a0.w;
    if(a1.w<=.0||t<.0||t>a1.w){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    float u=t/a1.w;
    vec3 p=a0.xyz,velocity=a1.xyz;
    kind=a2.z;
    bool firefly=kind<.0;
    float flash=.78+.22*sin(57.13*t+a2.w);
    if(firefly){
      p+=velocity*(1.-exp(-t*6.71))*.149;
      p.x+=.104*t*sin(t*19.+a2.w);
      p.y+=.047*sin(t*13.61+a2.w)*t-.28*t*t;
      velocity*=exp(-t*12.);
      flash=.61+.39*cos(t*41.+a2.w);
    }else{
      float y=velocity.y;
      float impact=(y+sqrt(max(.0,y*y+19.62*p.y)))/9.81;
      if(t>impact){
        p+=velocity*impact;p.y=.008;
        velocity.y=(9.81*impact-y)*.261;
        velocity.xz*=.47;t-=impact;
      }
      p+=velocity*t;p.y-=4.905*t*t;velocity.y-=9.81*t;
    }
    if(p.y<.0){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    vec2 d=(mat3(viewMatrix)*velocity).xy;
    float speed=length(d);
    d=speed>.0001?d/speed:vec2(1.,.0);
    vec2 q=position.xy;
    vec2 side=vec2(-d.y,d.x);
    float r=a2.x*(1.-.513*u);
    vec2 shrink=vec2(r,r+min(r*11.,speed*.0074));
    vec3 color=mix(vec3(1.,.271,.023),vec3(1.,.963,.73),a2.y*(1.-u*.84));
    if(kind>1.5)color=vec3(.611,.761,.938);
    if(kind>2.5)color=vec3(1.,.617,.199);
    v=vec4(color,(1.-smoothstep(.09,1.,u))*flash);
    uvP=q;
    vec4 view=viewMatrix*vec4(p,1.);
    vec2 offset=q.x*side*shrink.x+q.y*d*shrink.y;
    ground=p.y+dot(viewMatrix[1].xy,offset);
    view.xy+=offset;
    gl_Position=projectionMatrix*view;
  }
`;
const sparksFS=`
  varying vec2 uvP;
  varying vec4 v;
  varying float kind,ground;
  void main(){
    float d=dot(uvP,uvP);
    float core=exp2(-12.1*d)+.14*exp2(-3.9*d);
    float opacity=kind>1.5?.579:1.22;
    if(kind>2.5)core=(.413*exp2(-5.*d)+exp2(-77.*d))*smoothstep(.0,.069,ground);
    gl_FragColor=vec4(v.rgb,core*v.a*opacity);
  }
`;
function pool(E,name,n,vs,fs,order,additive=true){
  const a=new Float32Array(n*12);
  const geometry=clothlets(E.T,a,12,true);
  const mesh=E.add(name,geometry,vs,fs,order,additive);
  const buffer=geometry.attributes.a0.data;
  let end=-Infinity,index=0;
  function put(x,y,z,t,dx,dy,dz,life,r,u,k,phase){
    a[index++]=x;a[index++]=y;a[index++]=z;a[index++]=t;
    a[index++]=dx;a[index++]=dy;a[index++]=dz;a[index++]=life;
    a[index++]=r;a[index++]=u;a[index++]=k;a[index++]=phase;
    if(index===a.length)index=0;
    end=Math.max(end,t+life);
    buffer.needsUpdate=true;
  }
  return {put,update(t){mesh.visible=t<end},reset(){index=0;end=-Infinity;a.fill(0);mesh.visible=false}};
}
function spray(E){
  const low=E.low;
  const clouds=pool(E,'Chalk and pumice',low?23:51,dustVS,dustFS,20,false);
  const flares=pool(E,'Gilded spray',low?280:719,sparksVS,sparksFS,25);
  let rand=random(1019),carry=0;
  function flicks(b,c){
    // Emit by travelled arc length, so slow motion never doubles the density.
    const arc=c.dist-b.dist;
    carry+=arc*(low?6.71:15.8)*.5*(b.power+c.power);
    while(carry>=1){
      carry-=1;
      const u=rand(),k=rand()<.31?rand(.613,.924):rand(.933,1);
      const ax=lerp(b.a.x,c.a.x,u),ay=lerp(b.a.y,c.a.y,u),az=lerp(b.a.z,c.a.z,u);
      const d=k*lerp(b.len,c.len,u)/Math.max(.0001,Math.hypot(ax,ay,az));
      const x=lerp(b.h.x,c.h.x,u)+d*ax;
      const y=lerp(b.h.y,c.h.y,u)+d*ay;
      const z=lerp(b.h.z,c.h.z,u)+d*az;
      if(y<.025)continue;
      const t=lerp(b.t,c.t,u),m=rand(.014,.057)/(c.t-b.t);
      const dx=(c.tip.x-b.tip.x)*m+rand(-.61,.61);
      const dy=(c.tip.y-b.tip.y)*m+rand(.051,.819);
      const dz=(c.tip.z-b.tip.z)*m+rand(-.61,.61);
      flares.put(x,y,z,t,dx,dy,dz,rand(.143,.61),rand(.004,.015),rand(.47,.99),-1,rand(0,tau));
    }
  }
  function scrape(p,t,dx,dz,gain){
    for(let j=0;j<(low?2:4);j++){
      const along=rand(-3.661,1.19),across=rand(-1.251,1.251);
      const vx=dx*along-dz*across,vz=dz*along+dx*across;
      flares.put(p.x,.013,p.z,t,vx,rand(.219,2.371),vz,rand(.087,.519),
        rand(.0047,.0123)*(.67+.33*gain),rand(.57,1),j===2?2:1,rand(0,tau));
    }
  }
  function burst(p,head,t,pull=false,heel=false){
    const total=(low?133:319)*(pull?.41:heel?.57:.43);
    const r=random(pull?1118:heel?7181:195);
    const sign=pull?-1:1;
    for(let i=0;i<total;i++){
      const angle=r(0,tau),dx=Math.sin(angle),dz=Math.cos(angle);
      const water=r()<.27;
      const w=r(.117,1),zBias=sign*r(.0,.393);
      const speed=(water?2.21:6.421)*(pull?.61:1)*w;
      const up=pull?r(.773,3.273):water?r(.47,1.747):r(.39,4.74)*(1.13-.384*w);
      const dis=r(.0,pull?.151:.077);
      flares.put(p.x+dx*dis,.018,p.z+dz*dis,t+r(.0,.061),
        speed*(dx+zBias*head.x),up,speed*(dz+zBias*head.z),
        water?r(.083,.413):r(.117,.887),r(.0037,.0146),r(.19,1.),water?2:1,r(0,tau));
    }
    const n=low?(pull?6:heel?10:7):(pull?14:heel?21:16);
    for(let i=0;i<n;i++){
      const angle=r(0,tau),dx=Math.sin(angle),dz=Math.cos(angle);
      const vel=r(.17,pull?2.11:4.27);
      clouds.put(p.x+dx*.1,.034,p.z+dz*.1,t+r(.0,.088),dx*vel,r(.14,1.36),dz*vel,
        r(.76,2.23),r(.146,.46)*(pull?.73:1),r(0,tau),r(-2.11,2.11),r(.39,.83));
    }
    flares.put(p.x,.063,p.z,t,0,.2,0,.159,pull?.38:heel?.81:.617,1,3,1);
    if(heel){
      for(let i=0;i<(low?9:21);i++){
        const u=r(.0,.53);
        const x=p.x+u*head.x+r(-.081,.081),z=p.z+u*head.z+r(-.07,.07);
        flares.put(x,.039,z,t+r(.18,1.1),r(-.31,.31),r(.37,1.63),r(-.31,.31),
          r(.121,.412),r(.004,.011),r(.191,.697),1,r(0,tau));
      }
    }
  }
  return {flicks,burst,scrape,update(t){clouds.update(t);flares.update(t)},reset(){
    clouds.reset();flares.reset();rand=random(1019);carry=0;
  }};
}

const scrapeVS=`
  attribute vec4 a0,a1;
  uniform float uNow,uMirror;
  varying vec4 v;
  varying vec2 q;
  void main(){
    if(a1.w<=.0||uMirror>.5||uNow-a1.y>3.1){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    vec2 d=a0.zw-a0.xy;
    float u=.5+.5*position.x;
    vec2 n=normalize(vec2(d.y,-d.x));
    q=mix(a0.xy,a0.zw,u)+n*.074*position.y;
    v=vec4(position.y,uNow-mix(a1.x,a1.y,u),mix(a1.z,a1.w,u),u);
    gl_Position=projectionMatrix*viewMatrix*vec4(q.x,.0037,q.y,1.);
  }
`;
const scrapeFS=`
  uniform sampler2D uDust;
  varying vec4 v;
  varying vec2 q;
  void main(){
    vec4 noise=texture2D(uDust,q*1.183);
    float d=abs(v.x+.106*(noise.g-.5));
    float heat=exp2(-5.713*v.y);
    float line=1.-smoothstep(.019,.187+.13*noise.r,d);
    float halo=exp2(-8.*d*d);
    vec3 charred=vec3(.104,.047,.019)+noise.b*.107;
    vec3 ember=vec3(1.,.57,.129)*(1.487*line+.432*halo);
    vec3 c=charred+ember*heat+vec3(.91,.8,.56)*line*exp2(-9.61*v.y);
    float mark=(1.-smoothstep(1.29,3.,v.y))*v.z;
    gl_FragColor=vec4(c,min(1.,line+.53*halo*heat)*mark);
  }
`;
function skims(E,air){
  const max=97,lines=new Float32Array(8*max),g=clothlets(E.T,lines,8,true);
  const mark=E.add('Eclipse | wet scrape',g,scrapeVS,scrapeFS,19,false);
  let head=0,last=-Infinity,carry=0;
  const a=new E.T.Vector3(),b=a.clone(),p=a.clone();
  function draw(old,current){
    // Limit the stroke to the narrow band of wet stone the point grazes.
    const gap=.0145;
    if(Math.min(old.tip.y,current.tip.y)>gap)return false;
    const delta=current.tip.y-old.tip.y;
    const u=old.tip.y>gap?sat((gap-old.tip.y)/delta):0;
    const w=current.tip.y>gap?sat((gap-old.tip.y)/delta):1;
    a.lerpVectors(old.tip,current.tip,u);b.lerpVectors(old.tip,current.tip,w);
    const d=Math.hypot(b.x-a.x,b.z-a.z);
    if(d<.0001||d>1.4||d/(current.t-old.t)<.17)return false;
    const start=lerp(old.t,current.t,u),end=lerp(old.t,current.t,w);
    const s=.13+.87*sat(1.-a.y/gap),t=.13+.87*sat(1.-b.y/gap);
    lines.set([a.x,a.z,b.x,b.z,start,end,s,t],8*head);
    g.attributes.a0.data.needsUpdate=true;
    head=(head+1)%max;last=end;
    const dx=(b.x-a.x)/d,dz=(b.z-a.z)/d;
    for(;carry<d;carry+=.0241){
      const k=carry/d;
      p.lerpVectors(a,b,k);
      air.scrape(p,lerp(start,end,k),dx,dz,lerp(s,t,k));
    }
    carry-=d;
    return true;
  }
  return {draw,update(t){mark.visible=t-last<3.1},reset(){
    head=carry=0;last=-Infinity;mark.visible=false;lines.fill(0);
  }};
}

const faultVS=`
  attribute vec4 seam;
  varying vec4 v;
  varying vec3 p;
  void main(){
    vec4 world=modelMatrix*vec4(position,1.);
    p=world.xyz;v=seam;
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;
const faultFS=`
  varying vec4 v;
  varying vec3 p;
  uniform sampler2D uDust;
  uniform float uMirror,uAge,uPull;
  void main(){
    if(uMirror>.5)discard;
    vec4 grit=texture2D(uDust,p.xz*.927);
    vec4 stone=texture2D(uDust,p.xz*.412);
    float age=uAge-v.z*.058;
    float x=abs(v.x+.173*(grit.g-.5)+.127*(stone.b-.5));
    float rough=.237+.357*grit.g+.156*stone.b;
    float depth=1.-smoothstep(.011,rough,x);
    float white=exp2(-12.*max(.0,age));
    float hot=exp2(-2.83*max(.0,age))+.459*exp2(-5.61*uPull);
    float glow=hot*(.18+.923*grit.r+.43*grit.g)*v.y;
    float mark=(1.-smoothstep(4.17,5.69,age))*smoothstep(-.017,.011,age);
    float lip=smoothstep(.027,.093,x)*(1.-smoothstep(.093,rough,x));
    vec3 burned=vec3(.043,.036,.026)+vec3(.317,.281,.252)*lip*grit.g;
    vec3 ember=vec3(.913,.339,.053)*(.132*glow+2.57*depth*depth*glow);
    vec3 c=burned+ember+vec3(1.,.798,.491)*depth*white;
    float footprint=fwidth(v.x);
    float cover=(1.-smoothstep(rough*.56,1.+min(1.7,footprint*.4),x))/(1.+.417*footprint);
    gl_FragColor=vec4(c,cover*mark*min(1.,.83+.26*v.y));
  }
`;
function fissure(E){
  const {T}=E,pos=[],meta=[],idx=[];
  const rand=random(37);
  function fork(x,z,theta,dist,width,kind,delay=0){
    const steps=kind===2?13:Math.max(4,Math.ceil(dist/.057));
    let previous=-1;
    for(let j=0;j<=steps;j++){
      const u=j/steps;
      const thetaJ=theta+rand(-.31,.31);
      if(j){
        const turn=kind===2?rand(-.172,.172):rand(-.737,.737);
        x+=dist/steps*Math.sin(theta+turn);
        z+=dist/steps*Math.cos(theta+turn);
      }
      const profile=kind===2?.049+1.34*ease(.0,.17,u)*(1.-ease(.81,1.,u)):1.22-1.193*u;
      const w=width*rand(.73,1.279)*profile;
      const dx=w*Math.cos(thetaJ),dz=-w*Math.sin(thetaJ);
      const id=pos.length/3;
      pos.push(x-dx,.0031,z-dz,x+dx,.0031,z+dz);
      const power=kind===2?1.041:kind===1?.855:.644;
      const lag=delay+u*dist;
      meta.push(-1,power,lag,j,1,power,lag,j);
      if(j)idx.push(previous,previous+1,id,previous+1,id+1,id);
      previous=id;
      if(kind===1&&j>1&&j<steps-2&&rand()<.24){
        const dir=theta+(rand()<.5?-1:1)*rand(.41,1.17);
        fork(x,z,dir,rand(.107,.381),width*.419,0,lag);
      }
    }
  }
  for(let i=0;i<11;i++){
    const theta=tau*i/11+rand(-.186,.213);
    const z=i%2===0?rand(.013,.534):rand(-.041,.055);
    fork(0,z,theta,rand(.35,1.191),rand(.021,.051),1,z*.33);
  }
  fork(0,-.12,0,.817,.137,2);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('seam',new T.Float32BufferAttribute(meta,4));
  g.setIndex(idx);
  const mesh=E.add('The fracture',g,faultVS,faultFS,18,false);
  function update(crater,age){
    mesh.visible=!!crater&&age<5.81;
    if(!mesh.visible)return;
    const {root,dir,length}=crater;
    mesh.position.copy(root);mesh.rotation.y=Math.atan2(dir.x,dir.z);
    mesh.scale.z=Math.min(1.88,Math.max(.47,length/.639));
  }
  return {update,reset(){mesh.visible=false}};
}

const contactVS=`
  attribute vec4 a0;
  varying vec3 v;
  void main(){
    v=vec3(position.xy,a0.w);
    vec2 p=a0.xy+position.xy*a0.z;
    gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.0041,p.y,1.);
  }
`;
const contactFS=`
  varying vec3 v;
  uniform float uMirror;
  void main(){
    if(uMirror>.5)discard;
    gl_FragColor=vec4(.028,.019,.013,v.z*exp2(-3.71*dot(v.xy,v.xy)));
  }
`;
const stoneVS=`
  varying vec3 vP,vLocal,vTint;
  void main(){
    vec3 p=position;
    vec4 world=instanceMatrix*vec4(p,1.);
    vP=world.xyz;
    vLocal=p;
    vTint=instanceColor;
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;
const stoneFS=`
  uniform float uAge,uPull,uNow;
  uniform vec3 uSun;
  uniform sampler2D uPall,uDust;
  varying vec3 vP,vLocal,vTint;
  void main(){
    vec3 eye=normalize(cameraPosition-vP);
    vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));
    vec2 q=vLocal.xz+vLocal.y*vec2(-.713,.491)+vTint.gb*5.71;
    vec4 grain=texture2D(uDust,q*.21);
    vec3 chunk=texture2D(uPall,q*.078).rgb;
    vec3 dirt=texture2D(uPall,q*.284+vec2(.217,.12)).rgb;
    n=normalize(n+.232*(grain.rgb-.5));
    float lit=max(.0,dot(n,uSun));
    float sun=pow(max(.0,dot(uSun,reflect(-eye,n))),27.);
    float sky=.28+.71*max(.0,n.y);
    float fresnel=pow(1.-max(.0,dot(n,eye)),3.);
    float ao=.19+.81*smoothstep(-.004,.039,vP.y);
    float wet=smoothstep(.28,.69,grain.r+.317*grain.g);
    vec3 granite=(chunk*.57+dirt*.43)*vec3(.456,.511,.607);
    granite*=vTint.r*(1.42+3.7*grain.b)*(.51+1.01*grain.r);
    float quartz=smoothstep(.449,.7,grain.g)*smoothstep(.26,.74,grain.r);
    vec3 gold=vec3(.174,.081,.022)*smoothstep(.74,.81,vTint.b)*quartz;
    vec3 c=(granite+gold)*(vec3(.34,.416,.53)*sky+vec3(1.47,1.,.61)*lit);
    c+=vec3(1.,.859,.636)*sun*(.31+.53*wet);
    c+=vec3(.536,.649,.793)*fresnel*sky*(.17+.284*wet);
    c*=ao;
    float heat=exp2(-6.1*uAge)+.471*exp2(-8.61*uPull);
    float shine=(.414+grain.r)*max(.0,1.-n.y)*(.47+.47*vTint.g);
    c+=vec3(1.,.27,.046)*shine*heat;
    c+=vec3(1.,.349,.017)*quartz*exp2(-1.97*uAge-12.*vP.y)*.731;
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`;
function rubble(E){
  const {T}=E;
  const vertex=[];
  const broken=[
    [-.91,.23,.39],[-.49,.73,1.], [.68,.57,.623],
    [.916,.51,-.01],[.53,.39,-.689],[-.623,.377,-1.1]
  ];
  const r=random(2271),edge=[];
  for(let i=0;i<broken.length;i++){
    const [x,y,z]=broken[i],[u,v,w]=broken[(i+1)%broken.length];
    edge.push([x,y,z],[.47*(x+u)+r(-.19,.06),.5*(y+v)+r(-.11,.11),.49*(z+w)+r(-.13,.18)]);
  }
  // Five rings give the fragments a polished top lip and a much rougher
  // split edge. The undisturbed cap has a small bias along the grain.
  const profiles=[
    [.831,0,.043,0],[.971,-.086,.067,.003],[1.,-.271,.126,.0],[.931,-.477,.197,.061],[.773,-.631,.09,.104]
  ].map(([size,height,jitter,drift],j)=>edge.map(([x,y,z])=>[
    size*x+drift+r(-jitter,jitter),j<3?y*.61+height+r(-.041,.031):height+r(-.061,.041),
    size*z-.471*drift+r(-jitter,jitter)
  ]));
  const flat=profiles[0],bottom=profiles.at(-1);
  function face(a,b,c){vertex.push(...a,...b,...c)}
  for(let i=0;i<flat.length;i++){
    const j=(i+1)%flat.length;
    face([0,.447,.06],flat[i],flat[j]);
    face([0,-.73,0],bottom[j],bottom[i]);
    for(let k=1;k<profiles.length;k++){
      const a=profiles[k-1],b=profiles[k];
      face(b[i],b[j],a[i]);
      face(b[j],a[j],a[i]);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertex,3));
  geometry.computeVertexNormals();
  const mat=new T.ShaderMaterial({vertexShader:stoneVS,fragmentShader:stoneFS,uniforms:E.uniforms});
  const rng=random(13717),slabs=18,burn=E.low?53:134,cap=E.low?81:197;
  const chips=new T.InstancedMesh(geometry,mat,cap);
  chips.name='Broken slate';chips.frustumCulled=false;chips.castShadow=true;
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  E.group.add(chips);
  const ao=new Float32Array(cap*4),contact=clothlets(T,ao,4,true);
  const shadows=E.add('Stone contact',contact,contactVS,contactFS,19,false);
  const item=new T.Object3D(),color=new T.Color();
  const fragments=[];
  for(let i=0;i<cap;i++){
    const bank=i<slabs,pull=i>=burn;
    const k=bank?rng(.031,.073):.005+.039*rng()**4;
    const a=rng(0,tau),out=rng(.183,pull?1.841:3.73)*(1.-k*7.6);
    const x=bank?(i%2?-1:1)*rng(.047,.086):rng(-.064,.064);
    const z=bank?(i>>1)/8:rng(.03,pull?.215:.91);
    const tilt=bank?-Math.sign(x)*rng(.149,.69):rng(-.57,.58);
    const speed=bank?rng(.136,.393):rng(.139,pull?3.517:3.23)*(1.-k*4.41);
    const vx=bank?0:out*Math.sin(a),vz=bank?0:out*Math.cos(a)+(pull?-.231:.41);
    color.setRGB(rng(.39,1.03),rng(),rng());chips.setColorAt(i,color);
    fragments.push({k,bank,pull,x,z,tilt,speed,vx,vz,skew:color.g*.83-.437,delay:rng(.0,pull?.087:.043),
      scale:new T.Vector3(k,k*rng(.231,.651),k*rng(.731,1.41)),phi:bank?rng(-.39,.39):a,
      spin:bank?0:rng(-27.,27.),pitch:rng(-.4,.4)});
  }
  const hull=[...profiles.flat(),[0,.447,.06],[0,-.73,0]];
  function update(crater,age,draw){
    const active=!!crater&&age<5.717;
    chips.visible=shadows.visible=active;
    if(!active)return;
    const {root,dir,length}=crater;
    const theta=Math.atan2(dir.x,dir.z);
    const count=draw<5?cap:burn;
    for(let i=0;i<count;i++){
      const s=fragments[i];
      const t=(s.pull?draw:age)-s.delay;
      const fade=1.-ease(4.51,5.69,age);
      if(t<=0||fade<.001){
        item.scale.setScalar(.0001);item.position.set(0,-2,0);item.updateMatrix();
        chips.setMatrixAt(i,item.matrix);ao[4*i+3]=0;continue;
      }
      let dt=t,up=s.speed,travel=0,scale=1,spin=0;
      // Analytic impact, two damped ricochets, then a resting patch.
      for(let j=0;j<3;j++){
        const land=2*up/9.81;
        const phase=Math.min(dt,land);
        travel+=phase*scale;spin+=phase*Math.sqrt(scale);
        dt-=phase;
        if(dt<1e-8){dt=phase;break;}
        scale*=.397;up*=.29;
        if(j===2)dt=0;
      }
      const y=Math.max(.0,dt*(up-4.905*dt));
      const base=s.pull?crater.exit:root;
      const x=s.x+s.vx*travel,z=s.z*length*(s.pull?-.87:1)+s.vz*travel;
      const lift=s.bank?ease(.0,.041,t):1;
      item.position.set(base.x+dir.x*z+dir.z*x,0,base.z+dir.z*z-dir.x*x);
      const turn=s.spin*(2*s.speed/9.81)*(1+.29*Math.sqrt(.397)+.29**2*.397);
      const still=ease(-.128,0,t-2*s.speed/9.81*1.3741);
      const rest=Math.round(turn/tau)*tau+s.pitch*.241;
      const pitch=lerp(s.pitch+s.spin*spin,rest,s.bank?0:still);
      item.rotation.set(pitch,theta+s.phi+s.spin*spin*.31,s.tilt*lift,'YXZ');
      item.scale.copy(s.scale).multiplyScalar(lift*fade);item.updateMatrix();
      const m=item.matrix.elements;
      m[8]+=s.skew*m[0];m[9]+=s.skew*m[1];m[10]+=s.skew*m[2];
      let ground=0;
      for(let k=0;k<hull.length;k++){
        const p=hull[k];
        ground=Math.max(ground,-m[1]*p[0]-m[5]*p[1]-m[9]*p[2]);
      }
      m[13]=ground+y;
      chips.setMatrixAt(i,item.matrix);
      const index=4*i;
      ao[index]=item.position.x;ao[index+1]=item.position.z;
      ao[index+2]=s.k*2.31+.14*y;
      ao[index+3]=.78*fade*lift*Math.exp(-11.31*y);
    }
    chips.count=count;contact.instanceCount=count;
    chips.instanceMatrix.needsUpdate=contact.attributes.a0.data.needsUpdate=true;
  }
  return {update,reset(){chips.visible=shadows.visible=false}};
}

// hilt and tip are the actual endpoints, after all actor transforms. axis
// is an optional direction toward the tip, edgeNormal is local +X in world
// space. Only Toll (or an explicit plant:true) can split the floor.
export function makeEdge(T,scene,world){
  const surface=world.surface;
  const group=new T.Group();group.name='Meridian | edge';scene.add(group);
  const uniforms={
    uNow:{value:0},uAge:{value:99},uPull:{value:99},uMirror:surface.mirror,uDust:surface.noise,
    uPall:surface.stone,uSun:{value:world.sun}
  };
  function add(name,g,vs,fs,order,additive=true){
    const material=new T.ShaderMaterial({
      uniforms,vertexShader:vs,fragmentShader:fs,transparent:true,depthWrite:false,side:T.DoubleSide,
      blending:additive?T.AdditiveBlending:T.NormalBlending
    });
    material.forceSinglePass=true;
    const mesh=new T.Mesh(g,material);
    mesh.visible=false;mesh.name=name;mesh.renderOrder=order;mesh.frustumCulled=false;
    group.add(mesh);return mesh;
  }
  const E={T,group,add,uniforms,low:surface.low};
  const trail=tracks(E),air=spray(E),crack=fissure(E),chips=rubble(E),rake=skims(E,air);
  const V=()=>new T.Vector3();
  const queue=[],spare=Array.from({length:53},()=>({h:V(),tip:V(),e:V(),a:V()}));
  let wound=null,embedded=false,meter=0,last=-Infinity;
  let shock=null,skimming=false;
  const normal=V(),slot=V(),midpoint=V(),axis=V();
  function reset(){
    while(queue.length)spare.push(queue.pop());
    wound=null;embedded=false;meter=0;last=-Infinity;shock=null;
    trail.reset();air.reset();crack.reset();chips.reset();rake.reset();skimming=false;
    surface.disturb.w=0;
  }
  function dispose(){
    reset();group.removeFromParent();
    group.traverse(o=>{
      if(o.isInstancedMesh)o.dispose();
      o.geometry?.dispose();o.material?.dispose();
    });
    group.clear();
  }
  function floorCrossing(old,current){
    if(!old||old.tip.y*current.tip.y>=.0)return {point:current.tip.clone().setY(0),t:current.t};
    // Find the time when the rotating point, not the chord connecting
    // the sampled tips, met the court. Use normalized blade directions.
    let a=0,b=1;
    const point=V();
    for(let i=0;i<13;i++){
      const w=.5*(a+b);
      axis.lerpVectors(old.a,current.a,w).normalize();
      point.lerpVectors(old.h,current.h,w).addScaledVector(axis,lerp(old.len,current.len,w));
      if((point.y<0)===(current.tip.y<0))b=w;else a=w;
    }
    return {point:point.setY(0),t:lerp(old.t,current.t,.5*(a+b))};
  }
  function interact(p,prev,info){
    const toll=info.plant??/^toll$/i.test(info.name||'');
    const down=p.tip.y<=.0015&&p.a.y<-.018&&p.h.y>.024;
    if(toll&&down){
      slot.copy(p.h).addScaledVector(p.a,-p.h.y/p.a.y);slot.y=0;
      normal.set(p.a.x,0,p.a.z);
      if(normal.lengthSq()<.0001)normal.copy(p.e).setY(0);
      normal.normalize();
      if(!embedded){
        embedded=true;
        const {point:entry,t}=floorCrossing(prev,p);
        const idle=prev?0:Math.max(0,((info.frame||48)-48)/(info.fps||24));
        const start=t-idle;
        wound={root:slot.clone(),entry,dir:normal.clone(),length:.0,at:start,out:Infinity,heel:false};
        air.burst(entry,normal,start,false);
        shock={p:entry,t:start,gain:.93};
      }
      const depth=slot.distanceTo(p.tip);
      const length=Math.max(.119,depth*Math.hypot(p.a.x,p.a.z));
      if(wound.length===0||p.t-wound.at<.091){
        wound.root.copy(slot);wound.dir.copy(normal);
        wound.length=Math.max(length,Math.min(1.19,wound.entry.distanceTo(slot)));
      }
      if(!wound.heel&&(length>.496||p.t-wound.at>.021)){
        wound.heel=true;
        air.burst(wound.root,wound.dir,wound.at+.007,false,true);
        shock={p:wound.root.clone().lerp(wound.entry,.31),t:wound.at,gain:1.39};
      }
    }
    if(embedded&&(!toll||p.tip.y>.007)){
      embedded=false;
      if(toll){
        const {point,t}=floorCrossing(prev,p);
        wound.out=t;wound.exit=point;
        air.burst(point,wound.dir,t,true);
        shock={p:point,t,gain:.93};
      }
    }
  }
  function update(t,hilt,tip,info={}){
    if(!Number.isFinite(t))return;
    if(t<last-.00001)reset();
    if(t<=last+.000001)return;
    const dt=t-last;last=t;
    uniforms.uNow.value=t;
    if(!hilt||!tip||dt>.161||queue.length&&queue.at(-1).h.distanceTo(hilt)>2.3){
      while(queue.length)spare.push(queue.pop());
      trail.reset();
    }
    if(hilt&&tip){
      while(queue.length>50||queue.length>2&&queue[1].t<t-.179)spare.push(queue.shift());
      const p=spare.pop(),prev=queue.at(-1);
      p.h.copy(hilt);p.tip.copy(tip);p.t=t;
      p.a.subVectors(tip,hilt);p.len=p.a.length();
      if(!(p.len>.001&&p.len<10)){spare.push(p);reset();return;}
      p.a.normalize();
      if(info.axis&&p.a.dot(info.axis)>.99999)p.a.copy(info.axis).normalize();
      if(info.edgeNormal)p.e.copy(info.edgeNormal);
      else if(prev)p.e.copy(prev.e);
      else p.e.set(0,-1,0);
      p.e.addScaledVector(p.a,-p.a.dot(p.e));
      if(p.e.lengthSq()<.00001)p.e.set(1,0,0).cross(p.a);
      if(p.e.lengthSq()<.00001)p.e.set(0,0,1).cross(p.a);
      p.e.normalize();
      const muted=/^(idle|approach|walk|run|charge|dodge|pivotleft|pivotright|left|right|back|brakeleft|brakeright|ready)(in|out)?$/i.test(info.name||'');
      p.power=0;
      if(prev){
        let dist=prev.tip.distanceTo(p.tip);
        const sweep=p.len*p.a.distanceTo(prev.a);
        if(sweep>.174){
          axis.lerpVectors(prev.a,p.a,.5).normalize();
          midpoint.lerpVectors(prev.h,p.h,.5).addScaledVector(axis,(p.len+prev.len)*.5);
          dist=prev.tip.distanceTo(midpoint)+midpoint.distanceTo(p.tip);
        }
        meter+=dist;
        if(info.swing??!muted){
          const speed=(.68*dist+.483*sweep)/dt;
          p.power=ease(3.43,14.71,speed)*ease(1.64,5.06,sweep/dt);
        }
      }
      p.dist=meter;
      if(prev&&p.power+prev.power>.007)air.flicks(prev,p);
      queue.push(p);
      interact(p,prev,info);
      const skim=!!prev&&(info.skim??/^eclipse$/i.test(info.name||''))&&rake.draw(prev,p);
      if(skim&&!skimming)shock={p:p.tip.clone().setY(0),t:p.t,gain:.413};
      skimming=skim;
    }else skimming=false;
    const age=wound?t-wound.at:99,pull=wound&&Number.isFinite(wound.out)?t-wound.out:99;
    uniforms.uAge.value=age;uniforms.uPull.value=pull;
    if(shock&&t-shock.t<1.68)surface.disturb.set(shock.p.x,shock.p.z,t-shock.t,shock.gain);
    else surface.disturb.w=0;
    if(queue.length)trail.draw(queue,t,Math.exp(-age*2.71)+.671*Math.exp(-pull*6.71));
    air.update(t);chips.update(wound,age,pull);crack.update(wound,age);rake.update(t);
  }
  reset();
  return {group,update,reset,dispose,get embedded(){return embedded},get skimming(){return skimming},
    get point(){return wound?.root||null},get exit(){return wound?.exit||null}};
}
