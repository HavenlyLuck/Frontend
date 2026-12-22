#!/usr/bin/env node
// 상점 머리 × 모자 조합 미리보기 — 새 머리를 넣은 뒤 모자가 잘 맞는지 한 장으로 본다.
//
// 쓰는 법
//   node scripts/preview-hair-hats.mjs                  상점 머리 전부
//   node scripts/preview-hair-hats.mjs hair-lion-mane   머리 하나만 (여러 개는 띄어 쓴다)
//   --out <png>   저장할 곳 (기본: 임시 폴더의 hair-hats.png)
//   --blink       눈 감은 모습으로 (얼굴까지 바꾸는 머리의 감은 눈 확인용)
//
// 한 줄 = 머리 하나, 칸 = 모자 없음 · 모자 전부 · 세트 전부. 실제 화면과 같은 lib/avatar/compose.ts로 그린다.
// 안 맞는 조합이 있으면 그 머리 아이템의 hideHats에 모자(세트) id를 적는다 (lib/avatar/shopItems.ts)

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const ts = require(path.join(ROOT, 'node_modules/typescript'))

// 아바타 코드(TS)를 임시 폴더에 CommonJS로 옮겨 불러온다
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hair-hats-'))
for (const f of fs.readdirSync(path.join(ROOT, 'lib/avatar'))) {
  if (!f.endsWith('.ts')) continue
  const src = fs.readFileSync(path.join(ROOT, 'lib/avatar', f), 'utf8')
  const { outputText } = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } })
  fs.writeFileSync(path.join(tmp, f.replace(/\.ts$/, '.js')), outputText)
}
const C = require(path.join(tmp, 'compose.js'))
const { AVATAR_SHOP_ITEMS } = require(path.join(tmp, 'shopItems.js'))

const args = process.argv.slice(2)
const outAt = args.indexOf('--out')
const out = outAt >= 0 ? args.splice(outAt, 2)[1] : path.join(os.tmpdir(), 'hair-hats.png')
const blinkAt = args.indexOf('--blink')
const blink = blinkAt >= 0
if (blink) args.splice(blinkAt, 1)
const hairs = args.length ? args : AVATAR_SHOP_ITEMS.filter(i => i.slot === 'hairItem').map(i => i.id)
const cols = [
  {},
  ...AVATAR_SHOP_ITEMS.filter(i => i.slot === 'hat').map(i => ({ hat: i.id })),
  ...AVATAR_SHOP_ITEMS.filter(i => i.slot === 'set').map(i => ({ set: i.id })),
]

const W = C.AVATAR_W, H = C.AVATAR_H, SCALE = 4, GAP = 4
const cw = W * SCALE + GAP, ch = H * SCALE + GAP
const iw = cw * cols.length, ih = ch * hairs.length
const px = Buffer.alloc(iw * ih * 4, 0x22)
for (let i = 3; i < px.length; i += 4) px[i] = 255
hairs.forEach((hairItem, r) => cols.forEach((extra, c) => {
  const img = C.composeAvatar({ v: 3, hair: 'short', hairItem, ...extra }, { background: true, blink })
  for (let y = 0; y < H * SCALE; y++) for (let x = 0; x < W * SCALE; x++) {
    const s = (Math.floor(y / SCALE) * W + Math.floor(x / SCALE)) * 4
    const d = ((r * ch + y) * iw + c * cw + x) * 4
    px[d] = img[s]; px[d + 1] = img[s + 1]; px[d + 2] = img[s + 2]
  }
}))

fs.writeFileSync(out, png(px, iw, ih))
fs.rmSync(tmp, { recursive: true, force: true })
console.log('줄:', hairs.join(', '))
console.log('칸:', cols.map(c => c.hat ?? c.set ?? '모자 없음').join(', '))
console.log('저장:', out)

function png(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
function crc32(buf) {
  let c = ~0
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1 }
  return ~c >>> 0
}
