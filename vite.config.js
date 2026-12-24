import { defineConfig } from 'vite'

// base 使用相对路径，保证 GitHub Pages 项目页（/repo/ 子路径）与本地打开都能正确加载资源
export default defineConfig({
  base: './',
  server: {
    port: 5174,
    strictPort: true,
    host: '0.0.0.0',
    open: false
  },
  preview: {
    port: 5174,
    strictPort: true,
    host: '0.0.0.0'
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1500
  }
})
