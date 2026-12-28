// Skyhook • signature Foley. All cues share makeSound's device, reverb and limiter.
// Times are measured on the source clock, including fractional contact frames.
// Sweeps are placed at peak limb or blade velocity. Their leading edge starts sooner.
const LH='LeftHand', RH='RightHand', LF='LeftToeBase', RF='RightToeBase'
const left=-1, right=1
const passes={
  cloth:[.201,.35], rush:[.502,.44], kick:[.288,.383], strike:[.155,.37],
  edge:[.213,.375], spin:[.375,.40], dive:[.842,.525], scoop:[.419,.47]
}

function chart(referenceYaw,notes){
  const arrange=(slow)=>notes.map(([frame,kind,power,bone,dir],i)=>{
    const [width=0,crest=0]=passes[kind]||[]
    const duration=width*(slow?1.52:1)
    const lead=24*duration*crest*(slow?.25:1)
    return {frame,kind,power,bone,dir,duration,crest,slow,index:i,onset:Math.max(0,frame-lead)}
  }).sort((a,b)=>a.onset-b.onset)
  return {
    view:referenceYaw*Math.PI/180,
    notes:arrange(false),slow:arrange(true)
  }
}

const scores={
  Vault:chart(-75,[
    [10.9,'cloth',.34,RF,right],[17.75,'step',.52,RF],[21,'step',.64,LF],
    [25.6,'load',.68,LF],[28.5,'rush',.60,RH,right],[29,'oak',.86,RH],
    [32.1,'cloth',.41,RF,right],[40,'flex',.31,RH],[48.3,'cloth',.43,LF,left],
    [60.2,'flex',.22,RH],[68.7,'grip',.38,RH],[70.25,'rebound',.47,RH],
    [73,'land',.73,RF],[73.8,'cloth',.48,LH,right],[75.75,'step',.65,LF],
    [81,'skid',.36,LF]
  ]),
  Bank:chart(-73,[
    [25.5,'cloth',.28,LH,left],[30,'step',.58,LF],[33.4,'cloth',.45,RH,left],
    [38,'step',.73,RF],[41.6,'cloth',.56,LF,right],[45,'step',.84,LF],
    [47,'rush',.81,RF,right],[49,'load',.56,LF],[51,'wall',.92,RF],
    [54.8,'cloth',.53,RH,left],[57,'wall',.77,LF],[60,'rebound',.7,LF],
    [63.5,'spin',.93,RF,left],[73,'rush',.81,LH,right],[75.5,'cloth',.54,RF,right],
    [78,'land',.94,LF],[79,'step',.65,RF],[81,'palm',.68,RH],[84.2,'skid',.36,LF]
  ]),
  Dawn:chart(-58,[
    [7.9,'step',.37,RF],[9,'edge',.58,RH,left],[16,'cloth',.37,RH,right],
    [20,'edge',1,RH,right],[21.15,'ring',.46,RH],[28,'edge',.6,RH,left],
    [35,'edge',.84,RH,left],[44,'edge',.87,RH,right],[48.2,'load',.34,LF],
    [56,'edge',.85,RH,left],[56.2,'step',.48,RF],[64,'edge',.67,RH,right],
    [67.4,'rush',.65,LH,left],[68.8,'load',.47,RF],[76,'cloth',.41,RF,left],
    [83.3,'rush',.57,LF,right],[85.1,'land',.76,LF],[87.25,'edge',1,RH,right],
    [87.5,'ring',.81,RH],[88.4,'step',.61,RF],[96.8,'grip',.31,RH]
  ]),
  Lotus:chart(0,[
    [7.5,'cloth',.21,RF,right],[13.7,'step',.40,RF],[31.5,'load',.46,LF],
    [37.5,'cloth',.51,LH,right],[38.75,'palm',.78,RH],[39.5,'spin',.58,RF,right],
    [43.5,'kick',.63,LF,right],[49,'grip',.26,RH],[66.4,'cloth',.2,LF,left],
    [79.5,'cloth',.36,LF,left],[83.5,'spin',.63,RF,right],[88,'land',.60,RF],
    [90.85,'grip',.33,RH],[91.5,'kick',.45,LF,right],[98,'step',.66,LF],[104.8,'step',.28,RF]
  ]),
  Twist:chart(-29,[
    [18.2,'cloth',.29,RF,right],[23.8,'step',.47,RF],[30.9,'cloth',.33,LF,right],
    [34.9,'step',.6,LF],[39.8,'load',.69,RF],[42.7,'rush',.82,LH,left],
    [47.8,'spin',.69,RF,right],[50.9,'kick',.81,LF,left],[57.6,'spin',.96,RF,left],
    [64.1,'kick',.89,LF,right],[65,'land',.87,RF],[68.9,'step',.69,LF],
    [82.4,'cloth',.39,RH,left],[89,'skid',.38,LF]
  ]),
  Seal:chart(0,[
    [10.9,'cloth',.42,LH,left],[12,'cloth',.43,RH,right],[15.4,'grip',.38,RH],
    [26,'grip',.3,LH],[35.6,'cloth',.37,RH,right],[37,'step',.32,RF],
    [41.4,'grip',.55,RH],[42,'step',.29,LF],[51.9,'grip',.4,LH],[65,'grip',.31,RH],
    [73,'load',.54,RF],[79.9,'strike',.93,RH,right],[80,'step',.69,LF],
    [81,'step',.44,RF],[82,'snap',.75,RH],[113,'grip',.24,RH]
  ]),
  Storm:chart(-29,[
    [10,'step',.33,LF],[18.25,'step',.41,RF],[31.5,'cloth',.41,RH,left],
    [33,'step',.39,LF],[36,'load',.52,RF],[37.5,'palm',.66,RH],
    [39.5,'kick',.83,LF,right],[45.5,'spin',.68,LF,left],[51.8,'cloth',.36,LF,right],
    [54,'step',.56,LF],[55.5,'kick',.58,RF,left],[62,'grip',.25,RH],
    [63.8,'spin',.72,RF,right],[67.25,'palm',.58,LH],[69.6,'kick',.44,RF,left],
    [74.4,'cloth',.39,LH,right],[77,'step',.7,RF],[79.9,'rush',.63,RH,left],
    [81.5,'kick',.73,LF,right],[83,'load',.54,RF],[87.5,'kick',1,RF,left],
    [92,'land',.76,LF],[93.55,'spin',.71,RF,right],[96,'step',.64,RF],[104,'skid',.31,RF]
  ]),
  Slip:chart(-38,[
    [18.8,'cloth',.25,LF,right],[23.5,'strike',.66,LH,right],[24.8,'step',.4,LF],
    [29,'step',.31,RF],[33,'strike',.61,LH,right],[34.8,'step',.42,LF],
    [39.8,'step',.39,RF],[47.8,'scoop',.35,LH,left],[60.2,'load',.44,RF],
    [67.4,'skid',.36,RF],[75.8,'strike',.91,RH,right],[77,'snap',.56,RH],
    [84.4,'cloth',.33,RH,left],[88.7,'strike',.88,LH,left],[91,'skid',.4,LF]
  ]),
  Anvil:chart(-42,[
    [0,'snap',.41,RH],[12.3,'cloth',.45,LH,left],[14,'load',.47,LF],
    [20.2,'cloth',.38,RF,right],[24.5,'step',.72,RF],[27.8,'load',.75,LF],
    [28.7,'push',.96,RF],[30.6,'rush',.94,RH,left],[42,'cloth',.33,RH,right],
    [51.9,'scoop',.76,RH,left],[54.6,'rush',.74,LF,right],[55.9,'strike',.94,RH,left],
    [56,'land',.73,RF],[57,'anvil',1,RH],[64.4,'grip',.46,RH],[99,'cloth',.22,LH,left]
  ]),
  Cyclone:chart(-43,[
    [17,'load',.49,LF],[21.4,'cloth',.49,RH,left],[24.25,'kick',.91,RF,right],
    [32.3,'cloth',.39,RF,right],[33.9,'step',.65,RF],[39.2,'skid',.45,LF],
    [47.5,'cloth',.54,LF,right],[50.9,'step',.61,LF],[54.3,'spin',.81,RF,right],
    [55,'step',.74,RF],[57.4,'rush',.77,LF,right],[59,'push',.76,RF],
    [64.3,'cloth',.49,LF,left],[71,'kick',1,LF,right],[73.6,'cloth',.57,RF,right],
    [75,'land',.87,RF],[75.8,'step',.53,LF],[83.7,'skid',.48,LF],
    [87.6,'load',.62,RF],[89.4,'strike',1,RH,right],[90.8,'step',.63,LF],[91.1,'snap',.72,RH]
  ]),
  RunDive:chart(-90,[[2.1,'cloth',.37,RF,right],[6.8,'step',.76,RF]]),
  Dive:chart(-90,[
    [0,'step',.61,LF],[6,'step',.71,RF],[8.8,'cloth',.33,LF,right],
    [11,'step',.71,LF],[15.1,'step',.7,RF],[18.2,'cloth',.31,RF,left],
    [20,'step',.72,LF],[24.1,'step',.74,RF],[28.1,'cloth',.34,LH,right],
    [29.8,'step',.77,LF],[36.6,'step',.81,RF],[39,'step',.64,LF],
    [41.7,'push',.84,LF],[44.2,'cloth',.42,RH,right],[51.4,'dive',.84,RH,right],
    [61.8,'rush',.71,LH,right],[63,'palm',.85,RH],[63.4,'palm',.65,LH],
    [66.9,'roll',.84,RH],[71.6,'roll',.64,LH],[73.6,'cloth',.51,RH,right],
    [78,'palm',.49,RH],[78.45,'step',.62,RF],[82,'step',.51,LF],[87.9,'load',.49,LF],
    [91,'step',.49,RF],[91.8,'strike',.93,RH,right],[92.9,'snap',.64,RH]
  ]),
  RiseRun:chart(-90,[[6.7,'load',.47,RF],[10.5,'cloth',.39,LH,left],[15.6,'step',.68,RF]]),
  RiseIdle:chart(-90,[[8.4,'cloth',.31,RF,left],[13.8,'step',.34,RF]])
}


// Each material is rendered once by the deck's existing dry instrument bank.
// The fast tip and slower panel modes are independent. Rubbing arrives under load.
const materials={
  seam:[.31,(m,t,r)=>{
    r(274,1570,.118,.04,.003,.013,.72);r(1260,5450,.065,.042,.014,.013,.63)
    r(1870,6190,.055,.023,.061,.007,.75);r(652,2125,.081,.035,.075,.019,.7)
    r(281,1623,.095,.015,.032,.002,.22);t(396,187,.011,.085,.021,.025)
  }],
  grip:[.255,(m,t,r)=>{
    r(420,2670,.151,.014,.002,.005,.56);r(920,5760,.043,.019,.012,.003,.83)
    r(612,1780,.071,.024,.042,.009,.66);t(362,144,.009,.15,.026)
    m(371,.124,.011,.002);m(842,.063,.009,.004);m(1351,.046,.009,.004)
  }],
  palm:[.278,(m,t,r)=>{
    t(319,117,.008,.265,.038);t(442,180,.009,.12,.021,.004)
    r(180,1134,.185,.024,0,.001,.32);r(1081,4782,.154,.011,.001,.0006,.49)
    r(2410,7709,.075,.01,.006,.0008,.38);r(416,1612,.063,.019,.027,.006,.81)
    m(261,.14,.037);m(593,.121,.021,.002);m(821,.06,.012,.007)
  }],
  oak:[.671,(m,t,r)=>{
    m(139,.302,.089);m(232,.222,.067);m(338,.173,.039,.001)
    m(555,.146,.042);m(821,.085,.037,.002);m(1496,.068,.017,.002)
    m(768,.068,.042,.051,.004);m(1623,.037,.056,.076);m(1951,.038,.034,.097)
    t(239,69,.011,.234,.047,.003);r(157,1712,.143,.024,.001,.001,.42)
    r(324,2971,.076,.011,.036,.003,.64)
  }],
  flex:[.546,(m,t,r)=>{
    t(416,186,.051,.056,.047,.015);t(559,372,.035,.041,.031,.059)
    m(172,.165,.073,.012,.017);m(277,.106,.053,.031,.008);m(637,.089,.036,.067)
    r(183,898,.101,.058,0,.016,.87);r(802,4269,.043,.059,.036,.021,.83)
    r(199,1291,.117,.029,.081,.004,.5);r(228,1306,.077,.035,.129,.006,.7)
  }],
  scuff:[.292,(m,t,r)=>{
    r(141,917,.133,.052,.001,.009,.41);r(422,2580,.081,.063,.008,.023,.72)
    r(1117,6577,.067,.024,.021,.008,.69);r(290,4160,.038,.043,.071,.019,.68)
    t(1195,794,.034,.033,.041,.019);t(1324,811,.036,.023,.038,.027)
  }],
  edge:[.571,(m,t,r)=>{
    r(1018,8487,.081,.025,.001,.006,.45);r(869,5993,.041,.051,.031,.014,.73)
    m(907,.108,.077,.003,.005);m(1622,.071,.089,.004,.008);m(1664,.05,.068,.01,.014)
    m(3217,.053,.049,.008);m(4599,.034,.025,.006);m(6838,.024,.023,.019)
    t(1386,902,.042,.072,.048,.005);t(3044,2107,.061,.041,.039,.009)
  }],
  blade:[1.41,(m,t,r)=>{
    // Two closely split high modes beat as the broad steel settles.
    m(737,.134,.141,.003);m(1113,.087,.143,.004);m(1458,.142,.219,.004)
    m(1461.1,.109,.204,.004);m(2263,.075,.213,.011,.004)
    m(3106,.049,.129,.007);m(4124,.047,.11,.005);m(5591,.04,.054,.002)
    r(1882,8442,.071,.026,0,.001,.38);r(2251,7701,.038,.048,.036,.013,.48)
  }],
  roll:[.605,(m,t,r)=>{
    t(182,64,.037,.272,.091,.005);m(114,.146,.091,.016,.01);m(191,.094,.067,.036,.006)
    r(78,416,.201,.093,0,.021,.12);r(227,1249,.094,.086,.01,.024,.32)
    r(661,3342,.056,.074,.045,.033,.62);r(1164,5694,.032,.068,.089,.052,.67)
    r(95,921,.097,.061,.092,.007,.34);r(178,1054,.071,.041,.167,.014,.54)
  }],
  canvas:[.622,(m,t,r)=>{
    r(124,646,.114,.122,0,.031,.62);r(551,3731,.099,.109,.016,.045,.77)
    r(180,1247,.091,.091,.067,.03,.34);r(711,4999,.059,.048,.081,.022,.83)
    r(283,1447,.091,.064,.163,.019,.52);r(601,3924,.043,.061,.194,.025,.84)
    m(129,.139,.061,.008,.019);m(273,.067,.077,.095,.025)
  }],
  panel:[.807,(m,t,r)=>{
    m(73,.216,.129,.002,.009);m(124,.217,.108,.015,.003);m(218,.113,.057,.024)
    m(383,.081,.074,.041);m(700,.089,.045,.062);m(1109,.041,.053,.036)
    m(749,.053,.064,.112);m(1202,.035,.045,.114);m(2082,.025,.046,.125)
    r(88,532,.113,.075,.019,.006,.46);r(157,1904,.061,.043,.079,.016,.63)
  }],
  knuckles:[.925,(m,t,r)=>{
    t(291,51,.014,.58,.105,.002);t(471,117,.008,.254,.043,.001)
    m(68,.238,.136,.011,.007);m(112,.231,.109,.003);m(149,.184,.095,.008)
    m(268,.162,.047,.005);m(579,.11,.034,.008);m(937,.072,.026,.001)
    r(58,387,.226,.094,.006,.005,.25);r(283,1897,.168,.027,.001,.001,.31)
    r(1211,7310,.113,.016,.002,.001,.41);r(340,2238,.074,.042,.026,.008,.57)
    r(65,182,.11,.156,.08,.026,.36)
  }],
  breath:[.381,(m,t,r)=>{
    r(162,770,.101,.048,0,.014,.24);r(552,1542,.085,.057,.007,.021,.37)
    r(1196,5839,.043,.039,.012,.022,.32);r(1942,3888,.043,.066,.029,.025,.16)
    r(539,2304,.041,.044,.093,.027,.31)
  }]
}

// Reading a note costs no allocation on frames without events. All short
// envelopes are audio-clock scheduled. No transient can be replayed on unmute.
function articulate({at,between,bake,play,air,foley},note,pan,orientation){
  const {kind,dir,duration:d,crest:c}=note
  const a=note.power*between(.958,1.02),r=between(.948,1.054)*(note.slow?.799:1)
  const panAt=x=>Math.max(-.88,Math.min(.88,x))
  const direct=(name,weight,rate=1,after=0,where=pan)=>{
    const item=materials[name]
    const b=bake('gesture/'+name,item[0],item[1])
    play(b,at+after,a*weight,rate*r,panAt(where))
  }
  const layer=(name,weight,rate=1,after=0,where=pan)=>
    foley(name,at+after,a*weight,rate*r,panAt(where))
  if(d){
    const edge=kind==='edge',cloth=kind==='cloth',kick=kind==='kick',jab=kind==='strike'
    const sweep=kind==='spin'||kind==='dive'
    const width=(edge?.69:jab?.35:sweep?.62:cloth?.27:.46)*dir*orientation
    const left=panAt(pan*.32-width),right=panAt(pan*.32+width)
    const peak=d*c
    const low=edge?179:cloth?291:jab?147:97
    const crest=(edge?793:cloth?1370:jab?566:kick?361:307)*r
    const amount=(cloth?.37:jab?.91:edge?.75:kick?1.18:sweep?.93:.79)*a
    air(at,d,amount,low,crest,.61,left,right,c)
    air(at+.011,d*.93,amount*(edge?.67:.46),edge?1081:437,
      (edge?4141:cloth?2916:jab?2056:1545)*r,.77,left,right,c)
    if(sweep||kick){
      air(at+d*.18,d*1.04,amount*.54,113,585,.82,left*.7,right*.66,.34)
      direct('seam',.62,kick?.903:.707,peak*.81,right*.64)
      if(kick)layer('snap',.288,.824,peak*.92,right*.52)
    }else if(edge){
      air(at+.023,d*.92,a*.127,1528,6570,2.8,left,right,.36)
      direct('edge',.76,1.34-.392*a,peak*.84,right*.73)
      if(note.power>.68)direct('blade',.162,.936+.096*a,peak*.98,right*.72)
      direct('seam',.21,1.13,peak*1.06,pan*.7)
    }else if(jab){
      layer('snap',.354,1.18,peak*.83,right*.5)
      direct('breath',.66,1.23-.31*a,peak*.43,pan*.42)
    }else{
      direct('seam',cloth?.47:.52,cloth?1.16:.77,peak*.4,right*.58)
      if(kind==='scoop')direct('breath',.49,.876,peak*.9)
    }
    return a*.83
  }
  switch(kind){
    case 'step':
      layer('heel',.35,1.035);layer('sole',.292,1.095,.032)
      direct('scuff',.125,1.231,.027);break
    case 'load':
      layer('heel',.33,.886);direct('scuff',.48,.814,.009)
      direct('flex',.18,1.1,.027);break
    case 'grip':direct('grip',.62,1.13);direct('seam',.27,1.22,.022);break
    case 'skid':direct('scuff',.76,.959);layer('skid',.39,.74,.013);break
    case 'snap':layer('snap',.35,1.26);direct('grip',.43,.96,.007);break
    case 'palm':direct('palm',.66);direct('oak',.31,.913,.004);direct('grip',.31,.941,.027);break
    case 'oak':
      direct('palm',.79);direct('oak',.694);direct('flex',.431,.813,.038)
      layer('latch',.192,1.08,.044);break
    case 'wall':
      layer('heel',.5,.82);direct('oak',.802,.713,.006)
      direct('scuff',.59,.81,.042);direct('flex',.408,.718,.073)
      direct('panel',.593,.91,.012);layer('plate',.151,.854,.045);break
    case 'flex':direct('flex',.559,.92);direct('grip',.349,1.107,.011);break
    case 'rebound':
      direct('oak',.44,.913);direct('scuff',.58,1.12,.021)
      direct('flex',.267,1.246,.046);layer('latch',.218,.948,.053);break
    case 'push':
      layer('heel',.458,.808);layer('skid',.474,.867,.017)
      direct('oak',.286,.669,.004);direct('breath',.663,.824,.036);break
    case 'land':
      layer('heel',.59,.84);layer('sole',.365,.966,.022)
      direct('roll',.57,.87,.006);direct('scuff',.53,.932,.059)
      direct('seam',.361,.94,.094);break
    case 'roll':
      direct('roll',.709,note.bone===LH?.811:.946)
      direct('canvas',.82,note.bone===LH?.92:.761,.035,pan*.75)
      direct('scuff',.268,.696,.121);layer('sole',.179,.668,.102);break
    case 'anvil':
      direct('knuckles',1.13);direct('oak',.536,.61,.015)
      direct('flex',.58,.63,.077);direct('breath',.53,.74,.052)
      air(at+.014,.27,.508,87,371,.69,-.13,.21,.19);break
    case 'ring':direct('blade',.483,1.001);break
    case 'draw':
      layer('latch',.458,1.176)
      air(at,.372,.326,652,5842,1.12,-.31,.47,.681)
      direct('edge',.469,.86,.127);direct('blade',.621,1.03,.238,.33);break
    case 'sheathe':
      air(at,.273,.209,615,3566,.94,.35,-.27,.412)
      direct('edge',.268,.72);layer('latch',.359,.941,.174,-.21);break
  }
  return a*.71
}


const cursors=new WeakMap()
const reveal={kind:'draw',power:.748}
const vanish={kind:'sheathe',power:.613}

// Root travel is removed before projecting the active joint onto the camera's
// horizontal axis. Flipping the view also reverses a passing sweep.
export function signature(driver,action,orbit){
  const play=driver.events.sound?.articulate
  const score=scores[action.name]
  if(!score||!play)return false
  const frame=action.frame
  let cur=cursors.get(action)
  if(!cur||cur.score!==score||frame+1e-6<cur.frame){
    cur={score,frame,idx:0,drawn:false,sheathed:false,played:new Uint8Array(score.notes.length)}
    cursors.set(action,cur)
  }
  cur.frame=frame
  if(action.name==='Dawn'){
    if(action.phase==='in'&&action.weight>.084&&!cur.drawn){
      cur.drawn=true;play(articulate,reveal,-.18,1)
    }
    if(action.phase==='out'&&action.weight<.86&&!cur.sheathed){
      cur.sheathed=true;play(articulate,vanish,.13,1)
    }
    if(action.phase!=='play')return true
  }
  const notes=driver.events.sound.slowed?score.slow:score.notes
  if(cur.notes!==notes){cur.notes=notes;cur.idx=0}
  while(cur.idx<notes.length&&frame+1e-6>=notes[cur.idx].onset){
    const note=notes[cur.idx++]
    if(cur.played[note.index])continue
    cur.played[note.index]=1
    // A rate change can move the start of a sweep into the past, even while
    // its peak is still ahead. Skip only cues made stale by a seek.
    if(frame-note.frame>2.05)continue
    const ref=(action.yaw||0)+score.view
    const view=Number.isFinite(orbit)?orbit:ref
    const cos=Math.cos(view),sin=Math.sin(view)
    const point=driver.byName?.[note.bone]?.matrixWorld?.elements
    const side=note.bone===LH||note.bone===LF?1:-1
    const projected=point&&driver.pos?
      (point[12]-driver.pos.x)*cos-(point[14]-driver.pos.z)*sin:side*.34
    const pan=Math.max(-.61,Math.min(.61,.395*projected))
    let voice=note
    if(note.duration&&frame-note.onset>.235){
      const left=Math.max(.009,(note.frame-frame)/(note.slow?6:24))
      const duration=Math.max(.066,Math.min(note.duration,left/note.crest))
      voice={...note,duration,crest:Math.min(note.crest,left/duration)}
    }
    play(articulate,voice,pan,Math.cos(view-ref))
  }
  return true
}

