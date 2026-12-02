import type { Metadata } from 'next'
import HomePage from './HomePage'

// 메인 화면은 화면 코드('use client', app/HomePage.tsx)라 대표 주소(canonical)는 여기서 단다.
// 루트 layout에 canonical을 두면 따로 정하지 않은 하위 페이지까지 전부 메인 주소를 대표로 물려받는다.
export const metadata: Metadata = {
  alternates: { canonical: '/' },
}

export default function Page() {
  return <HomePage />
}
