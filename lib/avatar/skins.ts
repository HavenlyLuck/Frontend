// 피부색 — 쌀포인트 상점 "피부" 칸 아이템 (shopItems.ts의 skin). 안 입으면 기본 피부(그림 원래 색).
// 그림(hd.ts)에서 피부에 쓰는 색은 네 가지뿐이라(G 피부 · F 옅은 그늘 · E 그늘 · M 목 그림자) 그 글자만 다른 색으로 바꿔 칠한다.
// 손·이마처럼 아이템 층에 그려진 피부도 같은 글자라 함께 바뀐다.

export type SkinId = 'fair' | 'tan' | 'brown' | 'deep'

type SkinColors = { G: string; F: string; E: string; M: string }

export const SKIN_TONES: Record<SkinId, SkinColors> = {
  fair: { G: '#fff1e8', F: '#f7d6ca', E: '#f2cab9', M: '#d8ae9c' },   // 하얀 피부
  tan: { G: '#eabb91', F: '#dba37c', E: '#d0966e', M: '#aa7351' },    // 구릿빛
  brown: { G: '#d19a6b', F: '#c1885c', E: '#b57d52', M: '#926142' },  // 갈색
  deep: { G: '#a86e4b', F: '#986342', E: '#8e5b3c', M: '#70452c' },   // 짙은 갈색 — 머리카락(갈색)·눈과 섞이지 않게 붉은 기를 둔다
}

// 기본 피부 (hd.ts의 G) — 눈 깜빡일 때 덮는 색
export const DEFAULT_SKIN = '#fde2cd'
