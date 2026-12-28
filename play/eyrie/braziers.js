import {sea} from './light.js';

// The positions are fitted to Sirocco's measured Fire96 mouth rays, in
// cast order. Preserve the launch corridor straight down the +Z axis.
const placements=[[9.2,13.1],[-4.67,13.89],[-11.96,5.65]];
const tau=Math.PI*2;
const sat=x=>Math.min(1,Math.max(0,x));
const blend=(a,b,t)=>a+(b-a)*t;
function sequence(seed){
  return (a=0,b=1)=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return blend(a,b,seed/4294967296);
  };
}

// A turned bowl, pedestal, beaded collar, hand-set coals and embossed wing
// plates. The slots identify stone, bronze, gilt, engraving, carbon, open
// coal bed, enamel and riveted filigree respectively.
function casting(T){
  const positions=[],facets=[],faces=[];
  const r=sequence(71093);
  function vertex(x,y,z,slot=0,shade=1,u=0,v=0){
    const n=positions.length/3;
    positions.push(x,y,z);facets.push(slot,shade,u,v);return n;
  }
  function panel(a,b,c,d){faces.push(a,b,c,a,c,d)}
  const body=(x,y,z)=>[x,y,z];
  const ring=(theta,y,r)=>[r*Math.sin(theta),y,r*Math.cos(theta)];
  function lathe(profile,count,turn=0,transform=body,flat=false){
    for(let i=0;i+1<profile.length;i++){
      const [ra,ya,style=0,tint=1]=profile[i], [rb,yb]=profile[i+1];
      let a,b;
      for(let j=0;j<=count;j++){
        const phi=turn+j*tau/count;
        const point=(rad,y,v)=>vertex(...transform(...ring(phi,y,rad)),style,tint,j/count,v);
        let l=point(ra,ya,0),m=point(rb,yb,1);
        if(j>0)panel(a,l,m,b);
        if(flat&&j<count){l=point(ra,ya,0);m=point(rb,yb,1)}
        a=l;b=m;
      }
    }
  }
  const baseAngle=Math.PI/10;
  lathe([
    [1.612,-.073,0,.47],[1.612,.098,0,.91],[1.564,.136,0,1.07],
    [1.377,.136,0,.762],[1.377,.191,2,.841],[1.356,.217,2,.83],
    [1.217,.217,0,.51],[1.217,.328,0,.791],[1.131,.387,0,.91],[.77,.39,0,.51],
    [.365,.395]
  ],10,baseAngle,body,true);
  lathe([
    [.81,.361,1,.438],[.831,.431,2,.91],[.788,.48,1,.681],[.661,.49,1,.56],
    [.582,.573,2,.876],[.594,.616,1,.578],[.688,.637,1,.799],
    [.888,.717,1,1.041],[1.07,.893,1,.926],[1.188,1.063,2,.739],
    [1.226,1.077,1,.67],[1.255,1.134,2,.921],[1.298,1.153,3,1.157],
    [1.315,1.325,2,.753],[1.342,1.336,2,1.23],[1.346,1.386,2,1.13],
    [1.295,1.423,1,.741],[1.155,1.417,2,.74],[1.126,1.374,1,.45],
    [1.02,1.141,5,.681],[.001,1.142]
  ],48);
  for(let i=0;i<20;i++){
    const a=i*tau/20;
    const skew=.009*Math.sin(a*8);
    // The narrow keels merge into the fluting on the underside.
    const strip=[[.57,.60,.036,.031],[.71,.68,.079,.053],[.91,.775,.137,.059],
      [1.09,.921,.116,.052],[1.207,1.074,.051,.033]];
    let previous;
    for(let j=0;j<strip.length;j++){
      const [rad,y,width,depth]=strip[j],p=[];
      for(let k=-2;k<=2;k++){
        const d=k*.5;
        const q=rad+depth*(1-Math.abs(d))-.021;
        p.push(vertex(...ring(a+skew+d*width,y,q),Math.abs(k)===0?2:1,.619+(2-Math.abs(k))*.156,d,j/4));
      }
      if(previous)for(let j=0;j<4;j++)panel(previous[j],previous[j+1],p[j+1],p[j]);
      previous=p;
    }
    const l=Math.sin(a),m=Math.cos(a);
    const relic=(x,y,z)=>[(1.311+y)*l+x*m,1.239-z,(1.311+y)*m-x*l];
    lathe([[.055,-.008,1,.763],[.052,.015,2,.931],[.032,.039,2,1.13],[.001,.047]],7,0,relic);
  }
  // A sun-and-iris boss on each face of the cup.
  for(const side of [1,-1]){
    const boss=(x,y,z)=>[x,.892-z*.878-y*.478,side*(1.077+y*.878-z*.478)];
    lathe([
      [.316,-.063,1,.413],[.314,.063,2,.862],[.268,.098,3,.971],
      [.211,.102,1,.49],[.168,.111,2,1.12],[.137,.141,6,.961],[.086,.191,6,1.12],[.001,.208]
    ],16,.193,boss,true);
    for(let k=0;k<8;k++){
      const a=tau*k/8;
      const p=(angle,dist,depth)=>vertex(...boss(...ring(angle,depth,dist)),2,.92);
      const b=p(a-.23,.223,.107),c=p(a+.23,.223,.107),d=p(a,.389,.03),mid=p(a,.289,.151);
      faces.push(b,c,mid,b,mid,d,d,mid,c);
    }
  }
  // Bronze sweep feathers are lofted across a peaked cross-section. Each
  // outer edge curls back, exposing the next feather and its inset ridge.
  for(const side of [1,-1]){
    const fan=[
      [1.396,2.18,.123],[1.61,2.459,.145],[1.85,2.571,.186],
      [2.104,2.477,.193],[2.326,2.274,.198],[2.423,1.981,.194],
      [2.486,1.649,.179],[2.401,1.341,.161],[2.199,1.097,.151]
    ];
    for(let number=0;number<fan.length;number++){
      const [tx,ty,wide]=fan[number];
      const f=number/(fan.length-1);
      const sx=.798+.013*number,sy=.59+.217*f,sz=.364-.077*f;
      const cx=1.256+.883*f,cy=.709+.374*f;
      const center=t=>{
        const u=1-t;
        return [sx*u*u+2*cx*t*u+tx*t*t,sy*u*u+2*cy*t*u+ty*t*t,sz*(1-t)-.26*t*t+.141*Math.sin(3.1416*t)+f*.037];
      };
      for(const face of [-1,1]){
        let previous;
        const profile=[[-1,-.03,2,.77],[-.819,.18,2,1.174],[-.714,.261,1,.682],
          [-.147,.581,1,.831],[0,.969,2,1.189],[.139,.551,1,.81],[.811,.311,1,.651],[1,-.03,2,.689]];
        for(let j=0;j<=10;j++){
          const t=j/10;
          const p=center(t),v=center(t+.001),dx=v[0]-p[0],dy=v[1]-p[1],l=Math.max(.0001,Math.hypot(dx,dy));
          const w=wide*(.561+.76*Math.sin(Math.PI*Math.pow(t,.821)))*(1-Math.pow(t,3.4))+.002;
          const arc=[];
          for(let k=0;k<profile.length;k++){
            const [q,h,slot,color]=profile[k];
            let x=p[0]+dy/l*q*w;
            const y=p[1]-dx/l*q*w;
            // The two shells meet along the outer vanes and at the tip.
            const edge=1-Math.pow(Math.abs(q),7);
            const z=p[2]+face*edge*(h*w*.714+.026*(1-t));
            const material=face===1?slot:(k===4?2:1);
            arc.push(vertex(side*x,y,z,material,color*(.768+.274*t),q,t));
          }
          if(previous)for(let k=0;k<profile.length-1;k++){
            if(side*face>0)panel(previous[k],previous[k+1],arc[k+1],arc[k]);
            else panel(previous[k],arc[k],arc[k+1],previous[k+1]);
          }
          previous=arc;
        }
      }
    }
    // Central fastener and curved carrying ring.
    const boss=(x,y,z)=>[side*(1.275+x),1.013-z,.342+y];
    lathe([[.297,-.163,1,.392],[.289,.153,2,1.12],[.256,.194,1,.674],[.193,.214,2,1.03],
        [.146,.224,6,.711],[.0001,.279]],12,0,boss);
    for(let j=0;j<24;j++){
      const a=j*tau/24,b=(j+1)*tau/24;
      const rivet=(a,b)=>vertex(side*(1.286+(.277+.038*Math.cos(b))*Math.cos(a)),
        .727+(.269+.038*Math.cos(b))*Math.sin(a),.534+.039*Math.sin(b),2,.923);
      for(let k=0;k<5;k++){
        const c=tau*k/5,d=tau*(k+1)/5;
        panel(rivet(a,c),rivet(b,c),rivet(b,d),rivet(a,d));
      }
    }
  }
  // Deep carbon bed with small faceted blocks. Each cap receives its own
  // temperature. The surrounding gaps become much brighter as it catches.
  for(let k=0;k<157;k++){
    const alpha=k*2.39996;
    const radial=Math.sqrt(k/157)*1.048;
    const pos=ring(alpha,1.258+.046*(1-radial)+r(-.054,.041),radial);
    const count=4+Math.floor(r(0,3)),a=r(0,1);
    const size=r(.088,.176),h=r(.061,.161),tint=r(.27,1.12);
    const cap=vertex(pos[0],pos[1]+h,pos[2],4,tint,a,1);
    let old;
    for(let j=0;j<=count;j++){
      const angle=(j%count)*tau/count;
      const x=pos[0]+size*Math.sin(angle),z=pos[2]+size*.852*Math.cos(angle);
      const q=vertex(x,pos[1]+h*r(.21,.749),z,4,tint,a,.623);
      const b=vertex(x,1.137,z,4,tint,a,0);
      if(old) {panel(old[1],b,q,old[0]);faces.push(old[0],q,cap);}
      old=[q,b];
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('surface',new T.Float32BufferAttribute(facets,4));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return geometry;
}

const shared=`
  uniform vec4 uBowl[3],uState[3];
  uniform float uClock;
  varying vec3 vP;
  varying vec4 vBody,vPower;
`;
const bodyVertex=shared+`
  attribute vec4 surface;
  varying vec3 vLocal,vNormal;
  varying vec4 vSurface;
  void main(){
    vPower=uState[gl_InstanceID];vBody=uBowl[gl_InstanceID];
    vP=(instanceMatrix*vec4(position,1.)).xyz;
    vNormal=mat3(instanceMatrix)*normal;
    vSurface=surface;
    vLocal=position;
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`;
const castingColor=shared+sea+`
  varying vec3 vLocal,vNormal;
  varying vec4 vSurface;
  uniform sampler2D uStone,uAsh;
  void main(){
    vec3 eye=normalize(uEye-vP);
    vec3 geo=normalize(vNormal)*(gl_FrontFacing?1.:-1.);
    vec3 facet=normalize(cross(dFdx(vP),dFdy(vP)));
    float part=vSurface.x;
    vec2 st=vSurface.zw;
    float golden=smoothstep(1.551,1.945,part);
    float rust=smoothstep(.49,1.,part);
    float coal=step(3.6,part)*(1.-step(5.546,part));
    vec3 normal=normalize(mix(geo,facet,.243+.437*coal));
    vec2 uv=vec2(.38*(vLocal.x+.69*vLocal.z),.371*vLocal.y+.741*vLocal.z);
    vec3 stone=texture2D(uStone,uv*.784).rgb;
    vec3 chip=texture2D(uAsh,uv*1.633).rgb;
    vec4 fine=strata(uv*2.44);
    vec4 lace=strata(uv*.234+vBody.w);
    float ore=lum(stone)*3.7+.055+.48*lace.g+.29*fine.b;
    vec3 gold=mix(vec3(.276,.125,.036),vec3(.656,.373,.107),lace.g+.27*lace.r);
    vec3 patina=mix(vec3(.155,.08,.041),vec3(.041,.106,.103),smoothstep(.389,.66,lace.r));
    vec3 metal=mix(patina,gold,golden);
    float pit=smoothstep(.471,.711,.519*lace.r+.247*lace.g+.261*fine.r);
    metal=mix(metal,vec3(.064,.128,.112),pit*.531);
    // Fine chased cuts, applied only to the creased wings. The angular
    // blades are the one part using signed coordinates across each face.
    if(part>.59&&part<2.43&&abs(vLocal.x)>1.381&&vLocal.y>.632){
      float ridges=st.y*19.71+.716*abs(st.x)+.23*fine.g;
      float cut=1.-smoothstep(.018,.097+min(.31,fwidth(ridges)),abs(fract(ridges)-.5));
      float band=smoothstep(.08,.39,abs(st.x))*(1.-smoothstep(.59,.838,abs(st.x)));
      metal*=1.-.37*cut*band*(1.-smoothstep(.24,.71,fwidth(ridges)));
    }
    vec3 basalt=(.548*stone+.526*chip)*vec3(.614,.689,.889);
    vec3 body=mix(basalt,metal*ore,rust);
    float ao=.614+.336*smoothstep(.0,1.08,vP.y)+.184*lace.g;
    float rim=0.;
    if(part>2.76&&part<3.5){
      // A repeating V-cut scroll under the rolled edge of the bowl.
      float angular=abs(fract(st.x*40.)-.5)*2.;
      float offset=abs(angular-.071-.763*st.y);
      float width=clamp(fwidth(offset),.017,.261);
      float line=1.-smoothstep(.091-width,.108+width,offset);
      float band=smoothstep(.041,.26,min(st.y,1.-st.y));
      body=mix(patina*.671,gold*(.713+.233*lace.g),max(1.-band,line));
      rim=line*band;
    }
    vec3 n=normalize(normal+(vec3(fine.rgb)-.491)*(.124+.132*(1.-rust)));
    float s=clamp(dot(n,uSun),.0,1.);
    float nv=max(.0,dot(eye,n));
    vec3 refl=reflect(-eye,n);
    vec3 sky=mix(vec3(.179,.118,.094),vec3(.474,.719,1.029),smoothstep(-.331,.772,refl.y));
    vec3 soft=mix(vec3(.226,.174,.169),vec3(.531,.617,.84),.5+.5*n.y);
    float highlight=pow(max(.0,dot(refl,uSun)),mix(33.,141.,golden));
    vec3 lobe=vec3(1.33,.967,.574)*(.48+.62*cloudLight(overcast(vP)));
    float light=shade(vP,n);
    vec3 base=body*(.574*soft+light*s*lobe);
    vec3 fresnel=mix(vec3(.047),body*1.19,.74*rust);
    fresnel+=(1.-fresnel)*pow(1.-nv,4.);
    base+=sky*fresnel*(.086+.284*rust);
    base+=lobe*light*highlight*(.5+1.916*rust)*fresnel;
    base*=vSurface.y*ao;
    vec3 ray=vBody.xyz-vP+vec3(.0,.614,.0);
    float reach=dot(ray,ray);
    float fire=vPower.x*vPower.w;
    vec3 copper=mix(vec3(.616,.133,.009),vec3(1.8,.759,.132),vPower.y);
    float toFire=max(.0,dot(normalize(ray),n));
    float bounce=.097+.721*toFire+.284*pow(1.-nv,3.);
    vec3 incident=(vec3(.113)+body)*copper*bounce*fire*4.69/(.831+reach);
    base+=incident;
    float l=sin(vBody.w*1.87+uClock*3.132);
    if(coal>.1){
      float fuel=clamp(.637*lace.r+.299*st.x+.296*fine.g+.123*l,.0,1.);
      float lit=clamp(fuel*fire,.0,1.);
      float hot=mix(.034,.99,lit)*(1.-.611*st.y);
      float bed=step(4.51,part);
      float crack=1.-smoothstep(.19,.716,st.y);
      base=basalt*(.117+.326*vSurface.y)*(.631+.781*nv);
      base+=fire*vec3(1.367,.127,.007)*hot;
      base+=fire*vec3(2.4,.848,.141)*(bed+.841*crack)*(.31+lit);
    }
    if(part>5.58){
      float field=smoothstep(.064,.931,.817*lace.b+.47*fine.r);
      vec3 jewel=vec3(.141,.022,.009)*(.214+1.194*s)+sky*.021;
      jewel+=vec3(.273,.132,.063)*pow(1.-nv,1.89)+vec3(.414,.348,.221)*highlight;
      base=jewel+fire*vec3(1.12,.311,.031)*(.271+.786*nv)*(.38+1.41*field);
    }
    base+=rim*fire*vec3(.76,.164,.019);
    gl_FragColor=vec4(drift(max(base,vec3(.001)),vP),1.);
    #include <colorspace_fragment>
  }
`;

const floorVertex=shared+`
  varying vec2 vFloor;
  void main(){
    vPower=uState[gl_InstanceID];vBody=uBowl[gl_InstanceID];
    vFloor=position.xy;
    vP=vec3(vBody.x+vFloor.x,.014,vBody.z+vFloor.y);
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`;
const floorColor=shared+`
  uniform vec3 uEye;
  uniform sampler2D uAsh,uWeather;
  varying vec2 vFloor;
  void main(){
    float r=length(vFloor);
    if(r>6.9)discard;
    float occlusion=(1.-smoothstep(.72,2.313,r))*.889;
    float light=vPower.x*vPower.w;
    vec3 sampleColor=texture2D(uAsh,vP.xz*.293).rgb;
    float spot=texture2D(uWeather,vP.xz*.087).g;
    vec2 delta=uEye.xz-vP.xz;
    float view=clamp(dot(normalize(delta),normalize(vFloor)),.0,1.);
    float glint=pow(view,14.)*(1.-smoothstep(1.41,6.8,r));
    float bright=light*(.19+.43*glint+.41*sampleColor.r+.09*spot);
    bright*=exp(-pow(r*.247,2.));
    float shade=smoothstep(1.58,1.831,r);
    vec3 color=mix(vec3(.004,.002,.001),vec3(1.039,.227,.024),shade*light);
    float opacity=max(bright*shade,occlusion)*(1.-smoothstep(62.,139.,distance(vP,uEye)));
    gl_FragColor=vec4(color,opacity);
    #include <colorspace_fragment>
  }
`;
const plumeVertex=shared+`
  varying vec2 q;
  void main(){
    vPower=uState[gl_InstanceID];vBody=uBowl[gl_InstanceID];
    if(vPower.x<.001){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    q=position.xy;
    vec2 size=vec2(4.17,5.44)*(1.+vPower.y*.39);
    vec3 p=vBody.xyz+vec3(.34,.89,.0);
    vP=p+vec3(q*size,.0)*mat3(viewMatrix);
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`;
const plumeColor=shared+`
  varying vec2 q;
  void main(){
    float r=length(q);
    float amount=exp(-r*r*6.1)*(.341+.521*exp(-r*r*13.));
    amount*=vPower.x*(vPower.w+.76*vPower.y);
    gl_FragColor=vec4(1.,.456,.101,.387*amount);
  }
`;

function cinders(T){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const list=[],r=sequence(1025);
  for(let i=0;i<3;i++)for(let j=0;j<181;j++){
    list.push(i,r(),r(),r(),r(),r(),r(),r());
  }
  const data=new T.InstancedInterleavedBuffer(new Float32Array(list),8,1);
  g.setAttribute('aSpawn',new T.InterleavedBufferAttribute(data,4,0));
  g.setAttribute('aWind',new T.InterleavedBufferAttribute(data,4,4));
  g.instanceCount=list.length/8;
  return g;
}
const sparkVertex=shared+`
  uniform vec3 uEye;
  attribute vec4 aSpawn,aWind;
  varying vec2 vUv;
  varying float vShine;
  void main(){
    int index=int(aSpawn.x);
    vBody=uBowl[index];
    vPower=uState[index];
    float live=vPower.z;
    bool burst=aSpawn.w<.41;
    float age=live-aSpawn.z*.19;
    float lifetime=.763+.699*aWind.x;
    float f=burst?age/lifetime:fract(live/lifetime+aSpawn.z);
    if(vPower.x<.014||f<.0||f>1.||(!burst&&f*lifetime>live)){
      gl_Position=vec4(-2.,-2.,2.,1.);
      return;
    }
    float phi=aSpawn.y*6.28318;
    float rise=.14+f*(2.74+3.714*aWind.y);
    float spread=.83*aWind.w+.814*f;
    if(burst){
      rise=.074+age*(3.4+aWind.y*4.387)-4.1*age*age;
      spread=.491*aWind.x+age*(1.97+aWind.z*2.76);
    }
    vec3 p=vBody.xyz+vec3(sin(phi)*spread,rise,cos(phi)*spread);
    p.x+=.173*rise+.486*f*sin(7.*f+phi);
    p.z+=.29*f*cos(13.*f+phi);
    float width=.006+.021*pow(aWind.w,3.);
    vec2 size=vec2(width,width*(1.7+3.1*aWind.x));
    vec2 st=position.xy*size;
    vec3 speed=vec3(.37+.66*sin(phi),1.7-f,.714*cos(phi));
    if(burst)speed=vec3(sin(phi)*2.,3.-age*4.91,cos(phi)*2.);
    vec2 v=normalize((mat3(viewMatrix)*speed).xy+vec2(.001));
    st=st.x*vec2(v.y,-v.x)+st.y*v;
    vP=p+vec3(st,.0)*mat3(viewMatrix);
    vUv=position.xy;
    vShine=smoothstep(.0,.12,f)*(1.-smoothstep(.467,1.,f))*(.72+.28*sin(17.931*live+phi));
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`;
const sparkColor=`
  varying vec2 vUv;
  varying float vShine;
  void main(){
    float q=dot(vUv,vUv);
    float a=1.-smoothstep(.176,1.,q);
    gl_FragColor=vec4(1.,.339+.52*a,.133+.409*a,a*vShine);
  }
`;

// Treat the plinth as a finite vertical cylinder and each swept wing as
// a separate round solid. These are deliberately smaller than the trigger
// sphere, which admits a glancing jet at the outer edge of the bowl.
function proxies(T,items){
  const V=T.Vector3;
  const solids=[];
  for(const item of items){
    const x=item.center.x,z=item.center.z;
    solids.push({x,y:.776,z,r:1.611,cylinder:true});
    for(const side of [-1,1]){
      const u=side*1.768;
      solids.push({x:x+u*Math.cos(item.yaw),y:1.649,z:z-u*Math.sin(item.yaw),r:.837,cylinder:false});
    }
  }
  let nx,ny,nz,depth;
  function query(p,r,grounded=false){
    depth=0;
    for(const o of solids){
      const dx=p.x-o.x,dz=p.z-o.z;
      const half=o.y;
      const dy=o.cylinder?Math.max(.0,p.y-2*half):p.y-o.y;
      const h=Math.sqrt(dx*dx+dz*dz);
      let d;
      if(o.cylinder){
        if(grounded){
          if(dy>r)continue;
          d=o.r+Math.sqrt(r*r-dy*dy)-h;
          if(d<=depth)continue;
          nx=h>.00001?dx/h:1;nz=h>.00001?dz/h:0;ny=0;
        }else if(h>o.r){
          const edge=h-o.r;
          const distance=Math.sqrt(edge*edge+dy*dy);
          d=r-distance;
          if(d<=depth)continue;
          const m=edge/(h*distance);
          nx=dx*m;nz=dz*m;ny=dy/distance;
        }else if(p.y>2*half){
          d=r-dy;if(d<=depth)continue;
          nx=nz=0;ny=1;
        }else {
          d=r+o.r-h;
          if(d<=depth)continue;
          if(p.y>half&&r+2*half-p.y<d){
            d=r+2*half-p.y;if(d<=depth)continue;
            nx=nz=0;ny=1;
          }else{
            nx=h>.00001?dx/h:1;nz=h>.00001?dz/h:0;ny=0;
          }
        }
      }else{
        if(grounded){
          const rr=(r+o.r)*(r+o.r)-dy*dy;
          if(rr<=0)continue;
          d=Math.sqrt(rr)-h;if(d<=depth)continue;
          nx=h>.00001?dx/h:1;nz=h>.00001?dz/h:0;ny=0;
        }else{
          const center=Math.sqrt(h*h+dy*dy);
          d=r+o.r-center;if(d<=depth)continue;
          const inv=1/Math.max(.00001,center);
          nx=center>.00001?dx*inv:1;nz=dz*inv;ny=dy*inv;
        }
      }
      depth=d;
    }
    return depth>.000001;
  }
  function resolve(point,radius=1,grounded=point.y<=1.75){
    if(!query(point,radius,grounded))return null;
    const hit={kind:'brazier',normal:new V(nx,ny,nz),depth};
    for(let i=0;i<18;i++){
      const move=depth+.00071;
      point.x+=nx*move;point.y+=ny*move;point.z+=nz*move;
      if(!query(point,radius,grounded))break;
    }
    return hit;
  }
  const ray=new V(),probe=new V();
  function cameraDistance(target,desired,radius=.33){
    ray.subVectors(desired,target);
    const total=ray.length();
    if(total<1e-5||Math.min(target.y,desired.y)>2.56+radius)return total;
    ray.multiplyScalar(1/total);
    let d=0;
    const step=.47;
    while(d<=total){
      probe.copy(target).addScaledVector(ray,d);
      if(query(probe,radius)){
        let min=Math.max(d-step,0),max=d;
        for(let i=0;i<11;i++){
          const half=.5*(min+max);
          probe.copy(target).addScaledVector(ray,half);
          if(query(probe,radius))max=half;else min=half;
        }
        return min;
      }
      if(d===total)break;
      d=Math.min(total,d+step);
    }
    return total;
  }
  return {resolve,cameraDistance};
}

function turbulence(T){
  const n=56,data=new Uint8Array(4*n*n*n),r=sequence(2281);
  [7,14,27,55].forEach((m,channel)=>{
    const values=Float32Array.from({length:m*m*m},()=>r(0,255));
    const get=(i,j,k)=>values[i%m+m*(j%m+m*(k%m))];
    for(let x=0;x<n;x++)for(let y=0;y<n;y++)for(let z=0;z<n;z++){
      const a=x*m/n,b=y*m/n,c=z*m/n,i=a|0,j=b|0,k=c|0;
      const layer=p=>blend(blend(get(i,j,p),get(i+1,j,p),a-i),blend(get(i,j+1,p),get(i+1,j+1,p),a-i),b-j);
      data[4*(x+n*(y+n*z))+channel]=blend(layer(k),layer(k+1),c-k);
    }
  });
  const t=new T.Data3DTexture(data,n,n,n);
  t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;
  t.minFilter=t.magFilter=T.LinearFilter;
  t.needsUpdate=true;return t;
}

const flameVertex=shared+`
  void main(){
    vPower=uState[gl_InstanceID];vBody=uBowl[gl_InstanceID];
    if(vPower.x<=.001){gl_Position=vec4(-2.,-2.,2.,1.);return;}
    vP=vBody.xyz+position+vec3(.481,2.411,.0);
    gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
  }
`;
const fire=shared+`
  precision highp sampler3D;
  uniform sampler3D uFire;
  uniform mat4 projectionMatrix;
  uniform vec3 uEye;
  vec4 eddy(vec3 q){return textureLod(uFire,q,0.);}
  void main(){
    vec3 from=uEye-vBody.xyz;
    vec3 dir=normalize(vP-uEye);
    vec3 a=(vec3(-2.019,-.289,-2.2)-from)/dir;
    vec3 b=(vec3(2.981,5.111,2.2)-from)/dir;
    vec3 lo=min(a,b),hi=max(a,b);
    float start=max(.055,max(lo.x,max(lo.y,lo.z)));
    float finish=min(hi.x,min(hi.y,hi.z));
    if(start>=finish)discard;
    // Clamp the step to an affordable range even for nearly axial views.
    float d=(finish-start)/float(FLAME_STEPS);
    float phase=vBody.w;
    float t=uClock;
    float fire=vPower.x,blast=vPower.y;
    float height=(2.9*vPower.w+.951*blast)*(.213+.787*fire);
    float gain=.713+.31*fire;
    float phaseNoise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float s=start+d*(.36+.28*phaseNoise);
    vec3 glow=vec3(0.);
    float through=1.,front=finish;
    for(int k=0;k<FLAME_STEPS;k++){
      vec3 p=from+dir*s;
      s+=d;
      if(through<.018)break;
      if(p.y<-.236)continue;
      float root=max(.0,p.y);
      float rimLimit=1.024+1.17*smoothstep(.13,1.07,root);
      float radial=length(p.xz);
      if(radial>rimLimit)continue;
      float h=root/height;
      float factor=.163+.357*root;
      p.x-=.186*root+.053*root*root;
      p.z-=.061*root;
      vec3 sweep=p*vec3(.237,.124,.237)+vec3(phase,-t*.418,.241);
      vec4 n=eddy(sweep);
      vec4 high=eddy(sweep*1.97+vec3(.167,-t*.114,.0)+.113*(n.grb-.5));
      vec2 curl=(n.rg-.5)*1.121+(high.gb-.5)*.547;
      p.xz+=factor*curl;
      float drag=.491*n.r+.321*n.g+.188*n.b;
      float chaos=.412*high.r+.331*high.g+.171*high.b+.086*high.a;
      float width=length(p.xz)/gain;
      float azimuth=atan(p.z,p.x);
      float split=.071*sin(6.*azimuth+.64*root-.977*t+2.1*drag)+.086*sin(3.*azimuth+root+3.71*t+1.71*high.b);
      float core=width*width+.968*h+(.5-drag)*1.24+(.5-chaos)*.879+split;
      float fuel=1.-smoothstep(.113,1.091,core);
      fuel*=1.-smoothstep(.831,1.283,h);
      float tongue=max(.0,1.071-width-.785*h+1.27*(n.g-.5)+.721*(high.b-.5)-split);
      float heat=clamp(.87*fuel+.571*tongue,.0,1.);
      float smoke=1.-smoothstep(.026,1.297,width);
      smoke*=smoothstep(.504,1.076,h)*(1.-smoothstep(.61,1.93,h));
      smoke*=smoothstep(.247,.73,chaos+.371*(drag-.5));
      float edge=1.-smoothstep(1.74,2.04,length((from+dir*(s-d)).xz-vec2(.48,.0)));
      edge*=1.-smoothstep(rimLimit-.134,rimLimit,radial);
      float thick=(2.491*heat+.237*smoke)*edge*(1.-smoothstep(4.351,5.04,p.y));
      if(thick<.006)continue;
      front=min(front,s-d);
      vec3 red=vec3(.97,.043,.004);
      vec3 amber=vec3(1.492,.379,.031);
      vec3 yellow=vec3(1.676,.959,.147);
      vec3 color=mix(red,amber,smoothstep(.166,.619,heat));
      color=mix(color,yellow,smoothstep(.503,.781,heat));
      color=mix(color,vec3(1.724,1.447,.687),smoothstep(.803,.991,heat));
      vec3 soot=vec3(.094,.068,.057)+vec3(.132,.054,.012)*max(.0,1.427-h);
      color=mix(soot,color,smoothstep(.006,.123,heat));
      float extinction=1.-exp(-thick*d);
      glow+=color*through*extinction;
      through*=1.-extinction;
    }
    float opacity=1.-through;
    if(opacity<.009)discard;
    // Retain depth at the *entrance to the flame*. The box's back wall
    // otherwise cuts the entire fire out behind the coals in high views.
    vec4 entry=projectionMatrix*viewMatrix*vec4(uEye+dir*front,1.);
    gl_FragDepth=clamp(.5+.5*entry.z/entry.w,.0,1.);
    gl_FragColor=vec4(glow/max(.001,opacity),opacity*smoothstep(.0,.41,fire));
    #include <colorspace_fragment>
  }
`;

/**
 * Install after createEyrie. Call update with elapsed SECONDS each frame,
 * after world.update. Ignite only transitions a cold bowl once, until reset.
 * resolve and cameraDistance have the same signatures as the world methods.
 */
export function makeBraziers(T,scene,world){
  const floor=world.group.children.find(q=>q.isMesh&&q.name==='The Weir');
  if(!floor)throw Error('Call makeBraziers after the Eyrie terrain is ready');
  const shared=floor.material.uniforms;
  const group=new T.Group();
  group.name='The three watchfires';
  const items=placements.map(([x,z])=>({
    center:new T.Vector3(x,1.35,z),radius:1.95,yaw:Math.atan2(-x,-z),
    lit:false,age:0,energy:0
  }));
  const state=items.map(()=>new T.Vector4(0,0,0,1));
  const locations=items.map(({center},i)=>new T.Vector4(center.x,center.y,center.z,[.137,1.319,3.057][i]));
  const uniform={
    uClock:{value:0},uState:{value:state},uBowl:{value:locations},uFire:{value:turbulence(T)}
  };
  for(const key of ['uEye','uAim','uTime','uWind','uSun','uN','uProject','uWeather','uWorldShadow','uAsh','uStone']){
    uniform[key]=shared[key];
  }
  const cheap=shared.uN.value<=2048;
  const records=[];
  function batch(name,geometry,vertexShader,fragmentShader,order,opts={},instanced=true){
    const material=new T.ShaderMaterial({
      uniforms:uniform,vertexShader,fragmentShader,
      defines:{CHEAP:1,SHAFT_STEPS:3,FLAME_STEPS:cheap?19:35},
      transparent:order>0,depthWrite:order===0,side:T.DoubleSide,...opts
    });
    material.forceSinglePass=true;
    const mesh=instanced?new T.InstancedMesh(geometry,material,3):new T.Mesh(geometry,material);
    if(instanced)for(let i=0;i<items.length;i++){
      const {center:p,yaw}=items[i];
      mesh.setMatrixAt(i,new T.Matrix4().makeRotationY(yaw).setPosition(p.x,0,p.z));
    }
    mesh.name=name;mesh.renderOrder=order;
    mesh.frustumCulled=false;group.add(mesh);records.push(mesh);return mesh;
  }
  const cups=batch('Ceremonial bronze',casting(T),bodyVertex,castingColor,0);
  cups.castShadow=true;
  cups.material.shadowSide=T.DoubleSide;
  batch('Reflected heat',new T.PlaneGeometry(13.8,13.8),floorVertex,floorColor,1);
  // Terrain vapour and distant shrine lamps draw at 18–26. Resolve their
  // colour first, otherwise they can cut gaps through a nearby flame.
  batch('Watchfires',new T.BoxGeometry(5,5.4,4.4),flameVertex,fire,31,{side:T.BackSide});
  batch('Heat bloom',new T.PlaneGeometry(2,2),plumeVertex,plumeColor,32,{blending:T.AdditiveBlending});
  batch('Sparks',cinders(T),sparkVertex,sparkColor,33,{blending:T.AdditiveBlending},false);

  // Ground bounce is shaded per bowl. Only one unshadowed standard light is
  // needed on the actor. Maintain a stable light count to avoid recompilation.
  const light=new T.PointLight(0xff802e,0,10.8,2);
  light.name='Nearest watchfire';
  group.add(light);scene.add(group);
  let nearby=-1;
  function ignite(i){
    const item=items[i];
    if(!item||item.lit)return false;
    item.lit=true;item.age=0;item.energy=.083;
    state[i].set(item.energy,0,0,1);
    return true;
  }
  function update(dt,camera){
    const step=Number.isFinite(dt)?Math.max(0,dt):0;
    const t=uniform.uClock.value+=step;
    const focus=shared.uAim.value||camera.position;
    let next=-1,nearest=18*18;
    for(let i=0;i<items.length;i++){
      const item=items[i];
      if(!item.lit)continue;
      const age=item.age+=step;
      item.energy=.083+.917*(1-Math.exp(-age*23.1));
      const blast=sat(age*5.21)*Math.exp(-6.89*Math.max(0,age-.197));
      const p=t+locations[i].w;
      const flicker=1+.074*Math.sin(p*11.6)+.047*Math.sin(p*21.318)+.039*Math.cos(p*32.28);
      state[i].set(item.energy,blast,age,flicker);
      const d=focus.distanceToSquared(item.center)*(i===nearby?.852:1);
      if(d<nearest){next=i;nearest=d;}
    }
    if(nearby!==next&&light.intensity<.27)nearby=next;
    if(nearby<0){light.intensity=0;return;}
    const value=state[nearby],target=next===nearby?value.x*(51+40*value.y):0;
    light.position.copy(items[nearby].center);
    light.position.x+=.19;light.position.y+=.812+.123*value.w;
    light.intensity=blend(light.intensity,target*value.w,1-Math.exp(-step*(target?26:43)));
  }
  function reset(){
    for(let i=0;i<items.length;i++){
      const item=items[i];
      item.lit=false;item.age=0;item.energy=0;
      state[i].set(0,0,0,1);
    }
    nearby=-1;light.intensity=0;
    uniform.uClock.value=0;
  }
  function dispose(){
    group.removeFromParent();
    for(const object of records){
      object.geometry.dispose();object.material.dispose();
      object.dispose?.();
    }
    records.length=0;group.clear();
    uniform.uFire.value.dispose();
  }
  return {items,group,light,ignite,update,reset,dispose,...proxies(T,items)};
}
