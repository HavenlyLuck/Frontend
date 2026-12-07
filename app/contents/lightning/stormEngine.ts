/*
 * 번개 피하기 폭풍 장면 — Canvas 2D로 그리는 2.5D 장면. React 상태와 따로 자기 requestAnimationFrame으로 돈다.
 *
 * 뒤에서 앞으로:
 *   하늘 → 먼 구름 → (먼 마른번개) → 가운데 구름 → 지평선 → 먼 빗줄기 → 젖은 바닥(반사 · 웅덩이)
 *   → 가운데 빗줄기 → 캐릭터(그림자 · 반사) → 물튀김 → 번개 → 가까운 구름 → 가까운 빗줄기 → 화면 섬광 · 비네트
 *
 * 성능(모바일 60fps): 구름 · 하늘 · 지평선은 크기가 바뀔 때만 미리 그려 두고 매 프레임 drawImage만 한다.
 * 빗줄기는 층마다 path 하나로 한 번에 긋고, shadowBlur · canvas filter는 쓰지 않는다(빛 번짐은 'lighter' 겹치기).
 * 화면에 안 보이거나 탭이 숨겨지면 멈춘다. DPR은 2(작은 화면 1.75)까지만.
 *
 * 번개(midpoint displacement): 구름에서 땅까지 직선을 반으로 나누며 수직으로 흔들어 7번 쪼갠다. 곁가지 2~4개.
 * 한 번의 낙뢰 = 위에서 아래로 뻗는 리더(어둡게) → 큰 섬광 → 2~3번 다시 번쩍(return stroke), 각각 지수 감쇠.
 */

import { AVATAR_FEET_ROW, AVATAR_H, AVATAR_TOP_PAD, AVATAR_W } from '@/lib/avatar/compose'
import { drawAura, type AuraAnchor, type AuraId } from '@/lib/avatar/auras'
import { drawBack, type BackId } from '@/lib/avatar/backs'
import { ROOM, ROOM_FLOOR_Y } from '@/lib/avatar/rooms'

/*
 * 오라 · 등 장식 — 캐릭터 방(components/AvatarRoom)과 같은 함수 · 같은 칸 좌표로 그린다.
 * 60×60칸짜리 작은 캔버스(뒤 · 앞 두 장)에 그림 1칸 = 1픽셀로 그린 뒤, 캐릭터와 같은 정수배로 키워 붙인다.
 * 큰 화면에 칸마다 fillRect를 하지 않으니 비용은 작은 캔버스 두 장 그리기 + drawImage 두 번뿐이다(30fps로 갱신).
 */
const FX = ROOM * 2
const FX_AVATAR_X = Math.round((FX - AVATAR_W) / 2)
const FX_AVATAR_Y = ROOM_FLOOR_Y * 2 - 1 - AVATAR_FEET_ROW
const FX_ANCHOR: AuraAnchor = { cx: FX / 2, headY: FX_AVATAR_Y + AVATAR_TOP_PAD + 11, feetY: FX_AVATAR_Y + AVATAR_FEET_ROW }
const FX_FRAME_S = 1 / 30

export type Side = 'left' | 'right'
type Pos = Side | 'center'

interface RainLayer {
  n: number
  x: Float32Array
  y: Float32Array
  len: number
  speed: number
  width: number
  alpha: number
  floor: number   // 이 층 빗방울이 닿는 바닥 높이 (원근)
  splash: number  // 바닥에 닿을 때 물튀김을 만들 확률
}

interface Splash { x: number; y: number; t: number; life: number; r: number }
interface Puff { x: number; y: number; t: number; life: number; r: number; dx: number }
interface Bolt {
  main: Float32Array
  branches: Float32Array[]
  side: Side
  x: number
  groundY: number
  age: number
  pulses: { t: number; a: number }[]
}
interface FarBolt { pts: Float32Array | null; x: number; age: number; pulses: { t: number; a: number }[] }

const LEADER_S = 0.09   // 리더가 구름에서 땅까지 뻗는 시간 — 그 뒤 큰 섬광
const DECAY_S = 0.085   // 섬광 하나가 사그라드는 시간 상수

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const rand = (a: number, b: number) => a + Math.random() * (b - a)

// 직선을 반씩 나누며 수직으로 흔든다 → [x0,y0,x1,y1,...]
function displace(x0: number, y0: number, x1: number, y1: number, disp: number, iters: number, rough = 0.56): Float32Array {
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
function pulseValue(pulses: { t: number; a: number }[], age: number): number {
  let v = 0
  for (const p of pulses) if (age >= p.t) v += p.a * Math.exp(-(age - p.t) / DECAY_S)
  return v
}

export interface StormOptions {
  reducedMotion?: boolean
}

export class StormEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private dpr = 1
  private raf = 0
  private running = false
  private visible = true
  private last = 0
  private time = 0
  private reduced: boolean
  private ro: ResizeObserver | null = null
  private io: IntersectionObserver | null = null

  // 미리 그린 그림
  private sky: HTMLCanvasElement | null = null
  private clouds: HTMLCanvasElement[] = []
  private cloudOffset = [0, 0, 0]
  private vignette: CanvasGradient | null = null
  private puddles: { x: number; y: number; rx: number; ry: number }[] = []

  // 비
  private rain: RainLayer[] = []
  private splashes: Splash[] = []
  private rainRate = 1

  // 캐릭터
  private img: HTMLCanvasElement | null = null
  private silhouette: HTMLCanvasElement | null = null
  private rim: HTMLCanvasElement | null = null
  private charred: HTMLCanvasElement | null = null
  private aura: AuraId | null = null
  private back: BackId | null = null
  private fxBack: HTMLCanvasElement | null = null
  private fxFront: HTMLCanvasElement | null = null
  private fxAt = -1   // 오라 그림을 마지막으로 갱신한 시각 (this.time)
  private pos: Pos = 'center'
  private ax = 0.5           // 지금 x (0~1)
  private fromX = 0.5
  private dashT = 1          // 0→1 돌진 진행
  private outcome: 'safe' | 'hit' | null = null
  private silK = 0           // 역광 실루엣 정도 (천천히 꺼진다)
  private puffs: Puff[] = []
  private sparks: { x: number; y: number; vx: number; vy: number; t: number; life: number }[] = []

  // 긴장 · 충전 · 번개
  private tension = 0
  private tensionTarget = 0
  private charge: Side | null = null
  private chargeK = 0
  private bolt: Bolt | null = null
  private boltV = 0          // 지금 낙뢰 섬광 세기
  private afterglow = 0      // 번개 줄기 잔상
  private shake = 0
  private farBolt: FarBolt | null = null
  private nextFar = 3
  private onFarThunder: ((near: number) => void) | null = null

  constructor(canvas: HTMLCanvasElement, opts: StormOptions = {}) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('canvas 2d not supported')
    this.ctx = ctx
    this.reduced = !!opts.reducedMotion
    this.resize()
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(canvas)
    this.io = new IntersectionObserver(entries => {
      this.visible = entries[0]?.isIntersecting ?? true
      if (this.visible) this.kick()
    })
    this.io.observe(canvas)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  // ── 바깥에서 부르는 것 ──

  start() {
    this.running = true
    this.kick()
  }

  destroy() {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.ro?.disconnect()
    this.io?.disconnect()
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  setFarThunderHandler(fn: (near: number) => void) {
    this.onFarThunder = fn
  }

  setAvatar(src: string) {
    const raw = new Image()
    raw.onload = () => {
      // avatarToDataUrl은 확대(EXPORT_SCALE)된 PNG라 원래 픽셀 크기로 되돌린 뒤 정수배로 키운다
      const img = document.createElement('canvas')
      img.width = AVATAR_W
      img.height = AVATAR_H
      const ix = img.getContext('2d')!
      ix.imageSmoothingEnabled = false
      ix.drawImage(raw, 0, 0, AVATAR_W, AVATAR_H)
      this.img = img
      const tint = (fill: string, alpha = 1) => {
        const c = document.createElement('canvas')
        c.width = img.width
        c.height = img.height
        const x = c.getContext('2d')!
        x.drawImage(img, 0, 0)
        x.globalCompositeOperation = 'source-atop'
        x.globalAlpha = alpha
        x.fillStyle = fill
        x.fillRect(0, 0, c.width, c.height)
        return c
      }
      this.silhouette = tint('#04050a')
      this.rim = tint('#dfe8ff')
      this.charred = tint('#140b06', 0.78)
    }
    raw.src = src
  }

  // 착용한 오라 · 등 장식 (없으면 null)
  setAccessories(aura: AuraId | null, back: BackId | null) {
    this.aura = aura
    this.back = back
    this.fxAt = -1
    if ((aura || back) && !this.fxBack) {
      const mk = () => { const c = document.createElement('canvas'); c.width = FX; c.height = FX; return c }
      this.fxBack = mk()
      this.fxFront = mk()
    }
  }

  // 오라 그림 갱신 — 30fps면 충분하다 (픽셀 그림이라 더 자주 그려도 차이가 안 보인다)
  private updateFx() {
    if (!this.fxBack || !this.fxFront || (!this.aura && !this.back)) return
    if (this.fxAt >= 0 && this.time - this.fxAt < FX_FRAME_S && this.time >= this.fxAt) return
    this.fxAt = this.time
    const t = this.reduced ? 0 : this.time * 1000
    for (const [c, layer] of [[this.fxBack, 'back'], [this.fxFront, 'front']] as const) {
      const x = c.getContext('2d')!
      x.clearRect(0, 0, FX, FX)
      // 뒤 → 앞: 오라 빛 → 등 장식 → (캐릭터) → 오라(앞) → 등 장식(앞)
      if (this.aura) drawAura(x, this.aura, FX_ANCHOR, t, layer)
      if (this.back) drawBack(x, this.back, FX_ANCHOR, t, layer)
    }
  }

  private drawFx(layer: 'back' | 'front', x: number, y: number, s: number, alpha: number) {
    const c = layer === 'back' ? this.fxBack : this.fxFront
    if (!c || (!this.aura && !this.back) || alpha <= 0.01) return
    const { ctx } = this
    ctx.globalAlpha = alpha
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(c, x - FX_AVATAR_X * s, y - FX_AVATAR_Y * s, FX * s, FX * s)
    ctx.globalAlpha = 1
  }

  // 캐릭터 이동 — 옆으로 돌진하거나 가운데로 돌아온다
  moveTo(pos: Pos, instant = false) {
    this.fromX = this.ax
    this.pos = pos
    this.dashT = instant ? 1 : 0
    if (instant) this.ax = this.laneX(pos)
  }

  // 숨 참고 구간 — 1이면 비가 느려지고 구름이 내려앉는다. 0으로 풀면 빠르게 돌아온다
  setTension(t: number) {
    this.tensionTarget = clamp01(t)
  }

  // 그 쪽 구름 속에서 전기가 모이는 깜빡임 (null이면 끔)
  setCharge(side: Side | null) {
    this.charge = side
  }

  setOutcome(o: 'safe' | 'hit' | null) {
    this.outcome = o
    if (o === 'hit') {
      const feet = this.feetY()
      const x = this.ax * this.W
      for (let i = 0; i < 18; i++) {
        const a = rand(-Math.PI, 0)
        const sp = rand(120, 340)
        this.sparks.push({ x, y: feet - this.avatarHeight() * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: rand(0.35, 0.7) })
      }
    }
  }

  reset() {
    this.outcome = null
    this.silK = 0
    this.bolt = null
    this.afterglow = 0
    this.charge = null
    this.tensionTarget = 0
    this.puffs = []
    this.sparks = []
    this.moveTo('center')
  }

  // 낙뢰 — 리더가 다 뻗어 땅에 닿는 순간(큰 섬광) resolve
  strike(side: Side): Promise<void> {
    const x = this.laneX(side) * this.W
    const top = this.H * 0.17
    const ground = this.feetY()
    const startX = x + rand(-this.W * 0.12, this.W * 0.12)
    const main = displace(startX, top, x, ground, this.W * 0.22, 7)
    const branches: Float32Array[] = []
    const count = 2 + Math.floor(Math.random() * 3)
    const npts = main.length / 2
    for (let b = 0; b < count; b++) {
      const i = Math.floor(rand(npts * 0.12, npts * 0.65))
      const bx = main[i * 2], by = main[i * 2 + 1]
      const dir = Math.random() < 0.5 ? -1 : 1
      const len = rand(0.16, 0.34) * this.H
      const ang = rand(0.35, 0.95)
      branches.push(displace(bx, by, bx + dir * Math.sin(ang) * len, by + Math.cos(ang) * len, len * 0.38, 5))
    }
    // 리더 뒤 큰 섬광 + 2~3번 다시 번쩍
    const pulses = [{ t: LEADER_S, a: 1 }]
    let tt = LEADER_S
    const returns = 2 + (Math.random() < 0.5 ? 1 : 0)
    for (let i = 0; i < returns; i++) {
      tt += rand(0.07, 0.15)
      pulses.push({ t: tt, a: rand(0.45, 0.85) })
    }
    this.bolt = { main, branches, side, x, groundY: ground, age: 0, pulses }
    this.charge = null
    return new Promise(resolve => setTimeout(resolve, LEADER_S * 1000))
  }

  // ── 크기 ──

  private onVisibility = () => {
    if (!document.hidden) this.kick()
  }

  private kick() {
    if (!this.running || !this.visible || document.hidden) return
    cancelAnimationFrame(this.raf)
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect()
    const W = Math.max(1, Math.round(rect.width))
    const H = Math.max(1, Math.round(rect.height))
    const dpr = Math.min(window.devicePixelRatio || 1, W < 600 ? 1.75 : 2)
    if (W === this.W && H === this.H && dpr === this.dpr) return
    this.W = W
    this.H = H
    this.dpr = dpr
    this.canvas.width = Math.round(W * dpr)
    this.canvas.height = Math.round(H * dpr)
    this.ax = this.laneX(this.pos)
    this.prerender()
    this.initRain()
    if (!this.raf || !this.running) this.draw(0)
  }

  private laneX(p: Pos) {
    return p === 'left' ? 0.26 : p === 'right' ? 0.74 : 0.5
  }

  private horizonY() { return this.H * 0.55 }
  private feetY() { return this.H * 0.86 }

  // 픽셀이 뭉개지지 않게 정수 배율 — 화면 높이의 약 28%
  private avatarScale() {
    const h = this.img?.height ?? AVATAR_H
    return Math.max(2, Math.floor((this.H * 0.28) / h))
  }
  private avatarHeight() { return (this.img?.height ?? AVATAR_H) * this.avatarScale() }

  private prerender() {
    const { W, H, dpr } = this
    const mk = (w: number, h: number) => {
      const c = document.createElement('canvas')
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      const x = c.getContext('2d')!
      x.scale(dpr, dpr)
      return [c, x] as const
    }

    // 하늘 + 지평선 실루엣
    const [sky, s] = mk(W, H)
    const g = s.createLinearGradient(0, 0, 0, this.horizonY())
    g.addColorStop(0, '#07080f')
    g.addColorStop(0.55, '#141a2c')
    g.addColorStop(1, '#253049')
    s.fillStyle = g
    s.fillRect(0, 0, W, H)
    // 먼 산 · 도시 실루엣 (두 겹)
    const hy = this.horizonY()
    for (const [color, amp, base] of [['#121725', H * 0.05, hy - H * 0.015], ['#0b0f19', H * 0.03, hy + H * 0.004]] as const) {
      s.fillStyle = color
      s.beginPath()
      s.moveTo(0, H)
      let x = 0
      while (x <= W) {
        const y = base - Math.abs(Math.sin(x * 0.013 + amp) * amp) - (Math.random() < 0.12 ? rand(4, 14) : 0)
        s.lineTo(x, y)
        x += rand(6, 18)
      }
      s.lineTo(W, H)
      s.closePath()
      s.fill()
    }
    // 먼 창문 불빛 몇 개
    s.fillStyle = 'rgba(255, 214, 140, 0.55)'
    for (let i = 0; i < Math.round(W / 60); i++) s.fillRect(rand(0, W), hy - rand(2, H * 0.035), 1.5, 1.5)
    this.sky = sky

    // 구름 3겹 — 가로로 이어 붙여도 끊기지 않게 양 끝을 겹쳐 그린다
    const layers = [
      { h: H * 0.34, y: H * 0.1, n: 26, r: [H * 0.06, H * 0.13], c: ['#2b3350', '#1a2036'], a: 0.75 },   // 먼
      { h: H * 0.36, y: H * 0.13, n: 20, r: [H * 0.08, H * 0.16], c: ['#232a42', '#141828'], a: 0.88 },  // 가운데
      { h: H * 0.3, y: H * 0.08, n: 14, r: [H * 0.1, H * 0.2], c: ['#151a2a', '#0a0c15'], a: 0.95 },     // 가까운
    ]
    this.clouds = layers.map(L => {
      const tw = W * 1.5
      const [c, x] = mk(tw, L.h + L.y)
      for (let i = 0; i < L.n; i++) {
        const cx = rand(0, tw)
        const cy = rand(L.y * 0.2, L.y)
        const r = rand(L.r[0], L.r[1])
        for (const ox of [cx, cx - tw, cx + tw]) {
          const gr = x.createRadialGradient(ox, cy + r * 0.25, r * 0.1, ox, cy, r)
          gr.addColorStop(0, L.c[0])
          gr.addColorStop(0.7, L.c[1])
          gr.addColorStop(1, 'rgba(0,0,0,0)')
          x.globalAlpha = L.a
          x.fillStyle = gr
          x.beginPath()
          x.ellipse(ox, cy, r * 1.5, r, 0, 0, Math.PI * 2)
          x.fill()
        }
      }
      return c
    })

    this.vignette = this.ctx.createRadialGradient(W / 2, H * 0.6, Math.min(W, H) * 0.25, W / 2, H * 0.6, Math.max(W, H) * 0.75)
    this.vignette.addColorStop(0, 'rgba(0,0,0,0)')
    this.vignette.addColorStop(1, 'rgba(0,0,0,0.85)')

    this.puddles = Array.from({ length: 6 }, () => {
      const y = rand(this.horizonY() + H * 0.05, H * 0.97)
      const depth = (y - this.horizonY()) / (H - this.horizonY())
      return { x: rand(0, W), y, rx: rand(30, 70) * (0.5 + depth), ry: rand(3, 7) * (0.5 + depth) }
    })
  }

  private initRain() {
    const area = clamp01((this.W * this.H) / (900 * 420)) * 0.7 + 0.45
    const hz = this.horizonY()
    const mk = (n: number, len: number, speed: number, width: number, alpha: number, floor: number, splash: number): RainLayer => {
      n = Math.round(n * area)
      const x = new Float32Array(n), y = new Float32Array(n)
      for (let i = 0; i < n; i++) { x[i] = rand(-40, this.W + 40); y[i] = rand(-this.H, floor) }
      return { n, x, y, len, speed, width, alpha, floor, splash }
    }
    this.rain = [
      mk(120, 8, 380, 1, 0.16, hz + (this.H - hz) * 0.25, 0),          // 먼
      mk(80, 15, 680, 1.25, 0.26, this.feetY(), 0.35),                  // 가운데
      mk(36, 30, 1050, 2.2, 0.34, this.H + 30, 0.6),                    // 가까운
    ]
  }

  // ── 매 프레임 ──

  private frame = (now: number) => {
    if (!this.running || !this.visible || document.hidden) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.update(dt)
    this.draw(dt)
    this.raf = requestAnimationFrame(this.frame)
  }

  private update(dt: number) {
    this.time += dt
    // 긴장: 들어갈 때는 천천히, 풀 때는 순식간에
    const k = this.tensionTarget > this.tension ? 1 - Math.exp(-dt / 0.45) : 1 - Math.exp(-dt / 0.06)
    this.tension += (this.tensionTarget - this.tension) * k
    this.rainRate = 1 - this.tension * 0.84

    // 돌진
    if (this.dashT < 1) {
      this.dashT = Math.min(1, this.dashT + dt / 0.42)
      const e = 1 - Math.pow(1 - this.dashT, 3)
      this.ax = this.fromX + (this.laneX(this.pos) - this.fromX) * e
    }

    // 구름 흐름 (패럴랙스)
    const wind = 1 - this.tension * 0.7
    const sp = [5, 11, 22]
    for (let i = 0; i < 3; i++) this.cloudOffset[i] = (this.cloudOffset[i] + sp[i] * wind * dt) % (this.W * 1.5)

    // 비
    const slant = 0.16 * (1 - this.tension * 0.6)
    for (const L of this.rain) {
      const vy = L.speed * this.rainRate * dt
      for (let i = 0; i < L.n; i++) {
        L.y[i] += vy
        L.x[i] += vy * slant
        if (L.y[i] > L.floor) {
          if (L.splash && Math.random() < L.splash && this.splashes.length < 90) {
            const depth = (L.floor - this.horizonY()) / (this.H - this.horizonY())
            this.splashes.push({ x: L.x[i], y: Math.min(L.floor, this.H - 2) - rand(0, 10) * depth, t: 0, life: rand(0.18, 0.32), r: rand(3, 6) * (0.6 + depth) })
          }
          L.y[i] = rand(-L.len - 60, -L.len)
          L.x[i] = rand(-60, this.W + 20)
        }
      }
    }
    for (const s of this.splashes) s.t += dt
    this.splashes = this.splashes.filter(s => s.t < s.life)

    // 충전 깜빡임
    const chargeTarget = this.charge ? 0.35 + Math.random() * 0.65 : 0
    this.chargeK += (chargeTarget - this.chargeK) * (1 - Math.exp(-dt / 0.03))

    // 낙뢰
    this.boltV = 0
    if (this.bolt) {
      const b = this.bolt
      const prevAge = b.age
      b.age += dt
      this.boltV = pulseValue(b.pulses, b.age)
      for (const p of b.pulses) {
        if (prevAge < p.t && b.age >= p.t && !this.reduced) this.shake = Math.max(this.shake, p.t === LEADER_S ? 11 : 5 * p.a)
      }
      this.afterglow = b.age > LEADER_S ? Math.max(this.afterglow * Math.exp(-dt / 0.35), clamp01(this.boltV)) : 0
      // 반대쪽에 떨어졌으면 캐릭터는 역광 실루엣
      if (b.side !== this.pos && b.age >= LEADER_S) this.silK = Math.max(this.silK, clamp01(this.boltV * 1.6))
      if (b.age > 1.6) this.bolt = null
    }
    this.silK *= Math.exp(-dt / 0.28)
    this.shake *= Math.exp(-dt / 0.09)

    // 먼 마른번개 — 긴장 구간에는 멈춰서 고요하게
    this.nextFar -= dt
    if (this.nextFar <= 0 && !this.bolt && this.tension < 0.1) {
      const x = rand(this.W * 0.1, this.W * 0.9)
      const withBolt = Math.random() < 0.45
      const near = rand(0, 0.35)
      this.farBolt = {
        x,
        age: 0,
        pts: withBolt ? displace(x, this.H * 0.16, x + rand(-30, 30), this.horizonY() - this.H * 0.02, this.W * 0.06, 5) : null,
        pulses: [{ t: 0, a: rand(0.35, 0.7) }, { t: rand(0.06, 0.14), a: rand(0.2, 0.45) }],
      }
      this.onFarThunder?.(near)
      this.nextFar = rand(4, 9)
    }
    if (this.farBolt) {
      this.farBolt.age += dt
      if (this.farBolt.age > 0.8) this.farBolt = null
    }

    // 연기 · 불꽃
    if (this.outcome === 'hit' && Math.random() < dt * 6 && this.puffs.length < 14) {
      this.puffs.push({ x: this.ax * this.W + rand(-10, 10), y: this.feetY() - this.avatarHeight() * 0.85, t: 0, life: rand(1.2, 1.8), r: rand(6, 12), dx: rand(-8, 8) })
    }
    for (const p of this.puffs) p.t += dt
    this.puffs = this.puffs.filter(p => p.t < p.life)
    for (const s of this.sparks) { s.t += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 900 * dt }
    this.sparks = this.sparks.filter(s => s.t < s.life)
  }

  private draw(_dt: number) {
    const { ctx, W, H, dpr } = this
    const v = this.boltV
    const farV = this.farBolt ? pulseValue(this.farBolt.pulses, this.farBolt.age) : 0
    const sx = this.shake ? (Math.random() - 0.5) * this.shake : 0
    const sy = this.shake ? (Math.random() - 0.5) * this.shake : 0

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = '#05060b'
    ctx.fillRect(0, 0, W, H)
    ctx.translate(sx, sy)

    // 하늘
    if (this.sky) ctx.drawImage(this.sky, 0, 0, W, H)
    const skyLight = clamp01(v * 0.55 + farV * 0.25)
    if (skyLight > 0.01) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = `rgba(120, 140, 210, ${skyLight * 0.5})`
      ctx.fillRect(0, 0, W, this.horizonY())
      ctx.globalCompositeOperation = 'source-over'
    }

    const sink = this.tension * H * 0.035   // 긴장하면 구름이 내려앉는다
    this.drawCloud(0, sink * 0.5)
    // 먼 마른번개 — 먼 구름과 가운데 구름 사이
    if (this.farBolt && farV > 0.01) {
      const fb = this.farBolt
      this.glow(fb.x, H * 0.2, H * 0.35, `rgba(150, 170, 255, ${farV * 0.45})`)
      if (fb.pts) this.strokeBolt(fb.pts, farV * 0.7, 0.45)
    }
    this.drawCloud(1, sink * 0.8)
    // 낙뢰 · 충전 빛이 구름 아랫면을 비춘다
    if (v > 0.01 && this.bolt) this.glow(this.bolt.x, H * 0.2, H * 0.55, `rgba(170, 190, 255, ${clamp01(v) * 0.7})`)
    if (this.chargeK > 0.01 && this.charge) {
      const cx = this.laneX(this.charge) * W
      this.glow(cx, H * 0.18 + sink, H * 0.3, `rgba(255, 226, 150, ${this.chargeK * 0.55})`)
    }

    this.drawGround(v, farV)
    this.drawRain(0, v)
    this.drawTargets()
    this.drawRain(1, v)
    this.drawAvatar(v)
    this.drawSplashes()
    if (this.bolt) this.drawStrike()
    this.drawCloud(2, sink)
    this.drawRain(2, v)
    this.drawParticles()

    // 화면 섬광 — 글씨(DOM)는 캔버스 위에 있어서 글씨 아래에 깔린다
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const flash = clamp01(v * (this.reduced ? 0.25 : 0.62))
    if (flash > 0.01) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.fillStyle = `rgba(210, 222, 255, ${flash})`
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
    }
    // 비네트 — 긴장할수록 짙게, 맞으면 붉게
    if (this.vignette) {
      ctx.globalAlpha = 0.55 + this.tension * 0.45
      ctx.fillStyle = this.vignette
      ctx.fillRect(0, 0, W, H)
      ctx.globalAlpha = 1
    }
    if (this.outcome === 'hit') {
      ctx.globalAlpha = 0.18 + Math.sin(this.time * 4) * 0.06
      ctx.fillStyle = '#ff2040'
      ctx.globalCompositeOperation = 'soft-light'
      ctx.fillRect(0, 0, W, H)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
    }
  }

  private drawCloud(i: number, dy: number) {
    const c = this.clouds[i]
    if (!c) return
    const w = this.W * 1.5
    const h = c.height / this.dpr
    const off = this.cloudOffset[i]
    const y = -h * 0.12 + dy + Math.sin(this.time * 0.3 + i) * 2
    this.ctx.drawImage(c, -off, y, w, h)
    this.ctx.drawImage(c, w - off, y, w, h)
  }

  private glow(x: number, y: number, r: number, color: string) {
    const { ctx } = this
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.globalCompositeOperation = 'source-over'
  }

  private drawGround(v: number, farV: number) {
    const { ctx, W, H } = this
    const hy = this.horizonY()
    const g = ctx.createLinearGradient(0, hy, 0, H)
    const l = clamp01(v * 0.8 + farV * 0.2)
    g.addColorStop(0, `rgb(${30 + l * 120}, ${36 + l * 130}, ${54 + l * 160})`)   // 지평선 근처는 하늘이 비친다
    g.addColorStop(0.35, `rgb(${14 + l * 50}, ${17 + l * 56}, ${26 + l * 80})`)
    g.addColorStop(1, '#07080d')
    ctx.fillStyle = g
    ctx.fillRect(0, hy, W, H - hy)
    // 젖은 바닥 결 — 가로 물결 줄
    ctx.strokeStyle = `rgba(150, 170, 220, ${0.05 + l * 0.15})`
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 0; i < 9; i++) {
      const t = i / 9
      const y = hy + (H - hy) * t * t + 4
      const x0 = ((this.time * (20 + i * 6)) % 80) - 80
      for (let x = x0; x < W; x += 80 + i * 12) { ctx.moveTo(x, y); ctx.lineTo(x + 26 + i * 4, y) }
    }
    ctx.stroke()
    // 웅덩이 — 하늘빛 반사
    for (const p of this.puddles) {
      ctx.fillStyle = `rgba(${70 + l * 150}, ${85 + l * 150}, ${130 + l * 125}, ${0.18 + l * 0.35})`
      ctx.beginPath()
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 양쪽 발판 — 충전 중인 쪽은 붉게 경고
  private drawTargets() {
    const { ctx, W } = this
    const fy = this.feetY()
    for (const s of ['left', 'right'] as const) {
      const x = this.laneX(s) * W
      const on = this.charge === s ? this.chargeK : 0
      ctx.strokeStyle = on > 0.02 ? `rgba(255, ${120 - on * 60}, 90, ${0.35 + on * 0.6})` : 'rgba(170, 185, 230, 0.16)'
      ctx.lineWidth = on > 0.02 ? 2 : 1
      ctx.setLineDash(on > 0.02 ? [] : [5, 6])
      ctx.beginPath()
      ctx.ellipse(x, fy, W * 0.13, W * 0.022, 0, 0, Math.PI * 2)
      ctx.stroke()
      if (on > 0.02) {
        ctx.fillStyle = `rgba(255, 80, 80, ${on * 0.14})`
        ctx.fill()
      }
    }
    ctx.setLineDash([])
  }

  private drawRain(i: number, v: number) {
    const L = this.rain[i]
    if (!L) return
    const { ctx } = this
    const slant = 0.16 * (1 - this.tension * 0.6)
    // 긴장 구간에는 빗줄기가 짧아진다(느려 보이게), 번쩍이면 빗줄기가 밝게 보인다
    const len = L.len * (0.35 + this.rainRate * 0.65)
    ctx.strokeStyle = `rgba(185, 200, 240, ${Math.min(0.9, L.alpha * (1 + v * 1.8))})`
    ctx.lineWidth = L.width
    ctx.lineCap = 'round'
    ctx.beginPath()
    for (let k = 0; k < L.n; k++) {
      const x = L.x[k], y = L.y[k]
      ctx.moveTo(x, y)
      ctx.lineTo(x - len * slant, y - len)
    }
    ctx.stroke()
  }

  private drawSplashes() {
    const { ctx } = this
    ctx.strokeStyle = 'rgba(190, 205, 245, 0.45)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const s of this.splashes) {
      const k = s.t / s.life
      const r = s.r * (0.4 + k)
      ctx.moveTo(s.x + r, s.y)
      ctx.ellipse(s.x, s.y, r, r * 0.28, 0, 0, Math.PI, true)
      // 튀어 오른 물방울 두 개
      const h = Math.sin(k * Math.PI) * s.r * 1.6
      ctx.moveTo(s.x - r * 0.6, s.y - h)
      ctx.lineTo(s.x - r * 0.6, s.y - h - 1.5)
      ctx.moveTo(s.x + r * 0.5, s.y - h * 0.8)
      ctx.lineTo(s.x + r * 0.5, s.y - h * 0.8 - 1.5)
    }
    ctx.stroke()
  }

  private drawAvatar(v: number) {
    const { ctx, img } = this
    if (!img) return
    const s = this.avatarScale()
    const w = img.width * s
    const h = img.height * s
    const feetRow = AVATAR_FEET_ROW   // 그림에서 발이 닿는 줄
    const x = Math.round(this.ax * this.W - w / 2)
    const fy = this.feetY()
    const y = Math.round(fy - (feetRow + 1) * s)
    const lightX = this.bolt && this.bolt.side !== this.pos ? this.bolt.x : null

    // 돌진 잔상
    if (this.dashT < 1) {
      for (let g = 1; g <= 3; g++) {
        const back = this.fromX + (this.ax - this.fromX) * (1 - g * 0.22)
        ctx.globalAlpha = 0.16 / g
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(img, Math.round(back * this.W - w / 2), y, w, h)
      }
      ctx.globalAlpha = 1
    }

    // 바닥 그림자 · 역광이면 빛 반대쪽으로 길게
    ctx.fillStyle = 'rgba(0,0,0,0.45)'
    ctx.beginPath()
    ctx.ellipse(x + w / 2, fy, w * 0.36, w * 0.07, 0, 0, Math.PI * 2)
    ctx.fill()
    if (lightX !== null && this.silK > 0.02 && this.silhouette) {
      const dir = lightX < x + w / 2 ? 1 : -1
      ctx.save()
      ctx.globalAlpha = this.silK * 0.55
      ctx.translate(x + w / 2, fy)
      ctx.transform(1, 0, -dir * 1.6, -0.32, 0, 0)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(this.silhouette, -w / 2, -(feetRow + 1) * s, w, h)
      ctx.restore()
    }

    // 젖은 바닥 반사 — 뒤집어서 납작하게, 물결 줄로 끊는다
    ctx.save()
    ctx.globalAlpha = 0.2 + v * 0.15
    ctx.translate(0, fy * 2)
    ctx.scale(1, -1)
    ctx.imageSmoothingEnabled = false
    const reflSrc = this.outcome === 'hit' && this.charred ? this.charred : this.silK > 0.3 && this.silhouette ? this.silhouette : img
    ctx.drawImage(reflSrc, x, y + h * 0.05, w, h)
    ctx.restore()
    ctx.fillStyle = 'rgba(8, 10, 16, 0.5)'
    for (let r = 0; r < 6; r++) {
      const ry = fy + 4 + r * 7 + ((this.time * 14) % 7)
      ctx.fillRect(x - 4, ry, w + 8, 2)
    }

    // 본체 — 보통 · 역광 실루엣(+ 빛 쪽 테두리) · 맞음(그을림, 번쩍일 때 하얗게 감전)
    ctx.imageSmoothingEnabled = false
    const bob = this.outcome === 'hit' || this.tension > 0.5 ? 0 : Math.round(Math.sin(this.time * 2.4) * 0.6) * s * 0.5
    // 오라 · 등 장식 — 맞으면 꺼지고, 역광 실루엣일 땐 옅어진다
    const fxAlpha = this.outcome === 'hit' ? 0 : 1 - this.silK * 0.75
    if (fxAlpha > 0.01) this.updateFx()
    this.drawFx('back', x, y + bob, s, fxAlpha)
    if (this.outcome === 'hit' && this.charred) {
      ctx.drawImage(this.charred, x, y, w, h)
      if (v > 0.05 && this.rim) {
        ctx.globalAlpha = clamp01(v)
        ctx.drawImage(this.rim, x, y, w, h)
        ctx.globalAlpha = 1
      }
    } else {
      const sil = this.silK
      if (sil > 0.02 && this.silhouette && this.rim && lightX !== null) {
        const dir = lightX < x + w / 2 ? -1 : 1
        ctx.globalAlpha = clamp01(sil * 1.2)
        ctx.drawImage(this.rim, x + dir * s, y + bob, w, h)   // 빛 쪽으로 한 픽셀 밀린 테두리
        ctx.globalAlpha = 1 - sil
        ctx.drawImage(img, x, y + bob, w, h)
        ctx.globalAlpha = sil
        ctx.drawImage(this.silhouette, x, y + bob, w, h)
        ctx.globalAlpha = 1
      } else {
        ctx.drawImage(img, x, y + bob, w, h)
      }
    }
    this.drawFx('front', x, y + bob, s, fxAlpha)
  }

  private strokeBolt(pts: Float32Array, intensity: number, scale: number, reveal = 1) {
    const { ctx } = this
    const n = Math.max(2, Math.floor((pts.length / 2) * reveal))
    const path = () => {
      ctx.beginPath()
      ctx.moveTo(pts[0], pts[1])
      for (let i = 1; i < n; i++) ctx.lineTo(pts[i * 2], pts[i * 2 + 1])
    }
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const passes: [number, string][] = [
      [16 * scale, `rgba(90, 120, 255, ${0.12 * intensity})`],
      [7 * scale, `rgba(170, 195, 255, ${0.32 * intensity})`],
      [2.4 * scale, `rgba(255, 255, 255, ${Math.min(1, 1.1 * intensity)})`],
    ]
    for (const [w, c] of passes) {
      path()
      ctx.lineWidth = w
      ctx.strokeStyle = c
      ctx.stroke()
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  private drawStrike() {
    const b = this.bolt!
    const leader = b.age < LEADER_S
    const reveal = leader ? clamp01(b.age / LEADER_S) : 1
    const I = leader ? 0.55 : clamp01(Math.max(this.boltV, this.afterglow * 0.5))
    if (I < 0.01) return
    this.strokeBolt(b.main, I, 1, reveal)
    for (const br of b.branches) this.strokeBolt(br, I * 0.6, 0.55, reveal)
    if (!leader) {
      // 땅에 꽂힌 자리 — 빛 웅덩이 + 젖은 바닥에 비친 번개
      this.glow(b.x, b.groundY, this.W * 0.22, `rgba(255, 245, 210, ${I * 0.6})`)
      const { ctx } = this
      ctx.save()
      ctx.translate(0, b.groundY * 2)
      ctx.scale(1, -1)
      ctx.globalAlpha = 0.35
      this.strokeBolt(b.main, I * 0.5, 0.8)
      ctx.restore()
      ctx.globalAlpha = 1
    }
  }

  private drawParticles() {
    const { ctx } = this
    for (const p of this.puffs) {
      const k = p.t / p.life
      ctx.fillStyle = `rgba(120, 120, 130, ${0.35 * (1 - k)})`
      ctx.beginPath()
      ctx.arc(p.x + p.dx * k * 3, p.y - k * 60, p.r * (0.6 + k * 1.4), 0, Math.PI * 2)
      ctx.fill()
    }
    if (this.sparks.length) {
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = 'rgba(255, 236, 160, 0.9)'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (const s of this.sparks) {
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02)
      }
      ctx.stroke()
      ctx.globalCompositeOperation = 'source-over'
    }
  }
}
