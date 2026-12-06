// 배송 규칙 — 화면 안내 문구가 모두 이 값을 쓴다 (2026-11 결정)
// 배송비는 보관함에서 배송 신청할 때 한 번 결제한다. 여러 상품을 한 번에 신청하면 묶어서 한 상자로 보내고 배송비도 한 번만.
// 결제는 카드 결제 종류 shipping_fee로 하고, 발송 전이면 배송 내역에서 취소하고 배송비를 환불받는다.
// SHIPPING_FEE는 백엔드 app/core/config.py의 SHIPPING_FEE와 같아야 한다 (실제 결제 금액은 서버 값)
export const SHIPPING_FEE = 4000
export const SHIP_WITHIN_BUSINESS_DAYS = 7

export const SHIPPING_FEE_TEXT = `${SHIPPING_FEE.toLocaleString()}원`
// 한 줄 안내 — 상품 상세·결제 창·보관함에 그대로 쓴다
// 배송 신청할 때·신청이 끝났을 때 보여주는 출고 안내 (보관함 배송 신청 창, 신청 완료 알림)
export const SHIP_LEAD_NOTICE = `배송 신청 후 영업일 기준 ${SHIP_WITHIN_BUSINESS_DAYS}일 안에 출고돼요. 출고되면 송장번호를 알림톡으로 알려 드려요.`
export const SHIP_DONE_MESSAGE = `배송 신청이 접수되었어요. 영업일 기준 ${SHIP_WITHIN_BUSINESS_DAYS}일 안에 출고되고, 출고되면 송장번호를 알려 드려요.`
export const SHIPPING_NOTICE = `배송비 ${SHIPPING_FEE_TEXT}은 보관함에서 배송 신청할 때 따로 결제돼요. 여러 상품을 한 번에 신청하면 묶어서 보내고 배송비도 ${SHIPPING_FEE_TEXT} 한 번만 내요. 신청 후 영업일 기준 ${SHIP_WITHIN_BUSINESS_DAYS}일 안에 발송해요.`

// 택배 없이 직접 건네준 경우 (지인 · 현장 전달) — 송장 대신 "-"를 보낸다 (서버가 송장번호를 필수로 받음).
// TODO(백엔드): 택배사가 "직접 전달"이면 송장 없이 받고, 배송 출발 알림톡 · 배송 조회를 건너뛰고 바로 배송 완료
export const DIRECT_HANDOFF = '직접 전달'
export const DIRECT_HANDOFF_TRACKING = '-'
export const isDirectHandoff = (carrier: string | null | undefined) => carrier === DIRECT_HANDOFF
