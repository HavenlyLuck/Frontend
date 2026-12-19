'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowClockwiseIcon, FastForwardIcon, FishSimpleIcon, SpeakerHighIcon, SpeakerSlashIcon, XIcon } from '@phosphor-icons/react'
import EmojiIcon, { type EmojiIconName } from '@/components/EmojiIcon'
import { ApiError, completePayment, getMyProfile } from '@/lib/api'
import { getValidSession, promptSignup } from '@/lib/auth'
import { DEFAULT_AVATAR } from '@/lib/avatar/compose'
import { avatarToDataUrl } from '@/lib/avatar/render'
import { AVATAR_SHOP_ITEMS } from '@/lib/avatar/shopItems'
import { notifyPointsUpdated, useMyPoints } from '@/hooks/useMyPoints'
import { notifyStorageUpdated } from '@/lib/storage'
import { PaymentWindowError, payWithCard, paymentFailureMessage } from '@/lib/payment'
import {
  CATCH_LINE, REEL_MS, TIER_ORDER, TIER_STYLE, castWithoutCard, formatPercent, getCastByPayment, getFishingConfig,
  getUnrevealedCast, markCastRevealed,
  type FishingCastResult, type FishingConfig, type FishingPayMethod, type FishingRewardKind, type FishingTier, type FishingTierInfo,
} from '@/lib/fishing'
import { loadFishSprites, type SpriteInfo } from '@/lib/fishingSprites'
import {
  hush, playCast, playCatch, playFinalStrike, playLadderStrike, playNibble, playPlop, playReelTick, playThunder, setTensionAudio,
  setMuted, startAmbience, stopAmbience,
} from '@/lib/fishingSound'
import FishSprite from './FishSprite'
import { FISHING_LEGEND_EVENT } from '@/components/FishingLegendBanner'
import { FishingEngine } from './fishingEngine'

// 상품 종류 아이콘 (사진 없는 상품) — 번개 피하기와 같은 그림
const PRIZE_ICON: Record<FishingRewardKind, EmojiIconName> = { point: 'rice', ticket: 'ssal-ticket', goods: 'box' }

// Cloudinary 사진은 주소에 크기를 넣어 작게 받는다 (목록 썸네일 · 크게 보기)
function thumbUrl(url: string, w = 96) {
  return url.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/w_${w},h_${w},c_fill,f_auto,q_auto/`) : url
}
function largeUrl(url: string) {
  return url.includes('/image/upload/') ? url.replace('/image/upload/', '/image/upload/w_900,f_auto,q_auto/') : url
}

/*
 * 구름 낚시 — 카드 1,000원(서버 설정에 따라 쌀포인트 · 응모권)으로 한 번 던진다. 결제가 확인되는 순간 서버가 등급을 정하고 보상까지 지급한다.
 * 이 화면은 서버가 준 결과를 연출만 한다: 던지기(0.6초) → 기다림(찌 흔들림 · 구름 속 빛) → 릴 감기 → 낚아 올리기.
 *   기다림 · 릴 감기는 모든 등급이 같은 모습 · 같은 길이 · 같은 소리(중립 빛)다. 등급은 그 뒤 "단계별 승급 번개"로 드러난다:
 *   살짝 어두워짐 → 아래 등급부터 번개(흰 → 파랑 → 보라 → 황금) → 정적 → 결과 등급 색의 마지막 번개에 물고기가 튀어 오른다
 *   (fishingEngine.ts storm). 번개는 언제나 실제 등급까지만 친다. 서버의 tease 값은 이제 연출에 쓰지 않는다.
 *   연출 중 화면을 누르면(또는 건너뛰기) 바로 마지막 번개 + 결과 카드로 넘어간다.
 *
 * 결제와 지급은 한 번만: 카드 결제는 payment_id(서버가 만든 결제 번호)가 중복 방지 키다.
 *   - PC: 결제 팝업이 끝나면 바로 결과를 받아 연출
 *   - 모바일: 결제창이 이 페이지로 돌아오며 ?paymentId= 를 붙여 준다 → 결제 완료 확인 후 연출
 *   - 결제는 됐는데 창을 닫았거나 연출 중 새로고침: 서버가 "아직 못 본 결과"로 남겨 두었다가 다시 들어오면 이어서 보여준다
 *
 * 버튼은 화면이 준비된 뒤(React 연결 + 설정 불러옴)에만 그린다 — 그 전에 보이는 버튼은 눌러도 반응이 없어 "첫 클릭이 안 먹는"
 * 문제가 생긴다 (번개 피하기에서 겪은 문제). 누르면 바로 ref로 잠그고 "처리 중"으로 바꾼다.
 *
 * 개발용 미리보기: 개발 서버에서 ?debugTier=SS (S · A · B · C) — &ladder=0 이면 마지막 번개 한 번만. 결제 · 서버 없이 연출만.
 */

type Phase = 'loading' | 'idle' | 'paying' | 'casting' | 'waiting' | 'reeling' | 'storm' | 'landing' | 'result'

const SOUND_KEY = 'fishing-sound'
const POINT_KEY = 'fishing-point-key'         // 쌀포인트 · 응모권 결제 중복 방지 키 (응답을 받으면 지운다)
const HOLD_MS: Record<FishingTier, number> = { C: 250, B: 300, A: 450, 'A+': 600, S: 900, SS: 1300 }   // 물고기가 나온 뒤 결과 카드까지 (S · SS는 한 박자 더)
const DEV = process.env.NODE_ENV === 'development'
// TODO(임시): 등급별 데모 버튼 — 확인이 끝나면 이 값과 아래 'fs-demo' 블록, demoCast를 지운다. 개발 서버에서만 보인다
const FISHING_DEMO = DEV

// TODO(임시): 데모 확인용 — 번개 이벤트 시각을 window.__fishingStorm에 남긴다 (개발 서버에서만)
function demoLog(type: string, tier?: FishingTier) {
  if (!FISHING_DEMO) return
  const w = window as unknown as { __fishingStorm?: { type: string; tier?: FishingTier; at: number }[] }
  ;(w.__fishingStorm ??= []).push({ type, tier, at: performance.now() })
}

// 결제 · 서버 없이 그 등급 연출만 보는 가짜 결과 (개발용 미리보기 · 데모 버튼). 이름 · 상품은 설정에 있으면 그대로 쓴다
function demoCast(tier: FishingTier, cfg: FishingConfig | null): FishingCastResult {
  const info = cfg?.tiers.find(t => t.tier === tier)
  return {
    cast_id: -1, payment_id: null, pay_method: 'card', tier,
    fish_name: info?.fish_name ?? { SS: '운룡', S: '내려가던 번개', 'A+': '뭔가 하려던 구름', A: '스카이다이빙 중이던 아저씨', B: '길 잃은 비둘기', C: '누군가 놓쳐버린 풍선' }[tier],
    reward_kind: info?.reward_kind ?? (tier === 'C' ? 'point' : tier === 'A+' || tier === 'A' || tier === 'B' ? 'ticket' : 'goods'),
    reward_amount: info?.reward_amount ?? (tier === 'C' ? 1000 : tier === 'A+' ? 3 : tier === 'A' ? 2 : 1),
    reward_name: info?.reward_name ?? { SS: '루피 피규어', S: '피규어', 'A+': '쌀 응모권 3장', A: '쌀 응모권 2장', B: '쌀 응모권 1장', C: '쌀포인트 1,000P' }[tier],
    reward_image_url: info?.reward_image_url ?? null, tease: false,
    pity: false, created_at: new Date().toISOString(), revealed: false,
  }
}

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

const CAPTION: Partial<Record<Phase, string>> = {
  paying: '결제창에서 결제를 마쳐 주세요',
  casting: '휙 — 구름 바다로 던졌어요',
  waiting: '찌를 지켜보는 중…',
  reeling: '걸렸어요! 릴을 감는 중',
  landing: '낚아 올렸어요!',
}

function rewardNote(c: FishingCastResult) {
  if (c.reward_kind === 'point') return '쌀포인트로 바로 들어갔어요'
  if (c.reward_kind === 'ticket') return '보관함의 쌀 응모권으로 들어갔어요'
  return '보관함에 들어갔어요. 배송 신청을 해 주세요'
}

function newKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`
}

export default function FishingPage() {
  const [config, setConfig] = useState<FishingConfig | null>(null)
  const [sprites, setSprites] = useState<Partial<Record<FishingTier, SpriteInfo>>>({})
  const [phase, setPhase] = useState<Phase>('loading')
  const [result, setResult] = useState<FishingCastResult | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sound, setSound] = useState(true)
  const [zoom, setZoom] = useState<FishingTierInfo | null>(null)   // 크게 보는 상품 사진

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef<FishingEngine | null>(null)
  const mounted = useRef(true)
  const lock = useRef(false)
  const lastMethod = useRef<FishingPayMethod | null>(null)   // "한 번 더 던지기"는 방금 쓴 방법으로
  const { ssalPoint, ssalTicket, loggedIn } = useMyPoints()
  const audioOn = useRef(false)
  const soundRef = useRef(true)
  const skipRef = useRef<(() => void) | null>(null)
  const playingTier = useRef<FishingTier | null>(null)

  const sfx = useCallback((fn: () => void) => {
    if (audioOn.current && soundRef.current) { try { fn() } catch { /* 소리 실패는 무시 */ } }
  }, [])

  const turnOnAudio = () => {
    if (audioOn.current) return
    audioOn.current = true
    startAmbience()
    setMuted(!soundRef.current)
  }

  // 장면 엔진
  // 상품 사진 크게 보기 — Esc로 닫는다
  useEffect(() => {
    if (!zoom) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom])

  useEffect(() => {
    mounted.current = true
    const canvas = canvasRef.current
    if (!canvas) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const engine = new FishingEngine(canvas, { reducedMotion: reduced })
    engine.setAvatar(avatarToDataUrl(DEFAULT_AVATAR))
    engine.setThunderHandler(near => sfx(() => playThunder(near)))
    // 단계별 번개 소리 — 정적(hush)은 효과음 설정과 상관없이 꼭 되돌려야 해서 직접 부른다
    engine.setStormHandler(e => {
      demoLog(e.type, 'tier' in e ? e.tier : undefined)
      if (e.type === 'dim') sfx(() => setTensionAudio(0.5))
      else if (e.type === 'bolt') sfx(() => playLadderStrike(e.step))
      else if (e.type === 'hush') sfx(() => hush(true))
      else { hush(false); setTensionAudio(0); sfx(() => { playFinalStrike(e.tier); playCatch(e.tier) }) }
    })
    engine.start()
    engineRef.current = engine
    loadFishSprites().then(s => {
      engine.setSprites(s)
      if (mounted.current) setSprites(s)
    })
    if (localStorage.getItem(SOUND_KEY) === 'off') { setSound(false); soundRef.current = false; setMuted(true) }
    return () => {
      mounted.current = false
      skipRef.current?.()
      engine.destroy()
      engineRef.current = null
      stopAmbience()
    }
  }, [sfx])

  const refreshConfig = useCallback(async () => {
    const session = await getValidSession()
    const c = await getFishingConfig(session?.token)
    if (mounted.current) setConfig(c)
    return c
  }, [])

  // ── 한 판 연출 (서버가 준 결과대로) ──
  const play = useCallback(async (c: FishingCastResult, fromNote?: string, ladder = true) => {
    const engine = engineRef.current
    if (!engine || !mounted.current) return
    playingTier.current = c.tier
    setResult(null)
    setError(null)
    setNote(fromNote ?? null)
    let skipped = false
    let landed = false
    const skipP = new Promise<void>(resolve => { skipRef.current = () => { skipped = true; resolve() } })
    const step = (p: Promise<void>) => Promise.race([p, skipP])
    const ticks: ReturnType<typeof setInterval>[] = []
    const timers: ReturnType<typeof setTimeout>[] = []

    try {
      setPhase('casting')
      sfx(playCast)
      await step(engine.cast(600))
      if (skipped || !mounted.current) return
      sfx(playPlop)

      setPhase('waiting')
      const waitMs = 1000 + Math.random() * 500
      timers.push(setTimeout(() => sfx(playNibble), waitMs * 0.45))
      await step(engine.wait(waitMs))
      if (skipped || !mounted.current) return

      // 릴 감기 — 모든 등급이 같다
      setPhase('reeling')
      ticks.push(setInterval(() => sfx(playReelTick), 110))
      await step(engine.reel(REEL_MS))
      ticks.forEach(clearInterval)
      if (skipped || !mounted.current) return

      // 단계별 승급 번개 → 물고기 등장
      setPhase('storm')
      await step(engine.storm(c.tier, ladder))
      if (skipped || !mounted.current) return
      landed = true
      demoLog('landed', c.tier)
      setPhase('landing')
      await step(wait(HOLD_MS[c.tier]))
    } finally {
      ticks.forEach(clearInterval)
      timers.forEach(clearTimeout)
      skipRef.current = null
      playingTier.current = null
      if (mounted.current) {
        if (skipped && !landed) engine.skipTo(c.tier)   // 남은 번개를 건너뛰고 마지막 번개 + 물고기
        hush(false)
        setTensionAudio(0)
        setResult(c)
        setPhase('result')
        notifyPointsUpdated()
        notifyStorageUpdated()
        // SS면 사이트 전체 띠 공지 (components/FishingLegendBanner) — 서버는 연출을 본 뒤에만 공지하므로 확인 처리 후에 알린다
        const announce = () => { if (c.tier === 'SS') window.dispatchEvent(new CustomEvent(FISHING_LEGEND_EVENT, { detail: { cast_id: c.cast_id } })) }
        if (c.cast_id > 0) {
          getValidSession()
            .then(s => (s ? markCastRevealed(s.token, c.cast_id) : null))
            .catch(() => {})
            .finally(announce)
          refreshConfig().catch(() => {})
        } else {
          announce()
        }
      }
    }
  }, [sfx, refreshConfig])

  // 처음 들어올 때: 설정 · 내 캐릭터 → (모바일 결제창에서 돌아왔으면) 결제 확인 → (못 본 결과가 있으면) 이어 보기
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const debugTier = DEV ? (params.get('debugTier') as FishingTier | null) : null
    const paymentId = params.get('paymentId')
    const payCode = params.get('code')
    const payMessage = params.get('message')
    if (paymentId || debugTier) window.history.replaceState(null, '', window.location.pathname)

    ;(async () => {
      const session = await getValidSession()
      try {
        const c = await getFishingConfig(session?.token)
        if (!mounted.current) return
        setConfig(c)
      } catch {
        if (!mounted.current) return
        setError('낚시터 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')
      }
      if (session) {
        getMyProfile(session.token)
          .then(p => {
            const cfg = p.avatar_config
            if (!cfg) return
            engineRef.current?.setAvatar(avatarToDataUrl({ ...cfg, held: undefined }))   // 낚시 화면에선 손 아이템 대신 낚싯대
            const item = (id?: string) => (id ? AVATAR_SHOP_ITEMS.find(i => i.id === id) : undefined)
            engineRef.current?.setAccessories(item(cfg.aura)?.aura ?? null, item(cfg.back)?.back ?? null)
          })
          .catch(() => {})
      }
      if (!mounted.current) return
      setPhase('idle')

      // 개발용 미리보기 — 결제 · 서버 없이 그 등급 연출만
      if (debugTier && TIER_ORDER.includes(debugTier)) {
        await wait(500)
        play(demoCast(debugTier, null), '개발용 미리보기예요 (결제 · 지급 없음)', params.get('ladder') !== '0')
        return
      }
      if (!session) return

      // 모바일 결제창에서 돌아옴
      if (paymentId) {
        if (payCode) { setError(payMessage || '결제가 취소되었어요.'); return }
        try {
          const res = await completePayment(session.token, paymentId)
          if (res.status === 'paid') {
            const c = res.fishing_cast ?? await getCastByPayment(session.token, paymentId)
            play(c)
          } else setError(paymentFailureMessage(res))
        } catch (err) {
          setError(err instanceof ApiError ? err.message : '결제 결과를 확인하지 못했어요. 잠시 후 다시 들어와 주세요.')
        }
        return
      }

      // 쌀포인트 · 응모권 결제 중에 끊겼으면 같은 키로 다시 물어본다 (서버는 같은 결과를 돌려준다)
      const pending = sessionStorage.getItem(POINT_KEY)
      if (pending) {
        const [method, key] = pending.split(':') as ['point' | 'ticket', string]
        try {
          const c = await castWithoutCard(session.token, method, key)
          sessionStorage.removeItem(POINT_KEY)
          if (!c.revealed) { play(c, '지난번에 던진 결과예요'); return }
        } catch { sessionStorage.removeItem(POINT_KEY) }
      }

      // 결과를 못 보고 나간 판
      try {
        const c = await getUnrevealedCast(session.token)
        if (c && mounted.current) play(c, '아직 못 보신 낚시 결과가 있어요')
      } catch { /* 없으면 그만 */ }
    })()
  }, [play])

  // 버튼 공통 — 바로 잠그고 처리 중으로 바꾼 뒤 로그인 확인 · 요청
  const act = async (fn: (token: string) => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setError(null)
    setNote(null)
    turnOnAudio()
    try {
      const session = await getValidSession()
      if (!session) { promptSignup(); return }
      await fn(session.token)
    } catch (err) {
      setError(err instanceof ApiError || err instanceof PaymentWindowError ? err.message : '요청 처리 중 오류가 발생했어요. 잠시 후 다시 시도해 주세요.')
      if (mounted.current) setPhase(p => (p === 'paying' ? 'idle' : p))
    } finally {
      lock.current = false
    }
  }

  const castCard = () => act(async token => {
    lastMethod.current = 'card'
    setPhase('paying')
    const res = await payWithCard(token, { order_type: 'fishing_cast', target_id: 0, quantity: 1 }, { returnTo: '/contents/fishing' })
    if (res.status === 'paid') {
      const c = res.fishing_cast ?? await getCastByPayment(token, res.payment_id)
      await play(c)
      return
    }
    setPhase('idle')
    setError(res.status === 'conflict' ? '결제를 준비하지 못했어요. 다시 시도해 주세요.' : paymentFailureMessage(res))
    refreshConfig().catch(() => {})
  })

  const castOther = (method: 'point' | 'ticket') => act(async token => {
    lastMethod.current = method
    const key = newKey()
    sessionStorage.setItem(POINT_KEY, `${method}:${key}`)
    setPhase('paying')
    try {
      const c = await castWithoutCard(token, method, key)
      sessionStorage.removeItem(POINT_KEY)
      await play(c)
    } catch (err) {
      if (err instanceof ApiError) sessionStorage.removeItem(POINT_KEY)   // 서버가 거절 — 같은 키로 다시 물어볼 필요 없음
      throw err
    }
  })

  // 결제 수단 — 서버가 켠 것만 (카드 → 쌀포인트 → 응모권 순, 첫 번째가 큰 버튼). 지금은 쌀포인트만 켜져 있다
  const methods: FishingPayMethod[] = (['card', 'point', 'ticket'] as const).filter(m => config?.pay_methods.includes(m))
  const castWith = (m: FishingPayMethod | undefined) => (m === 'card' ? castCard() : m ? castOther(m) : undefined)
  const costLabel = (m: FishingPayMethod) => (m === 'card' ? `${price.toLocaleString()}원` : m === 'point' ? `${price.toLocaleString()}P` : `응모권 ${config?.ticket_price ?? 1}장`)

  // 건너뛰기 — 연출 중 언제든 (화면을 눌러도 된다): 바로 마지막 번개 + 결과 카드
  const skip = () => {
    if (!playingTier.current) return
    skipRef.current?.()
  }

  const again = () => {
    engineRef.current?.reset()
    setResult(null)
    setPhase('idle')
    castWith(lastMethod.current && methods.includes(lastMethod.current) ? lastMethod.current : methods[0])
  }

  const toggleSound = () => {
    const next = !sound
    setSound(next)
    soundRef.current = next
    setMuted(!next)
    localStorage.setItem(SOUND_KEY, next ? 'on' : 'off')
    if (next) turnOnAudio()
  }

  const animating = phase === 'casting' || phase === 'waiting' || phase === 'reeling' || phase === 'storm' || phase === 'landing'
  const [demoLadder, setDemoLadder] = useState(true)   // TODO(임시): 데모 버튼 — 끄면 마지막 번개 한 번만
  const ready = phase !== 'loading'
  const open = config?.open !== false
  const price = config?.price ?? 1000
  const ss = config?.tiers.find(t => t.tier === 'SS')
  const style = result ? TIER_STYLE[result.tier] : null

  return (
    <div className="home-container fs-page">
      <div className="section-title" style={{ marginBottom: 16 }}>
        <FishSimpleIcon size={18} weight="fill" color="var(--gold)" /> 구름 낚시
      </div>

      <div className="fs-layout">
        <div
          className={`fs-stage${result ? ` is-${result.tier}` : ''}${animating && phase !== 'landing' ? ' is-skippable' : ''}`}
          onClick={e => { if (animating && phase !== 'landing' && !(e.target as HTMLElement).closest('button')) skip() }}
        >
          <canvas ref={canvasRef} className="fs-canvas" aria-hidden="true" />

          <div className="fs-hud">
            {ss && config?.ss_remaining != null && (
              <span className={`fs-ss-chip${config.ss_remaining > 0 ? '' : ' is-gone'}`}>
                {config.ss_remaining > 0
                  ? <>운룡이 아직 구름 속에 있어요 <b>{config.ss_remaining}마리</b></>
                  : <>이번 시즌 운룡은 낚였어요</>}
              </span>
            )}
          </div>
          <button type="button" className="fs-sound" onClick={toggleSound} aria-label={sound ? '효과음 끄기' : '효과음 켜기'}>
            {sound ? <SpeakerHighIcon size={16} weight="fill" /> : <SpeakerSlashIcon size={16} weight="fill" />}
          </button>

          {/* 진행 안내 — 화면에는 띄우지 않고(연출을 가리지 않게) 화면 읽기 프로그램에만 알린다 */}
          <div className="fs-sr" aria-live="polite">{animating ? CAPTION[phase] ?? '' : ''}</div>
          {animating && phase !== 'landing' && (
            <button type="button" className="fs-skip" onClick={skip}>
              <FastForwardIcon size={14} weight="fill" /> 건너뛰기
            </button>
          )}

          {phase === 'result' && result && style && (
            <div className="fs-result" role="status" style={{ '--tier': style.color, '--tier-accent': style.accent, '--tier-glow': style.glow } as React.CSSProperties}>
              <span className="fs-result-tier">{result.tier}</span>
              {sprites[result.tier] && <FishSprite sprite={sprites[result.tier]!} scale={result.tier === 'SS' ? 2 : 3} />}
              <div className="fs-result-fish">{result.fish_name}</div>
              <div className="fs-result-line">{CATCH_LINE[result.tier]}</div>
              <div className="fs-result-reward">{result.reward_name}{result.pity && <em> · 천장 보상</em>}</div>
              <div className="fs-result-note">
                {result.cast_id > 0 ? rewardNote(result) : '미리보기라 실제로 지급되지 않아요'}
                {result.reward_kind !== 'point' && result.cast_id > 0 && <> · <Link href="/mypage/storage">보관함</Link></>}
              </div>
              <div className="fs-result-actions">
                {open && (
                  <button type="button" className="fs-btn is-primary" onClick={again}>
                    <ArrowClockwiseIcon size={16} weight="bold" /> 한 번 더 던지기 · {costLabel(lastMethod.current && methods.includes(lastMethod.current) ? lastMethod.current : methods[0] ?? 'point')}
                  </button>
                )}
                <button type="button" className="fs-btn" onClick={() => { engineRef.current?.reset(); setResult(null); setPhase('idle') }}>닫기</button>
              </div>
            </div>
          )}
        </div>

        <aside className="fs-side">
          <h2 className="fs-side-title">낚이는 것과 확률</h2>
          <ol className="fs-odds">
            {(config?.tiers ?? []).map(t => (
              <li key={t.tier} className={`fs-odd is-${t.tier}`} style={{ '--tier': TIER_STYLE[t.tier].color } as React.CSSProperties}>
                <span className="fs-odd-tier">{t.tier}</span>
                <span className="fs-odd-fish">
                  {sprites[t.tier] ? <FishSprite sprite={sprites[t.tier]!} scale={1} still /> : <FishSimpleIcon size={20} />}
                </span>
                <span className="fs-odd-text">
                  <b>{t.fish_name}</b>
                  <span className="fs-odd-pct">{formatPercent(t.weight_ppm)}</span>
                </span>
                <span className="fs-odd-prize">
                  {t.reward_image_url ? (
                    <button type="button" className="lt-step-thumb" onClick={() => setZoom(t)} aria-label={`${t.reward_name} 사진 크게 보기`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbUrl(t.reward_image_url)} alt="" width={64} height={64} loading="lazy" draggable={false} />
                    </button>
                  ) : (
                    <span className="lt-step-thumb is-icon" aria-hidden="true"><EmojiIcon name={PRIZE_ICON[t.reward_kind]} /></span>
                  )}
                  <span className="fs-odd-prize-name" title={t.reward_name}>{t.reward_name}</span>
                </span>
              </li>
            ))}
            {!config && <li className="fs-odd is-empty">불러오는 중…</li>}
          </ol>
          {config?.pity && (
            <p className="fs-pity">S 이상 없이 {config.pity.count}번째에는 황금 번개어 이상 확정 · 지금 {config.pity.progress}번째</p>
          )}
        </aside>

      <div className="fs-panel">
        {!ready ? (
          <div className="fs-panel-sub">낚시터를 준비하는 중…</div>
        ) : !open ? (
          <>
            <div className="fs-panel-title">상품 준비 중</div>
            <div className="fs-panel-sub">{config?.closed_reason ?? '조금만 기다려 주세요.'}</div>
          </>
        ) : (
          <>
            <div className="fs-actions">
              {methods.map((m, i) => (
                <button key={m} type="button" className={`fs-btn${i === 0 ? ' is-cast' : ''}`} onClick={() => castWith(m)} disabled={phase === 'paying' || animating}>
                  {i === 0 && <FishSimpleIcon size={18} weight="fill" />}
                  {i === 0 && (phase === 'paying' || animating)
                    ? (phase === 'paying' ? (m === 'card' ? '결제 확인 중…' : '던지는 중…') : '낚는 중…')
                    : i === 0 ? `던지기 · ${costLabel(m)}` : `${costLabel(m)}로 던지기`}
                </button>
              ))}
              {loggedIn && (methods.includes('point') || methods.includes('ticket')) && (
                <span className="fs-balance">
                  {methods.includes('point') && <>보유 <b>{ssalPoint.toLocaleString()}P</b></>}
                  {methods.includes('point') && methods.includes('ticket') && ' · '}
                  {methods.includes('ticket') && <>응모권 <b>{ssalTicket}장</b></>}
                </span>
              )}
            </div>
          </>
        )}
        {note && <div className="fs-note">{note}</div>}
        {error && <div className="lt-error" role="alert" style={{ whiteSpace: 'pre-line' }}>{error}</div>}
      </div>

      {/* TODO(임시): 등급별 데모 — 결제 · 지급 없이 그 물고기가 바로 나온다. 확인이 끝나면 블록째 지운다 */}
      {FISHING_DEMO && ready && (
        <div className="fs-demo">
          <span className="fs-demo-label">데모</span>
          {TIER_ORDER.slice().reverse().map(t => (
            <button
              key={t} type="button" className="fs-demo-btn" style={{ '--tier': TIER_STYLE[t].color } as React.CSSProperties}
              disabled={phase === 'paying' || animating}
              onClick={() => {
                // 휴대폰에선 데모 버튼이 아래에 있어 낚시 화면이 밀려난다 — 화면 밖이면 장면이 멈추므로 먼저 보이게
                canvasRef.current?.closest('.fs-stage')?.scrollIntoView({ block: 'center' })
                engineRef.current?.reset()
                play(demoCast(t, config), '데모예요 (결제 · 지급 없음)', demoLadder)
              }}
            >
              {t}
            </button>
          ))}
          <label className="fs-demo-tease">
            <input type="checkbox" checked={demoLadder} onChange={e => setDemoLadder(e.target.checked)} /> 단계별 번개 (끄면 마지막 번개만)
          </label>
        </div>
      )}

      {ready && open && (
        <div className="fs-notes">
          <ul className="fs-notice">
            <li>결과는 던질 때 정해져요. 릴을 감는 동안의 연출은 결과에 영향을 주지 않아요.</li>
            <li>
              한 번에 {methods.map(costLabel).join(' 또는 ')}{methods[0] === 'card' ? '이 결제돼요' : '가 사용돼요'}.
              랜덤 상품이라 {methods.includes('card') ? '결제 후에는 청약철회가 제한돼요' : '던진 뒤에는 되돌릴 수 없어요'}.
            </li>
            <li>확률은 오른쪽(휴대폰은 아래) 표 그대로예요. 상품은 낚는 즉시 <Link href="/mypage/storage">보관함</Link>으로, 쌀포인트는 바로 적립돼요.</li>
          </ul>
        </div>
      )}
      </div>

      {zoom?.reward_image_url && (
        <div className="lt-zoom" role="dialog" aria-modal="true" aria-label={`${zoom.reward_name} 사진`} onClick={() => setZoom(null)}>
          <figure className="lt-zoom-card" onClick={e => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={largeUrl(zoom.reward_image_url)} alt={zoom.reward_name} />
            <figcaption><span>{zoom.fish_name}</span> {zoom.reward_name}</figcaption>
            <button type="button" className="lt-zoom-close" onClick={() => setZoom(null)} aria-label="닫기" autoFocus>
              <XIcon size={18} weight="bold" />
            </button>
          </figure>
        </div>
      )}
    </div>
  )
}
