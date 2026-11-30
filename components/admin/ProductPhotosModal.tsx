'use client'

import { useRef, useState } from 'react'
import { ArrowLeftIcon, ArrowRightIcon, ImagesIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import type { RaffleProductResponse, StoreProductResponse } from '@/lib/api'
import { cloudinarySized } from '@/lib/image'
import {
  MAX_GALLERY, addGalleryImages, replaceMainImage, setGalleryOrder, type GalleryTarget,
} from '@/lib/productGallery'

type Product = RaffleProductResponse | StoreProductResponse

// 관리자 상품 사진 관리 — 대표 사진 바꾸기, 상세 사진("사진 더 보기") 올리기 · 순서 바꾸기 · 빼기.
// 바꿀 때마다 바로 서버에 저장하고, 바뀐 상품을 onUpdated로 돌려준다
export default function ProductPhotosModal({ token, target, product, onUpdated, onClose }: {
  token: string
  target: GalleryTarget
  product: Product
  onUpdated: (p: Product) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const mainInput = useRef<HTMLInputElement>(null)
  const addInput = useRef<HTMLInputElement>(null)
  const gallery = product.gallery_urls ?? []
  const left = MAX_GALLERY - gallery.length

  const run = async (label: string, job: () => Promise<Product>) => {
    setBusy(label)
    setError('')
    try {
      onUpdated(await job())
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했어요.')
    } finally {
      setBusy(null)
    }
  }

  const reorder = (urls: string[]) => run('order', () => setGalleryOrder(token, target, urls))
  const move = (i: number, d: number) => {
    const next = [...gallery]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    reorder(next)
  }

  return (
    <>
      <div className="review-modal-backdrop" onClick={busy ? undefined : onClose} />
      <div className="review-modal photos-modal" role="dialog" aria-label="사진 관리">
        <div className="review-modal-head">
          <div className="review-modal-title"><ImagesIcon size={18} weight="fill" color="var(--accent)" /> 사진 관리</div>
          <button className="review-modal-close" onClick={onClose} disabled={!!busy} aria-label="닫기"><XIcon size={20} /></button>
        </div>
        <div className="photos-modal-name">{product.product_name}</div>

        <section className="photos-section">
          <div className="photos-section-head">
            <span>대표 사진</span>
            <span className="photos-hint">목록 카드와 상세 첫 화면에 나와요</span>
          </div>
          <div className="photos-main">
            {product.image_url
              ? <img src={cloudinarySized(product.image_url, 400)} alt="" />
              : <div className="photos-empty">사진 없음</div>}
            <button type="button" className="admin-primary-btn" disabled={!!busy} onClick={() => mainInput.current?.click()}>
              {busy === 'main' ? '올리는 중...' : '대표 사진 바꾸기'}
            </button>
            <input
              ref={mainInput}
              type="file"
              accept="image/*"
              hidden
              onChange={e => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) run('main', () => replaceMainImage(token, target, file))
              }}
            />
          </div>
        </section>

        <section className="photos-section">
          <div className="photos-section-head">
            <span>상세 사진 {gallery.length}/{MAX_GALLERY}</span>
            <span className="photos-hint">상세 화면 &quot;사진 더 보기&quot;에서 대표 사진 다음에 이 순서로 나와요</span>
          </div>
          <div className="photos-grid">
            {gallery.map((url, i) => (
              <div key={url} className="photos-cell">
                <img src={cloudinarySized(url, 240)} alt={`상세 사진 ${i + 1}`} />
                <span className="photos-cell-no">{i + 1}</span>
                <div className="photos-cell-actions">
                  <button type="button" disabled={!!busy || i === 0} onClick={() => move(i, -1)} aria-label="앞으로"><ArrowLeftIcon size={14} /></button>
                  <button type="button" disabled={!!busy || i === gallery.length - 1} onClick={() => move(i, 1)} aria-label="뒤로"><ArrowRightIcon size={14} /></button>
                  <button
                    type="button"
                    className="danger"
                    disabled={!!busy}
                    onClick={() => { if (confirm(`상세 사진 ${i + 1}번을 뺄까요?`)) reorder(gallery.filter(u => u !== url)) }}
                    aria-label="빼기"
                  >
                    <TrashIcon size={14} />
                  </button>
                </div>
              </div>
            ))}
            {left > 0 && (
              <button type="button" className="photos-add" disabled={!!busy} onClick={() => addInput.current?.click()}>
                {busy === 'add' ? '올리는 중...' : <>+ 사진 추가<small>여러 장 한 번에, {left}장 더</small></>}
              </button>
            )}
            <input
              ref={addInput}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={e => {
                const files = Array.from(e.target.files ?? [])
                e.target.value = ''
                if (!files.length) return
                if (files.length > left) {
                  setError(`상세 사진은 ${MAX_GALLERY}장까지예요. ${left}장만 더 올릴 수 있어요.`)
                  return
                }
                run('add', () => addGalleryImages(token, target, files))
              }}
            />
          </div>
        </section>

        {error && <div className="photos-error">{error}</div>}
        {busy === 'order' && <div className="photos-hint">저장하는 중...</div>}
      </div>
    </>
  )
}
