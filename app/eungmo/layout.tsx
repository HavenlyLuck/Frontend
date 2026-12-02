import type { Metadata } from 'next'

// 페이지 제목·설명·대표 주소 — 검색 결과에 그대로 보이는 제목이라 " | 천운" 템플릿 없이 통째로 쓴다.
// 페이지 파일이 화면 코드('use client')라 여기 둔다
export const metadata: Metadata = {
  alternates: { canonical: '/eungmo' },
  title: { absolute: '천운 응모 | 천원으로 피규어·굿즈 응모' },
  description: '천원짜리 응모권으로 피규어·굿즈에 응모하고, 응모권이 다 팔리면 바로 추첨해요.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
