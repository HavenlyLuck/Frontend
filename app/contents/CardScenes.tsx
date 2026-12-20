'use client'

import { useEffect, useRef } from 'react'
import { getMyProfile } from '@/lib/api'
import { getValidSession } from '@/lib/auth'
import { DEFAULT_AVATAR } from '@/lib/avatar/compose'
import { avatarToDataUrl } from '@/lib/avatar/render'
import { AVATAR_SHOP_ITEMS } from '@/lib/avatar/shopItems'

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
