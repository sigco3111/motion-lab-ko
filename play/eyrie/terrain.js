import {SIZE,N,PITCH,LAVA,elevation} from './relief.js';
import {sea} from './light.js';

export function rim(E){
  const {T,mesh,material,materials}=E;
  // The outer four sides share their first ring with the physical mesh.
  // Successive rings follow the ridgelines until the cloud inversion.
  const layers=38;
  const points=[],faces=[];
  for(let j=0;j<=layers;j++){
    const k=j/layers,f=1+k*.411+k*k*1.139;
    for(let i=0;i<4*N;i++){
      const offset=(i%N)*PITCH-SIZE;
      const c=Math.floor(i/N);
      const x=f*(c===0?offset:c===1?SIZE:c===2?-offset:-SIZE);
      const z=f*(c===0?-SIZE:c===1?offset:c===2?SIZE:-offset);
      points.push(x,elevation(x,z),z);
      if(j<layers){
        const n=i+j*4*N,r=(i+1)%(4*N)+j*4*N;
        faces.push(n,r,n+4*N,n+4*N,r,r+4*N);
      }
    }
  }
  const shell=new T.BufferGeometry();
  shell.setAttribute('position',new T.Float32BufferAttribute(points,3));
  shell.setIndex(faces);shell.computeVertexNormals();
  mesh(shell,materials.land,'Outer caldera');
  const lava=new T.CircleGeometry(437,112);
  lava.rotateX(-Math.PI*.5);lava.translate(0,LAVA,0);
  const heat=material(`
    varying vec3 vP;
    void main(){
      vP=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }
  `,sea+`
    varying vec3 vP;
    uniform sampler2D uAsh;
    void main(){
      vec2 p=vP.xz;
      vec2 wind=vec2(.212,.638)*uTime;
      vec2 uv=(p-wind)/54.;
      vec4 macro=strata(uv*.48);
      vec4 c=strata((p-wind*.5)/17.);
      vec2 flow=.056*(macro.rg-.5)+.033*(c.rg-.5);
      vec4 bands=strata(uv*1.41+flow);
      vec4 fire=strata(uv*3.93+flow*1.7);
      float scale=lum(texture2D(uAsh,p*.131+flow).rgb);
      float river=bands.r*.737+fire.g*.19+c.g*.26+macro.r*.218-.298*scale;
      float core=smoothstep(.698,.894,river);
      float surface=1.-smoothstep(.02,.11,abs(river-.712));
      float cracks=1.-smoothstep(.012,.047,abs(fire.r-.411));
      float flames=clamp(core+.324*surface+.413*cracks*smoothstep(.31,.75,river),0.,1.);
      vec3 plate=vec3(.025,.022,.028)*(.47+5.11*scale);
      vec3 molten=vec3(1.611,.103,.0037)*pow(flames,1.93);
      molten+=vec3(.053,.013,.002)*(.53+.718*macro.r);
      molten+=vec3(.93,.612,.118)*pow(core,4.1)*smoothstep(.31,.871,fire.r);
      vec3 color=drift(plate+molten,vP);
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }
  `);
  const pool=mesh(lava,heat,'Veins of fire',false);
  pool.renderOrder=4;
}
