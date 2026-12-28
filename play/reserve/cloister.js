/** The hour of bells. A flooded observatory high on an alpine ridge. */

const pi=Math.PI, tau=pi*2;
const lerp=(a,b,t)=>a+(b-a)*t;

// Keep a sightline through the colonnade if the orbit camera moves behind
// a pillar or inside the fallen statue. Fade whole artefacts at their
// pivots, without bending masonry or moving it away from its shadow.
const cutVert=`
  varying float cut;
  float aperture(vec2 centre,float r){
    vec2 axis=uAim.xz-uEye.xz;
    float lengthToAim=max(.04,length(axis));
    float distanceAlong=dot(centre-uEye.xz,axis)/lengthToAim;
    float t=clamp(distanceAlong/lengthToAim,0.,1.);
    float d=length(centre-uEye.xz-axis*t);
    float width=r+.88+1.21*t;
    return (1.-smoothstep(width,width+.54,d))*
      (1.-smoothstep(lengthToAim-.3,lengthToAim+.14,distanceAlong));
  }
`;
const cutFrag=`
  varying float cut;
  void retainSilhouette(){
    if(cut>.998)discard;
    if(cut>.001&&cut>fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))))discard;
  }
`;

export const inlay=`
  uniform sampler2D uInlay,uEmbers;
`;
export const ashlar=`
  vec3 p=vLocal;
  vec2 q=p.xz;
  vec2 sigil=q/26.+.5;
  float radius=length(q);
  mat2 turn=mat2(.93969,.34202,-.34202,.93969);
  vec2 uv=turn*q*.217+vec2(.112,.183);
  vec3 slabs=texture2D(uSlate,uv).rgb;
  vec3 dust=texture2D(uSoil,q*.683).rgb;
  float cut=valueOf(slabs);
  float worn=valueOf(dust);
  float micro=vnoise(q*43.1);
  float fine=weather(q*3.63);
  float wind=weather(q*vec2(.31,.18)-vec2(uTime*.012,0.));
  float cover=weather(q*vec2(.66,.37))*.59+.41*fine;
  float breaks=smoothstep(.019,.054,cut);
  float stain=smoothstep(.36,.8,micro*.2+fine*.28+wind*.52);
  float etched=texture2D(uInlay,sigil).r*(1.-smoothstep(12.57,12.97,radius));
  float variegation=clamp(.15+.61*fine+.18*micro+.26*worn,0.,1.);
  float patina=smoothstep(.41,.7,variegation)*.71+.29;
  float ore=etched*patina*breaks;
  float damp=smoothstep(.33,.63,cover);
  float pool=smoothstep(.59,.72,cover+.004-.31*cut);
  float lightWell=texture2D(uEmbers,q/54.+.5).r*smoothstep(1.7,6.,length(p-uEye));
  float shadow=texture2D(uAO,q/54.+.5).r;
  vec3 brass=mix(vec3(.137,.062,.021),vec3(.701,.426,.136),variegation);
  vec3 floorTint=mix(vec3(.68,.75,.844),vec3(.90,.738,.63),stain*.7);
  vec3 bed=slabs*floorTint*(.71+1.2*worn)*(.89+.38*wind);
  bed=mix(bed,dust*.69,smoothstep(11.81,16.53,radius)*.53);
  bed*=1.-damp*.32;
  vec3 surface=mix(bed,brass,ore)*shadow;
  diffuseColor.rgb=surface;
  roughnessFactor=mix(.841,.29,damp*.72+pool*.25);
  roughnessFactor=mix(roughnessFactor,.368,ore);
  metalnessFactor=.46*ore;
  vec2 slope=uvSlope(uv,dFdx(uv),dFdy(uv),0.)*turn;
  slope*=.88*(1.-.78*pool)*(1.-.43*ore);
  float bump=.003*cut+.00191*breaks+.00079*ore;
`;
export const rainLight=`
  vec3 incoming=normalize(p-uEye);
  vec3 r=reflect(incoming,fn);
  float grazing=pow(clamp(1.-dot(-incoming,fn),0.,1.),3.);
  float streak=pow(direct(r),19.);
  float level=clamp(.56+1.41*r.y,.18,.91);
  float yaw=atan(r.x,-r.z);
  // The same eclipse and skyline glimmer in wet stone. Rough mortar
  // receives a soft broad reflection while thin standing water stays crisp.
  float bearing=yaw*.15915494-.042;
  vec2 delta=(fract(vec2(bearing)+vec2(.5,0.))-.5)*4.;
  vec2 blend=1.-smoothstep(.33,.671,abs(delta));
  float lod=2.+roughnessFactor*3.6;
  vec3 wallA=textureLod(uPanA,vec2(.5+.754*delta.x,level),lod).rgb;
  vec3 wallB=textureLod(uPanB,vec2(.5+.754*delta.y,level),lod).rgb;
  vec3 sky=wallA*blend.x+wallB*blend.y+uFog*(1.-blend.x-blend.y)*.57;
  sky+=streak*vec3(.37,.193,.066);
  float shine=(.025+.268*damp+.177*pool)*grazing*shadow;
  float peak=max(max(totalSpecular.r,totalSpecular.g),totalSpecular.b);
  outgoingLight=totalDiffuse+totalSpecular*(.54/(.93+peak));
  outgoingLight=mix(outgoingLight,sky,shine);
  outgoingLight+=ore*vec3(.129,.062,.018)*(1.+streak);
  outgoingLight+=lightWell*vec3(.141,.045,.01)*(.48+.85*wind+1.37*grazing*damp);
`;

// A small chart of the heavens, inlaid into the stone before its long
// exposure to frost. Distances below are in drawing units, 1/100 metre.
function compass(T,renderer){
  const c=document.createElement('canvas');c.width=c.height=2048;
  const g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,2048,2048);
  g.translate(1024,1024);g.scale(1024/1300,1024/1300);
  g.strokeStyle=g.fillStyle='#fff';
  function arc(r,w,a=0,b=tau,x=0,y=0){
    g.beginPath();g.lineWidth=w;g.arc(x,y,r,a,b);g.stroke();
  }
  function path(coords,w,fill=false){
    g.beginPath();g.moveTo(coords[0],coords[1]);
    for(let i=2;i<coords.length;i+=2)g.lineTo(coords[i],coords[i+1]);
    g.lineWidth=w;if(fill)g.fill();else g.stroke();
  }
  function star(x,y,r,n=8){
    g.save();g.translate(x,y);g.rotate(pi/n);
    for(let i=0;i<n;i++){
      path([-r*.18,0,0,-r,r*.18,0],0,true);
      g.rotate(tau/n);
    }
    g.restore();
  }
  for(const [r,w] of [[47,1.4],[58,2.8],[104,2],[273,2],[284,3.7],[312,1.8],
    [323,1.4],[536,1.7],[552,3],[776,1.6],[789,3.6],[826,1.6],[1124,2],
    [1135,3.5],[1154,1.7],[1234,3.5],[1247,2.1]])arc(r,w);
  for(let i=0;i<16;i++){
    const point=i%2===0?258:173;
    path([0,-point,14,-48,0,-23,-14,-48,0,-point],1.71);
    path([0,-point,0,-23,12,-48],0,true);
    g.rotate(pi/8);
  }
  star(0,0,29);
  for(let i=0;i<144;i++){
    const h=i%6===0?27:i%3===0?17:8;
    path([0,-803+h*.5,0,-803-h*.5],i%6===0?3:1.72);
    if(i%2===0)path([0,-286,0,-(i%6===0?311:298)],2.42);
    if(i%6===0){
      star(0,-811,16);
      star(0,-302,7);
      arc(28,2.92,0,tau,0,-1194);
      arc(19,1.39,0,tau,0,-1194);
      star(0,-1194,18);
      path([-17,-551,0,-597,17,-551,0,-508,-17,-551],3);
    }
    if(i%9===0){
      arc(437,1.7,-1.868,-1.211,0,-348);
      arc(394,1.76,-1.84,-1.29,0,-389);
      path([0,-554,0,-730],1.71);
      path([-16,-712,0,-779,16,-712,0,-735,-16,-712],1.81);
    }
    if(i%12===0){
      path([-12,-824,-71,-1012,0,-1118,71,-1012,12,-824],2.1);
      star(0,-1012,28);
    }
    g.rotate(tau/144);
  }
  const texture=new T.CanvasTexture(c);
  texture.anisotropy=Math.min(6,renderer.capabilities.getMaxAnisotropy());
  return texture;
}

export async function buildCloister(ctx){
  const {T,renderer,uniforms,shared,shader,add,A,loadModel,track,contacts,
    seeded,Batch,clearance,stone,soil,field,smooth,noise}=ctx;
  const rand=seeded(39),rnd=(a,b)=>lerp(a,b,rand());
  const [saint,gate,relic]=await Promise.all(['Saint','Arcade','Reliquary'].map(n=>loadModel(A['reserve'+n])));
  uniforms.uInlay={value:track(compass(T,renderer))};
  const extent=256,lightMap=new Uint8Array(extent**2);
  const heat=field(lightMap,extent,false);
  uniforms.uEmbers={value:heat};
  function lightWell(x,z,r,power){
    const unit=extent/54;
    const a=x*unit+extent*.5,b=z*unit+extent*.5,d=r*unit;
    for(let y=Math.max(0,b-d|0);y<Math.min(extent,b+d);y++)
    for(let i=Math.max(0,a-d|0);i<Math.min(extent,a+d);i++){
      const k=y*extent+i;
      const f=Math.max(0,1-((i-a)**2+(y-b)**2)/(d*d));
      lightMap[k]=Math.min(255,lightMap[k]+power*255*f*f*f);
    }
  }

  const place=(a,r)=>[Math.sin(a)*r,-Math.cos(a)*r];
  // Each placement is a bearing, radius, width, height, depth, orientation,
  // optional lean and elevation. All towers have real backs and interiors.
  function monuments(gltf,label,list,tint,kind){
    const node=gltf.scene.getObjectByProperty('isMesh',true);
    const g=node.geometry;g.computeBoundingBox();
    const size=g.boundingBox.getSize(new T.Vector3());
    g.setAttribute('bounds',new T.InstancedBufferAttribute(new Float32Array(
      list.map(v=>Math.max(v[2],v[4],Math.abs(Math.sin(v[6]||0))*v[3])*.538)
    ),1));
    const map=track(node.material.map);track(node.material);
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    const mat=new T.MeshStandardMaterial({color:tint,roughness:.812,map});
    mat.customProgramCacheKey=()=>'cloister-'+kind;
    mat.onBeforeCompile=s=>{
      Object.assign(s.uniforms,uniforms);
      s.vertexShader=clearance+`
        uniform vec3 uEye,uAim;
        varying vec3 monument;
        attribute float bounds;
      `+cutVert+s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        monument=(instanceMatrix*vec4(position,1.)).xyz;
        cut=aperture(instanceMatrix[3].xz,bounds);
      `);
      s.fragmentShader=shared+cutFrag+`
        uniform sampler2D uEmbers;
        varying vec3 monument;
      `+s.fragmentShader.replace('#include <clipping_planes_fragment>','retainSilhouette();').replace('#include <opaque_fragment>',`
        float height=monument.y;
        float charcoal=.47+.53*smoothstep(-.04,1.8,height);
        float wear=weather(monument.xy*1.28+monument.z*.71);
        float tarnish=smoothstep(.0,.132,diffuseColor.r-diffuseColor.b);
        outgoingLight*=charcoal*vec3(.73,.816,.932)*(.73+.48*wear);
        outgoingLight+=vec3(.156,.091,.023)*tarnish*(.51+.43*wear);
        float nearFlame=texture2D(uEmbers,monument.xz/54.+.5).r;
        outgoingLight+=vec3(.17,.048,.011)*nearFlame*exp(-abs(height-.63)*1.42);
        outgoingLight=air(outgoingLight,monument);
        #include <opaque_fragment>
      `);
    };
    const mesh=add(new T.InstancedMesh(g,mat,list.length),label);
    track(mesh);mesh.receiveShadow=mesh.castShadow=true;
    const obj=new T.Object3D();
    list.forEach(([a,r,w,h,l,turn,lean=0,base=0],i)=>{
      const [x,z]=place(a,r);
      obj.position.set(x,h*.5+base,z);
      obj.scale.set(w/size.x,h/size.y,l/size.z);
      obj.rotation.set(lean*.46,turn-a,lean,'YXZ');
      obj.updateMatrix();mesh.setMatrixAt(i,obj.matrix);
      contacts(x,z,w*.62,l*.87,.61);
    });
  }
  monuments(saint,'The blind astronomer',[
    [.349,20.64,10.45,6.28,6.72,.061,-.049,-.758]
  ],0xe4dfd3,'saint');
  monuments(gate,'Ruined transepts',[
    [-.936,19.63,13.76,8.65,2.09,.128,.019,-.81],
    [1.137,19.24,14.72,10.3,2.16,-.098,-.018,-.83],
    [2.53,19.51,13.81,9.06,2.61,.27,-.039,-1.21],
    [-2.011,20.14,15.37,10.67,2.73,-.19,.087,-1.46]
  ],0xa3a3a9,'arcades');
  monuments(relic,'Watchers',[
    [-.515,16.15,1.84,6.38,1.81,.32,-.04,-.25],
    [.674,16.45,2.05,7.04,2.1,.119,.027,-.18],
    [1.75,17.17,2.3,8.48,2.36,.42,-.013,-.42],
    [2.175,16.87,1.82,6.92,1.92,.46,.031,-.27],
    [3.17,16.94,1.55,5.66,1.53,.1,.041,-.23],
    [-2.634,17.84,2.42,8.69,2.24,.4,.06,-.51],
    [-1.617,16.55,1.54,5.33,1.65,.195,-.095,-.15],
    [-2.27,17.94,1.93,7.29,1.81,.17,1.47,-2.97]
  ],0xbcbec6,'watchers');


  const masonry=new Batch(),pivots=[];
  // Weathered masonry, hand-forged bronze, and candles share a batch.
  // Geometry stores the material class, patina and local contact darkness.
  function connectLoop(previous,current,n){
    for(let k=0;k<n;k++){
      const i=(k+1)%n;
      masonry.strip(previous+k,previous+i,current+k,current+i);
    }
  }
  function cap(loop,n,top){
    for(let j=1;j<n-1;j++){
      if(top)masonry.face(loop,loop+j,loop+j+1);
      else masonry.face(loop,loop+j+1,loop+j);
    }
  }
  function spindle(x,y,z,profile,sides,alloy,shade=1,live=.0){
    let previous;
    for(let j=0;j<profile.length;j++){
      const [r,dy]=profile[j],start=masonry.pos.length/3;
      for(let k=0;k<sides;k++){
        const angle=(k+.5)/sides*tau;
        masonry.vertex(x+r*Math.sin(angle),y+dy,z+r*Math.cos(angle),alloy,shade,.67+.33*Math.min(1,j),live);
        pivots.push(x,z,.68);
      }
      if(j===0)cap(start,sides,false);
      else connectLoop(previous,start,sides);
      if(j===profile.length-1)cap(start,sides,true);
      previous=start;
    }
  }
  function block(x,y,z,w,h,d,a,tilt,shade,jag=0){
    let previous;
    const wc=Math.max(.001,w*.5),dc=Math.max(.001,d*.5);
    const ca=Math.cos(a),sa=Math.sin(a);
    const bevel=Math.min(.051,w*.088,d*.078,h*.16);
    for(let j=0;j<3;j++){
      const start=masonry.pos.length/3;
      for(const [vx,vz] of [[-1,1],[1,1],[1,-1],[-1,-1]]){
        const dx=vx*(wc-(j===2?bevel:0))+jag*rnd(-.13,.23);
        const dz=vz*(dc-(j===2?bevel:0))+jag*rnd(-.13,.23);
        const height=y+(j===0?0:j===1?h-bevel:h)+dx*tilt+jag*rnd(-.052,.05);
        masonry.vertex(x+dx*ca-dz*sa,height,z+dx*sa+dz*ca,0,shade,j===0?.41:1,0);
        pivots.push(x,z,.42*w);
      }
      if(j===0)cap(start,4,false);
      else connectLoop(previous,start,4);
      if(j===2)cap(start,4,true);
      previous=start;
    }
  }
  // Short flights interrupted by fallen blocks leave windows onto the
  // rolling cloud sea. Nothing taller than a tuft inside the walking area.
  for(const [bearing,span] of [[.35,.47],[-.97,.68],[1.1,.59],[2.24,.26],[-2.01,.72],[3.03,.43]]){
    for(let band=0;band<3;band++){
      const r=15.97+band*.67;
      const count=Math.round(span*r/1.48);
      for(let i=0;i<count;i++){
        if(rand()<.13)continue;
        const a=bearing+span*((i+.5)/count-.5);
        const [x,z]=place(a,r);
        block(x,-.114,z,span/count*r*.984,.247+band*.121,.68,a,rnd(-.033,.033),rnd(.61,.98),.194);
        contacts(x,z,1.37,.96,.41);
      }
    }
  }
  for(let group=0;group<28;group++){
    const bearing=rnd(-pi,pi),r=rnd(16.26,17.71);
    for(let k=0;k<6;k++){
      const a=bearing+rnd(-.084,.091);
      const [x,z]=place(a,r+rnd(-.28,.73));
      const w=.181+rand()**2*.951;
      block(x,-.046,z,w,rnd(.26,.58)*w,rnd(.45,.75)*w,a+rnd(-.5,.5),rnd(-.41,.3),rnd(.45,.96),w*.38);
      contacts(x,z,w,w*.73,.58);
    }
  }

  const fire=[];
  function candles(x,y,z,count,base=.21,loose=true){
    for(let i=0;i<count;i++){
      const az=rnd(0,tau),r=(loose?.59:.21)*Math.sqrt(rand());
      const px=x+r*Math.sin(az),pz=z+r*Math.cos(az);
      const h=rnd(.09,base),width=rnd(.023,.053);
      spindle(px,y,pz,[[width,0],[width*.94,h]],6,2,rnd(.68,.98),1);
      fire.push([px,y+h,pz,rnd(.044,.091),rand()]);
    }
    lightWell(x,z,loose?3.39:3.08,loose?.65:.89);
  }
  function altar(a,r,s){
    const [x,z]=place(a,r);
    const body=[[.396,-.11],[.386,.083],[.31,.121],[.273,.153],[.263,.197],[.232,.211],
      [.21,.434],[.24,.452],[.218,.47],[.252,.511],[.229,.55],[.357,.609],[.37,.698],[.337,.716]];
    spindle(x,0,z,body.map(([w,y])=>[w*s,y*s]),9,1,rnd(.8,1.17),.21);
    spindle(x,0,z,[[.374*s,.631*s],[.388*s,.672*s]],9,3,.91,.54);
    candles(x,.692*s,z,8,.261*s,false);
    contacts(x,z,.88,.88,.85);
    fire.push([x,.824*s,z,.177*s,.7]);
  }
  for(const [a,r,h] of [
    [-.633,15.19,1.31],[-.386,15.72,.87],[.087,15.89,.71],[.55,15.28,1.33],
    [.87,15.28,1.62],[1.37,15.45,1.02],[1.85,16.21,.83],[2.27,15.75,1.47],
    [2.77,15.32,.94],[-3.06,15.47,1.36],[-2.44,15.46,1.29],
    [-2.08,15.79,.96],[-1.51,15.47,.81],[-.87,15.42,1.08]
  ])altar(a,r,h);
  for(const a of [-.504,-.452,-.117,.217,.337,.61,.72,1.49,1.954,2.56,-2.8,-2.66,-2.34,-1.63,-1.04]){
    const [x,z]=place(a,rnd(14.85,15.47));
    candles(x,-.02,z,5,.31);
  }

  const pennants=new Batch(),anchor=[];
  // Unrolled coordinates on each silk are independent of the poles.
  // A vertex samples the integrated tangent of a travelled wave, keeping
  // the actual lengths of the narrow strips nearly constant in the wind.
  function silk(x,y,z,length,width,phi,seed,dip=0){
    const count=length>2?25:17,rows=width>.41?8:3;
    for(let i=0;i<=count;i++){
      for(let j=0;j<=rows;j++){
        const k=pennants.vertex(x,y,z,i/count,j/rows,length,width);
        anchor.push(phi,seed,dip);
        if(i>0&&j>0)pennants.strip(k-rows-2,k-rows-1,k-1,k);
      }
    }
  }
  function standard(a,r,h,l,w,phi){
    const [x,z]=place(a,r);
    const foot=[[.254,-.08],[.242,.123],[.17,.17],[.137,.328],[.091,.482],[.052,.617]];
    spindle(x,0,z,foot,7,1,.69);
    spindle(x,0,z,[[.051,.56],[.03,h+.126]],7,1,.51);
    spindle(x,h+.1,z,[[.036,0],[.093,.088],[.071,.14],[.048,.172],[.078,.19],[.008,.498]],8,3,.87);
    spindle(x,h-w,z,[[.043,-.056],[.071,-.037],[.071,.016],[.052,.044]],7,3,1);
    contacts(x,z,.68,.64,.52);
    const seed=rnd(.4,22);
    silk(x,h-w*.5,z,l,w,phi,seed,.073);
    silk(x,h-w-.061,z,l*rnd(.64,.97),w*.16,phi+.117,seed+1.57,.121);
    silk(x,h-w*.47,z,l*rnd(.52,.71),w*.121,phi-.25,seed+3.11,.017);
  }
  for(const q of [
    [-.503,15.12,4.42,4.08,.86,.33],
    [.659,15.34,3.32,2.03,.54,.53],
    [1.013,16.1,4.79,4.25,.91,.28],
    [1.683,15.94,4.07,3.56,.821,-.19],
    [2.077,16.2,3.69,4.23,.687,-.15],
    [2.736,15.82,4.56,3.21,.834,.39],
    [-2.576,15.99,4.49,4.61,.98,.087],
    [-2.013,15.39,3.88,3.44,.789,.367],
    [-1.304,15.5,4.98,4.21,.897,-.11],
    [-.98,16.28,3.49,3.41,.83,.23]
  ])standard(...q);


  // Dynamic cloth normal in world space, self-lit fine gold stitchwork
  // and a broken selvage. The eye keeps the silhouette of each tail.
  const clothGeo=pennants.geometry(T);
  clothGeo.setAttribute('rigging',new T.Float32BufferAttribute(anchor,3));
  const silkMat=shader(shared+cutVert+`
    attribute vec4 detail;
    attribute vec3 rigging;
    varying vec4 fabric;
    varying vec3 banner;
    varying float silkLight;
    void main(){
      float u=detail.x,v=detail.y,len=detail.z,w=detail.w;
      float theta=rigging.x,seed=rigging.y;
      vec3 across=vec3(-cos(theta),0.,sin(theta));
      vec3 normalDir=vec3(sin(theta),0.,cos(theta));
      float beat=uTime*3.83+seed;
      float gust=.64+.36*sin(uTime*1.21+seed*.62);
      float span=u*len;
      vec3 p=position;
      cut=aperture(p.xz,.68);
      for(int k=0;k<8;k++){
        float distanceAlong=(float(k)+.5)*span/8.;
        float station=distanceAlong/len;
        float phase=beat-distanceAlong*3.74;
        float flutter=sin(phase)*.61+.29*sin(phase*1.96+seed+v*.69);
        float side=.32*cos(phase*.66)+.4*sin(phase*.97+.78*v)+.27*sin(beat*.66+seed);
        float sag=.56*exp(-station*6.2)+rigging.z+.107;
        float rise=flutter*gust*(.2+.51*station)-sag;
        vec3 tangent=across+normalDir*(side+.14*station);
        tangent.y=rise;
        p+=normalize(tangent)*span/8.;
      }
      float roll=(.094*sin(beat-u*10.)+.32*sin(beat*.47-u*5.))*u;
      float selvage=(v-.5)*w;
      p+=normalDir*selvage*sin(roll);
      p.y+=selvage*cos(roll);
      p+=normalDir*sin(v*10.3+beat*.6-u*7.)*.059*w*(.7+.3*u);
      banner=p;fabric=vec4(u,v,seed,w);
      silkLight=.76+.33*cos(beat-u*len*3.74+v*1.2);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }
  `,shared+cutFrag+`
    varying vec4 fabric;
    varying vec3 banner;
    varying float silkLight;
    float edge(float signedDistance,float width){
      return 1.-smoothstep(width*.68,width+max(.001,fwidth(signedDistance)),abs(signedDistance));
    }
    void main(){
      retainSilhouette();
      float s=fabric.x,v=fabric.y,seed=fabric.z;
      float y=min(v,1.-v);
      float splits=vnoise(vec2(v*28.,seed))*.76+vnoise(vec2(v*101.,seed))*.24;
      float lint=vnoise(vec2(s*219.,v*36.)+seed);
      float torn=.617+.433*splits+.11*(1.-smoothstep(.0,.11,y));
      float tatter=weather(vec2(s*52.,v*68.)+seed);
      float tooth=torn-s+.028*(tatter-.5);
      if(tooth<0.||y<.024*s*lint)discard;
      if(tatter<.129&&s>.37)discard;
      float stripe=edge(y-.063,.008)+edge(y-.046,.0038);
      vec2 cp=vec2((s-.193)*4.67,v-.51);
      float heading=atan(cp.y,cp.x);
      float d=length(cp);
      float star=edge(d-.216,.0096)+edge(d-.263,.003);
      star+=1.-smoothstep(.014,.03,d-.202*pow(abs(cos(heading*4.)),5.));
      float stitch=clamp(stripe+star,0.,1.)*smoothstep(.17,.57,tatter);
      vec3 n=normalize(cross(dFdx(banner),dFdy(banner)));
      float rim=abs(dot(n,uSun));
      float amount=(.39+rim*.81)*silkLight;
      vec3 wine=mix(vec3(.073,.003,.009),vec3(.319,.010,.022),lint*.43+.59*tatter);
      wine*=.45+.55*smoothstep(.014,.086,y);
      vec3 gilt=vec3(.67,.283,.062)*(.59+.46*lint);
      vec3 colour=mix(wine,gilt,stitch*.57)*amount;
      colour+=vec3(.042,.004,.002)*pow(direct(normalize(banner-uEye)),2.);
      gl_FragColor=vec4(air(colour,banner),1.);
      #include <colorspace_fragment>
    }
  `,{side:T.DoubleSide});
  const silks=add(new T.Mesh(clothGeo,silkMat),'Prayers in the wind');
  silks.frustumCulled=false;

  const bronze=new T.MeshStandardMaterial({roughness:.693});
  bronze.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms);
    s.vertexShader=clearance+`
      attribute vec4 detail;
      varying vec4 alloy;
      varying vec3 vPlace;
      uniform vec3 uEye,uAim;
      attribute vec3 pivot;
    `+cutVert+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      alloy=detail;vPlace=position;
      cut=aperture(pivot.xy,pivot.z);
    `);
    s.fragmentShader=shared+cutFrag+`
      varying vec4 alloy;
      varying vec3 vPlace;
      uniform sampler2D uEmbers,uSoil;
    `+s.fragmentShader
      .replace('#include <clipping_planes_fragment>','retainSilhouette();')
      .replace('#include <normal_fragment_maps>',`
        vec3 p=vPlace;
        float wear=weather(p.xz*4.6+p.y);
        float bleed=texture2D(uEmbers,p.xz/54.+.5).r*exp(-abs(p.y-.79)*.88);
        vec2 uv=vec2(.3*p.z+.61*p.x,.23*p.x+.75*p.y-.65*p.z);
        vec3 rock=texture2D(uSoil,uv).rgb*vec3(.385,.482,.567);
        vec3 metal=mix(vec3(.046,.024,.011),vec3(.412,.223,.078),wear);
        vec3 wax=mix(vec3(.3,.224,.112),vec3(.751,.574,.31),wear);
        vec3 c=alloy.x<.5?rock:alloy.x<1.5?metal*.62:alloy.x<2.5?wax:metal*1.22;
        diffuseColor.rgb=c*alloy.y*alloy.z;
        roughnessFactor=alloy.x>.5?.41:.82;
        metalnessFactor=alloy.x>.5?.326:.0;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 warmth=vec3(.157,.052,.009)*(alloy.w+.33*bleed)*(wear+.22);
        outgoingLight=air(outgoingLight+warmth,vPlace);
        #include <opaque_fragment>
      `);
  };
  bronze.customProgramCacheKey=()=>'reliquary-bronze';
  const pieces=masonry.geometry(T);
  pieces.setAttribute('pivot',new T.Float32BufferAttribute(pivots,3));
  const props=add(new T.Mesh(pieces,bronze),'Watchfires, gilt standards and broken ashlar');
  props.receiveShadow=props.castShadow=true;

  const fires=new T.BufferGeometry();
  const centres=[],power=[];
  for(const [x,y,z,h,q] of fire){
    centres.push(x,y+h*.52,z);power.push(h,q);
  }
  fires.setAttribute('position',new T.Float32BufferAttribute(centres,3));
  fires.setAttribute('heat',new T.Float32BufferAttribute(power,2));
  const sparks=shader(shared+cutVert+`
    uniform vec2 uFrame;
    attribute vec2 heat;
    varying vec3 wick;
    void main(){
      float phase=uTime*5.52+heat.y*71.;
      float brightness=.8+.149*sin(phase)+.073*sin(phase*2.742);
      vec3 p=position;
      p.x+=heat.x*(.071*sin(phase*.614)-.192);
      wick=vec3(phase,brightness,smoothstep(.78,2.48,length(uEye-p))*(1.-aperture(p.xz,.68)));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      float projected=heat.x*uUnit*uFrame.y*projectionMatrix[1][1]/max(.023,gl_Position.w);
      gl_PointSize=clamp(projected*2.97*brightness,4.88,214.);
    }
  `,`
    varying vec3 wick;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float d=length(p);
      if(d>.499)discard;
      float k=wick.x;
      float wind=(.083-p.y)*(.28+.131*sin(k+p.y*17.));
      float flame=length(vec2((p.x+wind)*23.4,p.y*10.6));
      float source=1.-smoothstep(.12,1.23,flame);
      float halo=pow(1.-2.*d,4.3);
      vec3 gold=vec3(1.,.208,.028)*halo*.392;
      vec3 white=vec3(1.,.616,.204)*source*1.13;
      gl_FragColor=vec4(white+gold,wick.y*wick.z);
      #include <colorspace_fragment>
    }
  `,{transparent:true,depthWrite:false,blending:T.AdditiveBlending});
  add(new T.Points(fires,sparks),'Last lights').renderOrder=6;
  heat.needsUpdate=true;
}

