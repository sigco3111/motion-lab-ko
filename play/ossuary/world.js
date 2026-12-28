import {local} from './masonry.js';
import {daylight,shadow,probe} from './daylight.js';
import {architecture} from './chapel.js';
import {pavement} from './pavement.js';
import {solar} from './sun.js';
import {silk} from './silk.js';
import {breath} from './breath.js';
import {wounds} from './wounds.js';

function bounds(T){
  const ray=new T.Vector3();
  function cameraDistance(target,desired,r=.2){
    ray.subVectors(desired,target);
    const d=ray.length();
    if(d<.0001)return 0;
    const extent=Math.max(.1,21.68-r);
    const a=ray.x*ray.x+ray.z*ray.z;
    const b=target.x*ray.x+target.z*ray.z;
    const c=target.x*target.x+target.z*target.z-extent*extent;
    let u=a>1e-7?(-b+Math.sqrt(Math.max(0,b*b-a*c)))/a:1;
    if(ray.y<-.001)u=Math.min(u,(r-target.y)/ray.y);
    return Math.max(0,Math.min(1,u))*d;
  }
  function collide(p,r=.0){
    const h=Math.hypot(p.x,p.z),q=h+r-18;
    if(q<=.000001)return null;
    const normal=new T.Vector3(-p.x,0,-p.z).normalize();
    return {kind:'edge',normal,depth:q};
  }
  function resolve(p,r=0){
    const hit=collide(p,r);
    if(hit)p.addScaledVector(hit.normal,hit.depth);
    return hit;
  }
  return {radius:18,groundRadius:18,heightAt:()=>0,cameraDistance,resolve,collide};
}

export async function createOssuary(T,scene,renderer,A,loadModel,options={}){
  const group=new T.Group(),hard=new T.Scene(),uniform={};
  group.name='The Ossuary';
  const quality=options.quality||'high';
  const high=quality==='high'||quality==='ultra',low=quality==='low';
  const ownables=new Set(),own=o=>(ownables.add(o),o);
  function add(o,name){
    if(o.geometry)own(o.geometry);
    if(o.material)own(o.material);
    if(o.shadow)own(o.shadow);
    group.add(o);o.name=name;return o;
  }
  function mat(vertexShader,fragmentShader,opts={}){
    const shader=new T.ShaderMaterial({
      vertexShader,fragmentShader,
      uniforms:opts.lights?{...T.UniformsUtils.clone(T.UniformsLib.lights),...uniform}:uniform,
      defines:{CHEAP:low?1:0,VOLUME_STEPS:low?5:high?13:8},
      ...opts
    });
    shader.forceSinglePass=true;
    return shader;
  }
  function dress(blocks,name,cast=true){
    const geometry=blocks.finish(T);
    const mesh=add(new T.Mesh(geometry,E.stone),name);
    if(cast)hard.add(new T.Mesh(geometry,E.stone));
    return mesh;
  }
  const sun=new T.Vector3(...local(-.923,.413,-.29)).normalize();
  const E={T,scene,renderer,high,low,own,group,hard,mat,add,dress,uniform,sun};
  function dispose(){
    E.releaseProbe?.();
    group.removeFromParent();
    for(const item of ownables)item.dispose?.();
    ownables.clear();group.clear();hard.clear();
  }
  try{
    await daylight(E,A);
    architecture(E);
    solar(E);
    silk(E);
    breath(E);
    pavement(E);
    const fx=wounds(E);
    shadow(E);
    const center=new T.Vector3(0,1,0);
    E.moveLight(0,center);
    if(options.probe!==false)probe(E);
    scene.add(group);
    function update(t,camera,aim=center){
      E.moveLight(t,aim);
      fx.update(t);
      E.reflect(camera);
    }
    const surface={noise:uniform.uDust,stone:uniform.uPall,mirror:uniform.uMirror,disturb:uniform.uDisturb.value,low};
    return {group,sun,key:E.key,update,dispose,contacts:E.contacts,surface,...bounds(T),
      reset:fx.reset,cut:fx.cut,impact:fx.impact,step:fx.step};
  }catch(error){dispose();throw error;}
}
