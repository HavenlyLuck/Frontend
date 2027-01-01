// 아바타 설정(JSON) → 픽셀 합성. 브라우저 API를 쓰지 않는 순수 함수라
// 미리보기 스크립트나 다른 캔버스에서도 그대로 재사용할 수 있다.
//
// 그림은 hd.ts — 기본 캐릭터(똥머리·흰 티) 위에 하의·신발·상의·머리·모자·소품 층을 차례로 덮어 그린다.
// 원본 그림에는 잔디 발판이 붙어 있어서, 여기서 발판을 떼고 캐릭터만 남긴다 (stripTile).

import { HD_BASE, HD_ITEMS, HD_PALETTE, HD_W } from './hd'
import { HD_EXTRA_ITEMS, HD_EXTRA_PALETTE, HD_EXTRA_TOP } from './hdExtra'
import { HAT_VARIANTS } from './hatVariants'
import { DEFAULT_SKIN, SKIN_TONES } from './skins'
import { AVATAR_SHOP_ITEMS, HAIRS, LAYER_ORDER, WEAR_SLOTS, type HairId, type WearSlot } from './shopItems'

export type { HairId, WearSlot }
export { WEAR_SLOTS }

export interface AvatarConfig {
  v: 3
  hair: HairId // 무료 머리 모양 (hairItem을 입으면 가려진다)
  // 칸마다 착용한 쌀포인트 상점 아이템 id (shopItems.ts). 없으면 기본 그림 그대로
  hairItem?: string
  set?: string // 세트 — 입으면 상의·하의·모자 대신 세트 그림을 그린다
  skin?: string // 피부색 아이템 (skins.ts) — 없으면 기본 피부
  top?: string
  bottom?: string
  hat?: string
  shoes?: string
  held?: string
  back?: string // 등 장식 — 그림 층이 아니라 캐릭터 방(AvatarRoom)에서 따로 그린다
  aura?: string // 오라 — 그림 층이 아니라 캐릭터 방(AvatarRoom)에서 따로 그린다
  background?: string
}

// 발판을 뗀 캐릭터 그림 크기 — 37행(0~36)까지가 캐릭터, 그 아래는 원본의 잔디 발판이라 버린다
export const AVATAR_W = HD_W
// 그림 틀 위쪽 여유 — 높은 모자·위로 솟은 머리(변환 도구로 넣은 아이템)가 잘리지 않게 원래 그림 위에 6줄을 더 둔다.
// 원래 그림(발판 뗀 37줄)은 이 아래에 그대로 그린다.
export const AVATAR_TOP_PAD = HD_EXTRA_TOP
const BODY_H = 37
// 썸네일(PixelAvatar)은 몸 높이(BODY_H) 기준으로 크기를 맞추고, 위쪽 여유는 위로 삐져나오게 그린다
export const AVATAR_BODY_H = BODY_H
export const AVATAR_H = BODY_H + AVATAR_TOP_PAD
// 발 바닥 행 — 받침대·선반 위에 세울 때 기준
const BODY_FEET_ROW = 35
export const AVATAR_FEET_ROW = BODY_FEET_ROW + AVATAR_TOP_PAD

// 기본 캐릭터 = 짧은 머리 (2026-11 변경, 전엔 똥머리)
export const DEFAULT_AVATAR: AvatarConfig = { v: 3, hair: 'short' }

const HAIR_IDS = new Set<string>(HAIRS.map(h => h.id))
const FULL_HEADS = new Set<string>(AVATAR_SHOP_ITEMS.filter(i => i.fullHead).map(i => i.id))
const itemSlot = new Map(AVATAR_SHOP_ITEMS.map(i => [i.id, i.slot]))

// 서버에서 받은 값이 비었거나 예전 형식(v2)이어도 항상 그릴 수 있는 설정으로 맞춘다.
// 예전 캐릭터는 성별만 살린다: 남자 → 짧은 머리, 여자 → 똥머리 (예전 아이템은 그림이 없어 벗긴다).
export function normalizeAvatar(raw: unknown): AvatarConfig {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (src.v !== 3) return { v: 3, hair: src.gender === 'm' ? 'short' : 'buns' }
  const out: AvatarConfig = { v: 3, hair: typeof src.hair === 'string' && HAIR_IDS.has(src.hair) ? (src.hair as HairId) : 'short' }
  // 예전 "옷" 칸(outfit)에 입던 아이템은 지금 상의 칸 아이템이다
  // 없앤 칸(표정·문신·눈·입)과 없앤 아이템은 아래에서 저절로 빠진다
  const legacy: Record<string, unknown> = src.top == null && typeof src.outfit === 'string' ? { ...src, top: src.outfit } : src
  for (const slot of WEAR_SLOTS) {
    const id = legacy[slot]
    if (typeof id === 'string' && itemSlot.get(id) === slot) out[slot] = id
  }
  return out
}

// 아이템을 입히거나(id) 벗긴다(undefined).
export function withItem(c: AvatarConfig, slot: WearSlot, id: string | undefined): AvatarConfig {
  const next = { ...c }
  if (id == null) delete next[slot]
  else next[slot] = id
  return next
}

// 캐시 키로 쓰는 짧은 문자열. 순서가 고정이라 같은 설정이면 항상 같은 값이 나온다.
export function avatarKey(c: AvatarConfig): string {
  return [c.v, c.hair, ...WEAR_SLOTS.map(slot => c[slot] ?? 'x')].join('-')
}

// 겹쳐 그릴 층 (뒤 → 앞). blink면 얼굴까지 바꾸는 머리 바로 위에 감은 눈 층을 얹는다 (모자·소품은 그 위에 그대로 덮인다)
function layersOf(c: AvatarConfig, blink = false): string[][] {
  // 상점 머리를 입었으면 무료 머리 모양 대신 그 머리를 그린다
  const hair = c.hairItem ?? HAIRS.find(h => h.id === c.hair)?.layer
  // 세트를 입었으면 상의 자리에 세트 옷, 모자 자리에 세트 머리 장식을 그리고 상의·하의·모자는 가린다
  const ids = LAYER_ORDER.map(slot => {
    if (slot === 'hairItem') return hair
    if (c.set) {
      if (slot === 'bottom') return undefined
      if (slot === 'top') return c.set
      if (slot === 'hat') return `${c.set}-head`
    }
    return c[slot]
  })
  // 상점 머리 위에 모자를 쓰면 머리 모양에 맞춰 모자를 올리거나, 모자 속에 들어갈 머리를 지운다 (fitHat)
  const hatId = ids[LAYER_ORDER.indexOf('hat')]
  const fit = c.hairItem && hatId && ITEMS[c.hairItem] && ITEMS[hatId] ? fitHat(c.hairItem, hatId) : null
  const rowsOf = (id: string) => (fit && id === c.hairItem ? fit.hair : fit && id === hatId ? fit.hat : ITEMS[id])
  return ids
    .filter((id): id is string => !!id && !!ITEMS[id])
    .flatMap(id => [rowsOf(id), ...(blink && FULL_HEAD_BLINK[id] ? [FULL_HEAD_BLINK[id]] : [])])
    .filter((rows): rows is string[] => !!rows)
}

// ── 상점 머리 + 모자 맞추기 ──
// 모자 그림은 기본 머리 높이에 맞춰 그려져 있어서, 더 높은 머리(불꽃 갈기·원뿔)에 그대로 쓰면 묻히거나 뜬다.
// 머리 그림에서 꼭대기 높이를 재서 모자를 그만큼 올리고(top·band), 덮는 모자(cover)는 모자 위로 튀어나온 머리를 지운다.
// 새 머리를 넣어도 따로 적을 것이 없다. 안 맞는 조합만 머리 아이템의 hideHats에 적는다 (shopItems.ts)
const CROWN_COLS: [number, number] = [15, 22] // 머리 꼭대기를 재는 가운데 열 (옆으로 뻗은 머리카락은 안 센다)
// 머리띠가 걸치는 머리 폭 (열 하나씩) — 이 중 가장 덜 높아진 열만큼 올린다
const BAND_COLS: [number, number][] = Array.from({ length: 14 }, (_, i) => [12 + i, 12 + i])
const isInk = (ch: string | undefined) => !!ch && ch !== '.' && ch !== '-'
function topRow(rows: string[], cols: [number, number] = [0, HD_W - 1]): number {
  for (let y = 0; y < rows.length; y++) for (let x = cols[0]; x <= cols[1]; x++) if (isInk(rows[y][x])) return y
  return rows.length
}
const HAT_FIT = new Map(AVATAR_SHOP_ITEMS.filter(i => i.hatFit).map(i => [i.id, i.hatFit!]))
const HIDE_HATS = new Map(AVATAR_SHOP_ITEMS.filter(i => i.hideHats).map(i => [i.id, new Set(i.hideHats)]))

// 이 머리에서 이 모자가 숨겨지는지 — 꾸미기 화면 안내용
export function isHatHidden(c: AvatarConfig): boolean {
  const hatId = c.set ? `${c.set}-head` : c.hat
  return !!(c.hairItem && hatId && HIDE_HATS.get(c.hairItem)?.has(c.set ?? hatId))
}

const fitCache = new Map<string, { hair: string[]; hat: string[] | null }>()
function fitHat(hairId: string, hatId: string): { hair: string[]; hat: string[] | null } {
  const key = `${hairId}|${hatId}`
  const hit = fitCache.get(key)
  if (hit) return hit
  const hair = ITEMS[hairId]
  // 이 머리 전용으로 다시 그린 모자가 있으면 그 그림을 그대로 쓴다 (hatVariants.ts)
  const own = ITEMS[`${hatId}@${hairId}`]
  const hat = own ?? ITEMS[hatId]
  const setId = hatId.endsWith('-head') ? hatId.slice(0, -'-head'.length) : null
  let out: { hair: string[]; hat: string[] | null }
  if (HIDE_HATS.get(hairId)?.has(setId ?? hatId)) {
    out = { hair, hat: null }
  } else if (HAT_FIT.get(hatId) === 'cover') {
    // 모자 위로 튀어나온 머리를 지운다 (모자 속에 눌러 넣은 모양). 밑에 깔린 기본 머리도 같이 지운다('-').
    // 지우는 높이는 세로줄마다: 모자가 걸친 줄은 그 줄의 모자 끝까지, 모자 바깥 줄은 모자 맨 아랫단(비니 귀덮개)까지.
    // (한 높이로 자르면 귀덮개가 가운데보다 길어서 비니 바로 밑 얼굴 한 줄이 지워진다)
    let brim = 0
    hat.forEach((row, y) => { if ([...row].some(isInk)) brim = y })
    const until = Array.from({ length: HD_W }, (_, x) => {
      for (let y = brim; y >= 0; y--) if (isInk(hat[y][x])) return y
      return brim
    })
    out = { hat, hair: hair.map((row, y) => [...row].map((ch, x) => (y >= until[x] || isInk(hat[y][x]) || ch === '.' ? ch : '-')).join('')) }
  } else if (own) {
    out = { hair, hat: own }
  } else {
    // 머리 꼭대기가 기본 머리보다 높은 만큼 모자를 올린다 (그림 틀 위로 넘치지 않게).
    // 얹는 장식(top)은 가운데 꼭대기에 얹고, 머리띠(band)는 머리 폭 전체가 높아진 만큼만 올린다 — 원뿔 끝에 머리띠가 뜨지 않게
    const isTop = HAT_FIT.get(hatId) === 'top'
    const cols = isTop ? [CROWN_COLS] : BAND_COLS
    const rise = Math.min(...cols.map(cs => topRow(BASE_PADDED, cs) - topRow(hair, cs)))
    const lift = Math.max(0, Math.min(rise, topRow(hat)))
    let rows = lift ? [...hat.slice(lift), ...hat.slice(0, lift).map(r => '.'.repeat(r.length))] : hat
    if (lift && isTop) rows = outlined(rows)
    out = { hair, hat: rows }
  }
  fitCache.set(key, out)
  return out
}

// 빈 칸 중 그림에 맞닿은 칸을 짙은 선(A)으로 — 금색 왕관이 금색 갈기에 묻히지 않게
function outlined(rows: string[]): string[] {
  return rows.map((row, y) => [...row].map((ch, x) => {
    if (isInk(ch)) return ch
    const near = [rows[y - 1]?.[x], rows[y + 1]?.[x], row[x - 1], row[x + 1]].some(isInk)
    return near ? 'A' : ch
  }).join(''))
}

// 배경을 깔 때 쓰는 색 (참고 그림의 연두색)
export const AVATAR_BG = '#dce594'

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const RGB: Record<string, [number, number, number]> = Object.fromEntries(Object.entries({ ...HD_PALETTE, ...HD_EXTRA_PALETTE }).map(([k, v]) => [k, hexToRgb(v)]))

// ── 잔디 발판 떼기 ──
// 원본 그림은 29행부터 다리와 잔디 발판이 겹친다. 다리는 가운데(14~23열)에만 있고, 발판은 초록 잔디·흙색이다.
const LEG_ROW = 29
const LEG_COLS: [number, number] = [14, 23]
const ITEM_COLS: [number, number] = [13, 25] // 부츠처럼 발판 쪽으로 조금 넓게 내려오는 아이템
const isGrass = (ch: string) => {
  const c = RGB[ch]
  if (!c) return false
  const [r, g, b] = c
  return r + g + b >= 260 && g >= r - 5 && g > b + 20
}
function stripTile(rows: string[], item: boolean): string[] {
  const [c0, c1] = item ? ITEM_COLS : LEG_COLS
  return rows.slice(0, BODY_H).map((row, y) => {
    if (y < LEG_ROW || (item && y < LEG_ROW + 2)) return row // 손에 든 꽃다발처럼 옆으로 나온 건 그대로
    if (!item && y > BODY_FEET_ROW) return '.'.repeat(row.length)
    return [...row].map((ch, x) => (x >= c0 && x <= c1 && ch !== '-' && !isGrass(ch) ? ch : '.')).join('')
  })
}
const BASE = stripTile(HD_BASE, false)
// 오른손 옆에 세워 든 토벌봉 · 손을 얹은 큰 도토리 — 아래 끝이 발바닥 높이(35행)까지 내려와 발판 자리에 걸친다.
// 손으로 그린 층이라 잔디가 섞여 있지 않아 발판 떼기를 건너뛴다 (떼면 무릎 아래가 잘린다)
const NO_STRIP_ITEMS = new Set(['held-chiikawa-stick', 'held-hachiware-stick', 'held-usagi-stick', 'held-acorn', 'set-snowman', 'set-snowman-head', 'set-snowman-head@hair-lion-mane', 'set-snowman-head@hair-giyoung', 'set-snowman-head@hair-cone-head', 'set-snowman-head@hair-monster', 'set-snowman-head@hair-alien'])
// 아이템 층은 모두 위쪽 여유까지 포함한 줄 수(AVATAR_H)로 맞춰 둔다 — hd.ts 아이템은 위쪽 여유가 비어 있고,
// 변환 도구 아이템(hdExtra.ts)은 맨 위 HD_EXTRA_TOP줄이 위쪽 여유 자리다
const EMPTY_TOP = Array.from({ length: AVATAR_TOP_PAD }, () => '.'.repeat(HD_W))
const ITEMS: Record<string, string[]> = {
  ...Object.fromEntries(Object.entries(HD_ITEMS).map(([id, rows]) => [id, [...EMPTY_TOP, ...stripTile(rows, true)]])),
  ...Object.fromEntries(Object.entries(HD_EXTRA_ITEMS).map(([id, rows]) => [id, [
    ...rows.slice(0, HD_EXTRA_TOP),
    ...(NO_STRIP_ITEMS.has(id) ? rows.slice(HD_EXTRA_TOP, HD_EXTRA_TOP + BODY_H) : stripTile(rows.slice(HD_EXTRA_TOP), true)),
  ]])),
}
// 머리 전용 모자 그림 — 위쪽 여유까지 적혀 있고, 모자 아래는 빈 줄로 채운다
for (const [id, rows] of Object.entries(HAT_VARIANTS)) ITEMS[id] = [...rows, ...Array.from({ length: AVATAR_H - rows.length }, () => '.'.repeat(HD_W))]
const BASE_PADDED = [...EMPTY_TOP, ...BASE]

// 눈 칸 (그림 좌표) — 양쪽 눈이 세로 4칸씩. 깜빡일 땐 위아래 칸을 피부색으로 덮고 한 줄만 남겨 감은 눈으로 만든다.
const EYE_COLUMNS = [15, 22]
const EYE_ROWS = [13, 14, 15, 16].map(y => y + AVATAR_TOP_PAD)
const EYE_CLOSED_ROW = 15 + AVATAR_TOP_PAD
const SKIN = hexToRgb(DEFAULT_SKIN)

// 얼굴까지 바꾸는 머리(원뿔·괴물·외계인)의 감은 눈 — 머리마다 눈 모양이 달라 고칠 칸을 따로 적는다.
// [원래 그림 행, 시작 열, 덮어쓸 글자들] ('.'은 그대로 둔다)
function blinkLayer(edits: [number, number, string][]): string[] {
  const rows = Array.from({ length: AVATAR_H }, () => [...'.'.repeat(HD_W)])
  for (const [y, x, s] of edits) [...s].forEach((ch, i) => { if (ch !== '.') rows[y + AVATAR_TOP_PAD][x + i] = ch })
  return rows.map(r => r.join(''))
}
// 외계인 — 큰 까만 눈(8~14행)과 눈 테두리를 초록 피부로 덮고 가운데(11행) 한 줄만 남겨 가늘게 감은 눈으로.
// 머리 바깥선(옆이 투명한 칸)은 그대로 두고, 눈이 머리 끝에 닿은 칸은 바깥선으로 막는다
function alienBlink(): [number, number, string][] {
  const head = ITEMS['hair-alien']
  if (!head) return []
  const edits: [number, number, string][] = []
  const open = (row: string, x: number) => x < 0 || x >= row.length || row[x] === '.' || row[x] === '-'
  for (let y = 8; y <= 14; y++) {
    const row = head[y + AVATAR_TOP_PAD]
    ;[...row].forEach((ch, x) => {
      const edge = open(row, x - 1) || open(row, x + 1)
      if (ch === 'd' || ch === 'O') edits.push([y, x, edge ? 'A' : y === 11 ? 'd' : 'ε'])
      else if (ch === 'A' && !edge) edits.push([y, x, 'ε'])
    })
  }
  return edits
}
const FULL_HEAD_BLINK: Record<string, string[]> = {
  // 원뿔 — 윗눈꺼풀(11행)을 피부로 덮고, 눈(12행)을 한 줄 선으로
  'hair-cone-head': blinkLayer([[11, 14, 'GGG'], [11, 21, 'GGG'], [12, 14, 'DDDG'], [12, 21, 'DDD']]),
  // 고무신 머리 — 눈동자 위아래(14·16행)를 피부로 덮고, 가운데(15행)만 한 줄 선으로 남긴다 (눈이 아래로 쏠려 보이지 않게)
  'hair-giyoung': blinkLayer([[14, 15, 'G'], [16, 15, 'G'], [15, 14, 'DDD'], [14, 22, 'G'], [16, 22, 'G'], [15, 21, 'DDD']]),
  // 괴물 — 노란 눈알(10행)을 짙은 눈꺼풀 색으로
  'hair-monster': blinkLayer([[10, 13, 'γγγ'], [10, 20, 'γγγ']]),
  'hair-alien': blinkLayer(alienBlink()),
}
// 피부 아이템 id → 바꿔 칠할 피부 글자 색 (G·F·E·M)
const SKIN_RGB: Record<string, Record<string, [number, number, number]>> = Object.fromEntries(
  AVATAR_SHOP_ITEMS.filter(i => i.skin).map(i => [i.id, Object.fromEntries(Object.entries(SKIN_TONES[i.skin!]).map(([k, v]) => [k, hexToRgb(v)]))]),
)

// RGBA 픽셀 (AVATAR_W × AVATAR_H). background면 연두색 배경을 깐다. blink면 눈을 감은 모습.
export function composeAvatar(c: AvatarConfig, { background = false, blink = false } = {}): Uint8ClampedArray<ArrayBuffer> {
  const px = new Uint8ClampedArray(AVATAR_W * AVATAR_H * 4)
  const set = (x: number, y: number, rgb: [number, number, number] | null) => {
    const o = (y * AVATAR_W + x) * 4
    if (!rgb) { px[o + 3] = 0; return }
    px[o] = rgb[0]; px[o + 1] = rgb[1]; px[o + 2] = rgb[2]; px[o + 3] = 255
  }
  // 피부 아이템을 입었으면 피부 글자(G·F·E·M)만 그 피부색으로 칠한다
  const skin = c.skin ? SKIN_RGB[c.skin] : undefined
  const paint = (rows: string[]) => rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]
      if (ch === '.') continue
      set(x, y, ch === '-' ? null : (skin?.[ch] ?? RGB[ch]))
    }
  })
  paint(BASE_PADDED)
  layersOf(c, blink).forEach(paint)
  // 얼굴까지 바꾸는 머리는 위 layersOf에서 머리마다 따로 감긴다 (FULL_HEAD_BLINK)
  if (blink && !FULL_HEADS.has(c.hairItem ?? ''))for (const x of EYE_COLUMNS) for (const y of EYE_ROWS) if (y !== EYE_CLOSED_ROW) set(x, y, skin?.G ?? SKIN)
  if (background) {
    const bg = hexToRgb(AVATAR_BG)
    for (let i = 0; i < AVATAR_W * AVATAR_H; i++) if (px[i * 4 + 3] === 0) set(i % AVATAR_W, Math.floor(i / AVATAR_W), bg)
  }
  return px
}

// 샘플 화면(추첨 미리보기, 대회 데모)에 세울 아무 캐릭터
export function randomAvatar(rng: () => number): AvatarConfig {
  let c: AvatarConfig = { v: 3, hair: rng() < 0.5 ? 'short' : 'buns' }
  // 오라·등은 눈에 확 띄어서, 샘플 군중엔 가끔만 입힌다
  for (const item of AVATAR_SHOP_ITEMS) if (rng() < (item.slot === 'aura' || item.slot === 'back' ? 0.05 : 0.35)) c = withItem(c, item.slot, item.id)
  return c
}
