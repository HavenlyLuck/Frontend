/*
 * 번개 피하기 효과음 — 음원 파일 없이 Web Audio로 그때그때 합성한다.
 * AudioContext는 사용자가 버튼을 누른 뒤(첫 호출)에 만들어서 브라우저 자동재생 제한에 걸리지 않는다.
 */

let ctx: AudioContext | null = null

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate)
  const data = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < data.length; i++) {
    // 살짝 걸러낸(브라운에 가까운) 잡음 — 천둥의 낮은 울림
    last = (last + 0.06 * (Math.random() * 2 - 1)) / 1.06
    data[i] = last * 3.2 + (Math.random() * 2 - 1) * 0.15
  }
  return buf
}

function tone(type: OscillatorType, freq: number, start: number, dur: number, gain: number, endFreq?: number) {
  const c = ac()
  if (!c) return
  const t = c.currentTime + start
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur)
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  osc.connect(g).connect(c.destination)
  osc.start(t)
  osc.stop(t + dur + 0.02)
}

// 경고 표시가 옮겨갈 때 — 짧은 삑
export function playTick(pitch = 1) {
  tone('square', 740 * pitch, 0, 0.05, 0.04)
}

// 하늘이 어두워질 때 — 멀리서 우르릉
export function playRumble() {
  const c = ac()
  if (!c) return
  const t = c.currentTime
  const src = c.createBufferSource()
  src.buffer = noiseBuffer(c, 1.6)
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.value = 160
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.5, t + 0.4)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6)
  src.connect(lp).connect(g).connect(c.destination)
  src.start(t)
}

// 낙뢰 — 날카로운 '쾅' + 길게 끄는 천둥
export function playThunder() {
  const c = ac()
  if (!c) return
  const t = c.currentTime

  const crack = c.createBufferSource()
  crack.buffer = noiseBuffer(c, 0.25)
  const hp = c.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 900
  const cg = c.createGain()
  cg.gain.setValueAtTime(1.2, t)
  cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
  crack.connect(hp).connect(cg).connect(c.destination)
  crack.start(t)

  const boom = c.createBufferSource()
  boom.buffer = noiseBuffer(c, 2.6)
  const lp = c.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(1800, t)
  lp.frequency.exponentialRampToValueAtTime(120, t + 2.2)
  const bg = c.createGain()
  bg.gain.setValueAtTime(0.0001, t)
  bg.gain.exponentialRampToValueAtTime(1.4, t + 0.03)
  bg.gain.exponentialRampToValueAtTime(0.0001, t + 2.5)
  boom.connect(lp).connect(bg).connect(c.destination)
  boom.start(t)
}

// 피했을 때 — 올라가는 짧은 팡파레
export function playSafe() {
  ;[523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, 0.35 + i * 0.08, 0.22, 0.12))
}

// 맞았을 때 — 지지직 감전음
export function playZap() {
  tone('sawtooth', 220, 0.05, 0.6, 0.12, 55)
  tone('square', 90, 0.05, 0.5, 0.06, 40)
}
