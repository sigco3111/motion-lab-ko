import {Masonry,block,slate,bronze,leaf,relief,ivory,coal,random,tau,lerp,sat} from './masonry.js';

// The vaults are open to the sky. A double-centred lancet leaves a real
// slot between its outer moulding and the narrow broken tracery.
function vault(M,a,b,y,rise,width,style=block,detail=1,breakage=0){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  const u=dx/length,v=dz/length;
  const sections=detail===2?13:detail===1?9:6;
  const side=detail===2?
    [[-.62,.7,block,.78],[-.59,-.71,block,.83],[-.45,-.93,ivory,1.27],[-.31,-.91,bronze,.67],
     [-.28,-.68,block,.51],[.04,-.687,relief,.89],[.237,-.76,ivory,.87],
     [.34,-.956,ivory,1.12],[.447,-.97,bronze,1.13],[.492,-.73,block,1.12],
     [.614,-.64,block,.95],[.614,.64,ivory,1.12],[.47,.93,ivory,.84],[-.46,.86,block,.783]]:
    detail===1?[[-.616,.731,block,.78],[-.61,-.743,block,.91],[-.407,-.88,ivory,1.12],[-.291,-.86,bronze,.89],
      [-.246,-.526,block,.731],[.49,-.601,ivory,1.13],[.59,-.744,block,.86],[.61,.705,block,.91],[.401,.846,ivory,1.11]]:
    [[-.5,.6,style,.872],[-.5,-.6,style,1.072],[.5,-.6,style,.913],[.5,.6,style,1.16]];
  for(let hand=0;hand<2;hand++){
    const end=hand?b:a,sign=hand?-1:1;
    const row=t=>{
      const height=t*rise;
      const s=1-Math.sqrt(Math.max(.005,1-.75*t*t));
      const qx=end[0]+sign*dx*s,qz=end[1]+sign*dz*s;
      const derivative=.75*t*length/Math.sqrt(Math.max(.005,1-.75*t*t));
      const hypot=Math.hypot(derivative,rise);
      const nx=-sign*rise/hypot,ny=derivative/hypot;
      return side.map(([off,depth])=>[
        qx+width*(off*nx*u-depth*v),
        y+height+off*width*ny,
        qz+width*(off*nx*v+depth*u)
      ]);
    };
    const count=breakage?Math.floor(sections*(hand===1?.681:.294)):sections;
    let last;
    for(let i=0;i<=count;i++){
      const t=i/sections;
      const current=row(t);
      if(last)for(let k=0;k<side.length;k++){
        const next=(k+1)%side.length;
        M.face(last[k],last[next],current[next],current[k],side[k][2],side[k][3]*(i%3?.95:1.04));
      }
      if(breakage&&i===count){
        M.face(current[0],current[1],current[Math.floor(side.length/2)],current.at(-1),style,.49);
      }
      last=current;
    }
  }
  if(detail>0&&!breakage){
    const x=(a[0]+b[0])*.5,z=(a[1]+b[1])*.5;
    M.brick(x,y+rise-.11*width,z,.84*width,1.33*width,1.87*width,relief,.879,Math.atan2(v,u));
    M.brick(x,y+rise+.61*width,z,1.19*width,.22*width,1.96*width,bronze,1.1,Math.atan2(v,u));
    M.lathe(x,z,[[width*.46,y+rise+.629*width],[width*.1,y+rise+1.187*width],[.01,y+rise+2.119*width]],6,0,bronze);
  }
}

function pinnacle(M,x,y,z,r,H,c=1){
  M.lathe(x,z,[
    [r,y,block,.84],[r,y+.096*H,block,1.04],[r*.784,y+.119*H,ivory,.74],
    [r*.719,y+.46*H,bronze,.84],[r*.83,y+.483*H,ivory,.93],[r*.411,y+.52*H,slate,.88],
    [r*.173,y+.781*H,bronze,.913],[.007,y+H]
  ],7,0,block,c);
}
function pillar(M,x,z,size,base,high,top,r,profile=2){
  const n=profile===2?12:8;
  const s=size,cap=high-1.514*s;
  const lower=[
    [1.61,-.14,slate,.51],[1.62,.237,block,.727],[1.481,.319,ivory,.792],[1.413,.391,block,.719],
    [1.41,.631,bronze,.879],[1.38,.732,block,.972],[1.114,.85,relief,.881],
    [1.054,1.792,bronze,.897],[1.13,1.87,ivory,.771],[1.068,2.01,ivory,1.03],
    [.944,2.144,block,.794],[.89,2.3,bronze,.82],[.91,2.36]
  ].map(([q,y,material,light])=>[s*q,base+s*y,material,light]);
  const tint=r(.866,1.07);
  M.lathe(x,z,[...lower,[s*.82,Math.max(cap,base+2.73*s),block,.94],[s*.836,cap+.13*s,bronze,.81],
    [s*.912,cap+.22*s,ivory,.837],[s*.974,cap+.31*s,relief,.86],
    [s*1.268,high-.371*s,bronze,1.04],[s*1.29,high-.286*s,ivory,.963],
    [s*1.297,high-.202*s,block,.84],[s*1.34,high,ivory,1.21],[s*.88,high+.04*s]
  ],n,Math.PI/n,block,tint);
  const ribs=profile===2?8:4;
  for(let k=0;k<ribs;k++){
    const a=tau*k/ribs;
    const px=x+.877*s*Math.sin(a),pz=z+.877*s*Math.cos(a);
    M.lathe(px,pz,[[.217*s,base+1.963*s,ivory,.687],[.179*s,base+2.173*s,block,.897],
      [.147*s,cap-.112*s,bronze,.88],[.196*s,cap+.053*s,ivory,1.11],
      [.204*s,cap+.196*s,block,.741],[.287*s,high-.564*s]
    ],5,a,ivory,tint);
    if(k%2===0){
      const tx=x+1.046*s*Math.sin(a),tz=z+1.046*s*Math.cos(a);
      M.lathe(tx,tz,[[.233*s,high-.872*s,bronze,.721],[.316*s,high-.628*s,ivory,1.03],
        [.203*s,high+.783*s,block,.844],[.166*s,top*.194+high*.806,bronze,.837],[.011,top*.217+high*.783+s]
      ],5,a,block,tint);
    }
  }
  const h=top-high;
  M.lathe(x,z,[[.99*s,high,block,.871],[.813*s,high+.283*h,ivory,1.113],[.951*s,high+.294*h,bronze,.76],
    [.81*s,high+.313*h,block,.64],[.796*s,high+.547*h,ivory,1.174],[.716*s,high+.567*h,relief,.914],
    [.764*s,high+.653*h,bronze,.86],[.822*s,high+.662*h,ivory,1.073],[.846*s,high+.686*h,block,.78],
    [.487*s,high+.719*h,slate,.827],[.259*s,high+.89*h,bronze,.94],[.026*s,top]
  ],8,.38,block,tint);
  for(let k=0;k<8;k++){
    const a=k*tau/8;
    const u=Math.cos(a)*s,v=Math.sin(a)*s;
    M.rod([x+.871*u,high+.221*h,z+.871*v],[x+.789*u,high+.531*h,z+.789*v],.122*s,ivory,.96,5,.087*s);
    M.rod([x+.746*u,high+.692*h,z+.746*v],[x+.423*u,high+.837*h,z+.423*v],.091*s,ivory,.873,5,.039*s);
  }
  for(let k=0;k<4;k++){
    const a=(k+.5)*tau/4;
    pinnacle(M,x+.733*s*Math.cos(a),high,z+.733*s*Math.sin(a),s*.236,h*r(.41,.84),.913);
  }
}

function parapet(M,r,a,b,startY,height,gap){
  const dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  const ang=Math.atan2(dz,dx),parts=Math.ceil(length/1.73);
  for(let j=0;j<parts;j++){
    const f=(j+.5)/parts;
    const x=a[0]+dx*f,z=a[1]+dz*f,w=(length+.003)/parts;
    const broken=gap&&r()<.35;
    const H=height*(broken?r(.14,.613):1);
    M.brick(x,startY+H*.5,z,w,H,.81,block,r(.62,.89),ang);
    if(!broken){
      M.brick(x,startY+H,z,w+.006,.211,1.13,ivory,r(.86,1.094),ang);
      M.brick(x,startY+H-.154,z,w,.103,1.03,bronze,.881,ang);
    }
    if(j%2===0&&!broken){
      M.lathe(x,z,[[.162,startY+H+.091,bronze,.89],[.128,startY+H+.181,slate,.89],[.024,startY+H+r(.26,.59)]],6);
    }
  }
}
function chapel(M,r,items,level,span,detail=2,broken=[]){
  for(let i=0;i<items.length;i++){
    const [x,z,size,top]=items[i];
    pillar(M,x,z,size,0,level,top,r,detail);
    if(i===0)continue;
    const a=items[i-1],b=items[i],hard=broken.includes(i);
    vault(M,a,b,level,span,detail===2?1.382:1.093,block,detail,hard);
    if(!hard&&detail===2){
      const mid=[.5*(a[0]+x),.5*(a[1]+z)],k=level+3.3;
      const d=Math.hypot(x-a[0],z-a[1]);
      for(const side of [a,b])vault(M,side,mid,k,.52*span,.257,bronze,0);
      M.rod([mid[0],k,mid[1]],[mid[0],level+span-.16,mid[1]],.11,bronze,.93);
      if(Math.abs(x-a[0])>Math.abs(z-a[1])){
        M.ring(mid[0],level+span*.759,mid[1],d*.14,.133,ivory,24);
      }else{
        M.ring(mid[0],level+span*.759,mid[1],d*.14,.116,ivory,24,1,Math.PI*.5);
      }
    }
    const rim=r(.42,.919);
    if(a[1]<40||b[1]<40)parapet(M,r,a,b,0,rim,hard);
  }
}

// The breach in the choir opens onto a city several hundred metres below.
export function architecture(E){
  let M=new Masonry();
  const r=random(8793);
  // Stair plinths grow out of each flank of the level landing. None enters
  // the playable 18 m disc, leaving room for sword, camera and entrances.
  for(let side of [-1,1]){
    for(let k=0;k<5;k++){
      for(let j=0;j<13;j++){
        const x=side*(20.871+.421*k),z=(j-6)*4.17;
        M.brick(x,.078+k*.145,z,.527,.211,4.167,slate,r(.691,.931));
        M.brick(x-side*.181,.134+k*.145,z,.059,.044,4.171,bronze,.93);
      }
    }
    M.brick(24.837*side,.117,0,4.57,1.24,54.24,block,.867);
  }
  for(let j=0;j<15;j++){
    const x=(j-7)*3.627;
    for(let k=0;k<6;k++)M.brick(x,.081+k*.161,-20.611-.497*k,3.618,.225,.549,slate,r(.613,.981));
  }
  M.brick(0,.312,-25.551,54,1.18,4.44,block,.904);
  M.brick(0,-.302,0,51,.463,54,slate,.801);
  const left=[[-24.2,-23.8,1.765,29],[-24.2,-12.7,1.321,28],[-24.2,-1.9,1.432,32],[-24.2,10.2,1.296,26],[-24.2,23,1.511,33]];
  const right=[[24.2,-23.8,1.612,29],[24.2,-11.9,1.318,30],[24.2,-1.8,1.687,29],[24.2,10,1.373,36],[24.2,23,1.519,37]];
  chapel(M,r,left,9.961,9.31,2,[1,4]);
  chapel(M,r,right,10.01,9.43,2,[2]);
  // Broken rear gallery, formal axial opening at centre.
  const rear=[[-24,-25.74,1.233,32],[-15.05,-25.74,1.451,27],[-6.16,-25.74,1.532,38],
    [6.16,-25.74,1.513,39],[15.05,-25.74,1.375,31],[24,-25.74,1.313,26]];
  chapel(M,r,rear,9.71,10.2,2,[1]);
  // Secondary gallery. The separation from the primary stonework gives
  // moving parallax and lets the evening sun rake the open bays.
  for(const side of [-1,1]){
    const x=37.44*side;
    const values=[-36.971,-21.147,-7.214,7.447,21.48,37.136].map(z=>[x,z,r(1.7,2.07),r(34,53)]);
    chapel(M,r,values,13.82,14.26,1,side===1?[2]:[1,3]);
    for(let i=1;i<5;i++){
      const point=values[i],anchor=(side<0?left:right)[i-1];
      vault(M,anchor,point,14.22,11.87,1.02,block,1,i===3);
    }
  }
  for(let j=0;j<11;j++){
    const x=(j-5)*6.92;
    const y=r(.67,5.14);
    M.brick(x,1.51,-39.21,6.9,7.1,2.924,block,.61);
    if(j%2===0)pillar(M,x,-38.072,1.255,0,8.1,37,r,1);
    else {
      M.brick(x,3.464,-37.581,5.62,5.62,.353,relief,.879);
      M.brick(x,6.894,-37.71,6.137,1.407,1.316,ivory,.894);
      M.brick(x,6.117,-37.51,6.297,.178,1.682,bronze,.83);
      for(const side of [-1,1]){
        M.lathe(x+side*2.712,-37.073,[[.391,.0,slate],[.347,1.03,bronze],[.259,1.28,ivory],
          [.253,5.36,relief],[.381,5.87,bronze],[.373,6.61]],7);
      }
      pinnacle(M,x,7.97,-38.19,2.41,y+18);
    }
  }
  // Choir. Broken and intentionally asymmetric.
  const south=[[-24.74,26.81,1.662,28],[-13.24,26.81,1.263,22.58]];
  chapel(M,r,south,11.02,9.78,2);
  pillar(M,22.87,26.81,1.7,0,12.53,35,r,2);
  vault(M,south[1],[22.87,26.81],11.02,21.341,1.543,block,2,true);
  parapet(M,r,south[1],[22.87,26.81],-.2,.44,true);
  const bay=[[-29.24,47.83,2.163,49],[-13.51,47.83,1.487,35],[23.87,47.83,1.891,41],[39.31,47.83,1.96,41]];
  chapel(M,r,bay,14.71,16.86,1,[1]);
  for(let side of [-1,1]){
    const a=[side===-1?-14.03:24.23,45.33];
    M.brick(a[0],-4.79,a[1],6.24,23.232,4.741,block,.719);
    M.brick(a[0],4.326,a[1]-.913,4.637,4.614,3.392,relief,.879);
    for(const [y,w,h,material] of [[1.837,6.61,.626,slate],[2.198,6.43,.141,bronze],
      [6.331,6.56,.237,bronze],[6.637,6.73,.381,ivory],[6.883,6.4,.112,bronze],
      [7.086,5.81,.336,block],[7.439,4.74,.37,slate]]){
      M.brick(a[0],y,a[1]-.23,w,h,w*.863,material,.971);
    }
    for(let i of [-1,1]){
      const x=a[0]+2.53*i,z=a[1]-2.46;
      M.lathe(x,z,[[.551,-.31,slate],[.551,1.141,relief],[.522,1.95,bronze,.87],[.397,2.339,ivory],
        [.311,5.753,bronze],[.477,6.04,block],[.427,6.38]],9);
      pinnacle(M,x,6.861,z,.466,6.521,.973);
      pinnacle(M,x,6.861,z+3.78,.529,7.117,.861);
    }
    pinnacle(M,a[0],7.623,a[1],2.117,15.177,1.06);
  }
  for(let i=0;i<4;i++){
    const a=[-14+i*9.631,45.36],b=[a[0]+9.631,45.36];
    M.brick(a[0],-13.53,a[1],1.61,12.71,3.672,slate,.78);
    vault(M,a,b,-8.291,6.843,1.14,ivory,0);
  }
  E.dress(M,'The open choir');
  M=new Masonry();
  for(let i=0;i<96;i++){
    const a=r(0,tau),d=r(59,203),x=d*Math.sin(a),z=d*Math.cos(a);
    if(z>0&&Math.abs(x)<.31*z)continue;
    if(Math.cos(a*2)+.2*Math.sin(17*a)<.84&&r()<.44)continue;
    const y=r(-19,5.87),w=r(1.33,5.57),h=r(11,52);
    M.brick(x,y-20,z,w*2,40,w*2,slate,.66,r(-.03,.027));
    pinnacle(M,x,y,z,w,h,r(.77,1.29));
    for(let j=0;j<4;j++){
      const q=j*.5*Math.PI+.75;
      pinnacle(M,x+w*Math.sin(q),y-1.88,z+w*Math.cos(q),w*.34,h*r(.24,.83),r(.582,.812));
    }
  }
  E.dress(M,'Distant ramparts',false);
}
