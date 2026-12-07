import type { Metadata } from 'next'
import { LIGHTNING_OPEN } from '@/lib/features'

// 페이지 제목·대표 주소 — 페이지 파일이 화면 코드('use client')라 여기 둔다
export const metadata: Metadata = {
  title: '번개 피하기',
  alternates: { canonical: '/contents/lightning' },
}

// 오픈 전(LIGHTNING_OPEN = false)에는 주소로 직접 들어와도 게임 대신 준비 중 안내만 보여준다
export default function Layout({ children }: { children: React.ReactNode }) {
  if (LIGHTNING_OPEN) return children

  return (
    <div className="home-container" style={{ maxWidth: 960 }}>
      <div className="coming-soon-box large" style={{ marginTop: 32 }}>
        <div className="title">COMING SOON</div>
        <div className="desc">번개 피하기는 곧 열릴 예정이에요. 조금만 기다려 주세요!</div>
      </div>
    </div>
  )
}
