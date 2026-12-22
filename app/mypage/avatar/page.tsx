'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowCounterClockwiseIcon, CheckIcon, LightningIcon, PaintBrushIcon } from '@phosphor-icons/react'
import PixelAvatar from '@/components/PixelAvatar'
import LightningDrawScene from '@/components/LightningDrawScene'
import AvatarRoom from '@/components/AvatarRoom'
import AvatarItemPreview from '@/components/AvatarItemPreview'
import { SAMPLE_MY_ENTRY, sampleEntrants } from '@/lib/lightningDraw/sample'
import { getValidSession } from '@/lib/auth'
import { getMyAvatarItems, getMyProfile, updateMyAvatar, ApiError } from '@/lib/api'
import { DEFAULT_AVATAR, avatarKey, isHatHidden, normalizeAvatar, withItem, type AvatarConfig, type WearSlot } from '@/lib/avatar/compose'
import { AVATAR_SHOP_ITEMS, HAIRS, SLOT_LABELS, WEAR_SLOTS, type AvatarShopItem } from '@/lib/avatar/shopItems'
import { notifyAvatarUpdated } from '@/lib/avatar/events'

type TabId = 'hair' | WearSlot
const TABS: { id: TabId; label: string }[] = [
  { id: 'hair', label: '머리' },
  // 상점 머리(hairItem)는 따로 탭을 두지 않고 머리 탭에서 무료 머리 모양과 함께 고른다
  // 파는 아이템이 아직 없는 칸(예: 코)은 탭을 숨긴다
  ...WEAR_SLOTS.filter(slot => slot !== 'hairItem' && AVATAR_SHOP_ITEMS.some(i => i.slot === slot)).map(slot => ({ id: slot, label: SLOT_LABELS[slot] })),
]

export default function AvatarPage() {
  const [saved, setSaved] = useState<AvatarConfig | null>(null)
  const [hasSaved, setHasSaved] = useState(true)
  const [draft, setDraft] = useState<AvatarConfig>(DEFAULT_AVATAR)
  const [tabId, setTabId] = useState<TabId>('hair')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [preview, setPreview] = useState<{ config: AvatarConfig; seed: number } | null>(null)
  const [owned, setOwned] = useState<Set<string>>(new Set())

  useEffect(() => {
    let cancelled = false
    getValidSession().then((session) => {
      if (!session) return
      getMyProfile(session.token)
        .then((profile) => {
          if (cancelled) return
          const config = normalizeAvatar(profile.avatar_config)
          setSaved(config)
          setDraft(config)
          // 예전 형식으로 저장된 캐릭터는 새 형식으로 한 번 저장해야 하므로 "저장 안 함"으로 본다
          setHasSaved(profile.avatar_config?.v === 3)
        })
        .catch(() => {
          if (!cancelled) setSaved(DEFAULT_AVATAR)
        })
      getMyAvatarItems(session.token)
        .then((ids) => { if (!cancelled) setOwned(new Set(ids)) })
        .catch(() => {}) // 못 불러오면 상점 아이템이 안 보인다
    })
    return () => { cancelled = true }
  }, [])

  // 아직 한 번도 저장하지 않았으면 기본 캐릭터 그대로라도 저장할 수 있게 한다
  const dirty = saved !== null && (!hasSaved || avatarKey(saved) !== avatarKey(draft))

  const openPreview = (seed = Math.floor(Math.random() * 100000) + 1) => {
    setPreview({ config: draft, seed })
  }

  // 장면은 entrants가 바뀌면 처음부터 다시 그리므로 고정한다. 내 이름표는 "나"만 보이게 1장.
  const previewEntrants = useMemo(
    () => preview
      ? sampleEntrants(preview.seed, preview.config).map(e => (e.entryNumber === SAMPLE_MY_ENTRY ? { ...e, ticketCount: 1 } : e))
      : undefined,
    [preview],
  )

  useEffect(() => {
    if (!preview) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPreview(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [preview])

  // 산 아이템만 보여준다 — 안 산 아이템은 상점에서 고른다
  const ownedItems = AVATAR_SHOP_ITEMS.filter(item => owned.has(item.id))
  const slotItems = tabId === 'hair' ? [] : ownedItems.filter(item => item.slot === tabId)
  const hairItems = ownedItems.filter(item => item.slot === 'hairItem')

  // 산 상점 아이템 하나
  const itemOption = (item: AvatarShopItem) => {
    const config = withItem(draft, item.slot, item.id)
    const selected = draft[item.slot] === item.id
    return (
      <button
        key={item.id}
        type="button"
        className={`avatar-style-option${selected ? ' selected' : ''}`}
        aria-pressed={selected}
        onClick={() => update(config)}
      >
        <AvatarItemPreview config={config} slot={item.slot} size={80} />
        <span>{item.name}</span>
        {item.ideaBy && <span className="avatar-idea-by">Idea by {item.ideaBy}</span>}
      </button>
    )
  }

  const update = (next: AvatarConfig) => {
    setDraft(next)
    setMessage(null)
  }

  const handleSave = async () => {
    const session = await getValidSession()
    if (!session) return
    setSaving(true)
    setMessage(null)
    try {
      const profile = await updateMyAvatar(session.token, draft)
      const config = normalizeAvatar(profile.avatar_config)
      setSaved(config)
      setDraft(config)
      setHasSaved(true)
      notifyAvatarUpdated(config)
      setMessage({ ok: true, text: '캐릭터를 저장했어요.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError ? err.message : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="mypage-section-header">
        <div className="mypage-section-title"><PaintBrushIcon size={17} weight="fill" color="var(--accent)" /> 캐릭터 꾸미기</div>
      </div>

      <div className="avatar-editor">
        <div className="avatar-preview-card">
          <div className="avatar-preview" style={{ width: 220 }}>
            <AvatarRoom config={draft} label="내 캐릭터 미리보기" />
          </div>
          <button
            type="button"
            className="btn-ghost avatar-small-btn"
            disabled={!saved || avatarKey(saved) === avatarKey(draft)}
            onClick={() => { if (saved) update(saved) }}
          >
            <ArrowCounterClockwiseIcon size={16} weight="bold" /> 되돌리기
          </button>
          <button type="button" className="btn-ghost avatar-small-btn" onClick={() => openPreview()}>
            <LightningIcon size={16} weight="fill" /> 추첨영상 미리보기
          </button>
          <button type="button" className="btn-primary avatar-save-btn" disabled={!dirty || saving} onClick={handleSave}>
            {saving ? '저장 중...' : <><CheckIcon size={16} weight="bold" /> 저장하기</>}
          </button>
          {/* 머리 모양에 도저히 안 맞는 모자는 벗기지 않고 그림에서만 숨긴다 (shopItems.ts hideHats) */}
          {isHatHidden(draft) && (
            <div className="avatar-message" style={{ color: 'var(--text-secondary)' }}>지금 머리에는 모자가 안 보여요. 머리를 바꾸면 다시 보여요.</div>
          )}
          {message && (
            <div className="avatar-message" style={{ color: message.ok ? 'var(--success)' : 'var(--danger)' }}>{message.text}</div>
          )}
        </div>

        <div className="avatar-options-card">
          <div className="avatar-tabs" role="tablist">
            {TABS.map(t => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={t.id === tabId}
                className={`avatar-tab${t.id === tabId ? ' active' : ''}`}
                onClick={() => setTabId(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tabId === 'hair' ? (
            <div className="avatar-option-group">
              <div className="avatar-option-label">
                머리 모양{!hasSaved && <span className="avatar-option-hint"> · 먼저 골라 주세요</span>}
              </div>
              <div className="avatar-style-grid">
                {HAIRS.map(h => {
                  const config = { ...withItem(draft, 'hairItem', undefined), hair: h.id }
                  const selected = draft.hair === h.id && draft.hairItem == null
                  return (
                    <button
                      key={h.id}
                      type="button"
                      className={`avatar-style-option${selected ? ' selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => update(config)}
                    >
                      <PixelAvatar config={config} size={80} />
                      <span>{h.name}</span>
                    </button>
                  )
                })}
                {hairItems.map(itemOption)}
              </div>
            </div>
          ) : (
            <div className="avatar-option-group">
              <div className="avatar-option-label">
                {SLOT_LABELS[tabId]}
                <span className="avatar-option-hint">
                  {slotItems.length > 0 ? ' · 쌀포인트 상점에서 산 아이템을 입을 수 있어요' : ' · 아직 산 아이템이 없어요 · '}
                  {slotItems.length === 0 && <Link href={`/shop?tab=ssal&cat=${tabId}`}>상점 둘러보기</Link>}
                </span>
              </div>
              <div className="avatar-style-grid">
                <button
                  type="button"
                  className={`avatar-style-option${draft[tabId] == null ? ' selected' : ''}`}
                  aria-pressed={draft[tabId] == null}
                  onClick={() => update(withItem(draft, tabId, undefined))}
                >
                  <AvatarItemPreview config={withItem(draft, tabId, undefined)} slot={tabId} size={80} />
                  <span>기본</span>
                </button>
                {slotItems.map(itemOption)}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className={`win-overlay ${preview ? 'open' : ''}`} onClick={() => setPreview(null)}>
        {preview && (
          <div className="win-modal has-scene" role="dialog" aria-label="추첨영상 미리보기" onClick={e => e.stopPropagation()}>
            <div className="avatar-scene-title">추첨영상 미리보기</div>
            <LightningDrawScene
              key={preview.seed}
              seed={preview.seed}
              myEntryNumbers={[SAMPLE_MY_ENTRY]}
              winnerEntryNumber={SAMPLE_MY_ENTRY}
              entrants={previewEntrants}
            />
            <div className="avatar-scene-actions">
              <button type="button" className="btn-ghost avatar-small-btn" onClick={() => openPreview(preview.seed + 1)}>
                <ArrowCounterClockwiseIcon size={16} weight="bold" /> 다시 보기
              </button>
              <button type="button" className="win-close" onClick={() => setPreview(null)}>닫기</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
