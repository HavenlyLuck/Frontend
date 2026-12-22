'use client'

import { useEffect, useRef, useState } from 'react'
import PixelAvatar from '@/components/PixelAvatar'
import { getMyProfile } from '@/lib/api'
import { getValidSession } from '@/lib/auth'
import { DEFAULT_AVATAR, type AvatarConfig } from '@/lib/avatar/compose'
import { avatarToDataUrl } from '@/lib/avatar/render'
import { AVATAR_SHOP_ITEMS, HAIRS, type WearSlot } from '@/lib/avatar/shopItems'

// 컨텐츠 목록 카드 위쪽의 움직이는 장면 — 그리는 코드는 카드가 보일 때 따로 불러온다 (목록 화면이 먼저 뜨게)

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// 구름 낚시 — 낚시 화면과 같은 장면(낚시 화면의 대기 상태)을 작게. 로그인했으면 내 아바타가 서 있다
export function FishingCardScene() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let stop = () => {}
    let gone = false
    import('./fishing/fishingEngine').then(({ FishingEngine }) => {
      if (gone || !ref.current) return
      const reduced = reducedMotion()
      const engine = new FishingEngine(ref.current, { reducedMotion: reduced, pixel: 2 })
      stop = () => engine.destroy()
      const guest = () => engine.setAvatar(avatarToDataUrl(DEFAULT_AVATAR))
      if (!reduced) engine.start()
      getValidSession()
        .then(s => (s ? getMyProfile(s.token) : null))
        .then(p => {
          if (gone) return
          const cfg = p?.avatar_config
          if (!cfg) return guest()
          engine.setAvatar(avatarToDataUrl({ ...cfg, held: undefined }))   // 손 아이템 대신 낚싯대
          const item = (id?: string) => (id ? AVATAR_SHOP_ITEMS.find(i => i.id === id) : undefined)
          engine.setAccessories(item(cfg.aura)?.aura ?? null, item(cfg.back)?.back ?? null)
        })
        .catch(() => { if (!gone) guest() })
    }).catch(() => {})
    return () => { gone = true; stop() }
  }, [])
  return <canvas ref={ref} className="contents-card-scene" aria-hidden="true" />
}

// 번개 피하기 — 픽셀 번개가 2초쯤마다 내리친다
export function LightningCardScene() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let stop = () => {}
    let gone = false
    import('./stormCardEngine').then(({ StormCardEngine }) => {
      if (gone || !ref.current) return
      const engine = new StormCardEngine(ref.current, reducedMotion())
      stop = () => engine.destroy()
      engine.start()
    }).catch(() => {})
    return () => { gone = true; stop() }
  }, [])
  return <canvas ref={ref} className="contents-card-scene" aria-hidden="true" />
}

// 천운 아바타 아이디어 공모전 — 작은 아바타 셋이 런웨이에 서서 상점에 있는 아이템들로 계속 코디를 갈아입는
// 패션쇼 느낌. 모델마다 따로 타이머를 돌려, 셋이 같은 타이밍에 한꺼번에 안 바뀌게 시작을 어긋나게 둔다.
const byItemSlot = (slot: WearSlot) => AVATAR_SHOP_ITEMS.filter(i => i.slot === slot)
const pickOne = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]
const chance = (p: number) => Math.random() < p

// 현재 상점 목록에서 무작위로 한 벌 — 머리 모양 · 머리 아이템 · 피부 · 세트 또는 상/하의·모자·신발·소품을 섞는다.
// 등·오라·배경 칸은 아바타 낱장 그림(PixelAvatar)에는 안 그려지는 칸이라 뺀다(캐릭터 방에서만 보인다).
function randomLook(): AvatarConfig {
  const sets = byItemSlot('set')
  const hair = pickOne(HAIRS).id
  if (sets.length && chance(0.25)) {
    const cfg: AvatarConfig = { v: 3, hair, set: pickOne(sets).id }
    const skins = byItemSlot('skin')
    if (skins.length && chance(0.4)) cfg.skin = pickOne(skins).id
    const helds = byItemSlot('held')
    if (helds.length && chance(0.5)) cfg.held = pickOne(helds).id
    return cfg
  }
  const cfg: AvatarConfig = { v: 3, hair }
  const hairItems = byItemSlot('hairItem')
  if (hairItems.length && chance(0.3)) cfg.hairItem = pickOne(hairItems).id
  const skins = byItemSlot('skin')
  if (skins.length && chance(0.4)) cfg.skin = pickOne(skins).id
  const tops = byItemSlot('top')
  if (tops.length) cfg.top = pickOne(tops).id
  const bottoms = byItemSlot('bottom')
  if (bottoms.length && chance(0.5)) cfg.bottom = pickOne(bottoms).id
  const hats = byItemSlot('hat')
  if (hats.length && chance(0.5)) cfg.hat = pickOne(hats).id
  const shoes = byItemSlot('shoes')
  if (shoes.length && chance(0.5)) cfg.shoes = pickOne(shoes).id
  const helds = byItemSlot('held')
  if (helds.length && chance(0.6)) cfg.held = pickOne(helds).id
  return cfg
}

const OUTFIT_PERIOD = 2600   // 한 코디를 보여주는 시간(ms)
const FADE_MS = 220          // 코디가 바뀌는 순간 살짝 페이드

function RunwayModel({ delayMs }: { delayMs: number }) {
  // 서버와 클라이언트의 첫 렌더가 늘 같아야 해서(무작위는 하이드레이션 어긋남), 마운트 후에만 고른다
  const [cfg, setCfg] = useState<AvatarConfig | null>(null)
  const [fading, setFading] = useState(false)

  useEffect(() => {
    setCfg(randomLook())
    if (reducedMotion()) return
    let fadeOut: ReturnType<typeof setTimeout>
    let interval: ReturnType<typeof setInterval>
    const changeOutfit = () => {
      setFading(true)
      fadeOut = setTimeout(() => {
        setCfg(randomLook())
        setFading(false)
      }, FADE_MS)
    }
    const start = setTimeout(() => {
      changeOutfit()
      interval = setInterval(changeOutfit, OUTFIT_PERIOD)
    }, delayMs)
    return () => { clearTimeout(start); clearTimeout(fadeOut); clearInterval(interval) }
  }, [delayMs])

  if (!cfg) return <span className="idea-runway-model" />

  return (
    <span
      className="idea-runway-model"
      style={{ animationDelay: `${delayMs / 1000}s`, opacity: fading ? 0 : 1, transition: `opacity ${FADE_MS}ms ease` }}
    >
      <PixelAvatar config={cfg} size={56} />
    </span>
  )
}

export function IdeaContestRunway() {
  return (
    <div className="idea-runway" aria-hidden="true">
      <span className="idea-runway-spotlight" />
      <span className="idea-runway-line" />
      {[0, 1, 2].map(i => (
        <RunwayModel key={i} delayMs={i * 700} />
      ))}
    </div>
  )
}
