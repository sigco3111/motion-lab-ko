// SIROCCO / The Weir • environment measurements in metres, Y up, Z forward.
export const PI=Math.PI,TAU=PI*2;
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const mix=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
export function sequence(n){
  const rng=()=>{
    n=(n+0x6d2b79f5)|0;
    let i=Math.imul(n^(n>>>15),n|1);
    i^=i+Math.imul(i^(i>>>7),i|61);
    return ((i^(i>>>14))>>>0)/4294967296;
  };
  return (a=0,b=1)=>mix(a,b,rng());
}

const table=(()=>{const pick=sequence(278);return Float32Array.from({length:65536},()=>pick(-1,1))})();
export function noise(x,y){
  const ix=Math.floor(x),iy=Math.floor(y),a=ix&255,b=ix+1&255,c=(iy&255)<<8,d=(iy+1&255)<<8;
  const u=smooth(0,1,x-ix),v=smooth(0,1,y-iy);
  return mix(mix(table[a+c],table[b+c],u),mix(table[a+d],table[b+d],u),v);
}
export function fractal(x,z){
  return noise(x,z)*.57+noise(x*1.971+12,z*2.013+4)*.248+
    noise(x*3.87,z*4.11)*.127+noise(x*8.21+9,z*8.14)*.055;
}
export const LAVA=-29.6, SIZE=420, PITCH=2, N=SIZE*2/PITCH;
export const SUN=[-.724,.47,.505];
const gates=[
  ['Dawn',         0, 24, 124,  .10, 23],
  ['The Needle', 167, 48, 186, 1.83, 24],
  ['Old Salt',   204, 27, -89, 3.53, 21],
  ['Zenith',       8, 62,-229, 4.62, 26],
  ['Clepsydra', -192, 42, -62, 5.97, 23]
];

export function flightGates(T){
  return gates.map(([name,x,y,z,yaw,radius],index)=>({
    index,name,center:new T.Vector3(x,y,z),normal:new T.Vector3(Math.sin(yaw),0,Math.cos(yaw)),
    yaw,radius
  }));
}

// Ridge spine and compact buttresses. Elliptical footprints are warped into
// the same incised channels that carve the lower volcanic bench.
const domes=[
  [-123,77,42,62,84], [86,62,32,33,57], [75,-92,48,46,91],
  [-75,-109,31,36,96],[-243,100,54,69,96],[301,81,60,72,96],
  [285,-231,82,63,131],[-304,-213,69,73,130],[-63,284,64,81,95],
  [127,-288,75,87,93],[-308,-60,48,97,81],[-69,-70,18,21,31]
];
const feet=gates.flatMap(([,x,y,z,a,w])=>[-1,1].map(s=>[x+s*(w+9)*Math.cos(a),z-s*(w+9)*Math.sin(a),y,w]));
export function elevation(x,z,r=Math.hypot(x,z)){
  if(r<=54)return 0;
  const ax=x*.013+5,az=z*.013-9;
  const m=fractal(ax,az),n=fractal(az+3,ax-8),h=noise(x*.139,z*.139);
  const shelf=smooth(54,64+9*(.5+m),r);
  const u=x+12*n+3.9*h,w=z+15*m+3*noise(az*9,ax*8);
  const flow=fractal(.0081*u+3.1,.0081*w);
  const crag=fractal(.041*w,.041*u);
  let peak=0;
  for(let i=0;i<domes.length;i++){
    const [cx,cz,rx,rz,height]=domes[i];
    const d2=((u-cx)/rx)**2+((w-cz)/rz)**2;
    if(d2<2.6)peak=Math.max(peak,height*(1-smooth(.01,1.44,Math.sqrt(d2))));
  }
  let base=-17.4 + 26*m + 8*n + 7*crag + 2.21*h;
  const vein=1-smooth(.011,.132,Math.abs(flow));
  base-=vein*17;
  let y=base+peak*(1+crag*.3+h*.067);
  for(let i=0;i<feet.length;i++){
    const [cx,cz,height,span]=feet[i];
    const d2=((u-cx)/(span*.99))**2+((w-cz)/(span*.97))**2;
    if(d2<2.25)y=Math.max(y,mix(-43,height-19+12*crag,1-smooth(.024,1.47,Math.sqrt(d2))));
  }
  // Keep the opening under every keystone free, including a lead-in on both sides.
  for(let i=0;i<gates.length;i++){
    const [,cx,cy,cz,yaw,R]=gates[i];
    const dx=x-cx,dz=z-cz;
    if(Math.abs(dx)>102||Math.abs(dz)>102)continue;
    const flank=dx*Math.cos(yaw)-dz*Math.sin(yaw),along=dx*Math.sin(yaw)+dz*Math.cos(yaw);
    const cap=Math.max(0,Math.abs(flank)-R*.91)*3.7+Math.max(0,Math.abs(along)-28)*.68;
    y=Math.min(y,cy-R-4+cap);
  }
  // Remote walls frame the caldera. Keep some low passes open to the horizon.
  if(r>308){
    const rim=smooth(309,456,r)*(18+18*fractal(.004*w,.004*u)+31*fractal(.005*u,.005*w));
    y+=rim+smooth(378,570,r)*(1+Math.max(0,crag)*25);
    y-=smooth(506,996,r)*277;
  }
  if(r<79)y=mix(0,y,shelf)+smooth(54,60,r)*(1-smooth(60,71,r))*(2.03*h+.79*n);
  return y;
}

// An indexed height field and its exact triangle query share the same diagonal.
// The molten surface in the channels acts as a separate floor.
export function highlands(T){
  const count=(N+1)*(N+1),pos=new Float32Array(count*3),relief=new Float32Array(count);
  const faces=new Uint32Array(N*N*6);
  let maxY=-Infinity;
  let k=0;
  for(let j=0;j<=N;j++){
    const z=j*PITCH-SIZE;
    for(let i=0;i<=N;i++){
      const x=i*PITCH-SIZE,g=j*(N+1)+i;
      const h=elevation(x,z);
      pos[3*g]=x;pos[3*g+1]=relief[g]=h;pos[3*g+2]=z;
      maxY=Math.max(maxY,h);
      if(i<N&&j<N){
        const n=g+N+1;
        faces[k++]=g;faces[k++]=n;faces[k++]=g+1;
        faces[k++]=n;faces[k++]=n+1;faces[k++]=g+1;
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(pos,3));
  geometry.setIndex(new T.BufferAttribute(faces,1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  function bedAt(x,z){
    const m=clamp((x+SIZE)/PITCH,0,N-.00001),n=clamp((z+SIZE)/PITCH,0,N-.00001);
    const i=m|0,j=n|0,k=i+j*(N+1),u=m-i,v=n-j;
    const b=relief[k+1],c=relief[k+N+1];
    if(u+v<1)return (1-u-v)*relief[k]+b*u+c*v;
    return (u+v-1)*relief[k+N+2]+b*(1-v)+c*(1-u);
  }
  const heightAt=(x,z)=>Math.max(LAVA,bedAt(x,z));
  return {geometry,heightAt,bedAt,relief,maxY};
}
