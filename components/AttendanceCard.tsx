'use client'

import { useEffect, useState } from 'react'
import { CalendarCheckIcon, CheckIcon } from '@phosphor-icons/react'
import EmojiIcon from '@/components/EmojiIcon'
import { ApiError, checkInAttendance, getMyAttendance, type AttendanceStatusResponse } from '@/lib/api'
import { getValidSession } from '@/lib/auth'
import { notifyPointsUpdated } from '@/hooks/useMyPoints'

/*
 * 마이페이지 출석체크 — 한국 날짜로 하루 한 번 쌀포인트, 10일 연속 출석하면 쌀 응모권 (서버: app/crud/attendance.py).
 * 10칸 출석판: 어제도 출석했으면 이어지고, 하루라도 빠지면 1칸부터 다시. 10칸을 다 채운 다음 날은 새 판.
 * 메인 배너의 "출석체크 하러 가기"가 /mypage#attendance로 바로 온다.
 */
export default function AttendanceCard() {
  const [status, setStatus] = useState<AttendanceStatusResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; tone: 'ok' | 'gift' | 'error' } | null>(null)

  useEffect(() => {
    let cancelled = false
    getValidSession().then(session => {
      if (!session) return
      getMyAttendance(session.token)
        .then(s => { if (!cancelled) setStatus(s) })
        .catch(() => {})
    })
    return () => { cancelled = true }
  }, [])

  const check = async () => {
    if (busy || !status || status.checked_today) return
    setBusy(true)
    setMessage(null)
    try {
      const session = await getValidSession()
      if (!session) throw new ApiError(401, '로그인이 필요해요.')
      const res = await checkInAttendance(session.token)
      setStatus(res)
      setMessage(res.ticket_awarded > 0
        ? { text: `출석 완료! 쌀포인트 +${res.point_awarded.toLocaleString()}P · 쌀 응모권 +${res.ticket_awarded}장`, tone: 'gift' }
        : { text: `출석 완료! 쌀포인트 +${res.point_awarded.toLocaleString()}P`, tone: 'ok' })
      notifyPointsUpdated()   // 네브바·내 포인트 잔액 다시 불러오기
    } catch (err) {
      setMessage({ text: err instanceof ApiError ? err.message : '출석체크 중 오류가 발생했어요. 잠시 뒤 다시 시도해 주세요.', tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const cycle = status?.cycle_days ?? 10
  const streak = status?.streak ?? 0
  const left = cycle - streak

  return (
    <>
      <div className="mypage-section-header" id="attendance">
        <div className="mypage-section-title"><CalendarCheckIcon size={17} weight="fill" color="var(--accent)" /> 출석체크</div>
      </div>

      <div className="attendance-card">
        <div className="attendance-head">
          <div>
            <div className="attendance-title">
              {streak > 0 ? <><b>{streak}일째</b> 연속 출석중!</> : '오늘 첫 출석을 해 보세요'}
            </div>
            <div className="attendance-sub">
              매일 출석하면 쌀포인트 <b>{(status?.point_reward ?? 500).toLocaleString()}P</b> · {cycle}일 연속 출석 시 <b>쌀 응모권 {status?.ticket_reward ?? 1}장 추가 지급</b>
              {status && streak > 0 && streak < cycle && <> · 앞으로 {left}일</>}
            </div>
          </div>
          <button
            type="button"
            className="attendance-btn"
            onClick={check}
            disabled={!status || status.checked_today || busy}
          >
            {!status ? '불러오는 중...' : status.checked_today ? '오늘 출석 완료' : busy ? '출석 중...' : '출석체크 하기'}
          </button>
        </div>

        <ol className="attendance-board" aria-label={`출석판 ${cycle}칸 중 ${streak}칸 채움`}>
          {Array.from({ length: cycle }, (_, i) => {
            const day = i + 1
            const done = day <= streak
            const isGift = day === cycle
            return (
              <li key={day} className={`attendance-cell${done ? ' is-done' : ''}${isGift ? ' is-gift' : ''}`}>
                <span className="attendance-day">{day}일</span>
                <span className="attendance-mark">
                  {done ? <CheckIcon size={16} weight="bold" /> : isGift ? <EmojiIcon name="ssal-ticket" /> : null}
                </span>
                <span className="attendance-prize">{isGift ? <>{status?.point_reward ?? 500}P<br />+ 쌀 응모권</> : `${(status?.point_reward ?? 500)}P`}</span>
              </li>
            )
          })}
        </ol>

        {message && <div className={`attendance-msg is-${message.tone}`} role="status">{message.text}</div>}
      </div>
    </>
  )
}
