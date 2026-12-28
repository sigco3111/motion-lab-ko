'use strict'
// A measured set piece lives in the same world as the actor. Its dimensions
// are independent of the reference cameras, screen crop and inspection zoom.
window.MotionObstacle = class {
  constructor(T,scene,bounds) {
    this.scene=scene
    const [a,b,h,c,d]=this.bounds=bounds
    const vertices=[[a,0,c],[b,0,c],[b,0,d],[a,0,d],[a,h,c],[b,h,c],[b,h,d],[a,h,d]]
    const triangles=[]
    for(const [i,j,k,l] of [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]])
      for(const n of [i,j,k,i,k,l])triangles.push(...vertices[n])
    const shape=new T.BufferGeometry()
    shape.setAttribute('position',new T.BufferAttribute(new Float32Array(triangles),3))
    this.probes=Array.from({length:4},()=>new T.Vector3(0,-100,0))
    this.projected=new T.Vector3()
    this.material=new T.ShaderMaterial({
      uniforms:{points:{value:this.probes},height:{value:h},opacity:{value:1}},
      transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:`
        varying vec3 place;
        void main(){
          place=position;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader:`
        varying vec3 place;
        uniform vec3 points[4];
        uniform float height;
        uniform float opacity;
        float band(float a,float b,float feather){
          return smoothstep(a-feather,a+feather,place.y)-smoothstep(b-feather,b+feather,place.y);
        }
        void main(){
          vec3 normal=normalize(cross(dFdx(place),dFdy(place)));
          vec3 face=abs(normal);
          vec3 wall=vec3(142.,147.,156.);
          vec3 side=vec3(116.,122.,131.);
          vec3 cap=vec3(177.,182.,190.);
          vec3 tint=wall*face.x+side*face.z+cap*face.y;
          float pixel=max(fwidth(place.y)*.62,.0001);
          if(face.y<.5){
            tint=mix(tint,vec3(69.,74.,86.),1.-smoothstep(.031-pixel,.031+pixel,place.y));
            tint=mix(tint,vec3(108.,112.,120.),band(.061,.068,pixel));
            tint=mix(tint,vec3(205.,206.,212.),band(height-.041,height-.035,pixel));
            tint=mix(tint,vec3(187.,191.,199.),smoothstep(height-.008-pixel,height-.008+pixel,place.y));
          }
          float shade=1.-.094*exp(-32.*place.y);
          for(int i=0;i<4;i++){
            vec3 offset=place-points[i];
            float r2=dot(offset,offset);
            shade*=1.-.29*exp(-r2*215.)-.19*exp(-r2*1180.);
          }
          gl_FragColor=vec4(tint*(shade/255.),opacity);
        }
      `
    })
    this.mesh=new T.Mesh(shape,this.material)
    this.mesh.name='Contact surface'
    scene.add(this.mesh)
  }
  update(direction,feet,measure,cached,wire){
    const [a,b,h,c,d]=this.bounds
    // Fade the wall from behind so an orbit can reveal the feet during
    // takeoff. At the calibrated angle every face has full opacity.
    const cut=h>2?Math.max(0,Math.min(1,(direction.z-.44)/.46)):0
    const occlusion=cut*cut*(3-2*cut)
    this.material.uniforms.opacity.value=wire?.26:1-.79*occlusion
    for(let j=0;j<this.probes.length;j++){
      const target=this.probes[j]
      const probes=feet[j]
      if(!probes)continue
      let best=Infinity
      for(const probe of probes){
        const v=cached?probe[2]:measure(probe)
        const dx=Math.max(a-v.x,0,v.x-b)
        const dz=Math.max(c-v.z,0,v.z-d)
        const dy=Math.max(0,v.y-h)
        const error=dx*dx+dy*dy+dz*dz
        if(error<best){best=error;target.copy(v)}
      }
    }
  }
  floor(ctx,camera,width,height){
    const [a,b,,c,d]=this.bounds
    const p=this.projected
    ctx.save()
    ctx.fillStyle='#302939'
    for(let i=1;i<=8;i++){
      const pad=.012*i
      ctx.globalAlpha=.057*(1-i*.102)
      ctx.beginPath()
      for(const [x,z]of [[a-pad,c-pad],[b+pad,c-pad],[b+pad,d+pad],[a-pad,d+pad]]){
        p.set(x,0,z).project(camera)
        ctx.lineTo((1+p.x)*width*.5,(1-p.y)*height*.5)
      }
      ctx.closePath();ctx.fill()
    }
    ctx.restore()
  }
  dispose(){
    this.scene.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
