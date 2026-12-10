/*
 * 구름 낚시 픽셀 팔레트 — 폭풍 치는 밤. 장면의 픽셀(하늘 · 구름 · 비 · 섬 · 낚싯대 · 찌)은 이 색만 쓴다.
 * 부드러운 그라데이션은 빛 효과(번개 · 글로우 · 섬광)에만. 초록은 쓰지 않는다.
 */
export const PAL = {
  // 밤 폭풍 네이비 (어두운 → 밝은)
  night: ['#12141A', '#1A1C24', '#22252F', '#2A2D38'],
  // 구름 회청색
  cloud: ['#353A4A', '#48506A', '#62708F', '#8595B5'],
  cloudRim: '#A9B6CF',
  red: '#F25065',
  redDeep: '#D93347',
  gold: '#D4AF6A',
  goldHi: '#FFD36A',
  white: '#F2F2F0',
  ink: '#0B0C10',
  rod: '#7A4E32',
  rodHi: '#B07A4E',
  line: '#D8D2C2',
} as const
