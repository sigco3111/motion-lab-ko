'use strict'
// The indigo costume has packed occlusion, roughness and metalness, plus
// a tangent-space weave. Keep the measured softbox falloff and recover
// their different responses on fabric, lacquer, skin and steel.
window.MotionWardrobe = function(shader,material,profile,orbit){
  if(!material.map||!material.normalMap||!material.roughnessMap)return
  shader.uniforms.mlOrbit=orbit
  shader.uniforms.mlNorm={value:material.normalMap}
  shader.uniforms.mlScale={value:material.normalScale}
  shader.uniforms.mlFinish={value:material.roughnessMap}
  const link='varying vec3 mlView; varying float mlSteel;\n'
  // On the Dawn performance, the blade shares Haze's UV atlas. Its
  // iron, lacquer, honed steel, bevel, edge and spine are six swatches.
  const blade=profile==='eclipse'?`
    vec2 pix=floor(uv*4096.);
    if(all(equal(pix,vec2(32.,1433.))))mlSteel=.21;
    if(all(equal(pix,vec2(3744.,1232.))))mlSteel=.32;
    if(all(equal(pix,vec2(3774.,2474.))))mlSteel=.62;
    if(all(equal(pix,vec2(640.,187.))))mlSteel=.87;
    if(all(equal(pix,vec2(4031.,711.))))mlSteel=1.;
    if(all(equal(pix,vec2(3781.,2530.))))mlSteel=.18;
  `:''
  shader.vertexShader=link+shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\nmlView=mvPosition.xyz;mlSteel=0.;\n'+blade)
  shader.fragmentShader=link+`
    uniform sampler2D mlNorm;
    uniform sampler2D mlFinish;
    uniform vec2 mlScale;
    uniform float mlOrbit;
    vec3 microNormal(vec3 n,vec2 st){
      vec3 a=dFdx(mlView),b=dFdy(mlView);
      vec3 u=cross(b,n),v=cross(n,a);
      vec2 x=dFdx(st),y=dFdy(st);
      vec3 s=x.x*u+y.x*v;
      vec3 t=x.y*u+y.y*v;
      float energy=max(dot(s,s),dot(t,t));
      vec3 tangent=texture2D(mlNorm,st).xyz*2.-1.;
      tangent.xy*=mlScale;
      vec3 detail=(s*tangent.x+t*tangent.y)*inversesqrt(max(1.e-18,energy));
      return normalize(n+detail*(.24+.33*mlOrbit));
    }
    vec3 dyes(vec3 col,vec3 n,vec2 st){
      vec3 response=texture2D(mlFinish,st).rgb;
      float rough=response.g;
      float gilt=smoothstep(.10,.47,response.b);
      float skin=smoothstep(.31,.56,col.g)*(1.-gilt);
      float silk=smoothstep(.035,.119,col.b-col.r)*(1.-smoothstep(.26,.4,col.r));
      float red=smoothstep(.095,.256,col.r-col.g)*(1.-smoothstep(.22,.37,col.g));
      float rim=pow(1.-clamp(abs(n.z),0.,1.),3.);
      float lambert=clamp(dot(n,normalize(vec3(-.47,.84,.73)))*.56+.44,0.,1.);
      vec3 diffuse=col*mix(vec3(.59,.61,.69),vec3(1.13,1.1,1.075),lambert);
      diffuse*=mix(.80,1.,response.r);
      diffuse*=1.+silk*vec3(-.035,.024,.05)+red*vec3(.11,.025,.033)+skin*vec3(.0,.061,.082);
      float roughness=mix(74.,9.,rough);
      float key=pow(max(dot(n,normalize(vec3(-.37,.63,.82))),0.),roughness);
      float kick=pow(max(dot(n,normalize(vec3(.64,.21,.88))),0.),roughness*1.27);
      float reflectance=.022+skin*.044+gilt*.195+smoothstep(.28,.62,1.-rough)*.035;
      vec3 rgb=diffuse+(key+.57*kick)*reflectance*mix(vec3(.84,.92,1.),vec3(1.,.82,.55),gilt);
      rgb+=vec3(.015,.012,.013)+vec3(.025,.01,.014)*red;
      float left=smoothstep(.07,.91,-n.x+.42*n.y);
      float right=smoothstep(.04,.92,n.x+.23*n.y);
      rgb+=rim*(.24+.76*mlOrbit)*(left*vec3(.27,.20,.125)+right*vec3(.16,.243,.27));
      if(mlSteel>.01){
        float edge=smoothstep(.28,.94,mlSteel);
        float glint=pow(max(dot(n,normalize(vec3(.72,.42,.46))),0.),39.);
        float shine=.08+.27*edge;
        vec3 metal=col*vec3(.71,.778,.879)*(.68+.24*lambert+.12*edge);
        metal+=vec3(1.,.964,.935)*shine*(glint+key+.94*kick+.32*rim);
        rgb=mix(rgb,metal,smoothstep(.01,.15,mlSteel));
      }
      return rgb;
    }
  `+shader.fragmentShader.replace('rgb=mix(rgb,shaded,mlSoft);',
       'rgb=dyes(col,microNormal(n,vMapUv),vMapUv);')
}
