// Cut away whole sections of railing between the camera and the fighter.
// The posts and ropes stay batched by material and still cast their shadows.
export function createRailFilter(T) {
  const points = [], attenuation = {value:null}
  let current = -1

  function post(at) {
    current = 2 * (points.push(at) - 1)
  }
  function link() {
    ++current
  }
  function mark(geometry) {
    if (current < 0) return
    const indices = new Uint8Array(geometry.attributes.position.count).fill(current)
    geometry.setAttribute('railPart',new T.BufferAttribute(indices,1))
  }
  function register(meshes) {
    current = -1
    attenuation.value = new Float32Array(points.length * 2).fill(1)
    for (const mesh of meshes) {
      // The same brass and timber materials are also used outside the rail.
      const mat = mesh.material.clone()
      mesh.material = mat
      mat.alphaToCoverage = true
      mat.onBeforeCompile = shader => {
        shader.uniforms.railAlpha = attenuation
        const vary = 'varying float railCoverage;\n'
        shader.vertexShader = vary + 'attribute float railPart;\nuniform float railAlpha[' +
          points.length * 2 + '];\n' + shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nrailCoverage=railAlpha[int(railPart)];')
        shader.fragmentShader = vary + shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          '#include <alphatest_fragment>\nif(railCoverage<.10)discard;\ndiffuseColor.a*=railCoverage;')
      }
    }
  }

  const smooth = (a,b,t) => T.MathUtils.smoothstep(t,a,b)
  function update(focus,eye,performanceWeight=0) {
    const n = points.length, alpha = attenuation.value
    const dx = eye.x-focus.x, dz = eye.z-focus.z
    const d = Math.max(.01,Math.hypot(dx,dz))
    const standard = .51 + .58 * smooth(6,11,d)
    // During a split a foot can be a metre to either side of the hips, or
    // that far towards us. Test sightline height from the nearer support.
    const w = Math.min(1,Math.max(0,performanceWeight))
    const width = standard+w*(1.23-standard)
    const front = Math.min(.90,1.03*w/d)
    // At a long zoom the fade should end before a planted hand meets the rail.
    const near = 1-w*Math.max(0,1-5.6/d)

    function visibility(x,z,height) {
      x -= focus.x
      z -= focus.z
      const f = (x*dx+z*dz)/(d*d)
      if (f < -.08 || f > 1.3) return 1
      const dist = Math.abs(x*dz-z*dx)/d
      const cover = 1-smooth(width,width+.24,dist/Math.max(.64,1-f))
      const between = smooth(-.08*near,.09*near,f)*(1-smooth(1.05,1.25,f))
      const below = 1-smooth(height+.08,height+.35,(f-front)/(1-front)*eye.y)
      return 1-cover*between*below
    }

    for (let i=0; i<n; ++i) {
      const p = points[i]
      alpha[i*2] = visibility(p.x,p.z,i%3===0 ? 1.2 : .92)
    }
    for (let i=0; i<n; ++i) {
      const j = (i+1)%n, p = points[i], q = points[j]
      // The view can cross a long rope far from either post or the midpoint.
      const edgeX = q.x-p.x, edgeZ = q.z-p.z
      const side = (p.x-focus.x)*dz-(p.z-focus.z)*dx, change = edgeX*dz-edgeZ*dx
      const u = Math.abs(change)<.00001 ? .5 : Math.min(1,Math.max(0,-side/change))
      const span = visibility(p.x+u*edgeX,p.z+u*edgeZ,.711)
      alpha[i*2+1] = Math.min(alpha[i*2],alpha[j*2],span)
    }
  }
  return {post,link,mark,register,update}
}
