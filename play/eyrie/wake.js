import {smooth,sequence,clamp,TAU} from './relief.js';

// A finite instanced pool. New motion events update the launch attributes,
// the GPU evaluates the trails and ballistic arcs over their short lifetimes.
export function wake(E){
  const {T,uniform:U,land,material,mesh}=E;
  const r=sequence(98749);
  const N=E.low?164:312;
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  g.setIndex([0,1,2,0,2,3]);
  const attr=name=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(N*4),4);
    a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);
    return a;
  };
  const start=attr('launch'),course=attr('course'),size=attr('size');
  const shader=material(`
    attribute vec4 launch,course,size;
    uniform float uTime;
    uniform vec3 uEye,uSun;
    varying vec2 vUV;
    varying vec4 vData;
    varying vec3 vTone;
    void main(){
      float dt=uTime-launch.w;
      float age=dt/max(.001,course.w);
      if(age<.0||age>1.||size.x<.001){
        gl_Position=vec4(0.,0.,2.,1.);
        return;
      }
      float seed=size.z;
      float grit=size.w;
      float width=size.x;
      vec3 p=launch.xyz;
      float phase=seed*31.+age;
      vec2 scatter=course.xz;
      if(grit>.5){
        p.xz+=scatter*dt;
        p.y+=course.y*dt-5.27*dt*dt;
        width*=1.-age*.249;
      }else{
        p.xz+=scatter*(1.-exp(-age*2.78));
        p.xz+=vec2(.913,.27)*age*age+vec2(.061*sin(phase*2.3),.091*cos(phase))*age;
        p.y+=course.y*age*(1.973-.843*age);
        width*=.361+age*1.08;
      }
      vec3 toEye=uEye-p;
      float s=max(.0,dot(-normalize(toEye),uSun));
      vec4 q=viewMatrix*vec4(p,1.);
      vec2 corner=position.xy;
      float angle=grit>.5?phase*6.411:seed*.61+age*.17-.463;
      float c=cos(angle),b=sin(angle);
      vec2 radial=corner*vec2(1.,grit>.5?.647:.57);
      q.xy+=mat2(c,b,-b,c)*radial*width;
      float fade=smoothstep(.0,.074,age)*(1.-smoothstep(.234,1.,age));
      vData=vec4(grit,fade*size.y,age,seed);
      vUV=.5+.5*corner;
      vTone=mix(vec3(.187,.147,.098),vec3(.486,.41,.331),seed*.467+.533*s);
      gl_Position=projectionMatrix*q;
    }
  `,`
    varying vec2 vUV;
    varying vec4 vData;
    varying vec3 vTone;
    uniform sampler2D uMist;
    void main(){
      vec3 color=vTone;
      vec2 pos=2.*vUV-1.;
      float a=vData.y;
      if(vData.x>.5){
        float inside=dot(pos,pos)+.342*pos.x*pos.y;
        a*=1.-smoothstep(.68,.979,inside);
        color*=.176+.56*vData.w;
      }else{
        float cloud=texture2D(uMist,vUV).r;
        float core=pow(max(0.,1.-dot(pos,pos)),3.);
        a*=sqrt(cloud)*.879+.268*core;
      }
      gl_FragColor=vec4(color,clamp(a,0.,.97));
      #include <colorspace_fragment>
    }
  `,{transparent:true,depthWrite:false});
  const mark=mesh(g,shader,'Weight in the ash',false);
  mark.renderOrder=20;
  mark.frustumCulled=false;
  mark.visible=false;
  g.instanceCount=N;
  let cursor=0,expires=-1,lastWash=-10,lastUpdate=-10;
  function put(x,y,z,t,u,v,w,dt,radius,opacity,grit=false){
    start.setXYZW(cursor,x,y,z,t);
    course.setXYZW(cursor,u,v,w,dt);
    size.setXYZW(cursor,radius,opacity,r(),grit?1:0);
    cursor=(cursor+1)%N;
    expires=Math.max(expires,t+dt);
  }
  function send(){
    start.needsUpdate=true;course.needsUpdate=true;size.needsUpdate=true;
    mark.visible=true;
  }
  function step(point,forward,pressure=1,rear=false){
    if(!point)return;
    const t=U.uTime.value;
    const x=point.x,z=point.z,y=land.heightAt(x,z);
    if(y<-.651||point.y-y>1.41)return;
    const scale=.42+.57*clamp(Number.isFinite(pressure)?pressure:1);
    const dir=Math.atan2(forward?.x||0,forward?.z??1);
    const count=(E.low?3:6)+(rear?1:0);
    for(let i=0;i<count;i++){
      const a=dir+r(1,5.32),c=Math.cos(a),s=Math.sin(a);
      const dt=r(.529,.932)*scale;
      const speed=r(.186,.953)*scale;
      put(x+.166*s,y+.017,z+.166*c,t+r(0,.057),s*speed,r(.098,.327)*scale,c*speed,dt,
        r(.406,.719)*scale,scale*r(.311,.631));
    }
    for(let i=0;i<(E.low?4:10);i++){
      const a=r(0,TAU),c=Math.cos(a),s=Math.sin(a),speed=r(.359,2.27)*scale,v=r(.37,1.36)*scale;
      put(x+.132*s,y+.01,z+.144*c,t+r(0,.066),s*speed,v,c*speed,v/5.27,r(.009,.037)*scale,r(.52,.966),true);
    }
    send();
  }
  function wash(point,radius=8,strength=1){
    if(!point)return;
    const t=U.uTime.value;
    if(t>lastWash&&t-lastWash<.076)return;
    lastWash=t;
    const x=point.x,z=point.z;
    const power=clamp(strength,.04,1.6),spread=clamp(radius,1.1,18);
    const count=E.low?19:39;
    for(let i=0;i<count;i++){
      const a=TAU*(i+r(-.37,.39))/count,c=Math.cos(a),s=Math.sin(a);
      const d=spread*r(.115,.476);
      const px=x+s*d,pz=z+c*d,y=land.heightAt(px,pz);
      const long=spread*r(.337,.851);
      const high=r(.31,.83)*power*(.636+.072*spread);
      const dt=r(.897,1.547);
      put(px,y+.067,pz,t+d*.021+r(0,.036),long*s,high,long*c,dt,r(.132,.238)*spread,r(.288,.497)*power);
    }
    for(let i=0;i<(E.low?36:88);i++){
      const a=r(0,TAU),c=Math.cos(a),s=Math.sin(a);
      const d=r(.181,.53)*spread;
      const speed=r(1.09,6.33)*power,v=r(.831,3.5)*power;
      const px=x+d*s,pz=z+d*c;
      put(px,land.heightAt(px,pz)+.061,pz,t+r(0,.149),s*speed,v,c*speed,v/5.27,r(.017,.068),r(.59,.961),true);
    }
    send();
  }

  // Feet mark the underside of the four pads. Lower pads leave a tight
  // contact and a second soft occlusion under the metatarsus. Elevation
  // attenuates both continuously so a lifting claw never paints the rock.
  function contacts(feet,body,forward){
    let x=0,y=0,z=0,n=0;
    for(let i=0;i<4;i++){
      const p=feet?.[i];
      const f=U.uFeet.value[i];
      if(!p){f.w=0;continue;}
      const floor=land.heightAt(p.x,p.z);
      const gap=Math.max(.0,p.y-floor);
      f.set(p.x,p.y,p.z,1.-smooth(.018,.431,gap));
      x+=p.x;y+=p.y;z+=p.z;n++;
    }
    if(forward){
      const d=Math.hypot(forward.x,forward.z);
      if(d>.0001)U.uHeading.value.set(forward.x/d,forward.z/d);
    }
    if(body){x=body.x;y=body.y;z=body.z;}
    else if(n){x/=n;y/=n;z/=n;}
    else {U.uHull.value.w=0;return;}
    const weight=1-smooth(.0,2.4,Math.max(0,y-land.heightAt(x,z)));
    U.uHull.value.set(x,y,z,weight);
  }
  function update(t){
    if(t<lastUpdate-.25){
      size.array.fill(0);size.needsUpdate=true;
      expires=lastWash=-10;
    }
    mark.visible=t<=expires;
    lastUpdate=t;
  }
  return {update,contacts,step,wash};
}
