import { request } from './api'

/*
 * 구름 낚시 (컨텐츠) — 한 번 던질 때마다 카드 1,000원. 결제가 확인되는 순간 서버(app/crud/fishing.py)가 등급을 정하고
 * 보상까지 지급한다. 이 화면은 서버가 준 결과를 연출만 한다 (릴 감기 같은 조작은 결과에 영향 없음).
 * 카드 결제는 lib/payment.ts payWithCard({ order_type: 'fishing_cast', target_id: 0, quantity: 1 }) — payment_id가 중복 방지 키.
 */

export type FishingTier = 'SS' | 'S' | 'A' | 'B' | 'C'
export type FishingRewardKind = 'point' | 'ticket' | 'goods'
export type FishingPayMethod = 'card' | 'point' | 'ticket'

export const TIER_ORDER: FishingTier[] = ['SS', 'S', 'A', 'B', 'C']

// 등급 색 — 화면 · 캔버스 · 결과 카드가 같이 쓴다 (초록은 쓰지 않는다)
export const TIER_STYLE: Record<FishingTier, { color: string; accent: string; glow: string; label: string }> = {
  SS: { color: '#F25065', accent: '#FFD36A', glow: '242, 80, 101', label: 'SS' },
  S: { color: '#FFD36A', accent: '#FFF1C2', glow: '255, 211, 106', label: 'S' },
  A: { color: '#A98BFF', accent: '#E3D8FF', glow: '169, 139, 255', label: 'A' },
  B: { color: '#7FC4FF', accent: '#D8EEFF', glow: '127, 196, 255', label: 'B' },
  C: { color: '#C9CED6', accent: '#F2F2F0', glow: '201, 206, 214', label: 'C' },
}

// 릴 감기 길이 — 높은 등급일수록 길고 묵직하게
export const REEL_MS: Record<FishingTier, number> = { C: 700, B: 1000, A: 1500, S: 2200, SS: 3000 }

export interface FishingTierInfo {
  tier: FishingTier
  fish_name: string
  reward_kind: FishingRewardKind
  reward_amount: number
  reward_name: string
  reward_image_url: string | null
  weight_ppm: number   // 확률 (백만분율) — % = weight_ppm / 10,000
}

export interface FishingConfig {
  price: number
  ticket_price: number
  pay_methods: FishingPayMethod[]
  open: boolean
  closed_reason: string | null
  tiers: FishingTierInfo[]
  ss_remaining: number | null
  pity: { count: number; progress: number } | null
}

export interface FishingCastResult {
  cast_id: number
  payment_id: string | null
  pay_method: FishingPayMethod
  tier: FishingTier
  fish_name: string
  reward_kind: FishingRewardKind
  reward_amount: number
  reward_name: string
  reward_image_url: string | null
  tease: boolean   // 처음엔 B 색으로 보였다가 진짜 색으로 (위로만)
  pity: boolean
  created_at: string
  revealed: boolean
}

export interface FishingLegend {
  cast_id: number
  tier: FishingTier
  fish_name: string
  reward_name: string
  nickname: string | null
  created_at: string
}

// 확률 표시 — 0.1% · 0.9% · 5% · 25% · 69%
export function formatPercent(ppm: number): string {
  const p = ppm / 10_000
  return `${Number.isInteger(p) ? p : p.toFixed(p < 1 ? (p < 0.1 ? 2 : 1) : 2).replace(/0+$/, '').replace(/\.$/, '')}%`
}

const auth = (token?: string | null): HeadersInit => (token ? { Authorization: `Bearer ${token}` } : {})

export function getFishingConfig(token?: string | null) {
  return request<FishingConfig>('/fishing/config', { headers: auth(token) })
}

export function getCastByPayment(token: string, paymentId: string) {
  return request<FishingCastResult>(`/fishing/casts/by-payment/${encodeURIComponent(paymentId)}`, { headers: auth(token) })
}

export function getUnrevealedCast(token: string) {
  return request<FishingCastResult | null>('/fishing/unrevealed', { headers: auth(token) })
}

export function markCastRevealed(token: string, castId: number) {
  return request<{ ok: boolean }>(`/fishing/casts/${castId}/revealed`, { method: 'POST', headers: auth(token) })
}

// 쌀포인트 · 응모권으로 던지기 (서버 설정을 켰을 때만) — 같은 키로 다시 보내면 같은 결과
export function castWithoutCard(token: string, payMethod: 'point' | 'ticket', idempotencyKey: string) {
  return request<FishingCastResult>('/fishing/cast', {
    method: 'POST', headers: auth(token), body: JSON.stringify({ pay_method: payMethod, idempotency_key: idempotencyKey }),
  })
}

export function getFishingLegends(limit = 10) {
  return request<FishingLegend[]>(`/fishing/legends?limit=${limit}`)
}

// ---------- 관리자 ----------

export interface FishingTierAdmin {
  tier: FishingTier
  fish_name: string
  reward_kind: FishingRewardKind
  reward_amount: number
  catalog_item_id: number | null
  reward_name: string | null
  reward_image_url?: string | null
  weight_ppm: number
  season_stock: number | null
  stock?: number | null
}

export interface FishingAdmin {
  saved: boolean
  tiers: FishingTierAdmin[]
  problem: string | null
  closed_reason: string | null
  price: number
  pay_methods: FishingPayMethod[]
  pity_enabled: boolean
  pity_count: number
}

export function getFishingAdmin(token: string) {
  return request<FishingAdmin>('/admin/fishing', { headers: auth(token) })
}

export function saveFishingAdmin(token: string, tiers: FishingTierAdmin[]) {
  return request<FishingAdmin>('/admin/fishing', { method: 'PUT', headers: auth(token), body: JSON.stringify({ tiers }) })
}
