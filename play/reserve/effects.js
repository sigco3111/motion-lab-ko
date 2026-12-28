/**
 * Ground reactions and air motion. Every live contact has one slice of a
 * fixed ring buffer. Reusing the oldest slice bounds memory and draw calls.
 */
export function wildlifeEffects({T,animal,unit,uniforms,shader,shared,renderer,add,seeded}){
  const hot=animal==='Caldera',wolf=animal==='Votive',bell=animal==='Widow';
  const ash=wolf||bell, rand=seeded(1647), tau=Math.PI*2;
  const clamp=x=>Math.min(Math.max(x,0),1);
  const ease=(a,b,t)=>{t=clamp((t-a)/(b-a));return t*t*(3-2*t)};
  const screen={value:new T.Vector2()};
  Object.assign(uniforms,{
    uFrame:screen,uGlyph:{value:hot?1:bell?2:wolf?3:0},
    uAsh:{value:ash?1:0}
  });
  const optics=shared+`
    uniform vec2 uFrame;
    uniform float uAsh,uGlyph;
    float metres(float lengthM,float clipW){
      return max(1.,.5*lengthM*uUnit*projectionMatrix[1][1]*uFrame.y/max(clipW,.02));
    }
  `;
  const extra=shared+`
    uniform float uAsh,uGlyph;
  `;
  const trans={transparent:true,depthWrite:false};
  function buffer(count,fields,indices){
    const g=new T.BufferGeometry();
    for(const [key,dim] of Object.entries(fields)){
      const attr=new T.BufferAttribute(new Float32Array(count*dim),dim);
      attr.setUsage(T.DynamicDrawUsage);
      g.setAttribute(key,attr);
    }
    if(indices)g.setIndex(indices);
    return g;
  }
  function item(mesh,name,order){
    add(mesh,name);mesh.frustumCulled=false;mesh.renderOrder=order;return mesh;
  }
  function update(){renderer.getDrawingBufferSize(screen.value)}

  // Amber motes in the rainforest. On the high pass, light intermittent
  // spindrift streaks across the shelf. All travel in world space.
  const n=ash?1550:hot?508:976;
  const specks=buffer(n,{position:3,mote:3});
  for(let i=0;i<n;i++){
    specks.attributes.position.setXYZ(i,rand(),rand(),rand());
    specks.attributes.mote.setXYZ(i,rand(),rand(),rand());
  }
  item(new T.Points(specks,shader(optics+`
    attribute vec3 mote;
    varying vec4 emission;
    varying float offset;
    void main(){
      float phase=mote.x*6.28318;
      float speed=mix(.073,.41,mote.z);
      float velocity=mix(.48,.121,uWarm)-.72*uAsh;
      float k=phase+uTime*(.6+mote.y*.92);
      vec3 p=position;
      p.x=fract(p.x+velocity*uTime*(.54+speed)/36.);
      float fall=mix(-.32,.028,uWarm+uAsh*.65);
      p.y=fract(p.y+fall*uTime*(.38+speed)/5.2);
      p*=vec3(36.,5.2,36.);
      p.xz-=18.;
      p+=vec3(.21*sin(k),.108*cos(k*.81),.195*sin(k*.617));
      vec3 ray=p-uEye;float d=length(ray);
      float glow=pow(direct(ray/max(.07,d)),2.);
      float intensity=(.34+.57*glow)*(.46+.54*abs(cos(k*1.3)));
      intensity*=smoothstep(.67,1.8,d)*(1.-smoothstep(6.,15.,d));
      intensity*=smoothstep(.04,.44,p.y)*(1.-smoothstep(4.,5.23,p.y));
      vec3 cold=mix(vec3(.56,.72,.93),vec3(1.,.861,.69),mote.y);
      vec3 gold=mix(vec3(.62,.34,.036),vec3(1.,.78,.35),mote.y);
      vec3 halo=mix(cold,gold,uWarm+uAsh);
      vec3 starlight=mix(vec3(1.,.5,.22),vec3(.62,.82,1.),step(.34,mote.x));
      emission=vec4(mix(halo,starlight,uAsh),intensity+.21*uAsh*intensity);
      float w=mix(.003,.017,square(mote.y));
      offset=k;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=clamp(metres(w,gl_Position.w)*(1.+2.42*uAsh),1.4,10.+8.*uAsh);
      if(intensity<.008)gl_Position.x=3.*gl_Position.w;
    }
  `,extra+`
    varying vec4 emission;
    varying float offset;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float r2=dot(p,p);
      if(r2>.25)discard;
      float core=exp(-r2*17.);
      float star=exp(-48.*abs(p.x*p.y)-r2*14.)*(.38+.31*cos(offset*1.3));
      gl_FragColor=vec4(emission.rgb,(core+star*uAsh)*emission.a);
      #include <colorspace_fragment>
    }
  `,{...trans,blending:T.AdditiveBlending})),ash?'Star flecks':hot?'Pollen':'Ice crystals',8);

  // Separate turbulent volumes between the last outcrops and two layers of
  // mist closer to the shelf. Their three dimensional placement gives each
  // layer a different parallax without coupling movement to camera yaw.
  const ribbons=ash?48:30;
  const mistIndex=[];
  for(let i=0;i<ribbons;i++){
    const j=i*4;mistIndex.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const mist=buffer(4*ribbons,{position:3,fogStrip:4},mistIndex);
  for(let i=0;i<ribbons;i++){
    const a=tau*(i/ribbons*3.82+rand()*.047);
    const x=Math.sin(a),z=-Math.cos(a),near=i%3===0;
    const r=(near?ash?8.9:12.8:17.3)+rand()*(near?2.36:3.8);
    const w=(near?3.4:4.6)+rand()*3.07;
    const h=(near?.44:2.47)+rand()*(near?.58:2.8),phase=rand()*68;
    const strength=(near?.16:.285)*(.55+.65*rand());
    for(let k=0;k<4;k++){
      const u=k%2,v=k>>1,f=(u-.5)*w*2;
      mist.attributes.position.setXYZ(i*4+k,x*r-z*f,v*h-(near?.087:.71),z*r+x*f);
      mist.attributes.fogStrip.setXYZW(i*4+k,u,v,phase,strength);
    }
  }
  item(new T.Mesh(mist,shader(shared+`
    attribute vec4 fogStrip;
    varying vec4 stripe;
    varying vec3 p;
    void main(){
      p=position;stripe=fogStrip;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }
  `,extra+`
    varying vec4 stripe;
    varying vec3 p;
    void main(){
      vec3 ray=p-uEye;
      float d=length(ray);
      float glow=pow(direct(ray/d),3.);
      vec2 q=vec2(.39*p.x+.23*p.z,1.9*p.y)+stripe.z;
      float n=weather(q-vec2(.127-.25*uAsh,.017)*uTime);
      float fine=weather(q*1.84-.29*uTime);
      float density=smoothstep(.22,.79,.78*n+.22*fine);
      vec2 shape=vec2(2.*stripe.x-1.,stripe.y+.25*(.5-n));
      float edge=max(0.,1.-shape.x*shape.x);
      float alpha=stripe.w*edge*edge*density*(1.-smoothstep(.04,.96,shape.y));
      alpha*=smoothstep(2.8,9.,d)*(1.+.63*uAsh);
      vec3 mist=mix(uFog,vec3(.85,.733,.54),uWarm*.52);
      mist+=glow*vec3(.61,.34,.109);
      gl_FragColor=vec4(mist,alpha);
      #include <colorspace_fragment>
    }
  `,{...trans,side:T.DoubleSide,forceSinglePass:true})), 'Valley mist',1);

  // Impressions are signed-distance glyphs. The raised lip catches light
  // opposite the deep edge. In a puddle a pair of capillary waves displace
  // the reflected light instead of stamping a dry track.
  const count=36, perImpact=18;
  const quads=[];
  for(let i=0;i<count;i++){
    const j=i*4;
    quads.push(j,j+1,j+2,j+2,j+1,j+3);
  }
  const tracks=buffer(count*4,{position:3,foot:4,ink:3},quads);
  const spray=buffer(count*perImpact,{position:3,impulse:4,dust:4});
  for(let i=0;i<count*4;i++)tracks.attributes.foot.setZ(i,-100);
  for(let i=0;i<count*perImpact;i++)spray.attributes.dust.setX(i,-100);
  item(new T.Mesh(tracks,shader(shared+`
    attribute vec4 foot;
    attribute vec3 ink;
    varying vec4 marker;
    varying vec3 substrate;
    void main(){
      marker=vec4(foot.xy,uTime-foot.z,foot.w); substrate=ink;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }
  `,extra+`
    varying vec4 marker;
    varying vec3 substrate;
    float ellipse(vec2 p,vec2 centre,vec2 scale){
      return (length((p-centre)/scale)-1.)*min(scale.x,scale.y);
    }
    float digit(vec2 p,vec2 a,vec2 b,float base,float end){
      vec2 bone=b-a;
      float f=clamp(dot(p-a,bone)/dot(bone,bone),0.,1.);
      return length(p-mix(a,b,f))-mix(base,end,f);
    }
    float paw(vec2 p){
      float pad=ellipse(p,vec2(0.,-.224),vec2(.364,.252));
      pad=min(pad,ellipse(abs(p.x)*vec2(1.,0.)+vec2(0.,p.y),vec2(.24,-.33),vec2(.144,.162)));
      pad=max(pad,-ellipse(p,vec2(0.,-.508),vec2(.087,.084)));
      vec2 inner=vec2(abs(p.x),p.y+.051*sign(p.x));
      float finger=ellipse(inner,vec2(.152,.304),vec2(.122,.18));
      vec2 side=vec2(abs(p.x)-.18*p.y,p.y-.029*sign(p.x));
      float outer=ellipse(side,vec2(.393,.153),vec2(.101,.147));
      float result=min(pad,min(finger,outer));
      if(uGlyph>2.5){
        result=min(result,digit(inner,vec2(.149,.467),vec2(.126,.68),.047,.004));
        result=min(result,digit(side,vec2(.40,.282),vec2(.363,.441),.042,.005));
      }
      return result;
    }
    float talon(vec2 p){
      float base=ellipse(p,vec2(0.,-.221),vec2(.152,.238));
      float inner=digit(p,vec2(.024,-.066),vec2(.008,.52),.103,.069);
      float tip=digit(p,vec2(.009,.47),vec2(-.017,.718),.066,.004);
      vec2 side=vec2(abs(p.x),p.y+.054*sign(p.x));
      float outer=digit(side,vec2(.032,-.178),vec2(.331,.231),.103,.056);
      float sideTip=digit(side,vec2(.31,.21),vec2(.411,.413),.066,.005);
      return min(min(base,min(inner,tip)),min(outer,sideTip));
    }
    void main(){
      vec2 p=marker.xy;
      float age=marker.z;
      if(age<0.||age>15.)discard;
      float snow=substrate.x,water=substrate.y;
      float strength=marker.w;
      vec3 colour;float alpha;
      if(water>.53){
        float r=length(p);
        float wave=(r-age*1.76)*37.;
        float line=cos(wave)*.5+.5;
        float amplitude=exp(-abs(wave*.113))*smoothstep(0.,.21,age)*(1.-smoothstep(.19,1.,age));
        alpha=amplitude*.48*strength;
        colour=mix(vec3(.035,.043,.02),vec3(.91,.73,.51),line*line);
      }else{
        float d=uGlyph==1.?talon(p):uGlyph==2.?digit(p,vec2(0.,-.224),vec2(.013,.21),.109,.031):paw(p);
        d+=.024*(vnoise(p*26.)-.5);
        float width=clamp(.44*fwidth(d),.011,.074);
        float hollow=1.-smoothstep(-width,width,d);
        float lip=1.-smoothstep(.002,.059+width,abs(d-.045));
        float shade=smoothstep(.0,.03,dFdx(d)+.75*dFdy(d));
        float rise=(.2+.76*shade)*lip;
        vec3 soil=mix(vec3(.031,.018,.012),vec3(.02,.025,.034),snow);
        vec3 edge=mix(vec3(.31,.19,.09),vec3(.83,.849,.97),snow);
        colour=mix(soil,edge,rise);
        float duration=mix(5.4,13.4,max(snow,uWarm));
        alpha=(hollow+.47*lip)*mix(.34,.83,max(snow,uWarm*.8))*strength;
        alpha*=smoothstep(.0,.093,age)*(1.-smoothstep(duration*.43,duration,age));
      }
      if(alpha<.012)discard;
      gl_FragColor=vec4(colour,clamp(alpha,0.,.87));
      #include <colorspace_fragment>
    }
  `,{...trans,side:T.DoubleSide,forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})),'Tracks',.2);

  item(new T.Points(spray,shader(optics+`
    attribute vec4 impulse,dust;
    varying vec4 mot;
    void main(){
      float dt=uTime-dust.x;
      float t=clamp(dt/dust.y,0.,1.);
      vec3 p=position;
      float cloud=step(2.5,dust.z);
      float rise=sin(t*3.14159265);
      float drag=mix(t*(2.-t),t,cloud);
      p.xz+=impulse.xz*drag;
      p.y+=mix(4.*impulse.y*t*(1.-t),impulse.y*t,cloud);
      p.x+=cloud*dt*.18;
      float alpha=pow(1.-t,1.65)*smoothstep(.0,.09,t);
      mot=vec4(dust.z,dust.w,alpha,t);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      float width=impulse.w*(1.+cloud*1.83*t);
      gl_PointSize=clamp(metres(width,gl_Position.w),1.26,107.);
      if(dt<0.||t>=1.)gl_Position.x=3.*gl_Position.w;
    }
  `,extra+`
    varying vec4 mot;
    void main(){
      vec2 p=gl_PointCoord-.5;
      float r2=dot(p,p);
      if(r2>.25)discard;
      float type=mot.x, s=mot.y;
      float alpha=mot.z;
      vec3 col;
      if(type<2.5){
        float rim=1.-smoothstep(.05,.235,r2);
        col=type<.5?vec3(.117,.063,.028):type<1.5?vec3(.88,.9,.94):vec3(.844,.672,.431);
        col=mix(col,col*1.41,step(.074,p.x+p.y));
        alpha*=rim*.84;
      }else{
        float w=weather(p*3.+vec2(mot.w*.7,s*51.));
        alpha*=.46*exp(-r2*16.)*smoothstep(.055,.82,w);
        col=type>3.5?vec3(.67,.754,.86):mix(vec3(.51,.33,.181),vec3(.29,.27,.29),uAsh);
      }
      gl_FragColor=vec4(col,alpha);
      #include <colorspace_fragment>
    }
  `,trans)),'Displaced sediment',7);

  // Sample the same wrapped value-noise table as the ground shader. The
  // footprint state is fixed at the impact, even after the camera moves.
  const field=uniforms.uNoise.value.image.data;
  function sample(x,z){
    const i=Math.floor(x),j=Math.floor(z);
    const a=x-i,b=z-j;
    const ix=i&255,iz=j&255,jx=(i+1)&255,jz=(j+1)&255;
    const near=field[ix+iz*256]*(1-a)+field[jx+iz*256]*a;
    const far=field[ix+jz*256]*(1-a)+field[jx+jz*256]*a;
    return (near*(1-b)+far*b)/255;
  }
  function cloud(x,z){
    return sample(x,z)*.625+sample(2.94*(.866*x+.5*z),2.94*(.866*z-.5*x))*.25+sample(x*8.1,z*8.1)*.125;
  }
  let slot=0;
  function step(point,forward,pressure=1,back=false){
    if(!point||!forward)return;
    const x=point.x/unit,z=point.z/unit;
    if(x*x+z*z>13.6*13.6)return;
    const f=pressure==null?1:clamp(pressure),now=uniforms.uTime.value;
    const yaw=Math.atan2(forward.x,forward.z);
    const dx=Math.sin(yaw),dz=Math.cos(yaw);
    const drift=cloud((x*.865-z*.5)*.19,(z*.865+x*.5)*.47);
    const freeze=cloud(x*.57,z*.57),fine=cloud(x*4.3,z*4.3);
    const snow=hot||ash?0:1-ease(.37,.48,drift*.64+freeze*.24+fine*.12+.018);
    const damp=ease(.29,.54,freeze)*(1-ease(.35,.56,drift));
    const water=hot?ease(.855,1.016,damp+fine*.25-.052):0;
    const splash=water>.53;
    const impact=.37+.63*f;
    const size=(hot?.184:wolf?.174:bell?.131:.111)*(back?.91:1);
    const span=splash?1.96:.859;
    const fp=tracks.attributes;
    for(let i=0;i<4;i++){
      const a=i%2?span:-span,b=i<2?-span:span;
      const k=slot*4+i;
      fp.position.setXYZ(k,x+size*(a*dz+b*dx),.0012,z+size*(b*dz-a*dx));
      fp.foot.setXYZW(k,a,b,now,impact);
      fp.ink.setXYZ(k,snow,water,back?1:0);
    }
    const sp=spray.attributes;
    for(let i=0;i<perImpact;i++){
      const k=slot*perImpact+i;
      const mist=i<4&&!splash;
      const type=mist?(snow>.4?4:3):(splash?2:snow>.35?1:0);
      const az=rand()*tau;
      const speed=(.22+.87*rand())*impact*size;
      const off=(.11+.34*rand())*size;
      const vx=Math.cos(az),vz=Math.sin(az);
      const travel=mist?speed:speed*(splash?2.4:1.91);
      const height=(mist?.46:rand()*(splash?1.36:.94))*impact*size;
      const life=mist?.47+.4*rand():Math.sqrt(height*unit*8/9.81);
      const w=mist?size*(.81+rand()):size*(.028+rand()*.063);
      sp.position.setXYZ(k,x+vx*off,.004,z+vz*off);
      sp.impulse.setXYZW(k,(vx-dx*.51)*travel,height,(vz-dz*.51)*travel,w);
      sp.dust.setXYZW(k,now+rand()*.038,Math.max(.09,life),type,rand());
    }
    for(const a of [fp.foot,fp.ink,fp.position,sp.impulse,sp.position,sp.dust])a.needsUpdate=true;
    slot=(slot+1)%count;
  }
  return {step,update};
}

