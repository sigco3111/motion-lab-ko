// A single interleaved material stream for the dressed rock, broken blocks
// and high vaults. All coordinates are world metres.
export class Stone{
  constructor(){this.points=[];this.detail=[];this.indices=[]}
  point(x,y,z,shade=1,slot=0,u=0,v=0){
    const k=this.points.length/3;
    this.points.push(x,y,z);
    this.detail.push(shade,slot,u,v);
    return k;
  }
  face(a,b,c){this.indices.push(a,b,c)}
  strip(a,b,c,d){this.indices.push(a,b,d,d,c,a)}
  quad(a,b,c,d,shade=1,slot=0){
    const k=this.point(...a,shade,slot,.002,.002);
    this.point(...b,shade,slot,.998,.002);
    this.point(...c,shade,slot,.998,.998);
    this.point(...d,shade,slot,.002,.998);
    this.indices.push(k,k+1,k+2,k,k+2,k+3);
  }
  emit(T){
    if(!this.points.length)return null;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    g.setAttribute('detail',new T.Float32BufferAttribute(this.detail,4));
    g.setIndex(this.indices);
    g.computeVertexNormals();g.computeBoundingSphere();
    this.points=this.indices=this.detail=null;
    return g;
  }
}

export function rig(T,scene,renderer,A,options){
  const group=new T.Group(),V=T.Vector3;
  group.name='The Weir';
  const hard=new T.Scene();
  const ledger=new Set(),items=[];
  const own=q=>(ledger.add(q),q);
  const quality=options.quality||'high';
  const high=quality==='high'||quality==='ultra';
  const low=quality==='low';
  function add(o,name,parent=group){
    o.name=name;
    if(o.geometry)own(o.geometry);
    if(o.material)own(o.material);
    items.push(o);
    parent.add(o);return o;
  }
  function mesh(geo,mat,name,opaque=true){
    const q=add(new T.Mesh(geo,mat),name);
    q.receiveShadow=true;
    if(opaque)hard.add(new T.Mesh(geo,mat));
    return q;
  }
  const maxAF=renderer.capabilities.getMaxAnisotropy();
  const images=new T.TextureLoader();
  const texture=async(name,repeat=false)=>{
    const src=A['eyrie'+name];
    if(!src)throw Error('Eyrie requires eyrie'+name);
    const texture=own(await images.loadAsync(src));
    texture.colorSpace=T.SRGBColorSpace;
    if(repeat)texture.wrapS=texture.wrapT=T.MirroredRepeatWrapping;
    texture.anisotropy=Math.min(maxAF,high?8:4);
    return texture;
  };
  const data=(pix,w,h,format=T.RGBAFormat,tile=true)=>{
    const q=own(new T.DataTexture(pix,w,h,format,T.UnsignedByteType));
    q.generateMipmaps=true;
    q.minFilter=T.LinearMipmapLinearFilter;q.magFilter=T.LinearFilter;
    if(tile)q.wrapS=q.wrapT=T.RepeatWrapping;
    q.needsUpdate=true;
    return q;
  };
  const sun=new V(-.724,.47,.505).normalize();
  const uniform={
    uTime:{value:0},uSun:{value:sun},uGain:{value:1},
    uEye:{value:new V()},uAim:{value:new V()},
    uHull:{value:new T.Vector4(0,0,0,0)},uHeading:{value:new T.Vector2(0,1)},
    uFeet:{value:Array.from({length:4},()=>new T.Vector4(0,0,0,0))},
    uBeacon:{value:Array.from({length:40},()=>new T.Vector4(0,0,0,0))},
    uWeather:{value:null},uAo:{value:null},
    uWorldShadow:{value:null},uProject:{value:new T.Matrix4()},
    uN:{value:high?4096:low?2048:3072},uWind:{value:new T.Vector2()}
  };
  const material=(vertexShader,fragmentShader,options={})=>new T.ShaderMaterial({
    vertexShader,fragmentShader,uniforms:options.lights?
      {...T.UniformsUtils.clone(T.UniformsLib.lights),...uniform}:uniform,
    defines:{SHAFT_STEPS:high?11:low?4:7,CHEAP:low?1:0},
    ...options
  });
  function dispose(){
    scene.remove(group);
    for(const item of items)if(item.shadow)item.shadow.dispose();
    for(const item of ledger)item.dispose();
    hard.clear();group.clear();
    ledger.clear();
  }
  const contactSize=1536;
  const contact=new Uint8Array(contactSize**2).fill(255);
  uniform.uAo.value=data(contact,contactSize,contactSize,T.RedFormat,false);
  function darken(x,z,rx,rz,weight=.87){
    const pitch=contactSize/720;
    const px=x*pitch+contactSize*.5,pz=z*pitch+contactSize*.5;
    const sx=rx*pitch,sz=rz*pitch;
    const i0=Math.max(0,Math.floor(px-sx)),i1=Math.min(contactSize,Math.ceil(px+sx));
    const j0=Math.max(0,Math.floor(pz-sz)),j1=Math.min(contactSize,Math.ceil(pz+sz));
    for(let j=j0;j<j1;j++)for(let i=i0;i<i1;i++){
      const d=((i+.5-px)/sx)**2+((j+.5-pz)/sz)**2;
      if(d>1)continue;
      const k=j*contactSize+i;
      contact[k]=Math.max(45,contact[k]*(1-weight*(1-d)**2));
    }
  }
  return {T,V,group,scene,renderer,hard,own,add,mesh,data,texture,uniform,sun,
    material,dispose,darken,low,high};
}
