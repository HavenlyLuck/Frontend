'use client'

import { useEffect, useState } from 'react'
import { LightbulbIcon, LightningIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { ApiError, type LedgerOutflow } from '@/lib/api'
import { fetchCatalog, type CatalogItem } from '@/lib/catalog'
import { formatSaleTime } from '@/lib/adminSales'
import {
  CONTENT_PRIZE_KIND_LABEL, getContentPrizes, saveContentPrizes,
  type ContentId, type ContentPrizeInput, type ContentPrizeKind, type ContentPrizesResponse,
} from '@/lib/contentPrizes'
import CatalogPicker from './CatalogPicker'
import FishingPanel from './FishingPanel'

/*
 * 상품 게시 > 컨텐츠 — 번개 피하기(1~7단계) · 아이디어 공모전(1~3등) 칸마다 상품을 고른다.
 * 실제 상품은 "상품 등록"의 등록 상품에서 고르고, 당첨되면 그 상품 재고에서 1개씩 빠진다.
 * 칸을 통째로 저장한다 (빈 칸은 내림). 번개 피하기는 7단계를 모두 채워야 열린다.
 */

interface Draft {
  kind: ContentPrizeKind | ''
  amount: string
  itemId: number | null
  name: string
}

const EMPTY: Draft = { kind: '', amount: '', itemId: null, name: '' }
const KINDS: ContentPrizeKind[] = ['point', 'ticket', 'goods', 'avatar_voucher']

// 칸 이름 — 번개 피하기 '3단계', 공모전 '2등' · 4칸째 '천운 특별상' (서버 content_prize.slot_label과 같다)
const slotLabel = (id: ContentId, slot: number) =>
  id === 'lightning' ? `${slot}단계` : slot === 4 ? '천운 특별상' : `${slot}등`

const SECTIONS: { id: ContentId; title: string; unit: string; icon: React.ReactNode; note: string }[] = [
  {
    id: 'lightning', title: '번개 피하기', unit: '단계', icon: <LightningIcon size={16} weight="fill" color="var(--gold)" />,
    note: '7단계를 모두 채워야 열려요. 실제 상품 중 하나라도 재고가 0이면 새 판 시작이 막혀요 (진행 중인 판은 끝까지).',
  },
  {
    id: 'idea_contest', title: '아이디어 공모전', unit: '등', icon: <LightbulbIcon size={16} weight="fill" color="var(--gold)" />,
    note: '시상할 때 등수별로 지급돼요. 4칸째는 천운 특별상(센스 있는 아이디어가 있을 때만 하나) — 비워 두면 특별상 없이 시상해요. 실제 상품 재고가 없으면 시상이 막혀요.',
  },
]

const input: React.CSSProperties = {
  background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 8, color: 'var(--text)',
  padding: '7px 10px', fontSize: 13, outline: 'none', boxSizing: 'border-box',
}

function toDrafts(res: ContentPrizesResponse): Draft[] {
  return Array.from({ length: res.slots }, (_, i) => {
    const p = res.prizes.find(x => x.slot === i + 1)
    if (!p) return { ...EMPTY }
    return {
      kind: p.kind,
      amount: p.kind === 'point' || p.kind === 'ticket' ? String(p.amount) : '',
      itemId: p.catalog_item_id,
      name: p.kind === 'goods' ? p.name : '',
    }
  })
}

export default function ContentPrizesPanel({ token, contentWins }: { token: string; contentWins: LedgerOutflow[] }) {
  const [catalog, setCatalog] = useState<CatalogItem[] | null>(null)
  useEffect(() => {
    fetchCatalog(token).then(setCatalog).catch(() => setCatalog([]))
  }, [token])

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {SECTIONS.map(s => (
        <ContentSection key={s.id} token={token} section={s} catalog={catalog} />
      ))}
      <FishingPanel token={token} catalog={catalog} />
      <ContentWinnersLog wins={contentWins} />
    </div>
  )
}

// 당첨 내역 — 번개 피하기 · 구름 낚시 · 공모전으로 실제 상품이 나간 기록 (장부 reason=content_prize). 최신순
// 닉네임은 아직 백엔드가 안 내려줘서(TODO) 안 뜰 수 있다 — app/crud/ledger.py에 user_id·nickname 추가 필요
function ContentWinnersLog({ wins }: { wins: LedgerOutflow[] }) {
  return (
    <section style={{ border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)', padding: '20px 20px 16px' }}>
      <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>당첨 내역</div>
      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', margin: '4px 0 12px', lineHeight: 1.6 }}>
        번개 피하기 · 구름 낚시 · 아이디어 공모전에서 실제 상품이 나간 기록이에요 (최신순).
      </div>
      {wins.length === 0
        ? <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>아직 당첨 내역이 없어요.</div>
        : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {wins.map((w, i) => (
              <div key={`${w.at}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 10px', borderRadius: 8, background: 'var(--bg-subtle)', fontSize: 13 }}>
                <span style={{ color: 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>{formatSaleTime(w.at)}</span>
                <span style={{ fontWeight: 700, color: 'var(--text)' }}>{w.nickname ?? '(닉네임 미연동)'}</span>
                <span style={{ color: 'var(--text-secondary)' }}>{w.item_name}</span>
                <span style={{ color: 'var(--text-tertiary)' }}>× {w.quantity}</span>
              </div>
            ))}
          </div>
        )}
    </section>
  )
}

function ContentSection({ token, section, catalog }: {
  token: string
  section: (typeof SECTIONS)[number]
  catalog: CatalogItem[] | null
}) {
  const [data, setData] = useState<ContentPrizesResponse | null>(null)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const apply = (res: ContentPrizesResponse) => { setData(res); setDrafts(toDrafts(res)) }
  useEffect(() => {
    getContentPrizes(token, section.id)
      .then(apply)
      .catch(err => setLoadError(err instanceof ApiError ? err.message : '상품을 불러오지 못했어요.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, section.id])

  const setRow = (i: number, patch: Partial<Draft>) => {
    setDrafts(prev => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)))
    setMessage(null)
  }

  const saved = data ? toDrafts(data) : []
  const dirty = JSON.stringify(saved) !== JSON.stringify(drafts)
  const filled = drafts.filter(d => d.kind).length

  const save = async (rows: Draft[]) => {
    const body: ContentPrizeInput[] = []
    for (let i = 0; i < rows.length; i++) {
      const d = rows[i]
      if (!d.kind) continue
      const where = slotLabel(section.id, i + 1)
      if (d.kind === 'point' || d.kind === 'ticket') {
        const n = Number(d.amount.replace(/[^0-9]/g, ''))
        if (!n) { setMessage({ ok: false, text: `${where}: ${d.kind === 'point' ? '쌀포인트' : '응모권 장수'}를 넣어 주세요` }); return }
        body.push({ slot: i + 1, kind: d.kind, amount: n })
      } else if (d.kind === 'goods') {
        if (!d.itemId) { setMessage({ ok: false, text: `${where}: 실제 상품을 등록 상품에서 골라 주세요` }); return }
        body.push({ slot: i + 1, kind: 'goods', catalog_item_id: d.itemId, name: d.name.trim() || null })
      } else {
        body.push({ slot: i + 1, kind: d.kind })
      }
    }
    setSaving(true)
    setMessage(null)
    try {
      const res = await saveContentPrizes(token, section.id, body)
      apply(res)
      setMessage({ ok: true, text: body.length ? '저장했어요.' : '모두 내렸어요.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : '저장하지 못했어요.' })
    } finally {
      setSaving(false)
    }
  }

  const takeDown = () => {
    if (!confirm(`${section.title} 상품을 모두 내릴까요?${section.id === 'lightning' ? ' 내리면 번개 피하기 새 판 시작이 막혀요.' : ' 내리면 기본값(응모권 10·7·5장)으로 시상돼요.'}`)) return
    save(drafts.map(() => ({ ...EMPTY })))
  }

  // 지금 상태 한 줄 — 번개: 열림/닫힘, 공모전: 등록/기본값
  const stockOut = data?.prizes.filter(p => p.kind === 'goods' && (p.stock ?? 0) <= 0) ?? []
  const status = !data ? null
    : section.id === 'lightning'
      ? data.prizes.length < data.slots
        ? { ok: false, text: `닫힘 — ${data.prizes.length}/${data.slots}단계 등록됨 (7단계를 모두 채워야 열려요)` }
        : stockOut.length
          ? { ok: false, text: `닫힘 — 재고 없음: ${stockOut.map(p => `${p.slot}단계 ${p.name}`).join(', ')}` }
          : { ok: true, text: '열림 — 고객이 번개 피하기를 할 수 있어요' }
      : data.prizes.length === 0
        ? { ok: true, text: `등록 전 — 기본값으로 시상돼요 (${data.defaults.map(p => `${slotLabel('idea_contest', p.slot)} ${p.name}`).join(' · ')})` }
        : stockOut.length
          ? { ok: false, text: `재고 없음: ${stockOut.map(p => `${slotLabel('idea_contest', p.slot)} ${p.name}`).join(', ')} — 이대로는 시상이 막혀요` }
          : { ok: true, text: `${data.prizes.length}/${data.slots}칸 등록됨` }

  return (
    <section style={{ border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)', padding: '20px 20px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
        {section.icon} {section.title}
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)' }}>{section.id === 'lightning' ? `1~${drafts.length || 7}단계` : '1~3등 · 천운 특별상'}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', margin: '4px 0 12px', lineHeight: 1.6 }}>{section.note}</div>

      {loadError && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{loadError}</div>}
      {!data && !loadError && <div style={{ color: 'var(--text-tertiary)', fontSize: 13 }}>불러오는 중…</div>}

      {data && (
        <>
          {status && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, marginBottom: 12, padding: '7px 10px', borderRadius: 8,
              color: status.ok ? 'var(--success)' : 'var(--danger)',
              background: status.ok ? 'var(--success-tint)' : 'var(--danger-tint)',
              border: `1px solid ${status.ok ? 'var(--success-tint-border)' : 'var(--danger-tint-border)'}`,
            }}>
              {!status.ok && <WarningCircleIcon size={14} weight="fill" />} {status.text}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {drafts.map((d, i) => {
              const item = d.itemId ? catalog?.find(c => c.id === d.itemId) ?? null : null
              const savedPrize = data.prizes.find(p => p.slot === i + 1)
              // 재고 — 저장된 칸은 서버 값, 새로 고른 상품은 등록 상품 목록 값(입고 − 나감 + 조정)
              const stock = d.kind === 'goods' && d.itemId
                ? (savedPrize?.catalog_item_id === d.itemId ? savedPrize.stock
                  : item ? item.purchasedQty - item.soldQty + item.adjustedQty : null)
                : null
              const image = item?.imageUrl ?? (savedPrize?.catalog_item_id === d.itemId ? savedPrize?.image_url : null)
              return (
                <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                  <span style={{ minWidth: 44, fontSize: 13, fontWeight: 800, color: d.kind ? 'var(--gold)' : 'var(--text-tertiary)', whiteSpace: 'nowrap' }}>{slotLabel(section.id, i + 1)}</span>
                  <select
                    value={d.kind}
                    onChange={e => setRow(i, { kind: e.target.value as Draft['kind'], amount: '', itemId: null, name: '' })}
                    style={{ ...input, width: 130 }}
                    aria-label={`${slotLabel(section.id, i + 1)} 상품 종류`}
                  >
                    <option value="">비어 있음</option>
                    {KINDS.map(k => <option key={k} value={k}>{CONTENT_PRIZE_KIND_LABEL[k]}</option>)}
                  </select>

                  {(d.kind === 'point' || d.kind === 'ticket') && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <input
                        inputMode="numeric"
                        value={d.amount}
                        onChange={e => setRow(i, { amount: e.target.value.replace(/[^0-9]/g, '') })}
                        placeholder={d.kind === 'point' ? '예: 1500' : '예: 2'}
                        style={{ ...input, width: 110 }}
                        aria-label={d.kind === 'point' ? '쌀포인트' : '응모권 장수'}
                      />
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{d.kind === 'point' ? 'P' : '장'}</span>
                    </span>
                  )}

                  {d.kind === 'goods' && (
                    <>
                      {image
                        ? <img src={image} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover' }} />
                        : null}
                      <CatalogPicker
                        compact
                        items={catalog}
                        selectedId={d.itemId}
                        onSelect={c => setRow(i, { itemId: c?.id ?? null, name: c?.name ?? '' })}
                      />
                      {d.itemId && (
                        <input
                          value={d.name}
                          onChange={e => setRow(i, { name: e.target.value })}
                          placeholder="고객에게 보일 이름"
                          maxLength={200}
                          style={{ ...input, flex: 1, minWidth: 160 }}
                          aria-label="고객에게 보일 상품 이름"
                        />
                      )}
                      {stock != null && (
                        <span style={{ fontSize: 12, fontWeight: 700, color: stock > 0 ? 'var(--text-secondary)' : 'var(--danger)', whiteSpace: 'nowrap' }}>
                          재고 {stock}개
                        </span>
                      )}
                    </>
                  )}

                  {d.kind === 'avatar_voucher' && (
                    <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>당첨 기록만 남아요 — 운영자가 직접 지급</span>
                  )}
                </div>
              )
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="admin-primary-btn" onClick={() => save(drafts)} disabled={saving || !dirty} style={{ opacity: saving || !dirty ? 0.5 : 1 }}>
              {saving ? '저장 중…' : '저장'}
            </button>
            {dirty && (
              <button type="button" onClick={() => { setDrafts(saved); setMessage(null) }} disabled={saving}
                style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                되돌리기
              </button>
            )}
            {data.prizes.length > 0 && (
              <button type="button" onClick={takeDown} disabled={saving}
                style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--danger-tint-border)', background: 'var(--danger-tint)', color: 'var(--danger)', fontSize: 13, fontWeight: 600, cursor: 'pointer', marginLeft: 'auto' }}>
                모두 내리기
              </button>
            )}
            <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{filled}/{drafts.length}칸 채움</span>
          </div>
          {message && (
            <div role="status" style={{ marginTop: 10, fontSize: 13, fontWeight: 600, color: message.ok ? 'var(--success)' : 'var(--danger)' }}>{message.text}</div>
          )}
        </>
      )}
    </section>
  )
}
