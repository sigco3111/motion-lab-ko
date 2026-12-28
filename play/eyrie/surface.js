import {sea} from './light.js';

function slopes(E){
  const {T,renderer,uniform:U,own}=E;
  // Bake two pairs of gradients. Sampling mip-filtered gradients avoids
  // alternating detail and shimmer in low passes over the landing court.
  const bake=(a,b,repeat)=>{
    const n=Math.max(a.image.width,b.image.width);
    const target=own(new T.WebGLRenderTarget(n,n,{
      minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter,
      generateMipmaps:true,depthBuffer:false,anisotropy:Math.min(4,renderer.capabilities.getMaxAnisotropy()),
      wrapS:repeat?T.MirroredRepeatWrapping:T.ClampToEdgeWrapping,
      wrapT:repeat?T.MirroredRepeatWrapping:T.ClampToEdgeWrapping
    }));
    const mat=new T.ShaderMaterial({
      uniforms:{a:{value:a},b:{value:b},n:{value:n}},
      vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`
        uniform sampler2D a,b;
        uniform float n;
        float f(sampler2D q,vec2 u){
          return dot(texture2D(q,u).rgb,vec3(.25,.65,.1));
        }
        vec2 slope(sampler2D q,vec2 uv){
          vec2 s=vec2(.95/n,0.);
          return vec2(f(q,uv-s)-f(q,uv+s),f(q,uv-s.yx)-f(q,uv+s.yx));
        }
        void main(){
          vec2 p=gl_FragCoord.xy/n;
          gl_FragColor=.5+2.8*vec4(slope(a,p),slope(b,p));
        }
      `
    });
    const quad=new T.Mesh(E.fullscreen,mat);quad.frustumCulled=false;
    const before=renderer.getRenderTarget();
    renderer.setRenderTarget(target);renderer.render(quad,new T.Camera());
    renderer.setRenderTarget(before);mat.dispose();
    return target.texture;
  };
  U.uGradient={value:bake(U.uAsh.value,U.uStone.value,true)};
  U.uEdges={value:bake(U.uCourt.value,U.uRelief.value,false)};
}

const vs=`
  #include <common>
  #include <shadowmap_pars_vertex>
  varying vec3 vP,vN;
  #ifndef LAND
    varying vec4 vF;
    attribute vec4 detail;
  #endif
  void main(){
    vP=position;vN=normal;
    #ifndef LAND
      vF=detail;
    #endif
    vec3 transformedNormal=normalMatrix*normal;
    vec4 worldPosition=vec4(position,1.);
    vec4 mvPosition=viewMatrix*worldPosition;
    gl_Position=projectionMatrix*mvPosition;
    #include <shadowmap_vertex>
  }
`;

const fs=`
  #include <common>
  #include <packing>
  #include <shadowmap_pars_fragment>
  varying vec3 vP,vN;
  #ifndef LAND
    varying vec4 vF;
  #endif
  uniform sampler2D uAsh,uStone,uCourt,uGradient,uEdges,uRelief,uAo;
  uniform vec4 uHull,uFeet[4],uBeacon[40];
  uniform vec2 uHeading;
`+sea+`
  float contactOcclusion(vec3 p){
    float visibility=1.;
    vec2 side=vec2(uHeading.y,-uHeading.x);
    vec2 anchor=p.xz-uHull.xz;
    vec2 q=vec2(dot(anchor,side),dot(anchor,uHeading));
    if(uHull.w>.001){
      float hull=exp2(-1.63*(sq(q.x/1.081)+sq((q.y-.683)/2.213)));
      float chest=exp2(-1.73*(sq(q.x/1.284)+sq((q.y-1.76)/1.239)));
      float tail=exp2(-1.97*(sq(q.x/.672)+sq((q.y+1.849)/1.314)));
      visibility*=1.-uHull.w*(.514*hull+.173*chest+.231*tail);
    }
    for(int i=0;i<4;i++){
      vec4 foot=uFeet[i];
      vec2 dx=p.xz-foot.xz;
      vec2 s=vec2(dot(dx,side),dot(dx,uHeading));
      vec2 local=s/vec2(.313,.392);
      float d=dot(local,local);
      float reach=1.-smoothstep(.08,1.36,abs(p.y-foot.y));
      visibility*=1.-foot.w*reach*(.637*exp2(-1.64*d)+.257*exp2(-.391*d));
    }
    return max(.075,visibility);
  }
  vec3 firelit(vec3 p,vec3 n,vec3 base){
    float energy=0.;
    float radial=dot(p.xz,p.xz);
    if(radial<32.*32.||radial>315.*315.||p.y>79.||p.y<-13.)return vec3(0.);
    for(int k=0;k<40;k++){
      vec4 source=uBeacon[k];
      vec3 delta=source.xyz-p;
      float q=dot(delta,delta);
      if(q<173.&&source.w>.0){
        float local=source.w*(1.-smoothstep(29.,173.,q));
        float toward=.341+.83*max(.0,dot(n,normalize(delta)));
        energy+=local*toward/(2.1+q);
      }
    }
    float flicker=.961+.052*sin(5.91*uTime+.214*p.x)+.034*sin(8.38*uTime+.33*p.y);
    return (base+.029)*vec3(12.047,3.628,.537)*energy*flicker;
  }
  float contact(){
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      DirectionalLightShadow light=directionalLightShadows[0];
      return getShadow(directionalShadowMap[0],light.shadowMapSize,light.shadowIntensity,
                       light.shadowBias,light.shadowRadius,vDirectionalShadowCoord[0]);
    #else
      return 1.;
    #endif
  }
  vec2 parity(vec2 pos){return sign(.5-fract(pos*.5));}
  vec3 bump(vec3 p,vec3 n,float h){
    vec3 a=dFdx(p),b=dFdy(p);
    vec3 axisA=cross(b,n),axisB=cross(n,a);
    float vol=dot(a,axisA);
    vec3 gradient=dFdx(h)*axisA+dFdy(h)*axisB;
    return normalize(max(1.e-12,abs(vol))*n-sign(vol)*gradient);
  }
  vec3 crag(vec3 p,vec3 n,out vec3 grad){
    vec3 m=pow(abs(n),vec3(4.));m/=max(.01,m.x+m.y+m.z);
    vec2 a=p.zy*vec2(.054,.046),b=p.xz*vec2(.096,.107),c=p.xy*vec2(.055,.046);
    vec3 base=texture2D(uStone,a).rgb*m.x+texture2D(uAsh,b).rgb*m.y+texture2D(uStone,c).rgb*m.z;
    vec2 ua=(texture2D(uGradient,a).zw-.5)*parity(a)*m.x;
    vec2 ub=(texture2D(uGradient,b).xy-.5)*parity(b)*m.y;
    vec2 uc=(texture2D(uGradient,c).zw-.5)*parity(c)*m.z;
    grad=vec3(ub.x+uc.x,ua.y+uc.y,ua.x+ub.y);
    return base;
  }
  // Offset the three closest cells of a triangular grid. Texture gradients
  // use the original position to preserve fine relief at cell boundaries.
  vec2 offset(vec2 p){
    return textureLod(uWeather,(p+.5)*.1337,0.).ba*.96;
  }
  vec3 shards(vec2 uv,out vec2 slope){
    vec2 x=mat2(1.,0.,-.57735,1.1547)*uv*.72;
    vec2 base=floor(x),l=fract(x);
    vec2 corner=vec2(step(1.,l.x+l.y));
    vec3 w=vec3(abs(1.-l.x-l.y),abs(l.x-corner.y),abs(l.y-corner.x));
    w*=w;w/=dot(w,vec3(1.));
    vec2 a=uv+offset(base+corner);
    vec2 b=uv+offset(base+vec2(1.,0.));
    vec2 c=uv+offset(base+vec2(0.,1.));
    vec2 dx=dFdx(uv),dy=dFdy(uv);
    vec3 stone=textureGrad(uAsh,a,dx,dy).rgb*w.x+textureGrad(uAsh,b,dx,dy).rgb*w.y+
               textureGrad(uAsh,c,dx,dy).rgb*w.z;
    slope=(textureGrad(uGradient,a,dx,dy).xy-.5)*parity(a)*w.x+
          (textureGrad(uGradient,b,dx,dy).xy-.5)*parity(b)*w.y+
          (textureGrad(uGradient,c,dx,dy).xy-.5)*parity(c)*w.z;
    return stone;
  }
  vec3 reflectSky(vec3 dir){
    float h=clamp(dir.y,.0,1.);
    float s=max(0.,dot(dir,uSun));
    return mix(vec3(.412,.526,.678),vec3(.087,.194,.319),h)+vec3(1.,.786,.499)*pow(s,6.);
  }
  vec3 illuminate(vec3 p,vec3 geo,vec3 n,vec3 albedo,float ao,float gloss,float metal){
    vec3 view=normalize(uEye-p);
    vec3 h=normalize(view+uSun);
    float nDotV=max(.0,dot(view,n));
    float nDotL=max(.0,dot(uSun,n));
    float glint=max(.0,dot(h,n));
    float sunShine=shade(p,geo);
    float body=contact();
    float cloud=.417+.65*cloudLight(overcast(p));
    float direct=cloud*sqrt(max(0.,sunShine))*body;
    vec3 sky=mix(vec3(.192,.137,.121),vec3(.435,.609,.843),.5+.5*n.y);
    vec3 indirect=sky*albedo*.619*ao*(.747+.253*body);
    vec3 diffuse=vec3(1.18,.873,.561)*albedo*nDotL*direct;
    float specular=pow(glint,mix(22.,199.,gloss));
    vec3 f0=mix(vec3(.039),vec3(.892,.628,.247),metal);
    vec3 fresnel=f0+(1.-f0)*pow(1.-nDotV,5.);
    vec3 spec=vec3(1.,.73,.431)*pow(nDotL,.5)*specular*direct*fresnel*(2.+gloss*13.);
    vec3 sheen=reflectSky(reflect(-view,n))*fresnel*gloss*ao;
    float nearHeat=1.-smoothstep(-31.,-19.,p.y);
    float hot=nearHeat*(.68+.36*strata(p.xz*.021+uTime*.011).g);
    vec3 magmaGlow=hot*(albedo+.026)*vec3(1.87,.39,.048)*(1.-max(0.,n.y)*.567);
    return indirect+diffuse+spec+sheen+magmaGlow;
  }
  void main(){
    vec3 p=vP,geo=normalize(vN);
    float dist=distance(p,uEye);
    vec3 grad;
    vec4 broad=strata(p.xz*.0095+vec2(.172,.042));
    vec4 rake=strata(vec2(.018*(p.x+p.z),p.y*.091+.00167*p.x));
    vec4 spot=strata(p.xz*.114+p.y*.034);
    vec3 stone=crag(p,geo,grad);
    float luma=lum(stone);
    float band=rake.g-.5;
    float exposure=.56+.776*broad.g+.189*band+.127*spot.r;
    float oxide=smoothstep(.539,.87,.57*broad.r+.396*spot.r+.27*band);
    vec3 c=stone*mix(vec3(.431,.548,.669),vec3(.77,.445,.217),oxide);
    c*=exposure;
    float gloss=.122+.162*spot.r;
    float metal=0.;
    float ao=clamp(.52+3.68*luma,.42,1.);
    vec3 emission=vec3(0.);
    vec3 n=normalize(geo+grad*1.28);
    #ifdef LAND
      float radial=length(p.xz);
      float cap=smoothstep(.37,.93,geo.y);
      float frost=smoothstep(.814,1.,geo.y+.23*broad.g-.13*spot.g);
      frost*=smoothstep(45.,123.,p.y+51.*(broad.r-.5));
      vec3 top=stone*mix(vec3(.612,.638,.691),vec3(.873,.511,.209),oxide);
      top=mix(top,vec3(.571,.683,.778)*(.73+.42*spot.g),frost);
      c=mix(c,top,cap*.86);
      float exposed=1.-smoothstep(53.,65.,radial);
      if(radial<66.){
        mat2 rot=mat2(.91,.4146,-.4146,.91);
        vec2 uv=rot*p.xz*.154+.062*spot.rg;
        vec2 gs;
        vec3 ash=shards(uv,gs);
        gs*=rot;
        float l=lum(ash);
        vec2 fine=p.xz*.438;
        float fleck=lum(texture2D(uAsh,fine).rgb);
        vec2 micro=(texture2D(uGradient,fine).xy-.5)*parity(fine);
        vec3 stones=ash*mix(vec3(.623,.642,.681),vec3(.969,.548,.243),oxide);
        float water=smoothstep(.48,.69,.34*broad.r+.56*spot.r+.19*spot.g-.64*l);
        stones*=.87+.831*fleck;
        water*=.674;
        float seam=smoothstep(.49,.75,spot.g*.58+broad.r*.51);
        vec2 disc=p.xz/28.+vec2(.5,.483);
        vec3 court=texture2D(uCourt,disc).rgb;
        float dish=1.-smoothstep(13.66,14.,radial+.208*spot.r);
        float copper=smoothstep(.022,.158,court.r-court.b)*dish;
        float etched=lum(court);
        vec2 cut=texture2D(uEdges,disc).xy-.5;
        vec3 paving=mix(court*vec3(.644,.729,.823),court*vec3(1.144,.763,.292),copper);
        paving*=.721+1.27*l+.47*fleck;
        float weathered=dish*(.985-.31*seam);
        vec3 fill=mix(stones,paving,weathered);
        vec2 slope=mix(gs*1.32,cut*1.387+gs*.314,weathered)+.68*micro;
        vec3 topNormal=normalize(vec3(slope.x*(1.-.66*water),1.,slope.y*(1.-.66*water)));
        n=normalize(mix(n,topNormal,exposed));
        c=mix(c,fill*(1.-.318*water)*exposure,exposed);
        ao=mix(ao,clamp(.377+4.6*l+.508*fleck,.37,1.),exposed);
        gloss=mix(gloss,.134+.572*water+.087*spot.g,exposed);
        metal=copper*.269;
      }
      ao*=texture2D(uAo,p.xz/720.+.5).r;
      if(p.y<-26.){
        float edge=1.-smoothstep(-29.7,-27.,p.y);
        emission+=vec3(.546,.079,.003)*edge*spot.r;
      }
    #else
      float slot=vF.y;
      float local=vF.x;
      if(slot<.5){
        float face=1.-max(.0,geo.y);
        vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
        // Preserve small planed facets without breaking smooth bevels.
        n=normalize(n+.38*facet);
        float snow=smoothstep(.736,.958,geo.y+.19*broad.g-.112*spot.g);
        snow*=smoothstep(45.,121.,p.y+61.*(broad.r-.5));
        c=mix(c,vec3(.571,.683,.778)*(.73+.42*spot.g),snow*.88);
      }else{
        vec2 uv=vF.zw;
        vec2 m=min(uv,1.-uv);
        float edge=smoothstep(.0,.073,min(m.x,m.y));
        float wear=.76+.81*spot.g;
        vec3 panel=texture2D(uRelief,uv).rgb;
        float carved=smoothstep(2.65,2.84,slot)*(1.-smoothstep(3.1,3.35,slot));
        float gold=smoothstep(1.61,1.814,slot)*(1.-smoothstep(2.13,2.39,slot));
        float brass=smoothstep(.058,.169,panel.r-panel.b)*carved;
        vec3 tile=vec3(.058,.067,.077)*(.345+3.041*luma)*wear;
        vec3 face=mix(tile,(panel*.558+tile*.32)*wear,carved);
        metal=max(gold,brass)*(.229+.413*rake.g);
        c=mix(face,vec3(.326,.188,.074)*(.47+2.41*luma+.45*spot.g),max(gold,brass));
        if(slot>3.55&&slot<4.47)c*=.456;
        if(slot>4.55){
          float candle=.854+.173*strata(p.xz*.021-uTime*.023).g;
          emission+=vec3(2.16,.554,.103)*candle;
          c+=vec3(.16,.052,.012);
        }
        ao=clamp(.533+2.7*luma,.51,1.)*(.836+.164*edge);
        gloss=.159+.468*metal;
        n=normalize(geo+grad*.692);
        n=bump(p,n,lum(panel)*.09*carved);
      }
      c*=local;
      ao*=clamp(.27+local,.327,1.);
    #endif
    vec3 color=illuminate(p,geo,n,c,ao,gloss,metal)+emission;
    if(dist<192.)color+=firelit(p,n,c)*(1.-smoothstep(124.,192.,dist));
    #ifdef LAND
      if(dist<86.)color*=contactOcclusion(p);
    #endif
    gl_FragColor=vec4(drift(color,p),1.);
    #include <colorspace_fragment>
  }
`;

export function surface(E){
  slopes(E);
  const land=E.material(vs,fs,{lights:true});
  const stone=E.material(vs,fs,{lights:true,side:E.T.DoubleSide});
  land.defines.LAND=1;
  E.own(land);E.own(stone);
  E.materials={land,stone};
}
