// 纯 Web Audio API 合成的圣诞八音盒循环旋律 + 星光音效（无外部音频资源）
const STEP = 0.33            // 每个八分音符时长（约 92 BPM 的 3/4 拍）
const BARS = 8
const STEPS = BARS * 6       // 48 步循环

// 原创的柔和音乐盒旋律，每小节 3 个四分音符
const MELODY = [
  76, 0, 79, 0, 84, 0,
  83, 0, 79, 0, 76, 0,
  77, 0, 81, 0, 84, 0,
  83, 0, 79, 0, 74, 0,
  72, 0, 76, 0, 79, 0,
  81, 0, 77, 0, 74, 0,
  76, 0, 79, 0, 83, 0,
  84, 0, 0, 0, 0, 0
]
// 每小节的和弦分解（C - Am - F - G - C - F - G - C）
const CHORDS = [
  [60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62],
  [60, 64, 67], [53, 57, 60], [55, 59, 62], [60, 64, 67]
]
const BASS = [48, 45, 41, 43, 48, 41, 43, 48]

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)

export function createAudioEngine() {
  let ctx = null
  let master = null, wet = null, dry = null, comp = null, convolver = null
  let enabled = true
  let started = false
  let timer = 0
  let step = 0
  let nextTime = 0
  let chimeAt = 0

  try { enabled = localStorage.getItem('xmas-audio-muted') !== '1' } catch (_) { enabled = true }

  function makeImpulse(ac) {
    const dur = 1.8, rate = ac.sampleRate, n = Math.floor(dur * rate)
    const buf = ac.createBuffer(2, n, rate)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      for (let i = 0; i < n; i++) {
        const t = i / n
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * 0.55
      }
    }
    return buf
  }

  function ensure() {
    if (ctx) return ctx
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
    comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18; comp.knee.value = 20; comp.ratio.value = 3
    comp.attack.value = 0.006; comp.release.value = 0.25
    master = ctx.createGain()
    master.gain.value = enabled ? 0.19 : 0.0001
    convolver = ctx.createConvolver()
    convolver.buffer = makeImpulse(ctx)
    wet = ctx.createGain(); wet.gain.value = 0.34
    dry = ctx.createGain(); dry.gain.value = 0.78
    dry.connect(comp); wet.connect(convolver); convolver.connect(comp)
    comp.connect(master); master.connect(ctx.destination)
    return ctx
  }

  // 单个音乐盒音：基频 + 两个轻微失谐的泛音，快速起音、指数衰减
  function note(midi, time, vel = 1, decay = 1.7, pan = 0) {
    if (!ctx) return
    const f = mtof(midi)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vel * 0.30), time + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay)
    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null
    if (panner) { panner.pan.value = pan; g.connect(panner); panner.connect(dry); panner.connect(wet) }
    else { g.connect(dry); g.connect(wet) }
    const partials = [[1, 1.0, decay], [2.01, 0.22, decay * 0.45], [3.02, 0.09, decay * 0.26]]
    for (const [mult, amp, dec] of partials) {
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.setValueAtTime(f * mult, time)
      const og = ctx.createGain()
      og.gain.setValueAtTime(0.0001, time)
      og.gain.exponentialRampToValueAtTime(amp, time + 0.006)
      og.gain.exponentialRampToValueAtTime(0.0001, time + dec)
      o.connect(og); og.connect(g)
      o.start(time); o.stop(time + dec + 0.05)
    }
  }

  function scheduleStep(s, time) {
    const bar = Math.floor(s / 6), sub = s % 6
    const m = MELODY[s]
    if (m) note(m, time, 0.62, 1.85, 0.06)
    const chord = CHORDS[bar]
    if (sub % 2 === 0) note(chord[(sub / 2) % 3] + 12, time + 0.012, 0.20, 1.1, sub === 0 ? -0.35 : 0.35)
    if (sub === 0) note(BASS[bar], time, 0.24, 2.4, -0.1)
  }

  function scheduler() {
    if (!ctx || !enabled) return
    const ahead = ctx.currentTime + 0.28
    while (nextTime < ahead) {
      if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.02
      scheduleStep(step, nextTime)
      step = (step + 1) % STEPS
      nextTime += STEP
    }
  }

  function start() {
    if (started) return
    const ac = ensure()
    if (!ac) return
    const go = () => {
      if (started) return
      started = true
      step = 0
      nextTime = ac.currentTime + 0.08
      ac.resume?.()
      timer = setInterval(scheduler, 40)
      scheduler()
    }
    if (ac.state === 'suspended') ac.resume().then(go).catch(go)
    else go()
  }

  function setEnabled(v) {
    enabled = v
    try { localStorage.setItem('xmas-audio-muted', v ? '0' : '1') } catch (_) { /* noop */ }
    if (!ctx) { if (v) start(); return }
    const now = ctx.currentTime
    master.gain.cancelScheduledValues(now)
    master.gain.setTargetAtTime(v ? 0.19 : 0.0001, now, 0.12)
    if (v) { ctx.resume?.(); nextTime = ctx.currentTime + 0.08 }
  }

  // 清脆星光音效：一串高音铃音 + 极短噪声闪点
  function playChime() {
    if (!enabled || !ctx) return
    const now = ctx.currentTime
    if (now - chimeAt < 0.18) return
    chimeAt = now
    const notes = [84, 88, 91, 96]
    notes.forEach((m, i) => note(m + (Math.random() - 0.5) * 0.04, now + i * 0.055, 0.34 - i * 0.045, 0.85, (i % 2 ? 0.3 : -0.3)))
    const n = Math.floor(ctx.sampleRate * 0.09)
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 5) * 0.06
    const src = ctx.createBufferSource(); src.buffer = buf
    const g = ctx.createGain(); g.gain.value = 0.5
    src.connect(g); g.connect(dry)
    src.start(now)
  }

  // 浏览器要求首次用户交互后才能启动音频
  function armAutoStart() {
    const h = () => { if (enabled) start(); window.removeEventListener('pointerdown', h); window.removeEventListener('keydown', h) }
    window.addEventListener('pointerdown', h, { once: true })
    window.addEventListener('keydown', h, { once: true })
  }
  armAutoStart()

  return {
    get enabled() { return enabled },
    get playing() { return started && enabled },
    toggle() { setEnabled(!enabled); if (enabled) start(); return enabled },
    playChime,
    start,
    dispose() { clearInterval(timer); ctx?.close?.() }
  }
}
