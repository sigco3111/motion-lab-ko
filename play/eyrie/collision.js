import {SIZE,PITCH,N,LAVA,clamp} from './relief.js';

// Analytic sphere contacts for the dressed masonry and basalt. The sphere can
// pass through arches as well as above them. An eight-metre margin on each
// spatial bin keeps routine movement and chase camera sweeps allocation-free.
export function collisions(T,{heightAt,relief,maxY}){
  const V=T.Vector3,boxSize=26,count=38,pad=9;
  const bins=Array.from({length:count*count},()=>[]);
  const bodies=[];
  const bin=i=>clamp(Math.floor(i/boxSize+count*.5),0,count-1);
  function solid(kind,cx,cy,cz,width,height,depth,yaw=0,roll=0){
    const c=Math.cos(yaw),s=Math.sin(yaw),m=Math.cos(roll),n=Math.sin(roll);
    const a=width*.5,b=height*.5,h=depth*.5;
    const side=Math.abs(a*m)+Math.abs(b*n);
    const dx=Math.abs(c)*side+Math.abs(s)*h,dz=Math.abs(s)*side+Math.abs(c)*h;
    const box={kind,x:cx,y:cy,z:cz,a,b,h,c,s,m,n,dx,dz,dy:Math.abs(a*n)+Math.abs(b*m)};
    bodies.push(box);
    for(let u=bin(cx-dx-pad);u<=bin(cx+dx+pad);u++){
      for(let v=bin(cz-dz-pad);v<=bin(cz+dz+pad);v++)bins[u+v*count].push(box);
    }
  }

  let kind='',depth=0,nx=0,ny=0,nz=0;
  function boxTest(p,r,o){
    const x=p.x-o.x,y=p.y-o.y,z=p.z-o.z;
    if(Math.abs(x)>=o.dx+r||Math.abs(y)>=o.dy+r||Math.abs(z)>=o.dz+r)return;
    const X=x*o.c-z*o.s,u=X*o.m+y*o.n,v=y*o.m-X*o.n,w=x*o.s+z*o.c;
    const i=Math.abs(u)-o.a,j=Math.abs(v)-o.b,k=Math.abs(w)-o.h;
    let f=0,g=0,h=0,d;
    if(Math.max(i,j,k)<=0){
      if(i>=j&&i>=k){d=r-i;f=u<0?-1:1;}
      else if(j>=k){d=r-j;g=v<0?-1:1;}
      else {d=r-k;h=w<0?-1:1;}
    }else{
      f=Math.max(0,i)*Math.sign(u);g=Math.max(0,j)*Math.sign(v);h=Math.max(0,k)*Math.sign(w);
      const d2=f*f+g*g+h*h;
      if(d2>=r*r)return;
      const inv=1/Math.sqrt(d2);
      d=r-1/inv;f*=inv;g*=inv;h*=inv;
    }
    if(d<=depth)return;
    const a=f*o.m-g*o.n;
    nx=a*o.c+h*o.s;ny=g*o.m+f*o.n;nz=h*o.c-a*o.s;
    depth=d;kind=o.kind;
  }

  const a=new V(),b=new V(),c=new V(),d=new V(),close=new V(),tri=new T.Triangle();
  function facet(p,r,u,v,w){
    tri.a=u;tri.b=v;tri.c=w;
    tri.closestPointToPoint(p,close);
    const x=p.x-close.x,y=p.y-close.y,z=p.z-close.z,d2=x*x+y*y+z*z;
    if(y<-.00001||d2>=r*r||d2<1e-14)return;
    const inv=1/Math.sqrt(d2),overlap=r-1/inv;
    if(overlap<=depth)return;
    depth=overlap;nx=x*inv;ny=y*inv;nz=z*inv;
    kind='ground';
  }
  function groundTest(p,r){
    const low=p.y-r;
    if(low>=maxY)return;
    const y=heightAt(p.x,p.z);
    if(low<y){
      depth=y-low;kind=y===LAVA?'lava':'ground';nx=nz=0;ny=1;
      if(p.y<=y)return;
    }
    if((Math.abs(p.x)+r)**2+(Math.abs(p.z)+r)**2<50*50)return;
    const startI=Math.max(0,Math.floor((p.x+SIZE-r)/PITCH)),endI=Math.min(N-1,Math.floor((p.x+SIZE+r)/PITCH));
    const startJ=Math.max(0,Math.floor((p.z+SIZE-r)/PITCH)),endJ=Math.min(N-1,Math.floor((p.z+SIZE+r)/PITCH));
    for(let j=startJ;j<=endJ;j++) for(let i=startI;i<=endI;i++){
      const k=i+j*(N+1),h0=relief[k],h1=relief[k+1],h2=relief[k+N+1],h3=relief[k+N+2];
      if(Math.max(h0,h1,h2,h3)<=low)continue;
      const x=i*PITCH-SIZE,z=j*PITCH-SIZE;
      b.set(x+PITCH,h1,z);c.set(x,h2,z+PITCH);
      if(Math.max(h0,h1,h2)>low)facet(p,r,a.set(x,h0,z),c,b);
      if(Math.max(h1,h2,h3)>low)facet(p,r,b,c,d.set(x+PITCH,h3,z+PITCH));
    }
  }
  function query(p,r){
    depth=0;kind='';
    groundTest(p,r);
    const zone=r<=pad?bins[bin(p.x)+count*bin(p.z)]:bodies;
    for(let i=0;i<zone.length;i++)boxTest(p,r,zone[i]);
    return depth>1e-6;
  }
  function collide(p,radius=1){
    if(!query(p,Math.max(0,radius)))return null;
    return {kind,normal:new V(nx,ny,nz),depth};
  }
  function resolve(p,radius=1){
    const hit=collide(p,radius);
    if(hit){
      for(let j=0;j<10;j++){
        const step=depth+.00018;
        p.x+=nx*step;p.y+=ny*step;p.z+=nz*step;
        if(!query(p,radius))break;
      }
    }
    return hit;
  }
  // Finite sphere sweep. A coarse pass samples half-texel steps along the ray
  // followed by a bisection at first contact. All primary proxies are wider
  // than a step. A thin sphere is used even for zero-radius camera requests.
  const ray=new V(),unit=new V(),sweep=new V();
  function raycast(origin,direction,maxDistance=64,radius=.25){
    if(maxDistance<=0)return 0;
    unit.copy(direction);
    if(unit.lengthSq()<1e-12)return maxDistance;
    unit.normalize();
    radius=Math.max(.02,radius);
    const stride=clamp(.22+radius*.48,.22,1.25);
    let d=0;
    while(true){
      ray.copy(origin).addScaledVector(unit,d);
      if(query(ray,radius)){
        let lo=Math.max(0,d-stride);
        for(let i=0;i<10;i++){
          const mid=(lo+d)*.5;
          ray.copy(origin).addScaledVector(unit,mid);
          if(query(ray,radius))d=mid;
          else lo=mid;
        }
        return lo;
      }
      if(d===maxDistance)return d;
      d=Math.min(maxDistance,d+stride);
    }
  }
  function cameraDistance(target,desiredPosition,radius=.33){
    sweep.subVectors(desiredPosition,target);
    const d=sweep.length();
    return d<.00001?0:raycast(target,sweep,d,radius);
  }
  return {solid,collide,resolve,raycast,cameraDistance,obstacleCount:()=>bodies.length};
}
