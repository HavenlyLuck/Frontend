import { request } from './api'

/*
 * 컨텐츠 상품 (관리자 "상품 게시 > 컨텐츠") — 번개 피하기 1~7단계 · 아이디어 공모전 1~3등에 거는 상품.
 * 종류: 쌀포인트 · 쌀 응모권 · 실제 상품(등록 상품에서 고름, 당첨되면 재고에서 1개 빠짐) · 아바타 교환권.
 * 서버: app/crud/content_prize.py — 번개 피하기는 7단계가 다 등록되고 실제 상품 재고가 있어야 열린다.
 */

export type ContentId = 'lightning' | 'idea_contest'
export type ContentPrizeKind = 'point' | 'ticket' | 'goods' | 'avatar_voucher'

export interface ContentPrize {
  slot: number
  kind: ContentPrizeKind
  amount: number
  name: string
  image_url: string | null
  catalog_item_id: number | null
  stock: number | null   // 실제 상품의 지금 재고
}

export interface ContentPrizesResponse {
  content: ContentId
  slots: number
  prizes: ContentPrize[]
  defaults: ContentPrize[]   // 공모전 — 등록 전 시상에 쓰는 기본 상품
}

export interface ContentPrizeInput {
  slot: number
  kind: ContentPrizeKind
  amount?: number
  catalog_item_id?: number | null
  name?: string | null
}

export function getContentPrizes(token: string, content: ContentId) {
  return request<ContentPrizesResponse>(`/admin/content-prizes/${content}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 그 컨텐츠의 칸을 통째로 바꾼다 — 빈 목록이면 모두 내림
export function saveContentPrizes(token: string, content: ContentId, prizes: ContentPrizeInput[]) {
  return request<ContentPrizesResponse>(`/admin/content-prizes/${content}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ prizes }),
  })
}

export const CONTENT_PRIZE_KIND_LABEL: Record<ContentPrizeKind, string> = {
  point: '쌀포인트',
  ticket: '쌀 응모권',
  goods: '실제 상품',
  avatar_voucher: '아바타 교환권',
}
