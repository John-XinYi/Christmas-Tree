import * as THREE from 'three'

// 深邃暖冬夜空渐变（不是死板纯黑）+ 暖金色散景光斑
function bokehTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62)
  grad.addColorStop(0, 'rgba(255,236,190,0.95)')
  grad.addColorStop(0.18, 'rgba(255,205,130,0.72)')
  grad.addColorStop(0.48, 'rgba(255,166,80,0.22)')
  grad.addColorStop(1, 'rgba(255,150,60,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function createBackground(scene) {
  const group = new THREE.Group()

  // 大尺度渐变天幕，放在所有物体之后
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }
      `,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform float uTime;
        void main(){
          vec3 top = vec3(0.030, 0.020, 0.045);
          vec3 mid = vec3(0.075, 0.040, 0.052);
          vec3 low = vec3(0.115, 0.060, 0.042);
          vec3 col = mix(low, mid, smoothstep(0.0, 0.55, vUv.y));
          col = mix(col, top, smoothstep(0.45, 1.0, vUv.y));
          // 中央暖金地平光晕
          float glow = exp(-pow((vUv.x - 0.5) * 2.2, 2.0) - pow((vUv.y - 0.34) * 3.0, 2.0));
          col += vec3(0.13, 0.065, 0.020) * glow * (0.85 + 0.15 * sin(uTime * 0.35));
          // 极细微噪点，避免色带
          float n = fract(sin(dot(vUv * 1024.0, vec2(12.9898, 78.233))) * 43758.5453);
          col += (n - 0.5) * 0.008;
          gl_FragColor = vec4(col, 1.0);
        }
      `
    })
  )
  sky.frustumCulled = false
  sky.renderOrder = -100
  group.add(sky)

  // 暖金散景光斑
  const tex = bokehTexture()
  const sprites = []
  for (let i = 0; i < 56; i++) {
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, depthTest: false,
      opacity: 0.10 + Math.random() * 0.30,
      color: new THREE.Color().setHSL(0.09 + Math.random() * 0.05, 0.75, 0.62)
    })
    const s = new THREE.Sprite(mat)
    const size = 0.6 + Math.pow(Math.random(), 1.6) * 4.2
    s.scale.set(size, size, 1)
    s.position.set((Math.random() - 0.5) * 70, (Math.random() - 0.5) * 42, -22 - Math.random() * 26)
    s.renderOrder = -90
    s.userData = { phase: Math.random() * 10, speed: 0.12 + Math.random() * 0.35, baseY: s.position.y, size }
    group.add(s)
    sprites.push(s)
  }

  scene.add(group)

  return {
    group,
    update(dt, t) {
      sky.material.uniforms.uTime.value = t
      for (const s of sprites) {
        const d = s.userData
        s.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 1.4
        s.material.opacity = 0.10 + 0.22 * (0.5 + 0.5 * Math.sin(t * d.speed * 1.7 + d.phase))
      }
    }
  }
}
