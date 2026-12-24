import { BASE } from '../core/constants.js'

const LOCAL_WASM = `${BASE}mediapipe/wasm`
const LOCAL_MODEL = `${BASE}mediapipe/hand_landmarker.task`
const CDN_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm'
const CDN_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

// 摄像头 + MediaPipe HandLandmarker（双手实时识别）
export async function createHandTracker(video, onFrame) {
  const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision')

  const options = (model, delegate) => ({
    baseOptions: { modelAssetPath: model, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.50,
    minTrackingConfidence: 0.50
  })

  let landmarker
  let source = 'local'
  try {
    const vision = await FilesetResolver.forVisionTasks(LOCAL_WASM)
    landmarker = await HandLandmarker.createFromOptions(vision, options(LOCAL_MODEL, 'GPU'))
  } catch (err) {
    console.warn('本地 MediaPipe 资源不可用，尝试使用 CDN：', err)
    source = 'cdn'
    try {
      const vision = await FilesetResolver.forVisionTasks(CDN_WASM)
      landmarker = await HandLandmarker.createFromOptions(vision, options(CDN_MODEL, 'GPU'))
    } catch (e2) {
      const vision = await FilesetResolver.forVisionTasks(CDN_WASM)
      landmarker = await HandLandmarker.createFromOptions(vision, options(CDN_MODEL, 'CPU'))
    }
  }

  let stream = null
  let raf = 0
  let lastVideoTime = -1
  let running = false

  function detect() {
    if (!running) return
    raf = requestAnimationFrame(detect)
    if (video.readyState < 2 || video.currentTime === lastVideoTime) return
    lastVideoTime = video.currentTime
    let res
    try { res = landmarker.detectForVideo(video, performance.now()) } catch (e) { return }
    const hands = (res.landmarks || []).map(lm => ({ lm }))
    onFrame(hands)
  }

  return {
    get running() { return running },
    get source() { return source },
    async start() {
      if (running) return
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        audio: false
      })
      video.srcObject = stream
      await video.play()
      running = true
      lastVideoTime = -1
      raf = requestAnimationFrame(detect)
    },
    stop() {
      running = false
      cancelAnimationFrame(raf)
      if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null }
      video.srcObject = null
    }
  }
}
