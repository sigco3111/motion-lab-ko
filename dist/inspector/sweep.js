'use strict'
// The blue seamless studio follows the calibrated camera. Its floor
// weave lives in world coordinates, so it never follows the animal.
// Small software buffers keep its footprint independent of screen DPI.
const MotionSweep=(()=>{
  const clamp=t=>Math.min(1,Math.max(0,t))
  const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)}
  const W=704,H=396,S=1024,U=192,V=108
  let seed=417
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  function noise(w,h,layers){
    const map=new Float32Array(w*h)
    for(const [pitch,power] of layers){
      const nu=Math.max(2,Math.round(w/pitch)),nv=Math.max(2,Math.round(h/pitch))
      const data=Float32Array.from({length:nu*nv},()=>power*3.46*(rand()-.5))
      for(let y=0;y<h;y++){
        const v=y*nv/h,j=Math.floor(v),a=j*nu,b=(j+1)%nv*nu,t=smooth(0,1,v-j)
        for(let x=0;x<w;x++){
          const u=x*nu/w,k=Math.floor(u),r=(k+1)%nu,s=smooth(0,1,u-k)
          map[y*w+x]+=(data[a+k]*(1-s)+data[a+r]*s)*(1-t)+(data[b+k]*(1-s)+data[b+r]*s)*t
        }
      }
    }
    return map
  }
  let sky,felt
  function backdrop(){
    if(sky)return
    sky=noise(W,H,[[58,1.41],[27,1.14],[13,.92],[6,.89],[3,.61],[1,.56]])
    felt=noise(S,S,[[96,1.41],[48,2.46],[24,1.9],[9,1.83],[4,1.71],[2,1.3],[1,1.29]])
  }
  // Repeated moving averages approximate a Gaussian. Each pass preserves
  // the integral as the viewpoint changes and the penumbra widens.
  function blur(data,temp,width,height,stride,pitch,radius){
    const d=Math.max(1,Math.round(radius)),gain=1/(2*d+1)
    for(let y=0;y<height;y++){
      const start=y*pitch
      let a=0
      for(let k=0;k<=Math.min(d,width-1);k++)a+=data[start+k*stride]
      for(let x=0;x<width;x++){
        temp[start+x*stride]=a*gain
        if(x>=d)a-=data[start+(x-d)*stride]
        if(x+d+1<width)a+=data[start+(x+d+1)*stride]
      }
    }
  }
  function layer(width,height){
    const canvas=document.createElement('canvas')
    canvas.width=width;canvas.height=height
    const ctx=canvas.getContext('2d')
    return {canvas,ctx,pixels:ctx.createImageData(width,height)}
  }
  class Sweep {
    constructor(kind,mesh,probe){
      backdrop()
      this.dark=kind==='dusk'
      this.texture=layer(W,H)
      this.mask=layer(U,V)
      this.profile=new Float32Array(W)
      for(let x=0;x<W;x++)this.profile[x]=(this.dark?-5.1:-2.6)*(x*2/W-1)**4
      const n=mesh.geometry.attributes.position.count
      const count=Math.min(992,n)
      this.samples=Array.from({length:count},(_,k)=>probe(mesh,Math.floor((k+.5)*n/count)))
      this.factor=n/this.samples.length
      this.p=new T.Vector3()
      this.cells=new Float32Array(this.samples.length*3)
      this.data=new Float32Array(U*V)
      this.temp=new Float32Array(U*V)
      this.field=new Float32Array(U*V)
      this.row=0
    }
    surface(ctx,c,level,horizon,base,w,h) {
      const {pixels}=this.texture,bytes=pixels.data
      const {dark}=this
      const m=c.matrixWorld.elements,n=c.projectionMatrix.elements
      const sx=2/(W*n[0]),tx=(-1+n[8])/n[0]
      // Inverse projection at Y = base. Intersect the left-hand ray
      // of each scanline, then advance along that row in world units.
      // The sky never changes. Rebuild only rows touched by this frame
      // or the previous floor position as the camera tilts.
      const row=Math.floor(H*clamp(level-.116/horizon)),start=Math.min(this.row,row)
      this.row=row
      for(let j=start;j<H;j++){
        const v=(j+.5)/H,fall=(v-level)*horizon
        const spread=smooth(-.116,.021,fall)
        let lum=dark?68+16*smooth(-.2,.34,v)+19.2*spread-4*smooth(.069,.245,fall):
                     77.1+10.6*smooth(-.1,.366,v)-5.1*smooth(.572,.826,v)+25.8*spread+3.7*smooth(.049,.174,fall)
        const fy=(1.-2.*v+n[9])/n[5]
        const distance=(c.position.y-base)/Math.max(.004,m[9]-fy*m[5])
        const u=(c.position.x+distance*(tx*m[0]+fy*m[4]-m[8]))*336
        const z=(c.position.z+distance*(tx*m[2]+fy*m[6]-m[10]))*336
        const du=distance*sx*m[0]*336,dz=distance*sx*m[2]*336
        const floor=smooth(-.043,.009,fall)
        const skyScale=(dark?.51:.79)*(1-.46*floor),floorScale=(dark?.48:.70)*floor
        const shade=smooth(.16,.78,v)
        lum+=dark?2.*shade:1.65+1.2*spread
        const red=-15+1.54*spread+(dark?2.55:-.96),blue=23.9+.86*spread+(dark?-5.7+3.8*shade:-2.86+4.3*spread)
        for(let i=0;i<W;i++){
          const k=i+j*W,p=4*k
          let l=lum+this.profile[i]+sky[k]*skyScale
          if(floor>0)l+=felt[((u+i*du)&(S-1))+S*((z+i*dz)&(S-1))]*floorScale
          bytes[p]=l+red;bytes[p+1]=l;bytes[p+2]=l+blue;bytes[p+3]=255
        }
      }
      if(start<H)this.texture.ctx.putImageData(pixels,0,0,0,start,W,H-start)
      ctx.drawImage(this.texture.canvas,0,0,w,h)
    }
    // Project the skinned surface onto the floor, separated into
    // height bands. The suspended body casts a broad and diffuse shadow,
    // while planted feet leave a dark, narrow imprint.
    shadow(ctx,c,pitch,ppm,base,w,h,frame,measure) {
      const {cells,field,data,temp,p}=this
      const density=ppm*V
      const slope=Math.abs(Math.sin(pitch))
      let count=0
      for(const sample of this.samples){
        p.copy(frame===this.last?sample[2]:measure(sample))
        const y=Math.max(0,p.y-base)
        if(y>1.39)continue
        p.y=base;p.project(c)
        const x=(p.x+1)*U*.5,z=(1-p.y)*V*.5
        if(x<0||z<0||x>U-1.001||z>V-1.001)continue
        cells[count++]=x;cells[count++]=z;cells[count++]=y
      }
      this.last=frame
      field.fill(0)
      const gain=this.factor*(density/100)**2*(.89+2.87*slope)
      for(const [limit,radius,weight,dose]of [
        [.071,.024,.20,.064],[.24,.072,.19,.064],[.67,.127,.194,.051],[1.39,.211,.19,.062]
      ]){
        data.fill(0)
        for(let k=0;k<count;k+=3){
          const y=cells[k+2]/limit
          if(y>=1)continue
          const x=cells[k],z=cells[k+1],i=x|0,j=z|0
          const a=x-i,b=z-j,g=1-y*y,p=i+j*U
          data[p]+=g*(1-a)*(1-b);data[p+1]+=g*a*(1-b)
          data[p+U]+=g*(1-a)*b;data[p+U+1]+=g*a*b
        }
        const rx=1.19*density*radius,ry=rx*(.063+.83*slope)
        for(let pass=0;pass<2;pass++){
          blur(data,temp,U,V,1,U,rx)
          blur(temp,data,V,U,U,1,ry)
        }
        for(let i=0;i<data.length;i++){
          const v=data[i]*dose*gain
          field[i]+=weight*v/(.4+v)
        }
      }
      const bytes=this.mask.pixels.data
      for(let i=0;i<field.length;i++)bytes[4*i+3]=field[i]*(this.dark?146:136)
      this.mask.ctx.putImageData(this.mask.pixels,0,0)
      ctx.drawImage(this.mask.canvas,0,0,w,h)
    }
    draw(ctx,c,pitch,ppm,base,w,h,aim,frame,measure){
      if(c.isPerspectiveCamera&&Math.abs(pitch)<.42&&c.position.y>base){
        const level=(1-this.p.set(aim.x,base,aim.z).project(c).y)*.5
        ctx.save()
        ctx.globalAlpha=1-smooth(.13,.42,Math.abs(pitch))
        this.surface(ctx,c,level,1/ppm,base,w,h)
        ctx.restore()
      }
      if(c.position.y>base)this.shadow(ctx,c,pitch,ppm,base,w,h,frame,measure)
    }
  }
  return Sweep
})()
