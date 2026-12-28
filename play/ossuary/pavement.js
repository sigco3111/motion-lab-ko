import {Masonry,random,tau} from './masonry.js';
import {air} from './daylight.js';

function stairs(T){
  const M=new Masonry(),r=random(2249);
  const key=(u,t,y)=>[Math.sin(t)*u,y,Math.cos(t)*u];
  M.face([-28,-.056,-28],[28,-.056,-28],[28,-.056,28],[-28,-.056,28],0,.234);
  // Each wedge has a dressed top, a worn sloping bevel and a deep inner
  // shoulder. The small irregularities are all below the animation plane.
  function slab(near,far,a,b,tint,style=1,trim=.024){
    const y=r(-.003,0),h=r(.008,.012),mean=.5*(near+far);
    const division=near<1.5?5:near<5?4:near<11?3:2;
    const taper=near<.1?.0001:trim;
    const outlines=[];
    for(let k=0;k<3;k++){
      const dx=k===2?trim:0;
      const z=k===0?-.051:k===1?y-h:y;
      const corners=[];
      const loft=(rad,theta,orientation)=>{
        const d=dx*r(.713,1.37);
        const t=theta+(orientation?1:-1)*d/Math.max(.61,rad);
        corners.push(key(rad,t,z));
      };
      const inner=near+(k===2?taper:0);
      loft(inner,a,true);
      loft(far-dx,a,true);
      for(let i=1;i<division;i++)corners.push(key(far-dx,a+(b-a)*i/division,z));
      loft(far-dx,b,false);loft(inner,b,false);
      for(let i=division-1;i>=1;i--)corners.push(key(inner,a+(b-a)*i/division,z));
      if(k>0){
        const old=outlines[k-1];
        for(let i=0;i<corners.length;i++){
          const j=(i+1)%corners.length;
          const side=k===1?0:style===3?3:2;
          M.face(old[i],old[j],corners[j],corners[i],side,tint*(k===1?.478:.811));
        }
      }
      outlines.push(corners);
    }
    const last=outlines.at(-1);
    const m=key(mean,.5*(a+b),y);
    const centre=M.put(m,style,tint,.5,.5);
    const list=last.map((p,i)=>M.put(p,style,tint,0,0));
    for(let i=0;i<list.length;i++)M.tri(centre,list[i],list[(i+1)%list.length]);
  }
  function course(lo,hi,count,offset,style=1){
    const delta=tau/count;
    const thin=style===3;
    const space=thin?.0012:.0021;
    for(let j=0;j<count;j++){
      const a=offset+delta*j,b=a+delta;
      const d=space/Math.max(.69,.5*(lo+hi));
      slab(lo+space,hi-space,a+d,b-d,r(.824,1.079),style,thin?.005:.012);
    }
  }
  course(.0,.641,8,0);
  course(.641,1.296,12,.071);
  course(1.296,2.475,18,.167);
  course(2.475,3.788,24,0);
  course(3.788,3.939,38,0,3);
  course(3.939,4.278,38,0);
  course(4.278,4.339,52,.008,3);
  let d=4.339;
  for(let i=0;i<16;i++){
    const hi=d+r(.764,1.047);
    const count=Math.ceil(tau*(d+.5)/r(1.35,1.814));
    course(d,hi,count,r(.0,tau));
    d=hi;
    if([4,10,15].includes(i)){
      course(d,d+.097,count,.0,3);d+=.097;
    }
  }
  while(d<28.55){
    course(d,d+1.37,86,r(.0,tau));d+=1.37;
  }
  return M.finish(T);
}
const deckVS=`
  #include <common>
  #include <shadowmap_pars_vertex>
  attribute vec4 figure;
  varying vec3 vP;
  varying vec2 vKind;
  void main(){
    vP=position;
    vKind=figure.xy;
    vec3 transformedNormal=normalMatrix*vec3(.0,1.,.0);
    vec4 worldPosition=vec4(position,1.);
    vec4 mvPosition=viewMatrix*worldPosition;
    gl_Position=projectionMatrix*mvPosition;
    #include <shadowmap_vertex>
  }
`;
const deckFS=`
  #include <common>
  #include <packing>
  #include <shadowmap_pars_fragment>
`+air+`
  uniform sampler2D uPall,uHorarium,uReflect;
  uniform mat4 uReflectVP;
  uniform vec4 uFoot[4],uBody,uDisturb;
  varying vec3 vP;
  varying vec2 vKind;
  float shadeActor(){
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow light=directionalLightShadows[0];
      return getShadow(directionalShadowMap[0],light.shadowMapSize,light.shadowIntensity,
                       light.shadowBias,light.shadowRadius,vDirectionalShadowCoord[0]);
    #else
      return 1.;
    #endif
  }
  float contact(){
    vec2 d=vP.xz-uBody.xz;
    float f=1.-uBody.w*.414*exp2(-3.71*dot(d,d));
    for(int i=0;i<4;i++){
      vec4 q=uFoot[i];
      vec2 delta=q.xz-vP.xz;
      f*=1.-.721*q.w*exp2(-54.*dot(delta,delta));
    }
    return f;
  }
  vec2 gradient(vec2 p,vec3 n,float height){
    vec3 a=dFdx(vP),b=dFdy(vP);
    vec3 axisA=cross(b,n),axisB=cross(n,a);
    float w=dot(a,axisA);
    vec3 slope=dFdx(height)*axisA+dFdy(height)*axisB;
    return -sign(w)*slope.xz/max(.0000001,abs(w));
  }
  void main(){
    float R=length(vP.xz);
    float dist=length(vP-cameraPosition);
    bool seam=vKind.x<.5;
    bool bevel=vKind.x>1.5&&vKind.x<2.5;
    bool gild=vKind.x>2.5;
    vec3 eye=normalize(cameraPosition-vP);
    vec3 geo=normalize(cross(dFdx(vP),dFdy(vP)));
    vec2 xy=vP.xz;
    vec4 grain=texture2D(uDust,xy*.127);
    vec4 coarse=texture2D(uDust,xy*.036+vec2(.146,.073));
    vec3 slab=texture2D(uPall,xy*.304+vec2(.316,.262)*vKind.y).rgb;
    vec3 chip=texture2D(uPall,xy*.833).rgb;
    vec2 uv=vec2(dot(xy,vec2(.5,.8660254)),dot(xy,vec2(.8660254,-.5)));
    vec3 seal=texture2D(uHorarium,uv*.131+.5).rgb;
    float mark=1.-smoothstep(3.699,3.79,R);
    float bronze=smoothstep(.046,.173,seal.r-seal.b)*mark;
    float crest=.714*mark+.286*bronze;
    float metal=gild?1.:bronze;
    vec3 base=slab*vec3(.472,.575,.703)*(.649+3.97*chip.g);
    base=mix(base,seal*vec3(.621,.664,.731),crest);
    if(gild)base=mix(vec3(.146,.077,.031),vec3(.512,.313,.094),grain.r)*(.47+7.1*chip.r);
    float worn=clamp(.371+.641*vKind.y,.0,1.17);
    float wet=smoothstep(.389,.583,coarse.r*.371+grain.r*.329+coarse.g*.274+.128*grain.g-.166*(chip.r-.07));
    wet*=1.-.19*metal;
    vec2 detail=texture2D(uDust,xy*.423).rg;
    vec2 d=.021*(grain.bg-.5)+.036*(coarse.bg-.5)+.013*(detail-.5);
    d*=.871-.637*wet;
    // The shock displaces the reflected image of both the blade and the room.
    vec3 spill=vec3(.0);
    if(uDisturb.w>.0){
      float age=uDisturb.z;
      vec2 offset=xy-uDisturb.xy;
      float rad=length(offset);
      float travel=(1.-exp(-age*2.42))*2.21;
      float phase=rad-travel+.042*(grain.g-.5);
      float foam=exp2(-phase*phase*8.4-2.87*age);
      vec2 ripple=offset/max(rad,.002)*sin(phase*44.+2.*coarse.r);
      d+=.062*ripple*foam*(.36+.64*wet)*uDisturb.w;
      float heat=exp2(-5.*rad-9.13*age)+.21*exp2(-12.*rad-1.49*age);
      spill=vec3(1.,.408,.066)*heat*uDisturb.w*(.57+grain.g);
    }
    vec3 n=normalize(geo+vec3(d.x,.0,d.y));
    float s=max(.0,dot(n,uSun)),nv=max(.0,dot(n,eye));
    float sh=lightAt(vP,vec3(0,1,0));
    float occ=shadeActor();
    float ao=contact();
    vec3 sunshine=vec3(1.49,.98,.591);
    vec3 ambient=vec3(.371,.412,.536);
    vec3 diffuse=base*(ambient*.791+sunshine*s*sh*occ)*vKind.y;
    vec3 reflected=reflect(-eye,n);
    float p=max(.0,dot(uSun,reflected));
    float highlight=pow(p,72.+317.*wet)*(1.3+3.41*wet)+.071*pow(p,12.);
    float lobe=.128+.693*metal;
    vec3 direct=sunshine*highlight*(lobe+.351*wet)*sh*occ;
    vec4 proj=uReflectVP*vec4(vP.x,.0,vP.z,1.);
    vec2 screen=.5+.5*proj.xy/max(proj.w,.00001);
    vec2 ripple=(d+.0024*(grain.ba-.5))*(.81-.33*wet);
    float mip=1.96+1.64*(1.-wet)-1.476*pow(1.-nv,2.);
    #if CHEAP
      mip-=.811;
    #endif
    float room=min(min(screen.x,1.-screen.x),min(screen.y,1.-screen.y));
    vec2 q=clamp(screen+ripple*smoothstep(.008,.126,room),vec2(.006),vec2(.994));
    vec3 mirror=textureLod(uReflect,q,max(.0,mip)).rgb;
    float inView=smoothstep(.0,.063,room);
    vec3 indirect=mix(skyColor(reflected)*.281,mirror,inView);
    float rim=pow(1.-nv,4.);
    float reflectance=(.011+.061*wet)+rim*(.096+.589*wet);
    vec3 spec=indirect*(vec3(reflectance)+metal*vec3(.271,.184,.069));
    vec3 col=(diffuse+spec+direct)*ao*(.731+.269*occ)+spill;
    if(seam)col=(.11*base+.019*spec)*ao;
    if(bevel)col*=.819;
    gl_FragColor=vec4(compress(aerial(col,vP)),1.);
    #include <colorspace_fragment>
  }
`;

export function pavement(E){
  const {T,uniform:U,renderer,scene}=E;
  const floorTarget=E.own(new T.WebGLRenderTarget(800,450,{
    minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,
    generateMipmaps:true,stencilBuffer:false,depthBuffer:true
  }));
  const transform=new T.Matrix4(),camera=new T.PerspectiveCamera();
  Object.assign(U,{
    uReflect:{value:floorTarget.texture},uReflectVP:{value:transform},
    uDisturb:{value:new T.Vector4(0,0,0,0)},
    uFoot:{value:Array.from({length:4},()=>new T.Vector4())},uBody:{value:new T.Vector4(0,0,0,0)}
  });
  U.uFoot.value.forEach(v=>v.set(0,0,0,0));
  const material=E.mat(deckVS,deckFS,{lights:true,side:T.DoubleSide});
  const floor=E.add(new T.Mesh(stairs(T),material),'The horarium');
  floor.receiveShadow=true;
  const eye=new T.Vector3(),direction=new T.Vector3(),up=new T.Vector3(),size=new T.Vector2();
  const plane=new T.Plane(),clip=new T.Vector4(),corner=new T.Vector4();
  let rendering=false;
  // A reflection of the live subject and architecture. Mirror the lens and
  // project in its own basis so a pitched camera never slides in the water.
  E.reflect=(lens)=>{
    if(rendering||!floor.visible||lens.position.y<.01)return;
    rendering=true;
    const old=renderer.getRenderTarget();
    try{
      renderer.getDrawingBufferSize(size);
      const ratio=Math.min(E.low?.27:E.high?.54:.42,(E.low?552:1216)/Math.max(size.x,size.y));
      const w=Math.max(64,Math.floor(ratio*size.x)),h=Math.max(64,Math.floor(ratio*size.y));
      if(floorTarget.width!==w||floorTarget.height!==h)floorTarget.setSize(w,h);
      lens.updateMatrixWorld();
      lens.getWorldPosition(eye);lens.getWorldDirection(direction);up.setFromMatrixColumn(lens.matrixWorld,1);
      eye.y*=-1;direction.y*=-1;up.y*=-1;
      camera.position.copy(eye);camera.up.copy(up);camera.lookAt(eye.add(direction));
      camera.projectionMatrix.copy(lens.projectionMatrix);
      camera.projectionMatrixInverse.copy(lens.projectionMatrixInverse);
      camera.near=lens.near;camera.far=lens.far;
      camera.updateMatrixWorld();
      // Oblique mirror near plane. The point of an embedded weapon must
      // never show up through its own reflection, even at grazing angles.
      plane.setComponents(0,1,0,.001).applyMatrix4(camera.matrixWorldInverse);
      clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
      corner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse);
      const edge=corner.dot(clip);
      if(edge>.0001){
        clip.multiplyScalar(2/edge);
        const row=camera.projectionMatrix.elements;
        row[2]=clip.x;row[6]=clip.y;row[10]=clip.z+1;row[14]=clip.w;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
      transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      floor.visible=false;
      U.uMirror.value=1;
      // Refresh moving casters here as well. Otherwise a newly embedded
      // blade or a fast turn reflects the preceding frame's shadow map.
      renderer.setRenderTarget(floorTarget);renderer.clear();renderer.render(scene,camera);
    }finally{
      renderer.setRenderTarget(old);
      U.uMirror.value=0;
      floor.visible=true;rendering=false;
    }
  };
  E.contacts=(feet=[],body)=>{
    for(let k=0;k<U.uFoot.value.length;k++){
      const foot=feet?.[k],out=U.uFoot.value[k];
      if(foot)out.set(foot.x,foot.y,foot.z,Math.max(0,1-Math.max(0,foot.y-.031)*4.31));
      else out.w=0;
    }
    if(body)U.uBody.value.set(body.x,body.y,body.z,Math.max(0,1-Math.max(0,body.y-1.07)*.71));
    else U.uBody.value.w=0;
  };
}
