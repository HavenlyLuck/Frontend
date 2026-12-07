import { request } from './api'

/*
 * 번개 피하기 (컨텐츠) — 쌀포인트 1,000P를 내고 좌/우 중 번개가 안 떨어질 쪽을 고른다 (50%).
 * 피할 때마다 단계가 올라가고, 매 단계 "상품받기" 또는 "한번 더 제끼기"를 고른다. 맞으면 상품 없이 끝.
 * 번개 쪽은 서버(app/crud/lightning.py)가 정하고 이 화면은 결과를 보여주기만 한다.
 */

export type LightningSide = 'left' | 'right'

export interface LightningPrize {
  stage: number
  kind: 'point' | 'ticket' | 'avatar_voucher' | 'goods'
  amount: number
  name: string
}

export interface LightningGame {
  game_id: number
  stage: number   // 지금까지 피한 단계 수 (0~7)
  status: 'playing' | 'claimed' | 'lost'
  prize_stage: number | null
  last_pick: LightningSide | null
  last_strike: LightningSide | null
  current_prize: LightningPrize | null
  next_prize: LightningPrize | null
}

export interface LightningStatus {
  entry_fee: number
  prizes: LightningPrize[]
  game: LightningGame | null
  balance: number | null
}

export interface LightningAction extends LightningStatus {
  result: 'dodged' | 'hit' | 'claimed' | null
  awarded: LightningPrize | null
}

const auth = (token?: string | null): HeadersInit => (token ? { Authorization: `Bearer ${token}` } : {})

export function getLightning(token?: string | null) {
  return request<LightningStatus>('/lightning', { headers: auth(token) })
}

export function startLightning(token: string) {
  return request<LightningAction>('/lightning/start', { method: 'POST', headers: auth(token) })
}

export function dodgeLightning(token: string, side: LightningSide) {
  return request<LightningAction>('/lightning/dodge', { method: 'POST', headers: auth(token), body: JSON.stringify({ side }) })
}

export function claimLightning(token: string) {
  return request<LightningAction>('/lightning/claim', { method: 'POST', headers: auth(token) })
}
