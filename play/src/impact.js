import * as T from 'three'
export function makeImpacts(scene){
 const spawn=[],blades=new T.InstancedMesh(new T.OctahedronGeometry(1,0),new T.MeshBasicMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending}),96)
 blades.count=0;blades.frustumCulled=false;scene.add(blades)
 const yellow=new T.Color('#ffdaa0'),red=new T.Color('#ff5215')
 const white=new T.Color('#fffbdd'),Y=new T.Vector3(0,1,0),m=new T.Matrix4(),q=new T.Quaternion(),v=new T.Vector3()
 const burst=(where,heading,power,name)=>{
  for(let i=0;i<32;i++){
   let weight=Math.random()
   let velocity=new T.Vector3(Math.random()-.5,Math.random()-.35,Math.random()-.5).normalize().multiplyScalar((1+weight*4.4)*power).addScaledVector(heading,.6)
   spawn.push({v:velocity,x:where.clone(),t:0,duration:.13+Math.random()*.26,weight})
  }
 }
 const traceList=[]
 const geo=new T.BufferGeometry(),N=40
 const P=new Float32Array(N*2*3),C=new Float32Array(N*2*4),idx=[]
 for(let i=0;i<N-1;i++){let j=i*2;idx.push(j,j+1,j+2,j+2,j+1,j+3)}
 geo.setAttribute('position',new T.BufferAttribute(P,3));geo.setAttribute('color',new T.BufferAttribute(C,4));geo.setIndex(idx)
 let ribbon=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}));ribbon.frustumCulled=false;ribbon.visible=false;scene.add(ribbon)
 let last=0
 function trace(driver){
  const a=driver.action,f=a?.f,t=driver.time;last=t
  if(a&&a.t>a.a.swing-.031&&f<a.a.end+.1){
   let p=driver.anchor(a.a.limb+(a.a.leg?'ToeTip':'Punch')),p2=driver.anchor(a.a.limb+(a.a.leg?'HeelCenter':'Wrist'))
   if(traceList.length===0||traceList.at(-1)[0].distanceTo(p)>.015)traceList.push([p,p2,t,a.a.strength])
  }
  while(traceList.length&&(traceList.length>N||traceList[0][2]<t-.102))traceList.shift()
 }
 function update(dt){
  let k=0
  for(let i=spawn.length-1;i>=0;i--){
   const a=spawn[i];a.t+=dt
   const r=a.t/a.duration
   if(r>=1){spawn.splice(i,1);continue}
   if(k>=96)continue
   a.x.addScaledVector(a.v,dt);a.v.y-=dt*8;a.v.multiplyScalar(Math.exp(-4*dt))
   q.setFromUnitVectors(Y,a.v.clone().normalize())
   const w=.014*(1-r)
   m.compose(a.x,q,v.set(w,w*(4+12*a.weight)*(1-r),w*.58))
   blades.setMatrixAt(k,m);blades.setColorAt(k,yellow.clone().lerp(red,r).lerp(white,Math.max(0,.14-r)*5));k++
  }
  blades.count=k;blades.instanceMatrix.needsUpdate=true;if(k)blades.instanceColor.needsUpdate=true
  let n=traceList.length
  ribbon.visible=n>2
  if(ribbon.visible){
   for(let i=0;i<n;i++){
    const [p,p2,t,w]=traceList[i],age=(last-t)*9.8
    const fade=(1-age)*Math.min(1,i*.6)*w
    p.toArray(P,i*6);p2.toArray(P,i*6+3)
    C.set([1,.62,.17,.65*fade,1,.12,.035,.0],i*8)
   }
   geo.setDrawRange(0,(n-1)*6);geo.attributes.position.needsUpdate=geo.attributes.color.needsUpdate=true
  }
 }
 const clear=()=>{spawn.length=0;traceList.length=0;blades.count=0;ribbon.visible=false}
 return {burst,trace,update,clear}
}
