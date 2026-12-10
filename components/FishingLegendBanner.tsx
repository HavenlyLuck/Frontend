'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { XIcon } from '@phosphor-icons/react'
import { FISHING_OPEN } from '@/lib/features'
import { getFishingLegends, type FishingLegend } from '@/lib/fishing'
import { parseServerTime } from '@/lib/raffle'

export const FISHING_LEGEND_EVENT = 'fishing-legend'
const SHOW_MS = 24 * 60 * 60 * 1000          // 낚은 지 하루 동안만
const DISMISS_KEY = 'fishing-legend-dismissed' // 닫은 공지 (cast_id)

/*
 * 사이트 전체 띠 공지 — 누군가 SS(운룡)를 낚으면 "OOO님이 운룡을 낚았어요". 닫으면 그 공지는 다시 안 뜬다.
 * 낚시 화면에서 SS 연출이 끝나면 FISHING_LEGEND_EVENT로 바로 다시 불러온다.
 */
export default function FishingLegendBanner() {
  const pathname = usePathname()
  const [legend, setLegend] = useState<FishingLegend | null>(null)

  const load = useCallback(() => {
    getFishingLegends(5)
      .then(list => {
        const dismissed = Number(localStorage.getItem(DISMISS_KEY) || 0)
        const ss = list.find(l => l.tier === 'SS' && Date.now() - parseServerTime(l.created_at) < SHOW_MS)
        setLegend(ss && ss.cast_id !== dismissed ? ss : null)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!FISHING_OPEN) return
    load()
    // 미리보기(?debugTier=SS)는 서버 기록이 없으니 detail로 바로 띄운다
    const onLegend = (e: Event) => {
      const id = (e as CustomEvent<{ cast_id: number }>).detail?.cast_id ?? 0
      if (id < 0) setLegend({ cast_id: id, tier: 'SS', fish_name: '운룡', reward_name: '', nickname: '미리보기', created_at: new Date().toISOString() })
      else load()
    }
    window.addEventListener(FISHING_LEGEND_EVENT, onLegend)
    return () => window.removeEventListener(FISHING_LEGEND_EVENT, onLegend)
  }, [load])

  if (!legend || pathname?.startsWith('/admin')) return null

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(legend.cast_id))
    setLegend(null)
  }

  return (
    <div className="fs-legend" role="status">
      <Link href="/contents/fishing" className="fs-legend-text">
        <span className="fs-legend-tag">SS</span>
        <b>{legend.nickname ?? '누군가'}</b>님이 {legend.fish_name}을 낚았어요
      </Link>
      <button type="button" className="fs-legend-close" onClick={dismiss} aria-label="공지 닫기">
        <XIcon size={14} weight="bold" />
      </button>
    </div>
  )
}
