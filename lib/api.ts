import type { AvatarConfig } from './avatar/compose'
import type { WearSlot } from './avatar/shopItems'

// 지정이 없으면(로컬 개발) 지금 접속한 주소의 8000번 백엔드로 보낸다.
// 그래서 같은 와이파이의 다른 기기가 http://<맥북 IP>:3000 으로 열어도 IP를 따로 적지 않아도 된다.
export const API_URL = process.env.NEXT_PUBLIC_API_URL
  || (typeof window !== 'undefined' ? `${window.location.protocol}//${window.location.hostname}:8000` : 'http://localhost:8000')

export class ApiError extends Error {
  status: number
  // 서버가 detail을 { code, message }로 줄 때의 code — 예: otp_required, mfa_setup_required
  code?: string
  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

// 서버에 닿지 못했을 때(인터넷 끊김, 서버 오류로 응답 헤더가 빠진 경우 등) 브라우저는 "Failed to fetch" 같은
// 영어 TypeError를 던진다 — 화면에 그대로 나가지 않게 한국어 안내로 바꾼다
export const NETWORK_ERROR_MESSAGE = '서버와 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(0, NETWORK_ERROR_MESSAGE)
  }
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await apiFetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  const data = await res.json().catch(() => null)

  if (!res.ok) {
    const detail = data?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(', ')
        : typeof detail?.message === 'string'
          ? detail.message
          : '요청 처리 중 오류가 발생했습니다.'
    const code = typeof detail?.code === 'string' ? detail.code : undefined
    throw new ApiError(res.status, message, code)
  }

  return data as T
}

export interface SignupPayload {
  login_id: string
  nickname: string
  email: string
  password: string
  identity_verification_id: string  // 포트원 본인인증 ID — 이름·전화번호는 서버가 포트원에서 직접 가져온다
  referral_code?: string | null  // 추천인 코드 (선택)
  event_code?: string | null     // 이벤트 코드 (선택) — 맞으면 쌀 응모권 1장
  // 만 19세 미만이면 필수 — 보호자(법정대리인) 본인인증 ID와 보호자 동의
  guardian_identity_verification_id?: string | null
  guardian_consent?: boolean
  // 가입 동의 — 서버가 동의 여부와 동의 일시를 저장한다 (동의 증거)
  terms_agreed?: boolean            // (필수) 이용약관 동의
  age_14_confirmed?: boolean        // (필수) 만 14세 이상 확인
  review_marketing_agreed?: boolean // (선택) 후기 SNS·홈페이지 홍보 활용 동의
}

export interface SignupResponse {
  user_id: number
  login_id: string
  nickname: string
  email: string
  // 오픈 이벤트로 쌀 응모권 1장을 보관함에 넣었는지 — true면 가입 축하 팝업을 띄운다
  signup_event_ticket?: boolean
  // 이벤트 코드(인플루언서 홍보)로 쌀 응모권 1장을 넣었는지
  event_code_ticket?: boolean
}

export interface LoginPayload {
  login_id: string
  password: string
  // 관리자 2단계 인증 코드 — 서버가 otp_required로 요청했을 때만 보낸다
  otp_code?: string
}

export interface LoginResponse {
  access_token: string
  refresh_token: string
  token_type: string
  is_admin: boolean
}

export interface RefreshResponse {
  access_token: string
  token_type: string
  is_admin: boolean
}

export function signup(payload: SignupPayload) {
  return request<SignupResponse>('/users/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export interface IdentityVerifyResponse {
  name: string | null
  phone: string
  guardian_required: boolean  // 만 19세 미만 — 보호자 본인인증을 해야 가입된다
}

// 포트원 본인인증을 마친 뒤 서버에서 결과를 확인한다 (이미 가입된 번호면 에러)
export function verifyIdentity(identityVerificationId: string) {
  return request<IdentityVerifyResponse>('/users/identity-verification', {
    method: 'POST',
    body: JSON.stringify({ identity_verification_id: identityVerificationId }),
  })
}

// 보호자(법정대리인) 본인인증 확인 — 만 19세 이상이고 가입자와 다른 사람이어야 한다
export function verifyGuardian(identityVerificationId: string, minorIdentityVerificationId: string) {
  return request<{ name: string | null }>('/users/guardian-verification', {
    method: 'POST',
    body: JSON.stringify({
      identity_verification_id: identityVerificationId,
      minor_identity_verification_id: minorIdentityVerificationId,
    }),
  })
}

// 아이디 찾기 — 본인인증한 사람의 아이디를 알려준다 (가입된 계정이 없으면 404)
export function findLoginId(identityVerificationId: string) {
  return request<{ login_id: string; joined_at: string | null }>('/users/find-id', {
    method: 'POST',
    body: JSON.stringify({ identity_verification_id: identityVerificationId }),
  })
}

// 비밀번호 찾기 1단계 — 입력한 아이디의 주인과 본인인증한 사람이 같은지 확인
export function checkPasswordReset(loginId: string, identityVerificationId: string) {
  return request<null>('/users/reset-password/check', {
    method: 'POST',
    body: JSON.stringify({ login_id: loginId, identity_verification_id: identityVerificationId }),
  })
}

// 비밀번호 찾기 2단계 — 새 비밀번호로 바꾼다 (쓴 본인인증은 다시 못 쓴다)
export function resetPassword(loginId: string, identityVerificationId: string, newPassword: string) {
  return request<null>('/users/reset-password', {
    method: 'POST',
    body: JSON.stringify({ login_id: loginId, identity_verification_id: identityVerificationId, new_password: newPassword }),
  })
}

export function login(payload: LoginPayload) {
  return request<LoginResponse>('/users/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function refreshAccessToken(refreshToken: string) {
  return request<RefreshResponse>('/users/refresh', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
}

export type DuplCheckField = 'login_id' | 'nickname' | 'email' | 'phone'

export interface DuplCheckResponse {
  available: boolean
  message: string
}

export function checkDuplicate(field: DuplCheckField, value: string) {
  return request<DuplCheckResponse>('/users/duplCheck', {
    method: 'POST',
    body: JSON.stringify({ field, value }),
  })
}

export function verifyAdmin(token: string) {
  return request<{ is_admin: boolean }>('/admin/verify', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 관리자 2단계 인증(OTP) 등록 1단계 — OTP 앱에 넣을 키와 등록 링크를 받는다
export function setupAdminTotp(token: string) {
  return request<{ secret: string; otpauth_uri: string }>('/users/me/2fa/setup', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 관리자 2단계 인증(OTP) 등록 2단계 — 앱에 뜬 코드가 맞으면 2단계 인증을 거친 새 토큰을 준다
export function enableAdminTotp(token: string, code: string) {
  return request<LoginResponse>('/users/me/2fa/enable', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ code }),
  })
}

export interface PointsResponse {
  ssal_point: number
  // 쌀 응모권 — 이벤트·추천인 등록 보상으로 받는 무료 응모권(보관함에서 아직 안 쓴 장수, 낙첨돼도 쌀포인트 환급 없음, 돈으로는 못 삼)
  // TODO(backend): 아직 운영 서버에 없음 — 생기기 전까지는 0장으로 표시
  ssal_ticket?: number
}

// 쌀포인트 거래 내역 — 최신순. amount는 지급 +, 차감 -
// store_discount: 상점 카드 결제 할인에 사용, store_discount_refund: 그 구매를 취소해 돌려받음, kuji_prize: 쿠지 쌀포인트 상 당첨, storage_convert: (쓰지 않음 — 보관 기한 전환은 쌀 응모권으로 준다), attendance: 출석체크
export type PointTransactionReason = 'store_purchase' | 'admin_grant' | 'raffle_consolation' | 'avatar_purchase' | 'store_discount' | 'store_discount_refund' | 'withdrawal' | 'kuji_prize' | 'storage_convert' | 'attendance' | 'lightning_entry' | 'lightning_prize' | 'idea_contest_prize' | 'fishing_entry' | 'fishing_prize'

export interface PointTransactionResponse {
  transaction_id: number
  amount: number
  balance_after: number
  reason: PointTransactionReason
  reference_id: number | null
  description: string | null
  created_at: string
}

export function getMyPointTransactions(token: string) {
  return request<PointTransactionResponse[]>('/points/transactions', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function getMyPoints(token: string) {
  return request<PointsResponse>('/points/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 출석체크 — 한국 날짜로 하루 한 번 쌀포인트, 10일 연속이면 쌀 응모권 (components/AttendanceCard.tsx)
export interface AttendanceStatusResponse {
  checked_today: boolean
  streak: number          // 지금 출석판에서 채운 칸 수 (0 ~ cycle_days)
  cycle_days: number      // 출석판 칸 수 (10)
  point_reward: number    // 출석 1번마다 쌀포인트
  ticket_reward: number   // cycle_days일 연속이면 쌀 응모권 장수
}

export interface AttendanceCheckResponse extends AttendanceStatusResponse {
  point_awarded: number
  ticket_awarded: number  // 10칸째에만 1
}

export function getMyAttendance(token: string) {
  return request<AttendanceStatusResponse>('/attendance/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function checkInAttendance(token: string) {
  return request<AttendanceCheckResponse>('/attendance/check', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export interface MyProfileResponse {
  user_id: number
  login_id: string
  nickname: string
  email: string
  avatar_url: string | null
  avatar_config: AvatarConfig | null
  trade_count: number
  review_marketing_agreed?: boolean   // (선택) 후기 SNS·홈페이지 홍보 활용에 지금 동의 중인지
}

export function getMyProfile(token: string) {
  return request<MyProfileResponse>('/users/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 후기 SNS·홈페이지 홍보 활용 동의·철회 — 선택 동의라 언제든 바꿀 수 있다 (계정 단위, 내 후기 전체에 적용)
export function setReviewMarketingConsent(token: string, agreed: boolean) {
  return request<MyProfileResponse>('/users/me/review-marketing', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ agreed }),
  })
}

// 비밀번호 변경 — 현재 비밀번호가 맞아야 바뀐다 (성공하면 204, 본문 없음)
// 회원 탈퇴 — 본인 확인을 위해 현재 비밀번호를 같이 보낸다. 성공하면 204.
// 진행 중인 응모·배송이 있어 바로 탈퇴할 수 없으면 400 + 이유 메시지.
export async function deleteMyAccount(token: string, password: string): Promise<void> {
  await request<unknown>('/users/me', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ password }),
  })
}

export async function changeMyPassword(token: string, currentPassword: string, newPassword: string): Promise<void> {
  const res = await apiFetch(`${API_URL}/users/me/password`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, typeof data?.detail === 'string' ? data.detail : '비밀번호를 바꾸지 못했습니다.')
  }
}

export function updateMyAvatar(token: string, config: AvatarConfig) {
  return request<MyProfileResponse>('/users/me/avatar', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(config),
  })
}

export interface AvatarItemResponse {
  item_id: string
  name: string
  price: number // 쌀포인트
  slot: WearSlot
}

export interface AvatarItemPurchaseResponse {
  item_id: string
  points_spent: number
  remaining_ssal_point: number
}

export function getAvatarItems() {
  return request<AvatarItemResponse[]>('/avatar-items')
}

// 내가 보유한 아바타 아이템 id 목록
export function getMyAvatarItems(token: string) {
  return request<string[]>('/avatar-items/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function purchaseAvatarItem(token: string, itemId: string) {
  return request<AvatarItemPurchaseResponse>(`/avatar-items/${itemId}/purchase`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export interface RaffleProductResponse {
  raffle_product_id: number
  product_name: string
  description: string | null
  price_krw: number
  ticket_price: number
  total_slots: number
  sold_slots: number
  image_url: string | null
  gallery_urls?: string[]   // 상세 사진 ("상품 상세보기", 대표 사진 제외) — lib/productGallery.ts
  // funding: 상점 상품의 응모 전환 모금 중 (응모 목록에는 전환된 뒤에 나온다)
  status: 'funding' | 'open' | 'completed' | 'cancelled'
  starts_at: string
  ends_at: string
  drawn_at: string | null
  winner_entry_number: number | null
  winner_user_id: number | null
  // 당첨자 닉네임 — 화면에서는 일부를 가려(maskNickname) 보여준다. 탈퇴한 당첨자면 비어 있어 응모 번호로 표시
  winner_nickname?: string | null
  // 당첨자가 당첨결과를 확인한 시각(UTC) — 없으면 아직 안 봄. 홈 당첨 소식 띠는 이 뒤에만 띄운다
  winner_checked_at?: string | null
  remaining_seconds: number
  is_open: boolean
  remaining_slots: number
  // 응모권이 매진된 시각(UTC) — 이 시각 + 1분에 서버가 자동 추첨한다
  sold_out_at: string | null
  // drand 공개 난수 추첨 — 라운드는 매진 순간 정해지고, 난수·서명은 추첨 뒤에 채워진다
  drand_round: number | null
  drand_randomness: string | null
  drand_signature: string | null
  // 고객이 상점 상품을 응모로 전환(모금)해서 열린 응모면 그 상점 상품 id. 천운이 직접 올린 응모는 null (lib/raffle.ts isOfficialRaffle)
  funding_store_product_id?: number | null
}

export function getRaffleProducts(status?: 'open' | 'completed' | 'cancelled') {
  const query = status ? `?status=${status}` : ''
  return request<RaffleProductResponse[]>(`/raffles${query}`)
}

export function getRaffleProduct(raffleProductId: number) {
  return request<RaffleProductResponse>(`/raffles/${raffleProductId}`)
}

// 번개 추첨 화면에 세울 응모자 — 응모 번호와 캐릭터 착장(저장 안 한 사람은 null)
export interface RaffleCastMember {
  entry_number: number
  ticket_count: number
  avatar_config: AvatarConfig | null
  nickname: string | null
}

export interface RaffleDrawCastResponse {
  raffle_product_id: number
  sold_out_at: string | null
  draw_at: string | null
  winner_entry_number: number | null
  drand_round: number | null
  drand_randomness: string | null
  cast: RaffleCastMember[]
}

// 추첨이 끝난 상품은 로그인 없이(token null)도 받을 수 있다 — 추첨 전에는 응모한 사람만
export function getRaffleDrawCast(token: string | null, raffleProductId: number) {
  return request<RaffleDrawCastResponse>(`/raffles/${raffleProductId}/draw-cast`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
}

export interface RaffleEntryResponse {
  entry_id: number
  raffle_product_id: number
  ticket_count: number
  amount_paid: number  // 결제 금액(원)
  created_at: string
  entry_number: number
}

export interface RaffleEntryCreateResponse extends RaffleEntryResponse {
  total_ticket_count: number
}

export function getMyRaffleEntriesForProduct(token: string, raffleProductId: number) {
  return request<RaffleEntryResponse[]>(`/raffles/${raffleProductId}/entries/me`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 마이페이지 구매 내역 1건 — 카드 결제 1건 (응모권 · 쿠지 · 결제 상점)
// status: paid(결제 완료) / refunded(환불됨 — 응모 취소·구매 취소 등). 부분 취소 후엔 quantity·amount가 남은 만큼
// store_funding: 상점 상품의 응모 전환 모금 응모권
export type PaymentOrderType = 'raffle_entry' | 'kuji_draw' | 'store_purchase' | 'store_funding' | 'shipping_fee' | 'fishing_cast'

export interface MyPaymentResponse {
  payment_id: string
  order_type: PaymentOrderType
  target_id: number
  product_name: string
  image_url: string | null
  quantity: number
  amount: number
  point_used?: number  // 일반 상점: 할인에 쓴 쌀포인트
  status: 'paid' | 'refunded'
  paid_at: string
}

export function getMyPayments(token: string) {
  return request<MyPaymentResponse[]>('/payments/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export interface MyRaffleEntryResponse {
  entry_id: number
  raffle_product_id: number
  ticket_count: number
  amount_paid: number  // 결제 금액(원)
  entry_number: number
  created_at: string
  product_name: string
  image_url: string | null
  price_krw: number
  status: 'funding' | 'open' | 'completed' | 'cancelled'
  ends_at: string
  sold_out_at: string | null
  winner_entry_number: number | null
  result_checked_at?: string | null  // 당첨결과를 확인한 시각 (없으면 아직 안 봄)
  funding_store_product_id?: number | null  // 응모 전환 모금 중이면 그 상점 상품
  bought_in_funding?: boolean  // 전환 모금 때 산 응모권 — 응모 상품으로 전환된 뒤에는 취소할 수 없다
}

export function getMyRaffleEntries(token: string) {
  return request<MyRaffleEntryResponse[]>('/raffles/entries/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 매진 전(추첨 시작 전) 응모 취소 — 이 상품에 내가 산 응모권 전부를 취소하고 카드 결제를 환불한다.
// TODO(백엔드): 아직 운영 서버에 없을 수 있는 엔드포인트. 매진됐거나 마감된 응모는 서버가 거절해야 하고,
// 취소된 칸은 다시 판매 가능해야 한다.
// 내 응모 취소 결과 — refunded가 false면 카드 환불 요청이 잠시 실패해 서버가 자동으로 다시 시도하는 중
export interface RaffleEntryCancelResponse {
  raffle_product_id: number
  cancelled_tickets: number
  remaining_tickets: number
  returned_free_tickets: number  // 무료 응모권으로 응모한 장수 중 보관함으로 돌려준 수
  refunded: boolean
}

// ticketCount장만 취소 (최근에 산 응모권부터). 생략하면 전부 취소
// 당첨결과 확인 기록 — 한 번 본 결과는 어느 기기에서 들어가도 다시 '참여 중'으로 뜨지 않는다
export function markRaffleResultChecked(token: string, raffleProductId: number) {
  return request<null>(`/raffles/${raffleProductId}/result-checked`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function cancelMyRaffleEntries(token: string, raffleProductId: number, ticketCount?: number) {
  return request<RaffleEntryCancelResponse>(`/raffles/${raffleProductId}/entries/me/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ticket_count: ticketCount ?? null }),
  })
}

export interface CreateRaffleProductPayload {
  product_name: string
  description?: string
  price_krw: number
  image: Blob
  duration_days: number
  // 재고 품목에서 고른 경우 — 서버가 그 품목 1개를 이 응모에 묶는다
  inventory_item_id?: number
  // 등록 상품 연결(재고 확인·묶기 없이 "어떤 물건인지"만) — 주간 장부가 매입 원가를 찾는 데 쓴다. TODO(백엔드): 받기 전엔 무시됨
  catalog_item_id?: number
}

export interface StoreProductResponse {
  store_product_id: number
  product_name: string
  description: string | null
  pay_type: StorePayType
  price: number
  stock: number
  image_url: string | null
  gallery_urls?: string[]   // 상세 사진 ("상품 상세보기", 대표 사진 제외) — lib/productGallery.ts
  funding_disabled?: boolean   // 응모 전환 막기 (랜덤 상품 등) — 상세에 응모 전환 칸이 안 나온다
  funding_active?: boolean     // 목록에서만: 응모 전환 모금이 진행 중 — 카드에 "응모 전환 진행중" 배지
  sold_count?: number | null   // 관리자 목록에서만: 지금까지 팔린 개수 (구매 취소 제외)
  catalog_item_id?: number | null   // 등록 상품 — 수량을 늘릴 때 남은 재고 확인용
  // 판매 방식 (결제·쌀포인트 상점 모두) — limited: 남은 개수 표시·다 팔리면 매진 / regular: 개수 없이 계속 판매.
  // TODO(백엔드): 아직 안 보내면 모두 한정으로 본다 (lib/storeStock.ts)
  sale_mode?: 'limited' | 'regular'
  created_at: string
  // 상점 세부 탭 분류 — 결제 상점: figure | goods | card / 쌀포인트 상점: coupon | goods | avatar
  // 분류 도입 전에 등록된 상품은 null
  category: StoreCategory | null
}

export type StoreCategory = 'figure' | 'goods' | 'card' | 'coupon' | 'avatar'
// cash: 카드 결제(원) 상품, ssal: 쌀포인트 상품
export type StorePayType = 'cash' | 'ssal'

// 상점별 분류 — 상점 세부 탭과 관리자 상품 등록 폼이 같이 쓴다
export const STORE_CATEGORIES: Record<StorePayType, { id: StoreCategory; label: string }[]> = {
  cash: [
    { id: 'figure', label: '피규어' },
    { id: 'goods', label: '굿즈' },
    { id: 'card', label: '카드' },
  ],
  ssal: [
    { id: 'goods', label: '피규어·굿즈' },
    { id: 'coupon', label: '쿠폰' },
    { id: 'avatar', label: '아바타' },
  ],
}

// 품절 상품은 기본으로 빠진다 (응모 전환 모금 중인 상품은 재고 0이어도 나온다).
// 관리자 화면·상품 상세처럼 품절 상품도 필요하면 includeSoldOut
// adminToken을 주면 관리자용으로 — 상품마다 팔린 개수(sold_count)가 같이 온다
export function getStoreProducts(payType?: StorePayType, includeSoldOut = false, adminToken?: string) {
  const params = new URLSearchParams()
  if (payType) params.set('pay_type', payType)
  if (includeSoldOut) params.set('include_sold_out', 'true')
  const query = params.toString()
  return request<StoreProductResponse[]>(`/store-products${query ? `?${query}` : ''}`,
    adminToken ? { headers: { Authorization: `Bearer ${adminToken}` } } : {})
}

// ── 게시한 상품 고치기 (관리자) — 판매가 시작되면 가격 · 응모권 수 · 마감 기한 · 장당 가격은 서버가 막는다 ──
// TODO(백엔드): 아래 세 PATCH 전부 (보내지 않은 칸은 그대로)
export function updateStoreProductInfo(token: string, id: number, patch: { product_name?: string; price?: number; description?: string | null; category?: StoreCategory }) {
  return request<StoreProductResponse>(`/store-products/${id}/info`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(patch),
  })
}
// price_krw · duration_days는 응모권이 한 장도 안 팔렸을 때만 (duration_days: 1 · 3 · 7 · 14, 지금부터 다시 셈)
export function updateRaffleProductInfo(token: string, id: number, patch: { product_name?: string; description?: string | null; price_krw?: number; duration_days?: number }) {
  return request<RaffleProductResponse>(`/raffles/${id}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(patch),
  })
}
// ticket_price는 한 장도 안 뽑혔을 때만
export function updateKujiSetInfo(token: string, id: number, patch: { title?: string; description?: string | null; ticket_price?: number }) {
  return request<KujiSetAdminResponse>(`/kuji/${id}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(patch),
  })
}

// 상점 상품의 응모 전환 모금 현황 — 응모권(가격 ÷ 응모권 가격)의 1/3(threshold)이 팔리면 응모 상품으로 전환된다
export interface StoreFundingStatus {
  available: boolean               // 지금 응모권을 사서 모금에 참여(또는 새로 시작)할 수 있는지
  unavailable_reason?: string | null  // available이 false인 이유 (같은 상품 응모 진행 중 · 재고 없음 등)
  raffle_product_id: number | null // 진행 중인 모금 (없으면 아직 아무도 시작하지 않음)
  sold_slots: number
  threshold: number
  total_slots: number
  ticket_price: number
  ends_at: string | null           // 모금 마감 (UTC) — 이때까지 못 모으면 전부 환불
  duration_days: number            // 새 모금의 기간
  // 로그인한 사람이 전환 응모권을 살 수 없는 기한 (UTC) — 전환 후 모금 응모권을 취소하면 3일
  banned_until?: string | null
}

export interface StoreProductDetailResponse extends StoreProductResponse {
  funding?: StoreFundingStatus | null  // 결제 상점 상품만
  // 쌀 응모권(쿠폰) 상품만 — 계정당 한 주에 살 수 있는 장수, 로그인했으면 이번 주에 이미 산 장수
  weekly_limit?: number | null
  bought_this_week?: number | null
}

// 로그인했으면 token을 넘긴다 — 전환 응모권 구매 제한(funding.banned_until)이 내 기준으로 내려온다
export function getStoreProduct(storeProductId: number, token?: string) {
  return request<StoreProductDetailResponse>(`/store-products/${storeProductId}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
}

export interface StorePurchaseResponse {
  storage_item_id: number | null  // 쌀 응모권 상품은 보관함 상품이 아니라 쌀 응모권으로 받아서 없다
  store_product_id: number
  quantity: number
  amount_spent: number
  pay_type: StorePayType
  remaining_stock: number
  point_used?: number  // 일반 상점: 할인에 쓴 쌀포인트 (카드 결제 금액 = amount_spent - point_used)
  free_tickets?: number  // 쌀 응모권 상품: 받은 쌀 응모권 장수
}

// 쌀포인트 상품 구매 (결제 상점 상품은 lib/payment.ts의 카드 결제로 산다)
export function purchaseStoreProduct(token: string, storeProductId: number, quantity: number) {
  return request<StorePurchaseResponse>(`/store-products/${storeProductId}/purchase`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ quantity }),
  })
}

export interface StorageItemResponse {
  storage_item_id: number
  source: 'raffle' | 'store' | 'kuji' | 'lightning' | 'idea_contest' | 'fishing'
  raffle_product_id: number | null
  store_product_id: number | null
  kuji_set_id: number | null
  kuji_prize_id: number | null
  product_name: string
  image_url: string | null
  quantity: number
  price_krw: number | null
  pay_type: StorePayType | null
  amount_spent: number | null  // 결제 상점·쿠지는 원, 쌀포인트 상점은 쌀포인트
  status: 'ready' | 'requested' | 'shipped'   // (쌀포인트로 바뀐 converted 상품은 보관함 목록에 오지 않는다)
  convert_tickets?: number | null  // 응모 당첨·쿠지 상품 — 보관 기한(30일)이 지나면 바뀔 쌀 응모권 장수 (서버 계산, 상점 구매는 null)
  address_id: number | null
  // 배송 신청 때 낸 배송비 결제 — 같은 값인 상품끼리 같이 신청한 한 상자 (배송 취소도 같이 된다)
  shipping_payment_id: string | null
  requested_at: string | null
  created_at: string
  // 관리자가 발송 처리할 때 저장된다
  carrier: string | null
  tracking_number: string | null
  shipped_at: string | null
  delivered_at?: string | null  // 있으면 배송 완료, 없으면(발송 후) 배송중
}

export function getMyStorage(token: string) {
  return request<StorageItemResponse[]>('/storage/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 배송 신청은 배송비 카드 결제로 한다 — lib/payment.ts payWithCard({ order_type: 'shipping_fee', ... })

// 배송 신청 취소 — 발송 전 상품만. 같은 배송비로 같이 신청한 상품은 함께 보관함으로 돌아가고 배송비는 카드로 환불된다
export function cancelShipping(token: string, storageItemId: number) {
  return request<StorageItemResponse[]>(`/storage/${storageItemId}/cancel-shipping`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 보관함에서 상점 구매 취소 — 배송 신청 전인 카드 결제 상점 구매만 (쌀포인트 구매는 취소 불가)
export function cancelStorePurchase(token: string, storageItemId: number) {
  return request<StorageItemResponse[]>(`/storage/${storageItemId}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 관리자 배송 관리 — 배송 신청된 보관함 상품 + 누가 · 어디로
export interface AdminShippingItemResponse extends StorageItemResponse {
  user_id: number
  nickname: string
  address: Pick<AddressResponse, 'recipient' | 'phone' | 'zip_code' | 'address1' | 'address2'> | null
}

export function getAdminShippingItems(token: string, status: 'requested' | 'shipped') {
  return request<AdminShippingItemResponse[]>(`/storage/admin?status=${status}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 같은 박스로 보낸 상품들에 택배사 · 송장번호를 넣고 발송 완료로 바꾼다
export function markItemsShipped(token: string, storageItemIds: number[], carrier: string, trackingNumber: string) {
  return request<AdminShippingItemResponse[]>('/storage/admin/ship', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ storage_item_ids: storageItemIds, carrier, tracking_number: trackingNumber }),
  })
}

export interface AddressResponse {
  address_id: number
  label: string
  recipient: string
  phone: string
  zip_code: string | null
  address1: string
  address2: string | null
  is_default: boolean
  created_at: string
}

export interface CreateAddressPayload {
  label?: string
  recipient: string
  phone: string
  zip_code?: string
  address1: string
  address2?: string
  is_default?: boolean
}

export function getMyAddresses(token: string) {
  return request<AddressResponse[]>('/addresses/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function createAddress(token: string, payload: CreateAddressPayload) {
  return request<AddressResponse>('/addresses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  })
}

// 배송지는 5개까지 — 새로 등록해서 넘치면 서버가 기본이 아닌 오래된 배송지부터 정리한다
export const MAX_ADDRESSES = 5

export function setDefaultAddress(token: string, addressId: number) {
  return request<AddressResponse>(`/addresses/${addressId}/default`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 배송지 삭제 — 기본 배송지를 지우면 서버가 남은 것 중 가장 최근 배송지를 기본으로 바꾼다
export function deleteAddress(token: string, addressId: number) {
  return request<null>(`/addresses/${addressId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 관리자 재고 관리 — 품목(떼 온 물건) · 입고 기록 · 상품에 걸린 수량
export interface InventoryItemResponse {
  item_id: number
  name: string
  image_url: string | null
  memo: string | null
  description: string | null   // 상품 설명 · 상품정보제공고시 — 상품 등록 때 "재고에서 고르기"로 복사된다
  total_received: number   // 지금까지 입고된 수량
  reserved: number         // 응모·쿠지·상점에 걸려 있는(판매 중) 수량
  sold: number             // 팔려서 나간 수량
  available: number        // 아무 상품에도 안 쓴 수량 = total_received - reserved - sold
  avg_unit_cost: number    // 입고 단가의 수량 가중 평균(원)
  last_received_at: string | null
  posted_in?: string[]     // 목록에서만: 지금 판매 중인 곳 ("응모", "상점(일반)", "상점(쌀포인트)", "쿠지") — 비면 아무 데도 안 올라감
  // 재고 조정 합계(+ 늘림 / − 줄임: 파손 · 분실 · 실사 차이 · 증정) — 입고 · 평균 원가와 별개로 재고만 바꾼다.
  // TODO(백엔드): 아직 안 보냄 (없으면 0으로 본다). available에도 더해서 내려 주기
  adjusted?: number
}

// 재고 조정 — 입고 기록을 고치지 않고 실물 수량만 맞춘다 (매입 기록 · 원가는 그대로)
export type InventoryAdjustReason = 'damaged' | 'lost' | 'count' | 'giveaway' | 'other'
export const INVENTORY_ADJUST_REASONS: { id: InventoryAdjustReason; label: string }[] = [
  { id: 'damaged', label: '파손' },
  { id: 'lost', label: '분실' },
  { id: 'count', label: '실사 차이' },
  { id: 'giveaway', label: '증정 · 샘플' },
  { id: 'other', label: '기타' },
]

// TODO(백엔드): POST /inventory/adjustments — { item_id, quantity(± 정수, 0 아님), reason, memo } → 저장 · 재고 · 장부 반영
export function createInventoryAdjustment(
  token: string,
  payload: { item_id: number; quantity: number; reason: InventoryAdjustReason; memo?: string },
) {
  return request<unknown>('/inventory/adjustments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  })
}

export interface InventoryReceiptResponse {
  receipt_id: number
  item_id: number
  quantity: number
  unit_cost: number        // 1개당 매입 단가(원, 부가세 포함)
  received_at: string      // 매입일 YYYY-MM-DD
  supplier: string | null
  memo: string | null
  tax_free?: boolean       // 면세 입고 — TODO(백엔드): 아직 안 보냄 (그동안 메모 앞 "[면세]"로 구분, lib/catalog.ts)
  created_at: string
}

export interface InventoryAllocationResponse {
  product_type: 'raffle' | 'kuji' | 'store' | 'content'
  product_id: number
  product_name: string
  reserved: number
  sold: number
}

export interface InventoryItemDetailResponse extends InventoryItemResponse {
  receipts: InventoryReceiptResponse[]
  allocations: InventoryAllocationResponse[]
}

export interface CreateInventoryReceiptPayload {
  item_id?: number         // 기존 품목에 추가 입고할 때
  name?: string            // 새 품목일 때
  image?: Blob             // 새 품목일 때 (선택)
  description?: string     // 새 품목일 때 (선택) — 상품 설명 · 상품정보제공고시
  quantity: number
  unit_cost: number
  received_at: string
  supplier?: string
  memo?: string
  tax_free?: boolean       // TODO(백엔드): 받기 전엔 무시됨
}

export function getInventoryItems(token: string) {
  return request<InventoryItemResponse[]>('/inventory/items', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function getInventoryItem(token: string, itemId: number) {
  return request<InventoryItemDetailResponse>(`/inventory/items/${itemId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function createInventoryReceipt(token: string, payload: CreateInventoryReceiptPayload) {
  const formData = new FormData()
  if (payload.item_id != null) formData.append('item_id', String(payload.item_id))
  if (payload.name) formData.append('name', payload.name)
  if (payload.image) formData.append('image', payload.image)
  if (payload.description) formData.append('description', payload.description)
  formData.append('quantity', String(payload.quantity))
  formData.append('unit_cost', String(payload.unit_cost))
  formData.append('received_at', payload.received_at)
  if (payload.supplier) formData.append('supplier', payload.supplier)
  if (payload.memo) formData.append('memo', payload.memo)
  if (payload.tax_free != null) formData.append('tax_free', String(payload.tax_free))

  const res = await apiFetch(`${API_URL}/inventory/receipts`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = data?.detail
    throw new ApiError(res.status, typeof detail === 'string' ? detail : '입고 등록 중 오류가 발생했습니다.')
  }
  return data as InventoryItemDetailResponse
}

// 등록 상품(품목) 이름·설명 고치기 — 이미 게시한 상품은 그대로, 다음에 이 품목으로 게시하는 상품에 복사된다
// TODO(백엔드): name은 서버가 받기 전까지 무시된다
export function updateInventoryItem(token: string, itemId: number, payload: { name?: string; description: string | null }) {
  return request<InventoryItemDetailResponse>(`/inventory/items/${itemId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  })
}

// 입고 기록 고치기·지우기 — 이미 상품에 올렸거나 팔린 수량보다 적게 만들 수는 없다(서버가 막아야 함)
export type UpdateInventoryReceiptPayload = Partial<Pick<InventoryReceiptResponse, 'quantity' | 'unit_cost' | 'received_at' | 'supplier' | 'memo'>>

export function updateInventoryReceipt(token: string, receiptId: number, payload: UpdateInventoryReceiptPayload) {
  return request<InventoryReceiptResponse>(`/inventory/receipts/${receiptId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  })
}

export function deleteInventoryReceipt(token: string, receiptId: number) {
  return request<null>(`/inventory/receipts/${receiptId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 상품에 연결된 재고 품목 — 연결이 없으면 null
export type InventoryLinkType = 'raffle' | 'store' | 'kuji_prize' | 'kuji_last_one'

export function getInventoryItemForProduct(token: string, productType: InventoryLinkType, productId: number) {
  return request<InventoryItemResponse | null>(`/inventory/products/${productType}/${productId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 재고·자금 손익 — 기간(한국 날짜, 양 끝 포함)의 판매 기록 · 부대비용 · 입고 금액
export interface SaleRecordResponse {
  id: string
  date: string             // YYYY-MM-DD (한국 시간)
  type: '응모' | '쿠지' | '상점'
  pay: 'cash' | 'ssal'
  title: string
  buyer: string
  revenue: number          // 카드 결제 금액(원). 쌀포인트 결제는 0
  ssal_price: number       // 쌀포인트로 산 경우 쓴 쌀포인트
  cost: number             // 나간 물건의 원가 합계(원)
  item_id: number | null
}

export interface ExpenseResponse {
  expense_id: number
  spent_on: string         // YYYY-MM-DD
  label: string
  amount: number
}

export interface FinanceResponse {
  sales: SaleRecordResponse[]
  expenses: ExpenseResponse[]
  purchases: number        // 이 기간 입고(물건 사는 데 쓴 돈)
}

export function getFinance(token: string, from: string, to: string) {
  return request<FinanceResponse>(`/finance?${new URLSearchParams({ from, to })}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 관리자 주간 장부 (GET /admin/ledger) — 기간(한국 날짜, 양 끝 포함, 최대 1년)의 판매 · 물건 나감 · 회차.
// 여기서는 상품별로 팔린 개수와 재고 계산에 필요한 것만 받는다 (lib/adminSales.ts)
export interface LedgerOutflow {
  at: string
  round_id: string | null          // raffle-12 · kuji-3 · store-5
  catalog_item_id: number | null   // 등록 상품 (연결 안 했으면 null)
  item_name: string
  quantity: number                 // 반품 · 보관 기한 전환 · 재고로 되돌리기(물건이 회사에 남음)는 음수, 재고 조정은 −조정 수량
  // reclaim: 관리자가 보관함 상품을 재고로 되돌림 · adjust: 재고 조정 (파손 · 분실 · 실사 차이 · 증정 · 기타)
  reason: 'raffle_win' | 'kuji_prize' | 'kuji_last_one' | 'store_sale' | 'ssal_shop' | 'storage_convert' | 'return' | 'reclaim' | 'adjust' | 'content_prize'   // content_prize: 번개 피하기 · 공모전 실제 상품 당첨
  adjust_reason?: InventoryAdjustReason | null   // reason=adjust만: 조정 사유
  memo?: string | null                           // reason=adjust만: 조정 메모
  // reason=content_prize만: 누가 당첨됐는지. TODO(백엔드): 아직 안 보냄 — app/crud/ledger.py 308·321·352행에 user_id·nickname 추가 필요
  user_id?: number | null
  nickname?: string | null
}

export interface LedgerRound {
  round_id: string
  kind: 'raffle' | 'kuji' | 'store_cash' | 'store_ssal'
  title: string
  status: string                   // 상점: on_sale | sold_out | deleted
  price: number
  tickets_total: number | null
  tickets_sold: number             // 상점: 지금까지 팔린 개수 (구매 취소된 것 빼고)
  created_at: string | null
  closed_at: string | null
  // 응모만: 당첨 상품의 보관함 줄 (되돌리기용). TODO(백엔드): 아직 안 보냄
  winner_storage_item?: LedgerStorageItem | null
}

// 판매 기록 · 회차에 붙는 보관함 상품 — 관리자 "재고로 되돌리기" 대상
export interface LedgerStorageItem {
  storage_item_id: number
  name: string
  quantity: number
  status: 'ready' | 'requested' | 'shipped' | 'converted' | 'reclaimed'
  delivered?: boolean   // 배송 완료(직접 전달 포함)
}

// 판매 한 줄 (결제 1건 · 쌀포인트 구매 1건) — 개인정보 없이 user_id만
export interface LedgerSale {
  id: string
  at: string                       // UTC
  kind: 'raffle' | 'kuji' | 'store_cash' | 'store_ssal' | 'shipping_fee'
  round_id: string | null
  title: string
  user_id: number
  pay: 'cash' | 'ssal' | 'ssal_ticket'
  tickets: number                  // 응모권 · 제비 장수 / 상점 구매 수량
  amount_krw: number               // 카드 결제 금액(원)
  amount_ssal: number              // 쓴 쌀포인트 (쌀포인트 상점 · 카드 상점 할인)
  status: 'pending' | 'confirmed' | 'refunded'
  // 쿠지만: 이 결제로 나간 상 (라스트원은 grade "라스트원", 쌀포인트 상은 point_amount)
  prizes?: { grade: string; name: string; quantity: number; point_amount?: number | null }[] | null
  // 상점만: 이 결제로 보관함에 들어간 상품 (되돌리기용). TODO(백엔드): 아직 안 보냄
  storage_items?: LedgerStorageItem[] | null
}

// 관리자 재고로 되돌리기 — 보관 중(ready)인 보관함 상품을 빼고 등록 상품 재고로 돌린다 (돈 · 게시 수량은 그대로)
// TODO(백엔드): POST /storage/admin/{storage_item_id}/reclaim
export function reclaimStorageItem(token: string, storageItemId: number) {
  return request<unknown>(`/storage/admin/${storageItemId}/reclaim`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 배송완료 처리 (관리자) — 배송 신청을 안 했어도 '직접 전달'로 바로 배송 완료. 이미 택배로 보낸 건 완료만 찍는다
// 배송완료 처리 전 확인 — 고른 보관함 상품의 받는 사람 · 배송지 · 택배사 · 송장
export function getAdminStorageItems(token: string, storageItemIds: number[]) {
  const qs = storageItemIds.map(id => `ids=${id}`).join('&')
  return request<AdminShippingItemResponse[]>(`/storage/admin/items?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function completeStorageItems(token: string, storageItemIds: number[]) {
  return request<{ completed: number }>('/storage/admin/complete', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ storage_item_ids: storageItemIds }),
  })
}

export interface LedgerResponse {
  sales: LedgerSale[]
  outflows: LedgerOutflow[]
  rounds: LedgerRound[]
}

export function getLedger(token: string, from: string, to: string) {
  return request<LedgerResponse>(`/admin/ledger?${new URLSearchParams({ from, to })}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function createExpense(token: string, payload: Pick<ExpenseResponse, 'spent_on' | 'label' | 'amount'>) {
  return request<ExpenseResponse>('/finance/expenses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  })
}

export function deleteExpense(token: string, expenseId: number) {
  return request<null>(`/finance/expenses/${expenseId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 관리자 상품 판매 종료·수량 조정 — 남은 물건은 서버가 재고로 되돌린다

// 응모 취소: 매진 전에만. 산 사람 전원에게 카드 결제를 취소(전액 환불)하고 물건 1개를 재고로 되돌린다
export function cancelRaffleProduct(token: string, raffleProductId: number) {
  return request<RaffleProductResponse>(`/raffles/${raffleProductId}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 쿠지 판매 종료: 이미 뽑힌 제비는 그대로, 아직 안 뽑힌 상품과 라스트원상은 재고로 되돌린다
export function closeKujiSet(token: string, kujiSetId: number) {
  return request<KujiSetAdminResponse>(`/kuji/${kujiSetId}/close`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 상점 수량 조정: 줄이면 줄인 만큼 재고로, 늘리면 재고에서 더 가져온다 (0이면 판매 종료)
export function updateStoreProductStock(token: string, storeProductId: number, stock: number) {
  return request<StoreProductResponse>(`/store-products/${storeProductId}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ stock }),
  })
}

// 품절 상품 삭제 (재고 0일 때만) — 구매 내역은 그대로 남고 목록·상세에서만 사라진다
export async function deleteStoreProduct(token: string, storeProductId: number): Promise<void> {
  const res = await apiFetch(`${API_URL}/store-products/${storeProductId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, typeof data?.detail === 'string' ? data.detail : '상품을 삭제하지 못했습니다.')
  }
}

export interface AddressSearchItem {
  zip_code: string
  road_address: string
  jibun_address: string
  building_name: string
}

export interface AddressSearchResponse {
  total: number
  page: number
  items: AddressSearchItem[]
}

export function searchAddress(token: string, keyword: string, page = 1) {
  const query = new URLSearchParams({ keyword, page: String(page) })
  return request<AddressSearchResponse>(`/addresses/search?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export interface CreateStoreProductPayload {
  product_name: string
  description?: string
  pay_type: StorePayType
  price: number
  stock: number
  category: StoreCategory
  image?: Blob
  // 재고 품목에서 고른 경우 — 서버가 stock만큼 그 품목을 이 상품에 묶는다
  inventory_item_id?: number
  funding_disabled?: boolean   // 결제 상점만 — 응모 전환 막기
  sale_mode?: 'limited' | 'regular'   // 한정 / 일반 (TODO(백엔드): 서버가 받기 전엔 무시됨)
  catalog_item_id?: number   // 등록 상품 연결(재고 묶기 없음) — TODO(백엔드): 받기 전엔 무시됨
}

export async function createStoreProduct(token: string, payload: CreateStoreProductPayload) {
  const formData = new FormData()
  formData.append('product_name', payload.product_name)
  if (payload.description) formData.append('description', payload.description)
  formData.append('pay_type', payload.pay_type)
  formData.append('price', String(payload.price))
  formData.append('stock', String(payload.stock))
  formData.append('category', payload.category)
  if (payload.image) formData.append('image', payload.image)
  if (payload.inventory_item_id != null) formData.append('inventory_item_id', String(payload.inventory_item_id))
  if (payload.funding_disabled) formData.append('funding_disabled', 'true')
  if (payload.sale_mode) formData.append('sale_mode', payload.sale_mode)
  if (payload.catalog_item_id != null) formData.append('catalog_item_id', String(payload.catalog_item_id))

  const res = await apiFetch(`${API_URL}/store-products`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  })

  const data = await res.json().catch(() => null)

  if (!res.ok) {
    const detail = data?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(', ')
        : typeof detail?.message === 'string'
          ? detail.message
          : '요청 처리 중 오류가 발생했습니다.'
    const code = typeof detail?.code === 'string' ? detail.code : undefined
    throw new ApiError(res.status, message, code)
  }

  return data as StoreProductResponse
}

export interface KujiPrizeResponse {
  kuji_prize_id: number
  tier: 'upper' | 'lower'
  grade: string
  name: string
  image_url: string | null
  quantity: number
  remaining_quantity: number
  // 쌀포인트 상 — 뽑히면 보관함 대신 이만큼 쌀포인트를 바로 적립 (실물 상이면 null). TODO(백엔드): 아직 안 보냄
  point_amount?: number | null
}

export interface KujiSetResponse {
  kuji_set_id: number
  title: string
  description: string | null
  image_url: string | null
  ticket_price: number
  total_tickets: number
  remaining_tickets: number
  status: 'open' | 'sold_out' | 'closed'
  prizes: KujiPrizeResponse[]
  last_one_name: string | null
  last_one_image_url: string | null
  created_at: string
  // 마지막 제비가 나간 시각(UTC) — 이 시각부터 하루 동안만 목록에 매진 카드로 남긴다
  // TODO(backend): 아직 안 내려줌. 없으면 매진 카드가 계속 남아 있다
  sold_out_at?: string | null
}

// 관리자용 — 원가·예상 매출 포함
export interface KujiSetAdminResponse extends KujiSetResponse {
  prizes: (KujiPrizeResponse & { cost: number })[]
  last_one_cost: number | null
  total_cost: number
  expected_revenue: number
}

export interface CreateKujiPrize {
  tier: 'upper' | 'lower'
  name: string
  quantity: number
  cost: number
  point_amount?: number   // 쌀포인트 상 (하위상만) — TODO(백엔드): 받기 전엔 무시돼 실물 상으로 저장된다
  image?: Blob
  // 재고 품목에서 고른 경우 — 서버가 quantity만큼 그 품목을 이 상에 묶는다
  inventory_item_id?: number
  catalog_item_id?: number   // 등록 상품 연결(재고 묶기 없음) — TODO(백엔드): 받기 전엔 무시됨
}

export interface CreateKujiSetPayload {
  title: string
  description?: string
  ticket_price: number
  image: Blob
  prizes: CreateKujiPrize[]
  last_one?: { name: string; cost: number; image?: Blob; inventory_item_id?: number; catalog_item_id?: number }
}

export interface KujiBoardResponse {
  kuji_set_id: number
  version: number
  total_tickets: number
  remaining_tickets: number
  drawn: { ticket_number: number; grade: string }[]
}

export interface KujiDrawResponse {
  ok: boolean
  drawn: { ticket_number: number; kuji_prize_id: number; grade: string; tier: 'upper' | 'lower'; name: string; image_url: string | null; point_amount?: number | null }[]
  last_one: { name: string; image_url: string | null } | null
  amount_paid: number  // 결제 금액(원)
  conflict_ticket_numbers: number[]
  board: KujiBoardResponse
}

export function getKujiSets(status?: KujiSetResponse['status']) {
  return request<KujiSetResponse[]>(`/kuji${status ? `?status=${status}` : ''}`)
}

export function getKujiSet(kujiSetId: number) {
  return request<KujiSetResponse>(`/kuji/${kujiSetId}`)
}

// 메인 "당첨 소식" 띠에 쓰는 최근 쿠지 당첨 — 상위상(A상 등)과 라스트원상만, 최신순
// 쿠지 당첨 소식 — 상위상·라스트원상만, 최신순 (GET /kuji/recent-wins, 로그인 없이)
export interface KujiRecentWin {
  kuji_set_id: number
  kuji_title: string
  tier: 'upper' | 'lower'    // 라스트원상은 'upper'로
  grade: string              // 'A' 같은 등급. 라스트원상이면 'LAST ONE'
  prize_name: string
  is_last_one: boolean
  winner_nickname: string | null
  drawn_at: string           // 뽑은 시각(UTC)
}

export function getKujiRecentWins(limit = 10) {
  return request<KujiRecentWin[]>(`/kuji/recent-wins?limit=${limit}`)
}

// since가 서버의 최신 버전과 같으면 바뀐 게 없어서 null
export function getKujiBoard(kujiSetId: number, since?: number) {
  return request<KujiBoardResponse | null>(`/kuji/${kujiSetId}/board${since != null ? `?since=${since}` : ''}`)
}


export function getKujiSetsAdmin(token: string) {
  return request<KujiSetAdminResponse[]>('/kuji/admin', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 쿠지 한 판 등록 — 상품 사진은 prize_images로 모아 보내고 각 상품의 image_index로 가리킨다
export async function createKujiSet(token: string, payload: CreateKujiSetPayload) {
  const formData = new FormData()
  formData.append('title', payload.title)
  if (payload.description) formData.append('description', payload.description)
  formData.append('ticket_price', String(payload.ticket_price))
  formData.append('image', payload.image)
  let imageCount = 0
  const prizes = payload.prizes.map(({ image, ...prize }) => {
    if (!image) return prize
    formData.append('prize_images', image)
    return { ...prize, image_index: imageCount++ }
  })
  formData.append('prizes', JSON.stringify(prizes))
  if (payload.last_one) {
    formData.append('last_one_name', payload.last_one.name)
    formData.append('last_one_cost', String(payload.last_one.cost))
    if (payload.last_one.image) formData.append('last_one_image', payload.last_one.image)
    if (payload.last_one.inventory_item_id != null) formData.append('last_one_inventory_item_id', String(payload.last_one.inventory_item_id))
    if (payload.last_one.catalog_item_id != null) formData.append('last_one_catalog_item_id', String(payload.last_one.catalog_item_id))
  }

  const res = await apiFetch(`${API_URL}/kuji`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  })

  const data = await res.json().catch(() => null)

  if (!res.ok) {
    const detail = data?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(', ')
        : typeof detail?.message === 'string'
          ? detail.message
          : '요청 처리 중 오류가 발생했습니다.'
    const code = typeof detail?.code === 'string' ? detail.code : undefined
    throw new ApiError(res.status, message, code)
  }

  return data as KujiSetAdminResponse
}

export async function createRaffleProduct(token: string, payload: CreateRaffleProductPayload) {
  const formData = new FormData()
  formData.append('product_name', payload.product_name)
  if (payload.description) formData.append('description', payload.description)
  formData.append('price_krw', String(payload.price_krw))
  formData.append('image', payload.image)
  formData.append('duration_days', String(payload.duration_days))
  if (payload.inventory_item_id != null) formData.append('inventory_item_id', String(payload.inventory_item_id))
  if (payload.catalog_item_id != null) formData.append('catalog_item_id', String(payload.catalog_item_id))

  const res = await apiFetch(`${API_URL}/raffles`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  })

  const data = await res.json().catch(() => null)

  if (!res.ok) {
    const detail = data?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(', ')
        : typeof detail?.message === 'string'
          ? detail.message
          : '요청 처리 중 오류가 발생했습니다.'
    const code = typeof detail?.code === 'string' ? detail.code : undefined
    throw new ApiError(res.status, message, code)
  }

  return data as RaffleProductResponse
}

// ── 카드 결제 (포트원) — 응모권 · 쿠지 제비 · 결제 상점 상품 · 배송비 ──
export type PaymentOrder =
  | { order_type: 'raffle_entry'; target_id: number; quantity: number }
  | { order_type: 'kuji_draw'; target_id: number; ticket_numbers: number[] }
  // point_use: 쌀포인트 할인 (구매 금액의 20%까지, 1P = 1원)
  | { order_type: 'store_purchase'; target_id: number; quantity: number; point_use?: number }
  | { order_type: 'store_funding'; target_id: number; quantity: number }  // target_id = 상점 상품
  | { order_type: 'shipping_fee'; target_id: number; storage_item_ids: number[] }  // target_id = 배송지
  | { order_type: 'fishing_cast'; target_id: 0; quantity: 1 }  // 구름 낚시 1회 (lib/fishing.ts)

export interface PaymentPrepareResponse {
  // 없으면 결제창을 열지 않는다 — 쿠지에서 고른 제비가 이미 나간 경우
  payment_id: string | null
  order_name: string
  amount: number  // 카드로 낼 금액 (쌀포인트 할인 뒤)
  point_used?: number
  customer: { full_name: string; phone_number: string; email: string } | null
  conflict_ticket_numbers: number[]
}

export interface PaymentCompleteResponse {
  payment_id: string
  order_type: PaymentOrder['order_type']
  // cancelled: 결제 후 지급할 수 없어 결제를 자동 취소함(message에 이유), pending: 아직 결제 확인 전
  status: 'paid' | 'pending' | 'failed' | 'cancelled'
  message: string | null
  // 메타 픽셀 Purchase용 — 실제 카드 결제 금액, 상품, 수량
  amount: number
  target_id: number
  quantity: number
  raffle_entry: RaffleEntryCreateResponse | null
  kuji_draw: KujiDrawResponse | null
  store_purchase: StorePurchaseResponse | null
  shipping?: StorageItemResponse[] | null  // 배송비 — 배송 신청된 보관함 상품들
  fishing_cast?: import('./fishing').FishingCastResult | null  // 구름 낚시 — 서버가 정한 등급 · 보상
}

export function preparePayment(token: string, order: PaymentOrder) {
  return request<PaymentPrepareResponse>('/payments/prepare', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(order),
  })
}

export function completePayment(token: string, paymentId: string) {
  return request<PaymentCompleteResponse>(`/payments/${encodeURIComponent(paymentId)}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}

// ── 배송 조회 (스마트택배) — 내 배송 내역에 있는 송장만 조회된다 ──
// level: 1 배송준비 · 2 집화완료 · 3 배송중 · 4 지점 도착 · 5 배송출발 · 6 배송완료
export interface TrackingDetail {
  time: string
  where: string
  kind: string
  level: number | null
}

export interface TrackingResponse {
  carrier: string
  tracking_number: string
  complete: boolean
  level: number | null
  estimate: string | null
  details: TrackingDetail[]  // 최신순
}

export function trackMyParcel(token: string, carrier: string, trackingNumber: string) {
  const q = new URLSearchParams({ carrier, tracking_number: trackingNumber })
  return request<TrackingResponse>(`/storage/tracking?${q}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// ── 추천인 코드 · 보관함 무료 응모권 ──
export interface ReferralSummaryResponse {
  referral_code: string              // 내 추천인 코드
  referred_by_nickname: string | null // 내가 등록한 추천인
  can_register: boolean               // 지금 추천인을 등록할 수 있는지 (추천인 없음 + 응모권 구매 전)
  invited_count: number               // 내 코드로 등록한 사람 수
  rewarded_count: number              // 그중 첫 구매까지 해서 받은 추천 응모권 수
}

export function getMyReferral(token: string) {
  return request<ReferralSummaryResponse>('/referrals/me', { headers: { Authorization: `Bearer ${token}` } })
}

export function registerReferral(token: string, referralCode: string) {
  return request<ReferralSummaryResponse>('/referrals/register', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ referral_code: referralCode }),
  })
}

// first_purchase: 첫 구매 선물 응모권(related = 나를 추천한 사람), referral: 추천 응모권(related = 내가 추천한 사람),
// signup_event: 오픈 이벤트 가입 선물, store_purchase: 쌀포인트 상점에서 산 응모권, idea_contest: 아바타 아이디어 공모전 수상,
// storage_convert: 보관 기한 전환, review_photo: 사진 후기 보상, attendance: 출석체크 10일 연속, admin_grant: 운영자 지급
export interface FreeTicketResponse {
  free_ticket_id: number
  kind: 'first_purchase' | 'referral' | 'signup_event' | 'store_purchase' | 'idea_contest' | 'storage_convert' | 'review_photo' | 'attendance' | 'lightning' | 'fishing' | 'event_code' | 'admin_grant'
  related_nickname: string | null
  created_at: string
}

export function getMyFreeTickets(token: string) {
  return request<FreeTicketResponse[]>('/referrals/tickets', { headers: { Authorization: `Bearer ${token}` } })
}

// 보관함 — 아직 쓰지 않은 쌀 응모권을 받은 경로(종류 · 관련 회원)별로 묶은 장수
export interface FreeTicketGroupResponse {
  kind: FreeTicketResponse['kind']
  related_nickname: string | null
  count: number
  first_at: string | null
  last_at: string | null
}

export function getMyFreeTicketGroups(token: string) {
  return request<FreeTicketGroupResponse[]>('/referrals/tickets/groups', { headers: { Authorization: `Bearer ${token}` } })
}

// 보관함 무료 응모권으로 결제 없이 응모
export function enterRaffleWithFreeTickets(token: string, raffleProductId: number, ticketCount: number) {
  return request<RaffleEntryCreateResponse>(`/raffles/${raffleProductId}/entries/free`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ticket_count: ticketCount }),
  })
}

// 보관함 쌀 응모권으로 상점 상품의 응모 전환 모금에 참여 (모금이 없으면 새로 열린다)
export function fundStoreWithFreeTickets(token: string, storeProductId: number, ticketCount: number) {
  return request<RaffleEntryCreateResponse>(`/store-products/${storeProductId}/funding/free`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ ticket_count: ticketCount }),
  })
}

// ── 관리자 알림톡 (솔라피) ──
export type AlimtalkKind = 'raffle_entered' | 'raffle_sold_out' | 'raffle_failed' | 'shipped' | 'raffle_almost' | 'content_won' | 'shipping_requested' | 'storage_deadline'
export type AlimtalkStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'skipped'

export interface AlimtalkMessageResponse {
  message_id: number
  user_id: number
  nickname: string | null
  kind: AlimtalkKind
  data: Record<string, string | number | boolean | null>
  status: AlimtalkStatus
  attempts: number
  solapi_message_id: string | null
  error: string | null
  created_at: string
  sent_at: string | null
}

export interface AlimtalkOverviewResponse {
  configured: boolean
  templates: { kind: AlimtalkKind; label: string; configured: boolean }[]
  counts: Partial<Record<AlimtalkStatus, number>>
  messages: AlimtalkMessageResponse[]
}

export function getAlimtalkOverview(token: string, status?: AlimtalkStatus) {
  return request<AlimtalkOverviewResponse>(`/admin/alimtalk${status ? `?status=${status}` : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

// 실패했거나 보내지 않은 알림톡을 다시 보낸다 (서버가 10초 안에 보낸다)
export function retryAlimtalk(token: string, messageId: number) {
  return request<AlimtalkMessageResponse>(`/admin/alimtalk/${messageId}/retry`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
}
