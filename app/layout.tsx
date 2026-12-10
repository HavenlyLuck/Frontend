import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import NavbarWrapper from '@/components/NavbarWrapper'
import Footer from '@/components/Footer'
import { AuthProvider } from '@/contexts/AuthContext'
import RaffleAlertWatcher from '@/components/RaffleAlertWatcher'
import FishingLegendBanner from '@/components/FishingLegendBanner'
import SignupRequiredModal from '@/components/SignupRequiredModal'
import MetaPixel from '@/components/MetaPixel'
import ReferralCapture from '@/components/ReferralCapture'

// 제목 글씨 — 로고 글씨와 같은 계열인 티머니 둥근바람 ExtraBold (무료 폰트).
// 파일은 자주 쓰는 한글 2,350자 + 영문·숫자·기호만 남긴 것. 없는 글자는 본문 글씨(Noto Sans KR)로 나온다.
// 굵기 범위를 넓게 선언해서, CSS가 굵기를 얼마로 주든 브라우저가 억지로 더 굵게 만들지 않게 한다.
const display = localFont({
  src: './fonts/TmoneyRoundWindExtraBold.woff2',
  weight: '100 900',
  variable: '--font-display',
  display: 'swap',
})

const SITE_URL = 'https://havenlyluck.com'
const SITE_TITLE = '천운 - 천원의 행운'
const SITE_DESCRIPTION = '천원으로 피규어와 굿즈에 응모하는 행운의 마켓, 천운'

// 카톡·SNS 공유 미리보기. 없으면 카톡이 페이지 안의 아무 이미지(푸터 IBK 마크 등)를 가져간다
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_TITLE, template: '%s | 천운' },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: 'website',
    siteName: '천운',
    url: '/',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: 'ko_KR',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: '천운 - 천원으로 응모하는 행운의 마켓' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/og-image.png'],
  },
  // 구글 서치콘솔·네이버 서치어드바이저 사이트 소유 인증 (<meta name="google-site-verification"> 등으로 나간다)
  verification: {
    google: 'OcfHYVrt5WfDSATyjdqAK63QQWolTRoB1kg7Au0ewLI',
    other: { 'naver-site-verification': '939caf0fd81f22c055eb0b535baf2989aa03a6a2' },
  },
}

// 구조화 데이터 — 구글이 "천운 = 이 회사·이 사이트"로 알아보게 한다 (사람 눈에는 안 보인다).
// "천원의 행운"·"havenlyluck"으로 검색해도 천운으로 묶이고, 검색 결과 사이트 이름·로고·SNS에 쓰인다.
const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: '천운',
      alternateName: ['천원의 행운', 'havenlyluck'],
      url: SITE_URL,
      logo: `${SITE_URL}/apple-icon.png`,
      sameAs: ['https://www.instagram.com/havenlyluck/'],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      name: '천운',
      alternateName: ['천원의 행운', 'havenlyluck'],
      url: SITE_URL,
      publisher: { '@id': `${SITE_URL}/#organization` },
    },
  ],
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={display.variable}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }} />
        <AuthProvider>
          <NavbarWrapper />
          <FishingLegendBanner />
          {/* 내용이 늦게 채워져도 푸터가 화면 안으로 올라왔다 밀려나지 않게 최소 높이를 둔다 (.site-content) */}
          <div className="site-content">{children}</div>
          <Footer />
          <RaffleAlertWatcher />
          <SignupRequiredModal />
        </AuthProvider>
        <MetaPixel />
        <ReferralCapture />
      </body>
    </html>
  )
}
