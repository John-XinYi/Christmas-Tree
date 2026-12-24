import * as THREE from 'three'
import { BLOOM_LAYER } from './constants.js'

const LABELS = ['暖冬记忆', '平安夜', '星光与你', '圣诞快乐', '家的温度', '雪夜微光', '岁岁年年', '金色时刻', '冬日私语', '灯火可亲', '与你同在', '此刻永恒', '暖意长存', '雪落无声', '心之所向', '如期而至']

function prng(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
}

// 暖金羊皮纸底纹（纤维颗粒 + 双层压金边 + 照片窗压线）
function parchmentTexture() {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 608
  const g = c.getContext('2d')
  const r = prng(20261224)

  const grad = g.createRadialGradient(256, 280, 40, 256, 304, 420)
  grad.addColorStop(0, '#fbf0d8')
  grad.addColorStop(0.62, '#f2dfb6')
  grad.addColorStop(1, '#dcc292')
  g.fillStyle = grad
  g.fillRect(0, 0, 512, 608)

  // 纸纤维颗粒
  for (let i = 0; i < 9000; i++) {
    const x = r() * 512, y = r() * 608
    g.fillStyle = r() > 0.5 ? `rgba(140,96,44,${0.02 + r() * 0.055})` : `rgba(255,248,224,${0.03 + r() * 0.07})`
    g.fillRect(x, y, 1 + r() * 1.6, 1)
  }
  for (let i = 0; i < 220; i++) {
    g.strokeStyle = `rgba(150,105,55,${0.015 + r() * 0.035})`
    g.lineWidth = 0.6
    const x = r() * 512, y = r() * 608, len = 8 + r() * 42
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (r() - 0.5) * 3); g.stroke()
  }
  // 轻微陈旧水渍
  for (let i = 0; i < 7; i++) {
    const x = r() * 512, y = r() * 608, rad = 40 + r() * 90
    const st = g.createRadialGradient(x, y, rad * 0.3, x, y, rad)
    st.addColorStop(0, 'rgba(160,112,52,0.035)')
    st.addColorStop(1, 'rgba(160,112,52,0)')
    g.fillStyle = st; g.fillRect(x - rad, y - rad, rad * 2, rad * 2)
  }
  // 双层压金边
  g.strokeStyle = 'rgba(168,116,48,0.62)'; g.lineWidth = 2.4
  g.strokeRect(11, 11, 490, 586)
  g.strokeStyle = 'rgba(214,170,96,0.40)'; g.lineWidth = 1
  g.strokeRect(18, 18, 476, 572)
  // 照片窗压线（与 1.52 x 1.52 的照片平面对应）
  g.strokeStyle = 'rgba(96,64,28,0.50)'; g.lineWidth = 2
  g.strokeRect(29.5, 21, 453, 454)
  // 底部细金线
  g.strokeStyle = 'rgba(170,120,56,0.45)'; g.lineWidth = 1
  g.beginPath(); g.moveTo(40, 500); g.lineTo(472, 500); g.stroke()
  g.fillStyle = 'rgba(170,120,56,0.8)'
  g.font = '16px Georgia, serif'; g.textAlign = 'center'
  g.fillText('✦', 256, 506)

  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// 手写风中文标签 + DEC 2026 日期印记
function drawLabel(entry) {
  const { c, index, tex } = entry
  const g = c.getContext('2d')
  const w = c.width, h = c.height
  g.clearRect(0, 0, w, h)
  const text = LABELS[index % LABELS.length]

  g.save()
  g.translate(38, h * 0.54)
  g.rotate(-0.035)
  g.textAlign = 'left'; g.textBaseline = 'middle'
  g.fillStyle = '#8a5a26'
  g.shadowColor = 'rgba(120,80,30,0.25)'; g.shadowBlur = 2
  g.font = '58px "Ma Shan Zheng", "Zhi Mang Xing", "Kaiti SC", "STKaiti", "KaiTi", cursive'
  g.fillText(text, 0, 0)
  g.restore()

  // 日期钢印
  g.save()
  g.translate(w - 112, h * 0.52)
  g.rotate(-0.09)
  g.strokeStyle = 'rgba(150,100,44,0.75)'; g.lineWidth = 2
  g.strokeRect(-86, -25, 172, 50)
  g.strokeStyle = 'rgba(150,100,44,0.35)'; g.lineWidth = 1
  g.strokeRect(-81, -20, 162, 40)
  g.fillStyle = 'rgba(138,90,38,0.88)'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.font = '26px "Cinzel", Georgia, serif'
  g.fillText('DEC 2026', 0, 2)
  g.restore()

  tex.needsUpdate = true
}

function labelTexture(index, registry) {
  const c = document.createElement('canvas')
  c.width = 640; c.height = 126
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const entry = { c, index, tex }
  drawLabel(entry)
  registry.push(entry)
  return tex
}

function applyCover(tex) {
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  const img = tex.image
  if (!img || !img.width || !img.height) return
  const w = img.width, h = img.height
  if (w > h) { const r = h / w; tex.repeat.set(r, 1); tex.offset.set((1 - r) / 2, 0) }
  else { const r = w / h; tex.repeat.set(1, r); tex.offset.set(0, (1 - r) / 2) }
}

// 电影暖金胶片片元着色器：统一暖调、细腻颗粒、光学暗角、高光柔和压缩
function filmMaterial(tex, seed) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: tex },
      uRepeat: { value: tex.repeat },
      uOffset: { value: tex.offset },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uSeed: { value: seed }
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uMap;
      uniform vec2 uRepeat;
      uniform vec2 uOffset;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSeed;
      varying vec2 vUv;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      void main(){
        vec2 uv = vUv * uRepeat + uOffset;
        vec3 c = texture2D(uMap, uv).rgb;

        // 轻微去饱和 + 暖金胶片色调
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        c = mix(vec3(l), c, 0.87);
        c *= vec3(1.075, 0.985, 0.855);
        c += vec3(0.030, 0.016, 0.004) * (1.0 - l);

        // 高光柔和压缩（软膝），避免偏亮照片泛白刺眼
        float m = max(max(c.r, c.g), c.b);
        float knee = 0.70;
        float comp = m > knee ? knee + (1.0 - knee) * (1.0 - exp(-(m - knee) / (1.0 - knee))) : m;
        c *= comp / max(m, 0.001);

        // 柔和胶片 S 曲线
        c = c * c * (3.0 - 2.0 * c) * 0.32 + c * 0.68;

        // 柔和光学暗角
        float d = length((vUv - 0.5) * vec2(1.05, 1.0));
        float vig = smoothstep(0.82, 0.20, d);
        c *= mix(0.72, 1.0, vig);

        // 细腻动态胶片颗粒（中灰区最明显）
        vec2 gp = floor(vUv * vec2(780.0, 780.0)) + floor(uTime * 18.0) * vec2(13.0, 7.0) + uSeed * 97.0;
        float g = hash(gp) - 0.5;
        c += g * 0.030 * (0.45 + 0.55 * (1.0 - abs(l * 2.0 - 1.0)));

        // 暖金高光晕散
        c += vec3(0.045, 0.028, 0.008) * pow(max(comp, 0.0), 4.0);

        gl_FragColor = vec4(c, uOpacity);
      }
    `
  })
}

function createCard(texture, parchment, labelTex, index) {
  const group = new THREE.Group()
  group.userData = { card: true, index }

  // 外圈温暖橙金微光边框
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.09, 2.42),
    new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform float uOpacity; uniform float uTime;
        void main(){
          vec2 p = abs(vUv - 0.5) * 2.0;
          float edge = max(p.x, p.y);
          float ring = smoothstep(0.82, 0.94, edge) * smoothstep(1.0, 0.96, edge);
          float halo = smoothstep(0.70, 1.0, edge) * 0.26;
          float flick = 0.88 + 0.12 * sin(uTime * 1.9);
          vec3 col = mix(vec3(1.0, 0.44, 0.14), vec3(1.0, 0.76, 0.36), smoothstep(0.85, 1.0, edge));
          gl_FragColor = vec4(col * flick, (ring * 0.95 + halo) * uOpacity);
        }
      `
    })
  )
  glow.position.z = -0.016
  glow.renderOrder = 8
  glow.layers.enable(BLOOM_LAYER)
  group.add(glow)

  // 暖金羊皮纸卡片
  const frameMat = new THREE.MeshBasicMaterial({ map: parchment, transparent: true, opacity: 1, side: THREE.DoubleSide, toneMapped: false, depthWrite: false })
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 2.06), frameMat)
  frame.renderOrder = 10
  frame.userData = { cardIndex: index }
  group.add(frame)

  // 照片窗内压线
  const keylineMat = new THREE.MeshBasicMaterial({ color: 0x6b4a24, transparent: true, opacity: 0.55, side: THREE.DoubleSide, toneMapped: false, depthWrite: false })
  const keyline = new THREE.Mesh(new THREE.PlaneGeometry(1.575, 1.575), keylineMat)
  keyline.position.set(0, 0.19, 0.006)
  keyline.renderOrder = 11
  group.add(keyline)

  // 电影暖金胶片照片
  const photoMat = filmMaterial(texture, index * 1.37 + 0.3)
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.52), photoMat)
  photo.position.set(0, 0.19, 0.012)
  photo.renderOrder = 12
  photo.userData = { cardIndex: index }
  group.add(photo)

  // 手写中文标签 + 日期印记
  const labelMat = new THREE.MeshBasicMaterial({ map: labelTex, transparent: true, opacity: 1, side: THREE.DoubleSide, toneMapped: false, depthWrite: false })
  const label = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.288), labelMat)
  label.position.set(0, -0.745, 0.014)
  label.renderOrder = 13
  group.add(label)

  group.userData.mats = { glow, frameMat, keylineMat, photoMat, labelMat }
  group.userData.pickTargets = [frame, photo]
  group.userData.tp = new THREE.Vector3(0, 0, 0)
  group.userData.ts = 1
  group.userData.to = 0
  group.scale.setScalar(0.001)
  return group
}

export function createPhotoSystem(scene, camera) {
  const cards = []
  let textures = []
  let labelTextures = []
  const labelRegistry = []
  let mode = 'hidden'
  let active = 0
  const parchment = parchmentTexture()
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()

  // 中文字体异步就绪后重绘手写标签
  if (document.fonts?.ready) {
    const refresh = () => { labelRegistry.forEach(drawLabel) }
    Promise.all([
      document.fonts.load('58px "Ma Shan Zheng"').catch(() => {}),
      document.fonts.ready
    ]).then(refresh).catch(refresh)
  }

  function clear() {
    for (const c of cards) {
      scene.remove(c)
      c.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose() })
    }
    cards.length = 0
    for (const t of textures) t.dispose()
    textures = []
    for (const t of labelTextures) t.dispose()
    labelTextures = []
    labelRegistry.length = 0
  }

  function setPhotos(urls) {
    clear()
    urls.slice(0, 16).forEach((url, i) => {
      const tex = new THREE.TextureLoader().load(url, () => { applyCover(tex); tex.needsUpdate = true })
      applyCover(tex)
      textures.push(tex)
      const lt = labelTexture(i, labelRegistry)
      labelTextures.push(lt)
      const card = createCard(tex, parchment, lt, i)
      scene.add(card)
      cards.push(card)
    })
    active = 0
    layout(true)
  }

  function scatterLayout(card, i) {
    const a = i * 2.399963 + 0.6
    const rad = 9.5 + (i % 4) * 2.6
    const yy = -4 + ((i * 3.1) % 11)
    card.userData.tp.set(Math.cos(a) * rad, yy, Math.sin(a) * rad * 0.75 - 2)
    card.userData.ts = 0.85 + (i % 3) * 0.12
    card.userData.to = 1
    card.userData.bob = a
  }

  function galleryLayout(card, i) {
    let off = i - active
    const n = cards.length
    if (off > n / 2) off -= n
    if (off < -n / 2) off += n
    const a = Math.abs(off)
    if (a > 3.5) {
      card.userData.tp.set(off * 3.0, -1.5, -4)
      card.userData.ts = 0.6
      card.userData.to = 0
      return
    }
    card.userData.tp.set(off * 3.05, -0.22 * a, 5.6 - a * 1.5)
    card.userData.ts = off === 0 ? 2.15 : 1.0
    card.userData.to = off === 0 ? 1 : 0.62
  }

  function layout(immediate = false) {
    if (!cards.length) return
    cards.forEach((card, i) => {
      if (mode === 'hidden') {
        card.userData.tp.set(0, 0, 0)
        card.userData.ts = 0.001
        card.userData.to = 0
      } else if (mode === 'scatter') scatterLayout(card, i)
      else galleryLayout(card, i)
      if (immediate) {
        card.position.copy(card.userData.tp)
        card.scale.setScalar(card.userData.ts)
        card.userData.opacity = card.userData.to
        applyOpacity(card, card.userData.to)
      }
    })
  }

  function applyOpacity(card, v) {
    const m = card.userData.mats
    m.frameMat.opacity = v
    m.keylineMat.opacity = v * 0.55
    m.photoMat.uniforms.uOpacity.value = v
    m.labelMat.opacity = v
    m.glow.material.uniforms.uOpacity.value = v
  }

  return {
    get count() { return cards.length },
    get index() { return active },
    setPhotos,
    // 预热帧：让照片卡片参与一次绘制，提前编译胶片着色器并上传纹理
    warmup() {
      for (const card of cards) {
        card.visible = true
        card.quaternion.copy(camera.quaternion)
        applyOpacity(card, 0.001)
      }
    },
    resetInitial() {
      for (const card of cards) { applyOpacity(card, 0); card.visible = false }
    },
    setMode(m) {
      if (mode === m) return
      mode = m
      layout()
    },
    get mode() { return mode },
    setIndex(i) {
      if (!cards.length) return
      active = ((i % cards.length) + cards.length) % cards.length
      if (mode === 'gallery') layout()
    },
    next() { this.setIndex(active + 1) },
    prev() { this.setIndex(active - 1) },
    pick(clientX, clientY) {
      if (!cards.length || mode === 'hidden') return false
      ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const targets = []
      cards.forEach(c => targets.push(...c.userData.pickTargets))
      const hit = raycaster.intersectObjects(targets, false)[0]
      if (hit && hit.object.userData.cardIndex !== undefined) {
        this.setIndex(hit.object.userData.cardIndex)
        return true
      }
      return false
    },
    update(dt, t) {
      // 与粒子 1.7s 重组同节奏，避免照片先到位、粒子后到位的割裂感
      const k = 1 - Math.exp(-dt * 2.35)
      for (const card of cards) {
        const u = card.userData
        // 始终正面朝向观众，任何旋转角度下都不露背面；进出场带轻微旋转回正
        card.quaternion.copy(camera.quaternion)
        const emergence = 1 - THREE.MathUtils.clamp(u.opacity ?? 0, 0, 1)
        card.quaternion.multiply(_q.setFromAxisAngle(_zAxis, emergence * (u.index % 2 ? 0.22 : -0.22)))
        const target = u.tp
        const bob = mode === 'scatter' ? Math.sin(t * 0.75 + u.bob) * 0.42 : 0
        card.position.lerp(_tmp.set(target.x, target.y + bob, target.z), k)
        const s = THREE.MathUtils.lerp(card.scale.x, u.ts, k)
        card.scale.setScalar(s)
        u.opacity = THREE.MathUtils.lerp(u.opacity ?? 0, u.to, k)
        applyOpacity(card, u.opacity)
        u.mats.glow.material.uniforms.uTime.value = t
        u.mats.photoMat.uniforms.uTime.value = t
        card.visible = u.opacity > 0.008
      }
    }
  }
}

const _tmp = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _zAxis = new THREE.Vector3(0, 0, 1)
