/*
 * 구름 낚시 효과음 — 번개 피하기와 같은 음향 엔진(lib/lightningSound.ts: 배경 · 천둥 · 음소거)을 쓰되 배경은 저녁 바람으로 바꾸고,
 * 낚시 소리(던지기 · 퐁당 · 입질 · 릴 · 낚아 올림)만 더한다. 음원 파일 없이 Web Audio로 합성한다.
 */
import { burst, playThunder, startAmbience as startBed, tone } from './lightningSound'
import type { FishingTier } from './fishing'

export { setMuted, stopAmbience, playThunder, hush, setTensionAudio } from './lightningSound'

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

// 릴 감기 한 칸 — 따각 (등급을 감추려고 모든 등급이 같은 소리)
export function playReelTick() {
  tone('square', 1250, 0, 0.025, 0.04)
}

// 단계별 번개 (중간) — 단계가 오를수록 빠직이 날카롭고 우르릉이 크고, 위에 얹는 음이 한 칸씩 올라간다
export function playLadderStrike(step: number) {
  const k = Math.max(0, Math.min(4, step))
  burst('white', 'highpass', 1800 + k * 500, 900, 0, 0.16 + k * 0.02, 0.32 + k * 0.14)
  burst('brown', 'lowpass', 500 + k * 260, 90, 0.02, 0.8 + k * 0.25, 0.42 + k * 0.2)
  tone('sine', 62 - k * 4, 0, 0.35, 0.22 + k * 0.08, 38)
  tone('triangle', [523, 659, 784, 880, 988][k], 0, 0.22, 0.07 + k * 0.02)
}

// 마지막 번개 — 가장 큰 천둥 (높은 등급일수록 더 크고 길게)
export function playFinalStrike(tier: FishingTier) {
  const i = ['C', 'B', 'A', 'A+', 'S', 'SS'].indexOf(tier) * 0.8   // 0 … 4 (A+는 A와 S 사이)
  burst('white', 'highpass', 2600, 1000, 0, 0.26, 0.8 + i * 0.15)
  burst('brown', 'lowpass', 1300 + i * 300, 80, 0.01, 1.4 + i * 0.35, 1.0 + i * 0.2)
  tone('sine', 48, 0, 0.9 + i * 0.15, 0.45 + i * 0.08, 28)
  if (i >= 3.2) burst('white', 'bandpass', 5200, 2400, 0.05, 0.5, 0.12)   // S · SS — 자글자글 남는 전기
}

// 낚아 올림 — 등급별 마무리 소리 (S 이상은 번개 소리가 따로 난다)
export function playCatch(tier: FishingTier) {
  burst('white', 'bandpass', 1200, 400, 0, 0.35, 0.22)   // 구름을 가르고 튀어 오름
  const notes: Record<FishingTier, number[]> = {
    C: [659, 784],
    B: [659, 784, 988],
    A: [587, 740, 880, 1175],
    'A+': [554, 698, 880, 1109, 1245],
    S: [523, 659, 784, 1047, 1319],
    SS: [440, 554, 659, 880, 1109, 1319, 1760],
  }
  notes[tier].forEach((f, i) => tone('triangle', f, 0.12 + i * 0.07, 0.3, tier === 'SS' ? 0.13 : 0.1))
  if (tier === 'SS') notes.SS.forEach((f, i) => tone('sine', f / 2, 0.12 + i * 0.07, 0.6, 0.05))
}
