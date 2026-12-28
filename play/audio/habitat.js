/**
 * Skyhook • Creature acoustics
 * Original Web Audio synthesis. No sample files, fetches or timers.
 * Create with makeHabitat(actorId). Unlock on a gesture, then toggle(true).
 */
const TAU = 2 * Math.PI, RATE = 24000;
const clamp = (n, lo=0, hi=1) => Math.max(lo,Math.min(hi,n));
const unit = (n, fallback=0) => Number.isFinite(n) ? clamp(n) : fallback;
const blend = (a,b,t) => a+(b-a)*t;
function ease(a,b,x){
  const t=clamp((x-a)/(b-a));
  return t*t*(3-2*t);
}
function seeded(seed){
  return () => {
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    return (seed>>>0)/4294967296;
  };
}

// Match the bilinear value-noise lookup under the reserve's footprints.
// Evaluate its seeded generator at each corner so there is no texture readback.
function texel(x,z){
  const j=1+(x&255)+((z&255)<<8);
  let v=(14+Math.imul(0x6d2b79f5,j))|0;
  v=Math.imul(v^(v>>>15),1|v);
  v^=v+Math.imul(v^(v>>>7),61|v);
  return ((v^(v>>>14))>>>24)/255;
}
function field(x,z){
  const i=Math.floor(x),j=Math.floor(z);
  return blend(blend(texel(i,j),texel(i+1,j),x-i),
    blend(texel(i,j+1),texel(i+1,j+1),x-i),z-j);
}
function cloud(x,z){
  return .625*field(x,z)+.25*field(2.94*(.866*x+.5*z),2.94*(.866*z-.5*x))+.125*field(8.1*x,8.1*z);
}
function ground(x,z,wet){
  if(wet){x*=13/33;z*=13/33;}
  const drift=cloud((x*.865-z*.5)*.19,(z*.865+x*.5)*.47);
  const freeze=cloud(x*.57,z*.57),fine=cloud(x*4.3,z*4.3);
  if(!wet)return 1-ease(.37,.48,drift*.64+freeze*.24+fine*.12+.018);
  const damp=ease(.29,.54,freeze)*(1-ease(.35,.56,drift));
  return ease(.855,1.016,damp+fine*.25-.052);
}

// Aperiodic vocal-fold closure, turbulent flow and an independently vibrating
// lower fold excite four resonances. The mouth aperture follows the animation.
function closure(x){
  if(x>.68)return 0;
  const t=x<.43?x/.43:(x-.43)*4;
  return (x<.43?.41:-1.05)*4*t*(1-t);
}
function* throat(out,rand,style){
  const call=style==='bellow', howl=style==='howl', growl=style==='snarl';
  const n=out.length, r=RATE, step=1/r;
  let phase=0,lowPhase=.19,jitter=1,pressure=.8,slow=.1,rough=0,wobble=0;
  let low=0,lips=0,base=0,band=0,noise=0,air=0,fold=0,pressure2=0,tooth=0;
  const poles=Array.from({length:4},()=>({y:0,prev:0,c1:0,c2:0,g:0}));
  function tune(j,center,width,level){
    const q=poles[j], w=center*TAU/r, k=Math.exp(-Math.PI*width/r);
    q.c1=2*k*Math.cos(w);q.c2=-k*k;
    q.g=level*(1-k)*Math.sin(w)*2;
  }
  let f=0,amp=0,open=0;
  for(let i=0;i<n;i++){
    if(i&&!(i&2047))yield;
    const t=i*step,u=i/n;
    if(!(i&15)){
      wobble+=.102*((2*rand()-1)-wobble);
      slow+=.029*((2*rand()-1)-slow);
      if(call){
        // From low closed-mouth strain through the lifted snout to a rasp.
        open=ease(.024,.251,u)*ease(.983,.668,u);
        f=42+35*ease(.02,.184,u)-21*ease(.258,.48,u)+11*ease(.515,.594,u)
          -37*ease(.61,.94,u)+7.6*wobble+32*slow;
        amp=(.62+.35*open)*ease(0,.137,u)*ease(1,.72,u)
          *(1-.26*ease(.298,.422,u)*ease(.57,.432,u));
        tune(0,117+open*63+slow*47,78,.75);
        tune(1,261+open*129+wobble*34,123,1.17);
        tune(2,549+open*223,214,1.14);
        tune(3,1170+open*614,395,.831);
      }else if(howl){
        open=ease(.012,.264,u)*ease(.995,.702,u);
        f=182+141*ease(.031,.207,u)+39*ease(.174,.327,u)-44*ease(.347,.481,u)
          -32*ease(.546,.757,u)-93*ease(.79,.926,u)+11*ease(.813,.861,u)
          +4.4*Math.sin(19*t-2.4)+3.71*Math.sin(33*t)+8*wobble+16*slow;
        amp=ease(.0,.213,u)*ease(1,.717,u)*(.77+.197*open)
          *(1-.28*ease(.245,.415,u)*ease(.602,.444,u)+slow*.88);
        tune(0,282+open*73,173,.821);
        tune(1,461+open*279,231,.784);
        tune(2,872+open*146,192,.453);
        tune(3,1518+open*163,381,.261);
      }else{
        open=ease(.0,.224,u)*ease(.99,.571,u);
        f=(growl?66:38)+(growl?28:23)*open+12*wobble+27*slow;
        amp=ease(.0,.18,u)*ease(1,.65,u);
        tune(0,123+open*46,87,.86);
        tune(1,357+open*106,136,.83);
        tune(2,747+open*224,227,.73);
        tune(3,1273+open*328,421,.49);
      }
    }
    phase+=f*jitter*step;
    if(phase>=1){
      phase-=1;
      const spread=howl?.032+.104*(1-open):.135;
      jitter=1+spread*(2*rand()-1);
      pressure=1-(howl?.089:.396)*rand();
    }
    lowPhase+=f*((growl?.59:.424)+.31*slow+.07*wobble)*step;
    if(lowPhase>=1)lowPhase-=1;
    const impulse=pressure*closure(phase);
    const lower=closure(lowPhase);
    const fresh=2*rand()-1;
    noise+=.47*(fresh-noise);
    rough+=.062*(noise-rough);
    air+=.26*(noise-air);
    const fray=howl?.22+.65*(1-open):growl?1.024:.846;
    fold+=(call?.0019:.0031)*(lower-fold);
    pressure2+=.073*(lower-pressure2);
    const gate=.14+.86*ease(-.68,.546,pressure2+fold*.74+.21+rough*1.21);
    const flutter=.844+fray*(.48*lower+rough*.49+.24*wobble);
    const flow=flutter*(impulse+(howl?.063+.303*(1-open):.527)*lower);
    const drive=flow*(howl?.763:.79)+(rough*.97+air*.916+noise*.593)*
      fray*(.59+.66*Math.abs(impulse))*(.58+.61*gate);
    let filtered=0;
    for(let j=0;j<4;j++){
      const q=poles[j],v=q.c1*q.y+q.c2*q.prev+q.g*drive;
      q.prev=q.y;q.y=v;filtered+=v;
    }
    base+=.035*(drive-base);
    band+=.42*(filtered-band);
    lips+=.149*(band-lips);
    low+=.0087*(lips-low);
    const glottal=howl?lips*.37+band*.58:band*.973+lips*.03;
    const body=glottal+.24*base-.57*low;
    const serrate=Math.tanh((drive+.72*glottal)*(howl?1.79:3.65));
    tooth+=.226*(serrate-tooth);
    const edge=(serrate-tooth)*fray*(howl?.074:growl?.199:.159)*gate;
    out[i]=amp*(.46*body+.24*Math.tanh(body*(howl?1.47:3.2))+edge)*
      (howl?.88+.12*gate:call?.718+.341*gate:.56+.53*gate);
  }
}

// Reusable mono sources. Each burst gets its own grain phases and modal
// detuning. A raised cosine at the tail suppresses buffer boundary clicks.
function makeBank(ctx){
  // Expensive voices are prepared in short slices between animation frames.
  // An early input can finish its own sample immediately without waiting.
  const cache=new Map(),pending=new Map();
  function advance(kind,variation,slice){
    const key=kind+'-'+variation;
    if(cache.has(key))return cache.get(key);
    let work=pending.get(key);
    if(!work){work=render(kind,variation,key);pending.set(key,work);}
    let state;
    do{state=work.next();}while(!slice&&!state.done);
    if(state.done)pending.delete(key);
    return state.value;
  }
  const get=(kind,variation=0)=>advance(kind,variation,false);
  get.prepare=(kind,variation=0)=>!!advance(kind,variation,true);
  function* render(kind,variation,key){
    let seed=0x9146cb1;
    for(const ch of key)seed=Math.imul(seed^ch.charCodeAt(0),16777619);
    const rand=seeded(seed), choose=(a,b)=>blend(a,b,rand());
    const lengths={
      bellow:2.104,howl:1.875,snarl:.701,rasp:.739,
      knell:4.92,hinge:.824,catch:.483,chain:.517,coil:.845,
      rumble:1.523,whump:.916,quarry:.826,spray:.583,soft:.339,
      sleet:.378,shale:.327,silt:.437,claw:.37,paw:.398,
      iron:.428,steppe:.641,fang:.262,peck:.439,cloak:.644,
      blow:.764,draw:.731,sniff:.416,whisk:.351,flurry:.225,sweep:.835,
      wave:1.62,shards:1.61,lapse:1.936,leaf:.927,coat:1.77
    };
    const duration=lengths[kind];
    if(!duration)throw Error('Unknown habitat source '+kind);
    const buffer=ctx.createBuffer(1,Math.ceil(RATE*duration),RATE);
    const out=buffer.getChannelData(0);
    const hz=f=>1-Math.exp(-TAU*f/RATE);
    // Friction noise. Moving excitation broadens around the pressure peak.
    function rub(time,life,lo,hi,level,attack=.006,grain=.44,decay=3.7,shift=0){
      const from=Math.floor(time*RATE),n=Math.min(out.length-from,Math.ceil(life*RATE));
      const attackN=1/Math.max(2,attack*RATE),fall=Math.exp(-decay/(life*RATE));
      let v=0,w=0,u=0,low=0,ex=.89,by=0,remaining=0;
      let a=hz(hi),b=hz(lo);
      const gain=level*Math.sqrt(3*(2-a)/a);
      let weight=gain;
      for(let j=0;j<n;j++){
        if(!remaining){
          remaining=23+(rand()*126|0);
          by=((1+grain*(rand()*2-1))-ex)/remaining;
          if(shift){
            const f=1+shift*Math.sin(Math.PI*j/n);
            a=hz(hi*f);b=hz(lo*f);
          }
        }
        ex+=by;remaining--;
        v+=a*(rand()*2-1-v);
        w+=a*(v-w);
        u+=b*(w-u);
        low+=b*(w-u-low);
        const e=ease(0,1,j*attackN)*ease(n,n-Math.min(1456,n*.34),j);
        out[from+j]+=(w-u-.66*low)*weight*ex*e;
        weight*=fall;
      }
    }
    function mode(time,f,level,decay,rise=.0015){
      const start=Math.floor(time*RATE);
      const end=Math.min(out.length,start+Math.ceil(decay*RATE*7.2));
      const r=Math.exp(-1/(RATE*decay)), w=TAU*f/RATE;
      const a=2*r*Math.cos(w),b=-r*r;
      const attack=1/Math.max(1,Math.round(rise*RATE));
      let past=-level*Math.sin(w)/r,now=0;
      for(let i=start;i<end;i++){
        out[i]+=now*Math.min(1,(i-start)*attack);
        const v=a*now+b*past;past=now;now=v;
      }
    }
    function grains(at,span,count,lo,hi,gain,life=.018){
      for(let i=0;i<count;i++){
        const u=rand(),h=choose(lo,hi);
        const w=gain*choose(.23,1)*(1-.58*u);
        rub(at+span*u,life*choose(.36,1.54),h*.36,h,w,.00064,.43,4.3);
      }
    }
    function mass(at,f,weight,size=1){
      // Ground and body resonate independently and the latter arrives later.
      rub(at,.218*size,42,478,weight*.26,.008,.39,7.12);
      rub(at+.004,.294*size,27,162,weight*.48,.008,.25,5.58);
      mode(at+.003,f*choose(.94,1.03),weight*.51,.051*size,.003);
      mode(at+.012,f*1.47,weight*.26,.043*size,.004);
      mode(at+.001,f*2.713,weight*.141,.023*size,.003);
      mode(at+.023,f*.881,weight*.35,.048*size,.012);
    }
    function metal(at,root,weight,scale=1){
      // Two overlapping sets of irregular plate modes, muted by the linkage.
      for(const [q,a,d] of [[1,.37,.044],[1.57,.21,.071],[2.36,.31,.042],
          [3.14,.167,.027],[4.352,.117,.064],[5.665,.079,.033],[8.98,.067,.017]]){
        mode(at+rand()*.0019,root*q*choose(.978,1.025),weight*a,d*scale,.0007);
      }
    }
    function* airways(inward,sniff=false){
      let gust=0,slow=0,breathy=0,m=0,peak=0,rear=0,hiss=0;
      const bands=[[1,.51],[1.86,.76],[3.47,.46],[5.24,.28]].map(([ratio,gain])=>
        ({ratio,gain,v:0,u:0,g:0,a:0,b:0}));
      for(let i=0;i<out.length;i++){
        if(i&&!(i&2047))yield;
        const u=i/out.length;
        if(i%16===0){
          const c=sniff?ease(0,.29,u)*ease(.96,.393,u):inward?
            ease(0,.489,u)*ease(1,.683,u):ease(0,.175,u)*ease(1,.397,u);
          peak=c*(.9+.14*Math.sin(14*u)+.063*Math.sin(27*u));
          const f=sniff?409+179*c:inward?235+112*c:187+127*c;
          for(const q of bands){
            const omega=TAU*f*q.ratio/RATE;
            const damp=Math.exp(-omega*(sniff?.19:.217));
            q.g=q.gain*(1-damp)*1.6*Math.sin(omega);
            q.a=2*damp*Math.cos(omega);q.b=-damp*damp;
          }
        }
        const n=2*rand()-1;
        gust+=.79*(n-gust);breathy+=.23*(gust-breathy);slow+=.0023*(n-slow);
        hiss+=.39*(n-hiss);
        const drive=(.53*gust+.47*breathy)*(1+slow*5.8);
        let signal=0;
        for(const q of bands){
          const y=q.g*drive+q.a*q.v+q.b*q.u;
          q.u=q.v;q.v=y;signal+=y;
        }
        rear+=.269*(signal-rear);
        m+=.093*(rear-m);
        out[i]=peak*(.63*signal+.31*rear-.16*m+(n-hiss)*.018);
      }
    }
    switch(kind){
      case 'bellow':case 'howl':case 'snarl':case 'rasp':
        yield* throat(out,rand,kind);break;
      case 'soft':
        rub(.0,.236,62,319,.347,.019,.437,6.21);
        rub(.023,.238,129,523,.241,.024,.431,4.58,-.37);
        rub(.017,.291,280,885,.19,.039,.639,5.49);
        mode(.014,choose(85,106),.17,.043,.015);
        mode(.029,choose(131,163),.131,.034,.008);
        grains(.027,.167,16,511,2011,.077,.045);
        break;
      case 'sleet':
        // Loose powder gives way ahead of a more brittle crust.
        rub(.0,.246,364,1506,.121,.032,.884,3.73);
        rub(.018,.254,1331,4630,.072,.052,.85,4.68);
        grains(.018,.121,57,1401,4910,.111,.007);
        grains(.067,.176,22,852,3412,.187,.013);
        rub(.042,.282,240,965,.313,.057,.854,4.39,-.32);
        rub(.102,.189,202,765,.156,.038,.761,4.17,.318);
        break;
      case 'shale':
        rub(0,.185,433,1717,.18,.022,.77);
        grains(.021,.164,36,1567,6333,.137,.016);
        for(let i=0;i<4;i++){
          const t=choose(.044,.217),f=choose(628,1880);
          mode(t,f,.049,.009);
          mode(t+.001,f*2.26,.027,.006);
          rub(t,.024,870,3643,.061,.0011);
        }
        break;
      case 'paw':
        mass(.007,76,.86,1.32);
        rub(.0,.135,181,1237,.224,.0074,.64,4.91);
        rub(.014,.204,268,873,.257,.014,.64,3.38,-.357);
        rub(.032,.237,612,2731,.082,.018,.86,4.37);
        break;
      case 'claw':
        for(let j=0;j<4;j++){
          const at=choose(.002,.017)+j*.013,weight=choose(.21,.52);
          mode(at,choose(491,1093),weight*.723,.011,.0009);
          mode(at+.001,choose(1325,2191),weight*.432,.009,.00066);
          rub(at,.071,713,4218,weight*.349,.0024,.64,5.1);
        }
        grains(.04,.117,18,891,6440,.141,.018);
        rub(.055,.243,351,1564,.219,.029,.93,5.18,.63);
        break;
      case 'steppe':
        mass(.0,48,1.52,1.9);
        rub(.001,.246,121,1297,.247,.004,.63,6.3);
        rub(.024,.38,68,306,.479,.018,.37,5.72);
        rub(.041,.436,37,93,.554,.044,.23,4.84);
        mode(.007,84,.356,.081,.008);
        break;
      case 'silt':
        mass(0,124,.62);
        rub(.002,.113,165,1664,.418,.003,.93);
        rub(.041,.248,118,1661,.349,.009,.9,4.56,-.55);
        grains(.003,.147,24,591,2771,.269,.024);
        grains(.059,.247,21,1354,6531,.11,.018);
        break;
      case 'spray':
        rub(.0,.184,184,1635,.44,.007,.88);
        rub(.008,.341,539,4129,.22,.010,.84);
        rub(.058,.468,1984,5843,.081,.028,.71,4.41);
        grains(.083,.383,104,1471,7768,.095,.022);
        for(let i=0;i<39;i++){
          const u=rand(),t=.042+u*.37,f=choose(493,3861);
          mode(t,f,.093*(1-u*.63),choose(.0026,.007));
          rub(t,.019,636,3104,.107,.0007,.58);
        }
        break;
      case 'iron':
        mass(.012,84,.619,1.26);
        rub(.0,.072,501,2793,.261,.0016,.52,6.1);
        metal(.002,386,.531,.789);metal(.003,514,.362,.638);
        mode(.009,218,.146,.054,.0014);
        rub(.036,.177,127,977,.193,.023,.77);
        break;
      case 'catch':
        metal(.0,232,.47,.657);
        metal(.036,491,.339,.54);
        metal(.098,284,.267,.646);
        rub(.0,.052,620,4246,.251,.001,.51);
        rub(.019,.092,181,2773,.201,.004,.74);
        grains(.074,.145,11,876,6112,.089,.013);
        break;
      case 'chain':
        for(let i=0;i<25;i++){
          const t=.012+.337*(i+rand())/25,level=choose(.21,.94)*(1-.022*i);
          const link=choose(1137,3666);
          mode(t,link,level*.29,.016,.00077);
          mode(t,link*1.741,level*.149,.012,.00034);
          rub(t,.037,764,5882,level*.38,.0014,.6,4.19);
        }
        rub(.037,.349,360,1357,.154,.035,.77,4.141);
        break;
      case 'coil':
        rub(.0,.616,71,557,.357,.087,.61,1.33,.41);
        rub(.034,.627,430,1753,.156,.121,.74,1.93,.69);
        for(let i=0;i<14;i++){
          const t=.063+.376*(i+rand())/14;
          metal(t,126+4.42*i+rand()*22,.24-.0082*i,.52);
        }
        break;
      case 'hinge':
        rub(.0,.523,69,419,.237,.117,.72,3.13,.72);
        rub(.042,.353,339,1345,.167,.079,.93,4.36);
        grains(.083,.237,18,454,2471,.179,.027);
        metal(.079,164,.414,1.22);metal(.176,127,.291,1.124);
        rub(.177,.398,43,326,.212,.052,.66);
        break;
      case 'knell':
        // The two transverse axes of a cast bell ring at slightly different
        // frequencies. Higher partials fall away early, leaving the hum note.
        for(const [f,v,d,split,rise] of [
          [49.83,.408,1.428,.282,.022],[98.11,.69,1.197,.646,.014],
          [117.84,.394,1.081,1.031,.019],[149.1,.335,.898,.521,.007],
          [202.45,.641,.981,1.7,.008],[266.63,.231,.634,2.08,.011],
          [302.81,.379,.691,2.85,.01],[425.2,.336,.694,2.28,.008],
          [534.67,.219,.494,3.2,.004],[665.41,.268,.443,4.78,.003],
          [795.68,.216,.26,6.55,.002],[1058.75,.144,.21,3.8,.002],
          [1417.22,.186,.118,9.83,.001],[2136.35,.174,.116,12.72,.001]
        ]){
          mode(rand()*.003,f,v,d,rise);
          mode(.0018+rand()*.004,f+split,v*.589,d*.916,rise*1.12);
          yield;
        }
        metal(.0,318,.84,1.26);
        rub(.0,.174,319,3716,.246,.0017,.58,6.7);
        mass(.012,53,1.02,1.86);
        break;
      case 'peck':
        mass(.0,79,.866);
        rub(.0,.078,194,3841,.37,.00083,.9,6.44);
        metal(.002,246,.61,.81);
        metal(.024,479,.32,1.31);
        mode(.013,106,.3,.082,.0024);
        break;
      case 'fang':
        mass(.0,139,.677,.53);
        rub(.0,.042,317,3894,.53,.0007,.72,6.7);
        rub(.014,.091,261,979,.224,.003,.65,5.69);
        grains(.005,.072,29,451,6944,.223,.012);
        grains(.068,.109,12,335,3326,.092,.024);
        break;
      case 'whump':
        mass(.0,46,1.08,1.89);
        mass(.027,73,.643,1.38);
        rub(.031,.682,22,133,.49,.046,.21,5.25);
        rub(.006,.381,119,1098,.271,.013,.58,7.2);
        break;
      case 'quarry':
        rub(0,.276,84,564,.37,.003,.64,6.5);
        rub(.0,.122,584,3960,.179,.0016,.61,6.8);
        grains(0,.082,46,311,2834,.215,.027);
        grains(.043,.549,69,842,6159,.088,.019);
        for(let i=0;i<16;i++){
          const t=.055+rand()*.426;
          mode(t,choose(211,923),choose(.03,.12),.017);
        }
        break;
      case 'draw':
        yield* airways(true);
        break;
      case 'blow':
        yield* airways(false);
        break;
      case 'sniff':
        yield* airways(true,true);
        break;
      case 'cloak':
        rub(.0,.447,52,426,.44,.091,.82,3.19,1.24);
        rub(.047,.516,423,2118,.171,.071,.93,3.1);
        grains(.069,.38,31,451,3663,.093,.043);
        break;
      case 'flurry':
        rub(.0,.192,113,1611,.467,.036,.91,3.13);
        rub(.031,.183,1002,5148,.131,.022,.74,3.1);
        grains(.025,.146,31,1868,6655,.074,.016);
        break;
      case 'coat':{
        // Head lead and shoulder lag follow the solve. The fibres rush at
        // peak angular speed, then shed a soft scatter at the reversal.
        const body=variation===1,offset=body?.121:.018;
        rub(.014,1.659,body?78:146,body?842:1676,.45,.284,.661,.544,.49);
        yield;
        rub(.072,1.572,714,3264,.143,.224,.67,.864,.51);
        yield;
        grains(.224,1.058,132,1195,4713,.138,.054);
        for(let i=0;i<out.length;i++){
          if(!(i&4095))yield;
          const u=i/(1.875*RATE)-offset;
          const accel=41*u+4.3*u*u;
          const rate=Math.abs(Math.cos(accel));
          const contour=ease(.03,.189,u)*ease(.759,.534,u);
          out[i]*=contour*(.174+rate*rate*.79);
        }
        break;
      }
      case 'whisk':
        rub(.0,.338,42,317,.639,.141,.43,.969,1.13);
        rub(.013,.271,251,1142,.154,.131,.41,1.38,1.13);
        rub(.029,.232,1139,3216,.053,.116,.56,1.24);
        break;
      case 'sweep':
        rub(.0,.779,31,216,.481,.331,.45,1.39,1.89);
        rub(.113,.614,133,813,.32,.229,.6,1.54,1.56);
        rub(.184,.438,370,2680,.112,.181,.77,1.67);
        break;
      case 'rumble':
        rub(.0,1.414,21,126,.53,.048,.52,4.14);
        yield;
        rub(.024,1.34,59,288,.227,.112,.58,4.44);
        yield;
        grains(.011,.63,22,138,952,.149,.109);
        break;
      case 'wave':
        rub(.0,1.56,27,149,.553,.128,.44,4.12,-.311);
        yield;
        rub(.033,1.34,82,618,.274,.139,.64,4.09,-.516);
        yield;
        rub(.021,1.29,573,2277,.116,.079,.68,4.43,-.539);
        break;
      case 'shards':
        // Gilt combs, rings and gravel skittering over stone.
        for(let i=0;i<43;i++){
          if(i&&!(i&15))yield;
          const t=.032+rand()**2*1.16,w=choose(.18,.76)*(1-t*.59);
          const f=choose(434,2476);
          mode(t,f,w*.391,.024,.0017);
          mode(t+.002,1.817*f,w*.281,.017,.001);
          rub(t,.091,516,3942,w*.759,.003,.71);
        }
        rub(.019,1.29,241,1782,.198,.069,.913,2.92);
        yield;
        grains(.073,.92,104,972,6993,.175,.039);
        break;
      case 'lapse':
        rub(.0,1.83,65,495,.413,.362,.639,1.57,-.46);
        yield;
        rub(.0,1.79,342,1375,.106,.279,.95,1.92,.62);
        for(let i=0;i<6;i++){
          yield;
          grains(.239+.249*i,.249,i<5?23:24,197,4976,.157-.012*i,.071);
        }
        break;
      case 'leaf':
        rub(.0,.883,753,5330,.27,.16,.77,2.74);
        grains(.099,.569,68,782,6731,.136,.033);
        break;
    }
    // Keep transient crest factors. Bound the strongest rolling 32 ms window
    // so the same fader can drive a long bell or a short impact.
    let peak=0,win=0,rms=0;
    const span=768;
    for(let i=0;i<out.length;i++){
      if(i&&!(i&16383))yield;
      const v=out[i]*Math.min(1,(out.length-1-i)/(RATE*.031));
      out[i]=v;peak=Math.max(peak,Math.abs(v));
      win+=v*v;
      if(i>=span)win-=out[i-span]*out[i-span];
      rms=Math.max(rms,win);
    }
    const scale=Math.min(.967/peak,.242/Math.sqrt(rms/span));
    if(!Number.isFinite(scale))throw Error('Empty habitat sample '+kind);
    for(let i=0;i<out.length;i++)out[i]*=scale;
    cache.set(key,buffer);
    return buffer;
  }
  return get;
}

// Direct path and reflected field. Crossfeed the reflections so even a
// close left-hand contact reaches the opposite wall of the court.
function acoustics(ctx,kind){
  const court=kind==='court', river=kind==='river';
  const rate=ctx.sampleRate,rand=seeded(2991);
  const createGain=(level,parent)=>{
    const g=ctx.createGain();g.gain.value=level;
    if(parent)g.connect(parent);
    return g;
  };
  const master=createGain(0,ctx.destination);
  const floor=ctx.createBiquadFilter();
  floor.type='highpass';floor.frequency.value=26;floor.Q.value=-2.8;
  const soft=ctx.createWaveShaper(),drive=createGain(.242,soft);
  soft.curve=Float32Array.from({length:4097},(_,i)=>.963*Math.tanh(4.32*(i/2048-1)));
  floor.connect(drive);soft.connect(master);
  const dry=createGain(1,floor),wind=createGain(0,floor);
  const impulse=ctx.createBuffer(2,Math.ceil((court?1.83:river?1.18:1.37)*rate),rate);
  for(let k=0;k<2;k++){
    const data=impulse.getChannelData(k);
    const times=court?[.024,.036,.051,.076,.127,.162,.187,.279,.416]:
      river?[.043,.077,.098,.133,.211,.28,.398]:[.052,.083,.142,.225,.271,.33,.484];
    let slow=0,tail=0,bass=0,power=0;
    const decay=court?.303:river?.179:.229;
    const edge=court?.031:river?.059:.085;
    const a=1-Math.exp(-TAU*(court?5930:river?3720:4510)/rate);
    const b=1-Math.exp(-TAU*1640/rate);
    const hp=1-Math.exp(-TAU*165/rate);
    for(let i=Math.floor(rate*edge);i<data.length;i++){
      const t=i/rate;
      tail+=a*(rand()*2-1-tail);
      slow+=b*(tail-slow);
      bass+=hp*(slow-bass);
      const q=blend(tail,slow,ease(edge,edge+.32,t))-.98*bass;
      const d=q*Math.exp(-(t-edge)/decay)*ease(edge,edge+.031,t);
      data[i]=d;power+=d*d;
    }
    const trim=(court?.73:.61)/Math.sqrt(power);
    for(let i=0;i<data.length;i++)data[i]*=trim;
    for(let i=0;i<times.length;i++){
      const lag=times[i]+.0043*k*((i&1)?1:-1)+rand()*.0018;
      const j=Math.floor(rate*lag),level=.51*Math.exp(-.276*i)*(rand()<.43?-1:1);
      data[j]+=level*.58;data[j+1]+=level*.32;data[j+2]+=level*.1;
    }
  }
  const reflected=ctx.createConvolver();
  reflected.normalize=false;reflected.buffer=impulse;reflected.connect(floor);
  const send=createGain(court?.337:river?.18:.171,reflected);
  send.channelCount=1;send.channelCountMode='explicit';
  const ambience=createGain(1,wind);
  const rush=createGain(0,wind);
  const noise=ctx.createBuffer(1,RATE*5,RATE);
  const tape=noise.getChannelData(0);
  for(let i=0;i<tape.length;i++)tape[i]=2*rand()-1;
  const directional=[];
  const at=ctx.currentTime;
  function air(bearing,lo,hi,w,amp,frequency,modulation,bus=ambience){
    const source=ctx.createBufferSource(),pan=stereo(ctx,Math.sin(bearing)*.68);
    const hp=ctx.createBiquadFilter(),lp=ctx.createBiquadFilter();
    source.buffer=noise;source.loop=true;source.playbackRate.value=w;
    hp.type='highpass';hp.frequency.value=lo;hp.Q.value=-3.2;
    lp.type='lowpass';lp.frequency.value=hi;lp.Q.value=-1.7;
    const f=createGain(amp,pan);
    source.connect(hp);hp.connect(lp);lp.connect(f);
    pan.connect(bus);source.start(at,rand()*4.8);
    for(let j=0;j<2;j++){
      const lfo=ctx.createOscillator();
      lfo.frequency.value=frequency*(j===0?1:2.271);
      lfo.connect(createGain(amp*modulation*(j===0?.655:.345),f.gain));
      lfo.start(at);
    }
    directional.push({pan:pan.pan,x:Math.sin(bearing),z:Math.cos(bearing)});
  }
  if(court){
    air(-1.07,48,217,.68,.084,.091,.64);
    air(1.49,94,356,.78,.056,.113,.69);
    air(-2.67,313,914,.94,.021,.071,.85);
    air(2.06,1974,4720,.86,.0044,.193,.79);
  }else if(river){
    air(-1.66,89,391,.68,.067,.071,.34);
    air(1.61,136,645,.73,.057,.079,.47);
    air(.51,650,3140,.92,.0191,.109,.31);
    air(-.97,2047,5891,.88,.0093,.119,.48);
    air(2.46,1358,1670,.91,.0076,.214,.87);
  }else{
    air(-1.31,77,333,.79,.083,.096,.81);
    air(1.81,134,493,.73,.057,.059,.68);
    air(.68,441,1164,.95,.022,.158,.67);
    air(-1.84,1510,4314,.92,.0069,.127,.87);
  }
  air(-.73,104,651,.94,.089,.267,.64,rush);
  air(.71,713,2637,.93,.039,.382,.47,rush);
  wind.gain.setValueAtTime(0,at);
  wind.gain.linearRampToValueAtTime(.646,at+1.57);
  return {master:master.gain,dry,send,rush:rush.gain,bed:ambience.gain,directional};
}
function stereo(ctx,pan){
  const s=ctx.createStereoPanner?ctx.createStereoPanner():ctx.createGain();
  if(s.pan)s.pan.value=clamp(pan,-1,1);
  return s;
}
function fade(param,time,to,duration){
  if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(time);
  else{
    const v=param.value;
    param.cancelScheduledValues(time);
    param.setValueAtTime(v,time);
  }
  param.setTargetAtTime(to,time,duration*.18);
  param.setValueAtTime(to,time+duration);
}

export function makeHabitat(actorId='Altai'){
  const cat=actorId==='Altai',dino=actorId==='Caldera',wolf=actorId==='Votive',bell=actorId==='Widow';
  const kind=cat?'alpine':dino?'river':'court';
  const lens=cat?2.52:dino?9.91:wolf?8.91:13.7;
  const rand=seeded(cat?77129:dino?7441:wolf?17339:43395);
  const choose=(a,b)=>blend(a,b,rand());
  const last=Object.create(null),live=new Set();
  let ctx,mix,get,disposed=false,enabled=false,volumeLevel=.8;
  let motion=0,breath=0,scatter=0,stealth=false,active='',lift=false;
  let side=-1,contactAt=-1,contactCount=0,frame=-1,warmed=0;
  let rightX=1,rightZ=0,centerX=0,centerZ=0,spread=1,distance=lens;
  let mouth=0,near=1,away=0,tilt=0,drift=0;
  const footsteps=bell?['iron','catch','hinge','chain']:dino?['steppe','silt','spray','claw']:
    wolf?['paw','claw','chain']:['soft','sleet','shale','flurry'];
  const priority=bell?['knell','coil']:dino?['bellow','rasp']:wolf?['howl','snarl']:['coat'];
  const distant=wolf?['wave','shards','quarry','rumble','sweep','fang','sniff','cloak']:
    dino?['spray','leaf','rumble','fang','cloak']:bell?['peck','quarry','shards','sweep','cloak']:['cloak','sniff','rumble'];
  const warm=[...footsteps.map(k=>[k,0]),...priority.map(k=>[k,0]),
    ...footsteps.flatMap(k=>[[k,1],[k,2]]),['draw',0],['blow',0],
    ['whisk',0],['whump',0],...distant.map(k=>[k,0]),
    ...(cat?[['coat',1]]:wolf?[['wave',1]]:[]),['lapse',0]];
  const playing=()=>enabled&&!disposed&&volumeLevel>0&&!!mix&&ctx.state!=='closed';
  function sync(){
    if(mix)fade(mix.master,ctx.currentTime,enabled?volumeLevel:0,.033);
  }
  async function unlock(){
    if(disposed)return false;
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    const gesture=globalThis.navigator?.userActivation;
    if(!Audio||(!ctx&&gesture&&!gesture.isActive&&!gesture.hasBeenActive))return false;
    try{
      if(!ctx)ctx=new Audio({latencyHint:'interactive'});
      const running=ctx.state==='running'?null:ctx.resume();
      if(!mix){
        get=makeBank(ctx);mix=acoustics(ctx,kind);
        breath=ctx.currentTime+choose(2.2,3.7);
        scatter=ctx.currentTime+choose(4.7,7.1);
        sync();
      }
      if(running)await running;
      return !disposed&&ctx.state==='running';
    }catch{return false;}
  }
  function release(all=false){
    if(!ctx)return;
    const at=ctx.currentTime;
    for(const v of live)if(!v.fading&&(all||v.action)){
      v.fading=true;
      fade(v.amp.gain,at,0,all?.063:.092);
      v.src.stop(at+.102);v.expiry=Math.min(v.expiry,at+.102);
    }
  }
  function toggle(on=!enabled){
    if(enabled===!!on)return enabled;
    enabled=!!on;
    if(!enabled){release(true);active='';lift=false;}
    sync();
    return enabled;
  }
  function volume(value){
    volumeLevel=unit(value,volumeLevel);
    sync();
    return volumeLevel;
  }
  function permit(key,gap){
    if(!playing())return false;
    const now=ctx.currentTime;
    if(now-(last[key]??-100)<gap)return false;
    last[key]=now;
    return true;
  }
  // pan may be a number (contact), 'head' (mouth), or a sweep [from,to].
  // For sweeping limbs, the two bearings are measured in the actor frame.
  function voice(name,after,level,rate=1,pan=0,wet=1,variant=0,held=false){
    if(!playing()||live.size>=96)return;
    const clip=get(name,variant);
    const src=ctx.createBufferSource(),amp=ctx.createGain();
    src.buffer=clip;src.playbackRate.value=rate;
    const at=ctx.currentTime+Math.max(0,after);
    const head=pan==='head',curve=Array.isArray(pan);
    const value=head?mouth:curve?pan[0]*spread:pan;
    const position=stereo(ctx,value);
    if(curve&&position.pan){
      position.pan.setValueAtTime(clamp(value,-1,1),at);
      position.pan.linearRampToValueAtTime(clamp(pan[1]*spread,-1,1),at+clip.duration*.89/rate);
    }
    const loudness=level*near*(cat?1.412:1)*(head?1-.16*away:1);
    amp.gain.value=loudness;
    src.connect(amp);amp.connect(position);position.connect(mix.dry);
    if(wet>0){
      const feed=ctx.createGain();
      feed.gain.value=wet*(1+Math.max(0,1-near));
      amp.connect(feed);feed.connect(mix.send);
    }
    const v={src,amp,head,position,action:held,fading:false,expiry:at+clip.duration/rate};
    live.add(v);
    src.onended=()=>live.delete(v);
    src.start(at);
  }
  // The orbit camera determines screen right, direction of travel and apparent
  // distance. The river and wind stay in the world as the camera rotates.
  function listen(camera,driver){
    if(!playing()||!camera?.position||!driver?.pos)return;
    const p=driver.pos,eye=camera.position,e=camera.matrixWorld?.elements;
    const f=driver.forward;
    const dx=eye.x-p.x,dz=eye.z-p.z;
    centerX=p.x;centerZ=p.z;
    distance=Math.max(.2,Math.hypot(dx,dz,eye.y));
    rightX=e?.[0]??dz/distance;rightZ=e?.[2]??-dx/distance;
    const fx=f?.x??Math.sin(driver.yaw||0),fz=f?.z??Math.cos(driver.yaw||0);
    const profile=fx*rightX+fz*rightZ;
    spread=rightX*fz-rightZ*fx;
    near=clamp((lens/distance)**.63,.46,1.16);
    away=clamp(.5-.5*(fx*dx+fz*dz)/distance);
    mouth=clamp(profile*(cat?.457:dino?.52:wolf?.462:.286)*lens/distance,-.71,.71);
    tilt=(rightX*.873+rightZ*.486)*.75;
    if(ctx.currentTime-frame>=.038){
      frame=ctx.currentTime;
      for(const s of mix.directional)if(s.pan)
        s.pan.setTargetAtTime(.726*(s.x*rightX+s.z*rightZ),frame,.11);
      for(const v of live)if(v.head&&v.position.pan&&!v.fading)
        v.position.pan.setTargetAtTime(mouth,frame,.046);
    }
  }
  const varied=()=>rand()*3|0;
  function contact(power,pan,rear,substrate){
    if(!playing()||lift||ctx.currentTime-(last.land??-1)<.148)return;
    const now=ctx.currentTime;
    if(now-contactAt>.041){contactCount=0;contactAt=now;}
    if(contactCount>=(bell?3:2))return;
    const offset=contactCount++*.0083;
    const force=unit(power,.52);
    const loading=(active==='jump'||active==='bound')&&now-(last.land??-1)>.62;
    const weight=choose(.89,1.07)*(.165+force*.835)*(rear?.86:1)*(loading?.437:1)*
      (stealth&&force<.52?.674:1)/(1+(contactCount-1)*.374);
    const speed=choose(.924,1.097)*(rear?1.064:.976);
    const tap=(name,gain,t=0,r=1,wet=1)=>voice(name,offset+t,gain*weight,speed*r,pan,wet,varied());
    if(cat){
      tap('soft',.236);
      tap(substrate>.43?'sleet':'shale',.082+substrate*.061,.019,choose(.739,1.18),.69);
      if(!rear&&force>.6)tap('flurry',.049,.059,.93,.7);
    }else if(dino){
      tap('steppe',.592,0,.928,1.35);
      tap('silt',.256,.033,1.068,.83);
      tap('claw',.127*(1-.73*substrate),.032,.653,.824);
      if(substrate>.1)tap('spray',.143+.268*substrate,.014,1.003,1.117);
    }else if(wolf){
      tap('paw',.397);
      tap('claw',.142,.019,.827,.84);
      if(!rear&&rand()<.371)tap('chain',.047,.061,.724,.9);
    }else{
      tap('iron',.326,0,.86);
      tap('catch',.128,.037,1.12,.83);
      if(!rear&&rand()<.66)tap('hinge',.109,.098,1.299,.77);
    }
  }
  // FootPlants and Tripods both send footstep followed by a legacy step.
  // Consume the first event to preserve rear contacts and avoid double hits.
  function footstep(point,direction,pressure,rear){
    if(!playing()||!point)return;
    last.contact=ctx.currentTime;
    const pan=clamp(1.63*((point.x-centerX)*rightX+(point.z-centerZ)*rightZ)/distance,-.69,.69);
    contact(pressure,pan,rear,cat||dino?ground(point.x,point.z,dino):0);
  }
  function step(speed,foot){
    if(!playing()||ctx.currentTime-(last.contact??-1)<.026)return;
    side=/^(-1|0|left|l|false)$/i.test(foot)?-1:/^(1|right|r|true)$/i.test(foot)?1:-side;
    contact(speed,.161*side*spread,false,cat?.644:dino?.254:0);
  }

  function push(){
    if(!permit('launch',.154))return;
    const rate=cat?1.31:dino?.773:wolf?.902:.78;
    voice(cat?'soft':dino?'steppe':bell?'iron':'paw',0,cat?.26:.478,rate,-.13);
    voice(cat?'sleet':dino?'silt':bell?'catch':'claw',.018,cat?.161:.243,rate,.19,.94,varied());
    voice('whisk',0,cat?.173:.221,rate*.587,[-.1,.16],1.13);
    if(bell)voice('chain',.073,.114,.697,.08,1.15);
    else voice('blow',.004,cat?.113:.171,rate*1.19,'head',1.06);
  }
  function land(power=1){
    if(!permit('land',.09))return;
    lift=false;
    const f=unit(power,1);
    if(bell&&active==='toll'&&f<.89){
      voice('iron',0,.414,.89,-.394);
      voice('catch',.024,.294,1.06,.327);
      return;
    }
    const raw=cat?'soft':dino?'steppe':bell?'iron':'paw';
    const scale=cat?1.15:dino?.85:wolf?.961:.914;
    voice(raw,0,(cat?.368:.558)*f,scale,-.193,1.3,1);
    voice(raw,.044,(cat?.266:.312)*f,1.07*scale,.207,.89,2);
    voice('whump',.006,(cat?.131:dino?.68:.461)*f,cat?1.35:dino?.806:.911,.0,1.36);
    if(cat||dino){
      const amount=ground(centerX,centerZ,dino);
      voice(dino?'silt':amount>.4?'sleet':'shale',.027,(cat?.213:.302)*f,.91,-.102);
      if(dino&&amount>.1)voice('spray',.041,.431*f,.914,.19,1.28);
    }else{
      voice('quarry',.012,.349*f,.914,-.068,1.14);
      voice('chain',.097,(bell?.234:.139)*f,.823,.26);
      if(bell){
        voice('hinge',.083,.269*f,1.08,-.13);
        voice('catch',.349,.149*f,.917,.108);
      }
    }
  }
  function clang(){
    if(!permit('chime',1.31))return;
    // First claw and full clapper are separate events in the Toll solve.
    last.land=ctx.currentTime;
    voice('knell',0,1.026,.973,0,1.871);
    voice('whump',.002,.496,.931,.021,1.32);
    voice('peck',.022,.267,.783,.22);
    voice('quarry',.021,.294,.919,-.256);
    voice('chain',.126,.141,.692,.233,1,2);
    voice('shards',.277,.071,.677,-.319,1.22);
    voice('hinge',.418,.103,.818,.29,1.25);
  }
  function strike(name,p=1){
    if(!permit('strike',.144))return;
    if(name==='crescent'){
      last.land=ctx.currentTime;
      voice('whump',0,.827,.787,-.049,1.47);
      voice('quarry',.002,.524,.916,-.217,1.23);
      voice('paw',.013,.388,.796,.144,1.24);
      voice('wave',.034,.57,1.04,[-.16,.67],1.43);
      voice('wave',.081,.359,.927,[.16,-.69],1.25,1);
      voice('shards',.086,.19,.843,-.374,1.54);
      voice('rumble',.209,.361,.641,.038,1.77);
      return;
    }
    if(bell){
      voice('peck',0,.531*p,.85,'head',1.31);
      voice('catch',.027,.274*p,1.03,'head');
      voice('chain',.108,.113*p,.927,-.177,.91,1);
      voice('hinge',.224,.119*p,1.151,.223);
    }else if(cat){
      // An unopposed swipe ends in a quick reversal of the paw and coat.
      voice('flurry',.002,.149*p,.894,[-.38,.39],.894);
      voice('whisk',.029,.148*p,1.357,[.3,-.327]);
      voice('soft',.132,.137*p,1.224,-.163);
    }else{
      voice('fang',.0,.627*p,dino?.713:.953,'head',1.21);
      voice('paw',.006,.312*p,dino?.761:.92,mouth*.74,.93,1);
      voice('blow',.082,.207*p,dino?.796:1.216,'head');
      if(wolf)voice('chain',.148,.063,.721,-.23);
    }
  }

  // Pre-contact cues follow the fitted clips. Strikes, release and landings
  // are triggered by the solver, never inferred from elapsed wall time.
  function begin(name){
    const held=(k,t,g,r=1,p=0,w=1,v=0)=>voice(k,t,g,r,p,w,v,true);
    if(name==='bound'||name==='jump'){
      held(bell?'coil':'cloak',0,bell?.191:.132,bell?2.11:cat?1.63:.971,.091);
      if(bell)held('catch',.141,.16,.936,-.192);
      else held('draw',.023,.118,cat?1.79:dino?1.19:1.257,'head');
    }else if(name==='swipe'){
      held('sniff',.084,.119,1.23,'head');
      held('cloak',.254,.129,1.59,[-.23,.17]);
      held('whisk',.541,.31,.758,[.37,-.49]);
    }else if(name==='bite'){
      const impact=dino?1.141:.792;
      held('draw',.024,.134,dino?1.098:1.377,'head');
      held(dino?'rasp':'snarl',impact-.484,dino?.362:.383,1.276,'head',1.094);
      held('whisk',impact-.153,.29,.774,[-.04,.18]);
    }else if(name==='strike'){
      held('hinge',.05,.178,1.894,.119);
      held('coil',.101,.113,2.208,.16);
      held('whisk',.276,.318,.87,[.19,-.143]);
    }else if(name==='shake'){
      held('coat',0,.234,1,'head',.873);
      held('coat',0,.152,1,-.092,.73,1);
      held('sleet',.641,.071,.681,-.28,.679);
      held('sniff',1.431,.079,1.049,'head',1.06);
    }else if(name==='roar'){
      held('draw',.361,.253,.739,'head',1.34);
      held('rasp',.876,.203,.889,'head',1.09);
      held('bellow',1.073,.728,choose(.982,1.019),'head',1.753);
      held('rumble',1.22,.267,.724,-.016,1.47);
      held('blow',2.647,.198,.747,'head',1.09);
    }else if(name==='howl'){
      held('cloak',.072,.153,.887,-.17);
      held('draw',.679,.242,1.033,'head');
      held('snarl',1.031,.231,1.283,'head',1.13);
      held('howl',1.207,.386,choose(.978,1.015),'head',1.719);
      held('blow',2.529,.146,1.038,'head');
      held('chain',2.973,.069,.737,.184);
    }else if(name==='toll'){
      held('hinge',.227,.186,.791,'head');
      held('chain',.838,.092,.846,.2);
      held('cloak',1.26,.129,.707,-.24);
      held('coil',1.813,.198,.731,.216);
      held('catch',2.492,.258,.697,-.235);
      held('hinge',2.751,.224,.673,.178);
      held('chain',3.172,.094,.667,-.112,1,2);
      held('coil',3.509,.174,.976,.11);
      held('sweep',3.714,.368,.778,[.38,-.19]);
      held('catch',5.27,.157,.779,.25);
      held('hinge',5.78,.144,.71,-.27);
      held('chain',6.143,.082,.931,.148,1,1);
      held('catch',6.786,.13,.791,-.13);
    }else if(name==='crescent'){
      held('sniff',.416,.132,.867,'head');
      held('cloak',.964,.143,.717,-.23);
      held('draw',1.623,.214,.698,'head');
      held('chain',2.104,.125,.68,.218);
      held('cloak',2.536,.221,.674,[-.19,.337]);
      held('snarl',2.82,.314,.536,'head',1.46);
      held('sweep',3.33,.291,.557,[.21,-.314],1.41);
      held('whisk',3.963,.459,.495,[.473,-.341],1.11);
      held('blow',4.956,.19,.77,'head');
      held('cloak',5.273,.173,.7,-.216);
      held('chain',5.691,.094,.823,.143);
    }
  }

  function action(name,event){
    const id=String(name).toLowerCase();
    if(id==='stalk'||id==='prowl'||id==='crawl'){
      stealth=event==='start';
      if(permit('quiet',.483))voice(bell?'catch':'cloak',0,.123,bell?.803:1.19,.09);
      return;
    }
    if(!playing())return;
    if(event==='start'){
      if(!permit('start',.092))return;
      release();active=id;lift=false;
      begin(id);
    }else if(event==='end'){
      if(active===id){release();active='';lift=false;breath=ctx.currentTime+choose(.61,1.81);}
    }else if(event==='launch'){
      lift=true;push();
    }else if(event==='land'){
      lift=false;land(1);
    }else if(event==='strike'){
      strike(id);
    }else if(event==='chime'&&bell){
      clang();
    }
  }
  function swing(kind,pressure){
    if(!playing()||ctx.currentTime-(last.chime??-1)<.12)return;
    strike(active||String(kind).toLowerCase(),unit(pressure,.84));
  }
  function hit(kind,power){
    if(!playing()||ctx.currentTime-(last.chime??-1)<.12)return;
    strike(active||String(kind).toLowerCase(),unit(power,.851));
  }
  function cue(name){
    if(name==='reset'||name==='restart'){
      active='';stealth=false;lift=false;motion=0;
      release(true);
    }
    if(!permit('cue',.197))return;
    if(name==='start'||name==='reset'||name==='restart')
      voice(bell?'hinge':cat?'sniff':'blow',.067,.074,bell?.79:cat?1.087:.836,'head',.77);
  }
  function update(dt,speed){
    if(!playing())return;
    const now=ctx.currentTime;
    for(const v of live)if(v.expiry<=now)live.delete(v);
    if(warmed<warm.length){
      const until=performance.now()+1.46;
      for(let chunk=0;chunk<3&&warmed<warm.length;chunk++){
        if(get.prepare(...warm[warmed]))warmed++;
        if(performance.now()>=until)break;
      }
    }
    motion+=(unit(speed)-motion)*(1-Math.exp(-unit(dt,.016)*5.2));
    if(now-(last.wind??-1)>.048){
      last.wind=now;
      mix.rush.setTargetAtTime(Math.pow(motion,1.48)*(lift?.89:.714),now,.104);
      const loud=active==='roar'||active==='howl'||active==='toll'||active==='crescent';
      mix.bed.setTargetAtTime(loud?.697:1,now,.239);
    }
    if(now>breath&&!active){
      const pace=stealth?motion*.69:motion;
      if(bell){
        const gain=.076+.053*pace;
        voice(rand()<.42?'hinge':'chain',.013,gain,choose(.691,.847),choose(-.37,.37),1.033,varied());
        breath=now+choose(3.9,6.8)/(1+pace*1.76);
      }else{
        const speed=(cat?1.16:dino?.728:.857)*choose(.928,1.061)*(1+.391*pace);
        const strength=(cat?.058:dino?.119:.096)*(.831+pace*.601);
        voice('draw',0,strength*.617,speed*1.072,'head',.91);
        voice('blow',.536/speed,strength,speed,'head',1.08);
        breath=now+choose(3.37,4.89)/(speed*(1+pace*.993));
      }
    }
    if(now>scatter){
      drift++;
      const side=drift%2?-tilt:tilt;
      if(cat){
        voice('lapse',0,.071,choose(.71,1.074),side,1.67);
        if(drift%3===2)voice('rumble',.391,.061,.711,side*.78,1.9);
      }else if(dino){
        voice('leaf',0,.059,choose(.731,1.076),side,.94,varied());
        voice('spray',.317,.067,choose(.739,.933),side*-.718,1.313);
      }else{
        voice('cloak',0,.109,choose(.497,.816),side,.928);
        if(drift%3===1)voice('lapse',.072,.054,.819,-side*.741,1.671);
      }
      scatter=now+choose(4.7,9.8);
    }
  }
  function dispose(){
    if(disposed)return;
    disposed=true;enabled=false;
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});
    live.clear();ctx=mix=get=null;
  }
  return {unlock,toggle,volume,step,swing,hit,dash:push,cue,update,dispose,
    listen,footstep,action,land};
}
