// 캐릭터 방 배경 — 아바타 뒤에 깔리는 픽셀 배경. 방은 96×96칸이고 칸 크기는 아바타 그림과 같다(방 1칸 = 그림 1칸).
// 기본은 "진열장"이고, 무대·밤하늘·공원·노을진 바다는 쌀포인트 상점 배경 아이템으로 판다. (노을 강가·천운 행운방은 오픈 전 정리로 지웠다)

import { hash01 } from '@/lib/lightningDraw/scene'

export type RoomBackgroundId = 'case' | 'stage' | 'night' | 'park' | 'sunset' | 'xmas' | 'fireplace'
export const DEFAULT_ROOM_BACKGROUND: RoomBackgroundId = 'case'

// 그림 파일로 된 배경 — 96×96(방과 같은 크기) 픽셀 그림을 방 전체에 깐다
const IMAGE_ROOMS: Partial<Record<RoomBackgroundId, string>> = {
  sunset: '/images/avatar-rooms/sunset-sea.png', // 아이디어 공모전 11월 5주차 3등 "노을진 바다" — 물결은 animateSunset이 움직인다
  xmas: '/images/avatar-rooms/xmas-snow.png', // 아이디어 공모전 4회차 2등 "눈 오는 크리스마스" — 눈은 animateXmas가 움직인다
  fireplace: '/images/avatar-rooms/fireplace.png', // 아이디어 공모전 4회차 3등 "양말 걸린 벽난로" — 불꽃은 animateFireplace가 움직인다
}
const roomImages = new Map<RoomBackgroundId, HTMLImageElement>()

function roomImage(id: RoomBackgroundId): HTMLImageElement | null {
  const src = IMAGE_ROOMS[id]
  if (!src || typeof Image === 'undefined') return null
  let img = roomImages.get(id)
  if (!img) {
    img = new Image()
    img.src = src
    roomImages.set(id, img)
  }
  return img
}

// 그림 파일 배경이 아직 안 불러와졌으면 false — 움직임 줄이기 설정이어도 다 불러올 때까지 다시 그린다
export function isRoomReady(id: RoomBackgroundId): boolean {
  const img = roomImage(id)
  return !img || (img.complete && img.naturalWidth > 0)
}

// ── 그리기 (방 크기 ROOM × ROOM 칸, 1칸 = 아바타 그림 1칸, t = ms) ──
// 방이 아바타보다 넉넉해서(아바타는 방 폭의 1/4쯤) 배경이 캐릭터 둘레로 시원하게 보인다

export const ROOM = 96
export const ROOM_FLOOR_Y = 90 // 바닥 윗줄 — 캐릭터 발바닥은 바로 윗줄(89행)

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) {
  ctx.fillStyle = color
  ctx.fillRect(x, y, w, h)
}

// 하늘 띠 — colors를 위에서부터 같은 높이로 나눠 깐다
function bands(ctx: CanvasRenderingContext2D, colors: string[], y0: number, y1: number) {
  const h = (y1 - y0) / colors.length
  colors.forEach((c, i) => rect(ctx, c, 0, Math.round(y0 + i * h), ROOM, Math.round(y0 + (i + 1) * h) - Math.round(y0 + i * h)))
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, big: boolean) {
  const cx = Math.round(x)
  if (big) {
    rect(ctx, '#ffffff', cx + 5, y, 6, 1)
    rect(ctx, '#ffffff', cx + 3, y + 1, 10, 1)
    rect(ctx, '#ffffff', cx + 1, y + 2, 16, 2)
    rect(ctx, '#ffffff', cx, y + 4, 19, 2)
    rect(ctx, '#e3f2fb', cx + 1, y + 6, 17, 1)
    rect(ctx, '#cfe6f5', cx + 3, y + 7, 12, 1)
  } else {
    rect(ctx, '#ffffff', cx + 2, y, 5, 1)
    rect(ctx, '#ffffff', cx, y + 1, 11, 2)
    rect(ctx, '#e3f2fb', cx + 1, y + 3, 9, 1)
  }
}

// 피규어 진열장 — 어두운 아크릴 케이스, 위 조명, 금테 받침대와 명패
function drawCase(ctx: CanvasRenderingContext2D, t: number) {
  const W = ROOM
  const H = ROOM
  const F = ROOM_FLOOR_Y
  bands(ctx, ['#121119', '#14131b', '#16151e', '#18171f', '#1a1923', '#1c1b26', '#1f1d29'], 0, F)

  // 위에서 떨어지는 따뜻한 조명
  ctx.globalAlpha = 0.09
  for (let y = 4; y < F; y++) {
    const half = 9 + y * 0.42
    rect(ctx, '#ffe9b8', Math.round(48 - half), y, Math.round(half * 2), 1)
  }
  ctx.globalAlpha = 1
  rect(ctx, '#fff3d6', 34, 2, 28, 2)
  ctx.globalAlpha = 0.35
  rect(ctx, '#ffe9b8', 31, 4, 34, 2)
  ctx.globalAlpha = 1

  // 받침대 — 금테 윗면, 검은 몸통, 가운데 금색 명패
  rect(ctx, '#0d0c12', 0, F, W, H - F)
  rect(ctx, '#e3b341', 16, F, 64, 1)
  rect(ctx, '#a8842f', 16, F + 1, 64, 1)
  rect(ctx, '#1d1b24', 16, F + 2, 64, H - F - 2)
  rect(ctx, '#26232f', 16, F + 2, 1, H - F - 2)
  rect(ctx, '#8a6d33', 38, F + 2, 20, 3)
  rect(ctx, '#d4af6a', 39, F + 2, 18, 1)
  rect(ctx, '#c29d58', 39, F + 3, 18, 1)

  // 아크릴 테두리와 유리 반사
  rect(ctx, '#3a3644', 0, 0, W, 1)
  rect(ctx, '#3a3644', 0, 0, 1, F)
  rect(ctx, '#3a3644', W - 1, 0, 1, F)
  ctx.globalAlpha = 0.08
  for (let i = 0; i < 34; i++) rect(ctx, '#ffffff', 10 + Math.floor(i / 2), 8 + i, 1, 1)
  for (let i = 0; i < 18; i++) rect(ctx, '#ffffff', 17 + Math.floor(i / 2), 8 + i, 1, 1)
  ctx.globalAlpha = 1
  // 5초마다 유리 위로 반짝임 하나가 미끄러진다
  const k = (t % 5000) / 900
  if (k < 1) {
    ctx.globalAlpha = 0.5 * (1 - Math.abs(k - 0.5) * 2)
    rect(ctx, '#ffffff', 10 + Math.floor(k * 17), 8 + Math.floor(k * 34), 1, 1)
    ctx.globalAlpha = 1
  }
}

// 햇살 공원 — 파란 하늘에 구름이 흘러가고, 먼 나무 줄 아래로 잔디밭과 꽃
function drawPark(ctx: CanvasRenderingContext2D, t: number) {
  const W = ROOM
  const H = ROOM
  bands(ctx, ['#7cc8f2', '#86cdf4', '#8ed2f5', '#98d6f6', '#a2dbf7', '#acdff8', '#b6e4f9', '#c0e8fa', '#c9ecfb'], 0, 60)
  // 구름이 천천히 흘러간다
  cloud(ctx, ((t / 160) % (W + 24)) - 22, 9, true)
  cloud(ctx, ((t / 260 + 60) % (W + 24)) - 22, 26, false)
  cloud(ctx, ((t / 210 + 20) % (W + 24)) - 22, 38, false)
  // 먼 나무 줄 — 둥근 나무 머리가 이어진다
  for (let x = 0; x < W; x++) {
    const top = 52 + Math.round(Math.abs(Math.sin(x * 0.55)) * -4 + hash01(x * 7) * 1.5)
    rect(ctx, '#3f7a34', x, top, 1, 62 - top)
    if (hash01(x * 13) < 0.35) rect(ctx, '#4b8a3d', x, top + 1, 1, 2)
  }
  // 잔디밭
  for (let y = 60; y < H; y++) for (let x = 0; x < W; x++) {
    const h = hash01(x * 31 + y * 17)
    rect(ctx, h < 0.06 ? '#4a7f37' : h < 0.1 ? '#79b65c' : y < 63 ? '#57893f' : '#5f9446', x, y)
  }
  // 꽃 — 가운데 한 칸 + 꽃잎 네 칸
  const flowers: [number, number, string][] = [[10, 80, '#f6c945'], [80, 84, '#ef8fb0'], [22, 92, '#f7f1e3'], [70, 70, '#b9a0f0'], [88, 93, '#f6c945'], [6, 68, '#ef8fb0']]
  for (const [x, y, c] of flowers) {
    rect(ctx, c, x - 1, y, 3, 1)
    rect(ctx, c, x, y - 1, 1, 3)
    rect(ctx, '#fff6c0', x, y)
  }
}

// 달빛 밤하늘 — 별이 반짝이고 둥근 달, 어두운 언덕
function drawNight(ctx: CanvasRenderingContext2D, t: number) {
  const W = ROOM
  const H = ROOM
  bands(ctx, ['#0f1330', '#111634', '#141a3c', '#171d42', '#1a2148', '#1d244e', '#202854'], 0, 72)
  // 반짝이는 별
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(hash01(i * 13 + 1) * W)
    const y = Math.floor(hash01(i * 7 + 5) * 64)
    const tw = (Math.sin(t / 500 + i * 1.7) + 1) / 2
    ctx.globalAlpha = 0.3 + tw * 0.7
    rect(ctx, i % 4 === 0 ? '#fff6c0' : '#e6ecff', x, y)
    if (i % 9 === 0 && tw > 0.8) {
      rect(ctx, '#e6ecff', x - 1, y)
      rect(ctx, '#e6ecff', x + 1, y)
      rect(ctx, '#e6ecff', x, y - 1)
      rect(ctx, '#e6ecff', x, y + 1)
    }
    ctx.globalAlpha = 1
  }
  // 달 — 둥근 달과 곰보 무늬, 둘레의 옅은 빛
  ctx.globalAlpha = 0.12
  for (let y = -11; y <= 11; y++) for (let x = -11; x <= 11; x++) if (x * x + y * y <= 121) rect(ctx, '#f6eecb', 76 + x, 17 + y)
  ctx.globalAlpha = 1
  for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) {
    if (x * x + y * y <= 52) rect(ctx, x + y > 5 ? '#e8dcae' : '#f6eecb', 76 + x, 17 + y)
  }
  rect(ctx, '#e3d6a4', 73, 14, 2, 2)
  rect(ctx, '#e3d6a4', 78, 19, 3, 2)
  rect(ctx, '#e3d6a4', 79, 13, 1, 1)
  // 언덕
  for (let x = 0; x < W; x++) {
    const top = 72 + Math.round(Math.sin(x / 15) * 2 + Math.sin(x / 6 + 1) * 1)
    rect(ctx, '#2e4434', x, top, 1, 1)
    rect(ctx, '#1e2a24', x, top + 1, 1, H - top - 1)
    if (hash01(x * 5) < 0.18) rect(ctx, '#2a3c2f', x, top + 4 + Math.floor(hash01(x * 9) * 18), 1, 1)
  }
}

// 스포트라이트 무대 — 붉은 커튼, 금빛 장식, 나무 바닥, 좌우로 흔들리는 조명
function drawStage(ctx: CanvasRenderingContext2D, t: number) {
  const W = ROOM
  const H = ROOM
  const FLOOR = 66
  // 커튼 주름
  for (let x = 0; x < W; x++) {
    const fold = x % 6
    rect(ctx, fold === 0 ? '#5e0e1c' : fold === 1 || fold === 5 ? '#7a1628' : fold === 3 ? '#a8203a' : '#8c1a30', x, 0, 1, FLOOR)
  }
  // 위 금빛 장식 — 물결 모양으로 늘어진 천
  rect(ctx, '#e3b341', 0, 0, W, 3)
  for (let x = 0; x < W; x++) {
    const sag = Math.round(Math.sin(((x % 16) / 16) * Math.PI) * 3)
    rect(ctx, '#8c1a30', x, 3, 1, 3 + sag)
    rect(ctx, '#e3b341', x, 6 + sag, 1, 1)
  }
  // 나무 바닥
  for (let y = FLOOR; y < H; y++) for (let x = 0; x < W; x++) {
    const plank = Math.floor((y - FLOOR) / 3)
    const seam = (y - FLOOR) % 3 === 2 || (x + plank * 11) % 19 === 0
    rect(ctx, seam ? '#4a321d' : plank % 2 ? '#6b4a2e' : '#5e4128', x, y)
  }
  rect(ctx, '#3a2716', 0, FLOOR, W, 1)
  // 좌우로 살짝 흔들리는 스포트라이트
  const cx = 48 + Math.sin(t / 1200) * 4
  ctx.globalAlpha = 0.2
  for (let y = 0; y < H; y++) {
    const half = 6 + y * 0.3
    rect(ctx, '#fff2b0', Math.round(cx - half), y, Math.round(half * 2), 1)
  }
  // 바닥의 둥근 빛
  ctx.globalAlpha = 0.18
  for (let y = 84; y < H; y++) {
    const half = Math.round(Math.sqrt(Math.max(0, 1 - ((y - 90) / 7) ** 2)) * 24)
    rect(ctx, '#fff2b0', Math.round(cx - half), y, half * 2, 1)
  }
  ctx.globalAlpha = 1
}

// 노을진 바다 — 그림(96×96) 위에서 해 그림자가 일렁이고, 물가 물결이 밀려왔다 빠지고, 물 위 별빛이 반짝인다
const SUN_WATER = '#4661d5'
const SUN_TWINKLES: [number, number][] = [[28, 56], [70, 60], [8, 70], [86, 66], [62, 70], [27, 66]]
function animateSunset(ctx: CanvasRenderingContext2D, img: HTMLImageElement, t: number) {
  // 해 그림자 — 줄마다 한 칸씩 좌우로 어긋나며 일렁인다 (50~75행, 가운데 31~63열)
  for (let y = 50; y <= 75; y++) {
    const dx = Math.round(Math.sin(t / 380 + y * 1.3) * 0.9)
    if (!dx) continue
    rect(ctx, SUN_WATER, 31, y, 33, 1)
    ctx.drawImage(img, 31, y, 33, 1, 31 + dx, y, 33, 1)
  }
  // 물가 물결 — 76~87행을 천천히 좌우로 민다 (가장자리는 반대쪽 그림을 이어 붙인다)
  for (let y = 76; y <= 87; y++) {
    const dx = Math.round(Math.sin(t / 900 - y * 0.45) * 2)
    if (!dx) continue
    ctx.drawImage(img, 0, y, ROOM, 1, dx, y, ROOM, 1)
    ctx.drawImage(img, 0, y, ROOM, 1, dx > 0 ? dx - ROOM : dx + ROOM, y, ROOM, 1)
  }
  // 물 위 별빛 — 차례로 십자 모양으로 반짝인다
  SUN_TWINKLES.forEach(([x, y], i) => {
    const s = Math.sin(t / 520 + i * 1.9)
    if (s < 0.2) return
    ctx.globalAlpha = s
    rect(ctx, '#fff6dc', x, y)
    if (s > 0.7) {
      ctx.globalAlpha = ((s - 0.7) / 0.3) * 0.8
      rect(ctx, '#ffc3a0', x - 1, y)
      rect(ctx, '#ffc3a0', x + 1, y)
      rect(ctx, '#ffc3a0', x, y - 1)
      rect(ctx, '#ffc3a0', x, y + 1)
    }
  })
  ctx.globalAlpha = 1
}

// 눈 오는 크리스마스 — 그림 위로 눈송이 18개가 좌우로 살짝 흔들리며 떨어진다
function animateXmas(ctx: CanvasRenderingContext2D, t: number) {
  for (let i = 0; i < 18; i++) {
    const y = Math.floor((t / 70 + i * 29) % 96)
    const x = Math.round((i * 53 + 7) % 96 + 1.5 * Math.sin(t / 800 + i * 1.7))
    if (y > 88) continue
    ctx.globalAlpha = i % 3 === 0 ? 0.55 : 0.9
    rect(ctx, i % 4 === 0 ? '#dfe9ff' : '#ffffff', x, y, 1, 1)
  }
  ctx.globalAlpha = 1
}

// 양말 걸린 벽난로 — 화구 안쪽 불꽃이 줄마다 좌우로 흔들린다 (바닥 불빛 깜빡임은 거슬려서 뺐다)
function animateFireplace(ctx: CanvasRenderingContext2D, img: HTMLImageElement, t: number) {
  for (let y = 34; y <= 52; y++) {
    const f = Math.round(0.9 * Math.sin(t / 110 + y * 1.1))
    if (f) ctx.drawImage(img, 37, y, 23, 1, 37 + f, y, 23, 1)
  }
}

export function drawRoom(ctx: CanvasRenderingContext2D, id: RoomBackgroundId, t: number) {
  const W = ROOM
  const H = ROOM
  if (id === 'case') return drawCase(ctx, t)
  if (id === 'park') return drawPark(ctx, t)
  if (id === 'night') return drawNight(ctx, t)
  if (id === 'stage') return drawStage(ctx, t)
  const img = roomImage(id)
  if (!img) return
  if (img.complete && img.naturalWidth > 0) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, W, H)
    if (id === 'sunset') animateSunset(ctx, img, t)
    if (id === 'xmas') animateXmas(ctx, t)
    if (id === 'fireplace') animateFireplace(ctx, img, t)
  } else {
    // 불러오는 동안은 어두운 바탕만 깐다
    rect(ctx, '#1d1f27', 0, 0, W, H)
  }
}
