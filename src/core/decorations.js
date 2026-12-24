import * as THREE from 'three'
import { BLOOM_LAYER, TREE_HEIGHT, TREE_RADIUS } from './constants.js'
import { coneRadius } from './shapes.js'
import { createFadeTrack } from './transition.js'

const GOLD = new THREE.Color('#ffcf77')

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(128, 128, 3, 128, 128, 126)
  grad.addColorStop(0, 'rgba(255,250,225,1)')
  grad.addColorStop(0.12, 'rgba(255,222,150,0.85)')
  grad.addColorStop(0.35, 'rgba(255,176,72,0.30)')
  grad.addColorStop(1, 'rgba(255,150,50,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// 螺旋鎏金流光丝带
function createRibbon(phase, dir, colorA, colorB) {
  const segs = 360
  const width = 0.26
  const pos = new Float32Array((segs + 1) * 2 * 3)
  const uv = new Float32Array((segs + 1) * 2 * 2)
  const idx = []
  for (let i = 0; i <= segs; i++) {
    const t = i / segs
    const y = -TREE_HEIGHT / 2 + 0.35 + t * (TREE_HEIGHT - 1.1)
    const cr = coneRadius((y + TREE_HEIGHT / 2) / TREE_HEIGHT)
    const ang = dir * t * Math.PI * 2 * 3.1 + phase + 0.22 * Math.sin(t * 9.0)
    const r = cr * 0.97 + 0.30
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r
    const a = i * 6
    pos[a] = x; pos[a + 1] = y - width / 2; pos[a + 2] = z
    pos[a + 3] = x; pos[a + 4] = y + width / 2; pos[a + 5] = z
    const u = i * 4
    uv[u] = t; uv[u + 1] = 0
    uv[u + 2] = t; uv[u + 3] = 1
    if (i < segs) {
      const k = i * 2
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geo.setIndex(idx)
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uA: { value: new THREE.Color(colorA) },
      uB: { value: new THREE.Color(colorB) },
      uOpacity: { value: 1 }
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uOpacity;
      varying vec2 vUv;
      void main(){
        float edge = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float flow = pow(0.5 + 0.5 * sin(vUv.x * 62.0 - uTime * 3.2), 6.0);
        float shimmer = 0.55 + 0.45 * sin(vUv.x * 18.0 + uTime * 1.4);
        vec3 col = mix(uA, uB, vUv.x) * (0.65 + shimmer * 0.7) + vec3(1.0,0.92,0.72) * flow * 0.9;
        gl_FragColor = vec4(col, (0.28 + flow * 0.85) * edge * uOpacity);
      }
    `
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.layers.enable(BLOOM_LAYER)
  mesh.frustumCulled = false
  return mesh
}

// 约 150 颗彩色金属装饰球
function createOrnaments() {
  const count = 150
  const geo = new THREE.SphereGeometry(0.135, 14, 12)
  const mat = new THREE.MeshStandardMaterial({ metalness: 1.0, roughness: 0.19, envMapIntensity: 1.5, transparent: true, opacity: 1, depthWrite: false })
  const mesh = new THREE.InstancedMesh(geo, mat, count)
  const palette = ['#ffd27a', '#ffcf6b', '#d8382c', '#ff9a35', '#1f9c74', '#f4e2ae', '#b8241c']
  const col = new THREE.Color()
  const bases = []
  const dummy = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    const t = 0.05 + Math.random() * 0.86
    const y = -TREE_HEIGHT / 2 + t * TREE_HEIGHT
    const r = coneRadius(t) * (0.90 + Math.random() * 0.14) + 0.10
    const a = Math.random() * Math.PI * 2
    const p = new THREE.Vector3(Math.cos(a) * r, y - 0.08, Math.sin(a) * r)
    bases.push({ p, phase: Math.random() * 10, size: 0.72 + Math.random() * 0.85 })
    dummy.position.copy(p)
    dummy.scale.setScalar(bases[i].size)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
    col.set(palette[Math.floor(Math.random() * palette.length)])
    mesh.setColorAt(i, col)
  }
  mesh.instanceMatrix.needsUpdate = true
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return { mesh, bases, dummy }
}

// 250 颗闪烁微米彩灯
function createMicrolights() {
  const count = 250
  const pos = new Float32Array(count * 3)
  const col = new Float32Array(count * 3)
  const seed = new Float32Array(count)
  const palette = [[1, 0.86, 0.55], [1, 0.98, 0.82], [1, 0.42, 0.28], [0.45, 1, 0.68], [1, 0.62, 0.22]]
  for (let i = 0; i < count; i++) {
    const t = 0.02 + Math.random() * 0.94
    const y = -TREE_HEIGHT / 2 + t * TREE_HEIGHT
    const r = coneRadius(t) * 0.99 + 0.06
    const a = Math.random() * Math.PI * 2
    pos[i * 3] = Math.cos(a) * r
    pos[i * 3 + 1] = y
    pos[i * 3 + 2] = Math.sin(a) * r
    const c = palette[Math.floor(Math.random() * palette.length)]
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]
    seed[i] = Math.random()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }, uOpacity: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aSeed;
      uniform float uTime; uniform float uPixelRatio;
      varying vec3 vC; varying float vT;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        float tw = pow(0.5 + 0.5 * sin(uTime * (2.0 + aSeed * 5.0) + aSeed * 70.0), 3.0);
        vT = tw; vC = aColor;
        gl_PointSize = clamp((2.0 + tw * 5.5) * uPixelRatio * (30.0 / max(-mv.z, 0.5)), 1.0, 15.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vC; varying float vT; uniform float uOpacity;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        if(d > 0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vC * (0.6 + vT * 1.8) + vec3(1.0,0.9,0.7) * pow(a,4.0) * 0.5, a * (0.35 + vT * 0.85) * uOpacity);
      }
    `
  })
  const p = new THREE.Points(geo, mat)
  p.layers.enable(BLOOM_LAYER)
  p.frustumCulled = false
  return p
}

// 树顶发光八角伯利恒之星
function createStar(glowTex) {
  const group = new THREE.Group()
  const shape = new THREE.Shape()
  const spikes = 8
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? 0.92 : 0.34
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y)
  }
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.045, bevelSegments: 2 })
  geo.center()
  const core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff0c4, toneMapped: false, transparent: true, opacity: 1 }))
  core.layers.enable(BLOOM_LAYER)
  group.add(core)

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd489, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.62
  }))
  glow.scale.set(3.6, 3.6, 1)
  glow.layers.enable(BLOOM_LAYER)
  group.add(glow)

  const ray = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 5.2),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform float uTime; uniform float uOpacity;
        void main(){
          vec2 p = vUv - 0.5;
          float r = length(p);
          float a = atan(p.y, p.x);
          float rays = pow(abs(cos(a * 4.0)), 42.0);
          float fade = exp(-r * 9.0);
          float rot = 0.85 + 0.15 * sin(uTime * 1.2);
          gl_FragColor = vec4(vec3(1.0, 0.84, 0.52), rays * fade * rot * 0.48 * uOpacity);
        }
      `
    })
  )
  ray.layers.enable(BLOOM_LAYER)
  group.add(ray)

  const light = new THREE.PointLight(0xffd08a, 12, 22, 2)
  group.add(light)
  group.position.set(0, TREE_HEIGHT / 2 + 0.62, 0)
  return { group, core, glow, ray, light }
}

// 树底旋转的暖金星盘光纹地板
function createFloor() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform float uTime; uniform float uOpacity;
        void main(){
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float a = atan(p.y, p.x) + uTime * 0.22;
          float rings = pow(0.5 + 0.5 * sin(r * 34.0 - uTime * 1.6), 5.0);
          float spokes = pow(0.5 + 0.5 * sin(a * 18.0 + uTime * 0.5), 8.0);
          float halo = exp(-r * 4.2);
          float inner = exp(-r * 9.0);
          float pattern = (rings * 0.55 + spokes * 0.45) * exp(-r * 2.6);
          vec3 col = mix(vec3(1.0, 0.62, 0.24), vec3(1.0, 0.90, 0.62), inner);
          gl_FragColor = vec4(col * (pattern * 1.4 + inner * 0.7), (pattern * 0.55 + inner * 0.35 + halo * 0.10) * uOpacity);
        }
      `
    })
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -TREE_HEIGHT / 2 - 0.12
  mesh.layers.enable(BLOOM_LAYER)
  return mesh
}

export function createDecorations(scene) {
  const group = new THREE.Group()
  const glowTex = glowTexture()

  const ribbon1 = createRibbon(0, 1, '#ffbe57', '#fff0bd')
  const ribbon2 = createRibbon(Math.PI, -1, '#fff2c8', '#e59a37')
  group.add(ribbon1, ribbon2)

  const ornaments = createOrnaments()
  group.add(ornaments.mesh)

  const microlights = createMicrolights()
  group.add(microlights)

  const star = createStar(glowTex)
  group.add(star.group)

  const floor = createFloor()
  group.add(floor)

  scene.add(group)

  // 树饰整体作为一个「角色」进出场：淡出时轻旋上浮收缩，淡入时落回展开
  const fade = createFadeTrack({ enter: 1.5, exit: 1.05 })
  fade.snap(true)

  return {
    group,
    get fade() { return fade.value },
    warmup() { fade.snap(true); this.update(0, 0) },
    resetInitial() { fade.snap(true); this.update(0, 0) },
    setPixelRatio(pr) { microlights.material.uniforms.uPixelRatio.value = pr },
    // 设置目标可见状态，实际由缓动轨驱动，任意双向切换都有衔接
    setTarget(v) { fade.set(v) },
    update(dt, t) {
      const f = fade.update(dt)
      group.visible = f > 0.002
      if (!group.visible) return

      // 空间进出场：退场时轻微上浮、旋转、收缩
      group.scale.setScalar(0.93 + 0.07 * f)
      group.position.y = (1 - f) * 0.72
      group.rotation.y = (1 - f) * 0.28

      // 各层材质统一随可见度渐隐/渐显
      ribbon1.material.uniforms.uOpacity.value = f
      ribbon2.material.uniforms.uOpacity.value = f
      microlights.material.uniforms.uOpacity.value = f
      floor.material.uniforms.uOpacity.value = f
      star.ray.material.uniforms.uOpacity.value = f
      star.core.material.opacity = f
      star.glow.material.opacity = (0.52 + 0.14 * Math.sin(t * 1.8)) * f
      star.light.intensity = 12 * f
      ornaments.mesh.material.opacity = f

      ribbon1.material.uniforms.uTime.value = t
      ribbon2.material.uniforms.uTime.value = t
      microlights.material.uniforms.uTime.value = t
      floor.material.uniforms.uTime.value = t
      star.ray.material.uniforms.uTime.value = t
      star.core.rotation.z = t * 0.16
      star.group.position.y = TREE_HEIGHT / 2 + 0.62 + Math.sin(t * 0.9) * 0.045

      const { bases, dummy, mesh } = ornaments
      const grow = 0.40 + 0.60 * f   // 彩球随进出场收缩 / 生长
      for (let i = 0; i < bases.length; i++) {
        const b = bases[i]
        dummy.position.set(
          b.p.x + Math.sin(t * 0.8 + b.phase) * 0.025,
          b.p.y + Math.sin(t * 1.1 + b.phase) * 0.035,
          b.p.z + Math.cos(t * 0.9 + b.phase) * 0.025
        )
        dummy.rotation.set(t * 0.25 + b.phase, t * 0.3, 0)
        dummy.scale.setScalar(b.size * grow)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
    }
  }
}
