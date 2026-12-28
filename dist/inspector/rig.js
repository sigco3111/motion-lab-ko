var MotionRig=(()=>{var Y=Object.defineProperty;var se=Object.getOwnPropertyDescriptor;var le=Object.getOwnPropertyNames;var ce=Object.prototype.hasOwnProperty;var pe=(i,d)=>{for(var o in d)Y(i,o,{get:d[o],enumerable:!0})},de=(i,d,o,x)=>{if(d&&typeof d=="object"||typeof d=="function")for(let c of le(d))!ce.call(i,c)&&c!==o&&Y(i,c,{get:()=>d[c],enumerable:!(x=se(d,c))||x.enumerable});return i};var fe=i=>de(Y({},"__esModule",{value:!0}),i);var xe={};pe(xe,{createRigView:()=>ue});function ue(i,d,o,{overlay:x=!1}={}){o=o.scene??o;let c=[],m=new Set;if(o.traverse(e=>{if(!(!e.isSkinnedMesh||!e.skeleton||!e.material||e.userData?.rigHelper)){c.push(e);for(let t of e.skeleton.bones)m.add(t)}}),o.isSkinnedMesh&&o.parent)for(let e of o.parent.children)e!==o&&e.isSkinnedMesh&&e.skeleton===o.skeleton&&!e.userData?.rigHelper&&c.push(e);let w=()=>new i.Vector3,_=/helper|marker|(?:^|_)ik(?:$|_)|aimtarget|aimpoint|polevector|sockettarget|contactpad|^rootmotion|(?:^|_)end(?:site)?$|^(?:left|right)?(?:lid|eye|lash|iris|naris|rim|gastrocnemius|vastus|gular|diaphragm)/i,I=/claw|spur|finger|digit|frill|tongue|toe|tail|ear|pennant|streamer|mandible|bell|throat|jaw|fang|thumb|pinky|phalange/i,D=new Map;for(let e of m){let t=e.name||"";if(_.test(t)||e.userData?.rigHelper)continue;let n=I.test(t),r=/^(?:hips|pelvis|prosoma|carriage|chest|head|skull|mask)$/i.test(t)||/wingsocket|wingwrist/i.test(t),u=r?1.22:/claw|spur|tongue|toe|pennant|streamer/i.test(t)?.53:n?.69:/neck|spine/i.test(t)?.87:1;D.set(e,{bone:e,hub:r,detail:n,radius:u,point:w(),distance:0,x:0,y:0,pin:0,fade:1})}let y=[...D.values()],S=[];for(let e of y){let t=e.bone.parent;for(;t&&!D.has(t);)t=t.parent;let n=D.get(t);n&&S.push({a:n,b:e,node:!1,order:0}),S.push({a:e,b:e,node:!0,order:0})}let k={value:new i.Vector4},F={value:new i.Vector4},g=ge(i,S.length,k,F,x),v=new i.Group;v.name="Rig \xB7 radiograph",v.renderOrder=32765,v.add(g.mesh),d.add(v),v.visible=!1;let f=!1,l=0,h=0,b=!1,M=!1,R=[],P=new Map;function O(e){if(P.has(e))return P.get(e);let t=e.clone(),n=e.customProgramCacheKey();return t.transparent=!0,t.forceSinglePass=!0,t.depthWrite=!1,t.depthTest=!0,t.depthFunc=i.LessEqualDepth,t.onBeforeCompile=function(r,u){e.onBeforeCompile.call(this,r,u),me(r,k)},t.customProgramCacheKey=()=>n+"|rig-radiograph-1",P.set(e,t),t}function H(e){let t=e.material,n=Array.isArray(t)?t.map(O):O(t),r=e.customDepthMaterial?.clone()??new i.MeshDepthMaterial;e.customDepthMaterial&&(r.onBeforeCompile=e.customDepthMaterial.onBeforeCompile,r.customProgramCacheKey=e.customDepthMaterial.customProgramCacheKey.bind(e.customDepthMaterial));let u=Array.isArray(t)?t[0]:t;r.side=u.side,r.alphaTest=u.alphaTest,u.alphaTest&&(r.map=u.map,r.alphaMap=u.alphaMap),r.depthWrite=!0,r.transparent=!0,r.forceSinglePass=!0,r.colorWrite=!1;let p=new i.SkinnedMesh(e.geometry,r);return p.name="Rig \xB7 nearest surface",p.userData.rigHelper=!0,p.frustumCulled=!1,p.skeleton=e.skeleton,p.bindMatrix.copy(e.bindMatrix),p.bindMatrixInverse.copy(e.bindMatrixInverse),p.bindMode=e.bindMode,p.morphTargetInfluences=e.morphTargetInfluences,p.morphTargetDictionary=e.morphTargetDictionary,p.layers.mask=e.layers.mask,p.renderOrder=-32e3,p.raycast=()=>{},{o:e,source:t,glass:n,mask:p,depth:r}}function $(){if(!b){if(x){b=!0;return}if(!R.length)for(let e of c)R.push(H(e));for(let{o:e,glass:t,mask:n,source:r}of R)e.rigSource=r,e.material=t,e.add(n);b=!0}}function q(){if(b){for(let{o:e,source:t,glass:n,mask:r}of R)e.material===n&&(e.material=t),delete e.rigSource,delete e.rigAmount,r.removeFromParent();v.visible=b=!1}}function E(e){return f=!M&&!!y.length&&!!e,f}async function ie(e,t,n=!0){if(M||!y.length)return;let r=b,u;try{$();let C=new i.Group;C.children.push(...c,g.mesh),u=(e.compileAsync??e.compile).call(e,C,t,d)}finally{r||q()}if(await u,!n||f||b||M||e.getRenderTarget())return;let p=e.getScissor(new i.Vector4),j=e.getScissorTest();try{f=!0,G(1,t),e.setScissor(0,0,2,2),e.setScissorTest(!0),e.render(d,t)}finally{e.setScissor(p),e.setScissorTest(j),q(),f=!1,l=h=0}}function G(e,t){if(M||!f&&!l)return;if(l=Math.max(0,Math.min(1,l+Math.max(0,e||0)*(f?1.37:-1.78))),h=l*l*(3-2*l),!l){q();return}if($(),!x)for(let a of c)a.rigAmount=h;if(t.updateWorldMatrix(!0,!1),o.isSkinnedMesh){o.updateWorldMatrix(!0,!1);for(let a of m)m.has(a.parent)||a.updateWorldMatrix(!0,!0)}else o.updateWorldMatrix(!0,!0);let n=t.matrixWorldInverse.elements,r=t.projectionMatrix.elements,u=t.aspect||r[5]/r[0],p=1/0,j=-1/0,C=1/0,z=-1/0;for(let a of y){let s=a.point.setFromMatrixPosition(a.bone.matrixWorld);a.distance=-(n[2]*s.x+n[6]*s.y+n[10]*s.z+n[14]);let A=t.isPerspectiveCamera?.5*r[5]/Math.max(.001,a.distance):.5*r[5];a.x=(n[0]*s.x+n[4]*s.y+n[8]*s.z+n[12])*A,a.y=(n[1]*s.x+n[5]*s.y+n[9]*s.z+n[13])*A,p=Math.min(p,s.y),j=Math.max(j,s.y),C=Math.min(C,a.distance),z=Math.max(z,a.distance)}v.visible=z>0&&c.some(a=>a.visible);for(let a=o;a&&v.visible;a=a.parent)v.visible=a.visible;if(!v.visible)return;let J=Math.max(1e-4,j-p),Q=Math.max(1e-4,2*(t.isPerspectiveCamera?.5*(C+z):1)/r[5]),B=Math.max(.17*Q,z-C);F.value.set((C+z)*.5,1/B,Q,t.isPerspectiveCamera?1:0),k.value.set(j+(.34-h*1.68)*J,1/J,h,u);let V=Math.min(1,Math.sqrt(Math.max(.44,u)))*(y.length>80?.91:1)*(x?1.16:1),ne=(C+z)*.5;for(let a of y){let s=1,A=.00427*V*a.radius,U=t.isPerspectiveCamera?Math.max(.87,Math.min(1.17,1+(ne-a.distance)/B*.3)):1,L=A*U,ee=L+.0095*V;for(let W of y){if(W===a)continue;let K=W.x-a.x,N=W.y-a.y;if(Math.abs(K)>ee||Math.abs(N)>ee)continue;let te=Math.sqrt(K*K+N*N)/Math.max(1e-5,L+.00427*V*W.radius);if(te>1.54)continue;let oe=Math.max(0,Math.min(1,.56+(W.radius-a.radius)*1.6+(a.distance-W.distance)/B*5)),X=Math.max(0,Math.min(1,(te-.23)/1.31));s=Math.min(s,1-oe*(1-X*X*(3-2*X)))}a.fade=(a.hub?.43:a.detail?.15:.23)+(a.hub?.57:a.detail?.85:.77)*s,a.pin=L*(.53+.47*s)}let T=0;for(let a of S){let{a:s,b:A,node:U}=a;a.order=(s.distance+A.distance)*.5-(U?.024*B:0),a.length=U?0:Math.hypot(s.x-A.x,s.y-A.y)}S.sort((a,s)=>s.order-a.order);for(let a of S)!a.node&&a.length<2e-4||g.write(a,T++,V);g.submit(T)}function re(){if(!M){q(),d.remove(v),g.dispose();for(let e of P.values())e.dispose();for(let e of R)e.depth.dispose();f=!1,l=h=0,M=!0}}return{set:E,toggle:()=>E(!f),update:G,prime:ie,dispose:re,get active(){return f},get weight(){return h},get count(){return y.length},get total(){return m.size}}}var Z=`
  uniform vec4 uRigScan;
  float rigHeight(float y){return (y-uRigScan.x)*uRigScan.y;}
  float rigFade(float h) {
    return max(smoothstep(-.201,.195,h)*smoothstep(.0,.122,uRigScan.z),smoothstep(.86,1.,uRigScan.z));
  }
  float rigFlash(float h){
    return (exp(-abs(h)*82.)*.83+.28*exp(-abs(h)*13.))*4.*uRigScan.z*(1.-uRigScan.z);
  }
`;function me(i,d){let o="#include <project_vertex>",x=`varying vec3 vRigView; varying float vRigAltitude;
`;if(!i.vertexShader.includes(o))return;i.uniforms.uRigScan=d,i.vertexShader=x+i.vertexShader.replace(o,o+`
vRigView=-mvPosition.xyz;vRigAltitude=(modelMatrix*vec4(transformed,1.)).y;`);let c=i.fragmentShader,m=c.includes("normal_fragment_begin"),w=c.lastIndexOf("}");i.fragmentShader=x+Z+c.slice(0,w)+`
    {
      vec3 N=${m?"normalize(normal)":"normalize(cross(dFdx(vRigView),dFdy(vRigView)))"};
      vec3 E=normalize(vRigView);
      float high=rigHeight(vRigAltitude);
      float w=rigFade(high);
      float shine=rigFlash(high);
      float m=1.-clamp(abs(dot(N,E)),0.,1.);
      float rim=m*m*(.44+.56*m);
      float key=max(0.,dot(N,vec3(-.601,.739,.294)));
      float luma=dot(gl_FragColor.rgb,vec3(.2126,.7152,.0722));
      vec3 dye=vec3(.009,.036,.099)+vec3(.042,.134,.225)*luma;
      dye+=vec3(.037,.112,.181)*key;
      dye+=vec3(.151,.397,.488)*rim+vec3(.38,.72,.92)*pow(m,8.);
      dye+=gl_FragColor.rgb*.079;
      vec3 col=mix(gl_FragColor.rgb,dye,w)+vec3(.27,.798,.978)*shine;
      float alpha=mix(gl_FragColor.a,.856+.125*rim,w);
      gl_FragColor=vec4(col,alpha);
    }
  `+c.slice(w)}function ge(i,d,o,x,c){let m=new i.InstancedBufferGeometry;m.setAttribute("position",new i.BufferAttribute(new Float32Array([0,-1,0,1,-1,0,1,1,0,0,1,0]),3)),m.setIndex([0,1,2,0,2,3]);function w(F){let g=new i.InstancedBufferAttribute(new Float32Array(4*d),4);return g.setUsage(i.DynamicDrawUsage),m.setAttribute(F,g),g}let _=w("rigA"),I=w("rigB"),D=w("rigParams"),y=w("rigStyle"),S=new i.ShaderMaterial({uniforms:{uRigScan:o,uRigDepth:x,uRigOverlay:{value:+c}},vertexShader:ve,fragmentShader:he,depthTest:!1,depthWrite:!1,transparent:!0,toneMapped:!1,side:i.DoubleSide,forceSinglePass:!0}),k=new i.Mesh(m,S);return k.name="Rig \xB7 live joints",k.renderOrder=32765,k.frustumCulled=!1,k.raycast=()=>{},{mesh:k,write(F,g,v){let{a:f,b:l,node:h,length:b}=F,M=f.point,R=l.point,P=Math.min(1,Math.max(.45,b*44)),O=h?l.pin:.00258*v*P*l.radius,H=h?l.fade:Math.min(1,b/(.008*v))*(.46+.54*Math.max(f.fade,l.fade));_.setXYZW(g,M.x,M.y,M.z,f.distance),I.setXYZW(g,R.x,R.y,R.z,l.distance),D.setXYZW(g,h?1:0,O,h?+l.hub:f.pin,h?+l.detail:l.pin),y.setXYZW(g,H,l.radius,f.fade,l.fade)},submit(F){_.needsUpdate=I.needsUpdate=D.needsUpdate=y.needsUpdate=!0,m.instanceCount=F},dispose(){m.dispose(),S.dispose()}}}var ae=`
  uniform vec4 uRigDepth;
  uniform float uRigOverlay;
  varying vec2 vCoord;
  varying vec4 vLine;
  varying vec4 vFlags;
  varying vec4 vStyle;
  varying vec4 vRange;
`,ve=ae+Z+`
  attribute vec4 rigA;
  attribute vec4 rigB;
  attribute vec4 rigParams;
  attribute vec4 rigStyle;
  void main(){
    vec4 a=projectionMatrix*viewMatrix*vec4(rigA.xyz,1.);
    vec4 b=projectionMatrix*viewMatrix*vec4(rigB.xyz,1.);
    if(a.w<=.0001||b.w<=.0001){gl_Position=vec4(3.,3.,3.,1.);return;}
    vec2 metric=vec2(uRigScan.w,1.)*.5;
    vec2 p=a.xy/a.w*metric;
    vec2 q=b.xy/b.w*metric;
    vec2 d=q-p;
    float len=length(d);
    vec2 dir=len>.00001?d/len:vec2(1.,0.);
    float node=rigParams.x;
    vec2 perspective=clamp(.5*uRigDepth.z*projectionMatrix[1][1]/vec2(a.w,b.w),vec2(.65),vec2(1.34));
    vec2 r=rigParams.y*mix(perspective,vec2(1.),node);
    float pad=max(max(r.x,r.y)*2.8,.010);
    vec2 uv=vec2(mix(-pad,len+pad,position.x),position.y*pad);
    vec2 pt=p+dir*uv.x+vec2(-dir.y,dir.x)*uv.y;
    gl_Position=vec4(pt/metric,0.,1.);
    vCoord=uv;
    vLine=vec4(len,r.x,r.y,node);
    vFlags=rigParams;
    vStyle=rigStyle;
    vRange=vec4(rigA.w,rigB.w,rigA.y,rigB.y);
  }`,he=ae+Z+`
  void main(){
    float len=vLine.x;
    float joint=vLine.w;
    float t=clamp(vCoord.x/max(.00005,len),0.,1.);
    float z=mix(vRange.x,vRange.y,t);
    float h=rigHeight(mix(vRange.z,vRange.w,t));
    float reveal=rigFade(h);
    if(reveal<.001)discard;
    float front=clamp(.5-(z-uRigDepth.x)*uRigDepth.y,0.,1.);
    float importance=smoothstep(.45,1.,vStyle.y);
    float hub=vFlags.z;
    float fade=(.804+.19*front+.082*uRigOverlay)*vStyle.x;
    float pixel=length(vec2(dFdx(vCoord.x),dFdy(vCoord.x)));
    float base=mix(vLine.y,vLine.z,t);
    float small=(.48+.23*importance+.15*uRigOverlay)*pixel;
    float pinSize=(.97+.82*importance+.3*hub+.32*uRigOverlay)*pixel;
    float r=max(base,mix(small,pinSize*mix(.51,1.,vStyle.x),joint));
    float taper=.31+.69*min(t/.195,(1.-t)/.805);
    float radius=mix(max(small,r*taper),r,joint);
    vec2 p=vCoord-vec2(t*len,0.);
    float d=length(p);
    float core=1.-smoothstep(-.57*pixel,.57*pixel,d-radius);
    float border=(.68+.22*uRigOverlay)*pixel;
    float outline=1.-smoothstep(border-.53*pixel,border+.53*pixel,d-radius);
    float halo=.125*exp(-1.63*max(0.,d-radius)/max(.84*r,pixel));
    float peak=rigFlash(h);
    vec3 dark=vec3(.005,.049,.099);
    vec3 frost=mix(vec3(.20,.659,.836),vec3(.47,.943,1.),front);
    vec3 white=mix(vec3(.67,.928,.977),vec3(1.,1.,1.),front);
    frost=mix(frost,vec3(.38,1.,.714),uRigOverlay);
    white=mix(white,vec3(.851,1.,.932),uRigOverlay);
    vec3 stroke;
    if(joint>.5){
      float q=d/r;
      vec2 U=p/r;
      float roundness=sqrt(max(.0,1.-q*q));
      float gloss=max(.0,dot(vec3(U,roundness),vec3(-.34,.51,.79)));
      float ring=smoothstep(.60,.91,q);
      float pin=1.-smoothstep(.32,.61,q);
      stroke=frost*(.46+.47*gloss)+vec3(.43,.42,.36)*pin+.53*pow(gloss,8.);
      stroke=mix(stroke,white,ring);
      stroke=mix(stroke,mix(vec3(1.,.647,.26),vec3(1.,.943,.762),pin),hub*(1.-ring));
    }else{
      float side=clamp(p.y/max(radius,pixel),-1.,1.);
      float lobe=.41+.33*(1.-abs(side))+.17*side;
      float glint=1.-smoothstep(.0,.38,abs(side-.11));
      stroke=mix(frost*lobe,white,.65+.19*glint+.09*importance-.29*uRigOverlay);
      stroke+=.125*(1.-smoothstep(.0,.11,abs(t-.195)));
    }
    float alpha=mix(halo*vStyle.x,min(fade,1.),outline);
    if(joint<.5){
      // Keep both anchor circles complete even on a steep trajectory
      // where the nearer half of a shaft sorts ahead of its endpoint.
      float gap=min(length(vCoord)-vFlags.z,length(vCoord-vec2(len,0.))-vFlags.w);
      alpha*=smoothstep(.18*pixel,1.22*pixel,gap);
    }
    vec3 col=mix(vec3(.05,.625,1.),dark,outline);
    col=mix(col,stroke+peak*.51,core);
    gl_FragColor=vec4(col,alpha*reveal);
  }`;return fe(xe);})();
