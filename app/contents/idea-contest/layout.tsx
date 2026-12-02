import type { Metadata } from 'next'

// 페이지 제목·대표 주소 — 페이지 파일이 화면 코드('use client')라 여기 둔다
export const metadata: Metadata = {
  title: '천운 아바타 아이디어 공모전',
  alternates: { canonical: '/contents/idea-contest' },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
