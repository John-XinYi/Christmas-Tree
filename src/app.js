import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { GESTURE, GESTURE_INFO, SHAPE, DEFAULT_PHOTOS } from './core/constants.js'
import { createParticleSystem } from './core/shapes.js'
import { createBackground } from './core/background.js'
import { createDecorations } from './core/decorations.js'
import { createPostFX } from './core/postfx.js'
import { createEffects } from './core/effects.js'
import { createPhotoSystem } from './core/photos.js'
import { createAudioEngine } from './core/audio.js'
import { createAdaptiveQuality } from './core/adaptive.js'
import { createHandTracker } from './gestures/handTracker.js'
import { analyzeFrame, drawLandmarks, GestureStabilizer, SwipeDetector } from './gestures/classifier.js'

export function boot() {
  // ---------------- 渲染器 / 场景 ----------------
  const host = document.getElementById('canvas-host')
  const isTouch = window.matchMedia('(hover: none) and (pointer: coarse)').matches
  const isMobile = window.matchMedia('(max-width: 760px)').matches || isTouch
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  // Retina 高分屏像素比上限保护；手机 GPU 更弱，初始上限再压一档
  const PR = Math.min(window.devicePixelRatio || 1, isMobile ? 1.4 : 1.75)
  renderer.setPixelRatio(PR)
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.setClearColor(0x0a0710, 1)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 300)

  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.add(new THREE.AmbientLight(0xffe0b0, 0.55))
  const key = new THREE.PointLight(0xffc777, 42, 60, 2); key.position.set(6, 8, 12); scene.add(key)
  const fill = new THREE.PointLight(0xff9a4a, 22, 50, 2); fill.position.set(-8, -2, -6); scene.add(fill)

  // ---------------- 各子系统 ----------------
  const bg = createBackground(scene)
  const particles = createParticleSystem(); scene.add(particles.points)
  const decorations = createDecorations(scene)
  const effects = createEffects(scene)
  const photos = createPhotoSystem(scene, camera)
  const postfx = createPostFX(renderer, scene, camera)
  particles.setPixelRatio(PR); decorations.setPixelRatio(PR); effects.setPixelRatio(PR)
  const audio = createAudioEngine()
  const adaptive = createAdaptiveQuality({ renderer, particles, decorations, effects, postfx })

  // ---------------- 相机轨道控制 ----------------
  const orbit = { theta: 0, phi: 0.055, radius: 27, dragging: false, x: 0, y: 0, moved: 0, idle: 0 }
  function updateCamera() {
    camera.position.set(
      orbit.radius * Math.sin(orbit.theta) * Math.cos(orbit.phi),
      1.0 + orbit.radius * Math.sin(orbit.phi),
      orbit.radius * Math.cos(orbit.theta) * Math.cos(orbit.phi)
    )
    camera.lookAt(0, 0, 0)
  }
  updateCamera()

  const canvas = renderer.domElement
  canvas.addEventListener('pointerdown', (e) => {
    orbit.dragging = true; orbit.x = e.clientX; orbit.y = e.clientY; orbit.moved = 0; orbit.idle = 0
    orbit.startX = e.clientX; orbit.startY = e.clientY; orbit.swiped = false
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    orbit.idle = 0
    if (orbit.dragging) {
      const dx = e.clientX - orbit.x, dy = e.clientY - orbit.y
      orbit.x = e.clientX; orbit.y = e.clientY
      orbit.moved += Math.abs(dx) + Math.abs(dy)
      // 触屏画廊：水平滑动切图，替代桌面端的滚轮；本次拖动不再旋转视角
      if (photos.mode === 'gallery' && e.pointerType !== 'mouse' && !orbit.swiped) {
        const tx = e.clientX - orbit.startX, ty = e.clientY - orbit.startY
        if (Math.abs(tx) > 42 && Math.abs(tx) > Math.abs(ty) * 1.25) {
          switchPhoto(tx < 0 ? 1 : -1)
          orbit.swiped = true
        }
      }
      if (!(photos.mode === 'gallery' && orbit.swiped)) {
        orbit.theta -= dx * 0.0055
        orbit.phi = THREE.MathUtils.clamp(orbit.phi + dy * 0.0035, -0.42, 0.82)
        updateCamera()
      }
    }
    // 未开启摄像头时用鼠标驱动指尖金色流光
    if (!tracker || !tracker.running) setPointerFromScreen(e.clientX, e.clientY)
  })
  const endDrag = (e) => {
    if (!orbit.dragging) return
    orbit.dragging = false
    try { canvas.releasePointerCapture(e.pointerId) } catch (_) { /* noop */ }
    if (orbit.moved < 6) photos.pick(e.clientX, e.clientY)
  }
  canvas.addEventListener('pointerup', endDrag)
  canvas.addEventListener('pointercancel', endDrag)

  function setPointerFromScreen(clientX, clientY) {
    if (activeGesture !== GESTURE.INDEX) return
    const nx = (clientX / window.innerWidth) * 2 - 1
    const ny = -(clientY / window.innerHeight) * 2 + 1
    setPointerFromNDC(nx, ny)
  }
  const _v = new THREE.Vector3()
  function setPointerFromNDC(nx, ny) {
    _v.set(nx, ny, 0.5).unproject(camera)
    _v.sub(camera.position).normalize().multiplyScalar(22).add(camera.position)
    effects.setPointerWorld(_v)
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    orbit.idle = 0
    switchPhoto(e.deltaY > 0 ? 1 : -1)
  }, { passive: false })

  // ---------------- 手势 / 模式 ----------------
  const stabilizer = new GestureStabilizer(10, 0.7, 1150)
  const swipe = new SwipeDetector()
  let activeGesture = 1
  let tracker = null
  const chips = [...document.querySelectorAll('.chip')]
  const modeText = document.getElementById('mode-text')
  // 只显示场景名（如「飘雪极光流星雨」），不带「比耶 ·」这类手势前缀
  const sceneName = (id) => (GESTURE_INFO[id]?.name.split(' · ')[1] || GESTURE_INFO[id]?.name || '')

  function setGesture(id, silent = false) {
    if (!GESTURE_INFO[id]) return
    const changed = id !== activeGesture
    activeGesture = id
    const info = GESTURE_INFO[id]
    particles.setShape(info.shape)
    particles.uniforms.uBright.value = info.shape === SHAPE.SCATTER ? 1.3 : 1.0
    effects.setMode(info.effect)
    decorations.setTarget(info.shape === SHAPE.TREE)
    photos.setMode(info.photos)
    if (info.photos !== 'gallery') swipe.reset()
    chips.forEach(c => c.classList.toggle('active', Number(c.dataset.gesture) === id))
    modeText.textContent = '✦ ' + sceneName(id)
    document.body.classList.toggle('gallery', info.photos === 'gallery')
    // 7 种形态（含画廊）切换时统一弹出场景名，画廊内切图仍只用边缘微光
    if (!silent && changed) showToast(sceneName(id))
    if (changed && !silent) { flashHalo(); audio.playChime() }
  }

  chips.forEach(c => c.addEventListener('click', () => {
    orbit.idle = 0
    setGesture(Number(c.dataset.gesture))
  }))

  // ---------------- 键盘 / 循环演示 ----------------
  let demo = false, demoTimer = 0, demoIndex = 1
  const demoBtn = document.getElementById('demo-btn')
  function toggleDemo(force) {
    demo = force === undefined ? !demo : force
    demoBtn.classList.toggle('active', demo)
    demoBtn.innerHTML = demo ? '<span class="btn-icon">⏸</span> 停止演示' : '<span class="btn-icon">▶</span> 循环演示'
    if (demo) { demoTimer = 0; demoIndex = activeGesture; }
  }
  demoBtn.addEventListener('click', () => { toggleDemo(); showToast(demo ? '循环演示已开启 · 每 5.5 秒切换一种特效' : '循环演示已停止') })

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return
    orbit.idle = 0
    if (/^[1-7]$/.test(e.key)) { toggleDemo(false); setGesture(Number(e.key)); return }
    if (e.code === 'Space') { e.preventDefault(); toggleDemo(); return }
    if (e.key === 'ArrowRight') switchPhoto(1)
    if (e.key === 'ArrowLeft') switchPhoto(-1)
    if (e.key.toLowerCase() === 'c') document.getElementById('camera-btn').click()
  })

  // ---------------- 照片上传 ----------------
  const fileInput = document.getElementById('file-input')
  const uploadBtn = document.getElementById('upload-btn')
  let objectUrls = []
  uploadBtn.addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', () => {
    const files = [...(fileInput.files || [])].filter(f => f.type.startsWith('image/'))
    if (!files.length) return
    objectUrls.forEach(u => URL.revokeObjectURL(u))
    objectUrls = files.map(f => URL.createObjectURL(f))
    photos.setPhotos(objectUrls)
    showToast(`已载入 ${objectUrls.length} 张记忆照片 ✦`)
    fileInput.value = ''
  })

  // ---------------- 摄像头 / 手势识别 ----------------
  const video = document.getElementById('camera-video')
  const camCanvas = document.getElementById('landmark-canvas')
  const camPanel = document.getElementById('camera-panel')
  const camBtn = document.getElementById('camera-btn')

  function onHands(hands) {
    drawLandmarks(camCanvas, hands)
    const { gesture, fingertip } = analyzeFrame(hands)
    const now = performance.now()
    const stable = stabilizer.push(gesture, now)
    if (stable) { toggleDemo(false); setGesture(stable) }
    const s = swipe.push(hands, now)
    if (s && photos.mode === 'gallery') switchPhoto(s)
    if (fingertip && activeGesture === GESTURE.INDEX) {
      // 预览画面做过水平镜像，因此 x 取反
      setPointerFromNDC(1 - fingertip.x * 2, 1 - fingertip.y * 2)
    }
  }

  camBtn.addEventListener('click', async () => {
    if (tracker && tracker.running) {
      tracker.stop()
      camPanel.classList.add('hidden')
      camBtn.classList.remove('active')
      camBtn.innerHTML = '<span class="btn-icon">◉</span> 开启摄像头'
      stabilizer.reset()
      showToast('摄像头已关闭 · 可用键盘 / 鼠标继续体验')
      return
    }
    try {
      showToast('正在启动摄像头与手势识别…')
      if (!tracker) tracker = await createHandTracker(video, onHands)
      await tracker.start()
      camPanel.classList.remove('hidden')
      camBtn.classList.add('active')
      camBtn.innerHTML = '<span class="btn-icon">◉</span> 关闭摄像头'
      showToast('摄像头已开启 · 请对着镜头做出手势')
    } catch (err) {
      console.error(err)
      showToast('无法启动摄像头 / 手势模型：' + (err?.message || err))
    }
  })

  // ---------------- 沉浸模式 UI ----------------
  const toastEl = document.getElementById('toast')
  const toolbar = document.getElementById('toolbar')
  const soundBtn = document.getElementById('sound-btn')
  const menuBtn = document.getElementById('menu-btn')
  const halo = document.getElementById('halo-feedback')
  const edgeLeft = document.querySelector('.edge-left')
  const edgeRight = document.querySelector('.edge-right')
  let toastTimer = 0
  let idleTimer = 0
  // 触屏没有「鼠标移开」语义，自动隐去会让按钮难以触达，因此默认常驻
  let toolbarPinned = isTouch

  // 形态切换时的场景名提示；画廊内切图不弹文字，只由边缘微光引导
  function showToast(msg) {
    toastEl.textContent = msg
    toastEl.classList.add('show')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200)
  }
  function flashHalo() {
    halo.classList.remove('pulse')
    void halo.offsetWidth
    halo.classList.add('pulse')
  }
  function signalEdge(dir) {
    const el = dir > 0 ? edgeRight : edgeLeft
    el.classList.remove('flash')
    void el.offsetWidth
    el.classList.add('flash')
    setTimeout(() => el.classList.remove('flash'), 480)
  }
  function switchPhoto(dir) {
    if (dir > 0) photos.next(); else photos.prev()
    signalEdge(dir)
  }
  // 手机端画廊：左右边缘微光同时是可点击的切图热区
  edgeLeft.addEventListener('click', () => { if (document.body.classList.contains('gallery')) switchPhoto(-1) })
  edgeRight.addEventListener('click', () => { if (document.body.classList.contains('gallery')) switchPhoto(1) })

  // 鼠标移开 3 秒后柔和隐去，移回时浮现
  function revealToolbar() {
    toolbar.classList.remove('idle')
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => { if (!toolbarPinned) toolbar.classList.add('idle') }, 3000)
  }
  window.addEventListener('pointermove', revealToolbar)
  window.addEventListener('pointerdown', revealToolbar)
  window.addEventListener('keydown', revealToolbar)
  toolbar.addEventListener('pointerenter', () => { clearTimeout(idleTimer); toolbar.classList.remove('idle') })
  toolbar.addEventListener('pointerleave', revealToolbar)
  menuBtn.addEventListener('click', () => {
    toolbarPinned = !toolbarPinned
    menuBtn.classList.toggle('pinned', toolbarPinned)
    if (toolbarPinned) { clearTimeout(idleTimer); toolbar.classList.remove('idle') }
    else revealToolbar()
  })
  menuBtn.classList.toggle('pinned', toolbarPinned)
  revealToolbar()

  // 八音盒一键静音 / 开启
  soundBtn.classList.toggle('muted', !audio.enabled)
  soundBtn.title = audio.enabled ? '静音八音盒' : '开启八音盒'
  soundBtn.addEventListener('click', () => {
    const on = audio.toggle()
    soundBtn.classList.toggle('muted', !on)
    soundBtn.title = on ? '静音八音盒' : '开启八音盒'
    showToast(on ? '八音盒旋律已开启 ♪' : '已静音')
  })

  // CSS 上层散景光斑
  const bokeh = document.getElementById('bokeh-overlay')
  for (let i = 0; i < 22; i++) {
    const d = document.createElement('div')
    d.className = 'bokeh'
    const s = 20 + Math.pow(Math.random(), 1.7) * 150
    d.style.width = d.style.height = `${s}px`
    d.style.left = `${Math.random() * 100}%`
    d.style.top = `${Math.random() * 100}%`
    d.style.opacity = `${0.12 + Math.random() * 0.4}`
    d.style.animationDuration = `${7 + Math.random() * 12}s`
    d.style.animationDelay = `${-Math.random() * 12}s`
    bokeh.appendChild(d)
  }

  // ---------------- 尺寸自适应 ----------------
  function resize() {
    const w = window.innerWidth, h = window.innerHeight
    camera.aspect = w / h; camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    adaptive.onResize()
  }
  window.addEventListener('resize', resize)

  // ---------------- 主循环 ----------------
  photos.setPhotos(DEFAULT_PHOTOS)
  setGesture(1)
  // 便于预览/验证：?g=1..7 直接切换特效，?demo=1 自动循环演示
  const params = new URLSearchParams(location.search)
  const startG = Number(params.get('g'))
  if (startG >= 1 && startG <= 7) setGesture(startG)
  if (params.get('demo') === '1') toggleDemo(true)
  // 预热帧：临时全开渲染一帧（此时仍被加载遮罩完全盖住），
  // 让所有 shader / 纹理 / 实例缓冲提前就绪，避免首次切换到某模式时的瞬时卡顿
  effects.warmup()
  decorations.warmup()
  photos.warmup()
  renderer.compile(scene, camera)
  postfx.render()
  photos.resetInitial()
  decorations.resetInitial()
  effects.resetInitial()
  const clock = new THREE.Clock()
  let firstFrame = true

  function frame() {
    requestAnimationFrame(frame)
    const rawDt = clock.getDelta()
    const dt = Math.min(rawDt, 0.1)
    const t = clock.elapsedTime

    orbit.idle += dt
    if (!orbit.dragging && orbit.idle > 2.5) { orbit.theta += dt * 0.028; updateCamera() }

    if (demo) {
      demoTimer += dt
      if (demoTimer > 5.5) {
        demoTimer = 0
        demoIndex = demoIndex % 7 + 1
        setGesture(demoIndex)
      }
    }

    bg.update(dt, t)
    particles.update(dt, t)
    decorations.update(dt, t)
    effects.update(dt, t)
    photos.update(dt, t)
    // 画质自适应必须在渲染【之前】执行：任何渲染目标重建后同帧立刻画满，避免空目标造成黑帧
    adaptive.update(rawDt)
    postfx.render()

    if (firstFrame) {
      firstFrame = false
      setTimeout(() => document.getElementById('loading').classList.add('done'), 450)
    }
  }
  frame()

  // 便于调试
  window.__christmasTree = { setGesture, photos, effects, particles, decorations, camera, showToast, audio, adaptive, switchPhoto, renderer, scene, postfx }
}
