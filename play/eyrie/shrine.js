import {Stone} from './drawing.js';
import {sequence,PI,TAU,smooth,clamp,mix} from './relief.js';

const ASHLAR=1,BRONZE=2,FRIEZE=3,CHAR=4,FIRE=5;

// Masters are drawn in local elevation. +X is the right hand jamb, +Z the
// far face. The actual meridian of each vault is also its flight direction.
function instrument(E,batch,center,yaw,r){
  const {physics,darken}=E;
  const c=Math.cos(yaw),s=Math.sin(yaw),{x:X,y:Y,z:Z}=center;
  const toWorld=(x,y,z)=>[X+c*x+s*z,Y+y,Z-s*x+c*z];
  function hit(kind,x,y,z,w,h,d,roll=0){
    const [a,b,k]=toWorld(x,y,z);
    physics.solid(kind,a,b,k,w,h,d,yaw,roll);
  }
  function base(x,y,z,w,d){
    const [u,v,t]=toWorld(x,y,z);
    darken(u,t,w*1.12,d*1.03,.813);
  }

  function block(x,y,z,w,h,d,slot=1,value=1,taper=1,roll=0,front=false){
    const u=Math.cos(roll),v=Math.sin(roll);
    const face=(a,b,q)=>toWorld(x+a*u-b*v,y+a*v+b*u,z+q);
    const hx=w*.5,hy=h*.5,hz=d*.5;
    const cut=Math.min(hx,hz)*r(.139,.293);
    const lip=Math.min(.176,Math.min(hx,hy,hz)*.158);
    const shade=value*r(.882,1.085);
    const near=slot===1||slot===3||slot===4;
    const layer=(b,k,l,sc)=>{
      const ax=hx*k-l,az=hz*k-l,edge=Math.min(cut*k,Math.min(ax,az)*.681);
      const points=[[-ax+edge,-az],[ax-edge,-az],[ax,-az+edge],[ax,az-edge],
        [ax-edge,az],[-ax+edge,az],[-ax,az-edge],[-ax,-az+edge]];
      return points.map(([m,n])=>face(m,b,n));
    };
    const coarse=Math.min(w,h,d)>.74;
    const tiers=coarse?
      [layer(-hy,1,lip),layer(-hy+lip,1,0),layer(hy-lip,taper,0),layer(hy,taper,lip*.81)]:
      [layer(-hy,1,0),layer(hy,taper,0)];
    const last=tiers.length-1;
    for(let i=0;i<8;i++){
      const j=(i+1)%8;
      for(let k=0;k<last;k++){
        const a=tiers[k],b=tiers[k+1];
        let granule=(i%2?1.022:1)*shade;
        if(last===3)granule*=k===0?.477:k===1?1:1.31;
        const type=front&&(i===0||i===4)&&(!coarse||k===1)?3:slot;
        batch.quad(a[j],a[i],b[i],b[j],granule,type);
      }
    }
    const low=tiers[0],high=tiers[last];
    for(let i=0;i<8;i++){
      const a=(i+1)%8;
      const k=batch.point(...face(0,hy,0),shade,slot);
      batch.point(...high[a],shade,slot);batch.point(...high[i],shade,slot);batch.face(k,k+1,k+2);
      const j=batch.point(...face(0,-hy,0),shade*.61,slot);
      batch.point(...low[i],shade*.61,slot);batch.point(...low[a],shade*.61,slot);batch.face(j,j+1,j+2);
    }
  }

  // Tapered facets with a stepped crest running down the middle of each
  // feather. The chisel cuts on the sides catch sunlight as the player banks.
  function blade(x,y,z,w,h,d,lean,slot=1,shade=1){
    const a=Math.atan2(lean,h);
    const f=(u,v,b)=>toWorld(x+u*Math.cos(a)+v*lean,y+v*h-u*Math.sin(a),z+b);
    const tiers=[[.5,0,.86],[.486,.248,1],[.306,.691,.71],[.017,1,.083]];
    let previous;
    for(const [b,v,k] of tiers){
      const m=[[-b*w,-d*k*.22],[0,-d*k*.5],[b*w,-d*k*.22],[b*w,d*k*.22],[0,d*k*.5],[-b*w,d*k*.22]].map(([u,q])=>f(u,v,q));
      if(previous)for(let i=0;i<6;i++){
        const j=(i+1)%6;
        batch.quad(previous[j],previous[i],m[i],m[j],shade*(i%2?.919:1.05),slot);
      }
      previous=m;
    }
  }

  function arc(a,b,inner,outer,z,depth,slot=1,shade=1,rise=0,solid=false){
    const p=(t,k,v)=>toWorld(k*Math.cos(t),k*Math.sin(t)+rise,v);
    const da=Math.min((b-a)*.081,.0025),dr=Math.min(.112,(outer-inner)*.13),dz=Math.min(.086,depth*.163);
    const shape=(ta,tb,i,o,v)=>[p(ta,i,v),p(ta,o,v),p(tb,o,v),p(tb,i,v)];
    const half=depth*.5;
    const tiers=[shape(a+da,b-da,inner+dr,outer-dr,z-half),shape(a,b,inner,outer,z-half+dz),
      shape(a,b,inner,outer,z+half-dz),shape(a+da,b-da,inner+dr,outer-dr,z+half)];
    for(let k=0;k<3;k++){
      const low=tiers[k],high=tiers[k+1];
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        batch.quad(low[i],low[j],high[j],high[i],shade*(k===1?(i===3?.767:1):1.185),slot===3?1:slot);
      }
    }
    const low=tiers[0],high=tiers[3];
    batch.quad(low[3],low[2],low[1],low[0],shade,slot);
    batch.quad(high[0],high[1],high[2],high[3],shade,slot);
    if(solid){
      const angle=.5*(a+b),r0=.5*(inner+outer);
      hit('vault',r0*Math.cos(angle),r0*Math.sin(angle)+rise,z,outer-inner,2*outer*Math.sin((b-a)*.511),depth,angle);
    }
  }

  function light(x,y,z,scale){
    const [a,b,c]=toWorld(x,y,z);
    E.fires.push({x:a,y:b,z:c,scale,seed:r()});
  }
  function sash(x,y,z,w,length,style=0){
    const [a,b,c]=toWorld(x,y,z);
    E.banners.push({x:a,y:b,z:c,w,length,style,yaw,face:z<0?-1:1,seed:r()});
  }
  function urn(x,y,z,scale){
    const t=scale;
    block(x,y+.35*t,z,1.26*t,.73*t,1.21*t,CHAR,1.21,.732);
    block(x,y+.694*t,z,1.32*t,.097*t,1.35*t,BRONZE,1.36);
    block(x,y+1.03*t,z,1.18*t,.59*t,1.21*t,ASHLAR,.94,1.604);
    block(x,y+1.365*t,z,2.05*t,.144*t,1.97*t,BRONZE,1.32);
    block(x,y+1.477*t,z,1.79*t,.147*t,1.75*t,FIRE,1.138,.91);
    for(let n=0;n<6;n++){
      const a=TAU*n/6;
      blade(x+.912*t*Math.cos(a),y+1.069*t,z+.863*t*Math.sin(a),.221*t,.973*t,.17*t,.115*t*Math.cos(a),CHAR);
    }
    light(x,y+1.487*t,z,t);
  }
  return {hit,base,block,blade,arc,sash,urn,light,toWorld};
}

function portal(E,g,r){
  const batch=new Stone();
  const f=instrument(E,batch,g.center,g.yaw,r);
  const {hit,block,blade,arc,sash,urn,base}=f;
  const R=g.radius+1.02,k=g.index,Z=g.center.y;
  const crown=[1,1.189,.72,1.326,.92][k];
  const pattern=[0,1,2,3,4][k];
  const w=[13.8,15.3,11.7,16.4,13.9][k];
  const zhalf=w*.511;
  const jamb=R+w*.5;
  const drop=Z+34;
  const courses=Math.ceil(drop/4.55);
  const sides=[-1,1];
  for(const side of sides){
    const x=side*jamb;
    const broken=(k===2&&side<0)||(k===4&&side>0);
    const tower=(broken?.315:crown)*r(.936,1.07);
    const shoulder=tower*12.25;
    base(x,-Z,0,w,2*zhalf);
    hit('pier',x,-drop*.5+1.664,0,w,drop+3.51,zhalf*2);
    for(let j=0;j<courses;j++){
      const step=drop/courses;
      const y=-drop+(j+.5)*step;
      const c=1+.167*(1-j/courses);
      const dark=j%3===0?.806:1;
      const across=w*(j%3===1?1.061:1);
      block(x+side*w*(c-1)*.5,y,0,across*c,step-.029,zhalf*2*c,ASHLAR,dark,.978);
      if(j%3===1)block(x+side*w*(c-1)*.5,y+.386*step,0,w*c*1.062,.211,zhalf*2.238*c,BRONZE,.812);
    }
    // Buttresses and frontispiece, mirrored across the thickness of the wall.
    for(const face of sides){
      const z=face*(zhalf+.501);
      const foot=-Math.max(35,Z+19);
      const body=-foot;
      block(x,foot*.5-1,z,w*.614,body,2.017,CHAR,.937,.938);
      hit('pier',x,foot*.5,z,w*.801,body,2.58);
      block(x,-10.34,z+face*1.289,7.78,14.63,.57,1,1.181,.981,0,true);
      for(const flank of sides){
        const y=foot*.5;
        const across=x+flank*w*.287;
        block(across,y,z+face*.936,w*.105,body,1.68,ASHLAR,1.14,.76);
        block(across,y,z+face*1.806,.214,body,.16,BRONZE,1.093);
        for(const t of [.29,.69,.934])block(across,foot+body*t,z+face*1.07,w*.132,.42,1.86,BRONZE,.936);
      }
      block(x,-2.77,z+face*.876,w*.69,.77,2.99,ASHLAR,1.112);
      block(x,-2.311,z+face*.82,w*.716,.189,3.21,BRONZE,1.42);
      block(x,-19.247,z+face*.32,w*.617,.667,2.16,ASHLAR,.93);
      if(!broken){
        const spread=.981+.073*side;
        for(let j=0;j<5;j++){
          const b=j-2;
          const h=shoulder*(1.256-.21*Math.abs(b));
          blade(x+b*1.73,-3.77,z+face*1.71,1.661,h+1.872,.738,b*.872+side*1.526,ASHLAR,1.191);
          blade(x+b*1.73,-3.031,z+face*2.18,.249,h+.633,.185,b*.872+side*1.53,BRONZE,1.26);
        }
      }
      const armY=k===3?3.6:1.4;
      block(x,armY,z+face*2.1,3.73,1.245,4.71,ASHLAR,1.038,.921);
      block(x,armY+.805,z+face*2.13,3.942,.29,4.825,BRONZE,1.21);
      urn(x,armY+.99,z+face*2.921,1.241);
      if(!broken){
        block(x,armY+.606,z+face*2.46,10.7,.208,.29,BRONZE,1.38);
        sash(x+side*3.151,armY+.635,z+face*2.97,2.81,r(12.4,18.8),k);
      }
    }
    for(let j=0;j<5;j++){
      const n=1-j/5;
      block(x,.118+j*.647,0,w*(.92+.111*n),.64,zhalf*2*(1+.138*n),j===1?BRONZE:ASHLAR,1.05,.97);
    }
    const battlement=x+side*w*.231;
    block(battlement,2.442+shoulder*.429,0,w*.674,shoulder,1.621*zhalf,ASHLAR,.931,.678);
    hit('crown',battlement,2.3+shoulder*.5,0,w*.616,shoulder,zhalf*1.456);
    if(!broken){
      const plume=shoulder*1.794;
      for(let j=0;j<4;j++){
        const h=plume*(1-j*.16);
        const px=battlement+side*(j*1.635-1.6);
        blade(px,shoulder*.352,0,3.371,h,6.8-j*.736,side*(1.4+j*2.174),j===0?BRONZE:ASHLAR,1.081);
      }
      hit('crown',battlement+side*1.64,shoulder*.352+plume*.411,0,w*.481,plume*.897,5.21,-side*.185);
      const spire=battlement+side*4.271;
      block(spire,shoulder*.917,0,1.09,shoulder*.917,1.083,BRONZE,1.28,.572);
      sash(spire,shoulder*1.363,-.53,1.4,12.48,5);
    }
    const shoulderW=w*.417;
    const buttress=x+side*w*.75;
    block(buttress,-drop*.482,0,shoulderW,drop*.987,zhalf*1.47,ASHLAR,.829,.702);
    hit('buttress',buttress,-drop*.482,0,shoulderW*.891,drop*.986,zhalf*1.47);
    for(let j=0;j<8;j++){
      const b=1-j/8;
      block(buttress+side*(1.06+b*1.34),-4.718-j*3.33,0,4.19,3.46,8.4+3*b,j%3===0?CHAR:1,1.04,.944);
    }
  }

  const sections=[27,31,23,33,25][k];
  const step=PI/sections;
  const height=[6.1,6.774,4.716,6.41,6.923][k];
  const thick=[9.791,11.3,8.23,10.642,11.304][k];
  for(let j=0;j<sections;j++){
    const a=j*step,b=a+step;
    const feather=Math.abs(2*(j+.5)/sections-1);
    const keystone=j===(sections-1)*.5;
    const outer=R+height+1.167*feather;
    const chip=k===2&&r()<.29;
    const dz=keystone?1.144:r(.954,1.031);
    const span=thick*dz;
    arc(a+.00073,b-.00073,R,outer,0,span,ASHLAR,r(.811,1.067),0,true);
    if(!chip)arc(a+.001,b-.001,outer-.054,outer+.861,0,span+.48,CHAR,1.271);
    arc(a+.001,b-.001,R-.181,R+.623,0,span+.775,BRONZE,1.161);
    for(const face of sides){
      const z=(span*.5+.208)*face;
      if(!chip){
        arc(a+.003,b-.003,R+.911,outer-.62,z,.598,FRIEZE,r(.991,1.356));
        arc(a+.002,b-.002,outer-.321,outer+.147,z,.724,BRONZE,1.242);
      }
      arc(a+.002,b-.002,R+.745,R+.898,z+face*.128,.583,j%4===0?FIRE:BRONZE,1.237);
    }
    if(j%2===1&&!chip){
      const t=(a+b)*.5,amount=(.84+.46*feather)*crown;
      const rad=outer+1.173*amount;
      block(Math.cos(t)*rad,Math.sin(t)*rad,0,3.661*amount,1.719,5.21,1,.931,.917,t);
    }
  }
  for(const face of sides){
    const z=face*(thick*.5+.912);
    const y=R+height-.466;
    block(0,y,z,4.58,6.031,1.84,1,1.157,.767,0,true);
    blade(0,y+2.59,z,2.146,6.37*crown,1.473,0,BRONZE,1.286);
    for(const side of sides)for(let j=0;j<3;j++){
      blade(side*(1.353+j*1.29),y-1.48-j*.639,z,1.4,6.64-j*.572,.981,side*(1.98+j*1.693),j===0?BRONZE:ASHLAR,1.151);
    }
  }
  hit('crest',0,R+height+1.813,0,8.78,5.799,thick+2.73);
  hit('crest',0,R+height+5.039,0,2.3,7.99*crown,thick+2.13);
  E.mesh(batch.emit(E.T),E.materials.stone,'The '+g.name+' vault');
}

export function shrine(E){
  E.fires=[];E.banners=[];
  const r=sequence(63919);
  for(const g of E.gates)portal(E,g,r);
  altars(E,r);
}

// Eight broken compass points once marked the ring of the sanctuary.
// The steps descend towards the playable floor and stop at metre 41.
function altars(E,r){
  const batch=new Stone();
  const settings=[
    [.49,8.789,1],[1.073,4.64,2],[1.849,11.38,0],[2.46,5.74,3],
    [3.966,10.77,0],[4.525,6.52,2],[5.06,4.731,3],[5.784,8.96,1]
  ];
  for(let i=0;i<settings.length;i++){
    const [a,h,style]=settings[i];
    const R=48.73;
    const center={x:Math.sin(a)*R,y:0,z:Math.cos(a)*R};
    const f=instrument(E,batch,center,a,r);
    const {block,blade,hit,urn,sash,base}=f;
    const intact=style<2;
    for(let j=0;j<5;j++){
      const span=1-j/5;
      const depth=6.1+span*7.19;
      const width=7.57+span*7.947;
      const edge=.18+.16*j;
      const n=j%2?3:4;
      const m=width/n;
      for(let k=0;k<n;k++){
        const z=.24+r(-.251,.239);
        const x=(k+.5)*m-width*.5;
        block(x,.147+j*.258,z,m-.047,.273,depth*(1+r(-.043,.043)),j===2?4:1,r(.776,1.033),.993);
      }
      hit('step',0,.136+j*.258,.16,width,.286,depth);
    }
    base(0,0,0,12,11);
    block(0,1.691,.28,6.97,.779,6.57,1,1.071,.93);
    block(0,2.091,.28,7.28,.148,6.78,2,1.197);
    block(0,2.231,.28,6.639,.15,6.15,4);
    hit('altar',0,1.708,.28,6.91,1.19,6.54);
    block(0,h*.48+1.592,1.487,4.62,h,3.814,4,.991,.85);
    hit('altar',0,h*.49+1.56,1.46,4.574,h,3.94);
    for(const sign of [-1,1]){
      const rise=h*(intact?1:.61);
      const top=r(.42,1.09)*rise;
      const x=2.34*sign;
      block(x,3.51+top*.224,1.9,1.16,top*.748,2.12,1,1.12,.79);
      block(x,3.51+top*.612,1.9,1.21,.27,2.27,2,1.268,.916);
      if(intact)blade(x,3.33+top*.64,1.86,.79,1.014+h*.171,1.13,sign*.448,1,1.24);
      blade(sign*1.744,2.04,-.517,.589,h*.881,.541,sign*.018,2,1.072);
    }
    block(0,h*.513+1.768,-.511,3.395,h*.841,.394,1,1.119,.892,0,true);
    block(0,h+1.581,1.38,4.27,.468,3.81,1,1.047,.883);
    block(0,h+1.839,1.38,4.125,.137,3.695,2,.931);
    if(intact){
      const span=style===1?4.57:6.13;
      for(let j=-3;j<=3;j++){
        const height=span*(1.06-.122*Math.abs(j));
        blade(j*.589,h+1.273,1.051,.891,height,2.651,j*.644,j===0?2:1,1.08);
        blade(j*.589,h+1.401,-.069,.101,height-.296,.29,j*.644,2,1.162);
      }
      hit('altar',0,h+1.39+span*.392,1.33,3.831,span*.794,2.428);
      block(0,h+2.075,-.975,6.274,.139,.201,2,1.39);
      for(const j of [-1,1])sash(j*2.516,h+2.145,-.982,1.145,h*.682+.619,1);
      urn(0,2.344,-2.217,1.184);
    }else{
      if(style===3)urn(0,h+1.943,1.381,1.263);
      for(let j=0;j<5;j++){
        const x=r(-1,1);
        blade(x*1.824,h+1.742,1.29,.938,r(.539,1.827),1.94,x*.472,1,1.14);
      }
    }
    // A snapped stair leading to a small exterior plinth.
    const wing=i%2?-1:1;
    for(let j=0;j<7;j++){
      const x=wing*(5.67+j*.961);
      const lift=(1-j/7)*.697+.183;
      block(x,lift*.5,1.071,1.041,lift,7.19+r(-1.7,1.68),1,r(.618,.938),.961);
      hit('step',x,lift*.5,1.071,1.041,lift,6.93);
    }
  }
  // Low windward and leeward markers give scale while leaving most of
  // the view open. Interrupted stones are intentionally asymmetrical.
  for(const a of [.256,-.259,1.362,1.637,2.911,3.43,4.84,5.343]){
    const center={x:Math.sin(a)*49,y:0,z:Math.cos(a)*49};
    const {block,hit,urn,base}=instrument(E,batch,center,a,r);
    block(0,.124,0,4.094,.276,3.54,1,1.23);
    block(0,.427,0,3.581,.347,3.179,4);
    block(0,.738,0,2.85,.27,2.815,1);
    urn(0,.917,0,1.086);
    hit('altar',0,1.164,0,2.714,2.47,2.738);
    base(0,0,0,4.76,4.48);
  }
  E.mesh(batch.emit(E.T),E.materials.stone,'The eight winds');
}
