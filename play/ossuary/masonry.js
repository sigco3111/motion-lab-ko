// Metres. Building +X is right, +Z points toward the open choir, as
// viewed by the entrance camera. The world basis retains Y up and +Z front.
export const tau=Math.PI*2, half=Math.PI*.5;
export const sat=x=>Math.max(0,Math.min(x,1));
export const lerp=(a,b,k)=>a+k*(b-a);
export const ease=(a,b,x)=>{const m=sat((x-a)/(b-a));return m*m*(3-2*m)};
export const local=(x,y,z)=>[.5*x+.866025403784*z,y,.866025403784*x-.5*z];
export function random(seed){
  return (a=0,b=1)=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return lerp(a,b,seed/4294967296);
  };
}

export const block=0,slate=1,bronze=2,leaf=3,relief=4,mask=5,drop=6,ivory=7,coal=8;
export class Masonry{
  constructor(){this.pos=[];this.indices=[];this.meta=[];}
  put(p,slot=block,occlusion=1,s=0,t=0){
    const i=this.pos.length/3;
    this.pos.push(...local(...p));
    this.meta.push(slot,occlusion,s,t);
    return i;
  }
  tri(a,b,c){this.indices.push(a,b,c)}
  bridge(a,b,c,d){this.indices.push(a,b,c,c,d,a)}
  face(a,b,c,d,style=block,value=1){
    const i=this.put(a,style,value,0,0);
    this.put(b,style,value,1,0);this.put(c,style,value,1,1);this.put(d,style,value,0,1);
    this.bridge(i,i+1,i+2,i+3);
  }
  brick(x,y,z,w,h,d,style=block,brightness=1,angle=0,pitch=0){
    const c=Math.cos(angle),s=Math.sin(angle),up=Math.sin(pitch),v=Math.cos(pitch);
    const p=(u,m,t)=>{
      const g=.5*(w*u*v-h*m*up);
      return [x+g*c-.5*d*t*s,y+.5*(w*u*up+h*m*v),z+g*s+.5*d*t*c];
    };
    const a=p(-1,-1,-1),b=p(1,-1,-1),c0=p(1,1,-1),d0=p(-1,1,-1);
    const a1=p(-1,-1,1),b1=p(1,-1,1),c1=p(1,1,1),d1=p(-1,1,1);
    this.face(a,b,c0,d0,style,brightness);
    this.face(b1,a1,d1,c1,style,brightness);
    this.face(b,b1,c1,c0,style,brightness);
    this.face(a1,a,d0,d1,style,brightness);
    this.face(d0,c0,c1,d1,style,brightness);
    this.face(b,a,a1,b1,style,brightness*.78);
  }
  // Pairs in profile give radius and elevation. An optional material and
  // occlusion multiplier describe the strip between each pair and the next.
  lathe(x,z,profile,segments=10,yaw=0,style=block,light=1,place=null){
    for(let j=0;j<segments;j++){
      const a=tau*j/segments+yaw,b=tau*(j+1)/segments+yaw;
      const ax=Math.sin(a),az=Math.cos(a),bx=Math.sin(b),bz=Math.cos(b);
      const point=place||((u,y,w)=>[u+x,y,w+z]);
      const sample=(p,u,v)=>point(u*p[0],p[1],v*p[0]);
      for(let k=0;k<profile.length-1;k++){
        const f=profile[k],g=profile[k+1];
        const mode=f[2]??style,value=(f[3]??1)*light;
        this.face(sample(f,ax,az),sample(f,bx,bz),sample(g,bx,bz),sample(g,ax,az),mode,value);
      }
    }
  }
  rod(a,b,r,mode=bronze,shade=1,sides=5,top=r){
    let x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    const length=Math.hypot(x,y,z);if(length<.00001)return;
    x/=length;y/=length;z/=length;
    let u=z,v=0,w=-x;
    let span=Math.hypot(u,w);
    if(span<.01){u=1;w=0;span=1;}
    u/=span;w/=span;
    const qx=y*w,qy=z*u-x*w,qz=-y*u;
    let oldStart,oldEnd;
    for(let j=0;j<=sides;j++){
      const angle=tau*j/sides,c=Math.cos(angle),s=Math.sin(angle);
      const h=c*u+s*qx,k=c*v+s*qy,l=c*w+s*qz;
      const m=[a[0]+r*h,a[1]+r*k,a[2]+r*l];
      const n=[b[0]+top*h,b[1]+top*k,b[2]+top*l];
      if(j)this.face(oldStart,m,n,oldEnd,mode,shade);
      oldStart=m;oldEnd=n;
    }
  }
  ring(x,y,z,r,tube,style=bronze,n=56,width=1,tilt=0){
    let start,finish;
    for(let j=0;j<=n;j++){
      const t=j*tau/n,m=Math.sin(t),c=Math.cos(t);
      const vertex=(r,h)=>[x+r*m*Math.cos(tilt)-h*Math.sin(tilt),y+r*c,z+r*m*Math.sin(tilt)+h*Math.cos(tilt)];
      const row=[vertex(r-tube*.78,tube),vertex(r-tube,-tube*.36),vertex(r,-tube),vertex(r+tube,-tube*.21),vertex(r+tube*.71,tube)];
      if(j>0){
        for(let k=0;k<5;k++)this.face(start[k],start[(k+1)%5],row[(k+1)%5],row[k],style,width);
      }
      start=row;finish=row;
    }
  }
  finish(T){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('figure',new T.Float32BufferAttribute(this.meta,4));
    g.setIndex(this.indices);g.computeBoundingSphere();
    this.pos=this.meta=this.indices=null;
    return g;
  }
}

export function basis(T,p){
  return new T.Vector3(...local(...p));
}
