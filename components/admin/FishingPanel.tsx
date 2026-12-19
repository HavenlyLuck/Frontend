'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowCounterClockwiseIcon, FishSimpleIcon, ImageIcon, WarningCircleIcon } from '@phosphor-icons/react'
import { ApiError } from '@/lib/api'
import type { CatalogItem } from '@/lib/catalog'
import {
  getFishingAdmin, saveFishingAdmin, TIER_ORDER, TIER_STYLE, uploadFishingImage,
  type FishingAdmin, type FishingRewardKind, type FishingTier, type FishingTierAdmin,
} from '@/lib/fishing'
import CatalogPicker from './CatalogPicker'

/*
 * 상품 게시 > 컨텐츠 > 구름 낚시 — 등급마다 물고기 이름 · 보상 · 확률 · 시즌 재고를 정한다.
 * 확률 합계가 정확히 100%가 아니면 서버가 저장을 거부하고, 저장된 값이 깨져 있으면 낚시가 닫힌다.
 * 실제 상품 사진은 등록 상품 사진을 쓰고, '사진 바꾸기'로 직접 올리면 그 사진이 고객 화면(확률표 · 결과 카드)에 보인다 (저장해야 반영).
 * 시즌 재고(비우면 무제한)가 0이 되면 그 등급이 다 낚인 것 — SS(운룡)는 0이 되면 낚시 전체가 "상품 준비 중"으로 닫힌다.
 */

interface Draft {
  tier: FishingTier
  fish: string
  kind: FishingRewardKind
  amount: string
  itemId: number | null
  name: string
  image: string | null   // 고객에게 보일 상품 사진 — 비우면 등록 상품 사진
  percent: string
  season: string
}

const KIND_LABEL: Record<FishingRewardKind, string> = { point: '쌀포인트', ticket: '쌀 응모권', goods: '실제 상품' }

const input: React.CSSProperties = {
  background: 'var(--surface)', border: '1px solid var(--border-strong)', borderRadius: 8, color: 'var(--text)',
  padding: '7px 10px', fontSize: 13, outline: 'none', boxSizing: 'border-box',
}

const photoBtn: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 9px', borderRadius: 8, fontSize: 12, fontWeight: 600,
  border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--text-secondary)', cursor: 'pointer', whiteSpace: 'nowrap',
}

const toPercent = (ppm: number) => String(+(ppm / 10_000).toFixed(4))
const toPpm = (percent: string) => Math.round((parseFloat(percent) || 0) * 10_000)

function toDrafts(res: FishingAdmin): Draft[] {
  return res.tiers.map(t => ({
    tier: t.tier,
    fish: t.fish_name,
    kind: t.reward_kind,
    amount: t.reward_kind === 'goods' ? '' : String(t.reward_amount),
    itemId: t.catalog_item_id,
    name: t.reward_kind === 'goods' ? t.reward_name ?? '' : '',
    image: t.reward_kind === 'goods' ? t.reward_image_url ?? null : null,
    percent: toPercent(t.weight_ppm),
    season: t.season_stock == null ? '' : String(t.season_stock),
  }))
}

export default function FishingPanel({ token, catalog }: { token: string; catalog: CatalogItem[] | null }) {
  const [data, setData] = useState<FishingAdmin | null>(null)
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [uploading, setUploading] = useState<FishingTier | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadFor = useRef<number>(-1)   // 사진을 고르는 중인 줄

  const pickPhoto = (i: number) => { uploadFor.current = i; fileRef.current?.click() }
  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const i = uploadFor.current
    if (!file || i < 0) return
    setUploading(drafts[i].tier)
    setMessage(null)
    try {
      const url = await uploadFishingImage(token, file)
      setRow(i, { image: url })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : '사진을 올리지 못했어요.' })
    } finally {
      setUploading(null)
    }
  }

  const apply = (res: FishingAdmin) => { setData(res); setDrafts(toDrafts(res)) }
  useEffect(() => {
    getFishingAdmin(token)
      .then(apply)
      .catch(err => setLoadError(err instanceof ApiError ? err.message : '구름 낚시 설정을 불러오지 못했어요.'))
  }, [token])

  const setRow = (i: number, patch: Partial<Draft>) => {
    setDrafts(prev => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)))
    setMessage(null)
  }

  const saved = data ? toDrafts(data) : []
  const dirty = JSON.stringify(saved) !== JSON.stringify(drafts)
  const totalPpm = drafts.reduce((n, d) => n + toPpm(d.percent), 0)
  const totalOk = totalPpm === 1_000_000

  const save = async () => {
    const body: FishingTierAdmin[] = []
    for (const d of drafts) {
      if (!d.fish.trim()) { setMessage({ ok: false, text: `${d.tier}: 물고기 이름을 넣어 주세요` }); return }
      const amount = Number(d.amount.replace(/[^0-9]/g, ''))
      if (d.kind !== 'goods' && !amount) { setMessage({ ok: false, text: `${d.tier}: ${d.kind === 'point' ? '쌀포인트' : '응모권 장수'}를 넣어 주세요` }); return }
      if (d.kind === 'goods' && !d.itemId) { setMessage({ ok: false, text: `${d.tier}: 보상으로 줄 등록 상품을 골라 주세요` }); return }
      body.push({
        tier: d.tier,
        fish_name: d.fish.trim(),
        reward_kind: d.kind,
        reward_amount: d.kind === 'goods' ? 1 : amount,
        catalog_item_id: d.kind === 'goods' ? d.itemId : null,
        reward_name: d.kind === 'goods' ? d.name.trim() || null : null,
        reward_image_url: d.kind === 'goods' ? d.image : null,
        weight_ppm: toPpm(d.percent),
        season_stock: d.season.trim() === '' ? null : Number(d.season.replace(/[^0-9]/g, '')),
      })
    }
    if (!totalOk) { setMessage({ ok: false, text: `확률 합계가 100%가 되어야 해요 (지금 ${totalPpm / 10_000}%)` }); return }
    setSaving(true)
    setMessage(null)
    try {
      apply(await saveFishingAdmin(token, body))
      setMessage({ ok: true, text: '저장했어요.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : '저장하지 못했어요.' })
    } finally {
      setSaving(false)
    }
  }

  const status = !data ? null
    : data.problem ? { ok: false, text: `닫힘 — ${data.problem}` }
      : data.closed_reason ? { ok: false, text: `닫힘 — ${data.closed_reason}` }
        : { ok: true, text: `열림 — 한 번에 ${data.pay_methods.map(m => (m === 'card' ? `카드 ${data.price.toLocaleString()}원` : m === 'point' ? `쌀포인트 ${data.price.toLocaleString()}P` : '응모권 1장')).join(' · ')}${data.pity_enabled ? ` · 천장 ${data.pity_count}회` : ''}` }

  return (
    <section style={{ border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)', padding: '20px 20px 16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
        <FishSimpleIcon size={16} weight="fill" color="var(--gold)" /> 구름 낚시
        <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-tertiary)' }}>{TIER_ORDER.join(' · ')}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-tertiary)', margin: '4px 0 12px', lineHeight: 1.6 }}>
        확률 합계가 정확히 100%여야 저장돼요. 시즌 재고는 그 등급이 낚일 수 있는 남은 수 (비우면 무제한) — SS가 0이 되면 낚시 전체가 &quot;상품 준비 중&quot;으로 닫혀요.
        실제 상품 재고가 0이어도 닫혀요.
        {data && !data.saved && <b style={{ color: 'var(--gold)' }}> 아직 저장 전이라 기본값을 보여 주고 있어요.</b>}
      </div>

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

          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPhoto} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {drafts.map((d, i) => {
              const item = d.itemId ? catalog?.find(c => c.id === d.itemId) ?? null : null
              const savedTier = data.tiers.find(t => t.tier === d.tier)
              const stock = d.kind === 'goods' && d.itemId
                ? (savedTier?.catalog_item_id === d.itemId ? savedTier.stock ?? null
                  : item ? item.purchasedQty - item.soldQty + item.adjustedQty : null)
                : null
              const image = d.image ?? item?.imageUrl ?? null
              const customPhoto = !!d.image && d.image !== item?.imageUrl   // 직접 올린 사진
              return (
                <div key={d.tier} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}>
                  <span style={{ width: 30, fontSize: 14, fontWeight: 800, color: TIER_STYLE[d.tier].color }}>{d.tier}</span>
                  <input value={d.fish} onChange={e => setRow(i, { fish: e.target.value })} maxLength={50} placeholder="물고기 이름"
                    style={{ ...input, width: 120 }} aria-label={`${d.tier} 물고기 이름`} />
                  <select value={d.kind} onChange={e => setRow(i, { kind: e.target.value as FishingRewardKind, amount: '', itemId: null, name: '', image: null })}
                    style={{ ...input, width: 112 }} aria-label={`${d.tier} 보상 종류`}>
                    {(Object.keys(KIND_LABEL) as FishingRewardKind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </select>

                  {d.kind !== 'goods' ? (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <input inputMode="numeric" value={d.amount} onChange={e => setRow(i, { amount: e.target.value.replace(/[^0-9]/g, '') })}
                        placeholder={d.kind === 'point' ? '예: 1000' : '예: 2'} style={{ ...input, width: 90 }}
                        aria-label={d.kind === 'point' ? `${d.tier} 쌀포인트` : `${d.tier} 응모권 장수`} />
                      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{d.kind === 'point' ? 'P' : '장'}</span>
                    </span>
                  ) : (
                    <>
                      {image ? <img src={image} alt="" style={{ width: 34, height: 34, borderRadius: 6, objectFit: 'cover' }} /> : null}
                      <CatalogPicker compact items={catalog} selectedId={d.itemId} onSelect={c => setRow(i, { itemId: c?.id ?? null, name: c?.name ?? '', image: null })} />
                      {d.itemId && (
                        <input value={d.name} onChange={e => setRow(i, { name: e.target.value })} placeholder="고객에게 보일 이름" maxLength={200}
                          style={{ ...input, flex: 1, minWidth: 140 }} aria-label={`${d.tier} 고객에게 보일 상품 이름`} />
                      )}
                      {d.itemId && (
                        <span style={{ display: 'inline-flex', gap: 4 }}>
                          <button type="button" onClick={() => pickPhoto(i)} disabled={uploading !== null} style={photoBtn}
                            aria-label={`${d.tier} 상품 사진 바꾸기`}>
                            <ImageIcon size={13} /> {uploading === d.tier ? '올리는 중…' : '사진 바꾸기'}
                          </button>
                          {customPhoto && (
                            <button type="button" onClick={() => setRow(i, { image: null })} style={photoBtn} title="등록 상품 사진으로 되돌리기">
                              <ArrowCounterClockwiseIcon size={13} /> 원래 사진
                            </button>
                          )}
                        </span>
                      )}
                      {stock != null && (
                        <span style={{ fontSize: 12, fontWeight: 700, color: stock > 0 ? 'var(--text-secondary)' : 'var(--danger)', whiteSpace: 'nowrap' }}>재고 {stock}개</span>
                      )}
                    </>
                  )}

                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
                    <input inputMode="decimal" value={d.percent} onChange={e => setRow(i, { percent: e.target.value.replace(/[^0-9.]/g, '') })}
                      style={{ ...input, width: 76, textAlign: 'right' }} aria-label={`${d.tier} 확률 퍼센트`} />
                    <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>%</span>
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>시즌 재고</span>
                    <input inputMode="numeric" value={d.season} onChange={e => setRow(i, { season: e.target.value.replace(/[^0-9]/g, '') })}
                      placeholder="무제한" style={{ ...input, width: 70, textAlign: 'right' }} aria-label={`${d.tier} 시즌 재고`} />
                  </span>
                </div>
              )
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
            <button type="button" className="admin-primary-btn" onClick={save} disabled={saving || (!dirty && data.saved)}
              style={{ opacity: saving || (!dirty && data.saved) ? 0.5 : 1 }}>
              {saving ? '저장 중…' : '저장'}
            </button>
            {dirty && (
              <button type="button" onClick={() => { setDrafts(saved); setMessage(null) }} disabled={saving}
                style={{ padding: '9px 14px', borderRadius: 10, border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--text-secondary)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                되돌리기
              </button>
            )}
            <span style={{ fontSize: 12, fontWeight: 700, color: totalOk ? 'var(--text-tertiary)' : 'var(--danger)' }}>
              확률 합계 {+(totalPpm / 10_000).toFixed(4)}%{totalOk ? '' : ' — 100%로 맞춰 주세요'}
            </span>
          </div>
          {message && (
            <div role="status" style={{ marginTop: 10, fontSize: 13, fontWeight: 600, color: message.ok ? 'var(--success)' : 'var(--danger)' }}>{message.text}</div>
          )}
        </>
      )}
    </section>
  )
}
