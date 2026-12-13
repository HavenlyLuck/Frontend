/*
 * 번개 피하기 효과음 — 음원 파일 없이 Web Audio로 합성한다.
 *
 *   master ─┬─ ambience(빗소리 · 바람, 끊김 없는 반복) ─ lowpass ─┐
 *           │                                                    ├─ 숨 참고 구간에는 lowpass를 닫고 볼륨을 줄인다
 *           └─ sfx(천둥 · 심장 소리 · 판정음) ───────────────────┘
 *
 * AudioContext는 사용자가 버튼을 누른 뒤(첫 호출)에 만들어 브라우저 자동재생 제한에 걸리지 않는다.
 */

let ctx: AudioContext | null = null
let master: GainNode | null = null
let ambienceGain: GainNode | null = null
let ambienceFilter: BiquadFilterNode | null = null
let sfxGain: GainNode | null = null
let ambienceSources: AudioBufferSourceNode[] = []
let muted = false
const noiseCache = new Map<string, AudioBuffer>()

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = muted ? 0 : 1
    master.connect(ctx.destination)
    ambienceFilter = ctx.createBiquadFilter()
    ambienceFilter.type = 'lowpass'
    ambienceFilter.frequency.value = 12000
    ambienceGain = ctx.createGain()
    ambienceGain.gain.value = 0
    ambienceGain.connect(ambienceFilter).connect(master)
    sfxGain = ctx.createGain()
    sfxGain.gain.value = 1
    sfxGain.connect(master)
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

// 잡음 버퍼 — brown: 낮게 우르릉, white: 쏴아 하는 빗소리
function noise(c: AudioContext, seconds: number, kind: 'brown' | 'white'): AudioBuffer {
  const key = `${kind}-${seconds}`
  const hit = noiseCache.get(key)
  if (hit) return hit
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    if (kind === 'brown') {
      last = (last + 0.06 * w) / 1.06
      d[i] = last * 3.2
    } else d[i] = w * 0.5
  }
  noiseCache.set(key, buf)
  return buf
}

// 반복 재생해도 이음매가 안 들리는 버퍼 — 꼬리를 머리에 equal-power로 겹치고 겹친 부분은 버린다
function seamless(c: AudioContext, src: AudioBuffer, fadeSeconds: number): AudioBuffer {
  const a = src.getChannelData(0)
  const f = Math.floor(c.sampleRate * fadeSeconds)
  const n = a.length - f
  const out = c.createBuffer(1, n, c.sampleRate)
  const o = out.getChannelData(0)
  for (let i = 0; i < n; i++) o[i] = a[i]
  for (let i = 0; i < f; i++) {
    const t = i / f
    o[i] = a[i] * Math.sin((t * Math.PI) / 2) + a[n + i] * Math.cos((t * Math.PI) / 2)
  }
  return out
}

export function setMuted(m: boolean) {
  muted = m
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05)
}

// 빗소리 · 바람 — 게임 화면에 들어와 처음 버튼을 누를 때 켠다 (여러 번 불러도 한 번만)
export type AmbienceLayer = { kind: 'white' | 'brown'; type: BiquadFilterType; freq: number; q: number; gain: number }

// 배경 소리 — 기본은 빗소리(번개 피하기). 구름 낚시는 저녁 바람 층을 넘긴다 (lib/fishingSound.ts)
export function startAmbience(custom?: AmbienceLayer[]) {
  const c = ac()
  if (!c || !ambienceGain || ambienceSources.length) return
  const layers: AmbienceLayer[] = custom ?? [
    { kind: 'white', type: 'bandpass', freq: 2600, q: 0.5, gain: 0.32 },   // 빗소리
    { kind: 'white', type: 'highpass', freq: 6500, q: 0.7, gain: 0.10 },   // 바닥에 튀는 자글자글
    { kind: 'brown', type: 'lowpass', freq: 260, q: 0.7, gain: 0.55 },     // 바람 · 먼 우르릉
  ]
  for (const l of layers) {
    const src = c.createBufferSource()
    src.buffer = seamless(c, noise(c, 4.5, l.kind), 0.5)
    src.loop = true
    const filter = c.createBiquadFilter()
    filter.type = l.type
    filter.frequency.value = l.freq
    filter.Q.value = l.q
    const g = c.createGain()
    g.gain.value = l.gain
    src.connect(filter).connect(g).connect(ambienceGain)
    src.start()
    ambienceSources.push(src)
  }
  ambienceGain.gain.setTargetAtTime(0.55, c.currentTime, 0.8)
}

export function stopAmbience() {
  ambienceSources.forEach(s => { try { s.stop() } catch { /* 이미 멈춤 */ } })
  ambienceSources = []
  if (ctx && ambienceGain) ambienceGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
}

// 숨 참고 구간 — t=1이면 빗소리가 멀어지고(lowpass) 작아진다. 풀 때는 빠르게 돌아온다
export function setTensionAudio(t: number) {
  if (!ctx || !ambienceGain || !ambienceFilter) return
  const now = ctx.currentTime
  const tau = t > 0 ? 0.35 : 0.04
  ambienceGain.gain.setTargetAtTime(0.55 * (1 - t * 0.78), now, tau)
  ambienceFilter.frequency.setTargetAtTime(12000 * Math.pow(600 / 12000, t), now, tau)
}

// 정적(히트스톱) — 효과음 · 배경을 순간 끊었다가 되살린다 (구름 낚시 마지막 번개 직전)
export function hush(on: boolean) {
  if (!ctx || !sfxGain) return
  const now = ctx.currentTime
  sfxGain.gain.cancelScheduledValues(now)
  if (on) sfxGain.gain.setTargetAtTime(0, now, 0.03)
  else sfxGain.gain.setValueAtTime(1, now)
  if (ambienceGain) ambienceGain.gain.setTargetAtTime(on ? 0 : 0.55, now, on ? 0.03 : 0.25)
}

export function tone(type: OscillatorType, freq: number, start: number, dur: number, gain: number, endFreq?: number) {
  const c = ac()
  if (!c || !sfxGain) return
  const t = c.currentTime + start
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(sfxGain)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

export function burst(kind: 'white' | 'brown', type: BiquadFilterType, freq: number, endFreq: number, start: number, dur: number, peak: number) {
  const c = ac()
  if (!c || !sfxGain) return
  const t = c.currentTime + start
  const src = c.createBufferSource()
  src.buffer = noise(c, 3, kind)
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.setValueAtTime(freq, t)
  f.frequency.exponentialRampToValueAtTime(endFreq, t + dur)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + 0.012)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(sfxGain)
  src.start(t, Math.random() * 0.5)
  src.stop(t + dur + 0.05)
}

// 캐릭터가 옆으로 피할 때 — 휙
export function playWhoosh() {
  burst('white', 'bandpass', 900, 2800, 0, 0.28, 0.35)
}

// 숨 참고 구간의 심장 소리 — 쿵쿵
export function playHeartbeat() {
  tone('sine', 62, 0, 0.16, 0.55, 40)
  tone('sine', 58, 0.2, 0.14, 0.38, 38)
}

// 구름 속 전기가 모이는 소리 — 지직
export function playCrackle() {
  burst('white', 'highpass', 3000, 5000, 0, 0.09, 0.12)
}

/*
 * 천둥 — near(0 먼 곳 … 1 바로 옆). 멀수록 늦게 · 작게 · 먹먹하게 들린다 (빛은 바로, 소리는 거리만큼 늦게).
 * 바로 옆 낙뢰는 날카로운 '빠직' + 몸이 울리는 '쿠웅'.
 */
export function playThunder(near = 1) {
  const delay = 0.04 + (1 - near) * 2.2
  const loud = 0.35 + near * 0.95
  if (near > 0.6) burst('white', 'highpass', 1800, 900, delay, 0.22, 1.1 * loud)
  burst('brown', 'lowpass', 600 + near * 1600, 90, delay + 0.01, 1.6 + near * 1.2, 1.3 * loud)
  if (near > 0.6) tone('sine', 48, delay, 0.9, 0.5, 30)
}

// 피했을 때 — 올라가는 짧은 팡파레
export function playSafe() {
  ;[523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, 0.45 + i * 0.08, 0.24, 0.13))
}

// 맞았을 때 — 지지직 감전음
export function playZap() {
  tone('sawtooth', 220, 0.04, 0.65, 0.13, 55)
  tone('square', 90, 0.04, 0.5, 0.07, 40)
  burst('white', 'bandpass', 4000, 1200, 0.04, 0.5, 0.25)
}
