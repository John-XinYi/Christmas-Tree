// 实时帧率监控 + 自适应画质保护
// 注意：运行时反复调用 renderer.setPixelRatio / composer.setSize 会 dispose 渲染目标，
// 造成偶发黑帧。因此像素比只在启动阶段按帧率做【一次性】档位判定并锁定，
// 之后的动态调节只作用于粒子密度与辉光强度（不重建任何 GPU 资源）。
export function createAdaptiveQuality({ renderer, particles, decorations, effects, postfx }) {
  const initialPR = renderer.getPixelRatio()
  let appliedPR = initialPR
  let appliedDensity = 1
  const baseBloom = postfx.bloomPass.strength
  let fpsEMA = 60
  let q = 1
  let targetQ = 1
  let warmup = 3.2          // 启动观察期
  let settleDone = false
  let cooldown = 0
  let densityCooldown = 0

  // 唯一允许的一次像素比档位调整（由调用方在渲染之前执行）
  function applyPixelRatio(pr) {
    if (Math.abs(pr - appliedPR) < 0.01) return false
    appliedPR = pr
    const w = window.innerWidth, h = window.innerHeight
    renderer.setPixelRatio(pr)
    renderer.setSize(w, h, false)
    postfx.setSize(w, h, pr)
    particles.setPixelRatio(pr)
    decorations.setPixelRatio(pr)
    effects.setPixelRatio(pr)
    return true
  }

  return {
    get fps() { return fpsEMA },
    get quality() { return q },
    get pixelRatio() { return appliedPR },
    get density() { return appliedDensity },
    // 在 postfx.render() 之前调用；返回 true 表示本帧刚重建过渲染目标
    update(dt) {
      if (dt <= 0 || dt > 0.5) return false
      const fps = 1 / dt
      fpsEMA += (fps - fpsEMA) * 0.06
      densityCooldown -= dt

      if (!settleDone) {
        warmup -= dt
        if (warmup <= 0) {
          settleDone = true
          // 高分屏 / 弱 GPU 启动即掉帧时，一次性降一档像素比，之后永久锁定
          if (fpsEMA < 46 && initialPR > 0.8) {
            return applyPixelRatio(Math.max(0.75, Math.round(initialPR * 0.75 * 4) / 4))
          }
        }
        return false
      }

      cooldown -= dt
      if (cooldown <= 0) {
        cooldown = 1.1
        if (fpsEMA < 40) targetQ = Math.max(0.48, targetQ - 0.11)
        else if (fpsEMA < 51) targetQ = Math.max(0.48, targetQ - 0.05)
        else if (fpsEMA > 57) targetQ = Math.min(1, targetQ + 0.055)
      }
      q += (targetQ - q) * Math.min(1, dt * 1.6)

      // 密度与辉光强度可平滑调节，不触碰渲染目标
      if (densityCooldown <= 0) {
        densityCooldown = 0.22
        const density = 0.55 + 0.45 * q
        if (Math.abs(density - appliedDensity) > 0.004) {
          appliedDensity = density
          particles.setDensity(density)
          postfx.bloomPass.strength = baseBloom * (0.82 + 0.18 * q)
        }
      }
      return false
    },
    onResize() {
      // 窗口尺寸变化属于用户主动行为，允许按已锁定的像素比重建
      postfx.setSize(window.innerWidth, window.innerHeight, appliedPR)
      densityCooldown = 0
    }
  }
}
