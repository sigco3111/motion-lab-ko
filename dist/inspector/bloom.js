'use strict'
// A display-referred lens for the fire study. The masks come from the live
// camera after MSAA resolve, before the joint overlay. No video or readback.
class MotionBloom {
  constructor(){
    this.scene=new T.Scene()
    this.eye=new T.OrthographicCamera(-1,1,1,-1,0,1)
    this.targets=Array.from({length:3},()=>new T.WebGLRenderTarget(1,1,
      {depthBuffer:false,stencilBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter}))
    const u=this.u={source:{value:null},stride:{value:new T.Vector2()},nearHalo:{value:null},farHalo:{value:null},
      grade:{value:new T.Vector3()},sun:{value:0},film:{value:0}}
    const material=code=>new T.ShaderMaterial({uniforms:u,depthTest:false,depthWrite:false,
      toneMapped:false,blending:T.NoBlending,
      vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:'varying vec2 p;uniform sampler2D source,nearHalo,farHalo;uniform vec2 stride;uniform vec3 grade;'+code})
    // Separate white-hot flame from amber coals. Keeping separate masks
    // prevents the whole pale wing or studio from contributing to the glow.
    this.mask=material(`
      vec3 light(vec2 q){
        vec3 c=texture2D(source,q).rgb;
        float hot=smoothstep(.78,.991,c.r)*smoothstep(.46,.87,c.g);
        float core=smoothstep(.53,.965,c.b);
        float spark=smoothstep(.92,.998,c.r)*smoothstep(.31,.92,c.g)*(1.-core);
        return vec3(hot*core,hot*(1.-core),spark);
      }
      void main(){
        vec2 d=stride;
        gl_FragColor=vec4(.25*(light(p+d)+light(p-d)+light(p+vec2(d.x,-d.y))+light(p+vec2(-d.x,d.y))),1.);
      }`)
    this.blur=material(`
      void main(){
        vec3 t=.204164*texture2D(source,p).rgb;
        t+=.304005*(texture2D(source,p+stride*1.40733).rgb+texture2D(source,p-stride*1.40733).rgb);
        t+=.093913*(texture2D(source,p+stride*3.29421).rgb+texture2D(source,p-stride*3.29421).rgb);
        gl_FragColor=vec4(t,1.);
      }`)
    this.compose=material(`
      uniform float sun,film;
      void main(){
        vec4 src=texture2D(source,p);
        vec3 n=texture2D(nearHalo,p).rgb;
        vec3 f=texture2D(farHalo,p).rgb;
        // Match studio display grading away from the flame, retain actual
        // white at its core, then blend the two scattering scales over the
        // premultiplied subject and transparent floor.
        vec3 c=src.rgb*grade.x*grade.y+.5*src.a*(1.-grade.y);
        c=mix(vec3(dot(c,vec3(.213,.715,.072))),c,grade.z);
        float jet=smoothstep(.68,.972,min(src.r,min(src.g,src.b)));
        float coal=smoothstep(.84,.995,src.r)*smoothstep(.755,.965,src.g)*(1.-jet);
        float shell=max(0.,src.a-.32)*smoothstep(.06,.36,src.r)*(1.-max(jet,coal));
        float sail=smoothstep(.17,.54,src.r-src.g);
        c+=shell*(mix(vec3(.279,.127,.104),vec3(.163,.101,.052),sail)*film+
           vec3(.15,.12,.071)*sun*smoothstep(.4,.75,src.r));
        c=mix(c,vec3(1.,.14+.817*pow(src.g,4.),.21+.27*src.b),coal*.72);
        float white=clamp(jet+coal*.68,0.,1.);
        float warmth=min(1.,2.14*max(0.,f.x-.34*f.y)+.071*f.y+.044*f.z);
        float corona=min(1.,1.74*max(0.,n.x-.052*n.y)+.28*n.y+.21*n.z);
        float heat=clamp(.92*warmth+.77*corona,0.,1.)*(1.-white*.95);
        vec3 amber=mix(vec3(1.,.30,.125),vec3(1.,.814,.765),smoothstep(.006,.14,n.x+.81*f.x));
        c+=heat*vec3(.86,.42,.29)*(src.a-c*.68);
        c=mix(c,amber,heat*(1.-src.a*.88));
        float a=mix(src.a,1.,heat);
        // Scatter a narrow sliver of white across the hottest boundary.
        float flare=smoothstep(.08,.78,n.x)*.82;
        c=mix(c,vec3(1.,1.,.995),max(jet,flare));
        a=mix(a,1.,flare);
        gl_FragColor=vec4(c,mix(a,1.,white));
      }`)
    this.plane=new T.Mesh(new T.PlaneGeometry(2,2),this.mask)
    this.plane.frustumCulled=false
    this.scene.add(this.plane)
  }
  apply(renderer,w,h,zoom,light,sun,film){
    const q=Math.max(1,Math.ceil(w/4)),s=Math.max(1,Math.ceil(h/4))
    if(this.capture?.image.width!==w||this.capture?.image.height!==h){
      this.capture?.dispose()
      this.capture=new T.FramebufferTexture(w,h)
      this.capture.magFilter=this.capture.minFilter=T.LinearFilter
      for(const t of this.targets)t.setSize(q,s)
    }
    renderer.copyFramebufferToTexture(this.capture)
    const target=renderer.getRenderTarget(),auto=renderer.autoClear
    const [a,b,c]=this.targets,u=this.u
    const pass=(shader,input,output,x=0,y=0)=>{
      this.plane.material=shader
      u.source.value=input
      u.stride.value.set(x/w,y/h)
      renderer.setRenderTarget(output)
      renderer.render(this.scene,this.eye)
    }
    const spread=h*Math.pow(zoom,.38)
    const small=Math.max(2.,spread*.0095),wide=Math.max(4.,spread*.025)
    try{
      renderer.autoClear=false
      pass(this.mask,this.capture,a,1,1)
      pass(this.blur,a.texture,b,small)
      pass(this.blur,b.texture,c,0,small)
      pass(this.blur,c.texture,b,wide*.74)
      pass(this.blur,b.texture,a,0,wide*.74)
      pass(this.blur,a.texture,b,wide)
      pass(this.blur,b.texture,a,0,wide)
      u.nearHalo.value=c.texture
      u.farHalo.value=a.texture
      u.sun.value=sun
      u.film.value=film
      u.grade.value.set(light.brightness??1,light.contrast??1,light.saturation??1)
      pass(this.compose,this.capture,target)
    }finally{
      renderer.setRenderTarget(target)
      renderer.autoClear=auto
    }
  }
  dispose(){
    this.capture?.dispose()
    this.plane.geometry.dispose()
    for(const r of [...this.targets,this.mask,this.blur,this.compose])r.dispose()
  }
}
