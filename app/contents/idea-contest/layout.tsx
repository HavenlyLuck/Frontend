import type { Metadata } from 'next'
import { IDEA_CONTEST_OPEN } from '@/lib/features'

// 페이지 제목·대표 주소 — 페이지 파일이 화면 코드('use client')라 여기 둔다
export const metadata: Metadata = {
  title: '천운 아바타 아이디어 공모전',
  alternates: { canonical: '/contents/idea-contest' },
}

// 리뉴얼 중(IDEA_CONTEST_OPEN = false)에는 주소로 직접 들어와도 COMING SOON 안내만 보여준다
export default function Layout({ children }: { children: React.ReactNode }) {
  if (IDEA_CONTEST_OPEN) return children

  return (
    <div className="home-container" style={{ maxWidth: 960 }}>
      <div className="coming-soon-box large" style={{ marginTop: 32 }}>
        <div className="title">COMING SOON</div>
        <div className="desc">천운 아바타 아이디어 공모전을 새단장하고 있어요. 조금만 기다려 주세요!</div>
      </div>
    </div>
  )
}
