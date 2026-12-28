import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const pi=Math.PI,tau=2*pi,vec=(...p)=>new T.Vector3(...p)
const clamp=x=>Math.max(0,Math.min(1,x))
const smooth=x=>{const t=clamp(x);return t*t*(3-2*t)}
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x))

// Physical extents in the same local metres as the original calibration
// plates. The Bank boot meets z0 and the Vault palm meets the top.
export const propLayouts={
  Bank:{half:.882,h:3.94,z0:4.27,z1:4.77,view:-73*pi/180,rise:.81,start:[.00946,-.25608]},
  Vault:{half:.712,h:.932,z0:2.071,z1:2.872,view:-75*pi/180,rise:.49,start:[.00957,-.24531]}
}

// In origin space each support must be inside its own translated deck disk.
// The closest feasible point is the requested start, a radial projection
// onto one boundary, or the intersection of two boundaries.
function nearestStart(pos,offsets,yaw,radius){
  const s=Math.sin(yaw),c=Math.cos(yaw)
  const disks=offsets.map(([x,z,r=radius])=>[-x*c-z*s,x*s-z*c,r])
  let best=null,score=Infinity
  function consider(x,z){
    const cost=(x-pos.x)**2+(z-pos.z)**2
    if(cost>=score)return
    for(const [u,v,r] of disks)if((x-u)**2+(z-v)**2>r*r+1e-8)return
    best=vec(x,0,z);score=cost
  }
  consider(pos.x,pos.z)
  if(!best)for(let i=0;i<disks.length;i++){
    const [x,z,r]=disks[i],dx=pos.x-x,dz=pos.z-z,d=Math.hypot(dx,dz)
    if(d>r)consider(x+r*dx/d,z+r*dz/d)
    for(let j=0;j<i;j++){
      const [u,v,t]=disks[j],a=u-x,b=v-z,q=a*a+b*b
      if(q<1e-10 || q>(r+t)**2 || q<(r-t)**2)continue
      const j0=(r*r-t*t+q)/(2*q),k=Math.sqrt(Math.max(0,r*r/q-j0*j0))
      consider(x+a*j0-b*k,z+b*j0+a*k)
      consider(x+a*j0+b*k,z+b*j0-a*k)
    }
  }
  return {origin:best,score}
}

export function fitProp(name,pos,desiredYaw,radius=4.63){
  const layout=propLayouts[name]
  if(!layout)throw Error('Unknown obstacle '+name)
  const {half,z0,z1,view,start}=layout
  const requested=Number.isFinite(desiredYaw)?desiredYaw:.056-view
  // The actor radius includes a full arm of clearance. The fixed socket
  // can use more of the deck. The nearest post foot begins at r = 5.379.
  const pad=half+.079,rim=Math.min(5.24,radius+.61)
  const offsets=[start,[-.105,-.28],[.105,-.28],[-pad,z0-.08,rim],[pad,z0-.08,rim],
    [-pad,z1+.08,rim],[pad,z1+.08,rim]]
  if(name==='Vault')offsets.push([-.28,3.84],[.31,3.84],[1.33,2.76,rim],[-.65,4.46,rim])
  else offsets.push([-.71,3.63],[.28,3.58],[-1.19,3.53,rim])
  let answer,lowest=Infinity
  // Prefer the authored angle. At the rail try the mirrored composition
  // and a small turn inward before displacing the fighter.
  for(const side of [0,1])for(let i=-12;i<=12;i++){
    const rotation=i*pi/24
    const yaw=angle(requested+2*view*side+rotation)
    // Keep the first hip position where the controller left it if possible.
    const s=Math.sin(yaw),c=Math.cos(yaw)
    const base=vec(pos.x-start[0]*c-start[1]*s,0,pos.z+start[0]*s-start[1]*c)
    const {origin,score}=nearestStart(base,offsets,yaw,radius)
    const cost=score+.34*rotation*rotation+.035*side
    if(origin&&cost<lowest){answer={origin,yaw};lowest=cost}
  }
  if(answer)return answer
  throw Error('The deck radius is too small for '+name)
}

// Tiled cut grain. A low-frequency warp, tightly spaced darker pores and
// chipped flecks all follow the same fibres. Generated once for both lifts.
function timber(){
  const w=512,h=192,pixels=new Uint8Array(w*h*4)
  let state=193731
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  const field=Float32Array.from({length:65536},()=>2*random()-1)
  function noise(x,y,n,m){
    const u=n*x,v=m*y,a=Math.floor(u),b=Math.floor(v),fx=smooth(u-a),fy=smooth(v-b)
    const l=a&(n-1),r=(a+1)&(n-1),t=(b&(m-1))*256,k=((b+1)&(m-1))*256
    return (field[t+l]*(1-fx)+field[t+r]*fx)*(1-fy)+(field[k+l]*(1-fx)+field[k+r]*fx)*fy
  }
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w,v=y/h,i=(y*w+x)*4
    const q=v+.012*noise(u,v,4,4)+.005*noise(u,v,8,8)+.0015*noise(u,v,16,16)
    const growth=noise(u,q,4,16),fibre=noise(u,q,16,128)
    const pores=smooth((-noise(u,q,32,256)-.41)*2.5)
    const fleck=smooth((noise(u,q,64,128)+.34*noise(u,v,16,16)-.58)*3)
    const tone=211+17*growth+17*fibre+7*noise(u,v,4,4)-32*pores+36*fleck+26*(random()-.5)
    pixels[i]=Math.min(255,tone+6)
    pixels[i+1]=Math.min(255,tone)
    pixels[i+2]=Math.min(255,tone-4)
    pixels[i+3]=255
  }
  const map=new T.DataTexture(pixels,w,h)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

function finish(roughness,metalness,opacity,map=null){
  const mat=new T.MeshStandardMaterial({map,roughness,metalness,vertexColors:true})
  mat.alphaToCoverage=true
  if(map){mat.bumpMap=map;mat.bumpScale=.0038}
  // The mechanism passes through a socket in the floor. Clip submerged
  // geometry even from a wide view that can see beneath the floating stage.
  mat.onBeforeCompile=s=>{
    s.uniforms.propOpacity=opacity
    const varying='varying float propHeight;\n'
    s.vertexShader=varying+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npropHeight=(modelMatrix*vec4(transformed,1.)).y;')
    s.fragmentShader=varying+'uniform float propOpacity;\n'+s.fragmentShader
      .replace('#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\nif(propHeight<.001||propOpacity<.065)discard;')
      .replace('#include <alphatest_fragment>',
      '#include <alphatest_fragment>\ndiffuseColor.a*=propOpacity;')
  }
  return mat
}

function build(name,wood,metal,cord){
  const {half:x,h,z0,z1,rise}=propLayouts[name],z=(z1-z0)*.5
  const bank=name==='Bank'
  const group=new T.Group(),lift=new T.Group(),socket=new T.Group()
  group.name=name+' mechanism'
  group.add(lift,socket)
  const pieces=new Map(),matrix=new T.Matrix4()
  const deep=0x142f39,teal=0x276669,oak=0xb66238,red=0x77372a
  const aged=0x86542e,gold=0xe3a459,bright=0xf9ca80
  function add(g,material,color,px,py,pz,turn=null,vertical=false){
    if(g.index){const src=g;g=g.toNonIndexed();src.dispose()}
    const uv=g.attributes.uv,n=uv.count,tint=new T.Color(color)
    const {normal,position}=g.attributes
    const rgb=new Float32Array(n*3)
    for(let i=0;i<n;i++){
      if(material===wood){
        // World scale prevents grain from shrinking on short end boards.
        const side=Math.abs(normal.getX(i))>.7,cap=Math.abs(normal.getY(i))>.7
        const a=side?position.getZ(i):position.getX(i)
        const b=cap?position.getZ(i):position.getY(i)
        uv.setXY(i,(vertical?b:a)*.76+py*1.75,(vertical?a:b)*2.06+px*1.5+py*1.2)
      }
      tint.toArray(rgb,i*3)
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    if(turn)g.applyQuaternion(turn)
    g.translate(px,py,pz);g.applyMatrix4(matrix)
    if(!pieces.has(material))pieces.set(material,[])
    pieces.get(material).push(g)
  }
  function box(m,c,X,Y,Z,w,H,d,r=0,vertical=false){
    const geom=r?new RoundedBoxGeometry(w,H,d,1,r):new T.BoxGeometry(w,H,d)
    add(geom,m,c,X,Y,Z,null,vertical)
  }
  function pin(X,Y,Z,r,color=gold){
    add(new T.CylinderGeometry(.8*r,r,.009,8),metal,color,X,Y,Z,
      new T.Quaternion().setFromAxisAngle(vec(1,0,0),pi/2))
  }
  function batch(parent){
    for(const [mat,parts]of pieces){
      const g=mergeGeometries(parts,false)
      for(const p of parts)p.dispose()
      const m=new T.Mesh(g,mat)
      m.castShadow=m.receiveShadow=true
      parent.add(m)
    }
    pieces.clear()
  }
  // A dark iron collar, bronze teeth and flush guide strips.
  box(metal,deep,0,.012,0,2*x+.144,.025,2*z+.144,.009)
  box(metal,aged,0,.026,0,2*x+.111,.016,2*z+.111,.006)
  box(metal,deep,0,.036,0,2*x+.044,.012,2*z+.044,.004)
  for(const s of [-1,1])for(const t of [-1,1]){
    box(metal,gold,s*(x+.014),.035,t*(z+.018),.085,.024,.083,.007)
    box(metal,bright,s*(x-.103),.036,t*(z+.035),.097,.009,.018)
  }
  batch(socket)

  // The cap and wall pad are the actual calibrated contact surfaces.
  // All fasteners and side ornaments sit within the measured outer bounds.
  box(wood,red,0,h*.5,0,2*x-.051,h-.026,2*z-.051,.009)
  box(wood,oak,0,h-.041,0,2*x-.106,.082,2*z,.003)
  box(metal,aged,0,h-.095,0,2*x-.004,.026,2*z-.004,.003)
  box(metal,gold,0,h-.089,0,2*x,.008,2*z,.002)
  for(const s of [-1,1]){
    box(metal,gold,s*(x-.025),h-.041,0,.05,.082,2*z,.003)
    box(metal,aged,s*(x-.0515),h-.041,0,.003,.082,2*z)
    for(const t of [-1,1]){
      box(wood,red,s*(x-.045),(h-.093)*.5,t*(z-.045),.084,h-.128,.084,.006,true)
      for(const y of [.117,h-.153]){
        box(metal,aged,s*(x-.058),y,t*(z-.058),.113,.081,.113,.005)
        box(metal,gold,s*(x-.056),y+.018,t*(z-.056),.112,.018,.112,.004)
      }
    }
  }
  // Each face is assembled in its own local plane, looking outward along +Z.
  function side(a,width,depth,pad){
    const u=width-.085
    matrix.makeRotationY(a).setPosition(Math.sin(a)*depth,0,Math.cos(a)*depth)
    const low=.079,high=h-.097
    const n=bank?18:5
    for(let i=0;i<n;i++){
      const step=(high-low)/n
      const y=low+step*(i+.5)
      const paint=pad?(i%3===1?0xaf5b38:0x9c4f32):
        [teal,0x2b6365,0x26595b,0x306c6c][i%4]
      box(wood,paint,0,y,pad?-.013:-.030,2*u+.011,step-.002,.026,.002)
    }
    for(const y of [.073,h-.123]){
      box(metal,deep,0,y,-.019,2*width-.037,.047,.037,.003)
      box(metal,gold,0,y+.01,-.004,2*width-.056,.008,.007)
    }
    if(pad)return
    for(const s of [-1,1]){
      box(metal,aged,s*(u-.006),h*.5,-.016,.025,h-.254,.028,.003)
      box(metal,gold,s*(u-.014),h*.5,-.004,.006,h-.251,.007)
      for(const y of [.18,h-.217])pin(s*(u-.053),y,-.006,.015)
    }
    // Recessed compass rose, with a hammered centre and brass finials.
    const cy=bank?h*.54:h*.49,r=Math.min(.124,u*.54)
    add(new T.TorusGeometry(r,.007,6,36),metal,gold,0,cy,-.009)
    add(new T.TorusGeometry(.82*r,.003,5,30),metal,aged,0,cy,-.012)
    for(let i=0;i<8;i++){
      const t=i*pi/4
      const len=r*(i%2===0?1.29:.72),base=i%2===0?.215*r:.12*r
      const g=new T.ConeGeometry(base,len,4)
      g.scale(1,1,.17)
      add(g,metal,i%2===0?gold:aged,.5*len*Math.sin(t),cy+.5*len*Math.cos(t),-.009,
        new T.Quaternion().setFromAxisAngle(vec(0,0,1),-t))
    }
    pin(0,cy,-.006,r*.19,bright)
    // A pair of tightly laid rope collars between cast bronze end pieces.
    for(const y of bank?[.43,h-.47]:[.224]){
      for(const s of [-1,1]){
        box(metal,aged,s*(u-.035),y,-.009,.064,.078,.017,.004)
        pin(s*(u-.036),y,-.0047,.015,bright)
      }
      if(u<.1)continue
      for(let j=0;j<3;j++){
        const strand=[]
        const cycles=Math.max(5,Math.round(u*14))
        for(let n=0;n<=cycles*6;n++){
          const k=n/(cycles*6),t=cycles*tau*k+tau*j/3
          strand.push(vec((2*k-1)*(u-.053),y+.006*Math.sin(t),-.012+.006*Math.cos(t)))
        }
        const line=new T.CatmullRomCurve3(strand)
        add(new T.TubeGeometry(line,cycles*6, .0056,4,false),cord,[0xb77a42,0xd9a15c,0x9b5d35][j],0,0,0)
      }
    }
    if(bank)for(const y of [.64,h-.69]){
      box(metal,aged,0,y,-.008,2*u,.037,.013,.004)
      box(metal,gold,0,y+.013,-.003,2*u,.009,.005)
    }
  }
  side(pi,x,z,bank)
  side(0,x,z,false)
  side(-pi/2,z,x,false)
  side(pi/2,z,x,false)
  batch(lift)
  return {group,lift,socket,rise,h,center:(z0+z1)*.5,level:0}
}

// A manually rotated camera can place the entire wall in front of the
// fighter. Cut that obstacle away only while the sightline crosses its
// near face. The authored side angle keeps both boot strikes in view.
function visibility(obj,layout,eye,actor){
  const {group,h,lift}=obj
  const s=Math.sin(group.rotation.y),c=Math.cos(group.rotation.y)
  const ax=actor.x-group.position.x,az=actor.z-group.position.z
  const ex=eye.x-group.position.x,ez=eye.z-group.position.z
  const x=c*ax-s*az,z=s*ax+c*az,u=c*ex-s*ez,v=s*ex+c*ez
  const extent=(layout.z1-layout.z0)*.5,side=Math.sign(z)
  const gap=Math.abs(z)-extent,span=side*(z-v)
  if(gap<=0 || span<=gap)return 1
  const t=gap/span,t2=Math.min(1,(gap+2*extent)/span)
  const a=x+(u-x)*t,b=x+(u-x)*t2
  const near=a*b<0?0:Math.min(Math.abs(a),Math.abs(b))
  const cover=1-smooth((near-layout.half-.04)/(.12+.39*(1-t)))
  const below=1-smooth((eye.y*t-(h+lift.position.y))/ .34)
  const through=smooth((span-gap)/.15)
  // Looking down on the vault pivot, see the whole top and supporting
  // palm. Looking through its end during the run, keep the stance clear.
  const pivot=h<1?smooth(gap/.51):1
  return 1-cover*below*through*pivot
}

export function createProps(scene){
  const grain=timber(),props=new Map()
  for(const name of Object.keys(propLayouts)){
    const opacity={value:1}
    const wood=finish(.62,.075,opacity,grain),metal=finish(.38,.49,opacity),cord=finish(.79,.04,opacity)
    const obj=build(name,wood,metal,cord)
    obj.opacity=opacity
    obj.materials=[wood,metal,cord]
    props.set(name,obj)
    obj.group.visible=false
    scene.add(obj.group)
  }
  function update(performance,dt,immediate=false,camera=null,actor=null){
    const pending=performance?.pending
    const cue=pending?.origin?pending:performance
    for(const [name,obj]of props){
      const {group,lift,socket,h,rise,center}=obj
      const active=cue?.name===name && cue.origin && Number.isFinite(cue.yaw)
      if(active){
        const a=cue.yaw
        group.position.set(cue.origin.x+Math.sin(a)*center,0,cue.origin.z+Math.cos(a)*center)
        group.rotation.y=a
      }
      const goal=active?1:0
      obj.level=immediate?goal:clamp(obj.level+(active?dt/rise:-dt/(rise*.78)))
      group.visible=obj.level>0
      if(!group.visible)continue
      lift.position.y=(h+.01)*(smooth(obj.level)-1)
      socket.scale.y=smooth(obj.level*6)
      const opacity=actor&&camera?visibility(obj,propLayouts[name],camera.position,actor):1
      obj.opacity.value=opacity
    }
  }
  function dispose(){
    for(const {group,materials}of props.values()){
      scene.remove(group)
      group.traverse(o=>o.geometry?.dispose())
      for(const mat of materials)mat.dispose()
    }
    props.clear()
    grain.dispose()
  }
  return {update,dispose}
}
