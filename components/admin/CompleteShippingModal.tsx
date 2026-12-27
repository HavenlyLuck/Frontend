'use client'

import { useEffect, useState } from 'react'
import { PackageIcon, XIcon } from '@phosphor-icons/react'
import { ApiError, completeStorageItems, getAdminStorageItems, type AdminShippingItemResponse } from '@/lib/api'
import { DIRECT_HANDOFF, isDirectHandoff } from '@/lib/shipping'

// 관리자 배송완료 처리 확인 — 누구에게 · 어디로 · 무엇이 · 어떻게(택배/직접 전달) 나갔는지 보여 주고 확인을 받는다.
// 배송 신청 전(보관 중)이면 배송지가 없고, '직접 전달 · 배송 완료'로 바뀐다. 이미 택배로 보낸 건 완료 시각만 찍힌다
const STATUS_TEXT: Record<string, string> = {
  ready: '보관 중 · 배송 신청 안 함',
  requested: '배송 신청됨 · 아직 발송 전',
  shipped: '발송됨 · 배송중',
}

function formatDate(v: string | null | undefined) {
  if (!v) return ''
  const d = new Date(v.endsWith('Z') ? v : `${v}Z`)
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function CompleteShippingModal({ token, storageItemIds, onClose, onDone }: {
  token: string
  storageItemIds: number[]
  onClose: () => void
  onDone: () => void
}) {
  const [items, setItems] = useState<AdminShippingItemResponse[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getAdminStorageItems(token, storageItemIds)
      .then(setItems)
      .catch(err => setError(err instanceof ApiError && (err.status === 404 || err.status === 405)
        ? '서버에 확인 기능이 아직 없어요. 백엔드 배포 후 다시 해 주세요.'
        : err instanceof Error ? err.message : '불러오지 못했어요.'))
  }, [token, storageItemIds])

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      await completeStorageItems(token, storageItemIds)
      onDone()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : '처리 중 오류가 발생했어요.')
      setBusy(false)
    }
  }

  // 받는 사람별로 묶는다 (보통 한 명)
  const byUser = new Map<number, AdminShippingItemResponse[]>()
  for (const it of items ?? []) byUser.set(it.user_id, [...(byUser.get(it.user_id) ?? []), it])
  const notShipped = (items ?? []).some(i => i.status !== 'shipped')

  return (
    <>
      <div className="review-modal-backdrop" onClick={busy ? undefined : onClose} />
      <div className="review-modal" role="dialog" aria-label="배송완료 처리">
        <div className="review-modal-head">
          <div className="review-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <PackageIcon size={18} weight="fill" color="var(--accent)" /> 배송완료 처리
          </div>
          <button className="review-modal-close" onClick={onClose} disabled={busy} aria-label="닫기"><XIcon size={20} /></button>
        </div>

        {items === null && !error && <div style={{ color: 'var(--text-tertiary)', fontSize: 14 }}>불러오는 중...</div>}

        {[...byUser.values()].map(list => {
          const first = list[0]
          const a = list.find(i => i.address)?.address
          return (
            <div key={first.user_id} style={{ border: '1px solid var(--border-strong)', borderRadius: 12, padding: 14, marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
                {first.nickname} <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-tertiary)' }}>회원 #{first.user_id}</span>
              </div>

              <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                <div className="field-label" style={{ marginBottom: 2 }}>배송지</div>
                {a ? (
                  <>
                    <div><b style={{ color: 'var(--text)' }}>{a.recipient}</b> · {a.phone}</div>
                    <div>{[a.zip_code && `(${a.zip_code})`, a.address1, a.address2].filter(Boolean).join(' ')}</div>
                  </>
                ) : (
                  <div style={{ color: 'var(--text-tertiary)' }}>배송 신청을 안 해서 배송지가 없어요</div>
                )}
              </div>

              <div>
                <div className="field-label" style={{ marginBottom: 4 }}>상품</div>
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {list.map(i => (
                    <li key={i.storage_item_id} style={{ fontSize: 13, lineHeight: 1.5 }}>
                      <div style={{ color: 'var(--text)', fontWeight: 600 }}>{i.product_name} × {i.quantity}</div>
                      <div style={{ color: 'var(--text-tertiary)', fontSize: 12 }}>
                        {STATUS_TEXT[i.status] ?? i.status}
                        {i.requested_at && ` · 신청 ${formatDate(i.requested_at)}`}
                        {i.status === 'shipped' && i.carrier && (isDirectHandoff(i.carrier)
                          ? ` · ${DIRECT_HANDOFF}`
                          : ` · ${i.carrier} ${i.tracking_number ?? ''} (발송 ${formatDate(i.shipped_at)})`)}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )
        })}

        {items && (
          <div style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
            {notShipped
              ? "발송 전 상품은 '직접 전달 · 배송 완료'로 바뀌어요. "
              : '택배로 보낸 상품에 배송 완료만 찍어요. '}
            알림톡은 보내지 않고, 되돌릴 수 없어요. 처리하면 회원이 후기를 쓸 수 있어요.
          </div>
        )}

        {error && <div style={{ color: 'var(--danger)', fontSize: 13, marginTop: 12 }}>{error}</div>}

        <div className="review-modal-actions">
          <button type="button" className="review-modal-submit" disabled={busy || !items || items.length === 0} onClick={submit} style={{ opacity: busy || !items ? 0.6 : 1 }}>
            {busy ? '처리 중...' : '배송완료로 처리'}
          </button>
          <button type="button" className="review-modal-cancel" onClick={onClose} disabled={busy}>취소</button>
        </div>
      </div>
    </>
  )
}
