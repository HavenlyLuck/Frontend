// 상점 판매 방식 — 결제 상점 · 쌀포인트 상점 모두 (2026-12-06 다시 정리)
// - 한정(limited): 실물 상품. 게시할 때 올릴 개수를 정하고(수량 조정으로 언제든 바꿈), 다 팔리면 매진(SOLD OUT)으로 구매를 막는다.
//                  남은 개수는 고객에게 보여주지 않는다 (관리자 화면에만)
// - 일반(regular): 쌀포인트 상점의 아바타 · 쌀 응모권처럼 실물이 아닌 상품. 개수 없이 계속 판다
// 서버가 sale_mode를 아직 보내지 않으면 모든 상품을 한정으로 본다
import type { StoreCategory, StorePayType, StoreProductResponse } from './api'

// 일반 상품 한 번에 고를 수 있는 최대 수량 (실수로 너무 많이 누르지 않게)
export const REGULAR_MAX_PER_ORDER = 99

type ProductLike = Pick<StoreProductResponse, 'stock'> & { sale_mode?: StoreProductResponse['sale_mode'] }

export function isRegular(p: ProductLike): boolean {
  return p.sale_mode === 'regular'
}
// 매진 — 한정 상품만 매진된다
export function isSoldOut(p: ProductLike): boolean {
  return !isRegular(p) && p.stock <= 0
}
// 한 번에 고를 수 있는 최대 수량
export function maxOrderQty(p: ProductLike): number {
  return isRegular(p) ? REGULAR_MAX_PER_ORDER : p.stock
}
// 게시할 때 개수 없이(일반) 올리는 상품 — 실물이 아닌 쌀포인트 상점의 아바타 · 쿠폰(쌀 응모권)
export function isUnlimitedCategory(payType: StorePayType, category: StoreCategory | null): boolean {
  return payType === 'ssal' && (category === 'avatar' || category === 'coupon')
}
