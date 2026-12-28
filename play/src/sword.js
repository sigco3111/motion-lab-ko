import {MeshDepthMaterial,RGBADepthPacking} from 'three'
const saturate=v=>Math.max(0,Math.min(1,v))
export function equipBlade(fighter){
 const prop=fighter.getObjectByName('DawnBlade')
 if(!prop)return null
 const geo=prop.geometry
 geo.computeBoundingBox()
 const min=geo.boundingBox.min.z,max=geo.boundingBox.max.z
 const extent={value:-.1},shine={value:1}
 // The surface travels along the actual weapon in bind space. The edge of
 // the moving reveal casts the same shadow as the steel in the color pass.
 function pass(material,color){
  material.onBeforeCompile=s=>{
   s.uniforms.drawAmount=extent;s.uniforms.edgeLight=shine
   s.vertexShader='varying float swordU;\n'+s.vertexShader.replace('#include <begin_vertex>',
     '#include <begin_vertex>\nswordU=(position.z-('+min.toFixed(7)+'))/'+(max-min).toFixed(7)+';')
   s.fragmentShader='uniform float drawAmount; uniform float edgeLight; varying float swordU;\n'+
     s.fragmentShader.replace('void main() {','void main() {\nif(swordU>drawAmount) discard;')
   if(color)s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',
    'outgoingLight+=vec3(2.55,1.12,.36)*edgeLight*(1.-smoothstep(0.,.062,drawAmount-swordU));\n#include <opaque_fragment>')
  }
  material.customProgramCacheKey=()=>color?'steelColor':'steelDepth'
 }
 prop.visible=false
 prop.material.roughness=prop.material.metalness=1
 pass(prop.material,true)
 prop.customDepthMaterial=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
 pass(prop.customDepthMaterial,false)
 return (performance,fx)=>{
  const k=performance?.name==='Dawn'?saturate((performance.weight-.08)/.78):0
  prop.visible=k>0
  shine.value=fx?1:0
  extent.value=k*1.09
 }
}
