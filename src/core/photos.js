import * as THREE from 'three'
import { BLOOM_LAYER } from './constants.js'

function captionTexture() {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 96
  const g = c.getContext('2d')
  g.fillStyle = '#fdf5e4'
  g.fillRect(0, 0, 512, 96)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#a8793c'
  g.font = 'italic 30px Georgia, serif'
  g.fillText('Merry Memories  ✦  2026', 256, 50)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function coverTexture(tex) {
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
  const img = tex.image
  if (!img || !img.width || !img.height) return
  const w = img.width, h = img.height
  if (w > h) { const r = h / w; tex.repeat.set(r, 1); tex.offset.set((1 - r) / 2, 0) }
  else { const r = w / h; tex.repeat.set(1, r); tex.offset.set(0, (1 - r) / 2) }
}

function createCard(texture, caption, index) {
  const group = new THREE.Group()
  group.userData = { card: true, index }

  // 暖橙色发光边框
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.05, 2.38),
    new THREE.ShaderMaterial({
      uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform float uOpacity; uniform float uTime;
        void main(){
          vec2 p = abs(vUv - 0.5) * 2.0;
          float edge = max(p.x, p.y);
          float ring = smoothstep(0.80, 0.93, edge) * smoothstep(1.0, 0.965, edge);
          float halo = smoothstep(0.68, 1.0, edge) * 0.30;
          float flick = 0.85 + 0.15 * sin(uTime * 2.2);
          gl_FragColor = vec4(vec3(1.0, 0.52, 0.18) * flick, (ring * 1.0 + halo) * uOpacity);
        }
      `
    })
  )
  glow.position.z = -0.012
  glow.layers.enable(BLOOM_LAYER)
  group.add(glow)

  const frameMat = new THREE.MeshBasicMaterial({ color: 0xfdf4e2, transparent: true, opacity: 1, side: THREE.DoubleSide, toneMapped: false })
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(1.74, 2.06), frameMat)
  frame.userData = { cardIndex: index }
  group.add(frame)

  const photoMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 1, side: THREE.FrontSide, toneMapped: false })
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.52), photoMat)
  photo.position.set(0, 0.19, 0.012)
  photo.userData = { cardIndex: index }
  group.add(photo)

  const cap = new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 0.29),
    new THREE.MeshBasicMaterial({ map: caption, transparent: true, opacity: 1, side: THREE.DoubleSide, toneMapped: false })
  )
  cap.position.set(0, -0.72, 0.013)
  group.add(cap)

  group.userData.mats = { glow, frameMat, photoMat, capMat: cap.material }
  group.userData.tp = new THREE.Vector3(0, 0, 0)
  group.userData.ts = 1
  group.userData.to = 0
  group.scale.setScalar(0.001)
  return group
}

export function createPhotoSystem(scene, camera) {
  const cards = []
  let textures = []
  let mode = 'hidden'
  let active = 0
  const caption = captionTexture()
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()

  function clear() {
    for (const c of cards) {
      scene.remove(c)
      c.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose() })
    }
    cards.length = 0
    for (const t of textures) t.dispose()
    textures = []
  }

  function setPhotos(urls) {
    clear()
    urls.slice(0, 16).forEach((url, i) => {
      const tex = new THREE.TextureLoader().load(url, (t) => { coverTexture(t); t.needsUpdate = true })
      coverTexture(tex)
      textures.push(tex)
      const card = createCard(tex, caption, i)
      scene.add(card)
      cards.push(card)
    })
    active = 0
    layout(true)
  }

  function scatterLayout(card, i, t) {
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

  function layout(immediate = false, t = 0) {
    if (!cards.length) return
    cards.forEach((card, i) => {
      if (mode === 'hidden') {
        card.userData.tp.set(0, 0, 0)
        card.userData.ts = 0.001
        card.userData.to = 0
      } else if (mode === 'scatter') scatterLayout(card, i, t)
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
    m.photoMat.opacity = v
    m.capMat.opacity = v
    m.glow.material.uniforms.uOpacity.value = v
  }

  return {
    get count() { return cards.length },
    get index() { return active },
    setPhotos,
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
    pick(clientX, clientY, dom) {
      if (!cards.length || mode === 'hidden') return false
      ndc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1)
      raycaster.setFromCamera(ndc, camera)
      const targets = []
      cards.forEach(c => { if (c.children[1]) targets.push(c.children[1]) })
      const hit = raycaster.intersectObjects(targets, false)[0]
      if (hit && hit.object.userData.cardIndex !== undefined) {
        this.setIndex(hit.object.userData.cardIndex)
        return true
      }
      return false
    },
    update(dt, t) {
      const k = 1 - Math.exp(-dt * 4.2)
      for (const card of cards) {
        const u = card.userData
        // 始终正面朝向观众，绝不露出背面
        card.quaternion.copy(camera.quaternion)
        let target = u.tp.clone()
        if (mode === 'scatter') target.y += Math.sin(t * 0.75 + u.bob) * 0.42
        card.position.lerp(target, k)
        const s = THREE.MathUtils.lerp(card.scale.x, u.ts, k)
        card.scale.setScalar(s)
        u.opacity = THREE.MathUtils.lerp(u.opacity ?? 0, u.to, k)
        applyOpacity(card, u.opacity)
        u.mats.glow.material.uniforms.uTime.value = t
        card.visible = u.opacity > 0.008
      }
    }
  }
}
