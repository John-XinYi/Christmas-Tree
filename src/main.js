import './style.css'
import { boot } from './app.js'

try {
  boot()
} catch (err) {
  console.error('初始化失败：', err)
  const el = document.getElementById('loading')
  if (el) el.innerHTML = `<p style="letter-spacing:.1em;color:#ffd9a4;text-align:center;padding:0 24px">初始化失败：${err?.message || err}<br/><small>请确认浏览器支持 WebGL2</small></p>`
}
