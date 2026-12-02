import type { Metadata } from 'next'

// 페이지 제목·설명·대표 주소 — 검색 결과에 그대로 보이는 제목이라 " | 천운" 템플릿 없이 통째로 쓴다.
// 페이지 파일이 화면 코드('use client')라 여기 둔다
export const metadata: Metadata = {
  alternates: { canonical: '/kuji' },
  title: { absolute: '천운 쿠지 | 1,000원 피규어 쿠지 응모' },
  description: '제비를 골라 뽑는 온라인 쿠지. 등급별 경품과 라스트원상까지.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
