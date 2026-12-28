// Skyhook harbor. The city is an opaque, atlas-painted set behind the stage.
// A single small shader handles sky bounce, sunset highlights and distance haze.
function coastalLight(T,map) {
  map.anisotropy=4;
  return new T.ShaderMaterial({
    name:'Port afternoon', side:T.DoubleSide, vertexColors:true, toneMapped:false,
    uniforms:{paint:{value:map}},
    vertexShader: /* glsl */`
      varying vec2 page;
      varying vec3 pigment, town, wall;
      void main() {
        vec4 world=modelMatrix*vec4(position,1.);
        wall=normalize((vec4(normalMatrix*normal,0.)*viewMatrix).xyz);
        pigment=color.rgb;
        page=uv;
        town=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 page;
      varying vec3 pigment, town, wall;
      uniform sampler2D paint;
      void main() {
        vec3 ray=town-cameraPosition;
        float range=length(ray);
        vec3 eye=ray/max(range,.001);
        vec3 sun=vec3(-.581,.706,-.403);
        vec3 n=normalize(wall)*(gl_FrontFacing?1.:-1.);
        float height=n.y*.5+.5;
        float facing=dot(n,sun);
        float direct=smoothstep(-.09,.61,facing);
        float glint=pow(max(0.,dot(n,normalize(sun-eye))),12.);
        float fade=smoothstep(8.,48.,range);
        float rim=1.-abs(dot(eye,n));
        vec3 color=texture2D(paint,page,.235).rgb*pigment;
        vec3 light=mix(vec3(.36,.32,.44),vec3(.68,.83,.98),height);
        light+=direct*vec3(.89,.52,.26);
        // Ivory duck canvas is translucently lit by the low sun.
        float fabric=step(.818,page.y)*(1.-step(.166,page.x));
        light+=fabric*vec3(.64,.417,.183)*max(.33,-facing);
        color=color*light+.007*vec3(.84,1.15,2.2);
        float gilt=step(.333,page.x)*step(.635,page.y)*(1.-step(.818,page.y))*(1.-step(.5,page.x));
        color+=(.163*glint+.063*rim*rim)*direct*vec3(1.,.76,.39);
        color+=gilt*(.36*glint+.053)*vec3(1.,.73,.28);
        float warmth=smoothstep(-.43,.94,dot(eye.xz,vec2(-.86,-.48)));
        vec3 mist=mix(vec3(.42,.54,.77),vec3(.79,.63,.51),warmth*.68);
        float low=1.-smoothstep(-14.,-.84,town.y);
        float haze=min(.92,.016+.201*fade+low*.463);
        vec3 skyColor=mix(mist,vec3(.631,.642,.809),low*.45);
        color=mix(color,skyColor,haze);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }
    `
  });
}


// Small gulls glide in uneven groups. Each wing bends at the wrist before its
// long outer primaries follow through. The whole flock shares one draw.
function makeGulls(T,root) {
  const flights=[
    [-.132,30.77,3.361,-.055,3,.51],
    [1.596,22.89,4.711,.062,2,.59],
    [2.734,34.56,5.191,-.052,4,.52],
    [4.151,26.44,4.123,.045,3,.54],
  ];
  const birds=[], rgb=[], indexes=[];
  const shade=(hex)=>new T.Color(hex).toArray();
  const lead=shade(0x555463),primary=shade(0x706670);
  const feather=shade(0xae9890),white=shade(0xe4d7b0);
  for (const [arc,dist,height,speed,count,size] of flights) {
    for(let j=0;j<count;j++) {
      const k=birds.length,phase=19.214*k;
      const first=rgb.length/3;
      const start=arc+(j-(count-1)*.5)*.044;
      const level=height+.43*Math.sin(phase)-.318*j;
      const length=size*(.913+.115*Math.cos(phase));
      birds.push({first,phase,start,dist,level,speed,length});
      for (const ink of [lead,white,primary,primary,lead]) rgb.push(...ink);
      for (const sub of [[0,1,2],[1,3,2],[3,4,2]]) indexes.push(...sub.map(v=>first+v));
      for (let side=0;side<2;side++) {
        const begin=rgb.length/3;
        for (let v=0;v<=4;v++){
          rgb.push(...(v===4?lead:feather),...(v===0?feather:primary));
          const a=begin+v*2;
          if(v>0)indexes.push(a-2,a-1,a, a,a-1,a+1);
        }
      }
    }
  }
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(rgb.length),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',pos);
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.setIndex(indexes);
  const gulls=new T.Mesh(geo,new T.MeshBasicMaterial({
    vertexColors:true,side:T.DoubleSide,fog:false,toneMapped:false
  }));
  gulls.name='Above the tide';gulls.frustumCulled=false;root.add(gulls);
  const p=new T.Vector3(),space=new T.Matrix4(),translation=new T.Vector3();
  const attitude=new T.Euler(0,0,0,'YXZ');
  let cursor=0;
  function set(x,y,z) {
    p.set(x,y,z).applyMatrix4(space);pos.setXYZ(cursor++,p.x,p.y,p.z);
  }
  return function flight(t,camera) {
    for(const bird of birds) {
      const {first,phase,start,dist,level,speed,length}=bird;
      const a=start+t*speed;
      const ring=dist+5.65*Math.sin(a*3.64+phase*.04);
      const radial=5.65*3.64*speed*Math.cos(a*3.64+phase*.04);
      const angle=-a+Math.atan2(radial,speed*ring);
      const bank=.414*Math.sin(t*.577+phase)+.294*Math.cos(a*3.64);
      const y=level+.721*Math.sin(t*.521+phase*.34)+.487*Math.cos(a*3.-1.6);
      const gust=Math.max(0.,Math.sin(t*1.201+phase)-.36);
      const beat=t*9.588+phase;
      const pitch=.113*Math.cos(.521*t+phase*.34)-.07*gust*Math.sin(beat);
      attitude.set(bank,angle,pitch);
      translation.set(Math.sin(a)*ring,y,-Math.cos(a)*ring);
      space.makeRotationFromEuler(attitude);
      const away=translation.distanceToSquared(camera.position);
      space.scale(p.setScalar(length*Math.min(1.,Math.max(0.,(away-64.)/98.))));
      space.setPosition(translation);
      cursor=first;
      set(.37,.019,0.); set(.207,.094,-.032); set(-.171,-.041,.062);
      set(-.141,.056,-.074); set(-.463,.035,0.);
      for(let side=-1;side<=1;side+=2) {
        let z=0.,h=0.;
        for(let k=0;k<=4;k++) {
          const f=k*.25;
          const bend=.361-.733*f+.979*gust*Math.sin(beat-.69*f)+side*.112*bank;
          if(k!==0) {h+=.25*Math.sin(bend);z+=side*.25*Math.cos(bend)}
          const x=.254*f-.531*f*f;
          const w=.142*(1.-.976*f*f);
          set(x+w,h+.028,z);
          set(x-w,h,z);
        }
      }
    }
    pos.needsUpdate=true;
  };
}

// Child pivots retain their imported transform. Only the flexible pennant is
// deformed, with the knot and rolled hem traveling on the same wave.
function skyCourier(o) {
  const {rate,bearing,level,radius}=o.userData;
  const prop=o.children.find(c=>c.userData.role==='screw');
  const tail=o.children.find(c=>c.userData.role==='pennant');
  tail.geometry=tail.geometry.clone();
  const pos=tail.geometry.attributes.position;
  const rest=pos.array.slice();
  return function sail(t,camera) {
    const a=bearing+rate*t;
    const h=level+.315*Math.sin(t*.294+bearing)+.178*Math.sin(t*.57);
    const r=radius+1.94*Math.sin(a*2.776);
    const turn=Math.atan2(1.94*2.776*Math.cos(a*2.776),r);
    o.position.set(Math.sin(a)*r,h,-Math.cos(a)*r);
    o.visible=o.position.x*camera.position.x+o.position.z*camera.position.z<r*r*.54;
    o.rotation.set(.051*Math.sin(t*.318+bearing),-a+turn,.045*Math.cos(t*.391),'YXZ');
    prop.rotation.x=prop.userData.rate*t;
    for(let k=0;k<rest.length;k+=3) {
      const u=-rest[k]*.718;
      const phase=t*6.94-u*5.48;
      pos.setXYZ(k/3,rest[k],rest[k+1]+.142*u*Math.sin(phase),rest[k+2]+.281*u*Math.cos(phase*.87));
    }
    pos.needsUpdate=true;
  };
}

export async function createHarbor(THREE,scene,A,loadModel) {
  const {scene:harbor}=await loadModel(A.harbor);
  const rotors=[],spheres=[];
  let finish;
  harbor.name='Meridian Harbor';
  harbor.traverse(o=>{
    const meta=o.userData;
    if(meta.role==='orrery')spheres.push({o,rate:meta.rate});
    if(meta.role==='rotor') rotors.push({o,rate:meta.rate,start:meta.offset});
    if(!o.isMesh)return;
    if(!finish)finish=coastalLight(THREE,o.material.map);
    o.material=finish;
    o.castShadow=o.receiveShadow=false;
  });
  scene.add(harbor);
  const flight=makeGulls(THREE,scene);
  const couriers=harbor.children.filter(o=>o.userData.role==='courier').map(skyCourier);
  const frustum=new THREE.Frustum(), vp=new THREE.Matrix4();
  const districts=harbor.children.filter(o=>o.userData.role!=='courier').map(o=>{
    const box=new THREE.Box3().setFromObject(o).expandByScalar(.34);
    const {x,z}=box.getCenter(new THREE.Vector3());
    return {o,box,x,z,cutoff:.524*(x*x+z*z)};
  });
  function update(t,camera){
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    // Very narrow screens and long zooms can put the camera outside the
    // harbor. Hide near-side scenery before it could block a sparring partner.
    const eye=camera.position;
    for(const {o,box,x,z,cutoff} of districts){
      o.visible=x*eye.x+z*eye.z<cutoff&&frustum.intersectsBox(box);
    }
    for(const step of couriers)step(t,camera);
    flight(t,camera);
    for(const {o,rate} of spheres)o.rotation.y=rate*t;
    for(const item of rotors)item.o.rotation.z=item.start+item.rate*t;
  }
  return {update};
}

