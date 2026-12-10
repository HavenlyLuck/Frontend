import type { FishingTier } from './fishing'

/*
 * 구름 낚시 물고기 스프라이트 — public/fishing/manifest.json이 등급별 그림(프레임을 가로로 이어 붙인 PNG)을 알려준다.
 * 그림을 바꾸려면 public/fishing/ 의 PNG와 manifest.json만 바꾸면 된다 (코드는 그대로).
 */
export interface SpriteInfo { src: string; frameWidth: number; frameHeight: number; frames: number; fps: number }
export interface LoadedSprite extends SpriteInfo { img: HTMLImageElement }

let cache: Promise<Partial<Record<FishingTier, LoadedSprite>>> | null = null

export function loadFishSprites(): Promise<Partial<Record<FishingTier, LoadedSprite>>> {
  if (cache) return cache
  cache = fetch('/fishing/manifest.json', { cache: 'no-cache' })
    .then(r => r.json() as Promise<Record<string, SpriteInfo | string>>)
    .then(async manifest => {
      const out: Partial<Record<FishingTier, LoadedSprite>> = {}
      await Promise.all(Object.entries(manifest).map(([tier, info]) => {
        if (typeof info !== 'object' || !info?.src) return null
        return new Promise<void>(resolve => {
          const img = new Image()
          img.onload = () => { out[tier as FishingTier] = { ...info, img }; resolve() }
          img.onerror = () => resolve()
          img.src = info.src
        })
      }))
      return out
    })
    .catch(() => ({}))
  return cache
}
