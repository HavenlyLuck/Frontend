/*
 * 구름 낚시 효과음 — 번개 피하기와 같은 음향 엔진(lib/lightningSound.ts: 배경 · 천둥 · 음소거)을 쓰되 배경은 저녁 바람으로 바꾸고,
 * 낚시 소리(던지기 · 퐁당 · 입질 · 릴 · 낚아 올림)만 더한다. 음원 파일 없이 Web Audio로 합성한다.
 */
import { burst, playThunder, startAmbience as startBed, tone } from './lightningSound'
import type { FishingTier } from './fishing'

export { setMuted, stopAmbience, playThunder } from './lightningSound'

// 배경 — 비 대신 초저녁 산들바람 (낮게 깔리는 바람 + 아주 옅은 바람결)
export function startAmbience() {
  startBed([
    { kind: 'brown', type: 'lowpass', freq: 420, q: 0.5, gain: 0.32 },
    { kind: 'white', type: 'bandpass', freq: 900, q: 0.35, gain: 0.035 },
  ])
}

// 던지기 — 휙 + 줄 풀리는 소리
export function playCast() {
  burst('white', 'bandpass', 700, 3200, 0, 0.32, 0.3)
  for (let i = 0; i < 6; i++) tone('square', 1800 - i * 120, 0.05 + i * 0.045, 0.02, 0.025)
}

// 찌가 구름 바다에 떨어짐 — 퐁
export function playPlop() {
  tone('sine', 520, 0, 0.18, 0.22, 180)
  burst('white', 'lowpass', 1400, 300, 0, 0.22, 0.12)
}

// 입질 — 톡
export function playNibble() {
  tone('triangle', 880, 0, 0.06, 0.12, 660)
}

// 승급 — 빛 색이 바뀔 때 반짝 올라가는 소리
export function playUpgrade() {
  ;[784, 988, 1319].forEach((f, i) => tone('triangle', f, i * 0.05, 0.16, 0.1))
  burst('white', 'highpass', 4000, 7000, 0, 0.18, 0.08)
}

// 릴 감기 한 칸 — 따각 (높은 등급일수록 낮고 묵직하게)
export function playReelTick(tier: FishingTier) {
  const base = { C: 1500, B: 1300, A: 1100, S: 900, SS: 700 }[tier]
  tone('square', base, 0, 0.025, 0.04)
  if (tier === 'S' || tier === 'SS') tone('sine', 70, 0, 0.08, 0.12)
}

// 낚아 올림 — 등급별 마무리 소리 (S 이상은 번개 소리가 따로 난다)
export function playCatch(tier: FishingTier) {
  burst('white', 'bandpass', 1200, 400, 0, 0.35, 0.22)   // 구름을 가르고 튀어 오름
  const notes: Record<FishingTier, number[]> = {
    C: [659, 784],
    B: [659, 784, 988],
    A: [587, 740, 880, 1175],
    S: [523, 659, 784, 1047, 1319],
    SS: [440, 554, 659, 880, 1109, 1319, 1760],
  }
  notes[tier].forEach((f, i) => tone('triangle', f, 0.12 + i * 0.07, 0.3, tier === 'SS' ? 0.13 : 0.1))
  if (tier === 'SS') notes.SS.forEach((f, i) => tone('sine', f / 2, 0.12 + i * 0.07, 0.6, 0.05))
}

// 등급 번개 — A는 작은 빠직, S · SS는 바로 옆 천둥
export function playStrike(tier: FishingTier) {
  if (tier === 'A') { burst('white', 'highpass', 2600, 1200, 0, 0.14, 0.35); return }
  playThunder(1)
}
