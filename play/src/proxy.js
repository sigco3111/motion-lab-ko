export function setupTarget(T,model){
  return {zones:[{node:model,center:[0,1.54,0],radius:.214,tag:'head'},{node:model,center:[0,1.16,0],radius:.265,tag:'torso'}],
   update(dt,a){model.rotation.y=a},hit(){}}
}
