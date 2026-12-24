// 统一的进出场缓动轨：0 → 1 入场 / 1 → 0 退场
// - 与粒子重组（1.7s 缓入缓出）同节奏，入场略慢、退场略快，形成「旧物让位 → 粒子重组 → 新物浮现」的层次
// - 中途反向切换（如 1→5 立刻 5→1）从当前进度直接折返，不会跳变
// - 任意两个模式之间双向切换都会触发对应方向，天然对称
export function createFadeTrack({ enter = 1.5, exit = 1.0 } = {}) {
  let p = 0      // 线性进度 0..1
  let dir = 0    // 1 入场 / -1 退场 / 0 静止
  let v = 0      // smoothstep 后的实际可见度

  return {
    get value() { return v },
    get progress() { return p },
    get direction() { return dir },
    set(on) { dir = on ? 1 : -1 },
    snap(on) { p = on ? 1 : 0; v = p; dir = 0 },
    update(dt) {
      if (dir !== 0) {
        p = Math.min(1, Math.max(0, p + dir * dt / (dir > 0 ? enter : exit)))
        if ((dir > 0 && p >= 1) || (dir < 0 && p <= 0)) dir = 0
      }
      v = p * p * (3 - 2 * p)
      return v
    }
  }
}
