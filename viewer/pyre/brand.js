import * as T from 'three'
const V=(...a)=>new T.Vector3(...a)
const clip=x=>Math.max(0,Math.min(1,x))
const quad=`
 attribute vec4 init;
 attribute vec4 plume;
 attribute vec4 body;
 uniform float t;
 varying vec2 uv0;
 varying vec3 location;
 varying vec4 tags;
 void main(){
   uv0=uv*2.-1.;
   float age=t-init.w, life=body.x;
   if(age<0.||age>life||life<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
   float d=age/life;
   tags=vec4(d,body.w,plume.w,body.z);
   vec3 v=plume.xyz;
   vec3 p=init.xyz;
   #ifdef GROUND
     vec2 along=normalize(v.xz+vec2(.00001));
     p.xz+=mat2(along,vec2(along.y,-along.x))*(uv0*body.y);
     p.y+=.016;
     location=p;
     tags.x=age;
     gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   #else
    float kind=plume.w;
    float brake=kind>1.5?1.12:2.6;
    float f=1.-exp(-age*brake);
    float gust=body.z*31.+2.4*age;
    vec3 path=p+v*(f/brake);
    float grav=kind>1.5?4.9:kind>.5?.02:1.65;
    path.y+=age*age*(.06-grav);
    path.xz+=vec2(cos(gust),sin(gust*.71))*age*age*.68;
    vec4 cam=viewMatrix*vec4(path,1.);
    vec3 vel=mat3(viewMatrix)*(v*(1.-f)-vec3(0.,grav*age*2.,0.));
    vec2 h=normalize(vel.xy+vec2(.00002));
    vec2 ortho=vec2(h.y,-h.x);
    float len=length(vel.xy),size=body.y;
    if(kind>1.5){
     cam.xy+=h*uv0.y*(min(.132,len*.0078)+size)+ortho*size*uv0.x;
    }else{
     float a=body.z*24.+age*(.9+body.z*1.46);
     mat2 rot=mat2(cos(a),sin(a),-sin(a),cos(a));
     cam.xy+=rot*uv0*size*(.45+1.53*sqrt(d));
    }
    location=path;
    gl_Position=projectionMatrix*cam;
   #endif
 }`
const vary=`
 precision highp sampler3D;
 uniform highp sampler3D volume;
 uniform float film;
 uniform float t;
 varying vec2 uv0;
 varying vec3 location;
 varying vec4 tags;
 float rand(vec3 p){return texture(volume,p/64.).r;}
 float puff(vec3 p){
   return .55*rand(p)+.28*rand(p.yzx*2.36+3.41)+.153*rand(p.zxy*5.06)+.091*rand(p*12.6);
 }`
const stain=vary+`
 void main(){
   float r=length(uv0);
   if(r>1.)discard;
   float age=tags.x;
   vec2 p=location.xz;
   float grain=puff(vec3(p*.96,1.5));
   float cut=.52-r+.34*(grain-.53);
   #ifdef CHAR
    float a=smoothstep(-.442,.15,cut)*smoothstep(0.,mix(.32,.05,film),age)*(1.-smoothstep(4.8,7.8,age));
    vec3 color=mix(vec3(.069,.034,.022),vec3(.24,.095,.043),grain);
    color=mix(color,vec3(.479,.138,.055)+grain*vec3(.245,.175,.153),film);
    gl_FragColor=vec4(color,a*mix(.57,.39,film)*tags.y);
   #else
    float fil=puff(vec3(p*mix(4.7,6.35,film),t*2.16));
    float alive=(1.-smoothstep(.42,3.8,age))*(1.-.6*smoothstep(.0,3.31,age));
    float energy=alive*smoothstep(-.17,.53,cut+mix(.37,.66,film)*(fil-.44))*(.77+.78*fil);
    energy=mix(energy,energy/max(.09,alive),film*.902);
    float arc=exp(-r*r*4.)*alive;
    vec3 col=mix(vec3(1.,.078,.008),vec3(1.,.42,.045),smoothstep(.22,.62,energy));
    col=mix(col,vec3(1.,.82,.32)-film*vec3(0.,.164,.124),smoothstep(.74,1.3,energy));
    gl_FragColor=vec4(col,clamp(mix(.137,.163,film)*energy+.041*arc,0.,1.)*tags.y);
   #endif
 }`
const ash=vary+`
 void main(){
   float d=tags.x,r=length(uv0),intensity=tags.y,kind=tags.z,seed=tags.w;
   if(r>=1.||location.y<-.018&&(film>.5||kind<1.))discard;
   if(kind>1.5){
     float k=smoothstep(.0,.054,d)*(1.-smoothstep(.19,.876,d));
     float alpha=(1.-smoothstep(.12,.9,r))*(1.-.32*cos(53.*d+seed))*k;
     vec3 c=mix(vec3(1.,.92,.57),vec3(1.,.196,.03),d);
     gl_FragColor=vec4(c,alpha*intensity);
   }else{
     float q=puff(vec3(uv0*2.34+seed*9.2,d*3.4+seed*21.81));
     float a=1.-r*1.34+(q-.5)*1.16;
     if(a<0.)discard;
     float f=smoothstep(.0,.18,d)*(1.-smoothstep(.21,1.,d));
     #ifdef STEAM
      vec3 c=mix(vec3(.066,.046,.04),vec3(.416,.337,.304),q);
      c+=vec3(.54,.124,.024)*(1.-d)*(1.-d);
      gl_FragColor=vec4(c,smoothstep(.04,.68,a)*f*intensity);
     #else
      float flame=clamp(a-.61*d+.16,0.,1.);
      vec3 c=mix(vec3(1.,.109,.012),vec3(1.,.582,.065),smoothstep(.14,.63,flame));
      c=mix(c,vec3(1.,.953,.67),smoothstep(.64,1.,flame));
      gl_FragColor=vec4(c,.92*f*intensity*flame);
     #endif
   }
 }`
function batch(group,u,n,list){
 const g=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
 const columns=['init','plume','body'].map(name=>{
   const buffer=new T.InstancedBufferAttribute(new Float32Array(4*n),4)
   buffer.setUsage(T.DynamicDrawUsage)
   g.setAttribute(name,buffer)
   return buffer
 })
 g.instanceCount=0
 const meshes=list.map(([name,order,fragmentShader,defines,additive])=>{
   const mat=new T.ShaderMaterial({vertexShader:quad,fragmentShader,defines,uniforms:u,transparent:true,
    blending:additive?T.AdditiveBlending:T.NormalBlending,depthWrite:false,toneMapped:false})
   const mesh=new T.Mesh(g,mat)
   mesh.name=name;mesh.renderOrder=order;mesh.frustumCulled=false
   group.add(mesh);return mesh
 })
 let cursor=0,dirty=false,until=-1
 return {
  emit(point,vel,born,life,size,kind,seed,intensity){
   until=Math.max(until,born+life)
   const k=cursor++%n
   columns[0].setXYZW(k,point.x,point.y,point.z,born)
   columns[1].setXYZW(k,vel.x,vel.y,vel.z,kind)
   columns[2].setXYZW(k,life,size,seed,intensity)
   g.instanceCount=Math.min(cursor,n);dirty=true
  },
  draw(time,enabled){
   for(let m of meshes)m.visible=enabled&&time<=until
   if(!dirty)return
   for(let a of columns)a.needsUpdate=true
   dirty=false
  },
  reset(){cursor=0;until=-1;g.instanceCount=0;dirty=false}
 }
}
export function makeBrand(group,volume,film=false){
 const clock={value:0},u={t:clock,volume:{value:volume},film:{value:film?1:0}}
 const ground=batch(group,u,768,[['Burnt earth',40,stain,{GROUND:1,CHAR:1},false],['Cinders',42,stain,{GROUND:1},true]])
 const motes=batch(group,u,7200,[['Furnace sparks',49,ash,{},true]])
 const cloud=batch(group,u,680,[['Rising ash',44,ash,{STEAM:1},false]])
 const hot=batch(group,u,2450,[['Flame crowns',46,ash,{},true]])
 let seed=18737184,prev=-100
 const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296
 const v=V(),p=V(),old=V(),dir=V()
 // Heat continues to loft grains off the leading edge. Keep separate
 // fixed-time emissions so scrubbing the authored arc is deterministic.
 function afterglow(arc,t){
   const frame=t*24
   if(frame<55||frame>120)return
   for(const point of arc){
     const age=(frame-point.t)/24
     if(age<.018||age>2.65||r()>.57*Math.exp(-.589*age))continue
     const a=r()*6.283,l=r()*1.07
     const dx=Math.sin(a),dz=Math.cos(a)
     v.copy(point.p);v.x+=dx*l;v.z+=dz*l;v.y+=.037
     dir.set(dx*.81+.35,1.47+3.77*r(),dz*.61)
     const q=(.38+.84*r())*(1.-.37*age)
     motes.emit(v,dir,t,.45+.68*r(),.009+.019*r(),2,r(),q)
     if(r()<.118){
       dir.y*=.71
       hot.emit(v,dir,t,.24+.31*r(),.137+.306*r(),1,r(),q*.16)
     }
   }
 }
 function hit(at,axis,t,strength,floor){
    const span=at.distanceTo(old)
    if(t-prev<.043&&span<.21)return
    const fresh=span>2||t-prev>.1
    const count=fresh?1:Math.min(7,Math.ceil(span/.24)||1)
    for(let i=1;i<=count;i++){
     p.lerpVectors(old,at,i/count)
     const intensity=strength*(span<.15?.45:.93)
     if(floor){
      p.y=.012
      ground.emit(p,axis,t,8,film?1.85+.33*r():1.96+.52*r(),0,r(),intensity)
     }
     for(let j=0;j<9;j++){
       const k=r(),angle=r()*6.283
       dir.set(Math.cos(angle),0,Math.sin(angle))
       const lift=(1.15+5.22*r())*(1.-k*.57)
       const w=r()
       const point=v.copy(p).addScaledVector(dir,k*1.16)
       dir.multiplyScalar(r()*2).addScaledVector(axis,r()*2.08);dir.y=lift
       hot.emit(point,dir,t,.25+.38*w,(film?.23:.27)+r()*.44,1,r(),intensity*(.139+.263*r())*(film?.37:1))
     }
     for(let j=0;j<(film?44:18);j++){
       const a=r()*6.283,l=r(),k=.46+5.21*r()
       dir.set(Math.sin(a)*k,r()*7+1.12,Math.cos(a)*k).addScaledVector(axis,r()*3.9)
       dir.y=film?1.22+Math.pow(r(),.81)*5.02:Math.abs(dir.y)
       v.copy(p).addScaledVector(dir,l*.125)
       motes.emit(v,dir,t,.63+1.08*r(),(film?.0113:.0075)+.016*r(),2,r(),strength*(.28+r()*.7))
     }
     dir.set(r()-.18,1.52+r()*2.8,r()-.5)
     cloud.emit(p,dir,t,1.45+r()*1.55,.72+1.25*r(),1,r(),.097*strength)
    }
    old.copy(at);prev=t
 }
 function trail(shot,d,t,strength){
   const {origin,axis}=shot
   v.copy(origin).addScaledVector(axis,d);v.y+=shot.tilt*d*d
   const k=.079+.074*d
   const a=r()*6.283
   const b=1.03+r()*.29
   v.x+=Math.sin(a)*b*k;v.z+=Math.cos(a)*b*k;v.y+=Math.cos(a-.98)*k
   dir.copy(axis).multiplyScalar(7.+r()*10)
   dir.y+=1.36+r()*2.34
   motes.emit(v,dir,t,.14+r()*.52,.006+.016*r(),2,r(),strength*(.45+r()*.54))
   if(r()<.53)hot.emit(v,dir,t,.145+r()*.16,k*(.24+.55*r()),1,r(),strength*.157)
   if(d>4&&r()<.155){
    dir.multiplyScalar(.45);dir.y=1.24+1.33*r()
    cloud.emit(v,dir,t,.46+r()*.93,k*.93,1,r(),strength*.155)
   }
 }
 function update(t,enable){
   clock.value=t
   ground.draw(t,true);hot.draw(t,true);cloud.draw(t,enable&&!film);motes.draw(t,enable)
 }
 function reset(){for(const m of [ground,motes,cloud,hot])m.reset();seed=18737184;prev=-100}
 return {hit,trail,afterglow,update,reset}
}
