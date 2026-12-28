/**
 * Skyhook • the windway
 *
 * An out-and-back, ninety-metre course with three metres of runout at
 * either end. Positive Z goes from the first timing mark to the last.
 * The clear play bounds are x = ±7, z = ±48 and the deck is at y = 0.
 */
const tau=Math.PI*2;
const mix=(a,b,t)=>a+(b-a)*t;
function stream(seed){
  return ()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
}

function distancePlates(T,renderer){
  const c=document.createElement('canvas');
  c.width=2048;c.height=512;
  const g=c.getContext('2d');
  g.fillStyle='#000';g.fillRect(0,0,c.width,c.height);
  for(let i=0;i<10;i++){
    g.save();
    g.translate((i%5+.5)*409.6,(i<5?.5:1.5)*256);
    g.strokeStyle=g.fillStyle='#fff';
    g.lineCap='round';g.lineWidth=5;
    g.font='900 200px Arial, sans-serif';
    g.textAlign='center';g.textBaseline='middle';
    g.scale(.945,1.13);g.fillText(String(i*10).padStart(2,'0'),0,8);
    for(const s of [-1,1]){
      g.save();g.scale(s,1);g.beginPath();
      g.moveTo(137,0);g.lineTo(199,-10);g.lineTo(179,1);
      g.lineTo(199,13);g.closePath();g.fill();
      for(let j=-1;j<=1;j+=2){
        g.beginPath();g.moveTo(137,j*12);g.lineTo(188,j*29);g.lineTo(153,j*29);g.fill();
      }
      g.restore();
    }
    g.restore();
  }
  const t=new T.CanvasTexture(c);t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
}


export async function createRunway(T,scene,renderer,A,loadModel,animal='Mira'){
  const rand=stream(4209);
  const range=(a,b)=>mix(a,b,rand());
  const root=new T.Group();root.name='The windway';
  const held=new Set();
  const own=q=>(held.add(q),q);
  function add(object,name,parent=root){
    if(object.geometry)own(object.geometry);
    if(object.material)own(object.material);
    object.name=name;parent.add(object);return object;
  }
  const fetchTexture=async key=>{
    const t=own(await new T.TextureLoader().loadAsync(A[key]));
    t.colorSpace=T.SRGBColorSpace;
    return t;
  };
  const [seaward,inland,timber,harbor]=await Promise.all([
    fetchTexture('port'),fetchTexture('hills'),fetchTexture('deck'),loadModel(A.harbor)
  ]);
  timber.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  const marks=own(distancePlates(T,renderer));
  const grain=own(new T.DataTexture(Uint8Array.from({length:65536},()=>rand()*256|0),256,256,T.RedFormat));
  grain.minFilter=grain.magFilter=T.LinearFilter;grain.wrapS=grain.wrapT=T.RepeatWrapping;grain.needsUpdate=true;
  const V=T.Vector3;
  const normal=new V(-.475,.713,.528).normalize();
  const uniforms={
    uSea:{value:seaward},uLand:{value:inland},uTimber:{value:timber},
    uMarks:{value:marks},uGrain:{value:grain},uSun:{value:normal},uTime:{value:0},
    uAim:{value:new V()},uEye:{value:new V()},uFrame:{value:new T.Vector2()}
  };
  const shared=`
    uniform sampler2D uSea,uLand,uTimber,uMarks,uGrain;
    uniform vec3 uSun,uEye,uAim;
    uniform float uTime;
    float hash21(vec2 p){
      vec3 p3=fract(vec3(p.xyx)*.1031);
      p3+=dot(p3,p3.yzx+33.33);
      return fract((p3.x+p3.y)*p3.z);
    }
    float fibre(vec2 p){return texture2D(uGrain,(p+.5)/256.).r;}
    vec3 veil(vec3 c,vec3 p){
      vec3 delta=p-uEye;
      float d=length(delta);
      float nw=clamp(.5+.5*dot(delta/d,uSun),.0,1.);
      float low=1.-smoothstep(-13.5,.1,p.y);
      vec3 haze=mix(vec3(.437,.594,.811),vec3(.958,.678,.521),nw*nw);
      float a=min(.86,.514*smoothstep(10.,78.,d)+.67*low);
      return mix(c,haze,a);
    }
    vec2 labelUV(vec2 local,float ordinal){
      return vec2((mod(ordinal,5.)+local.x)/5.,(1.-step(4.5,ordinal)+local.y)*.5);
    }
  `;
  const shader=(vertexShader,fragmentShader,options={})=>new T.ShaderMaterial({
    uniforms,vertexShader,fragmentShader,...options
  });

  // Sun and shadow volume move together in small snapped intervals.
  // Deck hardware shadows are baked analytically over the whole course.
  const key=add(new T.DirectionalLight(0xffdb9e,2.87),'Sunbreak');
  add(key.target,'Moving sun target');
  const extent=10.24;
  Object.assign(key.shadow.camera,{near:.13,far:59,left:-extent,right:extent,top:extent,bottom:-extent});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(2048,2048);
  key.shadow.normalBias=.007; key.shadow.bias=-.000117;
  key.castShadow=true;
  add(new T.HemisphereLight(0xfff8ec,0x91779c,1.61),'Sea light');
  add(new T.DirectionalLight(0xfff1db,1.24),'Hangar fill').position.set(4.7,6,-4);
  add(new T.DirectionalLight(0x95dbff,.86),'Blue rim').position.set(4,.93,3);

  // The distant seascape and inland mountain pass cover opposite bearings.
  // Clouds and haze have a separate world-space parallax near the horizon.
  const horizon=shared+`
    vec3 horizon(vec3 d){
      float u=atan(-d.x,d.z)*.159154943;
      float opposite=fract(u)-.5;
      float h=asin(clamp(d.y,-1.,1.));
      float level=.531+1.22*h;
      float offset=.000187*dot(uEye.xz,-vec2(d.z,-d.x));
      vec3 sea=texture2D(uSea,vec2(.5+u*1.416+offset,level)).rgb;
      vec3 land=texture2D(uLand,vec2(.5+opposite*2.287+offset,level)).rgb;
      float shore=smoothstep(.288,.34,abs(u));
      vec3 sky=mix(sea,land,shore);
      float glow=pow(max(.0,dot(d,uSun)),5.);
      vec3 blue=mix(vec3(.122,.503,.797),vec3(1.,.639,.39),glow);
      sky=mix(sky,blue,smoothstep(.83,1.09,level));
      vec2 q=vec2(d.x+d.z,d.x-d.z)*8.+vec2(.26,11.9)*h+uEye.xz*.009;
      q.x-=uTime*.033;
      float fleck=fibre(q)*.65+fibre(q*3.67)*.255+fibre(q*8.23)*.095;
      vec3 gold=mix(vec3(.524,.638,.848),vec3(.953,.791,.664),fleck*.78+glow*.2);
      float banks=1.-smoothstep(.127,.533,level+.17*(fleck-.5));
      sky=mix(sky,gold,.117+.848*banks);
      sky+=glow*vec3(.14,.085,.02);
      return sky;
    }
  `;
  const skyGeo=new T.BufferGeometry();
  skyGeo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const sky=add(new T.Mesh(skyGeo,shader(`
    varying vec3 ray;
    void main(){
      vec3 d=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
      ray=d*mat3(viewMatrix);
      gl_Position=vec4(position.xy,1.,1.);
    }
  `,horizon+`
    varying vec3 ray;
    void main(){
      gl_FragColor=vec4(horizon(normalize(ray)),1.);
      #include <colorspace_fragment>
    }
  `,{depthWrite:false})),'Clear morning');
  sky.frustumCulled=false;sky.renderOrder=900;

  const deckPaint=shared+`
    uniform sampler2D uShade;
    varying vec3 top;
    float line(float p,float width){
      float aa=clamp(fwidth(p)*.57,.00048,.082);
      return 1.-smoothstep(max(.0,width-aa),width+aa,abs(p));
    }
    float boxMark(vec2 p,vec2 halfSize){
      vec2 d=abs(p)-halfSize;
      float k=max(d.x,d.y);
      float aa=clamp(.63*fwidth(k),.001,.058);
      return 1.-smoothstep(-aa,aa,k);
    }
  `;
  const paintSurface=`
    vec2 p=top.xz;
    float x=abs(p.x),z=p.y;
    float d=distance(top,uEye);
    // Select different horizontal board courses inside the painted deck.
    float row=floor((z+51.)*3.866);
    float fy=fract((z+51.)*3.866);
    float offset=hash21(vec2(row,10.))*2.373;
    float section=floor((p.x+offset)*.357);
    float fx=fract((p.x+offset)*.357);
    float selector=hash21(vec2(row,section));
    float shade=hash21(vec2(section,8.153+row));
    float alt=step(.51,selector);
    float strip=mod(floor(selector*14.),mix(3.,2.,alt));
    float nearV=mix(.211,.725,alt)+strip*mix(.055,.054,alt);
    vec2 uv=vec2(.336-.094*shade+.403*mix(fx,1.-fx,step(.43,shade)),nearV+.046*fy);
    vec2 scale=vec2(.145,.184);
    vec3 board=textureGrad(uTimber,uv,dFdx(p)*scale,dFdy(p)*scale).rgb;
    float horizontal=min(fy,1.-fy)*.2587;
    float vertical=min(fx,1.-fx)*2.801;
    float joints=min(horizontal,vertical);
    float cut=1.-smoothstep(.0024,.0086+min(.023,fwidth(joints)),joints);
    float lip=1.-smoothstep(.0,.015,abs(joints-.012));
    float pin=length(vec2(vertical-.044,horizontal-.05));
    float rivet=1.-smoothstep(.006,.013,pin);
    float grain=fibre(p*vec2(3.22,42.67));
    float paint=fibre(p*vec2(29.,51.))*.58+fibre(p*9.)*.42;
    float rubbed=clamp((.48+grain*.52+.26*paint)*(.72+shade*.28),0.,1.);
    float wear=clamp(.34+.55*paint+.5*grain,0.,1.);
    vec3 golden=mix(vec3(.394,.21,.049),vec3(.967,.655,.242),rubbed);
    vec3 blue=board*vec3(.73,1.09,1.279)+vec3(.0023,.011,.025);
    blue*=mix(.81,1.26,shade)*(.79+.32*grain);
    vec3 green=blue*vec3(.86,1.14,1.17);
    vec3 c=mix(blue,green,1.-smoothstep(1.51,1.62,x));
    c=mix(c,c*vec3(.74,.674,.521),smoothstep(4.14,4.27,x));
    float seam=line(x-1.424,.029)+line(x-1.541,.013)+line(x-4.333,.036);
    seam+=line(x-5.876,.041)+line(x-6.015,.014)+line(x-6.842,.055);
    float ordinal=clamp(floor((z+50.)*.1),.0,9.);
    float delta=z+45.-10.*ordinal;
    float metre=fract(z+.5)-.5;
    float fifth=fract((z+2.5)*.2)*5.-2.5;
    float stripe=boxMark(vec2(x-5.613,metre),vec2(.208,.026));
    stripe+=boxMark(vec2(x-5.387,fifth),vec2(.43,.041));
    float mark=boxMark(vec2(x-3.69,delta),vec2(2.172,.038));
    mark+=boxMark(vec2(x-1.521,delta),vec2(.117,.168));
    vec2 label=vec2((-p.x+sign(p.x)*3.417)/1.239,(delta-.631)/.93)+.5;
    vec2 markUV=labelUV(clamp(label,.0,1.),ordinal);
    float number=textureGrad(uMarks,markUV,dFdx(p)*vec2(.162,.542),dFdy(p)*vec2(.162,.542)).r;
    number*=boxMark(label-.5,vec2(.496));
    float across=abs(z)-45.;
    float end=boxMark(vec2(x,across),vec2(6.81,.049));
    float tick=boxMark(vec2(x-.877,fifth+.39*abs(x-.877)-.61),vec2(.154,.037));
    tick+=boxMark(vec2(x-.877,fifth+.39*abs(x-.877)-.776),vec2(.154,.021));
    float letter=min(1.,seam+stripe+mark+end+tick+number);
    c=mix(c,golden,letter*wear*.81);
    float trim=boxMark(vec2(x-6.368,.0),vec2(.248,1.));
    c=mix(c,vec3(.46,.062,.025)*(.53+.52*paint),trim*wear*.63);
    c=mix(c,golden,rivet*.86);
    float circle=length(vec2(p.x,across));
    vec2 seal=vec2(-p.x,across*sign(z))/4.29+.5;
    vec3 crest=texture2D(uTimber,clamp(seal,.0,1.)).rgb;
    float insert=1.-smoothstep(2.01,2.066,circle);
    c=mix(c,crest*vec3(.97,1.17,1.19),insert);
    c*=1.-.79*cut*(1.-.866*insert);
    c+=lip*.041*(1.-.74*cut)*vec3(1.,.61,.32);
    float skyPatch=.52+.19*fibre(p*.17-uTime*.028)+.13*smoothstep(-7.,7.,-p.x);
    vec3 localTint=mix(vec3(.64,.772,.947),vec3(1.28,1.044,.788),skyPatch);
    float edges=1.-smoothstep(5.73,7.48,x);
    // Overhead fabric casts a broad, soft shadow over the outer plank
    // courses. Its projected edge moves at the same rate as the silk.
    float motion=smoothstep(1.46,4.4,7.7-x);
    vec2 shadeUV=(p+.072*motion*vec2(sin(uTime*1.61+p.y*1.22),cos(uTime*.73-p.y)))/vec2(15.6,103.6)+.5;
    float shadowTransmission=texture2D(uShade,shadeUV,1.41+motion*.2).r;
    c*=mix(vec3(.444,.558,.772),vec3(1.),shadowTransmission);
    c*=localTint*(.46+.54*edges);
    c+=vec3(.024,.014,.009)*skyPatch;
    diffuseColor.rgb=c;
    roughnessFactor=.66-.155*letter+.08*cut;
    metalnessFactor=.051+.174*letter;
  `;
  const boards=new T.MeshStandardMaterial();
  boards.customProgramCacheKey=()=>'windway-planking';
  boards.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms);
    s.vertexShader='varying vec3 top;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      top=(modelMatrix*vec4(position,1.)).xyz;
    `);
    s.fragmentShader=deckPaint+s.fragmentShader.replace('#include <normal_fragment_maps>',paintSurface+`
      float bevel=(1.-smoothstep(.0,.017,joints))*.213*(1.-insert);
      vec3 n=vec3(sign(.5-fx)*step(vertical,horizontal),0.,sign(.5-fy)*step(horizontal,vertical));
      normal=normalize(normal+mat3(viewMatrix)*(n*bevel));
    `).replace('#include <opaque_fragment>',`
      outgoingLight=veil(outgoingLight,top);
      #include <opaque_fragment>
    `);
  };
  const floor=add(new T.Mesh(new T.PlaneGeometry(15.6,103.6),boards),'Painted timing lane');
  floor.rotation.x=-Math.PI*.5;floor.receiveShadow=true;


  // Re-space the painted city districts along the flight path. Only the
  // buildings that can enter the current view are submitted to the GPU.
  const landmarks=harbor.scene.children;
  const atlas=own(landmarks.find(m=>m.isMesh).material.map);
  atlas.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
  uniforms.uAtlas={value:atlas};
  const cityMaterial=own(shader(`
    varying vec3 place, pigment, face;
    varying vec2 page;
    void main(){
      place=(modelMatrix*vec4(position,1.)).xyz;
      face=normalize((normalMatrix*normal)*mat3(viewMatrix));
      pigment=color.rgb;page=uv;
      gl_Position=projectionMatrix*viewMatrix*vec4(place,1.);
    }
  `,horizon+`
    uniform sampler2D uAtlas;
    varying vec3 place,pigment,face;
    varying vec2 page;
    void main(){
      vec3 n=normalize(face)*(gl_FrontFacing?1.:-1.);
      vec3 eye=normalize(uEye-place);
      float facing=dot(n,uSun);
      float light=smoothstep(-.14,.74,facing);
      vec3 sky=mix(vec3(.407,.373,.482),vec3(.77,.858,1.12),.5+.5*n.y);
      vec3 illumination=sky+vec3(.923,.589,.283)*light;
      float gold=step(.333,page.x)*step(.635,page.y)*(1.-step(.818,page.y))*(1.-step(.5,page.x));
      float duck=step(.818,page.y)*(1.-step(.166,page.x));
      illumination+=vec3(.71,.392,.19)*duck*max(.34,-facing);
      vec3 body=texture2D(uAtlas,page,.21).rgb*pigment*illumination;
      float shine=pow(max(0.,dot(n,normalize(uSun+eye))),12.);
      body+=vec3(1.,.671,.361)*(.026*light+.092*shine+.243*shine*gold);
      vec3 colour=veil(body,place);
      colour=mix(colour,vec3(.74,.69,.734),.069);
      float fog=max(1.-smoothstep(-15.,-4.,place.y),smoothstep(49.,66.,distance(uEye,place)));
      if(fog>=1.)discard;
      if(fog>.0)colour=mix(colour,horizon(-eye),fog);
      gl_FragColor=vec4(colour,1.);
      #include <colorspace_fragment>
    }
  `,{side:T.DoubleSide,vertexColors:true}));
  harbor.scene.traverse(o=>{
    if(!o.isMesh)return;
    own(o.geometry);own(o.material);o.material=cityMaterial;
    o.castShadow=o.receiveShadow=false;
  });
  const turning=[],couriers=[],districts=[];
  function island(name,x,y,z,yaw,scale=1){
    const template=landmarks.find(o=>o.name===name);
    if(!template)return;
    const b=template.clone(true);root.add(b);
    b.position.set(x,y,z);b.rotation.set(0,yaw,0);b.scale.setScalar(scale);
    b.traverse(o=>{
      const meta=o.userData;
      if(meta.role==='rotor'||meta.role==='orrery')
        turning.push([o,meta.rate,meta.offset||0,meta.role==='rotor'?'z':'y']);
    });
    const bounds=new T.Box3().setFromObject(b,true).expandByScalar(1.3);
    bounds.min.y=Math.max(-15,bounds.min.y);
    districts.push({b,bounds});
  }
  for(const spec of [
    ['Zephyr6',-21.6,-.64,-40.2,1.57,1.39],
    ['Chime11',-31.6,-1.72,-24.1,1.38,1.58],
    ['Observatory23',-19.4,-2.32,-6.6,1.74,1.12],
    ['Meridian8',-31.4,-.41,13.4,1.28,1.286],
    ['Zephyr6',-22.4,.03,35.6,1.79,1.13],
    ['Chime11',-36.4,-2.6,54.1,2.19,1.37],
    ['Meridian8',21.5,-.89,-44.5,-1.46,1.24],
    ['Chime11',25.6,-2.1,-25.6,-1.34,1.27],
    ['Zephyr6',23.32,-.81,-11.8,-1.93,1.31],
    ['Coral12',31.2,-1.1,8.88,-1.51,1.38],
    ['Observatory23',20.31,-2.04,24.5,-1.4,1.27],
    ['Chime11',22.51,.584,48.9,-2.06,1.42],
    ['Arcade26',-34.3,-3.77,-5.11,1.57,1.24],
    ['Arcade26',36.2,-3.32,28.52,-1.54,1.51],
    ['Arcade26',-2.44,-6.23,66.6,3.14,2.21],
    ['Arcade26',.48,-4.07,-64.5,0,1.76],
    ['Alleys32',-28.8,-5.82,38.6,1.6,1.51],
    ['Alleys32',29.77,-3.63,-32.77,-1.59,1.38]
  ])island(...spec);
  for(let i=0;i<2;i++){
    const src=landmarks.find(o=>o.name==='Courier'+i);
    if(!src)continue;
    const o=src.clone(true);root.add(o);
    const prop=o.children.find(c=>c.userData.role==='screw');
    const tail=o.children.find(c=>c.userData.role==='pennant');
    tail.geometry=own(tail.geometry.clone());
    const positions=tail.geometry.getAttribute('position');
    const base=positions.array.slice();
    o.scale.setScalar(i===0?1.63:1.03);
    const altitude=i===0?4.83:3.43;
    const envelope=new T.Box3().setFromObject(o).getBoundingSphere(new T.Sphere());
    const limit=(66+envelope.radius+envelope.center.distanceTo(o.position)+.5)**2;
    couriers.push((t,eye)=>{
      const a=t*(i===0?-.075:.049)+(i===0?3.43:.114);
      const rx=i===0?22.8:29.4,rz=i===0?72.4:67.2;
      const yaw=Math.atan2(-rz*Math.cos(a),-rx*Math.sin(a));
      o.position.set(rx*Math.cos(a),altitude+.37*Math.sin(t*.69+i),rz*Math.sin(a));
      o.visible=o.position.distanceToSquared(eye)<limit;
      if(!o.visible)return;
      o.rotation.set(.052*Math.sin(a*4),yaw+(1-i)*Math.PI,.036*Math.sin(t*.64),'YXZ');
      prop.rotation.x=t*prop.userData.rate;
      for(let k=0;k<base.length;k+=3){
        const f=-.707*base[k];
        positions.array[k+1]=base[k+1]+.137*f*Math.sin(t*5.35-f*5.4);
        positions.array[k+2]=base[k+2]+.198*f*Math.cos(t*7.19-f*5.3);
      }
      positions.needsUpdate=true;
    });
  }
  const frustum=new T.Frustum(),combined=new T.Matrix4();
  function vehicles(t,camera){
    frustum.setFromProjectionMatrix(combined.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const eye=camera.position;
    for(const {b,bounds} of districts){
      b.visible=frustum.intersectsBox(bounds)&&bounds.distanceToPoint(eye)<66;
    }
    for(const [o,rate,offset,axis] of turning)o.rotation[axis]=offset+t*rate;
    for(const move of couriers)move(t,eye);
  }



  // Batched solid geometry for capstans, cables, copperwork and enamel
  // markers. The side value is a camera cutaway group for each railing.
  const palette=[0x153741,0x276065,0x974c26,0xd99039,0xffc16a,0x491f18,
    0xd2442a,0xd9ab73,0xeee1b5,0x0a514f,0xffde77,0x1d2934,0x902321];
  uniforms.uPalette={value:palette.map(h=>new T.Color(h))};
  const decoration=shader(`
    varying vec4 paint;
    varying vec3 site,face;
    attribute vec4 detail;
    void main(){
      paint=detail;site=position;face=normal;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }
  `,shared+`
    varying vec4 paint;
    varying vec3 site,face;
    uniform vec3 uPalette[13];
    void main(){
      float rail=sign(site.x);
      float off=smoothstep(6.91,7.68,rail*uEye.x);
      if(abs(site.x)>7.31&&off>.0&&hash21(floor(gl_FragCoord.xy))<off)discard;
      vec3 n=normalize(face)*(gl_FrontFacing?1.:-1.);
      vec3 eye=normalize(uEye-site);
      float facing=dot(n,uSun);
      float key=smoothstep(-.062,.76,facing);
      float ao=.65+.35*smoothstep(.0,.53,site.y);
      int code=int(paint.x+.02);
      float enamel=step(12.5,paint.x);
      vec3 pigment=uPalette[min(12,code)];
      float gold=code>=2&&code<=4?1.:.0;
      if(enamel>.5){
        vec2 uv=clamp(paint.yz,.0,1.);
        float ordinal=floor(paint.w+.5);
        float number=texture2D(uMarks,labelUV(uv,ordinal)).r;
        float frame=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        float band=1.-smoothstep(.016,.028,abs(frame-.052));
        pigment=mix(vec3(.017,.116,.118),vec3(.391,.039,.021),step(8.5,ordinal));
        pigment=mix(pigment,vec3(.983,.65,.24),band*.84);
        pigment=mix(pigment,vec3(.964,.769,.427),number);
        ao=1.;
      }
      float noise=fibre(site.xz*46.95+site.y*51.);
      pigment*=.79+.36*noise;
      vec3 light=mix(vec3(.437,.476,.661),vec3(.99,.977,.831),clamp(.47+.53*n.y,.0,1.));
      light+=vec3(.886,.512,.226)*key;
      float wet=pow(max(.0,dot(n,normalize(eye+uSun))),28.);
      float edge=pow(1.-clamp(dot(n,eye),.0,1.),3.);
      vec3 c=pigment*light*ao;
      c+=vec3(.968,.703,.378)*(.22+.43*gold)*(wet+.204*edge);
      if(code==10)c=vec3(1.47,.886,.299);
      gl_FragColor=vec4(veil(c,site),1.);
      #include <colorspace_fragment>
    }
  `,{side:T.DoubleSide});
  const deckObjects=[];
  let points=[],tags=[],triangles=[];
  function vertex(x,y,z,s,a=0,b=0,c=0){
    points.push(x,y,z);tags.push(s,a,b,c);return points.length/3-1;
  }
  function stitch(i,j,k,l){triangles.push(i,j,k,k,j,l)}
  function seal(i,n,reverse){
    for(let j=1;j<n-1;j++)triangles.push(i,i+j+(reverse?1:0),i+j+(reverse?0:1));
  }
  function connect(a,b,n){
    for(let i=0;i<n;i++)stitch(a+i,a+(i+1)%n,b+i,b+(i+1)%n);
  }
  const pages=new Map();
  function flush(name,material=decoration){
    let depth=0;
    for(let j=2;j<points.length;j+=3)depth+=points[j];
    const section=Math.round(depth*3/points.length/28);
    const key=section+(material===decoration?10:20);
    if(!pages.has(key))pages.set(key,{positions:[],detail:[],faces:[],name,material});
    const page=pages.get(key),offset=page.positions.length/3;
    for(const v of points)page.positions.push(v);
    for(const v of tags)page.detail.push(v);
    for(const k of triangles)page.faces.push(k+offset);
    points=[];tags=[];triangles=[];
  }
  function turn(x,y,z,profile,n,s){
    let last;
    for(let j=0;j<profile.length;j++){
      const [r,h]=profile[j],first=points.length/3;
      for(let i=0;i<n;i++){
        const a=(i+.5)/n*tau;
        vertex(x+r*Math.sin(a),y+h,z+r*Math.cos(a),s);
      }
      if(j)connect(last,first,n);else seal(first,n,true);
      if(j===profile.length-1)seal(first,n,false);
      last=first;
    }
  }
  function bar(x,y,z,w,h,d,s){
    const first=points.length/3;
    for(let k of [-1,1])for(const [dx,dz] of [[-1,1],[1,1],[1,-1],[-1,-1]])
      vertex(x+dx*w*.5,y+k*h*.5,z+dz*d*.5,s);
    connect(first,first+4,4);seal(first,4,true);seal(first+4,4,false);
  }
  function tube(a,b,r,s,n=5,r2=r,ends=true){
    const start=points.length/3;
    const axis=b.clone().sub(a).normalize();
    const tangent=new V(Math.abs(axis.y)<.985?0:1,Math.abs(axis.y)<.985?1:0,0).cross(axis).normalize();
    const other=axis.clone().cross(tangent).normalize();
    for(let j=0;j<2;j++){
      const p=j?b:a,t=j?r2:r;
      for(let i=0;i<n;i++){
        const k=i/n*tau,w=t*Math.cos(k),u=t*Math.sin(k);
        vertex(p.x+w*tangent.x+u*other.x,p.y+w*tangent.y+u*other.y,
          p.z+w*tangent.z+u*other.z,s);
      }
    }
    connect(start,start+n,n);
    if(ends){seal(start,n,true);seal(start+n,n,false)}
  }
  function cord(a,b,bow,r,s,n=6){
    const midpoint=a.clone().lerp(b,.5);midpoint.y-=bow*2;
    const path=new T.QuadraticBezierCurve3(a,midpoint,b);
    let p=a;
    for(let k=1;k<=n;k++){
      const q=path.getPoint(k/n);tube(p,q,r,s,3,r,false);p=q;
    }
  }
  function plate(x,y,z,width,height,i){
    const side=Math.sign(x);
    bar(x,y,z,.128,height+.103,width+.076,3);
    bar(x-side*.061,y,z,.06,height+.028,width+.025,0);
    const f=points.length/3;
    for(let row=0;row<2;row++)for(let col=0;col<2;col++)
      vertex(x-side*.096,y+(row-.5)*height,z+(col-.5)*width*side,13,col,row,i);
    stitch(f,f+1,f+2,f+3);
  }
  // Handrail modules and periodic station plates. One light per full
  // station carries the same brass and teal finish as the sparring deck.
  const lamps=[];
  for(let side of [-1,1]){
    const x=7.592*side;
    bar(x,-.358,0,.448,.716,103.84,0);
    bar(x,-.081,0,.51,.143,103.84,3);
    bar(x,-.396,0,.518,.072,103.84,2);
    bar(x,-.656,0,.48,.067,103.84,3);
    bar(x,.027,0,.283,.071,103.84,2);
    bar(x,.073,0,.196,.057,103.84,1);
    flush(side>0?'Starboard keel':'Port keel');
    for(let j=0;j<=40;j++){
      const z=-50+j*2.5;
      const station=j%4===2;
      const h=station?1.316:.693;
      turn(x,0,z,[[.173,.035],[.147,.129],[.082,h-.041],[.11,h]],8,0);
      turn(x,0,z,[[.181,.052],[.18,.104],[.124,.147]],8,3);
      turn(x,0,z,[[.111,h-.117],[.114,h-.069]],8,3);
      turn(x,0,z,[[.121,h],[.108,h+.034],[.06,h+.076]],8,4);
      bar(x,-.342,z,.53,.689,.097,2);
      if(station){
        const i=(j-2)/4;
        plate(x-side*.155,1.021,z,.819,.461,i);
        turn(x,h,z,[[.084,.041],[.112,.264]],8,10);
        turn(x,h,z,[[.149,.261],[.129,.288],[.047,.402]],8,1);
        turn(x,h,z,[[.073,.372],[.031,.469]],8,4);
        for(let k=0;k<4;k++){
          const a=k*.25*tau;
          const dx=Math.sin(a)*.095,dz=Math.cos(a)*.095;
          tube(new V(x+dx,h+.043,z+dz),new V(x+dx,h+.267,z+dz),.012,2,4);
        }
        lamps.push([x,h+.192,z]);
      }
      if(j>0){
        cord(new V(x,.615,z-2.5),new V(x,.615,z),.19,.024,7);
        cord(new V(x,.363,z-2.5),new V(x,.363,z),.142,.016,2);
      }
      if(j%10===9||j===40)flush('Timing rail');
    }
  }


  // A cambered sail is stretched between the foot, masthead and clew.
  // The three fittings stay fixed while gusts travel outward along the cloth.
  const silk=shader(`
    attribute vec4 detail;
    uniform float uTime;
    varying vec4 panel;
    varying vec3 p;
    void main(){
      float u=detail.x,v=detail.y;
      float angle=detail.w;
      float side=sign(position.x);
      float beat=angle+uTime*2.78;
      float ripple=sin(beat-u*7.-v*.81)+.36*cos(beat*1.7-u*11.-v*1.5);
      float billow=sin(3.14159*u)*sin(v*3.14159);
      vec3 q=position;
      if(detail.z<3.5){
        float arm=sin(u*1.57079)*sin(v*3.14159);
        q.x+=side*(billow*.49+arm*.179*ripple);
        q.y+=arm*.083*cos(beat*1.22-u*5.);
        q.z+=arm*.083*sin(beat-u*4.);
      }else{
        q.x+=side*ripple*u*.21;
        q.y+=u*.14*sin(beat*1.9-u*8.4)+u*u*.051*cos(beat*3.-13.*u);
      }
      p=q;panel=detail;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.);
    }
  `,shared+`
    varying vec4 panel;
    varying vec3 p;
    float seam(float d,float w){
      return 1.-smoothstep(w,w+max(.00078,.52*fwidth(d)),abs(d));
    }
    float sunburst(vec2 z){
      vec2 t=z+vec2(.0,.047);
      float a=atan(t.y,t.x),d=length(t);
      float ray=seam(d-.53,.04);
      float corolla=step(d,.392)*step(.0,t.y);
      float spikes=(1.-smoothstep(.65,.985,d))*step(.49,d)*step(.0,t.y);
      spikes*=1.-smoothstep(.21,.41,abs(atan(sin(a*8.),cos(a*8.))));
      vec2 r=vec2(abs(z.x),z.y);
      float feather=seam(r.y+.218-.14*r.x,.074)*(1.-smoothstep(.22,.96,r.x));
      float keel=step(-.87,r.y)*step(r.y,-.134)*step(r.x,(r.y+.87)*.235);
      return min(1.,ray*.61+corolla+spikes+feather+keel);
    }
    void main(){
      float u=panel.x,v=panel.y;
      int index=int(panel.z+.01);
      if(abs(p.x)>7.35&&sign(p.x)*uEye.x>7.17&&
        hash21(floor(gl_FragCoord.xy))<smoothstep(7.21,7.84,sign(p.x)*uEye.x))discard;
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      float rim=pow(abs(dot(n,uSun)),.8);
      float c=cos((u+v*.18)*22.54)*.5+.5;
      float edge=min(min(u,1.-u),min(v,1.-v));
      float f=fibre(vec2(u,v)*vec2(128.,221.));
      vec3 ivory=vec3(.851,.656,.383),blue=vec3(.016,.223,.244),red=vec3(.558,.058,.029);
      vec3 livery=index==0||index==4?red:blue;
      vec3 gold=vec3(.952,.51,.102);
      vec3 color=livery;
      if(index<4){
        float colorway=1.-smoothstep(.248,.276,u+.317*v);
        colorway=max(colorway,smoothstep(.833,.864,u-.084*v));
        if(index==2)colorway=1.-colorway;
        float rib=seam(fract(v*4.86)-.5,.021);
        color=mix(ivory,livery,colorway);
        color*=1.-rib*.39;
        color=mix(color,gold,seam(edge-.05,.011)*.84);
        color=mix(color,livery,sunburst((vec2(u,v)-vec2(.48,.391))*vec2(5.91,5.31))*.92);
        color=mix(color,gold,seam(u+.317*v-.302,.009));
      }else{
        if(u>.93+.14*abs(v-.5))discard;
        color=mix(livery,gold,seam(min(v,1.-v)-.096,.033));
      }
      float creases=.817+.107*c+.081*f;
      vec3 cSun=vec3(.856,.934,1.01)+vec3(.694,.378,.141)*rim;
      color*=cSun*creases;
      gl_FragColor=vec4(veil(color,p),1.);
      #include <colorspace_fragment>
    }
  `,{side:T.DoubleSide});
  function grid(nx,ny,s,id,fn){
    for(let i=0;i<=nx;i++)for(let j=0;j<=ny;j++){
      const u=i/nx,v=j/ny;
      const p=fn(u,v);
      const k=vertex(p.x,p.y,p.z,u,v,s,id);
      if(i&&j)stitch(k-ny-2,k-1,k-ny-1,k);
    }
  }
  function clothGroup(name){
    flush(name,silk);
  }
  for(const side of [-1,1]){
    for(let i=0;i<5;i++){
      const z=-41.93+20*i+(side>0?.22:-.27);
      const h=(i%2===0?6.1:4.92)+range(-.18,.18);
      const len=i%2===0?7.11:6.43;
      const heel=new V(7.92*side,.39,z);
      const peak=new V((10.24+range(-.23,.17))*side,h,z+.73);
      const clew=new V((i%2===0?15.63:13.81)*side,.982,z+len);
      const tip=peak.clone().lerp(heel,-.084);
      tube(new V(side*7.31,-.48,z),tip,.076,0,8,.058);
      tube(new V(side*7.81,-.27,z+len),clew,.062,2,7,.042);
      tube(new V(side*7.74,-.63,z+len*.41),clew,.107,0,8,.047);
      tube(new V(side*7.75,.054,z+len*.69),clew,.046,3,6,.033);
      tube(heel,clew,.043,2,6,.029);
      tube(tip.clone().lerp(heel,.05),tip,.082,4,7,.074);
      tube(heel,heel.clone().lerp(peak,.21),.102,3,8,.078);
      cord(tip,new V(side*7.599,.812,z-2.88),.24,.023,7,9);
      cord(clew,tip,.21,.016,7,9);
      cord(clew,new V(side*7.61,.6,z+len+1.37),.096,.028,3);
      tube(new V(side*7.56,-.52,z+len*.31),heel,.061,1,6);
      const wheel=heel.clone().lerp(peak,.041);
      tube(wheel.clone().add(new V(-.097,0,0)),wheel.clone().add(new V(.097,0,0)),.176,3,12);
      tube(wheel.clone().add(new V(-.119,0,0)),wheel.clone().add(new V(.119,0,0)),.113,0,12);
      flush('Stays');
      const colour=(i+(side>0?1:0))%2,seed=rand()*tau;
      grid(13,14,colour,seed,(u,v)=>{
        const l=heel.clone().lerp(peak,v);
        const r=clew.clone().lerp(peak,v);
        const p=l.lerp(r,u);
        p.z-=Math.sin(v*Math.PI)*u*.52;
        p.y+=Math.sin(u*Math.PI)*(1.-v)*.23;
        return p;
      });
      grid(15,2,colour+4,seed,(u,v)=>{
        const p=tip.clone();
        p.z+=u*2.17;
        p.y+=v*.245-.27-.37*u;
        p.x+=side*u*.14;
        return p;
      });
      clothGroup('Reefed wind sail');
    }
  }

  // End stations rise beyond the playable track. Their high clear opening
  // accommodates the tracking camera even when the runner turns back.
  for(let end of [-1,1]){
    const z=end*51.28;
    for(let side of [-1,1]){
      const x=side*7.54;
      turn(x,-.11,z,[[.471,0],[.475,.271],[.328,.369],[.241,1.06],[.218,5.84],
        [.407,5.91],[.256,6.55],[.141,7.59]],10,0);
      for(const y of [.29,.73,1.02,4.76,5.87,6.27,7.34]){
        const w=y<.5?.452:y<1.3?.34:y<5?.281:y<7?.43:.224;
        turn(x,y,z,[[w,.0],[w*1.016,.086],[w*.932,.135]],10,3);
      }
      turn(x,7.452,z,[[.17,0],[.267,.211],[.127,.444],[.0,.89]],10,4);
      tube(new V(x,4.31,z),new V(x-side*2.19,6.06,z),.124,2,10,.088);
      tube(new V(x,5.26,z),new V(x-side*1.13,5.96,z),.078,4,8,.061);
      cord(new V(x,7.74,z),new V(x,1.41,end*45),.217,.038,7,9);
      cord(new V(x,7.618,z),new V(0,6.46,z),.44,.046,2,11);
    }
    bar(0,6.091,z,15.61,.318,.341,1);
    bar(0,6.222,z,15.72,.072,.387,3);
    bar(0,5.94,z,15.72,.052,.388,4);
    const a=new V(0,6.25,z-.255),b=new V(0,6.25,z+.255);
    tube(a,b,.724,3,28);
    tube(a.clone().add(new V(0,0,-.056)),b.clone().add(new V(0,0,.056)),.611,0,28);
    tube(a.clone().add(new V(0,0,-.072)),b.clone().add(new V(0,0,.072)),.36,4,18);
    flush('Finish gate');
    for(let j=-6;j<=6;j++){
      if(j===0)continue;
      const t=j*1.064;
      const h=.611+.12*Math.cos(j*2.368);
      const seed=range(0,tau);
      grid(6,4,4+Math.abs(j)%2,seed,(u,v)=>new V(t+(v-.5)*.738*(1.-u*.91),5.95-h*u,z));
    }
    clothGroup('Burgees');
  }

  for(const {positions,detail,faces,name,material} of pages.values()){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setAttribute('detail',new T.Float32BufferAttribute(detail,4));
    g.setIndex(faces);
    g.computeVertexNormals();g.computeBoundingSphere();
    if(material===silk)g.boundingSphere.radius+=.83;
    deckObjects.push(add(new T.Mesh(g,material),name));
  }
  pages.clear();

  // Project the static fittings into one mipmapped contact texture. This
  // leaves the moving shadow camera's full resolution for the athlete.
  function rigShadows(){
    const flat=new T.Scene();
    const matte=shader(`
      uniform vec3 uSun;
      void main(){
        vec2 q=position.xz-position.y*uSun.xz/uSun.y;
        gl_Position=vec4(q/vec2(7.8,51.8),0.,1.);
      }
    `,`void main(){gl_FragColor=vec4(0.,0.,0.,1.);}`,{side:T.DoubleSide});
    for(const b of deckObjects){
      const m=new T.Mesh(b.geometry,matte);m.frustumCulled=false;flat.add(m);
    }
    const target=own(new T.WebGLRenderTarget(648,4096,{
      minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,
      generateMipmaps:true,depthBuffer:false
    }));
    const previous=renderer.getRenderTarget(),base=renderer.getClearColor(new T.Color());
    const alpha=renderer.getClearAlpha();
    renderer.setClearColor(0xffffff,1);
    renderer.setRenderTarget(target);
    renderer.clear();renderer.render(flat,new T.Camera());
    renderer.setRenderTarget(previous);
    renderer.setClearColor(base,alpha);
    matte.dispose();
    uniforms.uShade={value:target.texture};
  }
  rigShadows();

  // Terns bank over the shipping lane. The shoulder drives the elbow
  // and the primary feathers lag the short climbing strokes.
  const body=[],wing=[],indexes=[];
  for(let i=0;i<9;i++){
    const seed=i%3*.076;
    const offset=Math.floor(i/3)*2.094+seed+.631;
    const h=3.34+rand()*3.22;
    const k=body.length/3;
    const addFeather=(x,y,z,w)=>{
      body.push(x,y,z);wing.push(offset,h,w,i);
      return body.length/3-1;
    };
    addFeather(.26,-.018,0,0);addFeather(.034,.061,0,0);
    addFeather(-.29,-.01,-.093,0);addFeather(-.29,-.01,.093,0);addFeather(-.17,.007,0,0);
    indexes.push(k,k+1,k+2,k,k+3,k+1,k+1,k+2,k+4,k+1,k+4,k+3);
    for(let side of [-1,1]){
      for(let j=0;j<=5;j++){
        const f=j/5;
        const lead=.14-.223*f*f-.061*f*f*f;
        const trailing=-.148-.021*f-.016*f*f;
        const q=addFeather(lead,.014,.63*side*f,f);
        addFeather(f===1?lead:trailing,.0,.63*side*f,f);
        if(j>0)indexes.push(q-2,q-1,q,q,q-1,q+1);
      }
    }
  }
  const flock=new T.BufferGeometry();
  flock.setAttribute('position',new T.Float32BufferAttribute(body,3));
  flock.setAttribute('cruise',new T.Float32BufferAttribute(wing,4));
  flock.setIndex(indexes);
  const tern=add(new T.Mesh(flock,shader(shared+`
    attribute vec4 cruise;
    varying vec3 body,point;
    void main(){
      float off=cruise.x;
      float f=cruise.z;
      float a=off+uTime*.137;
      vec3 lead=vec3(cos(a)*33.,cruise.y+.73*sin(a*3.),sin(a)*67.);
      vec3 heading=normalize(vec3(-33.*sin(a),2.19*cos(a*3.),67.*cos(a)));
      vec3 right=normalize(vec3(-heading.z,0.,heading.x));
      vec3 local=position;
      float flapping=smoothstep(.22,.88,sin(uTime*1.32+off));
      float amplitude=sin(uTime*12.27+off*5.-f*.92);
      float elevation=.36-.42*f+flapping*.85*amplitude;
      local.y+=abs(local.z)*sin(elevation)+local.z*.37*cos(a*3.16);
      local.z*=cos(elevation);
      point=lead+heading*local.x+right*local.z+vec3(0.,local.y,0.);
      body=mix(vec3(.737,.602,.513),vec3(.103,.108,.127),smoothstep(.55,.95,f));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
    }
  `,shared+`
    varying vec3 body,point;
    void main(){
      gl_FragColor=vec4(veil(body,point),1.);
      #include <colorspace_fragment>
    }
  `,{side:T.DoubleSide})),'Terns');
  tern.frustumCulled=false;

  // The twenty fixed lanterns and a circular buffer of tiny foot scuffs
  // share one point draw. Positions are supplied by the movement driver.
  const capacity=84;
  const trailGeo=new T.BufferGeometry();
  const loc=new T.BufferAttribute(new Float32Array((lamps.length+capacity)*3),3).setUsage(T.DynamicDrawUsage);
  const spark=new T.BufferAttribute(new Float32Array((lamps.length+capacity)*4),4).setUsage(T.DynamicDrawUsage);
  for(let i=0;i<lamps.length;i++){
    loc.setXYZ(i,...lamps[i]);spark.setXYZW(i,0,0,0,-1);
  }
  for(let i=0;i<capacity;i++)spark.setXYZW(i+lamps.length,-5,0,0,1);
  trailGeo.setAttribute('position',loc);trailGeo.setAttribute('lightEvent',spark);
  const glow=add(new T.Points(trailGeo,shader(shared+`
    uniform vec2 uFrame;
    attribute vec4 lightEvent;
    varying vec4 glow;
    void main(){
      vec3 p=position;
      float size=.41;
      if(lightEvent.w<.0){
        float activeSide=sign(p.x);
        float alpha=1.-smoothstep(6.91,7.68,activeSide*uEye.x);
        glow=vec4(.986,.512,.136,.454*alpha);
      }else{
        float f=clamp((uTime-lightEvent.x)/.282,0.,1.);
        float gust=lightEvent.w;
        p.xz+=lightEvent.yz*f*(1.83-.83*f);
        p.y+=.117*gust*f*(1.-f)*4.;
        size=.015+gust*.024;
        glow=vec4(.916,.591,.237,(1.-f)*.53*gust);
      }
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      gl_PointSize=clamp(size*.5*uFrame.y*projectionMatrix[1][1]/max(.03,gl_Position.w),1.3,95.);
      if(glow.a<=.003)gl_Position.x=3.*gl_Position.w;
    }
  `,`
    varying vec4 glow;
    void main(){
      vec2 d=gl_PointCoord-.5;
      float f=max(.0,1.-2.*length(d));
      gl_FragColor=vec4(glow.rgb,glow.a*f*f*f);
      #include <colorspace_fragment>
    }
  `,{transparent:true,depthWrite:false,blending:T.AdditiveBlending})),'Copper dust');
  glow.frustumCulled=false;
  let next=0;
  function step(point,direction,pressure=.7){
    if(!point||!direction)return;
    const power=Math.max(.0,Math.min(1,pressure));
    for(let j=0;j<7;j++){
      const k=lamps.length+next;
      const a=rand()*tau;
      const dx=Math.cos(a),dz=Math.sin(a);
      loc.setXYZ(k,point.x+.043*dx,.019,point.z+.043*dz);
      spark.setXYZW(k,uniforms.uTime.value,(dx-.86*direction.x)*.135,
        (dz-.86*direction.z)*.135,power*range(.43,1.18));
      next=(next+1)%capacity;
    }
    loc.needsUpdate=spark.needsUpdate=true;
  }

  scene.add(root);
  // Quantize in the light's image plane, where a texel has constant
  // width in metres. Diagonal runs then leave fixed deck shadows still.
  const right=new V().crossVectors(key.shadow.camera.up,normal).normalize();
  const top=new V().crossVectors(normal,right);
  const shadowCenter=new V();
  const snap=(x,size)=>Math.round(x/size)*size-x;
  function update(t,camera,aim){
    uniforms.uTime.value=t;
    uniforms.uEye.value.copy(camera.position);
    uniforms.uAim.value.copy(aim);
    renderer.getDrawingBufferSize(uniforms.uFrame.value);
    shadowCenter.set(aim.x,0,aim.z);
    const dx=snap(shadowCenter.dot(right),extent*2/key.shadow.mapSize.x);
    const dy=snap(shadowCenter.dot(top),extent*2/key.shadow.mapSize.y);
    shadowCenter.addScaledVector(right,dx).addScaledVector(top,dy);
    key.target.position.copy(shadowCenter);
    key.position.copy(shadowCenter).addScaledVector(normal,24);
    vehicles(t,camera);
  }
  function dispose(){
    scene.remove(root);key.shadow.dispose();
    held.forEach(o=>o.dispose());
    held.clear();
  }
  return {
    radius:48,halfWidth:7,halfLength:48,
    bounds:{minX:-7,maxX:7,minZ:-48,maxZ:48},
    startZ:-45,finishZ:45,update,step,dispose
  };
}
