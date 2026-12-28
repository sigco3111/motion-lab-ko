/**
 * The Ossuary • Meridian
 *
 * Original Web Audio score for a long two-handed blade and fluted armour.
 * No recordings, soundfonts, network requests, timers or external dependencies.
 * Source-frame cues use 24 Hz, the rigid sword's own centre of grip, and metres.
 */
const TAU=2*Math.PI
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
const finite=(x,f=0)=>Number.isFinite(x)?x:f
const unit=(x,f=0)=>clamp(finite(x,f))
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.z)
const point=p=>({x:p.x,y:finite(p.y),z:p.z})
const distance=(a,b)=>Math.hypot(a.x-b.x,finite(a.y)-finite(b.y),a.z-b.z)
function random(seed) {
  let n=seed|0
  return ()=>((n=Math.imul(n,1664525)+1013904223|0)>>>0)/4294967296
}

// Modes are deliberately inharmonic. Large articulated plates close against
// leather stops, while suspended rings are free to answer several times.
const shell=[
  [228,.17,.061],[373,.175,.087],[605,.156,.079],[861,.11,.042],[1157,.101,.042],
  [1431,.113,.047],[2120,.074,.032],[2835,.053,.03],[3457,.039,.021],[4592,.041,.024]
]
const gold=[
  [585,.089,.078],[930,.108,.094],[1106,.132,.116],[1597,.113,.104],
  [2421,.127,.098],[2433,.075,.106],[3296,.069,.049],[5151,.048,.039]
]
const steel=[
  [267,.106,.171],[478,.113,.206],[832,.14,.252],[838.1,.097,.242],
  [1334,.123,.199],[1726,.086,.197],[2224,.068,.154],[3049,.079,.148],
  [3892,.052,.106],[5245,.039,.086],[7011,.028,.069]
]
const clasp=[
  [700,.061,.035],[1128,.09,.023],[1637,.109,.034],[2239,.112,.032],
  [3290,.089,.031],[4337,.073,.021],[5911,.049,.016]
]
const floor=[
  [92,.224,.089],[165,.17,.069],[257,.102,.058],[417,.085,.042],
  [592,.064,.034],[936,.048,.026],[1541,.046,.02],[2848,.026,.015]
]

// A small, lazy bank. Modes and exponential envelopes are advanced by recurrence
// so even the first occurrence of a material needs no per-sample trig functions.
function instruments(ctx) {
  const rate=32000,cache=new Map()
  function get(key) {
    if(cache.has(key))return cache.get(key)
    const length=({steel:1.68,guard:.97,body:.93,edge:.72,draw:.96,clash:1.61,
      scrape:.573,inhale:.915,breath:.742,boot:.728,mail:.604,iron:.71,
      fracture:1.48,gravel:1.18,withdraw:.767,sing:2.35,coil:1.18})[key]||.497
    const b=ctx.createBuffer(1,Math.round(length*rate),rate)
    const out=b.getChannelData(0)
    let id=10615669
    for(const k of key)id=Math.imul(id^k.charCodeAt(0),16777619)
    const rand=random(id)
    const choose=(a,b)=>a+(b-a)*rand()
    const omega=TAU/rate
    function mode(f,amp,decay,after=0,attack=.00086) {
      const start=Math.floor(after*rate),end=Math.min(out.length,start+Math.ceil(rate*decay*6.51))
      const pole=Math.exp(-1/(decay*rate)),a=2*Math.cos(f*omega)*pole,q=pole*pole
      let prev=-Math.sin(omega*f)*amp/pole,v=0,rise=0
      const step=1/(attack*rate)
      for(let i=start;i<end;i++) {
        out[i]+=v*rise
        const z=a*v-q*prev
        prev=v;v=z;rise=Math.min(1,rise+step)
      }
    }
    function ring(modes,r,g,after=0,d=1,jitter=.004,attack=.00086) {
      for(const [f,w,q] of modes){
        const freq=f*r*choose(1-jitter,1+jitter)
        mode(freq,w*g*choose(.79,1.16),q*d,after+choose(0,.00107),attack)
      }
    }
    function bend(high,low,dip,level,decay,after=0,attack=.001) {
      const start=Math.floor(after*rate),end=Math.min(out.length,start+Math.ceil(rate*decay*6.25))
      const fall=Math.exp(-1/(dip*rate)),damp=Math.exp(-1/(decay*rate))
      const a=low*omega,step=1/(rate*attack)
      let drift=omega*(high-low),p=0,rise=0
      for(let i=start;i<end;i++){
        out[i]+=level*Math.sin(p)*rise
        p+=a+drift;drift*=fall;level*=damp;rise=Math.min(1,rise+step)
      }
    }
    function grit(lo,hi,level,decay,after=0,attack=.001,rough=.23) {
      const start=Math.floor(after*rate),end=Math.min(out.length,start+Math.ceil(rate*decay*6.21))
      const upper=1-Math.exp(-hi*omega),lower=1-Math.exp(-lo*omega),step=1/(attack*rate)
      const damp=Math.exp(-1/(decay*rate))
      let n=0,h=0,rise=0,texture=1
      level*=Math.sqrt(3*(2-upper)/upper)
      for(let i=start;i<end;i++){
        n+=upper*(rand()*2-1-n)
        h+=lower*(n-h)
        if(!(i&63))texture=1+rough*(2*rand()-1)
        out[i]+=(n-h)*level*rise*texture
        level*=damp;rise=Math.min(1,rise+step)
      }
    }
    function rings(after,n,span,gain) {
      for(let i=0;i<n;i++){
        const p=rand()**1.37,t=after+p*span,r=choose(.835,1.71)
        const a=gain*(1-.66*p)*choose(.46,1.12)
        const f=r*choose(1625,2750)
        mode(f,.106*a,.031/r,t,.00039)
        mode(f*1.419,.061*a,.026/r,t+.00047,.00029)
        mode(f*1.846,.044*a,.018/r,t+.00062,.00049)
        grit(2529,8733,.067*a,.0055,t,.00032,.23)
      }
    }
    switch(key) {
      case 'steel':
        ring(steel,1,1,.001,1.22,.00074,.002)
        ring(gold,.87,.44,.013,.96)
        bend(1341,875,.056,.089,.057,.001)
        grit(2322,9422,.053,.021,.002,.004)
        break
      case 'guard':
        ring(gold,1,1);ring(shell,1.115,.38,.004,.72)
        grit(791,5708,.093,.016,.001,.0006)
        rings(.03,5,.081,.55)
        break
      case 'body':
        bend(179,51,.024,.395,.106,.001,.005)
        bend(218,87,.019,.16,.083,.009,.004)
        mode(103,.177,.113,.007,.005);mode(183,.107,.089,.004,.008)
        grit(55,315,.132,.109,.002,.009,.19);grit(110,824,.069,.044,.001,.004)
        break
      case 'edge':
        bend(1392,762,.054,.097,.068,.001,.015)
        bend(2789,1788,.059,.041,.061,.003,.019)
        ring(steel,1.023,.418,.017,.51,.0011,.011)
        grit(1741,9170,.079,.027,.003,.012,.47)
        break
      case 'draw':
        grit(362,2912,.091,.149,.002,.071,.59);grit(1158,7871,.077,.131,.011,.057,.57)
        bend(1117,553,.137,.067,.14,.032,.073)
        bend(2115,1273,.123,.054,.134,.029,.08)
        ring(gold,.823,.54,.072,.77,.004,.022);rings(.123,18,.189,.33)
        break
      case 'clash':
        ring(steel,.959,1.153,.003,1.09,.00067)
        ring(steel,1.211,.682,.007,.879,.0021)
        ring(gold,1.072,.641,.013,.83)
        bend(718,202,.006,.216,.027,.001,.00052)
        grit(192,1574,.251,.019,.001,.0005);grit(1658,10975,.216,.017,.001,.00034)
        rings(.013,12,.145,.66)
        break
      case 'fracture':
        // A narrow fracture front, compression of the slab, and a delayed
        // low-frequency response from the cavity under the broken paving.
        bend(551,122,.0057,.281,.021,0,.00037)
        bend(214,47,.014,.509,.138,.005,.0031)
        bend(89,42,.056,.251,.181,.017,.008)
        ring(floor,.752,.997,.002,1.27,.015)
        ring(floor,1.872,.598,.007,.858,.027)
        grit(82,716,.263,.061,.001,.00049,.37)
        grit(1327,8229,.227,.017,.002,.0004,.63)
        grit(36,139,.27,.189,.012,.016,.37)
        grit(99,422,.127,.158,.059,.037,.42)
        for(let i=0;i<21;i++){
          const dt=.001+rand()**1.66*.245
          const g=choose(.041,.181)*(1-dt*2)
          grit(162,1088,g,.018,dt,.00054,.47)
          grit(876,6610,g*.64,.009,dt,.00031,.67)
          mode(choose(219,911),g,.021,dt,.00041)
        }
        break
      case 'gravel':
        // Stone grains bounce faster and more softly on each return.
        for(let i=0;i<29;i++){
          const f=choose(461,2650),g=choose(.048,.162)
          let span=choose(.067,.239),dt=rand()**1.58*.468,level=g
          for(let j=0;j<3;j++){
            const k=f*choose(.961,1.05)
            mode(k,level,.011,dt,.00041)
            mode(k*1.61,level*.47,.008,dt+.00048,.00043)
            grit(373,3518,level*.81,.0056,dt,.00033,.39)
            grit(1955,9798,level*.53,.0041,dt,.00024,.57)
            dt+=span;span*=.48;level*=.581
          }
        }
        grit(124,740,.104,.14,.013,.027,.76)
        break
      case 'withdraw':
        grit(194,961,.156,.113,.003,.037,.73)
        grit(770,4682,.128,.098,.009,.046,.64)
        grit(1522,10188,.084,.069,.024,.044,.77)
        bend(601,1584,.082,.113,.114,.002,.043)
        bend(1324,2175,.051,.065,.089,.008,.054)
        ring(steel,1.18,.47,.073,.581,.003,.011)
        for(let i=0;i<35;i++){
          const dt=.006+rand()**.81*.143
          const f=choose(361,905)*(1+dt*3.9)
          mode(f,.069,.012,dt,.00067)
          grit(681,4793,.081,.007,dt,.00049,.77)
        }
        break
      case 'sing':
        // Two close bending modes leave a slowly beating tail at extension.
        mode(291.7,.124,.416,0,.009)
        mode(583.4,.151,.539,.008,.016)
        mode(585.8,.132,.438,.014,.027)
        mode(873.6,.103,.527,.009,.018)
        mode(1182,.086,.369,.017,.011)
        mode(1464.2,.073,.397,.008,.024)
        mode(1469.1,.063,.338,.016,.023)
        mode(2139,.074,.186,.008,.007)
        mode(3304,.057,.14,.009,.021)
        ring(gold,.99,.428,0,.723,.003,.004)
        grit(1441,8621,.056,.064,.017,.022,.51)
        break
      case 'coil':
        mode(72,.093,.181,.007,.009)
        mode(119,.088,.137,.013,.015)
        bend(138,307,.112,.064,.107,.004,.029)
        bend(248,611,.068,.042,.158,.024,.044)
        grit(79,346,.112,.144,.016,.047,.61)
        grit(267,1207,.098,.082,.012,.026,.59)
        ring(shell,.84,.455,.053,.93,.01,.0069)
        rings(.082,16,.224,.39)
        break
      case 'plate':
        ring(shell,.85,.887);ring(shell,1.273,.364,.017,.602)
        grit(116,1011,.111,.023,.001);grit(1050,6970,.107,.014,.004,.001,.62)
        bend(411,158,.011,.17,.039,.002)
        break
      case 'iron':
        ring(shell,.967,.759)
        ring(shell,1.061,.561,.019,.81);ring(clasp,.934,.55,.049)
        grit(301,1211,.106,.026,.002);grit(1830,7088,.079,.019,.014,.003,.46)
        rings(.023,9,.162,.465)
        break
      case 'mail':
        rings(0,17,.125,.52);rings(.109,13,.238,.377)
        grit(1867,7832,.041,.064,0,.017,.84)
        break
      case 'cuff':
        ring(clasp,1.039,.946);ring(clasp,1.151,.458,.018,.813)
        grit(477,3174,.074,.014);grit(1693,7937,.069,.014,.01,.001,.39)
        rings(.023,6,.097,.54)
        break
      case 'boot':
        bend(189,62,.013,.459,.063,.001);bend(413,135,.008,.138,.027,.006)
        ring(floor,1,.94,0,1.03);ring(shell,1.23,.326,.009,.61)
        grit(99,717,.176,.022);grit(687,3921,.084,.031,.001,.001,.41)
        grit(2031,8107,.046,.025,.003,.001,.69)
        break
      case 'toe':
        ring(floor,1.48,.68);ring(clasp,1.09,.507,.003,.74)
        bend(348,124,.009,.132,.029)
        grit(192,1441,.125,.021);grit(793,5923,.092,.03,.001,.004,.58)
        break
      case 'cleat':
        // The small steel toe cap seats against its rivets after the heel lands.
        mode(694,.109,.067,.001);mode(1148,.094,.073,.003)
        mode(1543,.116,.062,.005);mode(2309,.081,.038,.003)
        mode(3123,.072,.047,.002);mode(4022,.056,.049,.006)
        grit(414,3461,.166,.009,.001,.0004,.43)
        grit(2179,8478,.084,.007,.004,.0004,.6)
        ring(clasp,.684,.67,.044,.628)
        rings(.047,9,.129,.421)
        break
      case 'scrape':
        grit(128,1027,.104,.063,.002,.023,.69)
        grit(781,4690,.118,.066,.002,.021,.86)
        grit(2298,7909,.048,.068,.017,.032,.84)
        bend(1417,853,.063,.038,.067,.017,.018)
        for(let i=0;i<19;i++){
          const dt=rand()**1.58*.212
          grit(419,3191,.062,.006,dt,.00061,.59)
          mode(choose(747,1676),.054,.009,dt)
        }
        break
      case 'leather':
        bend(528,229,.061,.049,.046,.013,.014)
        grit(203,1048,.119,.048,0,.019,.75);grit(435,2704,.077,.047,.025,.017,.61)
        grit(331,1372,.093,.039,.088,.011,.76);grit(1713,6033,.035,.061,.027,.011,.81)
        break
      case 'cape':
        grit(138,718,.15,.071,0,.013,.58);grit(658,3368,.083,.051,.011,.009,.68)
        grit(1287,6280,.058,.037,.023,.013,.57)
        grit(236,1584,.119,.046,.049,.005,.67)
        grit(669,3185,.06,.042,.1,.017,.74)
        break
      case 'inhale':
        grit(76,368,.128,.201,0,.192,.26);grit(421,1470,.166,.176,.018,.158,.15)
        grit(1055,3902,.079,.147,.031,.163,.20)
        bend(236,311,.234,.044,.168,.019,.186)
        break
      case 'breath':
        grit(86,498,.117,.107,.002,.038,.37);grit(357,1415,.13,.097,.007,.035,.28)
        grit(884,4706,.073,.052,.002,.013,.36)
        bend(169,86,.073,.057,.096,.004,.024)
        bend(319,177,.064,.031,.097,.002,.028)
        break
      default:throw Error('Unknown Meridian voice '+key)
    }
    const fade=Math.floor(rate*.013)
    for(let j=0;j<fade;j++)out[out.length-j-1]*=j/fade
    cache.set(key,b)
    return b
  }
  return get
}


function gain(ctx,to,g=1) {
  const v=ctx.createGain()
  v.gain.value=g
  if(to)v.connect(to)
  return v
}
function filter(ctx,to,type,hz,q=-1.6) {
  const b=ctx.createBiquadFilter()
  b.type=type;b.frequency.value=hz;b.Q.value=q
  if(to)b.connect(to)
  return b
}
function stereo(ctx,to,pan=0) {
  const p=ctx.createStereoPanner?ctx.createStereoPanner():ctx.createGain()
  if(p.pan)p.pan.value=clamp(pan,-.98,.98)
  p.connect(to)
  return p
}

function room(ctx,destination) {
  const rate=ctx.sampleRate,rng=random(19186)
  const output=gain(ctx,destination,0),ceiling=ctx.createWaveShaper()
  ceiling.curve=Float32Array.from({length:4097},(_,i)=>.939*Math.tanh((i/2048-1)*3.75))
  ceiling.connect(output)
  const direct=filter(ctx,gain(ctx,ceiling,.433),'highpass',28)
  const impulse=ctx.createBuffer(2,Math.ceil(rate*2.27),rate)
  for(let c=0;c<2;c++){
    const x=impulse.getChannelData(c)
    let lo=0,mid=0,e=0
    // Dense tail after the first balcony returns. The open roof lets the
    // brightest part of the sound escape faster than the body of the note.
    for(let i=Math.round(rate*.063);i<x.length;i++){
      const t=i/rate
      mid+=(2*rng()-1-mid)*(.621-.181*t)
      lo+=.171*(mid-lo)
      const v=(.53*mid+.88*lo)*Math.min(1,(t-.063)*10)*Math.exp(-2.81*(t-.063))
      e+=v*v;x[i]=v
    }
    const a=.825/Math.sqrt(e)
    for(let i=0;i<x.length;i++)x[i]*=a
    for(const [arrival,level] of [[.011,.24],[.031,-.13],[.055,.18],[.093,.29],[.117,-.264],[.132,.172],[.176,-.145],[.237,.13],[.311,-.073]]){
      x[Math.floor(rate*(arrival+.007*rng()))]+=level
    }
  }
  const reflection=ctx.createConvolver()
  reflection.normalize=false;reflection.buffer=impulse;reflection.connect(direct)
  const hall=filter(ctx,filter(ctx,reflection,'lowpass',7890),'highpass',126)
  const noise=ctx.createBuffer(1,32000*3,32000)
  const n=noise.getChannelData(0)
  for(let i=0;i<n.length;i++)n[i]=2*rng()-1
  return {output,direct,hall,noise}
}

// The 96 Hz tip curve is mapped onto the original 24 Hz clock. The opening
// figure has a shoulder pass at 15.875 and a faster grip change at 17.875.
// The short sole strike starts on first contact. The second plate follows on full load.
// The arrest rows mark a change of momentum. Collisions are separate hit cues.
const sweeps={
  raise:[.49,.46], cleave:[.374,.413], return:[.425,.454], circle:[.57,.49],
  dodge:[.409,.45], change:[.239,.36],
  cast:[.319,.43], fall:[.249,.576], freeing:[.343,.43], salute:[.536,.45],
  present:[.421,.49], thrust:[.292,.59], cross:[.267,.422], wheel:[.316,.498],
  recover:[.373,.416]
}
const moves=[
  [3.2,'leather',.273,-1],[7.7,'mail',.32,1],[10.4,'ready',.535,-1],
  [15.875,'raise',.608,-1],[14,'right',.53,1],[17.875,'grip',.49,-1],
  [21.7,'inhale',.491,1],[28.7,'load',.452,-1],[32,'shift',.55,1],
  [34.1,'cape',.56,1],[37.35,'mail',.54,-1],[39.2,'grip',.792,-1],
  [41,'right',.94,1],[42.16,'effort',.7,1],[43.375,'cleave',1,1],
  [46.75,'skim',.986,1],[49.42,'mail',.65,1],[52.55,'cape',.516,-1],
  [55.6,'shift',.62,-1],[58.35,'grip',.41,1],[61,'left',.857,-1],
  [63.89,'effort',.59,-1],[65.375,'return',.959,-1],[68.75,'cloak',.63,-1],
  [71,'right',.76,1],[74.14,'brace',.47,-1],[78.8,'mail',.452,1],
  [82.2,'grip',.578,1],[87.625,'circle',.806,1],[86,'left',.81,-1],
  [89.7,'arrest',.703,-1],[90,'right',.281,1],[94.93,'breath',.65,1],
  [100.74,'leather',.31,-1],[109.2,'mail',.187,1]
]

// The guard controller has measured footstep metadata for these actions.
// Trigger the weapon and arm cues here and leave their boot contacts to it.
const toll=[
  [3.3,'leather',.239,-1],[7.93,'mail',.347,1],[10.45,'grip',.583,-1],
  [12.07,'inhale',.53,1],[16.51,'cape',.47,-1],[19.84,'mail',.67,1],
  [22.36,'coil',.699,-1],[24.15,'effort',.67,1],[25.375,'cast',.91,-1],
  [27.2,'cloak',.862,-1],[31.1,'brace',.52,1],[35.6,'mail',.267,-1],
  [39.8,'grip',.54,1],[42.55,'cape',.559,-1],[44.49,'effort',.842,1],
  [45.875,'fall',1,1],[47.64,'plant',1,1],[49.37,'brace',.86,-1],
  [54.61,'mail',.547,1],[59.71,'breath',.49,-1],[67.34,'leather',.31,1],
  [72.18,'inhale',.496,-1],[77.18,'grip',.613,1],[80.1,'coil',.728,-1],
  [82.61,'effort',.59,1],[83.72,'lever',.897,1],[85.706,'free',.869,1],
  [87.375,'freeing',.671,-1],[91.375,'arrest',.562,-1],[96.09,'mail',.447,1],
  [101.375,'cloak',.393,-1],[105.12,'breath',.518,1],[111.38,'leather',.219,-1]
]
const requiem=[
  [3.11,'grip',.399,1],[7.66,'mail',.395,-1],[9.375,'salute',.376,1],
  [14.58,'leather',.437,1],[18.63,'brace',.399,-1],[21.74,'sing',.197,1],
  [30.2,'breath',.335,-1],[39.51,'inhale',.316,1],[44.74,'grip',.642,-1],
  [47.04,'cape',.53,1],[49.625,'present',.722,1],[54.43,'brace',.574,-1],
  [57.2,'leather',.477,-1],[59.8,'coil',.63,1],[63.69,'effort',.81,-1],
  [65.375,'thrust',.99,1],[66.47,'cloak',.612,-1],[68.135,'sing',.753,1],
  [69.19,'brace',.417,-1],[75.84,'mail',.201,1],[83.3,'breath',.49,-1],
  [94.12,'grip',.491,1],[97.5,'cloak',.492,1],[101.375,'cross',.587,-1],
  [103.38,'effort',.547,1],[105.625,'wheel',.871,-1],[108.16,'mail',.684,1],
  [111.375,'recover',.873,1],[114.34,'arrest',.681,-1],[117.35,'leather',.436,1]
]
function chart(pace,rows=moves) {
  return rows.map(([frame,kind,amp,side],id)=>{
    const [dur=0,crest=0]=sweeps[kind]||[]
    const length=dur*(pace<.6?1.67:1)
    return {frame,kind,amp,side,id,length,crest,start:frame-length*crest*24*pace}
  }).sort((a,b)=>a.start-b.start)
}
const normal=chart(1),slow=chart(.25)
const scores=new Map([
  ['eclipse',[normal,slow]], ['toll',[chart(1,toll),chart(.25,toll)]],
  ['requiem',[chart(1,requiem),chart(.25,requiem)]]
])

export function makeWardenSound(options={}) {
  let ctx=options.context||options.destination?.context||null,owned=!ctx
  const rng=random(finite(options.seed,99171))
  const pick=(lo,hi)=>lo+(hi-lo)*rng()
  let mix,get,disposed=false,enabled=options.enabled!==false,level=unit(options.volume,.82)
  const offline=()=>typeof ctx?.startRendering==='function'
  const clock=()=>offline()&&typeof options.clock==='function'?
    Math.max(ctx.currentTime,finite(options.clock())):ctx.currentTime
  const canPlay=()=>!!(mix&&enabled&&!disposed&&ctx?.state!=='closed')
  let body={x:0,y:1,z:0},tip=null,grip=null,eye=null,right={x:1,y:0,z:0}
  let vel=0,bladeSpeed=0,lastTip=null,lastHilt=null,nextBreath=0,nextPlate=0,lastStep=-2,side=1
  let lastAction='',lastFrame=-1,pace=1,clockAt=-1,simTime=0
  let cursor=0,timeline=null,lastSignal=-1,heading=0,automatic=-1
  const fired=new Uint8Array(Math.max(moves.length,toll.length,requiem.length)),busy=new Map(),active=new Set()
  const loops={}
  function sync() {
    if(!mix||disposed)return
    mix.output.gain.setTargetAtTime(enabled?level:0,clock(),.011)
  }
  function allow(name,gap,t=clock()){
    if(t<(busy.get(name)??-100))return false
    busy.set(name,t+gap);return true
  }
  function release(v,t) {
    if(v.end<=t)return
    v.amp.gain.cancelScheduledValues(t)
    v.amp.gain.setTargetAtTime(0,t,.006)
    v.end=t+.039
    try{v.src.stop(v.end)}catch{}
  }
  function toggle(on=!enabled){
    enabled=!!on
    if(!enabled&&mix&&!disposed){
      const t=clock()
      for(const v of active)release(v,t)
      busy.clear()
      bladeSpeed=0;lastTip=lastHilt=null
      for(const [name,layer] of Object.entries(loops)){
        if(name==='draftL'||name==='draftR')continue
        layer.vol.gain.setTargetAtTime(0,t,.018)
        layer.a=0
      }
    }
    sync();return enabled
  }
  function volume(v){level=unit(v,level);sync();return level}
  function listen(camera,driver) {
    const p=driver?.pos||driver?.position||driver
    if(valid(p))body=point(p)
    if(!valid(camera?.position))return
    eye=point(camera.position)
    const m=camera.matrixWorld?.elements
    if(m&&Number.isFinite(m[0])&&Number.isFinite(m[2])){
      right={x:m[0],y:finite(m[1]),z:m[2]}
    }else{
      const x=eye.x-body.x,z=eye.z-body.z,d=Math.hypot(x,z)
      if(d>.001)right={x:z/d,y:0,z:-x/d}
    }
  }
  function place(p=body){
    if(!eye||!valid(p))return {pan:0,vol:1}
    const x=p.x-eye.x,y=finite(p.y)-eye.y,z=p.z-eye.z
    const d=Math.max(.2,Math.hypot(x,y,z))
    return {pan:clamp(1.124*(x*right.x+y*right.y+z*right.z)/Math.max(2.45,d),-.9,.9),
      vol:clamp((4.88/(d+.628))**.57,.18,1.143)}
  }
  function layer(name,pan,frequency,rate,g,offset) {
    const src=ctx.createBufferSource(),pos=stereo(ctx,mix.direct,pan)
    const vol=gain(ctx,pos,g),tone=filter(ctx,vol,'bandpass',frequency,.669)
    src.buffer=mix.noise;src.loop=true;src.playbackRate.value=rate
    src.connect(tone);src.start(clock(),offset)
    loops[name]={src,pos,vol,tone,a:g,hz:frequency,pan}
  }
  function wind(g,tipSpeed,t){
    const f=place(tip||grip||body)
    const p=unit(tipSpeed/15)
    const adjust=(layer,amp,hz,pan,lag)=>{
      if(Math.abs(layer.a-amp)>.00031||(amp===0&&layer.a!==0)){
        layer.vol.gain.setTargetAtTime(amp,t,lag)
        layer.a=amp
      }
      if(Math.abs(layer.hz-hz)>2){
        layer.tone.frequency.setTargetAtTime(hz,t,lag)
        layer.hz=hz
      }
      if(Math.abs(layer.pan-pan)>.007){
        layer.pos.pan?.setTargetAtTime(pan,t,lag)
        layer.pan=pan
      }
    }
    adjust(loops.draftL,.051+.035*g,344+111*g,-.61,.23)
    adjust(loops.draftR,.054+.037*g,219+140*g,.66,.23)
    adjust(loops.cloth,.143*g*g,313+464*g,.11,.084)
    adjust(loops.thin,f.vol*.241*p**1.49,397+1820*p,f.pan,.032)
    adjust(loops.back,f.vol*.362*p**1.58,126+313*p,f.pan*.81,.042)
  }
  async function unlock(){
    if(disposed)return false
    try{
      if(!ctx){
        const A=globalThis.AudioContext||globalThis.webkitAudioContext
        const user=globalThis.navigator?.userActivation
        if(!A||(user&&!user.isActive&&!user.hasBeenActive))return false
        ctx=new A({latencyHint:'interactive'})
      }
      const wait=offline()||ctx.state==='running'?null:ctx.resume()
      if(!mix){
        mix=room(ctx,options.destination||ctx.destination)
        get=instruments(ctx)
        layer('draftL',-.61,344,.672,.051,.1)
        layer('draftR',.66,219,.938,.054,.91)
        layer('cloth',.11,313,1.051,0,1.768)
        layer('thin',0,397,1.23,0,.58)
        layer('back',0,126,.851,0,2.52)
        const t=clock();nextBreath=t+pick(3.37,5.89);nextPlate=t+.32
        sync()
      }
      if(wait)await wait
      return !disposed&&(offline()||ctx.state==='running')
    }catch{return false}
  }
  function prune(t){
    for(const v of active)if(v.end<=t)active.delete(v)
  }
  function source(b,at,level,rate,pan,wet,duration) {
    if(!canPlay()||level<.0001)return null
    if(active.size>=56){
      prune(clock())
      if(active.size>=56)return null
    }
    const s=ctx.createBufferSource(),bal=stereo(ctx,mix.direct,pan)
    const echo=gain(ctx,mix.hall,wet),amp=gain(ctx,bal,level)
    bal.connect(echo)
    s.buffer=b;s.playbackRate.value=rate
    const obj={src:s,amp,bal,end:at+(duration||b.duration/rate)}
    s.onended=()=>{
      active.delete(obj)
      s.disconnect();obj.tone?.disconnect();amp.disconnect();echo.disconnect();bal.disconnect()
    }
    active.add(obj)
    return obj
  }
  function play(name,t,amount,spot,pan=0,rate=1,wet=.329) {
    if(!canPlay()||amount<=0)return
    const f=place(spot)
    const v=source(get(name),t,amount*f.vol,rate,f.pan+pan,wet)
    if(!v)return
    v.src.connect(v.amp);v.src.start(t)
  }
  function pass(at,d,crest,g,lo,mid,hi,q,start,end,wet=.31) {
    const v=source(mix.noise,at,1,1,start,wet,d)
    if(!v)return
    const peak=at+d*crest,tail=at+d
    const f=v.tone=filter(ctx,v.amp,'bandpass',lo,q)
    f.frequency.setValueAtTime(lo,at)
    f.frequency.exponentialRampToValueAtTime(mid,peak)
    f.frequency.exponentialRampToValueAtTime(hi,tail)
    const a=v.amp.gain
    a.setValueAtTime(0,at)
    a.linearRampToValueAtTime(g*.197,at+(peak-at)*.45)
    a.linearRampToValueAtTime(g,peak)
    a.exponentialRampToValueAtTime(g*.124+.0001,peak+.39*(tail-peak))
    a.exponentialRampToValueAtTime(.0001,tail)
    if(v.bal.pan){
      v.bal.pan.setValueAtTime(clamp(start,-.968,.968),at)
      v.bal.pan.linearRampToValueAtTime(clamp(end,-.968,.968),at+d*.81)
    }
    v.src.connect(f);f.connect(v.amp)
    v.src.start(at,pick(.015,Math.max(.03,2.89-d)));v.src.stop(tail)
  }


  function boot(at,power,p,side,tempo=1) {
    if(power<=.012||!allow(side>0?'right':'left',.085,at))return
    lastStep=at
    const a=Math.sqrt(power),r=(side>0?.95:1.035)*tempo*pick(.955,1.056)
    play('boot',at,.503*a,p,.071*side,r,.371)
    play('toe',at+pick(.033,.058),pick(.292,.409)*a,p,.105*side,r*1.022,.321)
    play('plate',at+pick(.011,.031),a*.287,p,.126*side,r*.876,.326)
    play('mail',at+pick(.034,.077),a*pick(.341,.472),body,-.125*side,r*pick(.709,.993),.389)
    play('cleat',at+.003,a*pick(.251,.391),p,side*.137,r*pick(.894,1.124),.367)
    if(power>.69)play('body',at+.006,.237*power,p,0,.89*r,.275)
    if(power>.42)play('scrape',at+pick(.053,.091),.329*power,p,.05*side,r*1.013,.26)
  }
  function footstep(p,forward,pressure=.67,rear=false) {
    if(!canPlay())return
    const spot=valid(p)?p:body
    if(valid(forward)&&spot!==body)side=((spot.x-body.x)*forward.z-(spot.z-body.z)*forward.x)>0?-1:1
    else side=-side
    boot(clock(),unit(pressure),spot,side,rear?.919:1)
  }
  function sweep(kind,a,p,side,d,c,at) {
    const loc=place(p),reverse=kind==='return'||kind==='wheel'||kind==='cast'
    const high=kind==='circle'||kind==='recover'||kind==='freeing'
    const raise=kind==='raise'||kind==='salute'||kind==='present'||kind==='cross'
    const cloth=kind==='dodge'||kind==='change'
    const line=kind==='thrust'||kind==='fall'
    const x=loc.pan*.48,width=(line?.213:cloth?.357:raise?.34:reverse?.527:.565)*side
    const start=x-width,end=x+width
    const t=at+c*d,r=pick(.93,1.06)*(pace<.6?.803:1)
    const w=a*loc.vol
    const deep=kind==='fall'?1.78:kind==='thrust'?1.29:raise?.59:high?.713:cloth?.88:reverse?1.19:1.44
    pass(at,d,c,w*deep,92,317*r,79,.648,start*.84,end*.84,.318)
    pass(at+d*.039,d*.902,c,w*deep*.601,247,892*r,162,.74,start,end,.367)
    pass(at+d*.07,d*.874,c,w*(cloth?.272:high?.48:.362),697,2792*r,418,.78,start,end,.33)
    if(cloth) {
      play('cape',at+d*.137,a*.477,p,.142*side,.863*r,.257)
      play('iron',t,a*.319,body,-.165*side,.881*r,.34)
      return
    }
    if(line){
      pass(at+d*.153,d*.719,c,w*.421,981,3794*r,521,1.11,x,end,.42)
      pass(at+d*.067,d*.814,c,w*.69,72,143*r,64,.682,x*.5,end,.39)
      play('cape',Math.max(at,t-.061),a*.726,body,-.177*side,r*.803,.381)
      play('iron',t+.007,a*.385,grip||body,.125*side,.916*r,.378)
      play('edge',t+.004,a*(kind==='thrust'?.52:.276),p,.089*side,r*1.19,.41)
      if(kind==='thrust')play('body',t+.017,a*.384,grip||body,.041*side,r*1.037,.34)
      return
    }
    pass(at+d*.133,d*.76,c,w*(reverse?.115:.154),1874,5827*r,1460,1.49,start,end,.386)
    play('edge',t-.006,a*(high?.62:raise?.34:.487),p,.201*side,r*(reverse?.873:high?1.08:.943),.437)
    play('cape',Math.max(at,t-.043),a*.497,body,-.173*side,r*.886,.332)
    play('guard',t+.011,a*(high?.321:.263),grip||p,-.103*side,r*1.03,.396)
    if(!raise) {
      play('body',Math.max(at,t-.014),a*(reverse?.34:high?.19:.473),grip||body,.037*side,r*.903,.295)
      play('steel',t+.017,a*(high?.351:.188),p,.253*side,r*(reverse?.875:1.028),.422)
    }
  }
  function mark(kind,a,sign,p,t,length=0,crest=0) {
    const r=pick(.942,1.076)*(pace<.6?.863:1),spot=p||body,hand=grip||spot
    if(a<.002)return
    if(sweeps[kind]){
      const [d,c]=sweeps[kind]
      sweep(kind,a,p||tip||hand,sign,length||d,crest||c,t)
      return
    }
    switch(kind) {
      case 'left':case 'right':
        boot(t,a,spot,kind==='right'?1:-1,r);break
      case 'ready':
        play('draw',t,.563*a,hand,-.19,r,.429)
        play('cuff',t+.013,.371*a,hand,.17,r)
        play('guard',t+.063,.526*a,hand,-.136,1.081*r,.488)
        play('plate',t+.04,.327*a,body,.15,.84*r,.315)
        break
      case 'grip':
        play('leather',t,.622*a,hand,.076*sign,.87*r)
        play('cuff',t+.023,.413*a,hand,-.076*sign,1.084*r)
        play('guard',t+.057,.29*a,hand,.07*sign,.861*r)
        break
      case 'coil':
        play('coil',t,.831*a,hand,.114*sign,.846*r,.31)
        play('leather',t+.026,.687*a,hand,-.063*sign,.79*r,.24)
        break
      case 'sing':
        play('sing',t,.626*a,p||tip||spot,.078*sign,r,.671)
        play('steel',t+.037,.233*a,hand,-.038*sign,.908*r,.455)
        break
      case 'plant': {
        const point=p||tip||spot
        play('fracture',t,.918*a,point,.014,.948*r,.479)
        play('clash',t+.003,.557*a,point,-.093*sign,.739*r,.511)
        play('body',t+.013,.741*a,point,.047*sign,.687*r,.384)
        play('steel',t+.021,.482*a,hand,.086*sign,.691*r,.573)
        play('gravel',t+.021,.793*a,point,-.316*sign,.981*r,.376)
        play('gravel',t+.087,.641*a,point,.37*sign,1.237*r,.368)
        play('body',t+.151,.348*a,point,-.079*sign,.766*r,.539)
        play('mail',t+.093,.47*a,body,.193*sign,r*.826,.406)
        play('gravel',t+.259,.336*a,point,-.134*sign,.834*r,.414)
        break
      }
      case 'lever':
        play('withdraw',t,.682*a,p||tip||spot,.089*sign,.883*r,.439)
        play('cuff',t+.024,.489*a,hand,-.086*sign,.739*r,.316)
        break
      case 'free':
        play('steel',t,.549*a,p||tip||spot,.118*sign,1.069*r,.526)
        play('gravel',t+.003,.568*a,p||tip||spot,-.219*sign,1.318*r,.367)
        play('plate',t+.007,.558*a,hand,.181*sign,.936*r,.344)
        play('scrape',t,.473*a,p||tip||spot,.096*sign,.937*r,.431)
        break
      case 'mail':
        play('mail',t,.649*a,spot,.192*sign,.937*r,.402)
        play('leather',t+.034,.303*a,spot,.12*sign,r)
        break
      case 'shift':
        play('scrape',t,.418*a,spot,sign*.136,.891*r)
        play('toe',t+.009,.33*a,spot,sign*.105,.943*r)
        play('iron',t+.052,.321*a,body,-.132*sign,1.081*r)
        break
      case 'load':
        play('boot',t,.316*a,spot,sign*.12,.77*r)
        play('leather',t,.59*a,hand,sign*.112,.79*r)
        play('plate',t+.022,.452*a,spot,-.14*sign,r)
        break
      case 'effort':
        play('breath',t,.655*a,body,0,.792*r,.267)
        play('iron',t+.041,.457*a,body,sign*.161,.871*r)
        break
      case 'cloak':case 'cape':
        play('cape',t,.572*a,spot,sign*.23,r*.893,.24)
        play('leather',t+.053,.364*a,spot,sign*.164,r,.262)
        play('mail',t+.091,.147*a,spot,-.133*sign,r,.344)
        break
      case 'brace':
        play('plate',t,.502*a,spot,-.073*sign,.816*r)
        play('leather',t+.032,.476*a,hand,sign*.081,r)
        play('guard',t+.041,.398*a,hand,.14*sign,.967*r,.397)
        break
      case 'arrest':
        play('steel',t,.477*a,p||tip||body,sign*.107,.912*r,.556)
        play('cuff',t+.019,.398*a,hand,-sign*.147,r,.414)
        play('iron',t+.050,.443*a,spot,sign*.142,r,.31)
        play('leather',t+.08,.37*a,hand,0,.863*r)
        break
      case 'skim':
        play('steel',t,.597*a,p||tip||spot,.087*sign,.967*r,.575)
        play('toe',t,.547*a,p||tip||spot,.117*sign,1.18*r,.442)
        play('scrape',t+.005,.719*a,p||tip||spot,.088*sign,.85*r,.432)
        play('iron',t+.043,.423*a,hand,-.097*sign,.849*r,.36)
        play('body',t+.014,.323*a,p||tip||spot,0,.881*r,.409)
        break
      case 'guard':
        play('guard',t,.68*a,hand,.092*sign,.935*r,.466)
        play('cuff',t+.007,.467*a,hand,-.107*sign,1.083*r,.402)
        play('plate',t+.025,.595*a,body,.181*sign,.884*r)
        play('body',t+.012,.344*a,body,0,r)
        break
      case 'hit':case 'parry':
        play('clash',t,.838*a,spot,.088*sign,(kind==='parry'?1.11:.896)*r,.578)
        play('body',t+.005,.843*a,spot,0,.864*r,.39)
        play('boot',t+.003,.589*a,spot,.048*sign,.859*r,.363)
        play('iron',t+.014,.602*a,hand,-.149*sign,r,.386)
        play('mail',t+.085,.412*a,spot,.192*sign,r*1.086,.448)
        break
      case 'scrape':
        play('draw',t,.63*a,spot,.089*sign,.743*r,.462)
        play('scrape',t+.016,.689*a,spot,-.093*sign,.827*r,.384)
        break
      case 'leather':case 'inhale':case 'breath':
        play(kind,t,.629*a,spot,.064*sign,r,.226);break
      case 'success':
        play('steel',t,.63*a,spot,-.121,r,.557)
        play('guard',t+.111,.388*a,hand,.213,r*.749,.533)
        play('mail',t+.26,.27*a,spot,.189,.812*r,.396)
        break
    }
  }
  function cue(name,power=1,p) {
    if(!canPlay())return
    const text=String(name).toLowerCase()
    const k=({start:'ready',draw:'ready',idle:'leather',equip:'ready',charge:'load',
      cut:'cleave',slash:'cleave',swing:'cleave',rising:'return',reverse:'return',
      block:'guard',impact:'hit',deflect:'parry',metal:'hit',clash:'hit',stone:'skim',
      lunge:'dodge',roll:'dodge',turn:'change',armor:'mail',armour:'mail',victory:'success',
      back:'shift',land:'load',step:'right',step_l:'left',step_r:'right'})[text]||text
    const t=clock()
    if(scores.has(k)){
      automatic=0
      return action(k,0,power)
    }
    if(k==='reset'){
      for(const v of active)release(v,t)
      cursor=0;timeline=null;automatic=-1;fired.fill(0);busy.clear()
      lastAction='';lastFrame=-1;lastTip=lastHilt=null;bladeSpeed=0
      nextBreath=t+pick(2.3,4.2);nextPlate=t+.38
      return
    }
    if(!allow('event/'+k,sweeps[k] ? .135 : .082,t))return
    const sign=(k==='return'||k==='left')?-1:1
    mark(k,unit(power,1),sign,valid(p)?p:null,t)
  }
  function swing(kind='cleave',strength=1,p){
    if(typeof kind==='number')return cue('cleave',kind,strength)
    const key=String(kind).toLowerCase()
    cue(sweeps[key]?key:/rise|up|reverse/.test(key)?'return':'cleave',strength,p)
  }
  function hit(power=1,p){cue('hit',power,p)}
  function land(power=1,p){cue('load',power,p)}


  // Sweep directions measured in the grip's +Z-forward space.
  function projection(kind,side) {
    if(!eye)return side
    const [x,z]=({raise:[.666,-.746],cleave:[.276,.961],return:[-.655,-.755],circle:[.026,1],
      cast:[.251,-.968],fall:[-.024,1],freeing:[-.083,.997],salute:[.084,-.996],
      present:[.208,.978],thrust:[.366,.931],cross:[-.943,-.333],wheel:[-.06,-.998],
      recover:[-.204,.979]})[kind]||[side,0]
    const c=Math.cos(heading),s=Math.sin(heading)
    const k=(x*c+z*s)*right.x+(z*c-x*s)*right.z
    return Math.sign(k||side)*(.24+.76*Math.min(1,Math.abs(k)))
  }
  function action(name,frame,power=1){
    const key=String(name||'').toLowerCase(),f=finite(frame,0)
    const authored=scores.get(key)
    if(key!==lastAction||(authored&&f<lastFrame-.25)){
      lastAction=key;lastFrame=-1;cursor=0;timeline=null;fired.fill(0)
    }
    if(!authored)return false
    lastFrame=f
    lastSignal=ctx?clock():0
    const target=authored[pace<.6?1:0]
    if(timeline!==target){timeline=target;cursor=0}
    while(cursor<target.length&&target[cursor].start<=f+1e-6){
      const row=target[cursor++]
      if(fired[row.id])continue
      fired[row.id]=1
      if(!canPlay()||f-row.start>2.08)continue
      let {length,crest}=row
      if(length){
        const real=Math.max(.012,(row.frame-f)/(pace<.6?6:24))
        length=Math.max(.083,Math.min(length,real/crest))
        crest=Math.min(crest,real/length)
      }
      const sign=length?projection(row.kind,row.side):row.side
      mark(row.kind,row.amp*unit(power,1),sign,null,lastSignal,length,crest)
    }
    nextBreath=lastSignal+3.5
    nextPlate=lastSignal+.412
    return true
  }
  function update(dt,state={}) {
    if(disposed)return
    if(typeof state==='number')state={speed:state}
    dt=clamp(finite(dt,1/60),0,.184)
    const t=ctx?clock():0
    if(ctx){
      const wall=t-clockAt
      if(clockAt<0||wall>.25||wall<0){clockAt=t;simTime=0}
      else{
        simTime+=dt
        if(wall>=.074){
          if(simTime<.421*wall)pace=.25
          else if(simTime>.726*wall)pace=1
          clockAt=t;simTime=0
        }
      }
    }
    if(Number.isFinite(state.rate))pace=state.rate<.6?.25:1
    if(valid(state.position))body=point(state.position)
    if(valid(state.forward))heading=Math.atan2(state.forward.x,state.forward.z)
    else heading=finite(state.yaw,heading)
    if(valid(state.bladeTip||state.tip))tip=point(state.bladeTip||state.tip)
    if(valid(state.hilt||state.grip))grip=point(state.hilt||state.grip)
    let u=0
    if(tip&&lastTip&&dt>.00001){
      const d=distance(tip,lastTip)
      const h=grip&&lastHilt?distance(grip,lastHilt):0
      if(d<dt*96+.25)u=Math.max(0,(d-.68*h)/dt)
    }
    lastTip=tip;lastHilt=grip
    const speed=unit(state.speed)
    const f=state.frame??state.action?.frame
    const name=state.action?.name??state.action
    if(name!==undefined&&name!==null){
      automatic=-1
      action(name,f,state.power)
    }else if(automatic>=0){
      automatic+=dt*24
      if(automatic>120){automatic=-1;action('',0)}
      else action(lastAction,automatic,state.power)
    }else if(lastAction&&t>lastSignal+.21)action('',0)
    if(!canPlay())return
    prune(t)
    const performed=scores.has(lastAction)
    const falloff=1-Math.exp(-dt*24)
    bladeSpeed+=(clamp(u,0,23)-bladeSpeed)*falloff
    vel+=(speed-vel)*falloff
    wind(vel,bladeSpeed*(performed?.637:1),t)
    if(performed)return
    if(t>=nextPlate&&(vel>.18||bladeSpeed>3.65)){
      const a=clamp(vel*.78+bladeSpeed*.017,.16,.87)
      play(rng()<.47?'leather':'mail',t,.25*a,body,pick(-.207,.207),pick(.774,1.123))
      if(t-lastStep>.283&&vel>.52)play('iron',t+.025,.214*a,body,pick(-.19,.19),pick(.84,1.124))
      if(bladeSpeed>8.7&&t-lastStep>.195)
        play('edge',t,.184*clamp(bladeSpeed/13),tip||body,pick(-.12,.12),pick(.941,1.134),.341)
      nextPlate=t+pick(.326,.53)*(1-.43*a)
    }
    if(t>=nextBreath){
      play('breath',t,.173+.135*vel,body,.033,pick(.815,1.105),.238)
      play('leather',t+.183,.111,grip||body,-.08,pick(.789,.994))
      nextBreath=t+pick(3.5,6.54)*(1-.422*vel)
    }
  }
  function dispose(){
    if(disposed)return
    disposed=true
    for(const v of active)try{v.src.stop()}catch{}
    active.clear()
    for(const name of Object.keys(loops)){
      const l=loops[name]
      try{l.src.stop()}catch{}
      l.src.disconnect();l.tone.disconnect();l.vol.disconnect();l.pos.disconnect()
      delete loops[name]
    }
    mix?.output.disconnect()
    if(owned&&ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
    mix=get=null
  }
  function status(){
    return {ready:!!mix,enabled,disposed,volume:level,voices:active.size,sampleRate:ctx?.sampleRate||0,
      action:lastAction,frame:lastFrame,rate:pace,cues:fired.reduce((a,b)=>a+b,0)}
  }
  return {unlock,toggle,volume,listen,update,action,cue,footstep,swing,hit,land,dispose,status}
}

