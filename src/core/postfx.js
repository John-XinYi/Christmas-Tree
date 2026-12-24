import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { BLOOM_LAYER } from './constants.js'

// 选择性辉光：辉光合成器只渲染 BLOOM_LAYER 物体，最终合成器叠加回完整场景
export function createPostFX(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2())
  const bloomLayer = new THREE.Layers()
  bloomLayer.set(BLOOM_LAYER)

  const bloomComposer = new EffectComposer(renderer)
  bloomComposer.renderToScreen = false
  bloomComposer.addPass(new RenderPass(scene, camera))
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.52, 0.38, 0.42)
  bloomComposer.addPass(bloomPass)

  const mixPass = new ShaderPass(
    new THREE.ShaderMaterial({
      uniforms: {
        baseTexture: { value: null },
        bloomTexture: { value: bloomComposer.renderTarget2.texture },
        uBloom: { value: 0.68 }
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D baseTexture;
        uniform sampler2D bloomTexture;
        uniform float uBloom;
        varying vec2 vUv;
        void main(){
          vec4 base = texture2D(baseTexture, vUv);
          vec4 bloom = texture2D(bloomTexture, vUv);
          gl_FragColor = vec4(base.rgb + bloom.rgb * uBloom, 1.0);
        }
      `
    }),
    'baseTexture'
  )
  mixPass.needsSwap = true

  const finalComposer = new EffectComposer(renderer)
  finalComposer.addPass(new RenderPass(scene, camera))
  finalComposer.addPass(mixPass)
  finalComposer.addPass(new OutputPass())

  const hidden = new Map()
  function hideNonBloom() {
    hidden.clear()
    scene.traverse((o) => {
      const isDrawable = o.isMesh || o.isPoints || o.isLine || o.isLineSegments || o.isSprite
      if (isDrawable && !bloomLayer.test(o.layers) && o.visible) {
        hidden.set(o.uuid, o)
        o.visible = false
      }
    })
  }
  function restore() {
    for (const o of hidden.values()) o.visible = true
    hidden.clear()
  }

  let lastW = size.x, lastH = size.y, lastPR = renderer.getPixelRatio()

  return {
    bloomPass,
    setSize(w, h, pr) {
      const prChanged = !!pr && Math.abs(pr - lastPR) > 0.001
      const sizeChanged = w !== lastW || h !== lastH
      if (!prChanged && !sizeChanged) return
      lastW = w; lastH = h
      if (prChanged) {
        lastPR = pr
        bloomComposer.setPixelRatio(pr)
        finalComposer.setPixelRatio(pr)
      }
      // setPixelRatio 内部已按旧尺寸重建过一次，这里统一到最终尺寸；
      // EffectComposer.setSize 会同步更新各 pass（含 UnrealBloomPass）的内部目标
      bloomComposer.setSize(w, h)
      finalComposer.setSize(w, h)
    },
    render() {
      hideNonBloom()
      bloomComposer.render()
      restore()
      finalComposer.render()
    },
    dispose() {
      bloomComposer.dispose()
      finalComposer.dispose()
    }
  }
}
