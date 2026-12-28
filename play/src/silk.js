import {Matrix4,Vector3 as V,DynamicDrawUsage} from 'three'
const v=(...a)=>new V(...a)
const clamp=t=>Math.max(0,Math.min(1,t))
const ease=t=>{t=clamp(t);return t*t*(3-2*t)}
const mix=(a,b,k)=>a+k*(b-a)
export function makeSilk(d,meta,buffer){
 if(!buffer||!meta)return null
 const obj=d.meshes.find(a=>a.name===meta.node),neck=d.byName[meta.bone]
 if(!obj||!neck)throw Error('Missing scarf attachment')
 const g=obj.geometry,attr=g.attributes.position,buf=attr.array
 attr.setUsage(DynamicDrawUsage)
 g.attributes.normal.setUsage(DynamicDrawUsage)
 const n=meta.knots-1,bind=v(...meta.bindNeck)
 const p=Array.from({length:n+1},()=>v()),old=p.map(()=>v())
 const fwd=new Matrix4(),inv=new Matrix4()
 const a=v(),b=v(),c=v(),side=v(),axis=v(),normal=v(),location=v(),carry=v(1,0,0)
 const knots=meta.neutralKnots.map(k=>v(...k))
 const clips=new Map()
 for(const [name,desc] of Object.entries(meta.clips)){
  const {knots:k,positions:x}=desc
  clips.set(name,{...desc,guide:new Float32Array(buffer,k.byteOffset,k.byteLength/4),
   values:new Int16Array(buffer,x.byteOffset,x.byteLength/2)})
 }
 function transform(){
  fwd.multiplyMatrices(neck.matrixWorld,obj.skeleton.boneInverses[meta.boneIndex]).multiply(obj.bindMatrix)
  fwd.multiply(new Matrix4().makeTranslation(bind.x,bind.y,bind.z))
  inv.copy(fwd).invert()
 }
 function reset(){
  transform()
  for(let i=0;i<=n;i++){
   p[i].copy(knots[i]).applyMatrix4(fwd);old[i].copy(p[i])
  }
  carry.set(.875,0,.485).transformDirection(fwd)
  draw()
 }
 const volumes=[
  ['HeadCenter','HeadOrigin',.158],['HeadOrigin','Chest',.152],
  ['Chest','Belly',.188],['Belly','Pelvis',.177],
  ...['Left','Right'].flatMap(s=>[
   ['Spine2Origin',s+'ArmOrigin',.146],[s+'ArmOrigin',s+'Elbow',.118],
   [s+'Elbow',s+'Wrist',.105],['Pelvis',s+'Knee',.148]
  ])
 ].map(([start,end,radius])=>({start,end,radius,base:v(),dir:v(),f:0}))
 function avoid(){
  for(const {base,dir,radius,f} of volumes){
   for(let i=2;i<=n;i++){
    a.subVectors(p[i],base)
    a.addScaledVector(dir,-clamp(a.dot(dir)*f))
    const length=a.lengthSq()
    if(length>=radius*radius||length<1e-12)continue
    p[i].addScaledVector(a,(radius/Math.sqrt(length)-1)*ease((i-.6)/3))
   }
  }
  for(let j=2;j<=n;j++)p[j].y=Math.max(.032,p[j].y)
 }
 let first=0,second=0,w=0,clip,amount=0,t=0
 function read(){
  const h=d.performance
  clip=clips.get(h?.name);amount=clip?h.weight:0
  if(!clip)return
  const u=clamp(h.frame/24/clip.seconds)*(clip.samples-1)
  first=Math.floor(u);second=Math.min(clip.samples-1,first+1);w=u-first
 }
 function guide(i){
  const b=clip.guide,u=3*(first*(n+1)+i),z=3*(second*(n+1)+i)
  return a.set(mix(b[u],b[z],w),mix(b[u+1],b[z+1],w),mix(b[u+2],b[z+2],w)).applyMatrix4(fwd)
 }
 function step(dt){
  read();transform();t+=dt
  if(amount>=.99999){
   for(let i=0;i<=n;i++){old[i].copy(p[i]);p[i].copy(guide(i))}
   return
  }
  p[0].copy(knots[0]).applyMatrix4(fwd)
  for(const h of volumes){
   d.anchor(h.start,h.base);d.anchor(h.end,h.dir).sub(h.base);h.f=1/Math.max(.0001,h.dir.lengthSq())
  }
  const length=mix(meta.neutralLength,clip?.length||meta.neutralLength,amount)/n
  axis.set(.025,.045,-1).transformDirection(fwd)
  for(let i=1;i<=n;i++){
   const x=p[i],k=i/n
   a.copy(x).sub(old[i]).multiplyScalar(Math.exp(-dt*4.95)).clampLength(0,dt*11)
   old[i].copy(x)
   x.add(a).addScaledVector(axis,dt*dt*(3.5-.8*k))
   x.y-=dt*dt*8.4
   x.x+=dt*dt*(3.6*Math.sin(6*t-6*k)+1.37*Math.sin(12.4*t-9*k))
   x.z+=dt*dt*1.25*Math.cos(9.2*t-14*k)
   if(amount>0)x.lerp(guide(i),amount*amount*.27)
  }
  for(let j=0;j<6;j++){
   b.copy(p[0]).addScaledVector(axis,length)
   p[1].lerp(b,.24)
   for(let i=1;i<n;i++)p[i].lerp(c.addVectors(p[i-1],p[i+1]).multiplyScalar(.5),.061)
   for(let i=1;i<=n;i++){
    a.subVectors(p[i],p[i-1])
    const ratio=1-length/Math.max(.00001,a.length())
    if(i>1)p[i-1].addScaledVector(a,.46*ratio)
    p[i].addScaledVector(a,-(i===1?1:.54)*ratio)
   }
   if(j%2)avoid()
  }
 }
 const pattern=Array.from({length:meta.rows},(_,i)=>{
  const u=i/(meta.rows-1)
  return Array.from({length:meta.columns},(_,j)=>{
   const z=j*2/(meta.columns-1)-1,k=n*(u-u**5*((1-Math.abs(z))**1.15*.146+.026*(.5-.5*z)))
   const f=Math.min(n-1,Math.floor(k)),h=k-f,h2=h*h,h3=h*h2
   return {u,z,f,h,coeff:[-.5*h3+h2-.5*h,1.5*h3-2.5*h2+1,-1.5*h3+2*h2+.5*h,.5*h3-.5*h2]}
  })
 })
 function draw(){
  if(amount<.99999){
   const layers=meta.vertices/2
   side.copy(carry)
   for(let i=0;i<meta.rows;i++){
    const row=pattern[i],{f,h,u}=row[0]
    const tangent=Math.round(u*n)
    axis.subVectors(p[Math.min(n,tangent+1)],p[Math.max(0,tangent-1)]).normalize()
    if(i===0){
     b.set(1,0,.11).transformDirection(fwd)
     side.addScaledVector(b,side.dot(b)<0?-.24:.24)
    }
    side.addScaledVector(axis,-axis.dot(side)).normalize()
    if(!i)carry.copy(side)
    const theta=(.31*Math.sin(7.6*u-6.71*t)+.19*Math.sin(13.9*u-11.57*t+.52))*(.15+1.36*u)
    c.copy(side).applyAxisAngle(axis,theta)
    normal.crossVectors(axis,c).normalize()
    const width=(.78+.22*ease(u/.32))*(1-.19*ease((u-.72)/.28))*.036*(1+.043*Math.sin(13.9*u-7.26*t))
    for(let j=0;j<row.length;j++){
     const {z,f,coeff}=row[j]
     location.setScalar(0)
     for(let k=0;k<4;k++)location.addScaledVector(p[Math.max(0,Math.min(n,f+k-1))],coeff[k])
     const y=.0038*Math.sin(4.5*z+3.37*u-1.8*t)*(.59+.41*u)+.0016*Math.cos(8.1*z+.15+4.26*u-2.1*t)
     location.addScaledVector(c,width*z).addScaledVector(normal,y)
     const x=i*row.length+j
     for(let back=0;back<=1;back++){
      b.copy(location).addScaledVector(normal,meta.halfThickness*(1-2*back)).applyMatrix4(inv).add(bind)
      b.toArray(buf,3*(x+layers*back))
     }
    }
   }
  }
  if(amount>0){
   const n=buf.length,values=clip.values,scale=clip.positions.scale,i0=first*n,i1=second*n
   for(let i=0;i<n;i++){
    const src=mix(values[i0+i],values[i1+i],w)*scale+meta.bindNeck[i%3]
    buf[i]=amount>=.99999?src:mix(buf[i],src,amount)
   }
  }
  attr.needsUpdate=true
  g.computeVertexNormals()
 }
 reset()
 return {reset(){amount=0;clip=null;reset()},step,draw,p,obj}
}

