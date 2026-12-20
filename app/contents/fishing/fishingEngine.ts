/*
 * 구름 낚시 장면 — Canvas 2D, 전부 픽셀 아트. "폭풍 치는 밤"의 구름 바다에서 낚시를 한다.
 * React 상태와 따로 자기 requestAnimationFrame으로 돌고, 화면(page.tsx)은 순서만 정한다.
 *
 * 픽셀 그리드 하나: 아트 1픽셀 = 화면 4px(폭 600 미만은 3px). 캔버스 변환을 정수 배율로 두고 모든 픽셀을 정수 좌표에
 * 찍으므로 구름 · 캐릭터 · 낚싯대 · 줄 · 물고기의 픽셀 크기가 저절로 같아진다 (imageSmoothingEnabled = false).
 * 부드러운 그라데이션은 빛 효과(번개 글로우 · 구름 속 빛 · 빛줄기 · 섬광 · 비네트)에만 쓴다.
 *
 * 뒤에서 앞으로:
 *   하늘(디더링) · 별 → 먼 번개 빛 → 하늘 구름 2겹 → 먼 비 → 구름 바다 뒤 → 등급 빛 → 구름 바다 가운데 → 물고기 그림자
 *   → 물결 · 찌 → 구름섬 · 캐릭터 · 낚싯대 · 줄 → 가운데 비 → 구름 바다 앞 → 빛줄기 · 잡은 물고기 · 번개 → 가까운 비 → 섬광 · 비네트
 *
 * 캐릭터: 아바타 정면 포즈 그대로, 손 슬롯 아이템은 화면(page.tsx)이 빼고 넘긴다. 낚싯대 손잡이는 오른쪽 손 픽셀에 고정하고,
 * 왼팔만 이 화면에서 덧그려 왼손이 손잡이 끝을 받친다. 낚싯대를 그린 뒤 두 손을 다시 찍어 쥔 것처럼 보이게 한다.
 * 성능(모바일 60fps): 하늘 · 구름 · 섬은 크기가 바뀔 때만 미리 그린다. shadowBlur · filter는 쓰지 않는다. 안 보이면 멈춘다.
 * reducedMotion이면 섬광 · 흔들림을 끈다.
 */

import { AVATAR_FEET_ROW, AVATAR_H, AVATAR_TOP_PAD, AVATAR_W } from '@/lib/avatar/compose'
import { drawAura, type AuraAnchor, type AuraId } from '@/lib/avatar/auras'
import { drawBack, type BackId } from '@/lib/avatar/backs'

import { LEADER_S, displace, pulseValue, strikePulses, type Pulse } from '@/lib/stormFx'
import { TIER_STYLE, type FishingTier } from '@/lib/fishing'
import type { LoadedSprite } from '@/lib/fishingSprites'
import { PAL } from '@/lib/fishingPalette'
import { hash01 } from '@/lib/lightningDraw/scene'

// 오라·등 장식은 캐릭터 둘레 60×60칸 캔버스에 그린다 (발바닥 47행 — 예전 캐릭터 방과 같은 자리)
const FX = 60
const FX_AVATAR_X = Math.round((FX - AVATAR_W) / 2)
const FX_AVATAR_Y = 47 - AVATAR_FEET_ROW
const FX_ANCHOR: AuraAnchor = { cx: FX / 2, headY: FX_AVATAR_Y + AVATAR_TOP_PAD + 11, feetY: FX_AVATAR_Y + AVATAR_FEET_ROW }

// 아바타 기준 좌표 (compose.ts 기본 그림 38×43): 오른쪽 손(화면 오른쪽) · 왼쪽 손(화면 왼쪽)
const GRIP = { x: 25, y: 33 }          // 낚싯대를 쥐는 손
const BUTT = { x: 19.5, y: 38.5 }      // 손잡이 끝 — 덧그린 왼손 바로 아래로 살짝 나온다
const ROD_ANGLE = -0.70                // 앞쪽 위로 약 40°

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const rgb = (tier: FishingTier) => TIER_STYLE[tier].glow.split(',').map(Number) as [number, number, number]
// 드러나기 전(기다림 · 릴 감기)에는 모든 등급이 같은 중립 빛 — 등급 색은 번개가 칠 때 처음 보인다
const NEUTRAL_RGB: [number, number, number] = [255, 226, 160]
const WAVE_GROW = 0.42   // A 마지막 번개 섬광: 가운데에서 화면 끝까지 퍼지는 시간(초)
const WAVE_FADE = 0.5    // 꽉 찬 뒤 사라지는 시간(초)

/*
 * 단계별 승급 번개 — 릴 감기가 끝나면: 살짝 어두워짐 → 아래 등급부터 번개(흰 → 파랑 → 보라 → 황금) → 정적(히트스톱)
 * → 결과 등급 색의 마지막 번개가 찌를 때리고 물고기가 튀어 오른다. 번개는 언제나 실제 등급까지만 친다 (위로 갔다 내려오는 페이크 없음).
 * 어두워지기 ~ 물고기 등장: C 약 1.0초 · B 1.8 · A 2.4 · S 3.1 · SS 3.9
 * 강한 섬광은 번개 사이 간격(0.4초 이상) 덕분에 초당 3회를 넘지 않는다. 번개 하나는 한 번만 번쩍한다 (다시 번쩍 없음).
 */
const LADDER: FishingTier[] = ['C', 'B', 'A', 'A+', 'S', 'SS']
const STORM_DIM_S = 0.3                                  // 처음 어두워지는 시간
const STORM_GAPS = [0.62, 0.5, 0.42, 0.36, 0.32]                // 중간 번개 뒤 다음까지 — 점점 빨라진다
const HUSH_S: Record<FishingTier, number> = { C: 0.35, B: 0.4, A: 0.4, 'A+': 0.45, S: 0.5, SS: 0.7 }   // 마지막 번개 직전 정적
const LEAP_S: Record<FishingTier, number> = { C: 0.35, B: 0.4, A: 0.45, 'A+': 0.5, S: 0.6, SS: 0.8 }     // 물고기가 튀어 올라 자리 잡기까지
const FINAL_FLASH: Record<FishingTier, number> = { C: 0.32, B: 0.4, A: 0.46, 'A+': 0.5, S: 0.56, SS: 0.66 }
const FINAL_SHAKE: Record<FishingTier, number> = { C: 2, B: 3, A: 4, 'A+': 4, S: 5, SS: 6 }
const NEUTRAL_BEND = 0.22                                // 릴 감는 동안 낚싯대 휨 — 등급과 상관없이 같다

export type StormEvent =
  | { type: 'dim' }
  | { type: 'bolt'; tier: FishingTier; step: number }    // 중간 번개 (step 0부터)
  | { type: 'hush' }
  | { type: 'final'; tier: FishingTier }
const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] as const

// 4×4 바이어 디더 — 두 색 사이를 점무늬로 섞는다
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
export const dither = (x: number, y: number, v: number, n: number) => {
  const t = (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16
  return Math.max(0, Math.min(n - 1, Math.floor(clamp01(v) * (n - 1) + t)))
}

// 가로로 주기가 있는 값 노이즈 — 구름 띠를 이어 붙여도 이음매가 없다
function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function noise(x: number, y: number, period: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
  const w = (i: number) => ((i % period) + period) % period
  const a = hash(w(xi), yi, seed), b = hash(w(xi + 1), yi, seed), c = hash(w(xi), yi + 1, seed), d = hash(w(xi + 1), yi + 1, seed)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}
// 겹 노이즈. puffy면 |2n-1| — 위로 둥근 혹 · 혹 사이는 날카로운 골 (뭉게구름 윗면)
export function fbm(x: number, y: number, tw: number, cell: number, seed: number, oct = 4, puffy = false) {
  let sum = 0, amp = 1, norm = 0, p = Math.max(1, Math.round(tw / cell))
  for (let o = 0; o < oct; o++) {
    let n = noise((x * p) / tw, (y * p) / tw, p, seed + o * 17)
    if (puffy) n = Math.abs(2 * n - 1)
    sum += n * amp; norm += amp; amp *= 0.5; p *= 2
  }
  return sum / norm
}

// 칸마다 색을 정해 아트 해상도 그대로 그린 캔버스 (null이면 투명)
export function paintPixels(w: number, h: number, fn: (x: number, y: number) => string | null) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, w); c.height = Math.max(1, h)
  const x = c.getContext('2d')!
  const img = x.createImageData(c.width, c.height)
  const cache = new Map<string, readonly [number, number, number]>()
  for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) {
    const col = fn(xx, y)
    if (!col) continue
    let v = cache.get(col)
    if (!v) { v = hex(col); cache.set(col, v) }
    const i = (y * c.width + xx) * 4
    img.data[i] = v[0]; img.data[i + 1] = v[1]; img.data[i + 2] = v[2]; img.data[i + 3] = 255
  }
  x.putImageData(img, 0, 0)
  return c
}

// 픽셀 번개 줄기 — 흰 심 + 색 테두리 + 옅은 빛 번짐. reveal만큼만 위에서부터 그린다
export function drawPixelBolt(ctx: CanvasRenderingContext2D, pts: Float32Array, intensity: number, color: [number, number, number], w: number, reveal = 1) {
  const n = Math.max(2, Math.floor((pts.length / 2) * reveal))
  // 빛 번짐 (빛 효과)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(pts[0], pts[1])
  for (let i = 1; i < n; i++) ctx.lineTo(pts[i * 2], pts[i * 2 + 1])
  ctx.lineWidth = 5 * w
  ctx.strokeStyle = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${0.16 * intensity})`
  ctx.stroke()
  // 픽셀 몸통
  const core = `rgba(255, 255, 255, ${Math.min(1, intensity * 1.1)})`
  const edge = `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${Math.min(1, intensity)})`
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[i * 2], y0 = pts[i * 2 + 1], x1 = pts[i * 2 + 2], y1 = pts[i * 2 + 3]
    const m = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1
    for (let j = 0; j <= m; j++) {
      const x = Math.round(x0 + ((x1 - x0) * j) / m), y = Math.round(y0 + ((y1 - y0) * j) / m)
      ctx.fillStyle = edge
      ctx.fillRect(x - 1, y, w + 2, 1)
      ctx.fillStyle = core
      ctx.fillRect(x, y, w, 1)
    }
  }
  ctx.globalCompositeOperation = 'source-over'
}

type Phase = 'idle' | 'casting' | 'waiting' | 'reeling' | 'storm' | 'leaping' | 'landed'
interface Drop { x: number; y: number }
interface RainLayer { drops: Drop[]; len: number; speed: number; color: string; alpha: number }
interface Bolt { pts: Float32Array; branches: Float32Array[]; age: number; delay: number; pulses: Pulse[]; color: [number, number, number]; scale: number; flash: boolean; w: number; tx: number; ty: number }
interface Afterglow { x: number; y: number; c: [number, number, number]; v: number }
interface Ember { pts: Float32Array; t: number; life: number; c: [number, number, number] }
interface Mote { x: number; y: number; vx: number; vy: number; t: number; life: number; c: [number, number, number] }
interface Ripple { x: number; y: number; t: number; life: number; r: number; c: [number, number, number] }

// pixel: 아트 1픽셀 = 화면 몇 px (비우면 화면 폭에 맞춰 3 · 4). 컨텐츠 목록의 작은 카드는 2
export interface FishingOptions { reducedMotion?: boolean; pixel?: number }

export class FishingEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private W = 0                 // 화면(CSS) 크기
  private H = 0
  private S = 4                 // 아트 1픽셀 = 화면 S px
  private k = 1                 // 고해상도 화면 배율 (정수)
  private AW = 0                // 아트 크기 (픽셀 단위)
  private AH = 0
  private raf = 0
  private running = false
  private visible = true
  private last = 0
  private time = 0
  private reduced: boolean
  private pixel?: number
  private ro: ResizeObserver | null = null
  private io: IntersectionObserver | null = null

  // 미리 그린 그림 (아트 해상도 그대로)
  private sky: HTMLCanvasElement | null = null
  private skyClouds: HTMLCanvasElement[] = []
  private sea: HTMLCanvasElement[] = []
  private island: HTMLCanvasElement | null = null
  private stars: { x: number; y: number; p: number }[] = []
  private skyOff = [0, 0]
  private seaBase = [0, 0, 0]
  private seaTops = [0, 0, 0]
  private seaOff = [0, 0, 0]
  private rain: RainLayer[] = []

  // 캐릭터 — 몸(왼팔 뺀 아바타) · 덧그린 왼팔 · 쥔 손
  private body: HTMLCanvasElement | null = null
  private arm: HTMLCanvasElement | null = null
  private grip: HTMLCanvasElement | null = null
  private aura: AuraId | null = null
  private back: BackId | null = null
  private fx: { auraBack: HTMLCanvasElement; auraFront: HTMLCanvasElement; backBack: HTMLCanvasElement; backFront: HTMLCanvasElement } | null = null
  private fxAt = -1
  private auraK = 0.35                     // 오라 세기 — 평소엔 약하게, 입질 · 결과 때 강하게

  private sprites: Partial<Record<FishingTier, LoadedSprite>> = {}

  // 진행
  private phase: Phase = 'idle'
  private phaseT = 0
  private phaseDur = 1
  private resolvePhase: (() => void) | null = null
  private tier: FishingTier = 'C'
  private glowTier: FishingTier = 'C'
  private glowFrom: FishingTier = 'C'
  private glowMix = 1
  private hidden = false                  // 기다리는 동안은 등급을 감춘다 (중립 빛)
  private revealV = 0                     // 등급 섬광 세기 (1 → 0으로 사라짐)
  private waveT = -1                      // A 섬광 — 화면 가운데에서 퍼지는 빛의 경과 시간(초). -1이면 없음
  private revealC: [number, number, number] = NEUTRAL_RGB
  private revealPow = 0                   // 이번 섬광의 화면 전체 밝기
  private stormTL: { t: number; events: { t: number; fn: () => void }[] } | null = null
  private dimK = 0                        // 장면을 어둡게 덮는 정도 (0 … 1)
  private dimTarget = 0
  private afterglows: Afterglow[] = []    // 앞에서 친 번개 색 잔광 — 몇 단계까지 올라왔는지 구름에 남는다
  private embers: Ember[] = []            // 짧은 스파크 (마지막 번개 · SS 잔불)
  private fillK = 0                       // 움직임 줄이기: 등급 색이 아래에서 부드럽게 차오르는 정도
  private fillC: [number, number, number] = [...NEUTRAL_RGB]
  private fillTarget: [number, number, number] = NEUTRAL_RGB
  private outlines: Partial<Record<FishingTier, HTMLCanvasElement>> = {}   // 물고기 테두리 빛 (등급 색 실루엣)
  private edges: { img: HTMLImageElement; pts: number[][] } | null = null  // SS 장면마다 몸 가장자리 픽셀 (정전기가 붙는 자리)
  private onStorm: ((e: StormEvent) => void) | null = null
  private glow = 0
  private glowTarget = 0
  private nibbles: number[] = []           // 입질 시각 (waiting 진행률 0~1)
  private nibble = 0                       // 지금 입질 세기 (0~1)
  private bobberX = 0
  private bobberY = 0
  private reelK = 0
  private fishX = 0
  private fishY = 0
  private fishK = 0
  private landX = 0
  private landY = 0
  private rays = 0
  private shake = 0
  private flashV = 0
  private bolts: Bolt[] = []
  private motes: Mote[] = []
  private ripples: Ripple[] = []
  private nextRipple = 0
  private far: { x: number; y: number; age: number; pulses: Pulse[]; pts: Float32Array | null } | null = null
  private nextFar = 4
  private skyTint = 0

  private onThunder: ((near: number) => void) | null = null

  constructor(canvas: HTMLCanvasElement, opts: FishingOptions = {}) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('canvas 2d not supported')
    this.ctx = ctx
    this.reduced = !!opts.reducedMotion
    this.pixel = opts.pixel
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

  // ── 바깥에서 부르는 것 (page.tsx) ──

  start() { this.running = true; this.kick() }

  destroy() {
    this.running = false
    cancelAnimationFrame(this.raf)
    this.ro?.disconnect()
    this.io?.disconnect()
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.resolvePhase?.()
  }

  setThunderHandler(fn: (near: number) => void) { this.onThunder = fn }
  setStormHandler(fn: (e: StormEvent) => void) { this.onStorm = fn }
  setSprites(s: Partial<Record<FishingTier, LoadedSprite>>) { this.sprites = s; this.outlines = {} }

  // 아바타 그림(손 아이템을 뺀 것) — 원래 픽셀 크기로 되돌린 뒤 왼팔을 낚시 자세로 덧그린다
  setAvatar(src: string) {
    const raw = new Image()
    raw.onload = () => {
      const mk = () => { const c = document.createElement('canvas'); c.width = AVATAR_W; c.height = AVATAR_H; return c }
      const body = mk(), bx = body.getContext('2d')!
      bx.imageSmoothingEnabled = false
      bx.drawImage(raw, 0, 0, AVATAR_W, AVATAR_H)
      const img = bx.getImageData(0, 0, AVATAR_W, AVATAR_H)
      const d = img.data
      const at = (x: number, y: number) => { const i = (y * AVATAR_W + x) * 4; return [d[i], d[i + 1], d[i + 2], d[i + 3]] }
      const put = (x: number, y: number, c: number[]) => { const i = (y * AVATAR_W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] }
      // 피부 · 그늘 · 외곽선은 아바타 자기 색 (피부색 · 긴소매 옷도 그대로 따라간다)
      const skin = at(12, 33), shade = at(13, 31), line = at(11, 33)
      const ok = skin[3] > 0 && line[3] > 0
      // 쥔 손 — 낚싯대 위에 다시 찍을 오른손 조각
      const grip = mk(), gx = grip.getContext('2d')!
      const gi = gx.createImageData(AVATAR_W, AVATAR_H)
      for (let y = 30; y <= 35; y++) for (let x = 23; x <= 27; x++) { const c = at(x, y); if (c[3]) { const i = (y * AVATAR_W + x) * 4; gi.data.set(c, i) } }
      gx.putImageData(gi, 0, 0)
      const arm = mk()
      if (ok) {
        // 원래 왼팔(옆으로 내린 손)을 지우고 옷 가장자리에 외곽선
        for (let y = 31; y <= 34; y++) { put(11, y, [0, 0, 0, 0]); put(12, y, [0, 0, 0, 0]); put(13, y, line) }
        // 덧그린 왼팔 — 소매 끝에서 배 앞을 가로질러 손잡이 끝으로 (2픽셀 굵기). 셔츠와 닿는 위쪽은 셔츠 그늘색,
        // 아래쪽과 손 둘레만 진한 외곽선이라 끈처럼 보이지 않고 팔로 읽힌다
        const ax = arm.getContext('2d')!
        const ai = ax.createImageData(AVATAR_W, AVATAR_H)
        const set = (x: number, y: number, c: number[]) => { if (x < 0 || y < 0 || x >= AVATAR_W || y >= AVATAR_H) return; ai.data.set(c, (y * AVATAR_W + x) * 4) }
        const has = (x: number, y: number) => ai.data[(y * AVATAR_W + x) * 4 + 3] > 0
        const shirtShade = at(14, 31)[3] ? at(14, 31) : line
        const path: [number, number][] = [[13, 31], [14, 31], [15, 32], [16, 32], [17, 33], [18, 33], [19, 34]]
        for (const [x, y] of path) { set(x, y, skin); set(x, y + 1, shade) }
        for (const [x, y] of path) { if (!has(x, y - 1)) set(x, y - 1, shirtShade); if (!has(x, y + 2)) set(x, y + 2, line) }
        // 왼손 3×3 — 손잡이를 감싼다
        for (let y = 35; y <= 37; y++) for (let x = 19; x <= 21; x++) set(x, y, y === 37 || x === 21 ? shade : skin)
        for (let y = 34; y <= 38; y++) for (let x = 18; x <= 22; x++) if (!has(x, y)) set(x, y, line)
        ax.putImageData(ai, 0, 0)
      }
      bx.putImageData(img, 0, 0)
      this.body = body
      this.arm = arm
      this.grip = grip
      if (!this.running) { this.update(0); this.draw() }   // 멈춘 장면(움직임 줄이기 카드)에도 캐릭터가 보이고 찌가 제자리에 오게
    }
    raw.src = src
  }

  setAccessories(aura: AuraId | null, back: BackId | null) {
    this.aura = aura
    this.back = back
    this.fxAt = -1
    if ((aura || back) && !this.fx) {
      const mk = () => { const c = document.createElement('canvas'); c.width = FX; c.height = FX; return c }
      this.fx = { auraBack: mk(), auraFront: mk(), backBack: mk(), backFront: mk() }
    }
  }

  // 던지기 — 낚싯대를 뒤로 젖혔다 앞으로 휘두르고(0.4초), 찌가 날아가 구름에 떨어진다
  cast(ms = 600): Promise<void> {
    this.clearCatch()
    this.glow = 0
    this.glowTarget = 0
    return this.run('casting', ms)
  }

  // 기다림 — 찌 아래 구름 속에서 중립 빛이 새어 나오고, 끝이 툭툭 휘는 입질 (등급은 아직 감춘다)
  wait(ms: number): Promise<void> {
    this.hidden = true
    this.glowMix = 1
    this.glowTarget = 0.75
    const n = rand(0.4, 0.62)
    this.nibbles = [n - 0.16, n - 0.08, n, Math.min(0.95, n + 0.22)]
    return this.run('waiting', ms)
  }

  // 릴 감기 — 줄이 팽팽, 낚싯대가 휘고 몸이 뒤로 기운다. 등급을 감추려고 모든 등급이 같은 모습 · 같은 길이
  reel(ms: number): Promise<void> {
    this.glowTarget = 1
    return this.run('reeling', ms)
  }

  /*
   * 단계별 승급 번개 → 물고기 등장. 끝나면(물고기가 자리 잡으면) 풀린다.
   * ladder = false면 중간 번개 없이 마지막 번개 한 번만 (데모 토글 · 비교용)
   */
  storm(tier: FishingTier, ladder = true): Promise<void> {
    this.resolvePhase?.()
    this.tier = tier
    this.phase = 'storm'
    this.phaseT = 0
    this.afterglows = []
    const steps = ladder ? LADDER.slice(0, LADDER.indexOf(tier)) : []
    const ev: { t: number; fn: () => void }[] = []
    ev.push({ t: 0, fn: () => { this.dimTarget = this.reduced ? 0.25 : 0.38; this.onStorm?.({ type: 'dim' }) } })
    let t = STORM_DIM_S
    steps.forEach((st, i) => {
      ev.push({ t, fn: () => this.strike(st, i, false) })
      t += STORM_GAPS[i]
    })
    if (!steps.length) t = STORM_DIM_S
    ev.push({ t, fn: () => { this.dimTarget = this.reduced ? 0.4 : 0.88; this.bolts = []; this.revealV = 0; this.onStorm?.({ type: 'hush' }) } })
    t += HUSH_S[tier]
    ev.push({ t, fn: () => this.finalStrike(tier) })
    this.stormTL = { t: 0, events: ev }
    if (this.reduced) { this.fillK = 0; this.fillC = [...NEUTRAL_RGB]; this.fillTarget = NEUTRAL_RGB }
    return new Promise(resolve => { this.resolvePhase = resolve })
  }

  // 번개 한 줄기 — 하늘에서 찌로. step이 클수록 굵고 가지가 많고 밝다
  private strike(tier: FishingTier, step: number, final: boolean) {
    const { AW, AH } = this
    const c = rgb(tier)
    const tx = Math.round(this.bobberX), ty = Math.round(this.bobberY - 3)
    const off = final ? rand(-0.05, 0.05) : [-0.3, 0.26, -0.14, 0.34, -0.22][step] + rand(-0.04, 0.04)
    const sx = Math.max(AW * 0.06, Math.min(AW * 0.94, tx + off * AW))
    const lvl = final ? LADDER.indexOf(tier) : step
    this.hidden = false
    this.glowFrom = tier
    this.glowTier = tier
    this.glowMix = 1
    this.glowTarget = 1
    this.glow = Math.max(this.glow, 0.85)
    if (!this.reduced || final) {
      const pts = displace(sx, -3, tx, ty, AW * 0.1 * (final ? 1.3 : 1 + step * 0.12), 6)
      const branches: Float32Array[] = []
      const npts = pts.length / 2
      for (let b = 0, n = final ? 4 + lvl : 1 + step; b < n; b++) {
        const i = Math.floor(rand(npts * 0.12, npts * 0.75))
        const bx = pts[i * 2], by = pts[i * 2 + 1], dir = Math.random() < 0.5 ? -1 : 1
        const len = rand(0.1, final ? 0.3 : 0.22) * AH, ang = rand(0.35, 1)
        branches.push(displace(bx, by, bx + dir * Math.sin(ang) * len, by + Math.cos(ang) * len, len * 0.4, 4))
      }
      const w = final ? (lvl >= 3 ? 3 : 2) : step >= 2 ? 2 : 1
      this.bolts.push({ pts, branches, age: 0, delay: 0, pulses: [{ t: LEADER_S, a: 1 }], color: c, scale: final ? 1.2 : 0.7 + step * 0.12, flash: false, w, tx, ty })
    }
    if (this.reduced) {
      // 움직임 줄이기 — 섬광 · 흔들림 대신 등급 색이 아래에서 부드럽게 차오른다
      this.fillTarget = c
    } else {
      this.revealV = 1
      this.revealC = c
      this.revealPow = final ? (tier === 'A' ? 0 : FINAL_FLASH[tier]) : 0.16 + step * 0.05
      if (final && tier === 'A') this.waveT = 0   // A는 화면 가운데에서 보라 빛이 퍼진다
      this.shake = Math.max(this.shake, final ? FINAL_SHAKE[tier] : 1 + step * 0.6)
    }
    if (!final) this.afterglows.push({ x: sx, y: AH * 0.16, c, v: 1 })
    this.ripples.push({ x: tx, y: this.bobberY + 1, t: 0, life: 0.6, r: final ? 14 : 9, c })
    this.burstMotes(tx, ty, c, final ? 24 + lvl * 6 : 6 + step * 3, final ? 54 : 34)
    if (final) this.onStorm?.({ type: 'final', tier })
    else this.onStorm?.({ type: 'bolt', tier, step })
  }

  // 마지막 번개 — 찌를 때리는 순간 물고기가 구름을 뚫고 튀어 오른다
  private finalStrike(tier: FishingTier) {
    this.stormTL = null
    this.dimTarget = 0
    this.strike(tier, 0, true)
    // 찌에서 사방으로 튀는 스파크
    if (!this.reduced) for (let i = 0, n = 5 + LADDER.indexOf(tier) * 2; i < n; i++) {
      const a = rand(-Math.PI, 0), len = rand(6, 14)
      const x0 = this.bobberX, y0 = this.bobberY - 2
      this.embers.push({ pts: displace(x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, 4, 3), t: 0, life: rand(0.12, 0.25), c: rgb(tier) })
    }
    if (this.reduced) this.fillK = Math.max(this.fillK, 0.9)
    this.phase = 'leaping'
    this.phaseT = 0
    this.phaseDur = LEAP_S[tier]
  }

  // 건너뛰기 — 남은 번개를 건너뛰고 마지막 번개 + 물고기가 낚인 모습으로 바로
  skipTo(tier: FishingTier) {
    this.tier = tier
    this.stormTL = null
    this.dimTarget = 0
    this.dimK = 0
    this.afterglows = []
    this.glow = 0.6
    this.glowTarget = 0.6
    this.flashV = 0
    this.shake = 0
    this.strike(tier, 0, true)
    this.fishK = 1
    this.placeLanding()
    this.phase = 'landed'
    this.phaseT = 1
    this.rays = tier === 'S' || tier === 'SS' ? 0.6 : 0
    this.resolvePhase?.()
    this.resolvePhase = null
  }

  reset() {
    this.resolvePhase?.()
    this.resolvePhase = null
    this.phase = 'idle'
    this.hidden = false
    this.revealV = 0
    this.waveT = -1
    this.stormTL = null
    this.dimK = 0
    this.dimTarget = 0
    this.fillK = 0
    this.clearCatch()
    this.glow = 0
    this.glowTarget = 0
    this.reelK = 0
  }

  private clearCatch() {
    this.fishK = 0
    this.rays = 0
    this.bolts = []
    this.skyTint = 0
    this.motes = []
    this.afterglows = []
    this.embers = []
  }

  private run(phase: Phase, ms: number): Promise<void> {
    this.resolvePhase?.()
    this.phase = phase
    this.phaseT = 0
    this.phaseDur = Math.max(0.05, ms / 1000)
    return new Promise(resolve => { this.resolvePhase = resolve })
  }

  // ── 크기 ──

  private onVisibility = () => { if (!document.hidden) this.kick() }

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
    const k = Math.min(2, Math.max(1, Math.round(window.devicePixelRatio || 1)))
    if (W === this.W && H === this.H && k === this.k) return
    this.W = W
    this.H = H
    this.k = k
    this.S = this.pixel ?? (W < 600 ? 3 : 4)
    this.AW = Math.ceil(W / this.S)
    this.AH = Math.ceil(H / this.S)
    this.canvas.width = W * k
    this.canvas.height = H * k
    this.prerender()
    this.initRain()
    if (!this.raf || !this.running) { this.update(0); this.draw() }
  }

  // ── 구도 (아트 픽셀 좌표) ──
  private portrait() { return this.AH > this.AW * 0.9 }
  private seaY() { return Math.round(this.AH * (this.portrait() ? 0.66 : 0.68)) }   // 찌가 뜨는 구름 바다 윗면
  private islandRect() {
    const w = this.portrait() ? 54 : 66, h = 30
    const cx = Math.round(this.AW * (this.portrait() ? 0.21 : 0.2))
    const top = this.seaY() - 5
    return { x: cx - Math.round(w / 2), y: top, w, h, cx }
  }
  // 아바타 왼쪽 위 (기울기 포함)
  private avatarPos() {
    const r = this.islandRect()
    const lean = this.phase === 'reeling' || this.phase === 'storm' ? 1 : 0
    const bobY = Math.round(Math.sin(this.time * 0.9) * 0.6)
    return { x: r.cx - Math.round(AVATAR_W / 2) - lean, y: r.y + 4 - AVATAR_FEET_ROW + bobY, lean }
  }
  private restBobber() { return { x: Math.round(this.AW * (this.portrait() ? 0.6 : 0.5)), y: this.seaY() } }

  private placeLanding() {
    const ss = this.tier === 'SS'
    if (this.portrait()) { this.landX = Math.round(this.AW * (ss ? 0.84 : 0.68)); this.landY = Math.round(this.AH * (ss ? 0.26 : 0.3)) }
    else { this.landX = Math.round(this.AW * (ss ? 0.74 : 0.64)); this.landY = Math.round(this.AH * (ss ? 0.33 : 0.36)) }
    // 키 큰 그림(운룡)이 화면 위 · 옆으로 잘리지 않게 그림 반 크기 + 여백만큼 안쪽으로
    const sp = this.sprites[this.tier]
    if (sp) {
      const hw = sp.frameWidth / 2 + 3, hh = sp.frameHeight / 2 + 3
      this.landX = Math.round(Math.min(Math.max(this.landX, hw), this.AW - hw))
      this.landY = Math.round(Math.max(this.landY, hh))
    }
  }

  // 낚싯대 — 손잡이 끝(BUTT)에서 6마디, 끝으로 갈수록 휜다. 마디 끝 좌표를 아트 좌표로 돌려준다
  private rodPoints() {
    const a = this.avatarPos()
    const port = this.portrait()
    const len = port ? 38 : 46
    let rot = 0, bend = 0.1 + Math.sin(this.time * 1.3) * 0.025
    if (this.phase === 'casting') {
      // 0~0.4초: 뒤로 젖힘 → 앞으로 휘두름 → 제자리
      const u = clamp01((this.phaseT * this.phaseDur) / 0.4)
      rot = u < 0.4 ? -0.9 * easeOut(u / 0.4) : u < 0.75 ? -0.9 + 1.25 * easeInOut((u - 0.4) / 0.35) : 0.35 * (1 - easeOut((u - 0.75) / 0.25))
      bend = u < 0.4 ? -0.25 : u < 0.75 ? 0.45 : 0.15
    } else if (this.phase === 'waiting') {
      bend = 0.12 + this.nibble * 0.55
    } else if (this.phase === 'reeling' || this.phase === 'storm') {
      bend = 0.35 + NEUTRAL_BEND + Math.sin(this.time * 28) * 0.04 * (1 + NEUTRAL_BEND * 2)
    } else if (this.phase === 'leaping') {
      bend = 0.6 * (1 - this.phaseT)
    }
    const n = 6, seg = len / n
    const pts: [number, number][] = [[a.x + BUTT.x, a.y + BUTT.y]]
    for (let i = 0; i < n; i++) {
      const ang = ROD_ANGLE + rot + bend * Math.pow((i + 1) / n, 1.8)
      const [px, py] = pts[i]
      pts.push([px + Math.cos(ang) * seg, py + Math.sin(ang) * seg])
    }
    return pts
  }

  // ── 미리 그리기 ──

  private prerender() {
    const { AW, AH } = this
    const paint = paintPixels
    const sea = this.seaY()
    const TW = AW * 2   // 흐르는 띠 폭 (이어 붙여 돈다)

    // 하늘 — 위는 거의 검은 네이비, 구름 바다 쪽으로 조금씩 밝게 (디더링 계단)
    this.sky = paint(AW, AH, (x, y) => PAL.night[dither(x, y, (y / sea) * 0.95, 4)])
    this.stars = Array.from({ length: Math.round((AW * AH) / 700) }, () => ({ x: Math.floor(rand(0, AW)), y: Math.floor(Math.pow(Math.random(), 1.5) * sea * 0.45), p: rand(0, 6.28) }))

    // 하늘 구름 2겹 — 노이즈로 모양을 만든 크기 · 모양이 제각각인 덩어리. 윗면이 밝고 아랫면이 어둡다
    const skyLayers = [
      { h: Math.round(AH * 0.5), band: 0.32, spread: 0.3, cell: 34, thr: 0.5, cols: [PAL.night[2], PAL.night[3], PAL.cloud[0]], seed: 11 },
      { h: Math.round(AH * 0.56), band: 0.5, spread: 0.26, cell: 28, thr: 0.52, cols: [PAL.night[3], PAL.cloud[0], PAL.cloud[1], PAL.cloud[2]], seed: 23 },
    ]
    this.skyClouds = skyLayers.map(L => paint(TW, L.h, (x, y) => {
      const v = y / L.h
      const d = fbm(x, y * 1.8, TW, L.cell, L.seed, 4) - Math.abs(v - L.band) / L.spread * 0.45
      if (d < L.thr) return null
      const edge = fbm(x, y * 1.8 - 2.5, TW, L.cell, L.seed, 4) - Math.abs(v - 2.5 / L.h - L.band) / L.spread * 0.45
      const lit = edge < L.thr ? 1 : 0    // 바로 위가 비었으면 윗면 — 밝게
      const s = clamp01((d - L.thr) * 3.2 + (L.band - v) * 1.4 + 0.25) * 0.85 + lit * 0.35
      return L.cols[dither(x, y, s, L.cols.length)]
    }))

    // 구름 바다 3겹 — 윗면은 puffy 노이즈(둥근 혹 · 날카로운 골, 크기 제각각). 속에도 윤곽을 몇 겹 더 그어
    // 뭉게구름이 층층이 쌓인 것처럼: 겹마다 윗부분이 밝고 아래로 갈수록 어둡다 (디더링)
    const seaLayers = [
      { top: sea - 11, amp: 13, cell: 56, band: 7, cols: [PAL.night[1], PAL.night[2], PAL.night[3], PAL.cloud[0]], rim: PAL.cloud[1], seed: 31 },
      { top: sea - 2, amp: 9, cell: 40, band: 8, cols: [PAL.night[2], PAL.night[3], PAL.cloud[0], PAL.cloud[1]], rim: PAL.cloud[2], seed: 47 },
      { top: sea + 14, amp: 15, cell: 64, band: 10, cols: [PAL.night[3], PAL.cloud[0], PAL.cloud[1], PAL.cloud[2]], rim: PAL.cloudRim, seed: 59 },
    ]
    this.seaBase = seaLayers.map(L => L.amp + 2)
    this.seaTops = seaLayers.map(L => L.top)
    const contrast = (v: number) => clamp01((v - 0.2) / 0.55)
    this.sea = seaLayers.map(L => {
      const base = L.amp + 2
      const h = AH - L.top + base + 4
      const n = Math.ceil(h / L.band) + 1
      const cont: Float32Array[] = []
      for (let j = 0; j < n; j++) {
        const c = new Float32Array(TW)
        const amp = j === 0 ? L.amp : L.band * 0.9
        for (let x = 0; x < TW; x++) {
          const e = contrast(0.65 * fbm(x, 3 + j * 7, TW, L.cell * (j ? 0.6 : 1), L.seed + j * 13, 3, true) + 0.35 * fbm(x, 9 + j * 7, TW, L.cell * 0.3, L.seed + 5 + j, 2, true))
          const v = j === 0 ? base - amp * e : base + j * L.band - amp * e
          c[x] = j === 0 ? v : Math.max(cont[j - 1][x] + 2, v)
        }
        cont.push(c)
      }
      return paint(TW, h, (x, y) => {
        if (y < cont[0][x]) return null
        let j = 0
        while (j + 1 < n && cont[j + 1][x] <= y) j++
        const d = y - cont[j][x]
        if (d < 1) return j === 0 ? L.rim : L.cols[L.cols.length - 1]
        const v = 0.95 - (d / (L.band * 1.4)) * 0.8 - j * 0.045 + (fbm(x, y * 2, TW, 12, L.seed + 3, 2) - 0.5) * 0.3
        return L.cols[dither(x, y, v, L.cols.length)]
      })
    })

    // 구름섬 — 울퉁불퉁한 윗면, 속에 한 겹 더, 아래로 좁아지며 흘러내린다
    const ir = this.islandRect()
    const top = new Float32Array(ir.w), mid = new Float32Array(ir.w), bot = new Float32Array(ir.w)
    for (let x = 0; x < ir.w; x++) {
      const u = (x + 0.5) / ir.w * 2 - 1
      top[x] = 6 - 4 * contrast(fbm(x, 2, ir.w * 4, 18, 71, 2, true)) + Math.pow(Math.abs(u), 5) * 7
      mid[x] = top[x] + 6 + 3 * fbm(x, 5, ir.w * 4, 10, 75, 2, true)
      bot[x] = 8 + (ir.h - 9) * Math.pow(Math.max(0, 1 - u * u), 0.7) * (0.7 + 0.5 * fbm(x, 7, ir.w * 4, 9, 73, 2))
    }
    const icols = [PAL.cloud[0], PAL.cloud[1], PAL.cloud[2], PAL.cloud[3]]
    this.island = paint(ir.w, ir.h, (x, y) => {
      if (y < top[x] - 1 || y > bot[x] + 1) return null
      if (y < top[x] || y > bot[x] || x === 0 || x === ir.w - 1) return PAL.night[0]   // 한 칸 진한 외곽선 — 구름 바다와 떨어져 보이게
      if (y - top[x] < 1) return PAL.cloudRim
      if (y >= mid[x] && y - mid[x] < 1) return PAL.cloud[2]
      const d = y < mid[x] ? y - top[x] : y - mid[x]
      const v = (y < mid[x] ? 1 : 0.7) - d / 10 + (fbm(x, y * 2, ir.w * 4, 10, 77, 2) - 0.5) * 0.4
      return icols[dither(x, y, v, 4)]
    })
  }

  private initRain() {
    const area = (this.AW * this.AH) / 1000
    const mk = (n: number, len: number, speed: number, color: string, alpha: number): RainLayer => ({
      drops: Array.from({ length: Math.round(n * area * (this.reduced ? 0.6 : 1)) }, () => ({ x: rand(0, this.AW + 20), y: rand(-this.AH, this.AH) })),
      len, speed, color, alpha,
    })
    // 깊이가 다른 3겹 — 먼 비는 짧고 느리고 어둡게, 가까운 비는 길고 빠르게
    this.rain = [mk(3.2, 2, 46, PAL.cloud[0], 0.75), mk(1.6, 3, 80, PAL.cloud[1], 0.8), mk(0.55, 5, 130, PAL.cloud[2], 0.7)]
  }

  // ── 매 프레임 ──

  private frame = (now: number) => {
    if (!this.running || !this.visible || document.hidden) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    this.update(dt)
    this.draw()
    this.raf = requestAnimationFrame(this.frame)
  }

  private update(dt: number) {
    this.time += dt
    const { AW, AH } = this
    const TW = AW * 2

    // 구름 흐름 — 아주 느리게 (먼 것일수록 더 느리게), 픽셀 단위로 끊어 움직인다
    ;[0.6, 1.1].forEach((sp, i) => { this.skyOff[i] = (this.skyOff[i] + sp * dt) % TW })
    ;[0.9, 1.6, 2.6].forEach((sp, i) => { this.seaOff[i] = (this.seaOff[i] + sp * dt) % TW })

    // 비 — 오른쪽 위에서 왼쪽 아래로 비스듬히
    for (const L of this.rain) for (const d of L.drops) {
      d.y += L.speed * dt
      d.x -= L.speed * dt * 0.35
      if (d.y > AH + L.len) { d.y = rand(-L.len - 10, -L.len); d.x = rand(0, AW + 30) }
    }

    if (this.stormTL) {
      this.stormTL.t += dt
      while (this.stormTL && this.stormTL.events.length && this.stormTL.events[0].t <= this.stormTL.t) this.stormTL.events.shift()!.fn()
    }
    if (this.phase !== 'idle' && this.phase !== 'landed' && this.phase !== 'storm') {
      this.phaseT += dt / this.phaseDur
      if (this.phaseT >= 1) {
        this.phaseT = 1
        const done = this.resolvePhase
        this.resolvePhase = null
        if (this.phase === 'leaping') this.onLeapDone()
        done?.()
      }
    } else if (this.phase === 'landed') this.phaseT += dt

    const rest = this.restBobber()
    const rod = this.rodPoints()
    const tip = rod[rod.length - 1]
    this.nibble = 0
    if (this.phase === 'casting') {
      // 휘두름이 앞으로 넘어가는 순간(0.22초) 찌가 끝에서 날아간다
      const el = this.phaseT * this.phaseDur
      const k = easeOut(clamp01((el - 0.22) / Math.max(0.1, this.phaseDur - 0.22)))
      this.bobberX = tip[0] + (rest.x - tip[0]) * k
      this.bobberY = tip[1] + (rest.y - tip[1]) * k - Math.sin(k * Math.PI) * AH * 0.12
      if (this.phaseT >= 1) this.splashAt(rest.x, rest.y, [255, 230, 168])
    } else if (this.phase === 'waiting') {
      for (const n of this.nibbles) this.nibble = Math.max(this.nibble, Math.exp(-Math.pow((this.phaseT - n) / 0.025, 2)))
      this.bobberX = rest.x
      this.bobberY = rest.y + Math.round(this.nibble * 3)
      if (this.nibble > 0.9 && Math.random() < 0.5) this.ripples.push({ x: rest.x, y: rest.y + 1, t: 0, life: 0.5, r: 8, c: this.glowRGB() })
    } else if (this.phase === 'reeling') {
      this.reelK = easeInOut(this.phaseT)
      this.bobberX = rest.x + (tip[0] - rest.x) * this.reelK * 0.3 + Math.round(Math.sin(this.time * 24) * 1)
      this.bobberY = rest.y + 1 + Math.round(Math.sin(this.time * 17))
      this.fishX = this.bobberX + Math.sin(this.time * 3) * 3
      this.fishY = this.seaY() + 8 - this.reelK * 5
      this.fishK = this.reelK
      if (Math.random() < dt * 10) this.burstMotes(this.bobberX, this.bobberY, this.glowRGB(), 1, 20)
    } else if (this.phase === 'storm') {
      // 팽팽하게 버틴다 — 릴을 다 감은 자리에서 떨림
      this.bobberX = rest.x + (tip[0] - rest.x) * 0.3 + Math.round(Math.sin(this.time * 30) * 0.8)
      this.bobberY = rest.y + 1 + Math.round(Math.sin(this.time * 19) * 0.8)
    } else if (this.phase === 'leaping') {
      this.placeLanding()
      const k = easeOut(this.phaseT)
      const fromX = this.bobberX, fromY = this.seaY() + 2
      this.fishX = fromX + (this.landX - fromX) * k
      this.fishY = fromY + (this.landY - fromY) * k - Math.sin(k * Math.PI) * AH * 0.08
      this.fishK = 1
      if (this.phaseT < (dt * 2) / this.phaseDur) this.splashAt(fromX, fromY, rgb(this.tier))
    } else if (this.phase === 'landed') {
      this.fishX = this.landX + Math.sin(this.time * 1.3) * 1.5
      this.fishY = this.landY + Math.sin(this.time * 2.2) * 2
    } else {
      this.bobberX = rest.x
      this.bobberY = rest.y + Math.round(Math.sin(this.time * 1.8) * 0.6)
    }

    // 찌 주변 빛나는 물결 — 대기 · 기다림 동안 계속 (시선이 모이는 곳)
    if (this.phase === 'idle' || this.phase === 'waiting') {
      this.nextRipple -= dt
      if (this.nextRipple <= 0) {
        this.ripples.push({ x: this.bobberX, y: this.bobberY + 1, t: 0, life: 1.6, r: 11, c: this.phase === 'waiting' ? this.glowRGB() : NEUTRAL_RGB })
        this.nextRipple = this.phase === 'waiting' ? 0.55 : 1.1
      }
    }

    // 오라 — 평소 약하게, 입질 · 결과 때 강하게
    const auraTarget = (this.phase === 'waiting' && this.nibble > 0.2) || this.phase === 'leaping' || this.phase === 'landed' ? 1 : this.phase === 'reeling' ? 0.7 : 0.35
    this.auraK += (auraTarget - this.auraK) * (1 - Math.exp(-dt / 0.15))

    this.glow += (this.glowTarget - this.glow) * (1 - Math.exp(-dt / 0.35))
    this.glowMix = Math.min(1, this.glowMix + dt / 0.35)
    this.revealV *= Math.exp(-dt / 0.24)
    if (this.waveT >= 0) { this.waveT += dt; if (this.waveT > WAVE_GROW + WAVE_FADE) this.waveT = -1 }
    this.dimK += (this.dimTarget - this.dimK) * (1 - Math.exp(-dt / (this.dimTarget > this.dimK ? 0.1 : 0.12)))
    // 잔광 — 번쩍한 뒤 은은한 밝기로 남았다가, 물고기가 나오면 천천히 사라진다
    const settled = this.phase === 'leaping' || this.phase === 'landed'
    for (const a of this.afterglows) a.v = settled ? a.v * Math.exp(-dt / 0.8) : 0.6 + (a.v - 0.6) * Math.exp(-dt / 0.35)
    if (settled) this.afterglows = this.afterglows.filter(a => a.v > 0.02)
    for (const e of this.embers) e.t += dt
    this.embers = this.embers.filter(e => e.t < e.life)
    if (this.reduced) {
      const target = this.phase === 'storm' && this.fillTarget !== NEUTRAL_RGB ? 0.6 : settled ? 0 : this.fillK
      this.fillK += (target - this.fillK) * (1 - Math.exp(-dt / (settled ? 0.9 : 0.5)))
      for (let i = 0; i < 3; i++) this.fillC[i] += (this.fillTarget[i] - this.fillC[i]) * (1 - Math.exp(-dt / 0.35))
    }

    // 번개
    this.flashV = 0
    for (const b of this.bolts) {
      b.age += dt
      if (b.age < b.delay) continue
      const age = b.age - b.delay, prev = age - dt
      const v = pulseValue(b.pulses, age)
      if (b.flash) this.flashV = Math.max(this.flashV, v)
      void prev
    }
    this.bolts = this.bolts.filter(b => b.age - b.delay < 1.4)
    this.shake *= Math.exp(-dt / 0.1)
    if (this.phase === 'landed') {
      const target = this.tier === 'SS' ? 1 : this.tier === 'S' ? 0.75 : 0
      this.rays += (target - this.rays) * (1 - Math.exp(-dt / 0.4))
    }
    this.skyTint *= Math.exp(-dt / 1.6)

    // 먼 구름 속 번개 — 은은하게 (진행 중 큰 연출과 겹치지 않게)
    this.nextFar -= dt
    if (this.nextFar <= 0 && this.phase !== 'leaping' && this.phase !== 'reeling' && this.phase !== 'storm' && !this.bolts.length) {
      const x = rand(AW * 0.08, AW * 0.92), y = rand(AH * 0.12, AH * 0.3)
      this.far = {
        x, y, age: 0,
        pulses: [{ t: 0, a: rand(0.35, 0.6) }, { t: rand(0.07, 0.15), a: rand(0.15, 0.4) }],
        pts: Math.random() < 0.4 ? displace(x, y - AH * 0.12, x + rand(-8, 8), y + AH * 0.1, AW * 0.04, 4) : null,
      }
      this.onThunder?.(rand(0, 0.25))
      this.nextFar = rand(6, 12)
    }
    if (this.far) { this.far.age += dt; if (this.far.age > 0.9) this.far = null }

    for (const m of this.motes) { m.t += dt; m.x += m.vx * dt; m.y += m.vy * dt; m.vy += 12 * dt; m.vx *= 0.98 }
    this.motes = this.motes.filter(m => m.t < m.life)
    for (const r of this.ripples) r.t += dt
    this.ripples = this.ripples.filter(r => r.t < r.life)
    if (this.phase === 'landed' && this.tier === 'S' && Math.random() < dt * 22) {
      // S — 황금 입자가 위에서 흩날린다
      this.motes.push({ x: rand(AW * 0.05, AW * 0.95), y: rand(-4, AH * 0.35), vx: rand(-8, 8), vy: rand(2, 10), t: 0, life: rand(1.2, 2.2), c: rgb('S') })
    }
    if (this.phase === 'landed' && this.tier === 'SS') {
      if (Math.random() < dt * 10) {
        const c = rgb(Math.random() < 0.7 ? 'SS' : 'S')
        const sp = this.sprites.SS
        const hw = sp ? sp.frameWidth / 2 : 16
        this.motes.push({ x: this.fishX + rand(-hw, hw), y: this.fishY + rand(-hw * 0.4, hw * 0.4), vx: rand(-6, 6), vy: rand(-14, -4), t: 0, life: rand(0.8, 1.4), c })
      }
      // 빨간 번개 잔불 — 물고기 주변에서 지직
      if (!this.reduced && Math.random() < dt * 7) {
        const sp = this.sprites.SS
        const hw = sp ? sp.frameWidth / 2 : 16, hh = sp ? sp.frameHeight / 2 : 8
        const x0 = this.fishX + rand(-hw, hw), y0 = this.fishY + rand(-hh, hh), a = rand(0, Math.PI * 2), len = rand(4, 9)
        this.embers.push({ pts: displace(x0, y0, x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, 3, 3), t: 0, life: rand(0.08, 0.16), c: rgb('SS') })
      }
    }
  }

  private onLeapDone() {
    const t = this.tier, c = rgb(t)
    this.burstMotes(this.landX, this.landY, c, t === 'C' ? 10 : t === 'B' ? 16 : 26, t === 'C' ? 26 : 44)
    this.ripples.push({ x: this.landX, y: this.landY, t: 0, life: 0.8, r: 16, c })
    if (t === 'SS') this.skyTint = 1
    this.phase = 'landed'
    this.phaseT = 0
  }

  private burstMotes(x: number, y: number, c: [number, number, number], n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const a = rand(-Math.PI, 0), sp = rand(speed * 0.3, speed)
      this.motes.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: rand(0.5, 1.1), c })
    }
  }

  private splashAt(x: number, y: number, c: [number, number, number]) {
    this.ripples.push({ x, y, t: 0, life: 0.6, r: 9, c })
    this.burstMotes(x, y, c, 10, 34)
  }

  // ── 그리기 ──

  private draw() {
    const { ctx, AW, AH, S, k } = this
    const unit = S * k
    const sx = this.shake ? Math.round((Math.random() - 0.5) * this.shake) : 0
    const sy = this.shake ? Math.round((Math.random() - 0.5) * this.shake) : 0
    const v = this.flashV
    const sea = this.seaY()

    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.fillStyle = PAL.night[0]
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(unit, 0, 0, unit, sx * unit, sy * unit)
    ctx.imageSmoothingEnabled = false

    if (this.sky) ctx.drawImage(this.sky, 0, 0)
    this.drawStars()
    if (this.skyTint > 0.01) this.fillLight(`rgba(242, 80, 101, ${this.skyTint * 0.2})`, 0, 0, AW, sea)
    const farV = this.far ? pulseValue(this.far.pulses, this.far.age) : 0
    if (this.far && farV > 0.01) this.glowAt(this.far.x, this.far.y, AH * 0.34, `rgba(150, 165, 220, ${farV * 0.32})`)
    this.drawStrip(this.skyClouds[0], this.skyOff[0], 0)
    if (this.far?.pts && farV > 0.05) this.pixelBolt(this.far.pts, farV * 0.7, [170, 185, 255], 1)
    this.drawStrip(this.skyClouds[1], this.skyOff[1], Math.round(AH * 0.06))
    if (v > 0.01) this.fillLight(`rgba(150, 160, 210, ${v * 0.22})`, 0, 0, AW, sea)
    this.drawRain(0)

    this.drawSea(0)
    this.drawSeaGlow()
    this.drawSea(1)
    this.drawRipples()
    if (this.phase !== 'leaping' && this.phase !== 'landed') this.drawBobber()

    this.drawIsland()
    this.drawRain(1)
    this.drawSea(2)

    // 폭풍 — 앞에서 친 번개 색 잔광(구름 위쪽) → 장면을 어둡게 덮기 → 그 위로 번개 · 물고기
    this.drawAfterglows()
    if (this.dimK > 0.01) { ctx.fillStyle = `rgba(4, 5, 10, ${this.dimK})`; ctx.fillRect(0, 0, AW, AH) }
    if (this.reduced && this.fillK > 0.01) this.drawFill()

    if (this.phase === 'leaping' || this.phase === 'landed') {
      this.drawRays()
      this.drawFish(false)
      if (this.phase === 'landed' && this.tier === 'SS' && !this.reduced) this.drawStatic()
    }
    for (const b of this.bolts) this.drawBolt(b)
    for (const e of this.embers) this.pixelBolt(e.pts, 1 - e.t / e.life, e.c, 1)
    this.drawMotes()
    this.drawRain(2)

    // 섬광 · 비네트 — 캔버스 안이라 글씨(DOM) 아래에 깔린다
    ctx.setTransform(unit, 0, 0, unit, 0, 0)
    const flash = this.reduced ? 0 : clamp01(v * (this.tier === 'SS' ? 0.55 : 0.4))
    if (flash > 0.01) this.fillLight(`rgba(${this.tier === 'SS' ? '255, 214, 200' : '255, 240, 210'}, ${flash})`, 0, 0, AW, AH)
    // 등급 공개 섬광 — 찌에서 터지는 빛 + 화면 전체가 그 색으로 번쩍 (움직임 줄이기면 약하게, 색은 그대로 알 수 있게)
    if (this.waveT >= 0) this.drawWave(this.waveT)
    if (this.revealV > 0.01) {
      const rv = this.revealV, c = this.revealC.join(', ')
      this.glowAt(this.bobberX, this.bobberY, AH * 0.6, `rgba(${c}, ${rv * 0.6})`)
      if (this.revealPow > 0) this.fillLight(`rgba(${c}, ${rv * this.revealPow})`, 0, 0, AW, AH)
    }
    const vg = ctx.createRadialGradient(AW / 2, AH * 0.55, Math.min(AW, AH) * 0.35, AW / 2, AH * 0.55, Math.max(AW, AH) * 0.75)
    vg.addColorStop(0, 'rgba(8, 9, 12, 0)')
    vg.addColorStop(1, 'rgba(8, 9, 12, 0.55)')
    ctx.fillStyle = vg
    ctx.fillRect(0, 0, AW, AH)
  }

  private drawStrip(c: HTMLCanvasElement | undefined, off: number, y: number) {
    if (!c) return
    const o = Math.floor(off)
    this.ctx.drawImage(c, -o, y)
    this.ctx.drawImage(c, c.width - o, y)
  }

  private drawSea(i: number) {
    const c = this.sea[i]
    if (!c) return
    this.drawStrip(c, this.seaOff[i], this.seaTops[i] - this.seaBase[i])
  }

  private fillLight(color: string, x: number, y: number, w: number, h: number) {
    const { ctx } = this
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
    ctx.globalCompositeOperation = 'source-over'
  }

  private glowAt(x: number, y: number, r: number, color: string) {
    const { ctx } = this
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.globalCompositeOperation = 'source-over'
  }

  // A 섬광 — 화면 가운데에서 보라 빛이 원으로 퍼져 화면을 한 번 꽉 채우고 사라진다.
  // 퍼지는 동안은 밝은 테두리 고리 + 안쪽 은은한 빛, 다 차면 화면 전체가 보라로 번쩍했다가 빠진다
  private drawWave(t: number) {
    const { ctx, AW, AH } = this
    const c = rgb('A').join(', ')
    const cx = AW / 2, cy = AH / 2, full = Math.hypot(AW, AH) / 2 + 4
    const power = this.reduced ? 0.45 : 1
    const grow = clamp01(t / WAVE_GROW)
    const fade = t <= WAVE_GROW ? 1 : 1 - easeOut(clamp01((t - WAVE_GROW) / WAVE_FADE))
    const r = Math.max(1, easeOut(grow) * full)
    ctx.globalCompositeOperation = 'lighter'
    // 안쪽 — 가운데는 옅고 테두리로 갈수록 진하게
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, `rgba(${c}, ${0.18 * fade * power})`)
    g.addColorStop(Math.max(0, 1 - 10 / r), `rgba(${c}, ${0.32 * fade * power})`)
    g.addColorStop(Math.max(0, 1 - 3 / r), `rgba(230, 210, 255, ${(grow < 1 ? 0.75 : 0.3) * fade * power})`)
    g.addColorStop(1, `rgba(${c}, 0)`)
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()
    // 다 찬 순간 화면 전체 번쩍
    if (grow >= 1) {
      ctx.fillStyle = `rgba(${c}, ${0.38 * fade * power})`
      ctx.fillRect(0, 0, AW, AH)
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // 지금 빛 색 — 공개 전엔 중립, 공개 뒤엔 등급 색 (승급이면 이전 색에서 섞여 바뀐다)
  private glowRGB(): [number, number, number] {
    return this.hidden ? NEUTRAL_RGB : rgb(this.glowTier)
  }

  private glowColor(alpha: number) {
    if (this.hidden) return `rgba(${NEUTRAL_RGB.join(', ')}, ${alpha})`
    const a = rgb(this.glowFrom), b = rgb(this.glowTier), t = this.glowMix
    return `rgba(${Math.round(a[0] + (b[0] - a[0]) * t)}, ${Math.round(a[1] + (b[1] - a[1]) * t)}, ${Math.round(a[2] + (b[2] - a[2]) * t)}, ${alpha})`
  }

  private drawStars() {
    const { ctx } = this
    ctx.fillStyle = PAL.white
    for (const st of this.stars) {
      const tw = Math.sin(this.time * 1.4 + st.p)
      if (tw < -0.2) continue
      ctx.globalAlpha = 0.25 + tw * 0.35
      ctx.fillRect(st.x, st.y, 1, 1)
    }
    ctx.globalAlpha = 1
  }

  private drawRain(i: number) {
    const L = this.rain[i]
    if (!L) return
    const { ctx } = this
    ctx.fillStyle = L.color
    ctx.globalAlpha = L.alpha
    for (const d of L.drops) {
      const x = Math.floor(d.x), y = Math.floor(d.y)
      for (let j = 0; j < L.len; j++) ctx.fillRect(x + Math.floor(j * 0.35), y - j, 1, 1)
    }
    ctx.globalAlpha = 1
  }

  // 구름 속에서 새어 나오는 등급 빛 — 찌 아래에서 맥박처럼 (빛 효과라 부드럽게)
  private drawSeaGlow() {
    if (this.glow < 0.01 || this.phase === 'idle') return
    const pulse = 0.82 + Math.sin(this.time * (this.phase === 'reeling' ? 11 : 4.5)) * 0.18
    const I = this.glow * pulse
    const big = 1
    const x = this.bobberX, y = this.seaY() + 4
    this.glowAt(x, y, this.AH * 0.26 * big, this.glowColor(0.42 * I))
    this.glowAt(x, y, this.AH * 0.1 * big, this.glowColor(0.6 * I))
  }

  // 픽셀 물결 — 납작한 타원 테두리를 1픽셀씩
  private drawRipples() {
    const { ctx } = this
    for (const r of this.ripples) {
      if (r.t < 0) continue
      const k = r.t / r.life
      const rx = Math.max(2, r.r * (0.25 + k)), ry = Math.max(1, rx * 0.32)
      ctx.globalAlpha = 0.9 * (1 - k)
      ctx.fillStyle = `rgb(${r.c[0]}, ${r.c[1]}, ${r.c[2]})`
      const seen = new Set<number>()
      const n = Math.ceil(rx * 4)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const x = Math.round(r.x + Math.cos(a) * rx), y = Math.round(r.y + Math.sin(a) * ry)
        const key = x * 4096 + y
        if (seen.has(key)) continue
        seen.add(key)
        ctx.fillRect(x, y, 1, 1)
      }
      // 고리 빛 번짐
      ctx.globalAlpha = 1
      if (k < 0.6) this.glowAt(r.x, r.y, rx * 1.3, `rgba(${r.c[0]}, ${r.c[1]}, ${r.c[2]}, ${0.18 * (1 - k / 0.6)})`)
    }
    ctx.globalAlpha = 1
  }

  // 찌 — 금빛 꼭지 · 빨강 위 · 흰 아래 (3×5)
  private drawBobber() {
    const { ctx } = this
    const x = Math.round(this.bobberX), y = Math.round(this.bobberY)
    this.glowAt(x, y - 1, 7, 'rgba(255, 226, 160, 0.22)')
    ctx.fillStyle = PAL.ink
    ctx.fillRect(x - 2, y - 4, 5, 5)
    ctx.fillStyle = PAL.goldHi
    ctx.fillRect(x, y - 5, 1, 1)
    ctx.fillStyle = PAL.red
    ctx.fillRect(x - 1, y - 4, 3, 2)
    ctx.fillStyle = PAL.white
    ctx.fillRect(x - 1, y - 2, 3, 2)
    ctx.fillRect(x - 1, y - 4, 1, 1)   // 반짝
  }

  private drawIsland() {
    const { ctx } = this
    const r = this.islandRect()
    const float = Math.round(Math.sin(this.time * 0.9) * 0.6)
    if (this.island) ctx.drawImage(this.island, r.x, r.y + float)

    const a = this.avatarPos()
    // 낚싯대 → 줄 → 두 손을 다시 (손이 낚싯대를 감싸 쥔다).
    // 캐스팅 때 뒤로 젖힌 낚싯대(거의 수직 이상)는 얼굴을 가로지르지 않게 몸 뒤로 — 어깨 너머로 넘어가는 것처럼
    const rod = this.rodPoints()
    const [bx, by] = rod[0], [tx, ty] = rod[rod.length - 1]
    const behind = Math.atan2(ty - by, tx - bx) < -1.2
    if (behind) { this.drawRod(rod); this.drawLine(rod[rod.length - 1]) }
    if (this.body) {
      this.updateFx()
      this.drawFx('back', a.x, a.y)
      ctx.drawImage(this.body, a.x, a.y)
    }
    if (!behind) { this.drawRod(rod); this.drawLine(rod[rod.length - 1]) }
    if (this.body) {
      if (this.arm) ctx.drawImage(this.arm, a.x, a.y)
      if (this.grip) ctx.drawImage(this.grip, a.x, a.y)
      this.drawFx('front', a.x, a.y)
    }
  }

  // 낚싯대 — 마디마다 픽셀 선. 손잡이 쪽 두 마디는 2픽셀 굵기(코르크 · 금색 감개), 끝은 1픽셀, 맨 끝은 빨강
  private drawRod(pts: [number, number][]) {
    const { ctx } = this
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]
      const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) + 1
      for (let j = 0; j <= n; j++) {
        const x = Math.round(x0 + ((x1 - x0) * j) / n), y = Math.round(y0 + ((y1 - y0) * j) / n)
        if (i < 2) {
          ctx.fillStyle = i === 0 ? PAL.gold : PAL.rod
          ctx.fillRect(x, y, 1, 2)
          ctx.fillStyle = i === 0 ? PAL.goldHi : PAL.rodHi
          ctx.fillRect(x, y, 1, 1)
        } else {
          ctx.fillStyle = i === pts.length - 2 && j >= n - 1 ? PAL.red : PAL.rodHi
          ctx.fillRect(x, y, 1, 1)
        }
      }
    }
    // 릴 — 쥔 손 바로 아래 금색 2×2
    const a = this.avatarPos()
    ctx.fillStyle = PAL.ink
    ctx.fillRect(a.x + GRIP.x - 1, a.y + GRIP.y + 2, 3, 3)
    ctx.fillStyle = PAL.gold
    ctx.fillRect(a.x + GRIP.x - 1, a.y + GRIP.y + 2, 2, 2)
  }

  // 낚싯줄 — 끝에서 찌까지 2차 베지어, 1아트픽셀 단위로 끊어 그린다 (느슨하면 처지고, 입질 · 감기 땐 팽팽한 직선)
  private drawLine(tip: [number, number]) {
    if (this.phase === 'leaping' || this.phase === 'landed') return
    const { ctx } = this
    const bx = this.bobberX, by = this.bobberY - 5
    let slack = 1
    if (this.phase === 'reeling') slack = 0
    else if (this.phase === 'waiting') slack = 0.7 * (1 - clamp01(this.nibble * 1.6))
    else if (this.phase === 'casting') slack = 0.25
    const dist = Math.hypot(bx - tip[0], by - tip[1])
    const cx = (tip[0] + bx) / 2, cy = (tip[1] + by) / 2 + slack * dist * 0.28
    ctx.fillStyle = this.phase === 'reeling' ? this.glowColor(1) : PAL.line
    ctx.globalAlpha = 0.9
    const n = Math.ceil(dist * 1.6) + 2
    let px = NaN, py = NaN
    for (let i = 0; i <= n; i++) {
      const t = i / n, u = 1 - t
      const x = Math.round(u * u * tip[0] + 2 * u * t * cx + t * t * bx)
      const y = Math.round(u * u * tip[1] + 2 * u * t * cy + t * t * by)
      if (x === px && y === py) continue
      px = x; py = y
      ctx.fillRect(x, y, 1, 1)
    }
    ctx.globalAlpha = 1
  }

  private updateFx() {
    const fx = this.fx
    if (!fx || (!this.aura && !this.back)) return
    if (this.fxAt >= 0 && this.time - this.fxAt < 1 / 30 && this.time >= this.fxAt) return
    this.fxAt = this.time
    const t = this.reduced ? 0 : this.time * 1000
    for (const [c, layer, kind] of [[fx.auraBack, 'back', 'aura'], [fx.auraFront, 'front', 'aura'], [fx.backBack, 'back', 'back'], [fx.backFront, 'front', 'back']] as const) {
      const x = c.getContext('2d')!
      x.clearRect(0, 0, FX, FX)
      if (kind === 'aura' && this.aura) drawAura(x, this.aura, FX_ANCHOR, t, layer)
      if (kind === 'back' && this.back) drawBack(x, this.back, FX_ANCHOR, t, layer)
    }
  }

  private drawFx(layer: 'back' | 'front', x: number, y: number) {
    const fx = this.fx
    if (!fx) return
    const { ctx } = this
    if (this.back) ctx.drawImage(layer === 'back' ? fx.backBack : fx.backFront, x - FX_AVATAR_X, y - FX_AVATAR_Y)
    if (this.aura) {
      ctx.globalAlpha = clamp01(this.auraK)
      ctx.drawImage(layer === 'back' ? fx.auraBack : fx.auraFront, x - FX_AVATAR_X, y - FX_AVATAR_Y)
      ctx.globalAlpha = 1
    }
  }

  // 물고기 — 아트 1픽셀 그대로 (등급마다 같은 그리드). 구름 속(감는 중)이면 어둡게 비친다
  private drawFish(underCloud: boolean) {
    const sp = this.sprites[this.tier]
    if (!sp || this.fishK < 0.01) return
    const { ctx } = this
    const fw = sp.frameWidth, fh = sp.frameHeight
    const frame = Math.floor(this.time * sp.fps) % sp.frames
    const x = Math.round(this.fishX - fw / 2), y = Math.round(this.fishY - fh / 2)
    if (!underCloud) {
      const c = TIER_STYLE[this.tier].glow
      const r = Math.max(fw, fh) * (this.tier === 'SS' ? 0.8 : 1.1)
      this.glowAt(this.fishX, this.fishY, r, `rgba(${c}, ${this.tier === 'C' ? 0.22 : 0.4})`)
      this.glowAt(this.fishX, this.fishY, r * 0.45, `rgba(${c}, 0.3)`)
    }
    // 등급 색 테두리 빛 — 같은 그림을 등급 색 실루엣으로 상하좌우 1픽셀씩 밀어 깐다
    const ol = !underCloud ? this.outline(this.tier, sp) : null
    if (ol) {
      ctx.globalAlpha = 0.85 + Math.sin(this.time * 6) * 0.15
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(ol, frame * fw, 0, fw, fh, x + dx, y + dy, fw, fh)
    }
    ctx.globalAlpha = underCloud ? 0.3 + this.fishK * 0.3 : 1
    ctx.drawImage(sp.img, frame * fw, 0, fw, fh, x, y, fw, fh)
    ctx.globalAlpha = 1
  }

  // SS 정전기 — 아바타 오라 "정전기"와 같은 색으로, 용 몸 가장자리에서 짧은 전기가 지지직 튄다
  private drawStatic() {
    const sp = this.sprites.SS
    if (!sp) return
    const fw = sp.frameWidth, fh = sp.frameHeight
    const frame = Math.floor(this.time * sp.fps) % sp.frames
    const pts = this.edgePoints(sp)[frame]
    if (!pts || pts.length < 2) return
    const ox = Math.round(this.fishX - fw / 2), oy = Math.round(this.fishY - fh / 2)
    const tick = Math.floor(this.time / 0.09) // 0.09초마다 모양이 바뀐다
    const n = pts.length / 2
    const { ctx } = this
    ctx.save()
    // 몸에 붙은 짧은 갈래들
    for (let i = 0; i < 9; i++) {
      if (hash01(tick * 13 + i) < 0.35) continue
      const k = Math.floor(hash01(tick * 7 + i * 3) * n)
      const sx = ox + pts[k * 2], sy = oy + pts[k * 2 + 1]
      const ang = Math.atan2(sy - this.fishY, sx - this.fishX) + (hash01(tick * 5 + i) - 0.5) * 1.6
      const len = 5 + hash01(tick * 11 + i) * 7
      this.spark(tick * 31 + i, sx, sy, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len, 3, 1)
    }
    // 가끔 몸 두 곳 사이로 큰 전기가 건너뛴다
    const big = Math.floor(this.time / 0.7)
    if ((this.time % 0.7) < 0.14 && hash01(big * 3) < 0.7) {
      const a = Math.floor(hash01(big * 17) * n), b = Math.floor(hash01(big * 29) * n)
      const ax = ox + pts[a * 2], ay = oy + pts[a * 2 + 1], bx = ox + pts[b * 2], by = oy + pts[b * 2 + 1]
      const d = Math.hypot(bx - ax, by - ay)
      if (d > 10 && d < 45) this.spark(big * 41 + tick, ax, ay, bx, by, Math.max(4, Math.round(d / 5)), 1 - (this.time % 0.7) / 0.14)
    }
    ctx.restore()
  }

  private spark(seed: number, x0: number, y0: number, x1: number, y1: number, segs: number, alpha: number) {
    const p: [number, number][] = [[x0, y0]]
    const nx = -(y1 - y0), ny = x1 - x0, nl = Math.hypot(nx, ny) || 1
    for (let i = 1; i < segs; i++) {
      const f = i / segs, off = (hash01(seed * 31 + i) - 0.5) * 5
      p.push([x0 + (x1 - x0) * f + (nx / nl) * off, y0 + (y1 - y0) * f + (ny / nl) * off])
    }
    p.push([x1, y1])
    for (let i = 0; i < p.length - 1; i++) {
      // 금색 비늘에 묻히지 않게 바깥은 주황·노랑, 심은 거의 흰색
      this.pxLine('#ff9700', p[i][0], p[i][1] + 1, p[i + 1][0], p[i + 1][1] + 1, alpha * 0.7)
      this.pxLine('#ffd23f', p[i][0] + 1, p[i][1], p[i + 1][0] + 1, p[i + 1][1], alpha * 0.6)
      this.pxLine('#fff3b0', p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], alpha)
    }
    this.ctx.globalAlpha = alpha
    this.ctx.fillStyle = '#ffffff'
    this.ctx.fillRect(Math.round(x1), Math.round(y1), 1, 1)
  }

  private pxLine(color: string, x0: number, y0: number, x1: number, y1: number, alpha: number) {
    const { ctx } = this
    ctx.globalAlpha = Math.min(1, Math.max(0, alpha))
    ctx.fillStyle = color
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), 1, 1)
  }

  // 장면마다 몸 가장자리 픽셀(불투명인데 옆 칸이 비어 있는 곳)을 한 번만 찾아 둔다
  private edgePoints(sp: LoadedSprite) {
    if (this.edges?.img === sp.img) return this.edges.pts
    const W = sp.img.width, H = sp.img.height, fw = sp.frameWidth
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d')!
    g.drawImage(sp.img, 0, 0)
    const d = g.getImageData(0, 0, W, H).data
    const pts: number[][] = []
    for (let f = 0; f < sp.frames; f++) {
      const on = (x: number, y: number) => x >= 0 && y >= 0 && x < fw && y < H && d[(y * W + f * fw + x) * 4 + 3] > 8
      const list: number[] = []
      for (let y = 0; y < H; y++) for (let x = 0; x < fw; x++) {
        if (on(x, y) && (!on(x + 1, y) || !on(x - 1, y) || !on(x, y + 1) || !on(x, y - 1))) list.push(x, y)
      }
      pts.push(list)
    }
    this.edges = { img: sp.img, pts }
    return pts
  }

  private outline(tier: FishingTier, sp: LoadedSprite) {
    let c = this.outlines[tier]
    if (!c) {
      c = document.createElement('canvas')
      c.width = sp.img.width
      c.height = sp.img.height
      const g = c.getContext('2d')!
      g.drawImage(sp.img, 0, 0)
      g.globalCompositeOperation = 'source-in'
      g.fillStyle = TIER_STYLE[tier].color
      g.fillRect(0, 0, c.width, c.height)
      this.outlines[tier] = c
    }
    return c
  }

  // 잔광 — 번개가 시작된 구름 자리에 그 색 빛이 은은하게 남는다 (몇 단계까지 올라왔는지 보인다)
  private drawAfterglows() {
    for (const a of this.afterglows) {
      const c = a.c.join(', ')
      this.glowAt(a.x, a.y, this.AH * 0.32, `rgba(${c}, ${0.42 * a.v})`)
      this.glowAt(a.x, a.y, this.AH * 0.12, `rgba(${c}, ${0.5 * a.v})`)
    }
  }

  // 움직임 줄이기 — 섬광 대신 등급 색이 화면 아래에서 위로 부드럽게 차오른다
  private drawFill() {
    const { ctx, AW, AH } = this
    const c = this.fillC.map(Math.round).join(', ')
    const top = AH * (1 - this.fillK)
    const g = ctx.createLinearGradient(0, AH, 0, top)
    g.addColorStop(0, `rgba(${c}, ${0.55 * this.fillK})`)
    g.addColorStop(1, `rgba(${c}, 0)`)
    ctx.globalCompositeOperation = 'lighter'
    ctx.fillStyle = g
    ctx.fillRect(0, top, AW, AH - top)
    ctx.globalCompositeOperation = 'source-over'
  }

  private drawRays() {
    if (this.rays < 0.02) return
    const { ctx } = this
    const n = this.tier === 'SS' ? 14 : 10
    const R = Math.max(this.AW, this.AH) * 0.7
    ctx.save()
    ctx.translate(this.fishX, this.fishY)
    ctx.rotate(this.reduced ? 0 : this.time * 0.25)
    ctx.globalCompositeOperation = 'lighter'
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const c = this.tier === 'SS' ? (i % 2 ? '255, 211, 106' : '242, 80, 101') : '255, 211, 106'
      const g = ctx.createLinearGradient(0, 0, Math.cos(a) * R, Math.sin(a) * R)
      g.addColorStop(0, `rgba(${c}, ${0.2 * this.rays})`)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a - 0.07) * R, Math.sin(a - 0.07) * R)
      ctx.lineTo(Math.cos(a + 0.07) * R, Math.sin(a + 0.07) * R)
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  // 픽셀 번개 — 흰 심(굵기 w) + 등급 색 테두리 픽셀, 바깥은 부드러운 빛
  private pixelBolt(pts: Float32Array, intensity: number, color: [number, number, number], w: number, reveal = 1) {
    drawPixelBolt(this.ctx, pts, intensity, color, w, reveal)
  }

  private drawBolt(b: Bolt) {
    if (b.age < b.delay) return
    const age = b.age - b.delay
    const leader = age < LEADER_S
    const reveal = leader ? clamp01(age / LEADER_S) : 1
    const I = leader ? 0.55 : clamp01(pulseValue(b.pulses, age) + Math.exp(-(age - LEADER_S) / 0.3) * 0.25)
    if (I < 0.01) return
    this.pixelBolt(b.pts, I, b.color, b.w, reveal)
    for (const br of b.branches) this.pixelBolt(br, I * 0.6, b.color, 1, reveal)
    if (!leader) this.glowAt(b.tx, b.ty, this.AH * 0.3 * b.scale, `rgba(${b.color[0]}, ${b.color[1]}, ${b.color[2]}, ${I * 0.35})`)
  }

  private drawMotes() {
    if (!this.motes.length) return
    const { ctx } = this
    ctx.globalCompositeOperation = 'lighter'
    for (const m of this.motes) {
      ctx.fillStyle = `rgba(${m.c[0]}, ${m.c[1]}, ${m.c[2]}, ${0.95 * (1 - m.t / m.life)})`
      ctx.fillRect(Math.round(m.x), Math.round(m.y), 1, 1)
    }
    ctx.globalCompositeOperation = 'source-over'
  }
}
