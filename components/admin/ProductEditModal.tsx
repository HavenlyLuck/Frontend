'use client'

import { useState } from 'react'
import {
  ApiError, STORE_CATEGORIES, updateKujiSetInfo, updateRaffleProductInfo, updateStoreProductInfo,
  type KujiSetAdminResponse, type RaffleProductResponse, type StoreCategory, type StoreProductResponse,
} from '@/lib/api'

/*
 * 게시한 상품 고치기 (관리자 상품 게시 → [수정]) — 내리지 않고 바로 고친다.
 * 고객과의 약속이 깨지지 않게, 판매가 시작되면 바꿀 수 없는 칸은 잠근다 (서버도 같은 기준으로 막는다):
 *   상점: 이름 · 가격 · 분류 · 설명 언제든. 응모 전환 모금이 진행 중이면 가격만 잠금 (응모권 수가 가격으로 정해져서)
 *   응모: 이름 · 설명 언제든. 상품가(응모권 수) · 마감 기한은 응모권이 한 장도 안 팔렸을 때만
 *   쿠지: 제목 · 설명 언제든. 장당 가격은 한 장도 안 뽑혔을 때만 (상 구성은 못 바꿈 — 판매 종료 후 새로 게시)
 * 바꾼 칸만 서버에 보낸다. 사진은 [사진 관리]에서.
 */

export type EditTarget =
  | { kind: 'store'; product: StoreProductResponse }
  | { kind: 'raffle'; product: RaffleProductResponse }
  | { kind: 'kuji'; product: KujiSetAdminResponse }

type Saved =
  | { kind: 'store'; product: StoreProductResponse }
  | { kind: 'raffle'; product: RaffleProductResponse }
  | { kind: 'kuji'; product: KujiSetAdminResponse }

// 응모 마감 기한 선택지 (서버 RAFFLE_DURATION_DAYS_OPTIONS와 같게)
const DURATION_OPTIONS = [1, 3, 7, 14]

const input: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 8, color: 'var(--text)', padding: '8px 12px', fontSize: 14, outline: 'none', width: '100%', boxSizing: 'border-box' }
const label: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: 12, marginBottom: 5 }
const lockNote: React.CSSProperties = { fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4 }
const digits = (s: string) => Number(s.replace(/[^0-9]/g, ''))

export default function ProductEditModal({ token, target, onClose, onSaved }: {
  token: string
  target: EditTarget
  onClose: () => void
  onSaved: (saved: Saved) => void
}) {
  const p = target.product
  const initialName = target.kind === 'kuji' ? target.product.title : target.product.product_name
  const initialPrice = target.kind === 'store' ? target.product.price : target.kind === 'raffle' ? target.product.price_krw : target.product.ticket_price

  const [name, setName] = useState(initialName)
  const [description, setDescription] = useState(p.description ?? '')
  const [price, setPrice] = useState(String(initialPrice))
  const [category, setCategory] = useState<StoreCategory | null>(target.kind === 'store' ? target.product.category : null)
  const [duration, setDuration] = useState<number | null>(null)   // 응모 마감 기한 — 고르면 지금부터 다시 센다
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 잠금 — 판매가 시작된 뒤에는 못 바꾸는 칸
  const priceLocked =
    target.kind === 'store' ? !!target.product.funding_active
      : target.kind === 'raffle' ? target.product.sold_slots > 0 || target.product.status !== 'open'
        : target.product.remaining_tickets < target.product.total_tickets || target.product.status !== 'open'
  const priceLockReason =
    target.kind === 'store' ? '응모 전환 모금이 진행 중이라 가격을 바꿀 수 없어요.'
      : target.kind === 'raffle' ? '응모권이 팔리기 시작해서 상품가와 마감 기한을 바꿀 수 없어요.'
        : '제비가 뽑히기 시작해서 장당 가격을 바꿀 수 없어요.'
  const priceLabel = target.kind === 'store'
    ? (target.product.pay_type === 'cash' ? '판매가격 (원)' : '판매가격 (쌀포인트)')
    : target.kind === 'raffle' ? '상품가 (원) — 응모권 수 = 상품가 ÷ 1,000' : '장당 가격 (원)'

  async function save() {
    if (!name.trim()) return setError('이름을 입력해 주세요.')
    const priceNum = digits(price)
    if (!priceLocked && !(priceNum > 0)) return setError('가격은 1 이상 숫자로 입력해 주세요.')
    if (target.kind === 'raffle' && !priceLocked && priceNum % 1000 !== 0) return setError('응모 상품가는 1,000원 단위로 입력해 주세요.')

    const nameChanged = name.trim() !== initialName
    const descChanged = description.trim() !== (p.description ?? '').trim()
    const priceChanged = !priceLocked && priceNum !== initialPrice
    const desc = description.trim() || null

    setSaving(true)
    setError(null)
    try {
      if (target.kind === 'store') {
        const patch = {
          ...(nameChanged ? { product_name: name.trim() } : {}),
          ...(descChanged ? { description: desc } : {}),
          ...(priceChanged ? { price: priceNum } : {}),
          ...(category && category !== target.product.category ? { category } : {}),
        }
        if (Object.keys(patch).length === 0) return onClose()
        onSaved({ kind: 'store', product: await updateStoreProductInfo(token, target.product.store_product_id, patch) })
      } else if (target.kind === 'raffle') {
        const patch = {
          ...(nameChanged ? { product_name: name.trim() } : {}),
          ...(descChanged ? { description: desc } : {}),
          ...(priceChanged ? { price_krw: priceNum } : {}),
          ...(!priceLocked && duration ? { duration_days: duration } : {}),
        }
        if (Object.keys(patch).length === 0) return onClose()
        onSaved({ kind: 'raffle', product: await updateRaffleProductInfo(token, target.product.raffle_product_id, patch) })
      } else {
        const patch = {
          ...(nameChanged ? { title: name.trim() } : {}),
          ...(descChanged ? { description: desc } : {}),
          ...(priceChanged ? { ticket_price: priceNum } : {}),
        }
        if (Object.keys(patch).length === 0) return onClose()
        onSaved({ kind: 'kuji', product: await updateKujiSetInfo(token, target.product.kuji_set_id, patch) })
      }
    } catch (err) {
      setError(err instanceof ApiError && (err.status === 404 || err.status === 405)
        ? '서버에 수정 기능이 아직 없어요. 백엔드 작업이 끝나면 다시 해 주세요.'
        : err instanceof ApiError ? err.message : '저장 중 오류가 발생했어요.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay open" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="게시한 상품 고치기" onClick={e => e.stopPropagation()} style={{ maxWidth: 520, margin: '0 16px', maxHeight: '90vh', overflowY: 'auto' }}>
        <div className="modal-title">상품 고치기</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={label}>{target.kind === 'kuji' ? '제목' : '상품명'}</div>
            <input style={input} value={name} onChange={e => setName(e.target.value)} />
          </div>

          {target.kind === 'store' && (
            <div>
              <div style={label}>분류 (상점 세부 탭)</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {STORE_CATEGORIES[target.product.pay_type].map(c => (
                  <button key={c.id} type="button" onClick={() => setCategory(c.id)} style={{
                    flex: 1, padding: '8px 0', borderRadius: 8, fontSize: 13, cursor: 'pointer',
                    border: `1px solid ${category === c.id ? 'var(--accent-tint-border)' : 'var(--border-strong)'}`,
                    background: category === c.id ? 'var(--accent-tint)' : 'var(--surface)',
                    color: category === c.id ? 'var(--accent)' : 'var(--text-secondary)',
                    fontWeight: category === c.id ? 700 : 400,
                  }}>{c.label}</button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div style={label}>{priceLabel}</div>
            <input style={{ ...input, opacity: priceLocked ? 0.55 : 1 }} inputMode="numeric" value={price} disabled={priceLocked} onChange={e => setPrice(e.target.value)} />
            {priceLocked && <div style={lockNote}>{priceLockReason}</div>}
            {target.kind === 'store' && !priceLocked && <div style={lockNote}>바꾼 가격은 다음 구매부터 적용돼요.</div>}
          </div>

          {target.kind === 'raffle' && !priceLocked && (
            <div>
              <div style={label}>마감 기한 (고르면 지금부터 다시 세요, 안 고르면 그대로)</div>
              <div style={{ display: 'flex', gap: 8 }}>
                {DURATION_OPTIONS.map(d => (
                  <button key={d} type="button" onClick={() => setDuration(duration === d ? null : d)} style={{
                    flex: 1, padding: '8px 0', borderRadius: 8, fontSize: 13, cursor: 'pointer',
                    border: `1px solid ${duration === d ? 'var(--accent-tint-border)' : 'var(--border-strong)'}`,
                    background: duration === d ? 'var(--accent-tint)' : 'var(--surface)',
                    color: duration === d ? 'var(--accent)' : 'var(--text-secondary)',
                    fontWeight: duration === d ? 700 : 400,
                  }}>{d}일</button>
                ))}
              </div>
            </div>
          )}

          {target.kind === 'kuji' && (
            <div style={lockNote}>상 구성(상품 · 개수)은 바꿀 수 없어요. 바꾸려면 판매 종료 후 새로 게시해 주세요.</div>
          )}

          <div>
            <div style={label}>설명</div>
            <textarea style={{ ...input, minHeight: 140, resize: 'vertical', fontFamily: 'inherit', lineHeight: 1.5 }} value={description} onChange={e => setDescription(e.target.value)} />
          </div>

          {error && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={saving} onClick={save} style={{ flex: 1, padding: 11, borderRadius: 10, border: 'none', background: 'var(--accent)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.6 : 1 }}>
              {saving ? '저장 중...' : '저장하기'}
            </button>
            <button type="button" onClick={onClose} style={{ padding: '11px 20px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--bg-subtle)', color: 'var(--text-secondary)', fontSize: 14, cursor: 'pointer' }}>취소</button>
          </div>
        </div>
      </div>
    </div>
  )
}
