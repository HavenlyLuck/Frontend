'use client'

import AvatarRoom from '@/components/AvatarRoom'
import PixelAvatar from '@/components/PixelAvatar'
import { useEffect, useState } from 'react'
import { AVATAR_BODY_H, AVATAR_W, type AvatarConfig, type WearSlot } from '@/lib/avatar/compose'
import { floatingItemDataUrl, isFloatingItem } from '@/lib/avatar/floatingItems'

// 아이템을 입은 모습 썸네일 (상점·캐릭터 꾸미기) — 배경·등·오라 아이템은 캐릭터만으론 차이가 안 보여서 방째로(오라는 움직이게) 보여준다
export default function AvatarItemPreview({ config, slot, size, alt = '' }: {
  config: AvatarConfig
  slot: WearSlot
  size: number
  alt?: string
}) {
  if (slot === 'background' || slot === 'aura' || slot === 'back') {
    return (
      <span className="avatar-bg-thumb" style={{ width: size }}>
        <AvatarRoom config={config} label={alt || (slot === 'aura' ? '오라 미리보기' : slot === 'back' ? '등 장식 미리보기' : '배경 미리보기')} />
      </span>
    )
  }
  if (slot === 'held' && isFloatingItem(config.held)) return <FloatingItemThumb id={config.held!} size={size} alt={alt} />
  return <PixelAvatar config={config} size={size} alt={alt} />
}

// 캐릭터 옆에 따로 떠 있는 소품(네잎클로버 등)은 캐릭터 없이 소품만 크게 — 캐릭터 썸네일과 같은 칸 크기 안 가운데에
function FloatingItemThumb({ id, size, alt }: { id: string; size: number; alt: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => setSrc(floatingItemDataUrl(id)), [id])
  const width = Math.round((size * AVATAR_W) / AVATAR_BODY_H)
  return (
    <span style={{ width, height: size, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {src && <img src={src} alt={alt} draggable={false} style={{ width: Math.round(size * 0.78), height: 'auto', imageRendering: 'pixelated' }} />}
    </span>
  )
}
