import LogoMark from '@/components/LogoMark'

// 응모상품 제목 옆 — 신규 상품 등록 요일 안내 (응모 목록 · 홈 화면). 스타일은 globals.css .eungmo-weekly
export default function RaffleWeeklyBadge() {
  return (
    <span className="eungmo-weekly">
      <LogoMark className="eungmo-weekly-logo" />
      매주 토요일 신규 상품 등록
    </span>
  )
}
