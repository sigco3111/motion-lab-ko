import { Matrix4, Quaternion, Vector3 } from 'three'

// A pressure marker cannot tell how low the tip of a rolling claw is.
// Build a small skin from the sole vertices, in their owning bones' rest
// coordinates. A blend then needs just one scalar dot product per influence
// to find ground height. These supports move with animated digits.
class Sole {
  constructor(mesh, pad, band) {
    const bones=mesh.skeleton.bones
    this.bones=[]
    const id=new Map()
    pad.traverse(b=>{
      if(!b.isBone)return
      const j=bones.indexOf(b)
      if(j<0)return
      id.set(j,this.bones.length)
      this.bones.push(b)
    })
    const rest=mesh.skeleton.boneInverses.map(m=>new Matrix4().multiplyMatrices(m,mesh.bindMatrix))
    const {skinIndex:index,skinWeight:weight,position:vertex}=mesh.geometry.attributes
    const values=[],rows=[],ends=[]
    const p=new Vector3()
    for(let i=0;i<vertex.count;i++){
      if(vertex.getY(i)>band)continue
      let good=true
      for(let k=0;k<4;k++){
        if(weight.getComponent(i,k)>0&&!id.has(index.getComponent(i,k))) {good=false;break}
      }
      if(!good)continue
      for(let k=0;k<4;k++){
        const j=index.getComponent(i,k), w=weight.getComponent(i,k)
        if(w<=0)continue
        p.fromBufferAttribute(vertex,i).applyMatrix4(rest[j]).multiplyScalar(w)
        values.push(p.x,p.y,p.z,w)
        rows.push(4*id.get(j))
      }
      ends.push(values.length)
    }
    this.values=new Float32Array(values)
    this.rows=new Uint16Array(rows)
    this.ends=new Uint32Array(ends)
    this.row=new Float64Array(this.bones.length*4)
    this.quat=new Quaternion()
    this.axis=new Vector3()
  }
  bottom(leg){
    // Express world up in the coming pad frame, then in the current
    // world frame. The remaining yaw correction leaves up unchanged.
    this.quat.copy(leg.orientation).invert()
    const axis=this.axis.set(0,1,0).applyQuaternion(this.quat).transformDirection(leg.pad.matrixWorld)
    const {bones,row,values,rows,ends}=this
    const {x,y,z}=axis
    for(let i=0;i<bones.length;i++) {
      const m=bones[i].matrixWorld.elements
      for(let j=0;j<16;j+=4)row[4*i+j/4]=x*m[j]+y*m[j+1]+z*m[j+2]
    }
    let low=Infinity,k=0
    for(let i=0;i<ends.length;i++){
      let h=0
      while(k<ends[i]){
        const j=rows[k/4]
        h+=values[k]*row[j]+values[k+1]*row[j+1]+values[k+2]*row[j+2]+values[k+3]*row[j+3]
        k+=4
      }
      if(h<low)low=h
    }
    return low-axis.dot(leg.raw)
  }
}

export function bindSoles(library,legs) {
  let body
  library.scene.traverse(n=>{
    if(n.isSkinnedMesh && (!body || n.geometry.attributes.position.count>body.geometry.attributes.position.count)) body=n
  })
  if(!body)return
  for(const leg of legs){
    const skin=new Sole(body,leg.pad,library.cat?.024*library.scale:.075)
    if(skin.ends.length)leg.sole=skin
  }
}
