import { GESTURE } from '../core/constants.js'

// MediaPipe 21 关键点：0 腕, 4 拇指尖, 8 食指尖, 12 中指尖, 16 无名指尖, 20 小指尖
const FINGERS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20]
]

const sub = (a, b) => [a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const dist = (a, b) => len(sub(a, b))

function fingerStates(lm) {
  const wrist = lm[0]
  const out = []
  for (const [m, p, d, t] of FINGERS) {
    const v1 = norm(sub(lm[p], lm[m]))
    const v2 = norm(sub(lm[t], lm[p]))
    const straight = dot(v1, v2) > (m === 1 ? 0.35 : 0.52)
    const far = dist(lm[t], wrist) > dist(lm[p], wrist) * 1.03
    out.push(straight && far)
  }
  return out
}

function classifyHands(hands) {
  if (!hands || hands.length === 0) return null
  const primary = hands[0].lm
  const e = fingerStates(primary)
  const size = Math.max(0.02, dist(primary[0], primary[9])) // 手掌尺度，用于归一化

  // 双手比心：两只手拇指+食指伸出，拇指尖相互靠近，手腕分得较开
  if (hands.length >= 2) {
    const a = hands[0], b = hands[1]
    const ea = fingerStates(a.lm), eb = fingerStates(b.lm)
    const sz = Math.max(size, Math.max(0.02, dist(b.lm[0], b.lm[9])))
    const bothHeart = ea[0] && ea[1] && !ea[2] && !ea[3] && !ea[4] && eb[0] && eb[1] && !eb[2] && !eb[3] && !eb[4]
    const thumbsClose = dist(a.lm[4], b.lm[4]) < 0.85 * sz
    const wristsApart = dist(a.lm[0], b.lm[0]) > 1.1 * sz
    if (bothHeart && thumbsClose && wristsApart) return GESTURE.HEART
  }

  const eAll = (a, b, c, d) => e[a] && e[b] && e[c] && e[d]
  const curled4 = !e[1] && !e[2] && !e[3] && !e[4]

  // 👌 OK：拇指尖与食指尖相触，其余三指伸展
  if (dist(primary[4], primary[8]) < 0.42 * size && e[2] && e[3] && e[4]) return GESTURE.OK

  // 🫶 单手比心（指尖心）：拇指搭在食指中段，其余三指收拢
  if (e[0] && curled4 && dist(primary[4], primary[7]) < 0.55 * size) return GESTURE.HEART

  // ✌️ 比耶
  if (e[1] && e[2] && !e[3] && !e[4]) return GESTURE.PEACE

  // ☝️ 食指
  if (e[1] && !e[2] && !e[3] && !e[4]) return GESTURE.INDEX

  // 👍 点赞：仅拇指伸出且明显朝上
  if (e[0] && curled4 && primary[4].y < primary[2].y - 0.10 * size) return GESTURE.THUMBS

  // ✊ 握拳
  if (curled4 && !e[0] && dist(primary[4], primary[9]) < 0.95 * size) return GESTURE.FIST

  // 🖐 张开手掌
  if (eAll(1, 2, 3, 4)) return GESTURE.PALM

  return null
}

// 温和的防抖稳定：滑动窗口投票 + 冷却时间，避免手抖误触
export class GestureStabilizer {
  constructor(windowSize = 10, ratio = 0.7, cooldownMs = 1150) {
    this.windowSize = windowSize
    this.ratio = ratio
    this.cooldownMs = cooldownMs
    this.history = []
    this.last = 0
    this.lastTime = 0
  }
  push(g, now) {
    this.history.push(g || 0)
    if (this.history.length > this.windowSize) this.history.shift()
    if (this.history.length < Math.ceil(this.windowSize * 0.6)) return null
    const counts = new Map()
    for (const v of this.history) if (v) counts.set(v, (counts.get(v) || 0) + 1)
    let best = 0, bestN = 0
    for (const [k, n] of counts) if (n > bestN) { best = k; bestN = n }
    if (bestN / this.history.length < this.ratio) return null
    if (best === this.last && now - this.lastTime < this.cooldownMs) return null
    if (now - this.lastTime < 420) return null
    this.last = best
    this.lastTime = now
    this.history.length = 0
    return best
  }
  reset() { this.history.length = 0; this.last = 0; this.lastTime = 0 }
}

// 竖掌左右挥手切图：挥完回正后才重新武装，避免重复翻页
export class SwipeDetector {
  constructor() {
    this.history = []
    this.armed = true
    this.center = null
    this.lastTime = 0
  }
  push(hands, now) {
    if (!hands || !hands.length) { this.history.length = 0; this.center = null; this.armed = true; return 0 }
    const lm = hands[0].lm
    const e = fingerStates(lm)
    const size = Math.max(0.02, dist(lm[0], lm[9]))
    // 竖掌：四指伸展且手腕明显低于中指掌指关节（手指朝上）
    const verticalPalm = e[1] && e[2] && e[3] && e[4] && (lm[0].y - lm[9].y) > 0.35 * size
    if (!verticalPalm) { this.history.length = 0; return 0 }
    const x = lm[0].x
    this.history.push({ x, t: now })
    if (this.history.length > 12) this.history.shift()
    if (this.center === null) this.center = x
    if (!this.armed) {
      // 回到起手中心附近才重新武装
      if (Math.abs(x - this.center) < 0.055) this.armed = true
      return 0
    }
    if (now - this.lastTime < 650 || this.history.length < 5) return 0
    const first = this.history[0], last = this.history[this.history.length - 1]
    const dx = last.x - first.x
    const dt = Math.max(1, last.t - first.t)
    if (Math.abs(dx) > 0.075 && Math.abs(dx) / dt > 0.00016) {
      this.armed = false
      this.lastTime = now
      this.center = x
      this.history.length = 0
      // 原始视频坐标里手向右移动 x 变小（预览已镜像），所以 dx<0 对应视觉右挥
      return dx < 0 ? 1 : -1
    }
    return 0
  }
  reset() { this.history.length = 0; this.armed = true; this.center = null }
}

export function analyzeFrame(hands) {
  return {
    gesture: classifyHands(hands),
    // 指尖（食指）用于金色流光
    fingertip: hands && hands.length ? { x: hands[0].lm[8].x, y: hands[0].lm[8].y } : null
  }
}

export function drawLandmarks(canvas, hands) {
  const ctx = canvas.getContext('2d')
  const w = canvas.width, h = canvas.height
  ctx.clearRect(0, 0, w, h)
  if (!hands) return
  const CONN = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]]
  for (const hand of hands) {
    const lm = hand.lm
    ctx.strokeStyle = 'rgba(255, 208, 120, 0.85)'
    ctx.lineWidth = 1.6
    for (const [a, b] of CONN) {
      ctx.beginPath(); ctx.moveTo(lm[a].x * w, lm[a].y * h); ctx.lineTo(lm[b].x * w, lm[b].y * h); ctx.stroke()
    }
    for (let i = 0; i < lm.length; i++) {
      ctx.beginPath()
      ctx.arc(lm[i].x * w, lm[i].y * h, i % 4 === 0 && i !== 0 ? 3.4 : 2.2, 0, Math.PI * 2)
      ctx.fillStyle = i === 8 ? '#fff2cf' : 'rgba(255, 170, 70, 0.95)'
      ctx.fill()
    }
  }
}
