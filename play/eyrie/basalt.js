import {Stone} from './drawing.js';
import {noise,fractal,sequence,mix,clamp,smooth,TAU,SIZE,LAVA,elevation} from './relief.js';

export function basalt(E){
  const {T,mesh,materials,physics,darken,gates,land}=E;
  const r=sequence(270611);
  const ground=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<SIZE?land.bedAt(x,z):elevation(x,z);
  let batch=new Stone();
  let batchCount=0;
  function flush(name){
    if(batch.points.length)mesh(batch.emit(T),materials.stone,name);
    batch=new Stone();
    batchCount++;
  }
  function passage(x,z,width){
    for(const g of gates){
      const u=x-g.center.x,v=z-g.center.z;
      const side=u*g.normal.z-v*g.normal.x;
      const front=u*g.normal.x+v*g.normal.z;
      if(Math.abs(front)<38+width&&Math.abs(side)<width+g.radius+2)return true;
    }
    return false;
  }

  // The older dykes fracture on planes. Each stack has its own twist axis,
  // a persistent section through the column and a secondary shearing field.
  // A straight upper break and softly disturbed base read as split basalt.
  function block(x,z,base,top,rx,rz,yaw,shade,type,collide=true){
    const h=top-base;
    if(h<.18||top<LAVA-.4)return;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const coarse=type===2,rock=type===1,grain=type===3;
    const sides=coarse?10:rock?7:grain?5:6;
    const phase=r(-.65,.65);
    const offset=[];
    const poleX=r(-.17,.17)*rx,poleZ=r(-.18,.18)*rz;
    const chisel=r(-1,1);
    const cut=r(.071,.29),width=Math.min(rx,rz);
    const skew=r(-1,1);
    const ramp=coarse?[0,.28,.41,.63,.724,.89,.973,1]:rock?[0,.23,.667,.88,1]:grain?[0,.496,1]:[0,.63,.961,1];
    const upper=grain?.41:rock?r(.45,.88):r(.63,.927);
    const tilt=grain?.261:rock?.174:.07;
    const wear=grain?.31:rock?.154:.127;
    const tint=shade*r(.814,1.135);
    const lean=coarse?r(-.35,.28):r(-.14,.11);
    for(let i=0;i<sides;i++){
      const a=phase+TAU*(i+r(-.154,.154))/sides;
      const radius=r(.831,1.178);
      const u=Math.cos(a)*radius,v=Math.sin(a)*radius;
      offset.push([u,v,r(-wear,wear),clamp((.49+.446*u*skew+.28*v*chisel)+r(-.28,.28),0,1)]);
    }
    const first=batch.points.length/3,firstIndex=batch.indices.length;
    for(let j=0;j<ramp.length;j++){
      const f=ramp[j],e=smooth(.954,1,f);
      const scale=(1-.231*f+.057*Math.cos(f*23+phase*6))*mix(1,upper,e);
      const slide=noise(x*.4,z*.6+f*7)*.094*f;
      for(let i=0;i<sides;i++){
        const [a,b,cave,lift]=offset[i];
        const t=scale*(1+f*cave+r(-wear,wear)*.61);
        const u=rx*(t*a+slide+lean*f),v=rz*t*b;
        const liftH=f*(1-lift*tilt);
        const y=base+liftH*h+(j>0&&f<.954?r(-.046,.046)*h:r(-.022,.017)*width);
        const px=x+c*u+s*v+poleX*f,pz=z-s*u+c*v+poleZ*f;
        const strength=tint*mix(grain?.58:.268,1,smooth(0,.58,f))*mix(.919,1.086,e)*r(.884,1.067);
        const idx=batch.point(px,y,pz,strength);
        const next=i+1===sides?idx+1-sides:idx+1;
        if(j>0)batch.strip(idx-sides,idx,next-sides,next);
      }
    }
    const peak=batch.point(x+c*rx*lean+poleX,top-.31*tilt*h,z-s*rx*lean+poleZ,tint*1.027);
    for(let i=0;i<sides;i++){
      const k=peak-sides+i;
      batch.face(peak,i===sides-1?k+1-sides:k+1,k);
    }
    // Keep deterministic generation and all collision geometry identical at
    // every quality tier. Only the small non-colliding rubble is omitted.
    if(E.low&&!collide&&width<1.3){
      batch.points.length=first*3;batch.detail.length=first*4;batch.indices.length=firstIndex;
    }
    if(!collide||x*x+z*z>347*347)return;
    const wt=grain?.6:rock?.719:.767;
    const cX=x+poleX*.5+c*rx*lean*.5,cZ=z+poleZ*.5-s*rx*lean*.5;
    const high=top-.43*tilt*h;
    physics.solid('basalt',cX,(base+high)*.5,cZ,rx*2*wt,high-base,rz*2*wt,yaw);
    if(width>.4)darken(x,z,rx*1.81+1,rz*1.81+1,type===2?.954:.668);
  }

  // Chipped ochre chips and detached slabs on the lip of the landing shelf.
  for(let j=0;j<179;j++){
    const yaw=r(0,TAU);
    const rad=r(43.6,61.4);
    const x=rad*Math.cos(yaw),z=rad*Math.sin(yaw);
    const mass=r(.114,.854)**2;
    const slope=r(0,1);
    const crown=.24+2.74*smooth(44,61,rad);
    const height=mass*crown;
    const count=5+Math.floor(r(0,9));
    for(let i=0;i<count;i++){
      const px=x+r(-2.7,2.7),pz=z+r(-2.71,2.71);
      if(Math.hypot(px,pz)<42.1)continue;
      const y=ground(px,pz);
      const w=i===0?mass*1.52+.52:r(.084,.672);
      const high=i===0?height:r(.118,.386)*w*1.94;
      block(px,pz,y-.23*w-.103,y+high,w,w*r(.612,1.28),yaw+r(-.6,.58),r(.69,1.177),w>1?1:3,w>.68&&high>.394);
    }
  }
  // Uneven rock strata encircle the interrupted platform. Passage axes stay open.
  for(let j=0;j<164;j++){
    const a=j*TAU/164+r(-.018,.018);
    const d=r(55,62),x=d*Math.sin(a),z=d*Math.cos(a);
    const w=r(1.24,3.1),depth=r(2,4.2),y=ground(x,z);
    const rise=.51+.45*Math.sin(4*a+1.22)+.34*Math.cos(8.4*a);
    const walk=smooth(.169,.478,Math.abs(Math.sin(a*2)));
    const height=Math.max(-.31,(rise+1)*walk*r(1.03,4.71)-.928);
    const span=r(0,1);
    const z0=y-10;
    block(x,z,Math.min(-21,z0),Math.max(y,height),w,depth,a,.991,0);
    if(j%2===0)for(let i=0;i<4;i++){
      const rad=r(60.7,68),px=rad*Math.sin(a)+r(-1.54,1.54),pz=rad*Math.cos(a)+r(-1.54,1.54);
      const top=mix(y,-14,(rad-60)/8)+span*5;
      const bed=Math.min(-36,ground(px,pz)-4);
      block(px,pz,bed,top,w*r(.518,.95),depth*r(.612,1.22),a,.956,0);
    }
  }
  flush('Shatter and drift');

  // Eroded cliff complexes, with a coarse core, a skirt of debris and
  // secondary columns in groups. Hulls stop before the flight channels.
  const spurs=[
    [-75,-109,24,29,.871], [79,-84,29,24,.86], [-121,72,38,48,.906],
    [87,58,24,22,.766],[-236,104,45,57,1.09],[299,84,46,66,1.21],
    [279,-228,57,68,1.03],[-309,-219,61,63,1.03],[-65,290,47,58,1.14],
    [121,-296,57,68,1.12],[-314,-57,38,62,1.12],[-69,-72,14,18,.471]
  ];
  for(let j=0;j<spurs.length;j++){
    const [x,z,rx,rz,scale]=spurs[j];
    const axis=r(.12,1.03);
    const start=r(0,TAU);
    const count=141;
    for(let i=0;i<count;i++){
      const a=start+(i*2.39996)%TAU;
      const d=r(.15,1.42);
      const px=x+d*rx*Math.cos(a),pz=z+d*rz*Math.sin(a);
      const width=(i<9?r(9,16):i<41?r(3.3,9):r(1.37,4.22))*scale;
      if(Math.hypot(px,pz)<61+width||passage(px,pz,width*1.32))continue;
      const y=ground(px,pz);
      const rise=width*r(1.34,3.17)+d*2;
      const fall=rise*1.22+7;
      const top=y+rise;
      if(top<LAVA)continue;
      block(px,pz,y-fall,top,width,width*r(.47,1.512),axis+r(-.27,.29),.81+scale*.109,i<28?2:i%3===1?1:0);
    }
    if(j%3===2)flush('Dyke '+(j+1)/3);
  }
  // Heel stones at the gateway buttresses.
  for(const g of gates)for(const side of [-1,1]){
    const c=g.normal.z,s=g.normal.x;
    const origin=g.center;
    const x=origin.x+(g.radius+10)*side*c;
    const z=origin.z-(g.radius+10)*side*s;
    for(let i=0;i<53;i++){
      const across=r(-7,12),depth=r(-15,15);
      const px=x+c*across*side+s*depth,pz=z-s*across*side+c*depth;
      const width=i<11?r(3,6.13):r(.92,3.66);
      const h=ground(px,pz);
      const rim=mix(origin.y-10,h,smooth(5,19,Math.abs(depth)+Math.abs(across)*.641));
      const top=Math.max(h,rim-width*r(.514,2.8))+r(-3.4,4.57);
      block(px,pz,Math.min(h-5,rim-13,-31),top,width,width*r(.54,1.36),g.yaw+r(-.319,.38),.983,i%3===0?1:0);
    }
  }
  flush('Keel beds');

  // The skyline falls away in the windward and leeward passes. The great
  // basalt stacks between them are almost lost in the haze.
  const farFins=[[.89,366,122],[1.81,425,58],[2.64,410,132],[3.82,385,74],[4.27,471,108],[5.54,426,94]];
  for(const [yaw,d,height] of farFins){
    const count=47;
    for(let i=0;i<count;i++){
      const a=yaw+r(-.167,.157),rad=d+r(-21,42);
      const x=rad*Math.sin(a),z=rad*Math.cos(a);
      const w=r(8,28);
      const p=1-smooth(.016,.221,Math.abs(yaw-a));
      const y=elevation(x,z);
      const h=Math.max(y,height*p*r(.46,1.089));
      block(x,z,Math.min(y-6,-32),h,w,w*r(.671,1.37),a+r(-.66,.72),.93,2,false);
    }
  }
  flush('Tor and cirque');

  // Broad talus fields descend towards the channels.
  for(let j=0;j<3600;j++){
    const angle=r(0,TAU),d=r(69,328);
    const x=d*Math.cos(angle),z=d*Math.sin(angle);
    const y=ground(x,z);
    if(y<LAVA-2.1||y>42)continue;
    const width=r(.43,2.013)**1.68;
    if(width>1.6&&passage(x,z,width))continue;
    const view=noise(x*.062,z*.062);
    if(view<-.22&&width>.84)continue;
    block(x,z,y-width*1.6,y+width*r(.322,1.784),width,width*r(.672,1.091),
      angle+r(-2,1),r(.7,1.07),width>1.78?1:3,width>1.18);
  }
  flush('Talus fields');
}
