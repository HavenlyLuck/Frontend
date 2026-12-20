/*
 * 컨텐츠 목록 "번개 피하기" 카드 장면 — Canvas 2D 픽셀 아트. 보랏빛 폭풍 밤에 금빛 번개가 2초쯤마다 땅에 내리친다.
 * 구름 · 디더링 · 번개 줄기는 구름 낚시(fishing/fishingEngine.ts)와 같은 함수를 쓴다. 아트 1픽셀 = 화면 2px.
 *
 * 뒤에서 앞으로: 하늘 → 먼 구름 → 먼 비 → 젖은 바닥(번개 반사) → 번개 → 앞 구름(번개가 구름 속에서 나온다) → 가까운 비 → 불꽃
 * 화면에 안 보이거나 탭이 숨겨지면 멈춘다. reducedMotion이면 번개가 친 순간 한 장면만 그려 둔다.
 */

import { LEADER_S, displace, pulseValue, strikePulses, type Pulse } from '@/lib/stormFx'
import { dither, drawPixelBolt, fbm, paintPixels } from './fishing/fishingEngine'

const PX = 2
const SKY = ['#12131C', '#1A1A2C', '#25233F', '#353056']
const FAR_CLOUD = ['#1D1C30', '#29263F', '#373353']
const NEAR_CLOUD = ['#2A2842', '#3C385C', '#544E7C', '#746CA0']
const GROUND = ['#14141F', '#1B1B2A', '#252438']
const GOLD: [number, number, number] = [255, 205, 96]
const RAIN = ['#4A4772', '#8A86B8']

const rand = (a: number, b: number) => a + Math.random() * (b - a)

interface Strike { main: Float32Array; branches: Float32Array[]; x: number; age: number; pulses: Pulse[]; hit: boolean }
interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number }

export class StormCardEngine {
  private ctx: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private k = 1
  private AW = 0
  private AH = 0
  private ground = 0      // 땅 윗면
  private sky: HTMLCanvasElement | null = null
  private floor: HTMLCanvasElement | null = null
  private clouds: HTMLCanvasElement[] = []
  private off = [0, 0]
  private drops: { x: number; y: number; near: boolean }[] = []
  private strike: Strike | null = null
  private sparks: Spark[] = []
  private next = 0.7
  private lastX = 0
  private raf = 0
  private last = 0
  private running = false
  private visible = true
  private ro: ResizeObserver
  private io: IntersectionObserver

  constructor(private canvas: HTMLCanvasElement, private reduced: boolean) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('canvas 2d not supported')
    this.ctx = ctx
    this.resize()
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(canvas)
    this.io = new IntersectionObserver(entries => {
      this.visible = entries[0]?.isIntersecting ?? true
      if (this.visible) this.kick()
    })
    this.io.observe(canvas)
    document.addEventListener('visibilitychange', this.kick)
  }

  start() { if (!this.reduced) { this.running = true; this.kick() } }

  destroy() {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.io.disconnect()
    document.removeEventListener('visibilitychange', this.kick)
  }

  private kick = () => {
    if (!this.running || !this.visible || document.hidden) return
    cancelAnimationFrame(this.raf)
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  private frame = (now: number) => {
    if (!this.running || !this.visible || document.hidden) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.update(dt)
    this.draw()
    this.raf = requestAnimationFrame(this.frame)
  }

  private resize() {
    const rect = this.canvas.getBoundingClientRect()
    const W = Math.max(1, Math.round(rect.width)), H = Math.max(1, Math.round(rect.height))
    const k = Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)))
    if (W === this.W && H === this.H && k === this.k) return
    this.W = W; this.H = H; this.k = k
    const AW = this.AW = Math.ceil(W / PX), AH = this.AH = Math.ceil(H / PX)
    this.canvas.width = W * k
    this.canvas.height = H * k
    this.ground = Math.round(AH * 0.84)

    const TW = AW * 2   // 흐르는 구름 띠 폭 — 이어 붙여 돈다
    this.sky = paintPixels(AW, AH, (x, y) => SKY[dither(x, y, (y / this.ground) * 0.95, 4)])
    this.floor = paintPixels(AW, AH - this.ground, (x, y) => (y === 0 ? '#3A3658' : GROUND[dither(x, y, 0.75 - y / (AH - this.ground) * 0.7 + (fbm(x, y * 4, TW, 18, 5, 2) - 0.5) * 0.7, 3)]))
    const layer = (h: number, amp: number, cell: number, seed: number, cols: string[]) => paintPixels(TW, h, (x, y) => {
      // 아랫면이 둥글게 처진 먹구름 — 아래로 갈수록 밝게(번개 빛을 받는 쪽)
      const edge = h - 2 - amp * (1 - Math.min(1, fbm(x, 3, TW, cell, seed, 3, true) * 1.5))   // 둥근 혹이 아래로, 골은 위로
      if (y > edge) return null
      const v = 0.95 - (edge - y) / (h * 0.75) + (fbm(x, y * 2, TW, 13, seed + 3, 3) - 0.5) * 0.8
      return cols[dither(x, y, v, cols.length)]
    })
    this.clouds = [layer(Math.round(AH * 0.46), AH * 0.26, 34, 13, FAR_CLOUD), layer(Math.round(AH * 0.31), AH * 0.2, 26, 29, NEAR_CLOUD)]
    this.drops = Array.from({ length: Math.round((AW * AH) / 130) }, (_, i) => ({ x: rand(0, AW + 30), y: rand(0, AH), near: i % 3 === 0 }))
    this.strike = null
    if (this.reduced) { this.launch(AW * 0.56); this.strike!.age = LEADER_S + 0.01 }
    this.draw()
  }

  private launch(x: number) {
    const top = this.AH * 0.16
    const main = displace(x + rand(-14, 14), top, x, this.ground + 1, this.AH * 0.34, 5)
    const n = main.length / 2
    const branches = Array.from({ length: 3 }, (_, i) => {
      const at = Math.floor(n * (0.25 + i * 0.18 + Math.random() * 0.08))
      const bx = main[at * 2], by = main[at * 2 + 1], dir = i % 2 ? 1 : -1
      return displace(bx, by, bx + dir * rand(9, 20), by + rand(8, 17), 8, 4)
    })
    this.strike = { main, branches, x, age: 0, pulses: strikePulses(), hit: false }
    this.lastX = x
  }

  private update(dt: number) {
    const { AW, AH } = this
    this.off[0] = (this.off[0] + 1.2 * dt) % (AW * 2)
    this.off[1] = (this.off[1] + 2.6 * dt) % (AW * 2)
    for (const d of this.drops) {
      const v = d.near ? 150 : 95
      d.y += v * dt
      d.x -= v * dt * 0.3
      if (d.y > (d.near ? AH + 5 : this.ground)) { d.y = rand(-12, 0); d.x = rand(0, AW + 30) }
    }
    const s = this.strike
    if (s) {
      s.age += dt
      if (!s.hit && s.age >= LEADER_S) {
        s.hit = true
        for (let i = 0; i < 16; i++) this.sparks.push({ x: s.x, y: this.ground, vx: rand(-34, 34), vy: rand(-48, -12), t: 0, life: rand(0.3, 0.75) })
      }
      if (s.age > 1.2) this.strike = null
    } else if ((this.next -= dt) <= 0) {
      // 방금 친 자리 근처에는 다시 치지 않는다
      let x = 0
      do x = rand(AW * 0.14, AW * 0.86); while (Math.abs(x - this.lastX) < AW * 0.18)
      this.launch(x)
      this.next = rand(0.4, 1.2)
    }
    for (const p of this.sparks) { p.t += dt; p.x += p.vx * dt; p.y = Math.min(this.ground, p.y + p.vy * dt); p.vy += 130 * dt }
    this.sparks = this.sparks.filter(p => p.t < p.life)
  }

  private light(x: number, y: number, rx: number, ry: number, a: number) {
    const { ctx } = this
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    ctx.translate(x, y)
    ctx.scale(1, ry / rx)
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx)
    g.addColorStop(0, `rgba(${GOLD.join(', ')}, ${a})`)
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = g
    ctx.fillRect(-rx, -rx, rx * 2, rx * 2)
    ctx.restore()
  }

  private strip(i: number, y: number) {
    const c = this.clouds[i], o = Math.floor(this.off[i])
    this.ctx.drawImage(c, -o, y)
    this.ctx.drawImage(c, c.width - o, y)
  }

  private rain(near: boolean) {
    const { ctx } = this
    ctx.fillStyle = RAIN[near ? 1 : 0]
    ctx.globalAlpha = near ? 0.55 : 0.8
    for (const d of this.drops) {
      if (d.near !== near) continue
      const x = Math.floor(d.x), y = Math.floor(d.y)
      for (let j = 0; j < (near ? 5 : 3); j++) ctx.fillRect(x + Math.floor(j * 0.3), y - j, 1, 1)
    }
    ctx.globalAlpha = 1
  }

  private draw() {
    const { ctx, AW, AH, ground } = this
    if (!this.sky || !this.floor) return
    ctx.setTransform(PX * this.k, 0, 0, PX * this.k, 0, 0)
    ctx.imageSmoothingEnabled = false
    const s = this.strike
    const leader = !!s && s.age < LEADER_S
    const v = !s ? 0 : leader ? 0.5 : Math.min(1, pulseValue(s.pulses, s.age) + Math.exp(-(s.age - LEADER_S) / 0.22) * 0.25)
    const lit = leader ? 0 : v   // 땅에 닿은 뒤에만 둘레가 밝아진다

    ctx.drawImage(this.sky, 0, 0)
    this.strip(0, 0)
    if (s && lit > 0.01) this.light(s.x, AH * 0.3, AW * 0.42, AH * 0.5, lit * 0.3)
    this.rain(false)
    ctx.drawImage(this.floor, 0, ground)
    if (s && lit > 0.01) {
      this.light(s.x, ground + 2, 34, 9, lit * 0.75)
      // 젖은 바닥에 비친 빛 — 가로로 끊긴 픽셀 줄
      ctx.globalCompositeOperation = 'lighter'
      for (let y = 2; y < AH - ground; y += 2) {
        const w = Math.max(2, 9 - y * 0.5)
        ctx.fillStyle = `rgba(${GOLD.join(', ')}, ${lit * 0.5 * (1 - y / (AH - ground))})`
        ctx.fillRect(Math.round(s.x - w / 2 + ((y * 7) % 5) - 2), ground + y, Math.round(w), 1)
      }
      ctx.globalCompositeOperation = 'source-over'
    }
    if (s && v > 0.01) {
      const reveal = leader ? s.age / LEADER_S : 1
      drawPixelBolt(ctx, s.main, v, GOLD, 1, reveal)
      if (!leader) for (const b of s.branches) drawPixelBolt(ctx, b, v * 0.55, GOLD, 1)
    }
    this.strip(1, 0)
    if (s && lit > 0.01) this.light(s.x, AH * 0.2, AW * 0.22, AH * 0.2, lit * 0.45)   // 번개가 나온 구름이 속에서 밝아진다
    this.rain(true)
    for (const p of this.sparks) {
      ctx.fillStyle = `rgba(${GOLD.join(', ')}, ${1 - p.t / p.life})`
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1)
    }
  }
}
