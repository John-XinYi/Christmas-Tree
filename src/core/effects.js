import * as THREE from 'three'
import { BLOOM_LAYER } from './constants.js'

// ---------- 飘雪 ----------
function createSnow() {
  const n = 2600
  const pos = new Float32Array(n * 3)
  const seed = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 46
    pos[i * 3 + 1] = (Math.random() - 0.5) * 40
    pos[i * 3 + 2] = (Math.random() - 0.5) * 34 - 4
    seed[i] = Math.random()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1))
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixelRatio: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aSeed; uniform float uTime; uniform float uPixelRatio;
      varying float vA;
      void main(){
        vec3 p = position;
        float sp = 1.4 + aSeed * 2.6;
        p.y = mod(p.y - uTime * sp + 20.0, 40.0) - 20.0;
        p.x += sin(uTime * 0.55 + aSeed * 42.0) * 0.9;
        p.z += cos(uTime * 0.42 + aSeed * 31.0) * 0.5;
        vec4 mv = modelViewMatrix * vec4(p,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((1.6 + aSeed * 2.6) * uPixelRatio * (32.0 / max(-mv.z, 0.5)), 1.0, 8.0);
        vA = 0.28 + 0.72 * aSeed;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        if(d>0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(1.0, 0.94, 0.82) * (0.7 + a), a * vA * 0.85);
      }
    `
  })
  const p = new THREE.Points(geo, mat)
  p.frustumCulled = false
  p.layers.enable(BLOOM_LAYER)
  return p
}

// ---------- 暖金极光幕 ----------
function createAurora() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 38, 1, 1),
    new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform float uTime;
        void main(){
          float x = vUv.x;
          float wave = sin(x * 9.0 + uTime * 0.55) * 0.10 + sin(x * 23.0 - uTime * 0.35) * 0.035;
          float curtain = exp(-pow((vUv.y - 0.72 + wave) * 4.2, 2.0));
          float stripes = 0.55 + 0.45 * sin(x * 46.0 + uTime * 0.9 + sin(x * 7.0) * 3.0);
          float taper = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
          vec3 col = mix(vec3(1.0, 0.58, 0.22), vec3(1.0, 0.90, 0.55), vUv.y);
          col = mix(col, vec3(0.55, 0.95, 0.62), 0.18 * sin(x * 5.0 + uTime * 0.4));
          gl_FragColor = vec4(col, curtain * stripes * taper * 0.30);
        }
      `
    })
  )
  mesh.position.set(0, 6, -24)
  mesh.layers.enable(BLOOM_LAYER)
  return mesh
}

// ---------- 金色流星雨 ----------
function createMeteors() {
  const group = new THREE.Group()
  const mat = new THREE.ShaderMaterial({
    uniforms: {},
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      void main(){
        float tail = pow(vUv.y, 2.2);
        float w = smoothstep(0.5, 0.0, abs(vUv.x - 0.5));
        gl_FragColor = vec4(vec3(1.0, 0.82, 0.45) * (0.5 + tail), w * tail * 0.9);
      }
    `
  })
  const list = []
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 2.0 + Math.random() * 2.6), mat)
    m.rotation.z = -Math.PI / 4 - 0.25
    m.layers.enable(BLOOM_LAYER)
    group.add(m)
    list.push({ m, speed: 7 + Math.random() * 11, delay: Math.random() * 9 })
  }
  function reset(o) {
    o.m.position.set(-22 + Math.random() * 34, 12 + Math.random() * 12, -8 + Math.random() * 14)
    o.delay = Math.random() * 4
  }
  list.forEach(reset)
  return { group, list, reset }
}

// ---------- 拖尾烟花 + 爱心烟花 ----------
function createFireworks() {
  const N = 3200
  const pos = new Float32Array(N * 3)
  const col = new Float32Array(N * 3)
  const alpha = new Float32Array(N)
  const vel = new Float32Array(N * 3)
  const life = new Float32Array(N)
  const maxLife = new Float32Array(N)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3))
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1))
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aColor; attribute float aAlpha; uniform float uPixelRatio;
      varying vec3 vC; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(4.5 * uPixelRatio * (34.0 / max(-mv.z, 0.5)), 1.0, 16.0);
        vC = aColor; vA = aAlpha;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vC; varying float vA;
      void main(){
        if(vA <= 0.001) discard;
        float d = length(gl_PointCoord - 0.5);
        if(d>0.5) discard;
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vC * (0.8 + a * 1.4), a * vA);
      }
    `
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.layers.enable(BLOOM_LAYER)

  let cursor = 0
  const rockets = []
  const palette = [
    [1.0, 0.80, 0.38], [1.0, 0.42, 0.30], [0.98, 0.72, 0.95],
    [0.52, 0.90, 1.0], [0.60, 1.0, 0.66], [1.0, 0.95, 0.78]
  ]

  function emit(x, y, z, vx, vy, vz, c, lf) {
    const i = cursor
    cursor = (cursor + 1) % N
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z
    vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2]
    life[i] = lf; maxLife[i] = lf; alpha[i] = 1
  }

  function explode(r) {
    const c = r.color
    const count = 320
    if (r.heart) {
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2
        const bx = 16 * Math.pow(Math.sin(a), 3)
        const by = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
        const s = 0.16 + Math.random() * 0.05
        emit(r.x, r.y, r.z, bx * s + (Math.random() - 0.5) * 0.5, (by + 3) * s + (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 1.2, [1.0, 0.36 + Math.random() * 0.2, 0.42], 1.9 + Math.random() * 0.9)
      }
    } else {
      for (let k = 0; k < count; k++) {
        const th = Math.random() * Math.PI * 2
        const ph = Math.acos(2 * Math.random() - 1)
        const sp = 3.2 + Math.random() * 5.4
        const cc = Math.random() < 0.28 ? [1.0, 0.90, 0.65] : c
        emit(r.x, r.y, r.z, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp,
          cc, 1.5 + Math.random() * 1.4)
      }
    }
  }

  function launch(heart = false) {
    const x = (Math.random() - 0.5) * 20
    const z = (Math.random() - 0.5) * 8
    const color = palette[Math.floor(Math.random() * palette.length)]
    rockets.push({ x, y: -7.5, z, vy: 9 + Math.random() * 3, target: 1 + Math.random() * 8, color, heart: heart || Math.random() < 0.22 })
  }

  function update(dt) {
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]
      r.vy -= dt * 2.4
      r.y += r.vy * dt
      // 升空拖尾
      for (let k = 0; k < 3; k++) {
        emit(r.x + (Math.random() - 0.5) * 0.12, r.y - Math.random() * 0.4, r.z,
          (Math.random() - 0.5) * 0.4, -0.6 - Math.random(), (Math.random() - 0.5) * 0.4,
          [1.0, 0.82, 0.45], 0.45)
      }
      if (r.vy < 1.2 || r.y >= r.target) { explode(r); rockets.splice(i, 1) }
    }
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) { if (alpha[i] !== 0) alpha[i] = 0; continue }
      life[i] -= dt
      const drag = Math.exp(-dt * 0.85)
      vel[i * 3] *= drag; vel[i * 3 + 1] = vel[i * 3 + 1] * drag - dt * 2.2; vel[i * 3 + 2] *= drag
      pos[i * 3] += vel[i * 3] * dt
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt
      alpha[i] = Math.max(0, life[i] / maxLife[i]) ** 1.3
    }
    geo.attributes.position.needsUpdate = true
    geo.attributes.aColor.needsUpdate = true
    geo.attributes.aAlpha.needsUpdate = true
  }

  return { points, update, launch, setPixelRatio(pr) { mat.uniforms.uPixelRatio.value = pr } }
}

// ---------- 指尖金色流光 ----------
function createTrail() {
  const n = 110
  const pos = new Float32Array(n * 3)
  const alpha = new Float32Array(n)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1))
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float aAlpha; uniform float uPixelRatio; varying float vA;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((2.0 + aAlpha * 10.0) * uPixelRatio * (32.0/max(-mv.z,0.5)), 1.0, 20.0);
        vA = aAlpha;
      }
    `,
    fragmentShader: /* glsl */`
      varying float vA;
      void main(){
        if(vA < 0.001) discard;
        float d = length(gl_PointCoord-0.5);
        if(d>0.5) discard;
        float a = smoothstep(0.5,0.0,d);
        gl_FragColor = vec4(vec3(1.0,0.85,0.48)*(0.7+a), a*vA*0.85);
      }
    `
  })
  const points = new THREE.Points(geo, mat)
  points.frustumCulled = false
  points.layers.enable(BLOOM_LAYER)
  let head = 0
  return {
    points,
    push(x, y, z) {
      pos[head * 3] = x; pos[head * 3 + 1] = y; pos[head * 3 + 2] = z
      alpha[head] = 1
      head = (head + 1) % n
      for (let i = 0; i < n; i++) alpha[i] = Math.max(0, alpha[i] - 0.022)
      geo.attributes.position.needsUpdate = true
      geo.attributes.aAlpha.needsUpdate = true
    },
    fade() {
      for (let i = 0; i < n; i++) alpha[i] = Math.max(0, alpha[i] - 0.022)
      geo.attributes.aAlpha.needsUpdate = true
    },
    setPixelRatio(pr) { mat.uniforms.uPixelRatio.value = pr }
  }
}

// ---------- 立体旋转金环 ----------
function createSaturnRings() {
  const group = new THREE.Group()
  const specs = [
    { r: 4.9, tube: 0.045, rot: [-0.36, 0.0, 0.0], color: 0xffd58a, op: 0.95 },
    { r: 5.35, tube: 0.10, rot: [-0.36, 0.28, 0.12], color: 0xffae52, op: 0.35 },
    { r: 4.35, tube: 0.06, rot: [-0.36, -0.22, -0.1], color: 0xfff0c0, op: 0.7 }
  ]
  for (const s of specs) {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(s.r, s.tube, 10, 240),
      new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: s.op, blending: THREE.AdditiveBlending, depthWrite: false })
    )
    m.rotation.set(...s.rot)
    m.layers.enable(BLOOM_LAYER)
    group.add(m)
  }
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0xd9a34f, metalness: 1, roughness: 0.25, transparent: true, opacity: 0.85 })
  )
  group.add(planet)
  return { group, planet }
}

export function createEffects(scene) {
  const snow = createSnow()
  const aurora = createAurora()
  const meteors = createMeteors()
  const fireworks = createFireworks()
  const trail = createTrail()
  const rings = createSaturnRings()
  scene.add(snow, aurora, meteors.group, fireworks.points, trail.points, rings.group)

  let mode = 0
  let launchTimer = 0

  function setMode(m) {
    mode = m
    snow.visible = m === 4
    aurora.visible = m === 4
    meteors.group.visible = m === 4
    rings.group.visible = m === 7
    if (m === 5) { launchTimer = 0; fireworks.launch(true); fireworks.launch() }
  }
  setMode(0)

  return {
    setMode,
    setPixelRatio(pr) {
      snow.material.uniforms.uPixelRatio.value = pr
      fireworks.setPixelRatio(pr)
      trail.setPixelRatio(pr)
    },
    setPointerWorld(v) { trail.push(v.x, v.y, v.z) },
    launchFirework() { fireworks.launch() },
    update(dt, t) {
      if (mode === 4) {
        snow.material.uniforms.uTime.value = t
        aurora.material.uniforms.uTime.value = t
        for (const o of meteors.list) {
          if (o.delay > 0) { o.delay -= dt; o.m.visible = false; continue }
          o.m.visible = true
          o.m.position.x += o.speed * dt * 0.72
          o.m.position.y -= o.speed * dt * 0.72
          if (o.m.position.y < -14 || o.m.position.x > 26) meteors.reset(o)
        }
      }
      if (mode === 5) {
        launchTimer += dt
        if (launchTimer > 0.72) { launchTimer = 0; fireworks.launch() }
      }
      fireworks.update(dt)
      trail.fade()
      if (mode === 7) {
        rings.group.rotation.y = t * 0.24
        rings.group.rotation.z = Math.sin(t * 0.3) * 0.06
        rings.planet.rotation.y = t * 0.5
      }
    }
  }
}
