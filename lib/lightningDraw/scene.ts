/*
 * 번개 추첨 연출의 장면 데이터 — 피규어 진열장 배경, 칸별 캐릭터 배치, 먹구름(스포트라이트) 동선, 번개 모양.
 * 같은 seed(응모 상품 ID)면 누가 봐도 같은 장면이 나오도록 전부 시드 난수로 만든다.
 * 연출은 이미 정해진 당첨 결과를 보여주기만 한다 — 여기서 당첨자를 고르지 않는다.
 */

import { AVATAR_FEET_ROW, AVATAR_H as AVATAR_H_PX, AVATAR_TOP_PAD, AVATAR_W, DEFAULT_AVATAR, avatarKey, composeAvatar, type AvatarConfig } from '@/lib/avatar/compose'
import { drawAura, type AuraAnchor } from '@/lib/avatar/auras'
import { drawBack } from '@/lib/avatar/backs'
import { AVATAR_SHOP_ITEMS } from '@/lib/avatar/shopItems'
import { drawFloatingItem, floatingSize, isFloatingItem } from '@/lib/avatar/floatingItems'

export const WORLD_W = 208
export const WORLD_H = 156
// 먹구름이 떠 있는 천장 높이 (월드 y, 구름 가운데) — 진열장 위
export const CLOUD_Y = 13

type Rng = () => number

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 프레임마다 다시 계산해도 같은 값이 나오는 0~1 해시 (빗줄기, 불꽃 등)
export function hash01(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

function lerpNum(a: number, b: number, k: number): number {
  return a + (b - a) * k
}

function pick<T>(rng: Rng, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]
}

// ── 아바타 ──

export interface AvatarLook {
  skin: string
  hair: string
  shirt: string
  pants: string
  longHair: boolean
}

export interface CastMember {
  x: number // 발 위치
  y: number
  look: AvatarLook
  // 실제 응모자를 세웠으면 그 사람의 응모 번호와 마이페이지 캐릭터(저장 안 했으면 null → look으로 그림)
  entryNumber?: number
  avatar?: AvatarConfig | null
  ticketCount?: number
  nickname?: string | null
  isMe: boolean
  isWinner: boolean
  phase: number // 숨쉬기/눈깜빡임 타이밍을 사람마다 어긋나게
}

const SKINS = ['#f5d3b3', '#eab890', '#c99066', '#8f5b3c'] as const
const HAIRS = ['#2b2118', '#5a3a22', '#c9a063', '#1f1f2e', '#a83f3a', '#ece4d4'] as const
const SHIRTS = ['#4a7fd6', '#e3a33a', '#46b37b', '#9a6fd8', '#e0e0e0', '#39a6b3', '#e872a0', '#6b7280'] as const
const PANTS = ['#2d3a5c', '#3b3b44', '#5c4630', '#26303a'] as const

function randomLook(rng: Rng): AvatarLook {
  return {
    skin: pick(rng, SKINS),
    hair: pick(rng, HAIRS),
    shirt: pick(rng, SHIRTS),
    pants: pick(rng, PANTS),
    longHair: rng() < 0.4,
  }
}

// ── 캐릭터 ──
// 마이페이지 아바타 그림(발판을 뗀 38×37칸)을 장면보다 3배 촘촘하게 그린다 — 그림 1칸 = 장면 1/3칸.
// 그래서 장면 배치는 그대로인데 캐릭터는 꾸미기 화면과 같은 그림으로 보인다.
// 장면을 그리는 캔버스는 화면 해상도이거나(쿠지) 3배 큰 캔버스여야(추첨) 그림 칸이 뭉개지지 않는다.
export const AVATAR_SCALE = 3
const SPRITE_W = AVATAR_W / AVATAR_SCALE
const SPRITE_H = AVATAR_H_PX / AVATAR_SCALE
// 발 위치(m.y) 기준 머리 꼭대기까지 높이 — 이름표·번개가 이 위로 간다
export const AVATAR_H = 9
// 발바닥(그림의 발 행 아래 끝)이 칸마다 깔린 금테 받침대 윗면(발 위치 + 1칸)에 닿게 세운다
const FEET_FROM_TOP = (AVATAR_FEET_ROW + 1) / AVATAR_SCALE
const PEDESTAL_TOP = 1

// 캐릭터 그림을 설정·색칠별로 한 번만 만든다 (tint: 번개 번쩍임·당첨 테두리용 단색 실루엣)
const sprites = new Map<string, HTMLCanvasElement>()
function avatarSprite(config: AvatarConfig, tint: string | null, blink = false): HTMLCanvasElement {
  // 따로 떠 있는 소품(네잎클로버 등)은 그림에서 빼고 drawAvatarEffects가 캐릭터 옆에 띄운다
  if (isFloatingItem(config.held)) config = { ...config, held: undefined }
  const key = avatarKey(config) + (tint ?? '') + (blink ? '-b' : '')
  let c = sprites.get(key)
  if (!c) {
    c = document.createElement('canvas')
    c.width = AVATAR_W
    c.height = AVATAR_H_PX
    const g = c.getContext('2d')!
    g.putImageData(new ImageData(composeAvatar(config, { blink }), AVATAR_W, AVATAR_H_PX), 0, 0)
    if (tint) {
      g.globalCompositeOperation = 'source-atop'
      g.fillStyle = tint
      g.fillRect(0, 0, AVATAR_W, AVATAR_H_PX)
    }
    sprites.set(key, c)
  }
  return c
}


export interface AvatarDrawOptions {
  lift?: number // 위로 뜬 높이 (점프, 숨쉬기)
  blink?: boolean
  zap?: 0 | 1 | null // 번개 맞은 직후 번쩍임 (두 색을 번갈아)
  outline?: string
  flicker?: boolean // 손에 든 무기의 불꽃 같은 깜빡이는 색을 바꿔 칠할 차례
}


// 오라·등 장식 — 캐릭터 그림 좌표(38×37칸)로 그린다. 캐릭터 방(AvatarRoom)과 같은 기준점
const EFFECT_ANCHOR: AuraAnchor = { cx: AVATAR_W / 2, headY: 11 + AVATAR_TOP_PAD, feetY: AVATAR_FEET_ROW }
const auraOf = new Map(AVATAR_SHOP_ITEMS.filter(i => i.aura).map(i => [i.id, i.aura!]))
const backOf = new Map(AVATAR_SHOP_ITEMS.filter(i => i.back).map(i => [i.id, i.back!]))

export function hasAvatarEffects(m: CastMember): boolean {
  return !!m.avatar && (auraOf.has(m.avatar.aura ?? '') || backOf.has(m.avatar.back ?? '') || isFloatingItem(m.avatar.held))
}

// 떠 있는 소품 자리 — 캐릭터 방과 같게 오른쪽 어깨 옆, 머리 높이 가운데
const FLOAT_X = 29

// 캐릭터의 오라·등 장식. layer 'back'은 모든 캐릭터를 그리기 전에, 'front'는 다 그린 뒤에 부른다
// (옆 사람 오라가 내 캐릭터를 덮지 않게). lift는 drawAvatar에 준 값과 같게.
export function drawAvatarEffects(ctx: CanvasRenderingContext2D, m: CastMember, layer: 'back' | 'front', t: number, lift = 0) {
  if (!m.avatar) return
  const aura = auraOf.get(m.avatar.aura ?? '')
  const back = backOf.get(m.avatar.back ?? '')
  const floating = isFloatingItem(m.avatar.held) ? m.avatar.held! : null
  if (!aura && !back && !floating) return
  ctx.save()
  ctx.translate(m.x - SPRITE_W / 2, m.y + PEDESTAL_TOP - FEET_FROM_TOP - Math.round(lift))
  ctx.scale(1 / AVATAR_SCALE, 1 / AVATAR_SCALE)
  if (layer === 'back') {
    if (aura) drawAura(ctx, aura, EFFECT_ANCHOR, t, 'back')
    if (back) drawBack(ctx, back, EFFECT_ANCHOR, t, 'back')
  } else {
    if (aura) drawAura(ctx, aura, EFFECT_ANCHOR, t, 'front')
    if (back) drawBack(ctx, back, EFFECT_ANCHOR, t, 'front')
    if (floating) drawFloatingItem(ctx, floating, FLOAT_X, EFFECT_ANCHOR.headY - Math.floor(floatingSize(floating, false).h / 2), t, false)
  }
  ctx.restore()
}

export function drawAvatar(ctx: CanvasRenderingContext2D, m: CastMember, opts: AvatarDrawOptions = {}) {
  const lift = Math.round(opts.lift ?? 0)
  // 캐릭터를 안 꾸민 사람도 같은 그림으로 — 머리 모양만 사람마다 다르게
  const config = m.avatar ?? { ...DEFAULT_AVATAR, hair: m.look.longHair ? 'buns' : 'short' }
  const x = m.x - SPRITE_W / 2
  const y = m.y + PEDESTAL_TOP - FEET_FROM_TOP - lift
  const prevSmoothing = ctx.imageSmoothingEnabled
  ctx.imageSmoothingEnabled = false

  // 그림자는 받침대 금테에 붙어 있고, 몸만 뜬다
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)'
  ctx.fillRect(m.x - 3, m.y + PEDESTAL_TOP, 6, 1)

  // 당첨 테두리 — 같은 실루엣을 그림 1칸씩 사방으로 밀어 깐 뒤 그 위에 그린다
  if (opts.outline && opts.zap == null) {
    const ring = avatarSprite(config, opts.outline)
    const d = 1 / AVATAR_SCALE
    for (const [dx, dy] of [[-d, 0], [d, 0], [0, -d], [0, d]]) ctx.drawImage(ring, x + dx, y + dy, SPRITE_W, SPRITE_H)
  }
  const tint = opts.zap == null ? null : opts.zap === 0 ? '#ffffff' : '#ffe66b'
  ctx.drawImage(avatarSprite(config, tint, !!opts.blink && tint == null), x, y, SPRITE_W, SPRITE_H)
  ctx.imageSmoothingEnabled = prevSmoothing
}

// ── 먹구름 ──

export function buildCloudSprites(): { dark: HTMLCanvasElement; lit: HTMLCanvasElement } {
  const w = 46
  const h = 26
  const blobs: [number, number, number][] = [[12, 15, 9], [23, 11, 11], [34, 15, 9], [18, 18, 7], [29, 18, 7]]
  const inside = (x: number, y: number) => blobs.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r)
  const paint = (top: string, mid: string, bottom: string, edge: string) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const ctx = c.getContext('2d')!
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (inside(x, y)) {
          ctx.fillStyle = y < 9 ? top : y > 19 ? bottom : mid
        } else if (inside(x - 1, y) || inside(x + 1, y) || inside(x, y - 1) || inside(x, y + 1)) {
          ctx.fillStyle = edge
        } else continue
        ctx.fillRect(x, y, 1, 1)
      }
    }
    return c
  }
  return {
    dark: paint('#6a7086', '#474c5e', '#2c303d', '#1a1d26'),
    lit: paint('#f2f4ff', '#c4cae6', '#949cbe', '#5c6384'),
  }
}

// ── 피규어 진열장 + 배치 ──
//
// 어두운 매장 벽 앞의 큰 유리 진열장. 응모자 수에 맞춰 칸 수를 정하고, 각 칸의 금테 받침대 위에 캐릭터가 피규어처럼 선다.
// 진열장 위 천장 쪽에 먹구름이 떠서, 스포트라이트로 선반을 훑다가 번개를 내리꽂는다.

export interface Scene {
  base: HTMLCanvasElement // 매장 벽 + 진열장 + 선반 + 받침대 (피규어 뒤)
  front: HTMLCanvasElement // 진열장 앞유리 반사광 (피규어 위에 겹친다)
  cast: CastMember[]
  me: CastMember | null // 보는 사람의 캐릭터 (응모자가 아니거나 자리가 모자라 못 섰으면 null)
  winner: CastMember
  cloudStops: CastMember[] // 먹구름(스포트라이트)이 들르는 순서 (마지막이 번개 직전에 멈추는 사람)
  fakeTarget: CastMember | null // 구름은 이 사람 위에 있는데 번개는 당첨자에게 꺾여 가는 반전 (없으면 null)
  bolt: { x: number; y: number }[][] // [본줄기, 곁가지...]
}

export interface SceneEntrant {
  entryNumber: number
  avatar: AvatarConfig | null
  ticketCount?: number // 산 응모권 장수 — 2장 이상이면 머리 위에 ×N
  nickname?: string | null // 당첨되면 이름표에 띄운다
}

// 진열장 안쪽 영역 (월드 좌표)
const CAB_X0 = 12
const CAB_X1 = WORLD_W - 12
const CAB_Y0 = 32
const CAB_Y1 = WORLD_H - 8
const MAX_COLS = 11
const MAX_ROWS = 4

/*
 * 장면은 seed(상품 ID)와 응모자 목록·당첨 번호만으로 정해진다 — 보는 사람이 누구든 같은 칸에 같은 사람이 서고,
 * 구름도 같은 길로 가서 같은 곳에 번개가 떨어진다. myEntryNumber는 배치가 끝난 뒤 "나"를 찾는 데만 쓴다.
 */
export function buildScene(
  seed: number,
  opts: {
    entrants: SceneEntrant[]
    winnerEntryNumber: number
    myEntryNumber?: number
  },
): Scene {
  const rng = mulberry32(seed * 7919 + 17)
  const W = WORLD_W
  const H = WORLD_H

  // 칸 배치 — 사람 수에 맞춰 가로로 긴 격자 (최대 11칸 × 4단)
  const n = Math.max(1, opts.entrants.length)
  const rows = Math.min(MAX_ROWS, Math.max(1, Math.ceil(Math.sqrt(n / 2.75))))
  const cols = Math.min(MAX_COLS, Math.max(3, Math.ceil(n / rows)))
  const innerW = CAB_X1 - CAB_X0
  const innerH = CAB_Y1 - CAB_Y0
  const slotW = Math.min(26, Math.floor(innerW / cols))
  const rowH = Math.min(36, Math.floor(innerH / rows))
  const gridX0 = Math.round(CAB_X0 + (innerW - slotW * cols) / 2)
  const gridY0 = Math.round(CAB_Y0 + (innerH - rowH * rows) / 2)
  const spots: { x: number; y: number }[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) spots.push({ x: gridX0 + c * slotW + Math.floor(slotW / 2), y: gridY0 + (r + 1) * rowH - 6 })
  }

  // ── 배경 그리기 ──
  const base = document.createElement('canvas')
  base.width = W
  base.height = H
  const b = base.getContext('2d')!
  const fill = (color: string, x: number, y: number, w = 1, h = 1) => { b.fillStyle = color; b.fillRect(x, y, w, h) }

  // 매장 벽 — 아래로 갈수록 살짝 밝아지는 어두운 벽 + 은은한 세로 무늬
  const wall = ['#0c0b11', '#0f0e15', '#121119', '#15141d']
  for (let y = 0; y < H; y++) fill(wall[Math.min(wall.length - 1, Math.floor(y / 40))], 0, y, W, 1)
  for (let x = 0; x < W; x += 6) { b.globalAlpha = 0.25; fill('#1a1822', x, 0, 1, H); b.globalAlpha = 1 }
  // 바닥
  fill('#08070b', 0, H - 6, W, 6)

  // 진열장 몸체 — 검은 틀 + 금테
  const fx0 = CAB_X0 - 4
  const fy0 = CAB_Y0 - 6
  const fw = CAB_X1 - CAB_X0 + 8
  const fh = CAB_Y1 - CAB_Y0 + 9
  fill('#26232f', fx0, fy0, fw, fh)
  fill('#3a3644', fx0, fy0, fw, 1)
  fill('#c29d58', fx0 + 1, fy0 + 1, fw - 2, 1)
  // 뒤판
  const back = ['#17151f', '#1b1924', '#1f1d29']
  for (let y = CAB_Y0 - 3; y < CAB_Y1; y++) fill(back[Math.min(back.length - 1, Math.floor((y - CAB_Y0) / 40))], CAB_X0 - 1, y, innerW + 2, 1)
  // 진열장 안쪽 위 조명 띠
  fill('#fff3d6', CAB_X0 + 6, CAB_Y0 - 3, innerW - 12, 1)
  b.globalAlpha = 0.18
  fill('#ffe9b8', CAB_X0 + 2, CAB_Y0 - 2, innerW - 4, 3)
  b.globalAlpha = 1

  // 선반 + 칸마다 금테 받침대
  for (let r = 0; r < rows; r++) {
    const shelfY = gridY0 + (r + 1) * rowH - 4
    fill('#3a3644', CAB_X0, shelfY, innerW, 1)
    fill('#2c2936', CAB_X0, shelfY + 1, innerW, 2)
    b.globalAlpha = 0.5
    fill('#5a5568', CAB_X0, shelfY, innerW, 1)
    b.globalAlpha = 1
    // 선반 아래 그림자
    b.globalAlpha = 0.35
    fill('#000000', CAB_X0, shelfY + 3, innerW, 2)
    b.globalAlpha = 1
  }
  // 진열장 옆 기둥 그림자
  b.globalAlpha = 0.4
  fill('#000000', CAB_X0 - 1, CAB_Y0 - 3, 2, innerH + 3)
  fill('#000000', CAB_X1 - 1, CAB_Y0 - 3, 2, innerH + 3)
  b.globalAlpha = 1

  // ── 앞유리 반사광 (피규어 위에 겹친다) ──
  const front = document.createElement('canvas')
  front.width = W
  front.height = H
  const f = front.getContext('2d')!
  f.fillStyle = '#ffffff'
  // 유리 반사 — 위쪽 모서리에 짧고 굵게 (길고 가늘면 긁힌 자국처럼 보인다)
  const glint = (x0: number, len: number, width: number, alpha: number) => {
    f.globalAlpha = alpha
    for (let i = 0; i < len; i++) f.fillRect(x0 + Math.floor(i * 0.5), CAB_Y0 - 2 + i, width, 1)
  }
  glint(CAB_X0 + 6, 14, 3, 0.06)
  glint(CAB_X0 + 12, 8, 2, 0.05)
  glint(CAB_X1 - 22, 10, 2, 0.04)
  f.globalAlpha = 1
  // 앞 틀 (유리 테두리)
  f.fillStyle = '#26232f'
  f.fillRect(fx0, CAB_Y1, fw, 3)
  f.fillStyle = '#c29d58'
  f.fillRect(fx0 + 1, CAB_Y1, fw - 2, 1)

  // ── 응모자 배치: 당첨자를 먼저 한 칸에, 나머지는 시드로 섞어 남은 칸에 ──
  // 응모 번호 순으로 정렬한 뒤 섞으므로, 목록을 받은 순서와 상관없이 누구에게나 같은 배치가 나온다.
  const entrants = [...opts.entrants].sort((a, b) => a.entryNumber - b.entryNumber)
  const winnerEntrant = entrants.find(e => e.entryNumber === opts.winnerEntryNumber)
    ?? { entryNumber: opts.winnerEntryNumber, avatar: null }
  const others = entrants.filter(e => e !== winnerEntrant)
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[others[i], others[j]] = [others[j], others[i]]
  }
  const freeSpots = [...spots]
  const winnerSpot = pick(rng, freeSpots)
  freeSpots.splice(freeSpots.indexOf(winnerSpot), 1)

  const toMember = (spot: { x: number; y: number }, e: SceneEntrant): CastMember => ({
    x: spot.x,
    y: spot.y,
    // 캐릭터를 꾸미지 않은 사람은 응모 번호로 정한 임시 착장 — 누가 봐도 같은 모습
    look: randomLook(mulberry32(seed * 131 + e.entryNumber * 7)),
    entryNumber: e.entryNumber,
    avatar: e.avatar,
    ticketCount: e.ticketCount,
    nickname: e.nickname,
    isMe: false,
    isWinner: false,
    phase: Math.floor(hash01(seed + e.entryNumber * 31) * 4000),
  })
  const winner = toMember(winnerSpot, winnerEntrant)
  winner.isWinner = true
  // 칸이 모자라면(응모자가 아주 많을 때) 뒤로 섞인 사람은 서지 못한다. 당첨자는 항상 선다.
  const cast: CastMember[] = [winner, ...freeSpots.slice(0, others.length).map((spot, i) => toMember(spot, others[i]))]

  const me = opts.myEntryNumber == null ? null : cast.find(m => m.entryNumber === opts.myEntryNumber) ?? null
  if (me) me.isMe = true

  // 피규어가 선 칸에만 금테 받침대 (빈 칸은 선반만)
  for (const m of cast) {
    fill('#e3b341', m.x - 5, m.y + 1, 11, 1)
    fill('#1d1b24', m.x - 5, m.y + 2, 11, 1)
  }

  // 반전: 가끔은 구름이 근처 다른 피규어 위에서 충전하다가 번개를 옆으로 꺾어 진짜 당첨자에게 쏜다.
  const distTo = (a: CastMember, c: CastMember) => Math.sqrt((a.x - c.x) ** 2 + (a.y - c.y) ** 2)
  const fakeCandidates = cast.filter(m => m !== winner && distTo(m, winner) >= 14 && distTo(m, winner) <= 60)
  let fakeTarget: CastMember | null = null
  if (fakeCandidates.length > 0 && rng() < 0.4) fakeTarget = pick(rng, fakeCandidates)
  const hoverTarget = fakeTarget ?? winner

  // 스포트라이트 동선: 먼 피규어 → 다른 피규어 → 마지막으로 멈추는 피규어
  const decoyPool = cast.filter(m => m !== winner && m !== hoverTarget)
  const far = [...decoyPool].sort((a, c) => distTo(c, hoverTarget) - distTo(a, hoverTarget))
  const cloudStops: CastMember[] = []
  if (far.length > 0) cloudStops.push(pick(rng, far.slice(0, Math.max(1, Math.ceil(far.length / 2)))))
  const second = decoyPool.filter(m => !cloudStops.includes(m))
  if (second.length > 0) cloudStops.push(pick(rng, second))
  cloudStops.push(hoverTarget)

  // 번개: 천장의 구름 밑에서 유리를 뚫고 당첨 피규어 머리까지 지그재그 + 곁가지 (반전이면 비스듬히 꺾여 내려간다)
  const top = { x: hoverTarget.x, y: CLOUD_Y + 10 }
  const end = { x: winner.x, y: winner.y - AVATAR_H - 1 }
  const len = Math.sqrt((end.x - top.x) ** 2 + (end.y - top.y) ** 2)
  const steps = Math.max(6, Math.round(len / 7))
  // 진행 방향에 수직으로 흔들어야 비스듬한 번개도 지그재그로 보인다
  const nx = -(end.y - top.y) / len
  const ny = (end.x - top.x) / len
  const main = [top]
  for (let i = 1; i < steps; i++) {
    const k = i / steps
    const jitter = (rng() - 0.5) * 9
    main.push({ x: Math.round(lerpNum(top.x, end.x, k) + nx * jitter), y: Math.round(lerpNum(top.y, end.y, k) + ny * jitter) })
  }
  main.push(end)
  const fork = main[2]
  const dir = rng() < 0.5 ? -1 : 1
  const branch = [fork, { x: fork.x + dir * 4, y: fork.y + 4 }, { x: fork.x + dir * 6, y: fork.y + 9 }]

  return { base, front, cast, me, winner, cloudStops, fakeTarget, bolt: [main, branch] }
}

// ── 픽셀 도형 도우미 ──

export function plotLine(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, size = 1) {
  let x = Math.round(x0)
  let y = Math.round(y0)
  const tx = Math.round(x1)
  const ty = Math.round(y1)
  const dx = Math.abs(tx - x)
  const dy = -Math.abs(ty - y)
  const sx = x < tx ? 1 : -1
  const sy = y < ty ? 1 : -1
  let err = dx + dy
  const off = Math.floor(size / 2)
  for (;;) {
    ctx.fillRect(x - off, y - off, size, size)
    if (x === tx && y === ty) break
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x += sx }
    if (e2 <= dx) { err += dx; y += sy }
  }
}

export function fillPixelEllipse(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number) {
  const ry0 = Math.round(ry)
  for (let y = -ry0; y <= ry0; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))))
    if (half > 0) ctx.fillRect(Math.round(cx) - half, Math.round(cy) + y, half * 2 + 1, 1)
  }
}

export function strokePixelCircle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const steps = Math.max(12, Math.round(r * 7))
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r * 0.6), 1, 1)
  }
}
