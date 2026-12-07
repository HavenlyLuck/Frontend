'use client'

import Link from 'next/link'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, GiftIcon, LightningIcon, SpeakerHighIcon, SpeakerSlashIcon } from '@phosphor-icons/react'
import PixelAvatar from '@/components/PixelAvatar'
import { ApiError, getMyProfile } from '@/lib/api'
import { getValidSession, promptSignup } from '@/lib/auth'
import { DEFAULT_AVATAR, type AvatarConfig } from '@/lib/avatar/compose'
import { notifyPointsUpdated } from '@/hooks/useMyPoints'
import {
  claimLightning, dodgeLightning, getLightning, startLightning,
  type LightningPrize, type LightningSide, type LightningStatus,
} from '@/lib/lightning'
import { playRumble, playSafe, playThunder, playTick, playZap } from '@/lib/lightningSound'

/*
 * 번개 피하기 — 1,000P로 시작해 좌/우 중 한 쪽으로 피한다 (번개는 50%로 한 쪽에 떨어진다).
 * 피하면 그 단계 상품이 걸리고 "상품받기"(받고 끝) 또는 "한번 더 제끼기"(다음 단계) 중에 고른다.
 * 번개 쪽은 서버가 정한다 — 이 화면은 결과를 연출만 한다. 새로고침해도 진행 중인 판은 서버에 남아 이어서 할 수 있다.
 *
 * 연출 순서: 돌진(잔상) → 암전·우르릉 → 경고 표시가 좌우를 오가다 느려지며 멈춤 → 충전 스파크 → 낙뢰(섬광·흔들림·파편) → 판정 도장
 */

type Phase = 'idle' | 'choose' | 'animating' | 'decide' | 'hit' | 'claimed'
type Scene = 'calm' | 'dark' | 'roulette' | 'charge' | 'strike' | 'result'

interface Bolt {
  main: string
  branches: string[]
  sparks: { dx: number; dy: number; delay: number }[]
}

const DASH_MS = 450      // 캐릭터가 옆으로 돌진
const DARK_MS = 750      // 하늘이 어두워지고 우르릉 (서버 응답도 이 사이에 기다린다)
const CHARGE_MS = 550    // 떨어질 자리에 스파크가 모인다
const STRIKE_MS = 380    // 번개가 꽂히는 순간
const VERDICT_MS = 1500  // 판정 도장을 보여주는 시간
// 경고 표시가 옮겨가는 간격 — 빠르게 시작해 점점 느려진다
const ROULETTE_GAPS = [55, 55, 60, 65, 75, 85, 100, 120, 145, 175, 215, 265, 330, 420]

const SOUND_KEY = 'lightning-sound'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const rand = (a: number, b: number) => a + Math.random() * (b - a)
const other = (s: LightningSide): LightningSide => (s === 'left' ? 'right' : 'left')

// 매번 다른 모양의 번개 — viewBox 0 0 100 300, 위(구름)에서 아래(땅 가운데 50,300)까지 지그재그 + 곁가지
function makeBolt(): Bolt {
  const pts: [number, number][] = [[50 + rand(-8, 8), 0]]
  let [x, y] = pts[0]
  while (y < 270) {
    y += rand(16, 30)
    x = Math.min(82, Math.max(18, x + rand(-16, 16)))
    pts.push([x, Math.min(y, 285)])
  }
  pts.push([50 + rand(-3, 3), 300])
  const toStr = (p: [number, number][]) => p.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')

  const branches: string[] = []
  const count = 3 + Math.floor(Math.random() * 2)
  for (let b = 0; b < count; b++) {
    const from = pts[1 + Math.floor(Math.random() * Math.max(1, pts.length - 4))]
    const dir = Math.random() < 0.5 ? -1 : 1
    const seg: [number, number][] = [from]
    let [bx, by] = from
    const len = 3 + Math.floor(Math.random() * 3)
    for (let i = 0; i < len; i++) {
      bx += dir * rand(5, 13)
      by += rand(10, 22)
      seg.push([bx, by])
    }
    branches.push(toStr(seg))
  }

  const sparks = Array.from({ length: 14 }, (_, i) => {
    const angle = Math.PI + (Math.PI * (i + rand(0.1, 0.9))) / 14   // 위쪽 반원으로 튄다
    const dist = rand(40, 95)
    return { dx: Math.cos(angle) * dist, dy: Math.sin(angle) * dist, delay: rand(0, 90) }
  })
  return { main: toStr(pts), branches, sparks }
}

function prizeNote(p: LightningPrize) {
  if (p.kind === 'point') return '쌀포인트로 바로 들어가요'
  if (p.kind === 'ticket') return '보관함의 쌀 응모권으로 들어가요'
  if (p.kind === 'goods') return '보관함에 들어가요 (배송 신청)'
  return '운영자가 확인 후 지급해 드려요'
}

export default function LightningPage() {
  const [status, setStatus] = useState<LightningStatus | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [stage, setStage] = useState(0)
  const [avatar, setAvatar] = useState<AvatarConfig>(DEFAULT_AVATAR)
  const [awarded, setAwarded] = useState<LightningPrize | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 연출 상태
  const [scene, setScene] = useState<Scene>('calm')
  const [pos, setPos] = useState<'center' | LightningSide>('center')
  const [dashing, setDashing] = useState(false)
  const [marker, setMarker] = useState<LightningSide | null>(null)
  const [strike, setStrike] = useState<LightningSide | null>(null)
  const [bolt, setBolt] = useState<Bolt | null>(null)
  const [outcome, setOutcome] = useState<'safe' | 'hit' | null>(null)
  const [scorch, setScorch] = useState<LightningSide | null>(null)
  const [shaking, setShaking] = useState(false)
  const [sound, setSound] = useState(true)

  const mounted = useRef(true)
  const soundRef = useRef(true)

  useEffect(() => {
    const saved = localStorage.getItem(SOUND_KEY)
    if (saved === 'off') { setSound(false); soundRef.current = false }
  }, [])

  useEffect(() => {
    mounted.current = true
    getValidSession().then(session => {
      getLightning(session?.token)
        .then(s => {
          if (!mounted.current) return
          setStatus(s)
          // 진행 중인 판이 있으면 이어서 — 이미 피한 단계가 있으면 받을지/더 할지부터
          if (s.game) {
            setStage(s.game.stage)
            setPhase(s.game.stage > 0 ? 'decide' : 'choose')
          }
        })
        .catch(() => setError('게임 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'))
      if (session) getMyProfile(session.token).then(p => { if (mounted.current && p.avatar_config) setAvatar(p.avatar_config) }).catch(() => {})
    })
    return () => { mounted.current = false }
  }, [])

  const sfx = (fn: () => void) => { if (soundRef.current) { try { fn() } catch { /* 소리 실패는 무시 */ } } }

  const toggleSound = () => {
    const next = !sound
    setSound(next)
    soundRef.current = next
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
  }

  const prizes = status?.prizes ?? []
  const maxStage = prizes.length || 7
  const fee = status?.entry_fee ?? 1000
  const currentPrize = stage > 0 ? prizes[stage - 1] : null
  const nextPrize = prizes[stage] ?? null

  const token = async () => {
    const session = await getValidSession()
    if (!session) { promptSignup(); return null }
    return session.token
  }

  const fail = (err: unknown) => {
    setError(err instanceof ApiError ? err.message : '요청 처리 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.')
  }

  const clearScene = () => {
    setScene('calm')
    setPos('center')
    setMarker(null)
    setStrike(null)
    setBolt(null)
    setOutcome(null)
    setScorch(null)
  }

  const start = async () => {
    if (busy) return
    setError(null)
    const t = await token()
    if (!t) return
    setBusy(true)
    try {
      const res = await startLightning(t)
      setStatus(res)
      setStage(res.game?.stage ?? 0)
      setAwarded(null)
      clearScene()
      setPhase(res.game && res.game.stage > 0 ? 'decide' : 'choose')
      notifyPointsUpdated()
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  const dodge = async (side: LightningSide) => {
    if (busy || phase !== 'choose') return
    setError(null)
    const t = await token()
    if (!t) return
    setBusy(true)
    setPhase('animating')
    setStrike(null)
    setBolt(null)
    setOutcome(null)
    setScorch(null)

    // 1) 돌진
    setDashing(true)
    setPos(side)
    const request = dodgeLightning(t, side)
    request.catch(() => {})   // 연출 중에 실패해도 처리되지 않은 거부로 남지 않게 (아래에서 다시 await)
    try {
      await wait(DASH_MS)
      if (!mounted.current) return
      setDashing(false)

      // 2) 암전 + 우르릉 — 서버 응답도 함께 기다린다
      setScene('dark')
      sfx(playRumble)
      const [res] = await Promise.all([request, wait(DARK_MS)])
      if (!mounted.current) return
      const target = res.game?.last_strike ?? (res.result === 'hit' ? side : other(side))

      // 3) 룰렛 — 경고 표시가 좌우를 오가다 느려지며 target에서 멈춘다 (매번 횟수를 조금씩 바꿔 패턴이 안 보이게)
      setScene('roulette')
      const gaps = ROULETTE_GAPS.slice(Math.floor(Math.random() * 4))
      let cur: LightningSide = gaps.length % 2 === 1 ? target : other(target)
      for (let i = 0; i < gaps.length; i++) {
        setMarker(cur)
        sfx(() => playTick(cur === 'left' ? 1 : 1.12))
        await wait(gaps[i])
        if (!mounted.current) return
        if (i < gaps.length - 1) cur = other(cur)
      }
      setMarker(target)

      // 4) 충전
      setScene('charge')
      await wait(CHARGE_MS)
      if (!mounted.current) return

      // 5) 낙뢰
      setBolt(makeBolt())
      setStrike(target)
      setScene('strike')
      setShaking(true)
      sfx(playThunder)
      await wait(STRIKE_MS)
      if (!mounted.current) return
      setScorch(target)

      // 6) 판정
      const safe = res.result !== 'hit'
      setOutcome(safe ? 'safe' : 'hit')
      setScene('result')
      sfx(safe ? playSafe : playZap)
      setTimeout(() => { if (mounted.current) setShaking(false) }, 450)
      await wait(VERDICT_MS)
      if (!mounted.current) return
      setBolt(null)
      setMarker(null)
      setScene('calm')

      setStatus(res)
      setStage(res.game?.stage ?? 0)
      if (res.result === 'hit') {
        setPhase('hit')
      } else if (res.awarded) {
        setAwarded(res.awarded)   // 마지막 단계까지 피해 자동 지급
        setPhase('claimed')
        notifyPointsUpdated()
      } else {
        setPhase('decide')
      }
    } catch (err) {
      fail(err)
      setPhase('choose')
      setDashing(false)
      setShaking(false)
      clearScene()
    } finally {
      setBusy(false)
    }
  }

  const claim = async () => {
    if (busy) return
    setError(null)
    const t = await token()
    if (!t) return
    setBusy(true)
    try {
      const res = await claimLightning(t)
      setStatus(res)
      setAwarded(res.awarded)
      setPhase('claimed')
      notifyPointsUpdated()
    } catch (err) {
      fail(err)
    } finally {
      setBusy(false)
    }
  }

  // 한번 더 제끼기 — 서버 판은 그대로 두고 다음 단계 선택 화면으로
  const goNext = () => {
    clearScene()
    setPhase('choose')
  }

  const reset = () => {
    setPhase('idle')
    setStage(0)
    setAwarded(null)
    clearScene()
  }

  const hit = outcome === 'hit' || phase === 'hit'
  const shownStage = phase === 'idle' ? 0 : Math.min(stage + (phase === 'choose' || phase === 'animating' ? 1 : 0), maxStage)
  const stormy = scene !== 'calm' || phase === 'hit'
  const stageClass = [
    'lt-stage',
    `is-scene-${scene}`,
    stormy ? 'is-stormy' : '',
    shaking ? 'is-shaking' : '',
    outcome === 'hit' ? 'is-hit' : '',
  ].filter(Boolean).join(' ')

  return (
    <div className="home-container" style={{ maxWidth: 960 }}>
      <div className="section-title" style={{ marginBottom: 6 }}>
        <LightningIcon size={18} weight="fill" color="var(--gold)" /> 번개 피하기
      </div>
      <p className="lt-lead">
        쌀포인트 <b>{fee.toLocaleString()}P</b>로 도전! 번개는 왼쪽·오른쪽 중 한 곳에 떨어져요(50%).
        피할 때마다 상품이 커지고, 매 단계 <b>상품받기</b> 또는 <b>한번 더 제끼기</b>를 고를 수 있어요. 맞으면 상품은 사라져요.
      </p>

      <div className="lt-layout">
        <div className={stageClass} style={{ '--lt-level': shownStage / maxStage } as CSSProperties}>
          <div className="lt-sky" />
          <div className="lt-far-flash" />
          <div className="lt-rain" />
          <div className="lt-cloud lt-cloud-left" />
          <div className="lt-cloud lt-cloud-mid" />
          <div className="lt-cloud lt-cloud-right" />

          {/* 경고 표시 — 구름 속 빛과 땅의 붉은 원 */}
          {(['left', 'right'] as const).map(s => (
            <div key={s} className={`lt-warn is-${s}${marker === s ? ' is-on' : ''}${scene === 'charge' && marker === s ? ' is-charging' : ''}`}>
              <div className="lt-warn-cloud" />
              <div className="lt-warn-ground" />
              {scene === 'charge' && marker === s && (
                <div className="lt-precursor">
                  {[0, 1, 2, 3, 4].map(i => <i key={i} style={{ '--i': i } as CSSProperties} />)}
                </div>
              )}
            </div>
          ))}

          <div className="lt-ground">
            <div className="lt-lane is-left"><span>왼쪽</span></div>
            <div className="lt-lane is-right"><span>오른쪽</span></div>
          </div>
          {scorch && <div className={`lt-scorch is-${scorch}`} />}

          {bolt && strike && (
            <div className={`lt-bolt-wrap is-${strike}`} aria-hidden="true">
              <svg className="lt-bolt" viewBox="0 0 100 300" preserveAspectRatio="none">
                <polyline className="lt-bolt-glow" points={bolt.main} />
                {bolt.branches.map((b, i) => <polyline key={i} className="lt-bolt-branch" points={b} />)}
                <polyline className="lt-bolt-core" points={bolt.main} />
              </svg>
              <div className="lt-impact" />
              <div className="lt-sparks">
                {bolt.sparks.map((s, i) => (
                  <i key={i} style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, animationDelay: `${s.delay}ms` } as CSSProperties} />
                ))}
              </div>
            </div>
          )}

          <div
            className={[
              'lt-avatar',
              `is-${pos}`,
              dashing ? 'is-dashing' : '',
              scene === 'roulette' || scene === 'charge' ? 'is-nervous' : '',
              outcome === 'safe' ? 'is-safe' : '',
              hit ? 'is-hit' : '',
            ].filter(Boolean).join(' ')}
          >
            {dashing && <div className="lt-afterimage"><PixelAvatar config={avatar} size={110} alt="" /></div>}
            <div className="lt-avatar-body"><PixelAvatar config={avatar} size={110} alt="내 캐릭터" /></div>
            {hit && (
              <div className="lt-smoke">
                <i /><i /><i />
              </div>
            )}
          </div>

          {(scene === 'strike' || scene === 'result') && <div className="lt-flash" />}
          {outcome === 'hit' && <div className="lt-vignette" />}

          {scene === 'roulette' && <div className="lt-caption">번개가 어디로…?</div>}
          {scene === 'result' && outcome && (
            <div className={`lt-verdict is-${outcome}`}>
              {outcome === 'safe' ? '피했다!' : '찌릿!'}
              <small>{outcome === 'safe' ? `${shownStage}단계 통과` : `${shownStage}단계 실패`}</small>
            </div>
          )}

          <div className="lt-stage-badge">{phase === 'idle' ? '대기 중' : `${shownStage}단계`}</div>
          <button type="button" className="lt-sound" onClick={toggleSound} aria-label={sound ? '효과음 끄기' : '효과음 켜기'}>
            {sound ? <SpeakerHighIcon size={16} weight="fill" /> : <SpeakerSlashIcon size={16} weight="fill" />}
          </button>
        </div>

        <ol className="lt-ladder" aria-label="단계별 상품">
          {[...prizes].reverse().map(p => {
            const cleared = phase !== 'idle' && p.stage <= stage
            const challenge = (phase === 'choose' || phase === 'animating') && p.stage === stage + 1
            const won = phase === 'claimed' && awarded?.stage === p.stage
            const lost = phase === 'hit' && p.stage === stage + 1
            return (
              <li key={p.stage} className={`lt-step${cleared ? ' is-cleared' : ''}${challenge ? ' is-challenge' : ''}${won ? ' is-won' : ''}${lost ? ' is-lost' : ''}`}>
                <span className="lt-step-no">{p.stage}단계</span>
                <span className="lt-step-name">{p.name}</span>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="lt-panel" role="status" aria-live="polite">
        {phase === 'idle' && (
          <>
            <div className="lt-panel-title">준비됐나요?</div>
            {status?.balance != null && <div className="lt-panel-sub">내 쌀포인트 {status.balance.toLocaleString()}P</div>}
            <button type="button" className="lt-btn is-primary" onClick={start} disabled={busy || !status}>
              <LightningIcon size={18} weight="fill" /> {fee.toLocaleString()}P로 시작하기
            </button>
          </>
        )}

        {(phase === 'choose' || phase === 'animating') && (
          <>
            <div className="lt-panel-title">
              {phase === 'animating' ? '숨 참고…' : `${stage + 1}단계 — 어느 쪽으로 피할까요?`}
            </div>
            {nextPrize && <div className="lt-panel-sub">피하면 <b>{nextPrize.name}</b>{currentPrize && <> (지금 걸린 {currentPrize.name}은 맞으면 사라져요)</>}</div>}
            <div className="lt-choice">
              <button type="button" className="lt-btn is-side" onClick={() => dodge('left')} disabled={busy}>
                <ArrowLeftIcon size={20} weight="bold" /> 왼쪽으로
              </button>
              <button type="button" className="lt-btn is-side" onClick={() => dodge('right')} disabled={busy}>
                오른쪽으로 <ArrowRightIcon size={20} weight="bold" />
              </button>
            </div>
          </>
        )}

        {phase === 'decide' && currentPrize && (
          <>
            <div className="lt-panel-title is-success">{stage}단계 성공! 번개를 피했어요</div>
            <div className="lt-panel-sub">
              지금 받으면 <b>{currentPrize.name}</b>
              {nextPrize && <> · 한 번 더 피하면 <b>{nextPrize.name}</b> (실패하면 아무것도 못 받아요)</>}
            </div>
            <div className="lt-choice">
              <button type="button" className="lt-btn is-claim" onClick={claim} disabled={busy}>
                <GiftIcon size={18} weight="fill" /> 상품받기
              </button>
              {nextPrize && (
                <button type="button" className="lt-btn is-primary" onClick={goNext} disabled={busy}>
                  <LightningIcon size={18} weight="fill" /> 한번 더 제끼기
                </button>
              )}
            </div>
          </>
        )}

        {phase === 'hit' && (
          <>
            <div className="lt-panel-title is-danger">찌릿! 번개에 맞았어요</div>
            <div className="lt-panel-sub">{stage + 1}단계에서 아쉽게 실패했어요. 다시 도전해 볼까요?</div>
            <button type="button" className="lt-btn is-primary" onClick={reset}>다시 하기</button>
          </>
        )}

        {phase === 'claimed' && awarded && (
          <>
            <div className="lt-panel-title is-success">{awarded.stage}단계 상품 <b>{awarded.name}</b> 획득!</div>
            <div className="lt-panel-sub">
              {prizeNote(awarded)}
              {(awarded.kind === 'goods' || awarded.kind === 'ticket') && <> · <Link href="/mypage/storage">보관함 보기</Link></>}
            </div>
            <button type="button" className="lt-btn is-primary" onClick={reset}>한 판 더 하기</button>
          </>
        )}

        {error && <div className="lt-error" role="alert">{error}</div>}
      </div>
    </div>
  )
}
