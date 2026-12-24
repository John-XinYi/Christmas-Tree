export const BLOOM_LAYER = 1

export const GESTURE = {
  FIST: 1,
  PALM: 2,
  OK: 3,
  PEACE: 4,
  INDEX: 5,
  HEART: 6,
  THUMBS: 7
}

export const SHAPE = {
  TREE: 0,
  SCATTER: 1,
  HEART: 2,
  SATURN: 3
}

export const TREE_HEIGHT = 13.0
export const TREE_RADIUS = 4.15

export const GESTURE_INFO = {
  1: { name: '握拳 · 金色圣诞树', shape: SHAPE.TREE, effect: 0, photos: 'hidden' },
  2: { name: '张开手掌 · 璀璨记忆星海', shape: SHAPE.SCATTER, effect: 0, photos: 'scatter' },
  3: { name: 'OK · 3D 拍立得画廊', shape: SHAPE.SCATTER, effect: 0, photos: 'gallery' },
  4: { name: '比耶 · 飘雪极光流星雨', shape: SHAPE.TREE, effect: 4, photos: 'hidden' },
  5: { name: '食指 · 升空烟花礼花', shape: SHAPE.TREE, effect: 5, photos: 'hidden' },
  6: { name: '比心 · 跳动的流光爱心', shape: SHAPE.HEART, effect: 0, photos: 'hidden' },
  7: { name: '点赞 · 鎏金土星环星云', shape: SHAPE.SATURN, effect: 7, photos: 'hidden' }
}

// public/photos 下的 8 张默认记忆照片（相对路径，兼容 GitHub Pages 子路径）
export const BASE = import.meta.env.BASE_URL
export const DEFAULT_PHOTOS = Array.from({ length: 8 }, (_, i) => `${BASE}photos/picture%20(${i + 1}).jpg`)
