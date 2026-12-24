import * as THREE from 'three'
import { BLOOM_LAYER, SHAPE, TREE_HEIGHT, TREE_RADIUS } from './constants.js'

export const PARTICLE_COUNT = 36000

// 确定性伪随机，保证每次生成的形态一致
function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 圆锥半径：分层松枝的外轮廓
export function coneRadius(t) {
  return TREE_RADIUS * Math.pow(Math.max(0, 1 - t), 0.82) * (0.94 + 0.06 * Math.sin(t * 46))
}

// 分层松枝锥体上的点
function treePoint(r) {
  const t = Math.pow(r(), 1.02)
  const baseY = -TREE_HEIGHT / 2 + t * TREE_HEIGHT
  const cr = coneRadius(t)
  const layers = 15
  const layer = Math.min(layers - 1, Math.floor(t * layers))
  const branches = 10 + (layers - layer)
  const bi = Math.floor(r() * branches)
  const ang = (bi / branches) * Math.PI * 2 + layer * 0.34 + (r() - 0.5) * 0.20
  const u = Math.pow(r(), 0.72) // 沿枝条从内到外
  const jitter = 0.10 + 0.24 * (1 - u)
  let rr = cr * (0.06 + 0.94 * u) + (r() - 0.5) * jitter
  rr *= 1 + 0.045 * Math.sin(ang * branches * 0.5 + t * 26)
  const aa = ang + (r() - 0.5) * (jitter / Math.max(rr, 0.2))
  let y = baseY - 0.34 * u * u * (cr / TREE_RADIUS) + (r() - 0.5) * jitter * 0.85
  return [Math.cos(aa) * rr, y, Math.sin(aa) * rr]
}

// 炸裂后的璀璨光点星海
function scatterPoint(r) {
  const shell = 8.5 + Math.pow(r(), 0.62) * 15
  const theta = r() * Math.PI * 2
  const phi = Math.acos(2 * r() - 1)
  const st = Math.sin(phi)
  return [
    shell * st * Math.cos(theta),
    shell * Math.cos(phi) * 0.78 + 1.2,
    shell * st * Math.sin(theta)
  ]
}

// 经典心形参数曲线，向内填充 + 椭球截面形成 3D 爱心
function heartPoint(r) {
  const a = r() * Math.PI * 2
  const bx = 16 * Math.pow(Math.sin(a), 3)
  const by = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)
  const k = 0.28 + 0.72 * Math.pow(r(), 0.42)
  const x = bx * 0.30 * k
  const y = (by + 3.2) * 0.30 * k
  const z = (r() * 2 - 1) * 2.0 * Math.sqrt(Math.max(0.02, 1 - k * k))
  return [x, y + 0.6, z]
}

// 带卡西尼缝的土星环星云（并烘焙一个倾角，避免影响其他形态）
function saturnPoint(r) {
  const gap = 2.05, gapW = 0.19
  let rr
  do { rr = 1.12 + r() * 2.75 } while (Math.abs(rr - gap) < gapW)
  const ang = r() * Math.PI * 2
  let x = rr * Math.cos(ang)
  let z = rr * Math.sin(ang)
  let y = (r() - 0.5) * (0.10 + rr * 0.035) + 0.06 * Math.sin(ang * 4)
  // 绕 X 轴倾斜
  const cx = -0.34, sx = Math.sin(cx), cc = Math.cos(cx)
  const y2 = y * cc - z * sx
  const z2 = y * sx + z * cc
  return [x * 1.32, y2 * 1.32 + 0.4, z2 * 1.32]
}

const GOLD_PALETTE = [
  [1.00, 0.72, 0.25],
  [1.00, 0.83, 0.42],
  [0.98, 0.60, 0.16],
  [1.00, 0.90, 0.58],
  [0.92, 0.64, 0.22]
]

export function createParticleSystem() {
  const r = mulberry32(20261224)
  const aTree = new Float32Array(PARTICLE_COUNT * 3)
  const aScatter = new Float32Array(PARTICLE_COUNT * 3)
  const aHeart = new Float32Array(PARTICLE_COUNT * 3)
  const aSaturn = new Float32Array(PARTICLE_COUNT * 3)
  const aColor = new Float32Array(PARTICLE_COUNT * 3)
  const aSeed = new Float32Array(PARTICLE_COUNT)
  const position = new Float32Array(PARTICLE_COUNT * 3) // 占位，真实位置在顶点着色器里算

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const i3 = i * 3
    const tp = treePoint(r), sp = scatterPoint(r), hp = heartPoint(r), sa = saturnPoint(r)
    aTree[i3] = tp[0]; aTree[i3 + 1] = tp[1]; aTree[i3 + 2] = tp[2]
    aScatter[i3] = sp[0]; aScatter[i3 + 1] = sp[1]; aScatter[i3 + 2] = sp[2]
    aHeart[i3] = hp[0]; aHeart[i3 + 1] = hp[1]; aHeart[i3 + 2] = hp[2]
    aSaturn[i3] = sa[0]; aSaturn[i3 + 1] = sa[1]; aSaturn[i3 + 2] = sa[2]
    const c = GOLD_PALETTE[Math.floor(r() * GOLD_PALETTE.length)]
    const v = 0.75 + r() * 0.35
    aColor[i3] = c[0] * v; aColor[i3 + 1] = c[1] * v; aColor[i3 + 2] = c[2] * v
    aSeed[i] = r()
    position[i3] = 0; position[i3 + 1] = 0; position[i3 + 2] = 0
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('aTree', new THREE.BufferAttribute(aTree, 3))
  geometry.setAttribute('aScatter', new THREE.BufferAttribute(aScatter, 3))
  geometry.setAttribute('aHeart', new THREE.BufferAttribute(aHeart, 3))
  geometry.setAttribute('aSaturn', new THREE.BufferAttribute(aSaturn, 3))
  geometry.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1))
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40)

  const uniforms = {
    uTime: { value: 0 },
    uProgress: { value: 1 },
    uFrom: { value: SHAPE.TREE },
    uTo: { value: SHAPE.TREE },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uSize: { value: 2.35 },
    uOpacity: { value: 1 },
    uBeat: { value: 1 },
    uBright: { value: 1 }
  }

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 aTree;
      attribute vec3 aScatter;
      attribute vec3 aHeart;
      attribute vec3 aSaturn;
      attribute vec3 aColor;
      attribute float aSeed;

      uniform float uTime;
      uniform float uProgress;
      uniform float uPixelRatio;
      uniform float uSize;
      uniform float uBeat;
      uniform int uFrom;
      uniform int uTo;

      varying vec3 vColor;
      varying float vGlow;

      vec3 heartShape() { return aHeart * uBeat; }
      vec3 shapeAt(int id) {
        if (id == 0) return aTree;
        if (id == 1) return aScatter;
        if (id == 2) return heartShape();
        return aSaturn;
      }

      void main() {
        float p = smoothstep(0.0, 1.0, uProgress);
        vec3 pos = mix(shapeAt(uFrom), shapeAt(uTo), p);

        // 重组过程中的鎏金流光涡旋
        float turb = sin(p * 3.14159265);
        vec3 swirl = vec3(
          sin(pos.y * 0.72 + uTime * 1.25 + aSeed * 33.0),
          cos(pos.x * 0.61 + uTime * 1.05 + aSeed * 21.0),
          sin(pos.z * 0.83 + uTime * 1.48 + aSeed * 17.0)
        );
        pos += swirl * turb * (0.55 + aSeed * 1.35);

        // 常态下的细微呼吸漂移
        pos += 0.038 * vec3(
          sin(uTime * 0.72 + aSeed * 41.0),
          cos(uTime * 0.61 + aSeed * 29.0),
          sin(uTime * 0.84 + aSeed * 23.0)
        );

        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mv;
        float sz = uSize * uPixelRatio * (62.0 / max(-mv.z, 0.5));
        gl_PointSize = clamp(sz, 1.0, 9.0);

        float tw = 0.5 + 0.5 * sin(uTime * (1.1 + aSeed * 3.4) + aSeed * 62.0);
        vGlow = mix(0.35, 1.0, tw) + turb * 0.45 * step(0.86, fract(aSeed * 91.7));
        vColor = aColor;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uOpacity;
      uniform float uBright;
      varying vec3 vColor;
      varying float vGlow;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.0, d);
        float halo = pow(core, 3.2);
        float alpha = (core * 0.05 + halo * 0.19) * uOpacity;
        vec3 col = vColor * vec3(1.0, 0.87, 0.66) * (0.40 + vGlow * 0.48) * uBright
                 + vec3(1.0, 0.70, 0.28) * halo * 0.10;
        gl_FragColor = vec4(col, alpha);
      }
    `
  })

  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.layers.enable(BLOOM_LAYER)
  points.renderOrder = 2

  let from = SHAPE.TREE
  let to = SHAPE.TREE
  let progress = 1
  let duration = 1.7

  return {
    points,
    uniforms,
    get shape() { return to },
    setShape(id, seconds = 1.7) {
      if (id === to && progress >= 1) return
      from = to // 以当前已完成形态为起点，平滑重组
      to = id
      progress = 0
      duration = seconds
      uniforms.uFrom.value = from
      uniforms.uTo.value = to
      uniforms.uProgress.value = 0
    },
    setPixelRatio(pr) { uniforms.uPixelRatio.value = pr },
    setDensity(d) { geometry.setDrawRange(0, Math.max(1, Math.floor(PARTICLE_COUNT * d))) },
    update(dt, t) {
      if (progress < 1) {
        progress = Math.min(1, progress + dt / duration)
        // 缓入缓出
        const e = progress < 0.5 ? 4 * progress ** 3 : 1 - Math.pow(-2 * progress + 2, 3) / 2
        uniforms.uProgress.value = e
      }
      uniforms.uTime.value = t
      // 双节拍心跳
      const ph = (t * 0.92) % 1
      const thump = Math.exp(-Math.pow((ph - 0.08) * 18, 2)) + 0.62 * Math.exp(-Math.pow((ph - 0.26) * 20, 2))
      uniforms.uBeat.value = 1 + 0.075 * thump
    }
  }
}
