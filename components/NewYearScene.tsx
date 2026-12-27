// 새해 테마 배경 그림 — 옅은 하늘, 선으로 그린 구름(천천히 흐름), 초록 산 뒤로 떠오르는 붉은 해,
// 양 끝 소나무, 아래쪽 남색 기와지붕과 흰 돌담. 아이디어 공모전 키워드가 theme 'newyear'일 때 컨텐츠 카드 · 키워드 띠 뒤에 깐다.
// 하늘색 배경은 감싸는 칸이 칠한다 (globals.css .is-newyear). 장식이라 스크린 리더에서는 숨긴다.

function Cloud({ x, y, s = 1, className }: { x: number; y: number; s?: number; className?: string }) {
  return (
    <g className={className} transform={`translate(${x} ${y}) scale(${s})`}>
      <path
        d="M0 22 q2 -12 14 -12 q4 -10 16 -8 q8 -8 18 0 q12 -2 14 10 q10 2 8 10 Z"
        fill="#F7FBFD"
        stroke="#9FB3C2"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* 구름 안쪽 소용돌이 — 전통 구름 문양 */}
      <path d="M20 16 q4 -5 9 -1 q-1 4 -5 3" fill="none" stroke="#9FB3C2" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M40 15 q4 -5 9 -1" fill="none" stroke="#9FB3C2" strokeWidth="1.3" strokeLinecap="round" />
    </g>
  )
}

function Pine({ x, flip = false }: { x: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} 0) scale(${flip ? -1 : 1} 1)`}>
      <path d="M0 150 q6 -30 -4 -58 q-6 -18 6 -34" fill="none" stroke="#8A6648" strokeWidth="5" strokeLinecap="round" />
      <path d="M-2 92 q16 -6 28 -18" fill="none" stroke="#8A6648" strokeWidth="3" strokeLinecap="round" />
      <ellipse cx="2" cy="56" rx="22" ry="8" fill="#5E9C6A" />
      <ellipse cx="28" cy="72" rx="20" ry="7" fill="#6FAE77" />
      <ellipse cx="-14" cy="84" rx="18" ry="6.5" fill="#5E9C6A" />
    </g>
  )
}

// fit: cover = 칸을 꽉 채움(넘치는 위쪽은 잘림) · contain = 잘리지 않게 높이에 맞춰 오른쪽 아래에 붙임 (가로로 긴 띠용)
export default function NewYearScene({ className, fit = 'cover' }: { className?: string; fit?: 'cover' | 'contain' }) {
  return (
    <svg className={className} viewBox="0 0 400 160" preserveAspectRatio={fit === 'cover' ? 'xMidYMax slice' : 'xMaxYMax meet'} aria-hidden="true" focusable="false">
      {/* 하늘은 그림 밖(감싸는 칸의 배경, globals.css)에서 칠한다 — 띠에서 그림 가장자리 경계가 안 보이게 */}

      <Cloud className="ny-cloud is-a" x={18} y={14} s={0.9} />
      <Cloud className="ny-cloud is-b" x={300} y={8} s={0.75} />
      <Cloud className="ny-cloud is-c" x={190} y={30} s={0.55} />

      {/* 해 — 산 뒤에서 반쯤 */}
      <circle cx="262" cy="104" r="26" fill="#EE6A52" />
      <circle cx="262" cy="104" r="34" fill="#EE6A52" opacity="0.18" />

      {/* 산 세 겹 */}
      <path d="M90 124 q40 -46 84 -20 q30 -26 66 2 q22 -14 40 4 L300 124 Z" fill="#8CC48E" />
      <path d="M140 124 q34 -34 70 -8 q26 -18 50 0 L270 124 Z" fill="#6FAE77" />
      <path d="M0 124 q30 -22 60 -6 q20 -10 36 6 Z" fill="#9FCF9C" />
      <path d="M300 124 q34 -26 64 -6 q20 -10 36 4 L400 124 Z" fill="#9FCF9C" />

      <Pine x={22} />
      <Pine x={378} flip />

      {/* 기와지붕 — 남색 띠 + 둥근 수막새 줄 */}
      <rect x="0" y="122" width="400" height="9" fill="#3F4F7E" />
      <path d="M0 131 h400 v4 h-400 Z" fill="#56689A" />
      <g fill="#56689A">
        {Array.from({ length: 34 }, (_, i) => (
          <circle key={i} cx={6 + i * 12} cy="136" r="3.6" />
        ))}
      </g>

      {/* 흰 돌담 */}
      <rect x="0" y="139" width="400" height="21" fill="#F4F2EE" />
      <g fill="#DEDAD3">
        {Array.from({ length: 14 }, (_, i) => (
          <rect key={`a${i}`} x={4 + i * 30} y="143" width="20" height="4" rx="2" />
        ))}
        {Array.from({ length: 14 }, (_, i) => (
          <rect key={`b${i}`} x={18 + i * 30} y="151" width="20" height="4" rx="2" />
        ))}
      </g>
    </svg>
  )
}
