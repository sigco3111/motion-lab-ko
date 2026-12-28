import {Masonry,local,random,tau,bronze,leaf,ivory,slate,relief} from './masonry.js';
import {air} from './daylight.js';

// Header, width, drop, rotation, wind amplitude and the deepest split.
const standards=[
  [-11.58,10.31,24.32,3.291,9.143,.14,1.073,.381],
  [-15.593,10.61,24.14,1.441,7.48,-.091,.761,.181],
  [19.982,11.61,24.137,2.39,9.212,-.39,1.072,.259],
  [-24.398,13.13,42.71,3.51,14.41,.018,1.036,.471],
  [23.912,11.14,41.79,2.671,11.239,-.17,.839,.178],
  [-22.141,10.019,11.799,2.98,8.737,1.41,1.221,.51],
  [-22.174,10.013,-1.531,2.44,7.711,1.776,.974,.369],
  [-22.124,11.711,-13.51,3.219,10.24,1.331,1.381,.171],
  [22.057,10.316,-11.7,2.772,9.076,1.71,.971,.373],
  [21.861,10.361,-2.94,1.97,6.78,1.731,.784,.281],
  [22.067,10.049,10.673,3.417,9.113,1.457,1.137,.316],
  [-16.336,11.796,-23.81,3.23,10.76,.093,1.116,.251],
  [-7.568,10.314,-23.71,2.651,9.257,.148,1.311,.36],
  [6.783,11.027,-23.317,3.387,10.19,-.043,1.217,.473],
  [15.811,11.119,-23.112,2.62,6.14,-.21,.816,.31],
  [-32.781,14.674,5.07,2.41,13.23,1.617,.974,.49],
  [33.178,14.674,-4.113,3.71,12.81,1.415,1.241,.414]
];
const clothVS=`
  uniform float uTime;
  attribute vec4 aRod,aTear;
  varying vec3 vP;
  varying vec2 vTex;
  varying float vRag,vStain;
  void main(){
    float f=uv.x,q=1.-uv.y;
    float len=aRod.w;
    float seed=aTear.x;
    float strength=aTear.y;
    float phi=q*6.46-uTime*1.942+seed*.73;
    float wind=1.113+.427*sin(uTime*.777+seed)+.252*sin(phi+q*1.361);
    float arc=sin(phi+.42*sin(phi*.618+f*3.71));
    float moving=smoothstep(.0,.47,q);
    float end=q*q;
    float crease=sin(16.3*f+seed+q*2.461+.073*sin(phi));
    float ripple=sin(34.1*f-seed+q*4.23+arc*.653);
    float wave=.364*arc+crease*(.134+.097*moving)+.074*ripple;
    float stretch=len*(.34*wind+.114*arc)*strength;
    vec3 p=position;
    vec3 crosswise=vec3(.708,0.,.706);
    p+=crosswise*end*stretch;
    p+=aRod.xyz*(wave*(.29+.71*moving)+q*sin(phi*1.731+seed)*.178);
    p.y+=.124*end*stretch*strength+.12*q*crease+.31*end*sin(phi*1.72+f*1.61);
    p.y+=.27*end*wind*wind;
    vP=p;vTex=uv;vRag=aTear.z;vStain=aTear.w;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;
const clothFS=air+`
  varying vec3 vP;
  varying vec2 vTex;
  varying float vRag,vStain;
  uniform sampler2D uVestment;
  void main(){
    vec2 uv=vTex;
    vec4 n=texture2D(uDust,uv*vec2(.819,2.47)+vStain*.366);
    vec4 stripe=texture2D(uDust,uv*vec2(4.39,.413));
    float edge=min(uv.x,1.-uv.x)-(.023+.03*(1.-uv.y))*(n.g-.341);
    float threshold=vRag+.059*(stripe.g-.314)+.016*(n.b-.5);
    float tear=step(.084,abs(uv.x-.51))*smoothstep(.487,.81,stripe.g)*.174;
    float q=uv.y-threshold-tear;
    if(edge<.0||q<.0||(.63*stripe.g+.37*n.g>.718&&q<.126))discard;
    vec3 normal=normalize(cross(dFdx(vP),dFdy(vP)));
    vec3 eye=normalize(cameraPosition-vP);
    vec3 silk=texture2D(uVestment,uv).rgb;
    float gold=smoothstep(.063,.203,silk.g);
    float clearSun=lightAt(vP,normal);
    float s=dot(normal,uSun);
    float rim=pow(1.-max(.0,dot(normal,eye)),2.);
    vec3 red=mix(vec3(.221,.004,.003),silk,.691);
    vec3 leaf=silk*vec3(1.671,1.41,1.121);
    vec3 c=mix(red,leaf,gold);
    float through=pow(max(.0,-s),1.292);
    float back=through*clearSun;
    float light=clearSun*max(.0,s);
    vec3 color=c*(.316+.243*abs(s)+.19*(n.g-.314)+light*1.272);
    color+=vec3(.541,.034,.004)*back*(1.-gold*.56);
    color+=vec3(.143,.067,.042)*rim*(.317+.483*n.g);
    color+=gold*vec3(.351,.173,.061)*pow(max(.0,dot(reflect(-eye,normal),uSun)),21.);
    color*=.561+.439*smoothstep(.0,.093,min(q,edge*4.));
    gl_FragColor=vec4(compress(aerial(color,vP)),1.);
    #include <colorspace_fragment>
  }
`;
export function silk(E){
  const {T}=E,M=new Masonry(),r=random(6471);
  const positions=[],rods=[],edges=[],uvs=[],indices=[];
  const nx=E.low?14:25,ny=E.low?18:32;
  const piers=[[-24.19,-23.74],[-24.19,-12.7],[-24.19,-1.9],[-24.19,10.2],[-24.19,23.02],
    [24.19,-23.74],[24.19,-11.9],[24.19,-1.8],[24.19,10.01],[24.19,23.02],[-13.24,26.81],
    [-15.05,-25.74],[-6.16,-25.74],[6.16,-25.74],[15.05,-25.74],[-29.24,47.83],[23.87,47.83],
    [-37.44,7.447],[37.44,-7.214]];
  for(const [x,y,z,w,h,a,wind,dip] of standards){
    const c=Math.cos(a),s=Math.sin(a);
    const place=(t,v,m=0)=>[x+c*w*t-s*m,y-h*v,z+s*w*t+c*m];
    const seed=r(0,11);
    const notch=r(.327,.719);
    const stain=r();
    const normal=local(-s,0,c);
    const edge=[];
    for(let i=0;i<=nx;i++){
      const u=i/nx;
      edge.push(.018+dip*Math.pow(Math.max(0,1-4.362*Math.abs(u-notch)),1.213)+r(.0,.138)*(i%3===0?1.714:.341)+.039*Math.sin(u*11.31+seed));
    }
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,f=j/ny;
      const k=positions.length/3;
      const p=place(u-.5,f);
      positions.push(...local(...p));rods.push(...normal,h);
      edges.push(seed,wind,edge[i],stain);uvs.push(u,1-f);
      const row=nx+1;
      if(j&&i)indices.push(k-row-1,k-row,k,k,k-1,k-row-1);
    }
    M.rod(place(-.62,0),place(.62,0),.064,bronze,.918,7);
    const at=piers.reduce((a,b)=>Math.hypot(a[0]-x,a[1]-z)<Math.hypot(b[0]-x,b[1]-z)?a:b);
    M.rod([at[0],y,at[1]],place(.0,0),.103,bronze,.721,6);
    for(const sign of [-1,1]){
      M.rod(place(.598*sign,0),place(.661*sign,0),.096,leaf,1.187,7,.006);
      M.rod(place(.46*sign,0),[at[0],y+.338*h,at[1]],.024,bronze,.97,4);
    }
    for(let j=0;j<8;j++)M.rod(place(.129*(j-3.5),-.013),place(.129*(j-3.5),.046),.029,leaf,1.113,5);
  }
  E.dress(M,'Gilded staves',false);
  const g=new T.BufferGeometry();
  for(const [name,data,size] of [['position',positions,3],['uv',uvs,2],['aRod',rods,4],['aTear',edges,4]]){
    g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  }
  g.setIndex(indices);g.computeBoundingSphere();g.boundingSphere.radius+=7;
  E.add(new T.Mesh(g,E.mat(clothVS,clothFS,{side:T.DoubleSide})),'Crimson standards');
}
