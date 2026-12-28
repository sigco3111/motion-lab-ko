/**
 * The Weir. One metre per world unit, Y up. Sirocco departs toward +Z.
 * Birds-eye landscape, vaults and materials use no external runtime assets.
 */
import {flightGates,highlands} from './relief.js';
import {collisions} from './collision.js';
import {rig} from './drawing.js';
import {lighting,shadow} from './light.js';
import {surface} from './surface.js';
import {rim} from './terrain.js';
import {basalt} from './basalt.js';
import {shrine} from './shrine.js';
import {wind} from './wind.js';
import {wake} from './wake.js';

export async function createEyrie(THREE,scene,renderer,A,loadModel,options={}){
  const T=THREE,E=rig(T,scene,renderer,A,options);
  try{
    const ready=lighting(E);
    E.gates=flightGates(T);
    E.land=highlands(T);
    E.physics=collisions(T,E.land);
    await ready;
    surface(E);
    E.mesh(E.land.geometry,E.materials.land,'The Weir');
    rim(E);
    basalt(E);
    shrine(E);
    wind(E);
    const motion=wake(E);
    shadow(E);
    scene.add(E.group);
    const U=E.uniform;
    const focus=new T.Vector3(0,2,0);
    function update(t,camera,aim=focus){
      U.uTime.value=t;
      U.uEye.value.copy(camera.position);
      U.uAim.value.copy(aim);
      E.aim(t,aim);
      motion.update(t);
    }
    const {collide,resolve,raycast,cameraDistance,obstacleCount}=E.physics;
    return {group:E.group,radius:300,groundRadius:40,heightAt:E.land.heightAt,gates:E.gates,
      collide,resolve,raycast,cameraDistance,obstacleCount,update,dispose:E.dispose,
      contacts:motion.contacts,step:motion.step,wash:motion.wash};
  }catch(e){
    E.dispose();
    throw e;
  }
}
