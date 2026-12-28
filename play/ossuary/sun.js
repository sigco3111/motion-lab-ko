import {Masonry,random,lerp,sat,ease,local,tau,mask,bronze,leaf,slate,drop,block,ivory,relief} from './masonry.js';

const X=12.67,Y=7.494,Z=41.917,R=3.978;
const U=.9553364891,V=.29552020666;
const axial=(x,y,d)=>[X+U*x-d*V,Y+y,Z-V*x-U*d];
const sq=v=>v*v;
const bell=(p,m,w)=>Math.exp(-sq((p-m)/w));
// Model the face beneath Votum's gilded pigment. Distances in the plane
// are expressed as fractions of the mask radius. Relief is in metres.
function profile(x,y){
  const u=Math.abs(x);
  const r=Math.hypot(x,y),angle=Math.atan2(x,y);
  const ellipse=sq(u/.587)+sq((y-.013)/.659);
  const skull=Math.sqrt(Math.max(.0,1-ellipse))*.94;
  const forehead=.179*bell(u,0,.472)*bell(y,.469,.176);
  const cheek=.259*bell(u,.359,.18)*bell(y,.058,.142);
  const brow=.258*bell(u,.283,.213)*bell(y,.422,.064);
  const eye=-.226*bell(u,.282,.181)*bell(y,.276,.119)+.129*bell(u,.284,.152)*bell(y,.267,.051);
  const bridge=.357*bell(u,.0,.071)*bell(y,.234,.264)+.31*bell(u,.0,.106)*bell(y,.058,.087);
  const chin=.296*bell(u,.0,.174)*bell(y,-.458,.108);
  const lip=.136*bell(u,.0,.164)*(bell(y,-.144,.032)+1.51*bell(y,-.277,.039));
  const hair=ease(.436,.724,r)*(.151+.104*Math.sin(18*angle+1.721*Math.sin(r*7.78))+.046*Math.cos(36*angle+6.*r));
  const roll=.047+.153*bell(r,.961,.037);
  return .16+roll+skull+forehead+cheek+brow+eye+bridge+chin+lip+hair;
}
function medallion(M){
  const N=123;
  let previous;
  // Square lattice warped onto a disk. This has near-uniform sample
  // density over the eyelids and lips without pinching near the nose.
  for(let j=0;j<=N;j++){
    const b=2*j/N-1,list=[];
    for(let i=0;i<=N;i++){
      const a=2*i/N-1;
      const x=a*Math.sqrt(1-.5*b*b),y=b*Math.sqrt(1-.5*a*a);
      const v=M.put(axial(x*R,y*R,profile(x,y)),mask,.942,.497+x*.493,.504+y*.491);
      if(previous&&i)M.bridge(previous[i-1],previous[i],v,list[i-1]);
      list.push(v);
    }
    previous=list;
  }
  const turn=(u,v,w)=>axial(u,w,v);
  M.lathe(0,0,[[0,-.621,bronze],[3.72,-.55,bronze],[4.13,-.341,bronze,.76],[4.188,.143,leaf,.91],
    [4.091,.281,bronze,.931],[4.021,.418,leaf,1.31],[3.908,.394,bronze],[3.882,.23]],86,0,bronze,1,turn);
  for(let side of [-1,1]){
    let prev;
    for(let j=0;j<=68;j++){
      const t=j/68;
      const y=.214-1.894*t;
      const x=side*(.282+.0491*ease(.0,.237,t)+.006*Math.sin(49.1*t)*Math.exp(-7*t))+.01;
      const d=y>-.358?profile(x,y)+.036:lerp(profile(x,-.358)+.036,.931,ease(-.358,-.777,y));
      const point=axial(x*R,y*R,d);
      if(prev)M.rod(prev,point,.039+.029*Math.exp(-11*t),drop,.81,4);
      prev=point;
    }
  }
}

function rays(M,r){
  M.ring(X,Y,Z,5.091,.091,leaf,94,1.19,-.3);
  M.ring(X,Y,Z,5.329,.193,bronze,94,.81,-.3);
  M.ring(X,Y,Z,6.941,.038,leaf,118,1.17,-.3);
  M.ring(X,Y,Z,7.018,.103,bronze,118,1.136,-.3);
  const count=42;
  for(let k=0;k<count;k++){
    const axis=k*tau/count;
    const major=k%2===0,holy=k%7===0;
    const length=holy?r(4.481,5.098):major?r(3.05,4.307):r(1.762,3.141);
    const width=major?.307:.193;
    const amp=major?.018:.044;
    let old;
    for(let j=0;j<=8;j++){
      const f=j/8,dist=3.841+length*f;
      const angle=axis+amp*Math.sin(f*5.718);
      const shape=(1-Math.pow(f,1.871))*(1.+.161*Math.sin(f*7.14));
      const band=.003+width*shape;
      const fluting=.128*Math.sin(4.871*f)+.272*(1-f);
      const chain=[[-1,.0,leaf,1.03],[-.76,.054,bronze,.623],[-.153,.144,leaf,1.14],[.0,.28,bronze,.783],
                   [.314,.118,bronze,.817],[.781,.069,leaf,1.41],[1,.0,bronze,.548],[0,-.124,bronze,.79]];
      const p=chain.map(([u,w])=>axial(dist*Math.sin(angle)+u*band*Math.cos(angle),dist*Math.cos(angle)-u*band*Math.sin(angle),fluting+w*shape-.251));
      if(old)for(let m=0;m<p.length;m++){
        const n=(m+1)%p.length;
        M.face(old[m],old[n],p[n],p[m],chain[m][2],chain[m][3]);
      }
      old=p;
    }
    for(const radius of [4.147,5.339]){
      const c=Math.sin(axis)*radius,s=Math.cos(axis)*radius;
      M.rod(axial(c,s,-.217),axial(c,s,.347),.117,bronze,.89,6,.068);
      M.rod(axial(c,s,.347),axial(c,s,.431),.072,leaf,1.4,5,.024);
    }
  }
}
function tie(M,a,b,bend,dia=.042){
  const length=Math.hypot(...a.map((v,i)=>v-b[i]));
  const n=Math.ceil(length/.57);
  const at=t=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)-bend*4*t*(1-t),lerp(a[2],b[2],t)];
  for(let j=0;j<n;j++){
    const f=j/n,mid=at(f+.5/n);
    M.rod(at(f),at((j+1)/n),dia,bronze,.873,4);
    if(j%2===0){
      const end=mid.slice();end[1]-=dia*3;
      M.rod(mid,end,dia*1.624,leaf,1.267,4,dia*.621);
    }
  }
}
function reliquary(M,r){
  for(const s of [-1,1]){
    tie(M,axial(3.774*s,3.728,-.42),[s>0?23.87:-13.51,23.638,47.839],2.349,.104);
    tie(M,axial(5.281*s,1.149,-.53),[s>0?23.87:-13.51,s>0?22.41:26.73,47.839],s>0?2.411:1.611,.069);
    tie(M,axial(3.421*s,-3.427,-.24),[s>0?22.87:6.31,s>0?10.972:.641,s>0?26.81:40.71],s>0?4.779:.273,.053);
    for(let i=0;i<3;i++){
      const q=(i*.297+.471)*s;
      const a=axial(Math.sin(q)*5.37,Math.cos(q)*5.37,-.51);
      const b=axial(Math.sin(q+.137*s)*6.949,Math.cos(q+.137*s)*6.949,-.269);
      tie(M,a,b,.271,.056);
    }
  }
  // Pool below the fallen sun. Absolute height is below the player.
  const x=X-.94,z=Z-1.018;
  M.lathe(x,z,[[6.621,-17.81,slate,.619],[6.244,-2.524,relief,.651],[6.249,-.693,bronze,.66],
    [6.677,-.431,block,.79],[6.711,-.13,ivory,.78],[6.931,.189,bronze,.81],
    [6.957,.31,leaf,.84],[6.818,.408,slate,.79],[5.899,.413,bronze,.79],[5.812,.24,drop,.42],[.0,.238]
  ],38);
  for(let k=0;k<26;k++){
    const a=k*tau/26,px=x+6.28*Math.sin(a),pz=z+6.28*Math.cos(a);
    const h=r(.729,1.518);
    M.lathe(px,pz,[[.24,.41,bronze,.784],[.19,.537,leaf,.91],[.087,h*.794,bronze,.79],[.001,h]],7);
  }
}
export function solar(E){
  const metal=new Masonry(),r=random(6412);
  medallion(metal);rays(metal,r);reliquary(metal,r);
  E.dress(metal,'The weeping sun');
}
