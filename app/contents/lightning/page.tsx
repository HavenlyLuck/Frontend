'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, GiftIcon, LightningIcon, SpeakerHighIcon, SpeakerSlashIcon, XIcon } from '@phosphor-icons/react'
import { ApiError, getMyProfile } from '@/lib/api'
import { getValidSession, promptSignup } from '@/lib/auth'
import { DEFAULT_AVATAR } from '@/lib/avatar/compose'
import { avatarToDataUrl } from '@/lib/avatar/render'
import { AVATAR_SHOP_ITEMS } from '@/lib/avatar/shopItems'
import { notifyPointsUpdated } from '@/hooks/useMyPoints'
import {
  claimLightning, dodgeLightning, getLightning, startLightning,
  type LightningPrize, type LightningSide, type LightningStatus,
} from '@/lib/lightning'
import {
  playHeartbeat, playSafe, playThunder, playWhoosh, playZap,
  setMuted, setTensionAudio, startAmbience, stopAmbience,
} from '@/lib/lightningSound'
import EmojiIcon, { type EmojiIconName } from '@/components/EmojiIcon'
import { StormEngine } from './stormEngine'

/*
 * 번개 피하기 — 1,000P로 시작해 좌/우 중 한 쪽으로 피한다 (번개는 50%로 한 쪽에 떨어진다).
 * 피하면 그 단계 상품이 걸리고 "상품받기"(받고 끝) 또는 "한번 더 피하기"(다음 단계) 중에 고른다.
 * 번개 쪽은 서버가 정한다 — 이 화면은 결과를 연출만 한다. 새로고침해도 진행 중인 판은 서버에 남아 이어서 할 수 있다.
 *
 * 장면은 캔버스(./stormEngine.ts)가 자기 루프로 그리고, 이 파일은 순서만 정한다:
 *   돌진 → 정적(비가 느려지고 소리가 멀어짐 · 심장 소리, 어느 쪽인지 미리 보여주지 않음)
 *   → 긴장이 풀리며 낙뢰(리더 → 큰 섬광 → 2~3번 다시 번쩍 · 화면 흔들림)
 *   → 피했으면 반대쪽 번개에 캐릭터가 역광 실루엣, 맞았으면 그을림 · 연기
 *
 * 버튼은 화면이 준비되고(React 연결 + 게임 상태 불러옴) 나서야 그린다 — 그 전에 보이는 버튼은 눌러도 반응이 없어서
 * "첫 클릭이 안 먹는" 문제가 있었다. 누르면 바로 "처리 중"으로 바뀌고, 처리 중에는 ref 잠금으로 두 번 눌리지 않는다.
 */

type Phase = 'loading' | 'idle' | 'choose' | 'animating' | 'decide' | 'hit' | 'claimed'

const DASH_MS = 430          // 옆으로 돌진
const MIN_TENSION_MS = 1500  // 번개 떨어지기 전 정적 최소 길이 (서버 응답이 늦으면 그만큼 더)
const VERDICT_MS = 1600      // 판정 글씨를 보여주는 시간
const SOUND_KEY = 'lightning-sound'

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
const other = (s: LightningSide): LightningSide => (s === 'left' ? 'right' : 'left')

const PRIZE_ICON: Record<LightningPrize['kind'], EmojiIconName> = {
  point: 'rice', ticket: 'ssal-ticket', avatar_voucher: 'crown', goods: 'box',
}

// Cloudinary 사진은 주소에 크기를 넣어 작게 받는다 (목록 썸네일 · 크게 보기)
function thumbUrl(url: string, w = 96) {
  return url.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/w_${w},h_${w},c_fill,f_auto,q_auto/`) : url
}
function largeUrl(url: string) {
  return url.includes('/image/upload/') ? url.replace('/image/upload/', '/image/upload/w_900,f_auto,q_auto/') : url
}

function prizeNote(p: LightningPrize) {
  if (p.kind === 'point') return '쌀포인트로 바로 들어가요'
  if (p.kind === 'ticket') return '보관함의 쌀 응모권으로 들어가요'
  if (p.kind === 'goods') return '보관함에 들어가요 (배송 신청)'
  return '운영자가 확인 후 지급해 드려요'
}

export default function LightningPage() {
  const [status, setStatus] = useState<LightningStatus | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [stage, setStage] = useState(0)
  const [awarded, setAwarded] = useState<LightningPrize | null>(null)
  const [busy, setBusy] = useState<null | 'start' | 'dodge' | 'claim'>(null)
  const [zoom, setZoom] = useState<LightningPrize | null>(null)   // 크게 보는 상품 사진
  const [error, setError] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<'safe' | 'hit' | null>(null)
  const [sound, setSound] = useState(true)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<StormEngine | null>(null)
  const mounted = useRef(true)
  const lock = useRef(false)          // 처리 중 두 번 눌림 방지 (state보다 먼저 막는다)
  const audioOn = useRef(false)       // 사용자가 한 번 누른 뒤에만 소리를 낸다
  const soundRef = useRef(true)
  const beat = useRef<ReturnType<typeof setInterval> | null>(null)

  const sfx = useCallback((fn: () => void) => {
    if (audioOn.current && soundRef.current) { try { fn() } catch { /* 소리 실패는 무시 */ } }
  }, [])

  // 장면 엔진
  useEffect(() => {
    mounted.current = true
    const canvas = canvasRef.current
    if (!canvas) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const engine = new StormEngine(canvas, { reducedMotion: reduced })
    engine.setAvatar(avatarToDataUrl(DEFAULT_AVATAR))
    engine.setFarThunderHandler(near => sfx(() => playThunder(near)))
    engine.start()
    engineRef.current = engine
    const saved = localStorage.getItem(SOUND_KEY)
    if (saved === 'off') { setSound(false); soundRef.current = false; setMuted(true) }
    return () => {
      mounted.current = false
      engine.destroy()
      engineRef.current = null
      if (beat.current) clearInterval(beat.current)
      stopAmbience()
    }
  }, [sfx])

  // 게임 상태 · 내 캐릭터
  useEffect(() => {
    getValidSession().then(session => {
      getLightning(session?.token)
        .then(s => {
          if (!mounted.current) return
          setStatus(s)
          // 진행 중인 판이 있으면 이어서 — 이미 피한 단계가 있으면 받을지/더 할지부터
          if (s.game) {
            setStage(s.game.stage)
            setPhase(s.game.stage > 0 ? 'decide' : 'choose')
          } else setPhase('idle')
        })
        .catch(() => {
          if (!mounted.current) return
          setError('게임 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
          setPhase('idle')
        })
      if (session) {
        getMyProfile(session.token)
          .then(p => {
            const cfg = p.avatar_config
            if (!cfg) return
            engineRef.current?.setAvatar(avatarToDataUrl(cfg))
            // 오라 · 등 장식은 그림(PNG)에 안 들어 있어서 따로 넘긴다
            const item = (id?: string) => (id ? AVATAR_SHOP_ITEMS.find(i => i.id === id) : undefined)
            engineRef.current?.setAccessories(item(cfg.aura)?.aura ?? null, item(cfg.back)?.back ?? null)
          })
          .catch(() => {})
      }
    })
  }, [])

  const prizes = status?.prizes ?? []
  const maxStage = prizes.length || 7
  const fee = status?.entry_fee ?? 1000

  // 사진 크게 보기 — Esc로 닫기
  useEffect(() => {
    if (!zoom) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom])
  const currentPrize = (stage > 0 ? prizes[stage - 1] : null) ?? status?.game?.current_prize ?? null
  const nextPrize = prizes[stage] ?? status?.game?.next_prize ?? null
  // 관리자가 상품을 다 등록하지 않았거나 실제 상품 재고가 없으면 새 판을 시작할 수 없다 (진행 중인 판은 계속)
  const closed = status?.open === false

  // 버튼 공통 — 바로 잠그고 "처리 중"으로 바꾼 뒤 로그인 확인 · 요청
  const act = async (kind: 'start' | 'dodge' | 'claim', fn: (token: string) => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(kind)
    setError(null)
    if (!audioOn.current) {
      audioOn.current = true
      startAmbience()
      setMuted(!soundRef.current)
    }
    try {
      const session = await getValidSession()
      if (!session) { promptSignup(); return }
      await fn(session.token)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '요청 처리 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      lock.current = false
      if (mounted.current) setBusy(null)
    }
  }

  const start = () => act('start', async token => {
    const res = await startLightning(token)
    setStatus(res)
    setStage(res.game?.stage ?? 0)
    setAwarded(null)
    setVerdict(null)
    engineRef.current?.reset()
    setPhase(res.game && res.game.stage > 0 ? 'decide' : 'choose')
    notifyPointsUpdated()
  })

  const stopTension = () => {
    if (beat.current) clearInterval(beat.current)
    beat.current = null
    engineRef.current?.setTension(0)
    setTensionAudio(0)
  }

  const dodge = (side: LightningSide) => {
    if (phase !== 'choose') return
    return act('dodge', async token => {
      const engine = engineRef.current
      setPhase('animating')
      setVerdict(null)
      engine?.moveTo(side)
      sfx(playWhoosh)
      const request = dodgeLightning(token, side)
      request.catch(() => {})   // 연출 중 실패해도 처리되지 않은 거부로 남지 않게 (아래에서 await)

      try {
        await wait(DASH_MS)
        if (!mounted.current) return

        // 정적 — 캐릭터는 가만히, 비가 느려지고 소리가 멀어진다 (심장 소리)
        engine?.setTension(1)
        setTensionAudio(1)
        sfx(playHeartbeat)
        beat.current = setInterval(() => sfx(playHeartbeat), 720)
        const tensionStart = performance.now()
        const res = await request
        if (!mounted.current) return
        const target = res.game?.last_strike ?? (res.result === 'hit' ? side : other(side))

        // 미리 어느 쪽인지 보여주지 않고, 잠깐 멈춰 있다가 한 번에 떨어진다
        await wait(Math.max(0, MIN_TENSION_MS - (performance.now() - tensionStart)))
        if (!mounted.current) return

        // 낙뢰 — 긴장이 한순간에 풀린다
        stopTension()
        sfx(() => playThunder(1))
        await engine?.strike(target)
        if (!mounted.current) return
        const safe = res.result !== 'hit'
        engine?.setOutcome(safe ? 'safe' : 'hit')
        setVerdict(safe ? 'safe' : 'hit')
        sfx(safe ? playSafe : playZap)

        await wait(VERDICT_MS)
        if (!mounted.current) return
        setVerdict(null)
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
        stopTension()
        engine?.reset()
        setPhase('choose')
        throw err
      }
    })
  }

  const claim = () => act('claim', async token => {
    const res = await claimLightning(token)
    setStatus(res)
    setAwarded(res.awarded)
    setPhase('claimed')
    notifyPointsUpdated()
  })

  // 한번 더 피하기 — 서버 판은 그대로 두고 다음 단계 선택 화면으로
  const goNext = () => {
    engineRef.current?.reset()
    setPhase('choose')
  }

  const reset = () => {
    engineRef.current?.reset()
    setPhase('idle')
    setStage(0)
    setAwarded(null)
    setVerdict(null)
  }

  const toggleSound = () => {
    const next = !sound
    setSound(next)
    soundRef.current = next
    setMuted(!next)
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
  }

  const shownStage = phase === 'idle' || phase === 'loading' ? 0 : Math.min(stage + (phase === 'choose' || phase === 'animating' ? 1 : 0), maxStage)
  const canDodge = phase === 'choose' && !busy

  return (
    <div className="home-container" style={{ maxWidth: 960 }}>
      <div className="section-title" style={{ marginBottom: 16 }}>
        <LightningIcon size={18} weight="fill" color="var(--gold)" /> 번개 피하기
      </div>

      <div className="lt-layout">
        <div className={`lt-stage${verdict === 'hit' ? ' is-hit' : ''}`}>
          <canvas ref={canvasRef} className="lt-canvas" aria-hidden="true" />

          {/* 장면을 눌러서 피하기 — 왼쪽 반 · 오른쪽 반 */}
          {canDodge && (
            <>
              <button type="button" className="lt-zone is-left" onClick={() => dodge('left')} aria-label="왼쪽으로 피하기">
                <span><ArrowLeftIcon size={18} weight="bold" /> 왼쪽</span>
              </button>
              <button type="button" className="lt-zone is-right" onClick={() => dodge('right')} aria-label="오른쪽으로 피하기">
                <span>오른쪽 <ArrowRightIcon size={18} weight="bold" /></span>
              </button>
            </>
          )}

          <div className="lt-hud">
            <span className="lt-stage-badge">{phase === 'idle' || phase === 'loading' ? '대기 중' : `${shownStage} / ${maxStage}단계`}</span>
          </div>
          {verdict && (
            <div className={`lt-verdict is-${verdict}`} role="status">
              {verdict === 'safe' ? '피했다!' : '찌릿!'}
              <small>{verdict === 'safe' ? `${shownStage}단계 통과` : `${shownStage}단계 실패`}</small>
            </div>
          )}
          <button type="button" className="lt-sound" onClick={toggleSound} aria-label={sound ? '효과음 끄기' : '효과음 켜기'}>
            {sound ? <SpeakerHighIcon size={16} weight="fill" /> : <SpeakerSlashIcon size={16} weight="fill" />}
          </button>
        </div>

        <ol className="lt-ladder" aria-label="단계별 상품">
          {prizes.length === 0 && <li className="lt-step is-empty">상품 준비 중</li>}
          {[...prizes].reverse().map(p => {
            const cleared = phase !== 'idle' && phase !== 'loading' && p.stage <= stage
            const challenge = (phase === 'choose' || phase === 'animating') && p.stage === stage + 1
            const won = phase === 'claimed' && awarded?.stage === p.stage
            const lost = phase === 'hit' && p.stage === stage + 1
            return (
              <li key={p.stage} className={`lt-step${cleared ? ' is-cleared' : ''}${challenge ? ' is-challenge' : ''}${won ? ' is-won' : ''}${lost ? ' is-lost' : ''}`}>
                <span className="lt-step-no">{p.stage}단계</span>
                {p.image_url ? (
                  <button type="button" className="lt-step-thumb" onClick={() => setZoom(p)} aria-label={`${p.name} 사진 크게 보기`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={thumbUrl(p.image_url)} alt="" width={64} height={64} loading="lazy" draggable={false} />
                  </button>
                ) : (
                  <span className="lt-step-thumb is-icon" aria-hidden="true"><EmojiIcon name={PRIZE_ICON[p.kind]} /></span>
                )}
                <span className="lt-step-name">{p.name}</span>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="lt-panel" aria-live="polite">
        {phase === 'loading' && (
          <div className="lt-panel-sub" style={{ margin: 0 }}>불러오는 중…</div>
        )}

        {phase === 'idle' && (
          <>
            {closed ? (
              <>
                <div className="lt-panel-title">상품 준비 중</div>
                <div className="lt-panel-sub">{status?.closed_reason ?? '조금만 기다려 주세요.'}</div>
              </>
            ) : (
              <>
                <div className="lt-panel-title">준비됐나요?</div>
                {status?.balance != null && <div className="lt-panel-sub">내 쌀포인트 {status.balance.toLocaleString()}P</div>}
                <button type="button" className="lt-btn is-primary" onClick={start} disabled={!!busy}>
                  <LightningIcon size={18} weight="fill" /> {busy === 'start' ? '시작하는 중…' : `${fee.toLocaleString()}P로 시작하기`}
                </button>
              </>
            )}
          </>
        )}

        {(phase === 'choose' || phase === 'animating') && (
          <>
            <div className="lt-panel-title">
              {phase === 'animating' ? '번개가 어디로…?' : `${stage + 1}단계 — 어느 쪽으로 피할까요?`}
            </div>
            {nextPrize && <div className="lt-panel-sub">피하면 <b>{nextPrize.name}</b>{currentPrize && <> (지금 걸린 {currentPrize.name}은 맞으면 사라져요)</>}</div>}
            <div className="lt-choice">
              <button type="button" className="lt-btn is-side" onClick={() => dodge('left')} disabled={!canDodge}>
                <ArrowLeftIcon size={20} weight="bold" /> 왼쪽으로
              </button>
              <button type="button" className="lt-btn is-side" onClick={() => dodge('right')} disabled={!canDodge}>
                오른쪽으로 <ArrowRightIcon size={20} weight="bold" />
              </button>
            </div>
          </>
        )}

        {phase === 'decide' && currentPrize && (
          <>
            <div className="lt-panel-title is-success">{stage}단계 번개 피하기 성공!</div>
            <div className="lt-panel-sub">
              현재 상품 : <b>{currentPrize.name}</b>
              {nextPrize && <> · 다음 상품 : <b>{nextPrize.name}</b></>}
            </div>
            <div className="lt-choice">
              <button type="button" className="lt-btn is-claim" onClick={claim} disabled={!!busy}>
                <GiftIcon size={18} weight="fill" /> {busy === 'claim' ? '받는 중…' : '상품받기'}
              </button>
              {nextPrize && (
                <button type="button" className="lt-btn is-primary" onClick={goNext} disabled={!!busy}>
                  <LightningIcon size={18} weight="fill" /> 한번 더 피하기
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

      {zoom?.image_url && (
        <div className="lt-zoom" role="dialog" aria-modal="true" aria-label={`${zoom.name} 사진`} onClick={() => setZoom(null)}>
          <figure className="lt-zoom-card" onClick={e => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={largeUrl(zoom.image_url)} alt={zoom.name} />
            <figcaption><span>{zoom.stage}단계</span> {zoom.name}</figcaption>
            <button type="button" className="lt-zoom-close" onClick={() => setZoom(null)} aria-label="닫기" autoFocus>
              <XIcon size={18} weight="bold" />
            </button>
          </figure>
        </div>
      )}
    </div>
  )
}
