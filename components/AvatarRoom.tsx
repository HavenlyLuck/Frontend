'use client'

import { useEffect, useRef } from 'react'
import { AVATAR_FEET_ROW, AVATAR_H, AVATAR_TOP_PAD, AVATAR_W, avatarKey, composeAvatar, type AvatarConfig } from '@/lib/avatar/compose'
import { DEFAULT_ROOM_BACKGROUND, drawRoom, isRoomReady, ROOM, ROOM_FLOOR_Y, type RoomBackgroundId } from '@/lib/avatar/rooms'
import { AVATAR_SHOP_ITEMS } from '@/lib/avatar/shopItems'
import { drawAura, type AuraAnchor } from '@/lib/avatar/auras'
import { drawBack } from '@/lib/avatar/backs'
import { drawFloatingItem, floatingSize, isFloatingItem } from '@/lib/avatar/floatingItems'

interface Props {
  config: AvatarConfig
  background?: RoomBackgroundId
  className?: string
  label?: string
}

// 방은 96×96칸이고 칸 크기는 아바타 그림과 같다(방 1칸 = 그림 1칸). 화면 캔버스는 이 작은 그림을 키워 그린다.
const ROOM_SCALE = 1
const WORLD = ROOM * ROOM_SCALE
// 발바닥이 바닥 윗줄(진열장이면 받침대 금테) 바로 위에 오게 세운다
const AVATAR_X = Math.round((WORLD - AVATAR_W) / 2)
const AVATAR_Y = ROOM_FLOOR_Y * ROOM_SCALE - 1 - AVATAR_FEET_ROW
// 오라·등 장식 기준점 — 머리 가운데(그림 11행쯤), 발바닥
// 작은 칸(휴대폰 상점 미리보기·아이템 썸네일)에서는 방 전체를 넣으면 캐릭터가 점처럼 작아져서,
// 캐릭터 둘레만 잘라 크게 보여준다 (가로 가운데, 바닥까지). 칸이 뭉개지거나 빠지지 않게 정수배로만 키운다
// 벽난로 양말처럼 선반 장식이 위에서 16행쯤부터 있어서, 너무 빡빡하게 자르면 배경 아이템이 통째로 잘려 안 보인다
const CLOSE_UP = 84 // 잘라 보여줄 최소 칸 수
const CLOSE_UP_BELOW_PX = 150
const AURA_ANCHOR: AuraAnchor = { cx: WORLD / 2, headY: AVATAR_Y + AVATAR_TOP_PAD + 11, feetY: AVATAR_Y + AVATAR_FEET_ROW }

// 따로 띄우는 소품(네잎클로버 등) — 아바타 그림 칸 밖, 머리 오른쪽 옆에 머리 높이로 띄운다
const FLOAT_X = AVATAR_X + 29
const FLOAT_CY = AURA_ANCHOR.headY

// 설정별로 뜬 눈 / 감은 눈 그림을 한 번만 만든다
const sprites = new Map<string, HTMLCanvasElement>()
function sprite(config: AvatarConfig, blink: boolean): HTMLCanvasElement {
  const key = avatarKey(config) + (blink ? '-b' : '')
  let c = sprites.get(key)
  if (!c) {
    c = document.createElement('canvas')
    c.width = AVATAR_W
    c.height = AVATAR_H
    c.getContext('2d')!.putImageData(new ImageData(composeAvatar(config, { blink }), AVATAR_W, AVATAR_H), 0, 0)
    sprites.set(key, c)
  }
  return c
}

// 마이페이지 프로필 카드·캐릭터 꾸미기·상점 미리보기의 큰 캐릭터 칸 — 픽셀 진열장 안 받침대 위에 캐릭터가 서 있고, 가끔 눈을 깜빡인다
// 착용한 배경 아이템의 방 배경 (없으면 기본 진열장)
function roomOf(config: AvatarConfig): RoomBackgroundId {
  return AVATAR_SHOP_ITEMS.find(i => i.id === config.background)?.room ?? DEFAULT_ROOM_BACKGROUND
}

export default function AvatarRoom({ config, background: backgroundProp, className, label }: Props) {
  const background = backgroundProp ?? roomOf(config)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const world = document.createElement('canvas')
    world.width = WORLD
    world.height = WORLD
    const wctx = world.getContext('2d')!
    // 따로 띄우는 소품은 아바타 그림의 소품 층을 빼고 옆에 크게 그린다
    const floating = isFloatingItem(config.held) ? config.held! : null
    const body = floating ? { ...config, held: undefined } : config
    const open = sprite(body, false)
    const closed = sprite(body, true)
    const floatY = floating ? FLOAT_CY - Math.floor(floatingSize(floating).h / 2) : 0
    const aura = AVATAR_SHOP_ITEMS.find(i => i.id === config.aura)?.aura
    const back = AVATAR_SHOP_ITEMS.find(i => i.id === config.back)?.back

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    const start = performance.now()

    const frame = (now: number) => {
      const t = reduceMotion ? 0 : now - start
      const dpr = window.devicePixelRatio || 1
      const w = Math.round(canvas.clientWidth * dpr)
      const h = Math.round(canvas.clientHeight * dpr)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }

      wctx.setTransform(ROOM_SCALE, 0, 0, ROOM_SCALE, 0, 0)
      wctx.clearRect(0, 0, ROOM, ROOM)
      drawRoom(wctx, background, t)
      wctx.setTransform(1, 0, 0, 1, 0, 0)
      // 발밑 그림자
      wctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      wctx.fillRect(AVATAR_X + 13, ROOM_FLOOR_Y * ROOM_SCALE, 12, 1)
      // 뒤 → 앞: 오라 빛 → 등 장식 → 캐릭터 → 오라(앞) → 등 장식(앞)
      if (aura) drawAura(wctx, aura, AURA_ANCHOR, t, 'back')
      if (back) drawBack(wctx, back, AURA_ANCHOR, t, 'back')
      // 3.6초마다 0.12초 눈 감기
      const blink = !reduceMotion && t % 3600 > 3480
      wctx.drawImage(blink ? closed : open, AVATAR_X, AVATAR_Y)
      if (aura) drawAura(wctx, aura, AURA_ANCHOR, t, 'front')
      if (back) drawBack(wctx, back, AURA_ANCHOR, t, 'front')
      if (floating) drawFloatingItem(wctx, floating, FLOAT_X, floatY, t)

      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, w, h)
      if (canvas.clientWidth < CLOSE_UP_BELOW_PX) {
        const k = Math.max(1, Math.floor(w / CLOSE_UP))
        const crop = Math.min(WORLD, Math.floor(w / k))
        // 옆에 띄운 소품이 있으면 소품 오른쪽 끝까지 들어오게 조금 오른쪽으로 자른다
        let sx = Math.round((WORLD - crop) / 2)
        if (floating) sx = Math.max(sx, FLOAT_X + floatingSize(floating).w + 1 - crop)
        const pad = Math.floor((w - crop * k) / 2)
        ctx.drawImage(world, sx, WORLD - crop, crop, crop, pad, pad, crop * k, crop * k)
      }
      else ctx.drawImage(world, 0, 0, w, h)
      if (!reduceMotion || !isRoomReady(background)) raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [config, background])

  return <canvas ref={canvasRef} className={`avatar-room${className ? ` ${className}` : ''}`} role="img" aria-label={label ?? '내 캐릭터'} />
}
