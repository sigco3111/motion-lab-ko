'use strict'
// Strand roots are barycentric coordinates in the skinned GLB. Render the
// live vertices to two floating-point textures, then use the animated
// surface frame at each root to bend a tapered, camera-facing ribbon.
const MotionCoat = (() => {
  const skinVertex = `
    #include <common>
    #include <morphtarget_pars_vertex>
    #include <skinning_pars_vertex>
    out vec3 vertexPosition;
    out vec3 vertexNormal;
    uniform ivec2 atlasSize;
    void main(){
      #include <skinbase_vertex>
      #include <beginnormal_vertex>
      #include <morphnormal_vertex>
      #include <skinnormal_vertex>
      #include <begin_vertex>
      #include <morphtarget_vertex>
      #include <skinning_vertex>
      vertexPosition=(modelMatrix*vec4(transformed,1.)).xyz;
      vertexNormal=normalize(mat3(modelMatrix)*objectNormal);
      ivec2 tc=ivec2(gl_VertexID%atlasSize.x,gl_VertexID/atlasSize.x);
      gl_Position=vec4((vec2(tc)+.5)*2./vec2(atlasSize)-1.,0.,1.);
      gl_PointSize=1.;
    }
  `
  const skinFragment = `
    in vec3 vertexPosition;
    in vec3 vertexNormal;
    layout(location=0) out vec4 coords;
    layout(location=1) out vec4 normals;
    void main(){
      coords=vec4(vertexPosition,1.);
      normals=vec4(vertexNormal,1.);
    }
  `
  const ribbonVertex = `
    uniform highp sampler2D coords;
    uniform highp sampler2D normals;
    uniform float thickness,unlit,metres;
    in vec3 corners,bary,handle,tip,albedo;
    in float radius;
    out vec3 ink;
    ivec2 cell(int i) {
      int w=textureSize(coords,0).x;
      return ivec2(i%w,i/w);
    }
    vec3 shade(vec3 col, vec3 n, float h) {
      float light=clamp(dot(n,normalize(vec3(-.48,.89,.74)))*.58+.42,0.,1.);
      float fres=pow(1.-clamp(abs(n.z),0.,1.),3.)*smoothstep(.0,.84,dot(n,normalize(vec3(.78,.58,-.23))));
      float sheen=pow(max(0.,dot(n,normalize(vec3(-.26,.46,.85)))),24.);
      vec3 rgb=col*mix(vec3(.68,.71,.78),vec3(1.13,1.095,1.05),light);
      rgb+=vec3(.049,.044,.039)*sheen+vec3(.18,.20,.22)*fres;
      return mix(rgb,col,unlit)*(.78+.22*smoothstep(.0,.044,h/metres));
    }
    void main(){
      ivec3 ids=ivec3(corners);
      ivec2 a=cell(ids.x),b=cell(ids.y),c=cell(ids.z);
      vec4 c0=texelFetch(coords,a,0),c1=texelFetch(coords,b,0),c2=texelFetch(coords,c,0);
      vec3 p0=c0.xyz,p1=c1.xyz,p2=c2.xyz;
      vec3 root=mat3(p0,p1,p2)*bary;
      vec3 n=normalize(mat3(texelFetch(normals,a,0).xyz,texelFetch(normals,b,0).xyz,texelFetch(normals,c,0).xyz)*bary);
      vec3 u=p1-p0;
      vec3 x=normalize(u-n*dot(n,u));
      mat3 basis=mat3(x,cross(n,x),n);
      vec3 mid=root+basis*handle,end=root+basis*tip;
      mid.y=max(mid.y,.0001);end.y=max(end.y,.0001);
      float t=position.x;
      vec3 left=mix(root,mid,t),right=mix(mid,end,t);
      vec4 vertex=viewMatrix*vec4(mix(left,right,t),1.);
      vec2 dir=(mat3(viewMatrix)*(right-left)).xy;
      vec2 axis=normalize(vec2(-dir.y,dir.x)+1.e-8);
      vertex.xy+=axis*radius*thickness*position.y;
      gl_Position=projectionMatrix*vertex;
      ink=shade(albedo,normalize(mat3(viewMatrix)*n),root.y)*position.z;
      float visibility=dot(bary,vec3(c0.w,c1.w,c2.w));
      ink*=vec3(visibility,visibility,.955*visibility+.045);
    }
  `
  const ribbonFragment = `
    in vec3 ink;
    out vec4 color;
    void main(){color=vec4(ink,1.);}
  `

  // Six orthographic light directions share one atlas. Rasterise in
  // world space with the same skinned vertices as the hair roots. The
  // second pass samples visibility once per vertex, so every strand can
  // inherit its root's soft occlusion without a per-pixel shadow loop.
  class CoatOcclusion {
    constructor(mesh,atlas,cfg) {
      const resolution=896
      this.depth=new T.WebGLRenderTarget(resolution*3,resolution*2,{
        minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
      })
      this.image=new T.WebGLRenderTarget(atlas.width,atlas.height,{
        depthBuffer:false,type:T.FloatType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
      })
      const lamps=[],axis=[]
      for(let [yaw,pitch] of [[-54,61],[-114,38],[-169,54],[48,51],[105,65],[13,83]]){
        yaw*=Math.PI/180;pitch*=Math.PI/180
        lamps.push(new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)))
        axis.push(new T.Vector3(Math.cos(yaw),0,-Math.sin(yaw)))
      }
      this.center=new T.Vector3()
      const sampling={
        source:{value:atlas.textures[0]},scale:{value:cfg.scale??1},
        center:{value:this.center},lamps:{value:lamps},axis:{value:axis}
      }
      const project=`
        uniform highp sampler2D source;
        uniform vec3 center,lamps[6],axis[6];
        uniform float scale;
        vec3 projectLight(vec3 point,int k){
          vec3 u=axis[k],w=lamps[k],v=cross(w,u);
          vec3 p=(point-center)/scale;
          return vec3(dot(p,u)*.336,dot(p,v)*.336,-dot(p,w)*.285)+.5;
        }
        vec2 slot(int k){return vec2(k%3,k/3);}
      `
      const depth=new T.ShaderMaterial({
        glslVersion:T.GLSL3,uniforms:sampling,side:T.DoubleSide,blending:T.NoBlending,
        vertexShader:project+`
          out vec2 local;
          void main(){
            int w=textureSize(source,0).x;
            vec3 p=texelFetch(source,ivec2(gl_VertexID%w,gl_VertexID/w),0).xyz;
            vec3 q=projectLight(p,gl_InstanceID);
            local=q.xy;
            gl_Position=vec4(vec3((slot(gl_InstanceID)+local)/vec2(3,2),q.z)*2.-1.,1.);
          }
        `,
        fragmentShader:`
          in vec2 local;
          out vec4 result;
          void main(){
            if(any(greaterThan(abs(local-.5),vec2(.5))))discard;
            float z=gl_FragCoord.z*255.;
            result=vec4(floor(z)/255.,fract(z),0.,1.);
          }
        `
      })
      const geom=new T.InstancedBufferGeometry()
      geom.setAttribute('position',mesh.geometry.attributes.position)
      geom.setIndex(mesh.geometry.index)
      geom.instanceCount=6
      this.shadowScene=new T.Scene()
      this.caster=new T.Mesh(geom,depth)
      this.caster.frustumCulled=false
      this.shadowScene.add(this.caster)

      const visibility=new T.ShaderMaterial({
        glslVersion:T.GLSL3,depthTest:false,depthWrite:false,blending:T.NoBlending,
        uniforms:{...sampling,depths:{value:this.depth.texture},amount:{value:cfg.occlusion}},
        vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
        fragmentShader:project+`
          uniform highp sampler2D depths;
          uniform float amount;
          out vec4 result;
          void main(){
            vec3 p=texelFetch(source,ivec2(gl_FragCoord.xy),0).xyz;
            float blocked=0.;
            const vec2 grid=vec2(3,2);
            for(int i=0;i<6;i++){
              vec3 q=projectLight(p,i);
              if(any(greaterThan(abs(q-.5),vec3(.498))))continue;
              for(int j=0;j<4;j++){
                vec2 delta=(vec2(j&1,j>>1)*2.-1.)/1536.;
                vec4 front=textureLod(depths,(slot(i)+q.xy+delta)/grid,0.);
                float d=(q.z-front.x-front.y/255.)/.285;
                blocked+=front.w*smoothstep(.0038,.021,d);
              }
            }
            result=vec4(p,1.-blocked*amount/24.);
          }
        `
      })
      this.resolveScene=new T.Scene()
      this.plane=new T.Mesh(new T.PlaneGeometry(2,2),visibility)
      this.plane.frustumCulled=false
      this.resolveScene.add(this.plane)
      this.bounds=new T.Box3()
      this.sample=new T.Vector3()
    }
    render(renderer,camera,bones){
      this.bounds.makeEmpty()
      for(const bone of bones)this.bounds.expandByPoint(this.sample.setFromMatrixPosition(bone.matrixWorld))
      this.bounds.getCenter(this.center)
      renderer.setRenderTarget(this.depth)
      renderer.render(this.shadowScene,camera)
      renderer.setRenderTarget(this.image)
      renderer.render(this.resolveScene,camera)
    }
    dispose(){
      this.depth.dispose();this.image.dispose()
      for(const o of [this.caster,this.plane]){o.geometry.dispose();o.material.dispose()}
    }
  }

  class Coat {
    constructor(scene,mesh,cfg,bytes) {
      this.scene=scene
      this.surface=mesh
      this.focal=cfg.eyes?.map(point=>{
        const p=new T.Vector3(),target=new T.Vector3().fromArray(point)
        const attr=mesh.geometry.attributes.position
        let d=Infinity,k=0
        for(let i=0;i<attr.count;i++){
          const q=p.fromBufferAttribute(attr,i).distanceToSquared(target)
          if(q<d){d=q;k=i}
        }
        return k
      })
      this.focus=new T.Vector3()
      this.world=new T.Vector3()
      this.tint=new T.Vector3().fromArray(cfg.tint??[1,1,1])
      this.lift=new T.Vector3().fromArray(cfg.lift??[0,0,0])
      const count=cfg.count
      const vertexCount=mesh.geometry.attributes.position.count
      if(count<=0||bytes.byteLength!==count*64)throw Error('Unexpected strand guide size')
      const ids=new Int32Array(bytes,0,count*3)
      for(const i of ids)if(i<0||i>=vertexCount)throw Error('These strand guides refer to a different mesh')
      const width=512,height=Math.ceil(vertexCount/width)
      this.atlas=new T.WebGLRenderTarget(width,height,{
        count:2,depthBuffer:false,stencilBuffer:false,type:T.FloatType,
        minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false
      })
      this.pass=new T.Scene()
      this.camera=new T.OrthographicCamera()
      const skin=new T.ShaderMaterial({
        uniforms:{atlasSize:{value:[width,height]}},
        glslVersion:T.GLSL3,vertexShader:skinVertex,fragmentShader:skinFragment,
        toneMapped:false,depthWrite:false,depthTest:false,blending:T.NoBlending
      })
      // The mesh and this point pass deliberately share the geometry and
      // the morph texture. Both read the very same bone and shape values.
      const points=this.points=new T.Points(mesh.geometry,skin)
      Object.assign(points,{
        frustumCulled:false,isSkinnedMesh:true,matrixAutoUpdate:false,
        bindMatrix:mesh.bindMatrix,bindMatrixInverse:mesh.bindMatrixInverse,
        skeleton:mesh.skeleton,morphTargetInfluences:mesh.morphTargetInfluences
      })
      this.pass.add(points)
      this.occlusion=cfg.occlusion>0?new CoatOcclusion(mesh,this.atlas,cfg):null
      const g=new T.InstancedBufferGeometry()
      const verts=[],indices=[]
      const radii=[.84,.74,.51,.035],values=[.918,1,1.044,1.077]
      for(let i=0;i<4;i++){
        for(const sign of [-1,1])verts.push(i/3,radii[i]*sign,values[i])
        if(i<3){const j=2*i;indices.push(j,j+1,j+2,j+1,j+3,j+2)}
      }
      g.setIndex(indices)
      g.setAttribute('position',new T.BufferAttribute(Float32Array.from(verts),3))
      g.setAttribute('corners',new T.InstancedBufferAttribute(Float32Array.from(ids),3))
      let offset=count*12
      for(const name of ['bary','handle','tip','albedo','radius']){
        const dim=name==='radius'?1:3
        const data=new Float32Array(bytes,offset,count*dim)
        g.setAttribute(name,new T.InstancedBufferAttribute(data,dim))
        offset+=count*dim*4
      }
      g.instanceCount=count
      const material=new T.ShaderMaterial({
        glslVersion:T.GLSL3,vertexShader:ribbonVertex,fragmentShader:ribbonFragment,
        toneMapped:false,side:T.DoubleSide,
        uniforms:{
          coords:{value:this.occlusion?.image.texture??this.atlas.textures[0]},normals:{value:this.atlas.textures[1]},
          thickness:{value:cfg.width??1},unlit:{value:cfg.unlit??.776},metres:{value:cfg.scale??1}
        }
      })
      this.mesh=new T.Mesh(g,material)
      this.mesh.frustumCulled=false
      this.mesh.renderOrder=1
      this.mesh.visible=false
      scene.add(this.mesh)
      this.lastFrame=null
    }
    update(renderer, frame, visible) {
      this.mesh.visible=visible
      if(!visible||this.lastFrame===frame)return
      this.lastFrame=frame
      this.points.matrix.copy(this.surface.matrixWorld)
      this.points.matrixWorldNeedsUpdate=true
      this.surface.skeleton.update()
      const prev=renderer.getRenderTarget()
      try{
        renderer.setRenderTarget(this.atlas)
        renderer.render(this.pass,this.camera)
        this.occlusion?.render(renderer,this.camera,this.surface.skeleton.bones)
      }finally{renderer.setRenderTarget(prev)}
    }
    // A thin strand can cover a fraction of a single colour sample.
    // Integrate nearby taps only on the opaque body. The silhouette and
    // transparent effects retain their exact MSAA coverage.
    composite(renderer,scene,camera,w,h,radius){
      if(!this.image){
        this.image=new T.WebGLRenderTarget(w,h,{samples:4,generateMipmaps:false})
        this.filterScene=new T.Scene()
        this.filter=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
          uniforms:{source:{value:this.image.texture},footprint:{value:radius},eyes:{value:this.focus},
                    tint:{value:this.tint},lift:{value:this.lift}},
          depthTest:false,depthWrite:false,toneMapped:false,blending:T.NoBlending,
          vertexShader:'void main(){gl_Position=vec4(position.xy,0.,1.);}',
          fragmentShader:[
            'uniform sampler2D source;',
            'uniform float footprint;',
            'uniform vec3 eyes,tint,lift;',
            'void main(){',
            ' vec4 pixel=texelFetch(source,ivec2(gl_FragCoord.xy),0);',
            ' if(pixel.a<.995){gl_FragColor=pixel;return;}',
            ' vec2 scale=1./vec2(textureSize(source,0));',
            ' float d=length(gl_FragCoord.xy-eyes.xy)*scale.y;',
            ' float circle=footprint*(1.-eyes.z*(1.-smoothstep(.024,.186,d)));',
            ' vec3 sum=pixel.rgb*.69;',
            ' float total=.69;',
            ' for(int i=0;i<20;i++){',
            '   float k=float(i)+.5,d2=.31*k;',
            '   vec2 offset=vec2(cos(k*2.399963),sin(k*2.399963))*sqrt(d2)*circle;',
            '   vec4 tap=textureLod(source,scale*(gl_FragCoord.xy+offset),0.);',
            '   vec3 delta=tap.rgb-pixel.rgb;',
            '   float weight=exp(-.5*d2)*smoothstep(.97,.999,tap.a)*(.48+.52*exp(-8.*dot(delta,delta)));',
            '   sum+=tap.rgb*weight;',
            '   total+=weight;',
            ' }',
            ' vec3 base=sum/total;',
            ' float y=dot(base,vec3(.2126,.7152,.0722));',
            ' vec3 tone=base*tint+lift*smoothstep(.026,.157,y);',
            ' gl_FragColor=vec4(mix(base,tone,smoothstep(.10,.48,footprint)),pixel.a);',
            '}'
          ].join('\n')
        }))
        this.filter.frustumCulled=false
        this.filterScene.add(this.filter)
      }
      this.image.setSize(w,h)
      this.filter.material.uniforms.footprint.value=radius
      if(this.focal?.length){
        camera.updateMatrixWorld()
        this.focus.set(0,0,0)
        for(const i of this.focal)this.focus.add(this.surface.getVertexPosition(i,this.world))
        this.focus.divideScalar(this.focal.length).applyMatrix4(this.surface.matrixWorld).project(camera)
        this.focus.set(w*(.5+.5*this.focus.x),h*(.5+.5*this.focus.y),.54)
      }
      const prev=renderer.getRenderTarget()
      try{
        renderer.setRenderTarget(this.image)
        renderer.render(scene,camera)
      }finally{renderer.setRenderTarget(prev)}
      renderer.render(this.filterScene,this.camera)
    }
    dispose(){
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh.material.dispose()
      this.points.material.dispose()
      this.atlas.dispose()
      this.occlusion?.dispose()
      if(this.image){
        this.filter.geometry.dispose()
        this.filter.material.dispose()
        this.image.dispose()
      }
    }
  }
  return Coat
})()
