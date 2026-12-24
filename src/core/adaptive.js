// 实时帧率监控 + 平滑自适应画质保护：动态调节像素比上限与粒子渲染密度
export function createAdaptiveQuality({ renderer, particles, decorations, effects, postfx }) {
  const nativePR = Math.min(window.devicePixelRatio || 1, 2)
  let fpsEMA = 60
  let targetQ = 1
  let q = 1
  let appliedPR = nativePR
  let appliedDensity = 1
  let cooldown = 0
  let applyCooldown = 0
  let warmup = 1.5

  function apply() {
    const pr = Math.max(0.75, nativePR * q)
    const density = 0.55 + 0.45 * q
    if (Math.abs(pr - appliedPR) > 0.012) {
      appliedPR = pr
      const w = window.innerWidth, h = window.innerHeight
      renderer.setPixelRatio(pr)
      renderer.setSize(w, h, false)
      postfx.setSize(w, h, pr)
      particles.setPixelRatio(pr)
      decorations.setPixelRatio(pr)
      effects.setPixelRatio(pr)
    }
    if (Math.abs(density - appliedDensity) > 0.005) {
      appliedDensity = density
      particles.setDensity(density)
    }
  }

  return {
    get fps() { return fpsEMA },
    get quality() { return q },
    get pixelRatio() { return appliedPR },
    get density() { return appliedDensity },
    update(dt) {
      if (dt <= 0 || dt > 0.5) return
      const fps = 1 / dt
      fpsEMA += (fps - fpsEMA) * 0.06
      if (warmup > 0) { warmup -= dt; return }
      cooldown -= dt
      if (cooldown <= 0) {
        cooldown = 1.1
        if (fpsEMA < 40) targetQ = Math.max(0.48, targetQ - 0.11)
        else if (fpsEMA < 51) targetQ = Math.max(0.48, targetQ - 0.05)
        else if (fpsEMA > 57) targetQ = Math.min(1, targetQ + 0.055)
      }
      q += (targetQ - q) * Math.min(1, dt * 1.6)
      // 节流：画质变化最多每 0.45s 真正重建一次渲染目标，避免抖动与瞬时黑帧
      applyCooldown -= dt
      if (applyCooldown <= 0) { apply(); applyCooldown = 0.45 }
    },
    onResize() { applyCooldown = 0; apply() }
  }
}
