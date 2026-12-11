'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import LightningDrawScene from '@/components/LightningDrawScene'
import { getMyRaffleEntriesForProduct, markRaffleResultChecked, type RaffleCastMember, type RaffleProductResponse } from '@/lib/api'
import { getValidSession } from '@/lib/auth'
import { normalizeAvatar } from '@/lib/avatar/compose'
import type { SceneEntrant } from '@/lib/lightningDraw/scene'
import { maskNickname } from '@/lib/mask'
import { markResultChecked } from '@/lib/raffle'
import { prefetchDrawCast } from '@/lib/raffleCast'

/*
 * 추첨이 끝난 응모 상품 화면에서 "추첨 결과 확인하기" — 그 상품의 번개 추첨 연출을 누구나 다시 본다.
 * 로그인해서 응모했던 사람이면 내 피규어에서 시작하고 결과도 내 기준(당첨 · 낙첨)으로 보여주며, 결과 확인으로 기록한다
 * (마이페이지 응모 내역에서 "당첨결과 확인하기"를 누른 것과 같다).
 * 같은 상품이면 장면(seed = 상품 번호)과 당첨 번호가 늘 같아서 몇 번을 봐도 같은 결과가 나온다.
 */
export default function RaffleDrawReplay({ product, onClose }: { product: RaffleProductResponse; onClose: () => void }) {
  const winner = product.winner_entry_number!
  const [cast, setCast] = useState<RaffleCastMember[] | null>(null)
  const [castFailed, setCastFailed] = useState(false)
  const [mine, setMine] = useState<number[] | null>(null)   // 내 응모번호 (로그인 안 했거나 응모 안 했으면 [])
  const [revealed, setRevealed] = useState(false)

  useEffect(() => {
    let cancelled = false
    prefetchDrawCast(product.raffle_product_id)
      .then(list => { if (!cancelled) setCast(list) })
      .catch(() => { if (!cancelled) setCastFailed(true) })
    getValidSession()
      .then(async session => {
        if (!session) return []
        const entries = await getMyRaffleEntriesForProduct(session.token, product.raffle_product_id).catch(() => [])
        const numbers = Array.from(new Set(entries.map(e => e.entry_number))).sort((a, b) => a - b)
        if (numbers.length) {
          markResultChecked(product.raffle_product_id)
          markRaffleResultChecked(session.token, product.raffle_product_id).catch(() => {})
        }
        return numbers
      })
      .catch(() => [] as number[])
      .then(numbers => { if (!cancelled) setMine(numbers) })
    return () => { cancelled = true }
  }, [product.raffle_product_id])

  // 꾸민 적 없는 사람(avatar_config 없음)은 null로 두면 장면에서 임시 아바타로 그린다
  const entrants = useMemo<SceneEntrant[] | undefined>(
    () => cast?.map(c => ({
      entryNumber: c.entry_number,
      avatar: c.avatar_config ? normalizeAvatar(c.avatar_config) : null,
      ticketCount: c.ticket_count,
      nickname: c.nickname,
    })),
    [cast],
  )

  const ready = (entrants || castFailed) && mine !== null
  const participated = (mine?.length ?? 0) > 0
  const isWin = participated && mine!.includes(winner)
  const winnerName = product.winner_nickname ?? entrants?.find(e => e.entryNumber === winner)?.nickname ?? null

  return (
    <div className="win-overlay open" onClick={onClose}>
      <div className="win-modal has-scene" onClick={e => e.stopPropagation()}>
        {ready ? (
          <LightningDrawScene
            key={product.raffle_product_id}
            seed={product.raffle_product_id}
            myEntryNumbers={mine ?? []}
            winnerEntryNumber={winner}
            entrants={entrants}
            onFinish={() => setRevealed(true)}
          />
        ) : (
          <div className="draw-scene draw-scene-loading">응모자들을 진열장에 모으는 중...</div>
        )}
        {revealed && (
          <div className="win-reveal">
            <div className="win-title" style={participated && !isWin ? { color: 'var(--text-tertiary)' } : undefined}>
              {isWin ? '당첨을 축하드려요!' : participated ? '아쉽게도 낙첨되었어요' : '추첨 결과'}
            </div>
            <div className="win-product">
              {product.product_name}
              <br />
              {participated && <>내 응모번호 #{mine!.join(', #')} · </>}
              당첨번호 #{winner}
              {!isWin && winnerName && <> · {maskNickname(winnerName)}님</>}
            </div>
            {participated && (
              <Link
                className="win-close"
                href={isWin ? '/mypage/storage' : '/mypage/entries'}
                style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginBottom: 8 }}
              >
                {isWin ? '보관함에서 확인하기 →' : '응모 내역 보기 →'}
              </Link>
            )}
            <button className="win-close" onClick={onClose}>닫기</button>
          </div>
        )}
      </div>
    </div>
  )
}
