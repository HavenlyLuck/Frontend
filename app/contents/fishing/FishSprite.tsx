import type { SpriteInfo } from '@/lib/fishingSprites'

// 물고기 스프라이트 — 프레임을 가로로 이어 붙인 PNG를 정수 배율로 키워 한 칸씩 넘긴다 (픽셀이 뭉개지지 않게 pixelated)
export default function FishSprite({ sprite, scale, still = false }: { sprite: SpriteInfo; scale: number; still?: boolean }) {
  const s = Math.max(1, Math.round(scale))
  const w = sprite.frameWidth * s
  const h = sprite.frameHeight * s
  return (
    <span
      className={`fs-sprite${still ? '' : ' is-moving'}`}
      aria-hidden="true"
      style={{
        width: w,
        height: h,
        backgroundImage: `url(${sprite.src})`,
        backgroundSize: `${w * sprite.frames}px ${h}px`,
        '--sheet': `-${w * sprite.frames}px`,
        '--frames': sprite.frames,
        '--dur': `${sprite.frames / sprite.fps}s`,
      } as React.CSSProperties}
    />
  )
}
