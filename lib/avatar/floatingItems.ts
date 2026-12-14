// 캐릭터 옆에 따로 떠 있는 소품 — 캐릭터 방(AvatarRoom)은 넓어서(96칸) 아바타 그림 칸(38칸) 밖에 크게 띄울 수 있다.
// 방에서는 아바타 그림의 소품 층(hdExtra.ts의 작은 그림) 대신 이 그림을 캐릭터 옆에 띄우고,
// 상점·꾸미기 썸네일은 캐릭터 없이 소품만 보여준다. 추첨 영상도 캐릭터 옆에 띄운다(글씨 없이). 프로필 아이콘처럼 아바타 그림 한 장만 쓰는 곳은 소품 층 그대로다.

type Ctx = CanvasRenderingContext2D

interface FloatingItem {
  art: string[] // 글자 하나 = 칸 하나, '.' 투명
  palette: Record<string, string>
  sparkles: [number, number, number][] // 반짝이는 별 (x, y, 십자 길이 — 0이면 점 하나)
  caption?: [string, string] // 그림 위 · 아래에 빛나는 픽셀 글씨 (대문자)
}

// 픽셀 글씨 — 대문자 한 글자 = 세로 5칸 (W만 가로 5칸)
const FONT: Record<string, string[]> = {
  L: ['x..', 'x..', 'x..', 'x..', 'xxx'],
  U: ['x.x', 'x.x', 'x.x', 'x.x', 'xxx'],
  C: ['xxx', 'x..', 'x..', 'x..', 'xxx'],
  K: ['x.x', 'x.x', 'xx.', 'x.x', 'x.x'],
  Y: ['x.x', 'x.x', '.x.', '.x.', '.x.'],
  P: ['xxx', 'x.x', 'xxx', 'x..', 'x..'],
  O: ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'],
  W: ['x...x', 'x...x', 'x.x.x', 'x.x.x', '.x.x.'],
  E: ['xxx', 'x..', 'xx.', 'x..', 'xxx'],
  R: ['xxx', 'x.x', 'xx.', 'x.x', 'x.x'],
}
const TEXT_H = 5
function textWidth(text: string): number {
  return [...text].reduce((w, ch, i) => w + (FONT[ch]?.[0].length ?? 3) + (i ? 1 : 0), 0)
}
// 흰 글씨 + 둘레의 옅은 빛
function drawText(ctx: Ctx, text: string, x: number, y: number) {
  const on: [number, number][] = []
  let cx = x
  for (const ch of text) {
    const g = FONT[ch]
    if (g) g.forEach((row, gy) => [...row].forEach((v, gx) => { if (v === 'x') on.push([cx + gx, y + gy]) }))
    cx += (g?.[0].length ?? 3) + 1
  }
  // 빛 — 글씨 칸 상하좌우의 빈칸만 한 번씩 (겹쳐 칠하면 회색 덩어리가 된다)
  const lit = new Set(on.map(([px, py]) => px + ',' + py))
  const halo = new Set<string>()
  for (const [px, py] of on) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = px + dx + ',' + (py + dy); if (!lit.has(k)) halo.add(k) }
  ctx.fillStyle = '#ffffff'
  ctx.globalAlpha = 0.22
  for (const k of halo) { const [px, py] = k.split(',').map(Number); ctx.fillRect(px, py, 1, 1) }
  ctx.globalAlpha = 1
  for (const [px, py] of on) ctx.fillRect(px, py, 1, 1)
}

// 아이디어 공모전 11월 5주차 1등 "행운의 네잎클로버" — 시안 그림을 칸 그대로 옮겼다 (둘레의 금빛 별은 따로 반짝인다)
const CLOVER: FloatingItem = {
  art: [
    '...................',
    '...................',
    '...................',
    '......dd...dd......',
    '.....deed.deed.....',
    '....ddeeedeeedd....',
    '...deedeedeedeed...',
    '...deeedededeeed...',
    '....deeedmdeeed....',
    '.....dddmdmddd.....',
    '....deeedmdeeed....',
    '...deeedededeeed...',
    '...deedeedeedeed...',
    '....ddeeedeeedd....',
    '.....deedddeed.....',
    '......dddm.dd......',
    '........em.........',
    '......ded..........',
    '......dd...........',
    '......hh...........',
  ],
  palette: { d: '#356c41', e: '#66a450', m: '#57934b', h: '#2b5036' },
  sparkles: [[16, 2, 1], [2, 16, 1], [2, 3, 0], [18, 8, 0], [0, 10, 0], [16, 16, 0]],
}

const FLOATING: Record<string, FloatingItem> = { 'held-clover': CLOVER }

export function isFloatingItem(id: string | undefined): boolean {
  return !!id && id in FLOATING
}

// 글씨까지 합친 전체 배치 — 위 글씨, 그림, 아래 글씨 (가로 가운데 맞춤)
function layout(it: FloatingItem, caption = true) {
  const artW = it.art[0].length, artH = it.art.length
  if (!it.caption || !caption) return { w: artW, h: artH, artX: 0, artY: 0, top: null, bottom: null }
  const [t, b] = it.caption
  const w = Math.max(artW, textWidth(t), textWidth(b))
  const artY = TEXT_H // 그림 맨 위 세 줄이 비어 있어서 글씨와 붙지 않는다
  return {
    w, h: artY + artH + 1 + TEXT_H,
    artX: Math.floor((w - artW) / 2), artY,
    top: { text: t, x: Math.floor((w - textWidth(t)) / 2), y: 0 },
    bottom: { text: b, x: Math.floor((w - textWidth(b)) / 2), y: artY + artH + 1 },
  }
}

// 전체 크기 (칸)
export function floatingSize(id: string, caption = true): { w: number; h: number } {
  const { w, h } = layout(FLOATING[id], caption)
  return { w, h }
}

// (x, y) = 그림 왼쪽 위. t(ms)가 있으면 위아래로 천천히 떠다니고 별이 차례로 반짝인다, 없으면 멈춘 그림(별은 다 켜짐)
// caption false = 글씨 없이 그림만 (추첨 영상처럼 캐릭터가 작게 여럿 나오는 곳)
export function drawFloatingItem(ctx: Ctx, id: string, x: number, y: number, t?: number, caption = true) {
  const it = FLOATING[id]
  if (!it) return
  const L = layout(it, caption)
  if (L.top) drawText(ctx, L.top.text, x + L.top.x, y + L.top.y)
  if (L.bottom) drawText(ctx, L.bottom.text, x + L.bottom.x, y + L.bottom.y)
  x += L.artX
  y += L.artY
  const bob = t == null ? 0 : Math.round(Math.sin(t / 700))
  it.art.forEach((row, ry) => {
    for (let rx = 0; rx < row.length; rx++) {
      const c = it.palette[row[rx]]
      if (!c) continue
      ctx.fillStyle = c
      ctx.fillRect(x + rx, y + ry + bob, 1, 1)
    }
  })
  it.sparkles.forEach(([sx, sy, size], i) => {
    const s = t == null ? 1 : Math.sin(t / 420 + i * 2.1)
    if (s < 0.15) return
    ctx.globalAlpha = s
    ctx.fillStyle = size ? '#ffd57b' : '#c79654'
    ctx.fillRect(x + sx, y + sy, 1, 1)
    ctx.fillStyle = '#c79654'
    for (let k = 1; k <= size; k++) {
      if (s < 0.5 + k * 0.2) break
      ctx.fillRect(x + sx + k, y + sy, 1, 1)
      ctx.fillRect(x + sx - k, y + sy, 1, 1)
      ctx.fillRect(x + sx, y + sy + k, 1, 1)
      ctx.fillRect(x + sx, y + sy - k, 1, 1)
    }
    ctx.globalAlpha = 1
  })
}

// 썸네일용 멈춘 그림 (PNG 주소) — 한 번만 만든다
const urls = new Map<string, string>()
export function floatingItemDataUrl(id: string): string | null {
  if (!FLOATING[id] || typeof document === 'undefined') return null
  let url = urls.get(id)
  if (!url) {
    const { w, h } = floatingSize(id)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    drawFloatingItem(c.getContext('2d')!, id, 0, 0)
    url = c.toDataURL()
    urls.set(id, url)
  }
  return url
}
