// 구름 낚시 임시 물고기 스프라이트 v2 — 첨부 시트 기준. 같은 그리드(32×16, 운룡만 120×60), 4프레임 가로 이어 붙임.
// 실루엣으로 등급이 갈린다: C 솜구름 몸통 · B 물방울 비늘 · A 휘어진 잉어 + 전기 수염 · S 번개 지느러미 · SS 구름 갈기 용
const fs = require('fs'), zlib = require('zlib'), path = require('path')
const OUT = process.argv[2]
function png(w, h, rgba) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4) }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const C = h => { const a = h.length > 7 ? parseInt(h.slice(7, 9), 16) : 255; return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), a] }
const OUTLINE = C('#0b0c12')
class F {
  constructor(w, h) { this.w = w; this.h = h; this.p = new Array(w * h).fill(null) }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < this.w && y < this.h && c) this.p[y * this.w + x] = c }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.p[y * this.w + x] : null }
  disk(cx, cy, r, col) { for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) { const dx = x + 0.5 - cx, dy = y + 0.5 - cy; if (dx * dx + dy * dy <= r * r) this.set(x, y, typeof col === 'function' ? col(x, y, dx / r, dy / r) : col) } }
  line(x0, y0, x1, y1, col) { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 + 1; for (let i = 0; i <= n; i++) this.set(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, col) }
  poly(pts, col) { // 채운 다각형
    const ys = pts.map(p => p[1]); for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs = []; for (let i = 0; i < pts.length; i++) { const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]; const yy = y + 0.5; if ((ay <= yy && by > yy) || (by <= yy && ay > yy)) xs.push(ax + (yy - ay) / (by - ay) * (bx - ax)) }
      xs.sort((a, b) => a - b); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++) this.set(x, y, typeof col === 'function' ? col(x, y) : col)
    }
  }
  outline(c = OUTLINE, skip = () => false) { const add = []; for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) if (!this.get(x, y) && [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) => { const q = this.get(x + dx, y + dy); return q && q !== c && !skip(q) })) add.push([x, y]); for (const [x, y] of add) this.set(x, y, c) }
}
const sheet = (frames) => { const w = frames[0].w, h = frames[0].h, buf = Buffer.alloc(w * frames.length * h * 4); frames.forEach((f, i) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f.get(x, y); if (!c) continue; const o = (y * w * frames.length + i * w + x) * 4; buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = c[3] } }); return png(w * frames.length, h, buf) }
const B4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
const dith = (x, y, v, cols) => { const t = (B4[y & 3][x & 3] + 0.5) / 16; const i = Math.min(cols.length - 1, Math.max(0, Math.floor(v * (cols.length - 1) + t))); return cols[i] }

// ── C 구름 송사리: 작고 동글한 솜구름 몸통 ──
function makeC(f) {
  const fr = new F(32, 16), bob = [0, -1, 0, 1][f] * 0.5
  const pal = [C('#8f97a5'), C('#c9ced6'), C('#e6e9ee'), C('#f7f8fa')]
  const shade = (x, y, nx, ny) => dith(x, y, Math.min(1, Math.max(0, 0.75 - ny * 0.55 - nx * 0.2)), pal)
  ;[[13, 8.5, 4], [17, 7.2 + bob, 4.6], [20.5, 8.8, 3.8], [16, 10.4, 3.5], [11, 9.6, 2.6]].forEach(([x, y, r]) => fr.disk(x, y, r, shade))
  const tw = [0, 1, 0, -1][f]
  fr.poly([[9, 8], [5, 5 + tw], [6, 8], [5, 12 + tw]], C('#b4bbc6'))
  fr.set(5, 5 + tw, C('#e6e9ee')); fr.set(5, 12 + tw, C('#e6e9ee'))
  fr.outline()
  fr.set(21, 7, C('#1a1c24')); fr.set(21, 6, C('#ffffff')); fr.set(23, 9, C('#f0a3b0'))
  return fr
}
// ── B 빗방울 붕어: 물방울 비늘, 반투명 하늘색, 구름 꼬리 ──
function makeB(f) {
  const fr = new F(32, 16)
  const pal = [C('#3d7fc0dd'), C('#7fc4ffd8'), C('#b5dcffd8'), C('#e3f2ffe8')]
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
    const nx = (x + 0.5 - 18) / 9.5, ny = (y + 0.5 - 7.6) / 4.6
    if (nx * nx + ny * ny <= 1) fr.set(x, y, dith(x, y, Math.max(0, Math.min(1, 0.62 - ny * 0.5)), pal))
  }
  // 물방울 비늘 — 작은 U자
  for (let sx = 12; sx <= 23; sx += 3) for (let sy = 6 + (sx % 2); sy <= 10; sy += 3) { fr.set(sx, sy, C('#e3f2ffff')); fr.set(sx + 1, sy + 1, C('#3d7fc0ff')) }
  // 등지느러미
  fr.poly([[14, 3.5], [17, 1.5], [21, 3.5]], C('#7fc4ffcc'))
  // 구름 꼬리
  const tw = [0, 1, 0, -1][f]
  ;[[8, 7 + tw * 0.5, 2.6], [5.6, 5.6 + tw, 2], [5.4, 9.6 + tw, 2.1], [3.5, 7.6 + tw, 1.6]].forEach(([x, y, r]) => fr.disk(x, y, r, (px, py, nx, ny) => ny < -0.2 ? C('#f2f8ff') : C('#cfe6fb')))
  fr.outline(C('#16304aff'))
  fr.set(25, 6, C('#0b0c12')); fr.set(25, 5, C('#ffffff')); fr.set(27, 8, C('#16304a'))
  // 떨어지는 물방울
  ;[[13, 13], [18, 14], [22, 13]].forEach(([x, y], i) => { const yy = y + ((f + i) % 3); if (yy < 16) { fr.set(x, yy, C('#7fc4ff')); if (yy - 1 >= 13) fr.set(x, yy - 1, C('#d8eeff88')) } })
  return fr
}
// ── A 천둥 잉어: 휘어진 잉어 몸 + 전기 수염과 스파크 ──
function makeA(f) {
  const fr = new F(32, 16)
  const pal = [C('#4a338f'), C('#7a5bd6'), C('#a98bff'), C('#e3d8ff')]
  const wav = [0, 0.6, 0, -0.6][f]
  // 머리(오른쪽 위) → 꼬리(왼쪽 아래)로 휘는 몸통
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, x = 26 - t * 16, y = 5.5 + Math.sin(t * Math.PI * 0.9) * 3.2 + t * 2 + wav * t
    const r = 3.6 * (1 - t * 0.55)
    fr.disk(x, y, r, (px, py, nx, ny) => dith(px, py, Math.max(0, Math.min(1, 0.65 - ny * 0.6)), pal))
  }
  // 꼬리 지느러미 — 넓게 퍼진 부채
  const tx = 9, ty = 10.5 + wav
  fr.poly([[tx + 1, ty - 1], [tx - 6, ty - 5 - wav], [tx - 4, ty], [tx - 6, ty + 4 - wav], [tx + 1, ty + 1]], (x, y) => ((x + y) % 3 ? C('#a98bff') : C('#7a5bd6')))
  // 등 · 배지느러미
  fr.poly([[17, 3.5], [20, 0.8], [22, 3]], C('#7a5bd6')); fr.poly([[18, 10], [20, 13.5], [21, 10]], C('#a98bff'))
  fr.outline(C('#1b1238'))
  fr.set(27, 4, C('#0b0c12')); fr.set(27, 3, C('#ffffff'))
  // 전기 수염 — 지그재그
  const Y = C('#fff1a8'), W = C('#ffffff')
  ;[[29, 6, 31, 5], [31, 5, 30, 3], [29, 7, 31, 9], [31, 9, 30, 11]].forEach(([a, b, c, d], i) => fr.line(a, b, c, d + (i % 2 ? wav : 0), i % 2 ? Y : W))
  // 스파크 (프레임마다 자리 바뀜)
  const sp = [[[4, 2], [24, 0], [14, 14]], [[2, 13], [29, 13], [11, 1]], [[7, 1], [26, 14], [16, 0]], [[1, 6], [30, 1], [20, 15]]][f]
  for (const [x, y] of sp) { fr.set(x, y, W); fr.set(x + 1, y, C('#e3d8ff')); fr.set(x, y + 1, C('#a98bff')) }
  return fr
}
// ── S 황금 번개어: 번개 모양 각진 지느러미, 금속 광택 ──
function makeS(f) {
  const fr = new F(32, 16)
  const pal = [C('#8a6a2a'), C('#d4af6a'), C('#ffd36a'), C('#fff1c2')]
  // 다랑어 몸 — 앞이 뾰족한 유선형
  for (let y = 0; y < 16; y++) for (let x = 6; x < 31; x++) {
    const t = (x - 6) / 24, half = 4.3 * Math.sin(Math.PI * Math.pow(t, 0.8)) + (t > 0.9 ? 0 : 0.2)
    const dy = y + 0.5 - 8.5
    if (Math.abs(dy) <= half) fr.set(x, y, dith(x, y, Math.max(0, Math.min(1, 0.66 - dy / half * 0.55)), pal))
  }
  for (let x = 11; x < 27; x++) fr.set(x, 6 + (x > 22 ? 1 : 0), C('#fffbe6'))   // 금속 광택 띠
  const flick = [0, 1, 0, -1][f]
  // 번개 등지느러미 (지그재그로 솟음)
  fr.poly([[12, 5], [16, 0 + flick * 0.3], [15.5, 2.5], [20, 0], [18, 5]], C('#ffd36a'))
  // 번개 꼬리 — 갈라진 번개
  fr.poly([[8, 8], [3, 1 + flick], [5, 6], [1, 5 + flick], [6, 8.5], [1, 12 - flick], [5, 11], [3, 15 - flick]], C('#ffd36a'))
  // 배지느러미 각지게
  fr.poly([[15, 11], [13, 15], [18, 12]], C('#d4af6a'))
  fr.outline(C('#3a2608'))
  fr.set(26, 7, C('#0b0c12')); fr.set(26, 6, C('#ffffff')); fr.set(29, 9, C('#3a2608'))
  // 반짝이 (4점 별)
  const st = [[[23, 1], [9, 14]], [[27, 2]], [[21, 14], [5, 0]], [[25, 13]]][f]
  for (const [x, y] of st) { fr.set(x, y, C('#ffffff')); fr.set(x - 1, y, C('#fff1c2')); fr.set(x + 1, y, C('#fff1c2')); fr.set(x, y - 1, C('#fff1c2')); fr.set(x, y + 1, C('#fff1c2')) }
  return fr
}
// ── SS 운룡: 구름을 타는 레드 · 골드 동양 용 (왼쪽을 본다) — 입은 다물고, 둥근 금빛 눈, 뒤로 뻗은 사슴뿔, 긴 수염 ──
function makeSS(f) {
  const W = 120, H = 60, fr = new F(W, H)
  const red = [C('#6e1426'), C('#a8243a'), C('#d6344b'), C('#f25065'), C('#ff7d8c')]
  const gold = [C('#9c7228'), C('#d9a944'), C('#ffd36a'), C('#fff1c2')]
  const cream = [C('#e9c98e'), C('#fbe6b8')]
  const cloud = [C('#c9ced6'), C('#eef0f4'), C('#ffffff')]
  const LINE = C('#2e0a14')
  const ph = f / 4 * Math.PI * 2
  // 몸은 S자로 출렁인다 — 목 → 위 → 아래 → 꼬리 위. 프레임마다 물결이 뒤로 흐른다
  const K = [[40, 30], [52, 21], [65, 19], [77, 28], [88, 40], [100, 41], [108, 31], [113, 20]]
    .map(([x, y], i) => [x, y + (i ? Math.sin(ph - i * 1.1) * 2.2 * Math.min(1, i / 2) : 0)])
  const P = t => {
    const n = K.length - 1, u = Math.min(n - 1e-6, t * n), k = Math.floor(u), s = u - k
    const p0 = K[Math.max(0, k - 1)], p1 = K[k], p2 = K[k + 1], p3 = K[Math.min(n, k + 2)]
    const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s)
    return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]
  }
  const R = t => 7.6 * Math.pow(1 - t, 0.55) + 1.4
  const norm = t => { const [x, y] = P(t), [x2, y2] = P(Math.min(1, t + 0.01)); let nx = -(y2 - y), ny = x2 - x; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; if (ny > 0) { nx = -nx; ny = -ny } return [x, y, nx, ny] }   // 등 쪽(위) 법선
  const puff = (x, y, r) => fr.disk(x, y, r, (px, py, a, b) => (b < -0.2 ? cloud[2] : b > 0.55 ? cloud[0] : cloud[1]))
  const cloudlet = (x, y, r) => { puff(x - r * 0.6, y + r * 0.25, r * 0.72); puff(x + r * 0.6, y + r * 0.25, r * 0.72); puff(x, y - r * 0.1, r) }
  // 등지느러미 — 금색 가시가 등을 따라 (몸 뒤)
  for (let i = 0; i < 11; i++) {
    const t = 0.08 + i * 0.075, [x, y, nx, ny] = norm(t), r = R(t), hgt = 5.5 * (1 - t * 0.55)
    const bx = x + nx * (r - 0.5), by = y + ny * (r - 0.5), tx = -ny, ty = nx
    fr.poly([[bx - tx * 2.6, by - ty * 2.6], [bx + nx * hgt + tx * 1.6, by + ny * hgt + ty * 1.6], [bx + tx * 2, by + ty * 2]], i % 2 ? gold[1] : gold[2])
  }
  // 꼬리 끝 — 구름 술
  { const [x, y] = P(1); cloudlet(x + 1, y - 2, 3.4) }
  // 다리 — 앞다리 · 뒷다리, 발끝은 금색 발톱 셋
  for (const t of [0.22, 0.6]) {
    const [x, y, nx, ny] = norm(t), r = R(t), lx = x - nx * (r - 1), ly = y - ny * (r - 1)
    fr.line(lx, ly, lx - 2, ly + 4, red[1]); fr.line(lx + 1, ly, lx - 1, ly + 4, red[2]); fr.line(lx + 2, ly, lx, ly + 4, red[1])
    fr.set(lx - 3, ly + 5, gold[2]); fr.set(lx - 1, ly + 5, gold[2]); fr.set(lx + 1, ly + 5, gold[2])
  }
  // 몸통 — 등은 레드(위쪽 하이라이트 · 비늘 줄), 배는 금색 마디
  for (let i = 260; i >= 0; i--) {
    const t = i / 260, [x, y] = P(t), [x2, y2] = P(Math.min(1, t + 0.004)), dx = x2 - x, dy = y2 - y, l = Math.hypot(dx, dy) || 1
    const nx = -dy / l, ny = dx / l, r = R(t)
    for (let yy = Math.floor(y - r - 1); yy <= y + r + 1; yy++) for (let xx = Math.floor(x - r - 1); xx <= x + r + 1; xx++) {
      const ox = xx + 0.5 - x, oy = yy + 0.5 - y
      if (ox * ox + oy * oy > r * r) continue
      const side = (ox * nx + oy * ny) / r, s = ny > 0 ? side : -side   // -1 등 … 1 배
      if (s > 0.32) fr.set(xx, yy, s > 0.82 ? gold[0] : Math.floor(t * 40) % 2 ? gold[2] : gold[1])
      else {
        const scale = Math.floor(t * 40) % 2 === 0 && s > -0.15 && s < 0.05   // 비늘 줄 (은은하게)
        fr.set(xx, yy, s < -0.62 ? red[4] : scale ? red[2] : s < -0.2 ? red[3] : red[2])
      }
    }
  }
  // ── 머리 ──
  const hx = 27, hy = Math.round(25 + Math.sin(ph) * 0.8)
  // 갈기 — 머리 뒤로 흩날리는 구름
  ;[[39, hy - 8, 4.2], [42, hy + 1, 4], [35, hy - 13, 3.2]].forEach(([a, b, r]) => cloudlet(a, b, r))
  // 뿔 — 뒤로 뻗은 금색 사슴뿔 (가지 하나씩)
  const horn = (x0, y0, len, col) => {
    fr.line(x0, y0, x0 + len, y0 - len * 0.75, col); fr.line(x0 + 1, y0, x0 + len + 1, y0 - len * 0.75, col)
    fr.line(x0 + len * 0.5, y0 - len * 0.38, x0 + len * 0.45, y0 - len * 0.75, col)
    fr.set(x0 + len + 1, y0 - len * 0.75 - 1, gold[3])
  }
  horn(hx - 1, hy - 7, 11, gold[1]); horn(hx - 5, hy - 8, 12, gold[2])
  // 머리통 · 주둥이 (적당히 긴 사각 주둥이, 끝은 둥글게)
  fr.disk(hx + 1, hy - 0.5, 10, (px, py, a, b) => (b < -0.45 ? red[4] : b > 0.5 ? red[2] : red[3]))
  fr.poly([[hx - 5, hy - 7], [hx - 18, hy - 4.5], [hx - 22, hy - 2], [hx - 22, hy + 2], [hx - 18, hy + 4], [hx - 4, hy + 5]], (x, y) => (y < hy - 3 ? red[4] : red[3]))
  fr.disk(hx - 20, hy - 1, 3, red[3])   // 코끝
  // 아래턱 — 다문 입, 턱은 크림색
  fr.poly([[hx - 3, hy + 4], [hx - 18, hy + 4], [hx - 17, hy + 7], [hx - 3, hy + 9]], (x, y) => (x < hx - 12 ? cream[1] : red[2]))
  // 턱 아래 수염 술 (크림)
  fr.poly([[hx - 10, hy + 8], [hx - 13, hy + 13], [hx - 7, hy + 9]], cream[0])
  // 볼 갈기 — 금색 지느러미
  fr.poly([[hx + 4, hy - 1], [hx + 10, hy + 2], [hx + 5, hy + 3], [hx + 9, hy + 6], [hx + 2, hy + 6]], gold[1])
  fr.outline(LINE)
  // 입선 — 다문 입, 끝이 살짝 올라간다
  for (let x = hx - 18; x <= hx - 5; x++) fr.set(x, hy + 4, LINE)
  fr.set(hx - 4, hy + 3, LINE)
  // 콧구멍
  fr.set(hx - 21, hy - 2, LINE); fr.set(hx - 20, hy - 2, red[1])
  // 눈 — 둥근 금빛 눈 + 검은 동공 + 반짝이, 위로 눈두덩
  const ex = hx - 5, ey = hy - 3
  for (const [x, y] of [[ex - 1, ey - 1], [ex, ey - 1], [ex + 1, ey - 1], [ex - 2, ey], [ex - 1, ey], [ex, ey], [ex + 1, ey], [ex - 1, ey + 1], [ex, ey + 1], [ex + 1, ey + 1]]) fr.set(x, y, gold[2])
  fr.set(ex - 1, ey, C('#1a0a10')); fr.set(ex, ey, C('#1a0a10')); fr.set(ex - 1, ey + 1, C('#1a0a10')); fr.set(ex, ey + 1, gold[1])
  fr.set(ex - 1, ey - 1, C('#ffffff'))
  fr.line(ex - 3, ey - 3, ex + 2, ey - 3, red[0]); fr.set(ex + 3, ey - 2, red[0])   // 눈두덩
  // 수염 — 코끝에서 뒤로 길게 흩날린다
  const sw = Math.sin(ph) * 1.4
  for (let k = 0; k <= 22; k++) {
    const a = k / 22
    fr.set(hx - 22 - k * 0.55 + a * a * 6, hy - 2 - Math.sin(a * Math.PI) * 6 - a * 3 + sw * a, gold[2])
    fr.set(hx - 19 - k * 0.4 + a * a * 10, hy + 3 + Math.sin(a * Math.PI * 0.9) * 5 + a * 6 - sw * a, gold[1])
  }
  // 여의주 대신 번개 스파크 · 반짝이
  const st = [[[58, 7], [72, 52]], [[74, 5], [62, 54]], [[62, 9], [80, 50]], [[78, 7], [66, 56]]][f]
  for (const [x, y] of st) { fr.set(x, y, C('#ffffff')); fr.set(x - 1, y, gold[2]); fr.set(x + 1, y, gold[2]); fr.set(x, y - 1, gold[2]); fr.set(x, y + 1, gold[2]) }
  return fr
}

const tiers = { C: [makeC, 6], B: [makeB, 6], A: [makeA, 9], S: [makeS, 9], SS: [makeSS, 7] }
const manifest = { _comment: '구름 낚시 물고기 스프라이트 — 등급별 PNG는 프레임을 가로로 이어 붙인 한 장. 기준 칸 32×16(운룡만 크게), 화면에는 아트 1픽셀 = 정수 배율로 그린다. 그림을 바꾸면 frameWidth · frameHeight · frames · fps도 맞춰 주세요.' }
for (const [t, [fn, fps]] of Object.entries(tiers)) {
  const frames = [0, 1, 2, 3].map(fn)
  fs.writeFileSync(path.join(OUT, `${t}.png`), sheet(frames))
  manifest[t] = { src: `/fishing/${t}.png`, frameWidth: frames[0].w, frameHeight: frames[0].h, frames: 4, fps }
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log('ok')
