/*
 * 천운 폭풍 세계의 번개 계산 — 번개 피하기(app/contents/lightning/stormEngine.ts)와 구름 낚시가 같이 쓴다.
 *
 * 번개 줄기(midpoint displacement): 직선을 반씩 나누며 수직으로 흔든다. 그릴 때마다 새로 갈라진다.
 * 한 번의 낙뢰 = 위에서 아래로 뻗는 리더 → 큰 섬광 → 2~3번 다시 번쩍(return stroke), 각각 지수 감쇠로 사그라든다.
 */

export const LEADER_S = 0.09   // 리더가 구름에서 땅까지 뻗는 시간 — 그 뒤 큰 섬광
export const DECAY_S = 0.085   // 섬광 하나가 사그라드는 시간 상수

export type Pulse = { t: number; a: number }

// 직선을 반씩 나누며 수직으로 흔든다 → [x0,y0,x1,y1,...]
export function displace(x0: number, y0: number, x1: number, y1: number, disp: number, iters: number, rough = 0.56): Float32Array {
  let pts = [x0, y0, x1, y1]
  let d = disp
  for (let k = 0; k < iters; k++) {
    const next: number[] = []
    for (let i = 0; i < pts.length - 2; i += 2) {
      const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3]
      const mx = (ax + bx) / 2, my = (ay + by) / 2
      const dx = bx - ax, dy = by - ay
      const len = Math.hypot(dx, dy) || 1
      const off = (Math.random() - 0.5) * d
      next.push(ax, ay, mx + (-dy / len) * off, my + (dx / len) * off)
    }
    next.push(pts[pts.length - 2], pts[pts.length - 1])
    pts = next
    d *= rough
  }
  return new Float32Array(pts)
}

// 섬광 세기 — 펄스마다 exp 감쇠를 더한다
export function pulseValue(pulses: Pulse[], age: number): number {
  let v = 0
  for (const p of pulses) if (age >= p.t) v += p.a * Math.exp(-(age - p.t) / DECAY_S)
  return v
}

// 리더 뒤 큰 섬광 + 2~3번 다시 번쩍 (start초 뒤 시작)
export function strikePulses(start = 0, strength = 1): Pulse[] {
  const pulses: Pulse[] = [{ t: start + LEADER_S, a: strength }]
  let tt = start + LEADER_S
  const returns = 2 + (Math.random() < 0.5 ? 1 : 0)
  for (let i = 0; i < returns; i++) {
    tt += 0.07 + Math.random() * 0.08
    pulses.push({ t: tt, a: strength * (0.45 + Math.random() * 0.4) })
  }
  return pulses
}
