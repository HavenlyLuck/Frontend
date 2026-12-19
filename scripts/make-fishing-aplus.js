// 구름 낚시 A+ "뭔가 하려던 구름" 스프라이트 — 다른 등급 그림(PixelLab, 아바타 밀도)에 맞춰 손으로 찍는 픽셀 그림.
// 결심한 얼굴로 팔을 번쩍 들었다가(!) … 하고 머쓱해지는 4장면. 34×30 칸, 가로로 이어 붙인 PNG 한 장.
// 쓰는 법: node scripts/make-fishing-aplus.js public/fishing   (Aplus.png를 쓰고, manifest.json은 직접 맞춘다)
const fs = require('fs'), zlib = require('zlib'), path = require('path')
const OUT = process.argv[2] || '.'
function png(w, h, rgba) {
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c })
  const crc = b => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0 }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4) }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const C = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255]
const W = 34, H = 30
const LINE = C('#1c1220'), SHADE2 = C('#8f97ab'), SHADE = C('#b9c0d0'), MID = C('#e3e7ef'), HI = C('#ffffff')
const EYE = C('#1c1220'), CHEEK = C('#f4a0b4'), SWEAT = C('#7fc4ff'), SWEAT_HI = C('#e6f4ff'), MARK = C('#ffd36a')
class F {
  constructor() { this.p = new Array(W * H).fill(null) }
  set(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H && c) this.p[y * W + x] = c }
  get(x, y) { return x >= 0 && y >= 0 && x < W && y < H ? this.p[y * W + x] : null }
  outline() { const add = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!this.get(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.get(x + dx, y + dy))) add.push([x, y]); for (const [x, y] of add) this.set(x, y, LINE) }
}
// 구름 몸 — 동그라미 여러 개를 합치고, 위 왼쪽은 밝게 · 아래는 어둡게 (빛은 왼쪽 위에서)
function cloud(fr, blobs, floorY) {
  const inside = (x, y) => blobs.some(([cx, cy, r]) => (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) && y <= floorY
  const lit = (x, y) => blobs.reduce((m, [cx, cy, r]) => Math.max(m, ((cx - (x + 0.5)) * 0.55 + (cy - (y + 0.5))) / r), -9)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inside(x, y)) continue
    const l = lit(x, y), bottom = floorY - y
    fr.set(x, y, bottom <= 0 ? SHADE2 : bottom <= 2 || l < -0.35 ? SHADE : l > 0.55 ? HI : MID)
  }
}
function frame(f) {
  const fr = new F()
  // 장면: 0 평소 · 1 팔 들며 부풀기 · 2 팔 번쩍 + "!" · 3 … 머쓱 (팔 내리고 식은땀, 눈 옆으로)
  const puff = [0, 1, 1.4, -0.4][f]
  const by = [0, -1, -1, 1][f]
  const floor = 25 + by
  cloud(fr, [
    [10, 18 + by, 6.2 + puff * 0.4], [17, 12.5 + by, 7.6 + puff * 0.6], [24, 16 + by, 6.6 + puff * 0.4],
    [16, 19 + by, 7.2 + puff * 0.3], [7, 21 + by, 4], [27, 21 + by, 4.2],
  ], floor)
  // 팔 — 오른쪽 작은 구름 덩이 (장면마다 높이가 다르다)
  fr.outline()
  // 팔은 따로 그려 테두리를 둘러 몸 위에 얹는다 (몸에 묻히지 않게)
  const arm = [[29, 20, 2.4], [30, 13, 2.6], [30, 8, 2.8], [28, 22, 2.2]][f]
  const af = new F()
  cloud(af, [arm, [arm[0] - 1.4, arm[1] + (f === 3 ? -1 : 1.8), 1.8]], 30)
  af.outline()
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = af.get(x, y); if (c) fr.set(x, y, c) }
  // 얼굴
  const ey = 16 + by
  if (f === 3) {
    // 눈은 옆으로 피하고 (… 하는 얼굴)
    fr.set(13, ey, EYE); fr.set(14, ey, EYE); fr.set(20, ey, EYE); fr.set(21, ey, EYE)
    fr.set(16, ey + 4, EYE); fr.set(17, ey + 4, EYE); fr.set(18, ey + 4, EYE)   // 일자 입
    // 식은땀
    const sy = ey - 7
    ;[[24, sy], [24, sy + 1], [23, sy + 2], [24, sy + 2], [25, sy + 2], [23, sy + 3], [24, sy + 3], [25, sy + 3], [24, sy + 4]].forEach(([x, y]) => fr.set(x, y, SWEAT))
    fr.set(23, sy + 2, SWEAT_HI)
    // 머리 위 "…"
    for (const x of [13, 16, 19]) fr.set(x, 2 + by, MID)
  } else {
    // 결심한 눈 (세로 2칸 + 안쪽으로 내려간 눈썹)
    for (const ex of [14, 21]) { fr.set(ex, ey, EYE); fr.set(ex, ey + 1, EYE); fr.set(ex + (ex < 17 ? 1 : 0), ey, EYE); fr.set(ex + (ex < 17 ? 1 : 0), ey + 1, EYE) }
    fr.set(14, ey, HI); fr.set(21, ey, HI)   // 눈 반짝
    fr.set(13, ey - 2, EYE); fr.set(14, ey - 2, EYE); fr.set(15, ey - 1, EYE)   // 왼 눈썹 ↘
    fr.set(23, ey - 2, EYE); fr.set(22, ey - 2, EYE); fr.set(21, ey - 1, EYE)   // 오른 눈썹 ↙
    // 입 — 앙 다문 입, 장면 2는 "읏!" 하고 벌린다
    if (f === 2) { fr.set(17, ey + 3, EYE); fr.set(18, ey + 3, EYE); fr.set(17, ey + 4, C('#c0506a')); fr.set(18, ey + 4, C('#c0506a')) }
    else { fr.set(16, ey + 3, EYE); fr.set(17, ey + 4, EYE); fr.set(18, ey + 4, EYE); fr.set(19, ey + 3, EYE) }
    if (f === 2) {
      // 머리 위 "!" — 금색
      for (let y = 0; y <= 2; y++) { fr.set(23, y, MARK); fr.set(24, y, MARK) }
      fr.set(23, 4, MARK); fr.set(24, 4, MARK)
    }
  }
  fr.set(11, ey + 3, CHEEK); fr.set(12, ey + 3, CHEEK); fr.set(23, ey + 3, CHEEK); fr.set(24, ey + 3, CHEEK)
  return fr
}
const frames = [0, 1, 2, 3].map(frame)
const buf = Buffer.alloc(W * frames.length * H * 4)
frames.forEach((fr, i) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = fr.get(x, y); if (!c) continue; const o = (y * W * frames.length + i * W + x) * 4; buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; buf[o + 3] = c[3] } })
fs.writeFileSync(path.join(OUT, 'Aplus.png'), png(W * frames.length, H, buf))
console.log(`Aplus.png ${W}x${H} × ${frames.length}`)
