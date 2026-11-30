'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CaretLeftIcon, CaretRightIcon, XIcon } from '@phosphor-icons/react'
import { cloudinarySized } from '@/lib/image'

// 상품 사진 전체 화면 보기 — 상세 사진(components/ProductDetailPhotos.tsx)을 누르면 열린다
export default function ProductGallery({ photos, alt, startIndex = 0, onClose }: {
  photos: string[]
  alt: string
  startIndex?: number
  onClose: () => void
}) {
  const [index, setIndex] = useState(Math.min(startIndex, photos.length - 1))
  const touchX = useRef<number | null>(null)
  const thumbsRef = useRef<HTMLDivElement>(null)
  const total = photos.length
  const go = useCallback((delta: number) => setIndex(i => (i + delta + total) % total), [total])

  // 키보드 ← → Esc, 뒤 화면 스크롤 막기
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [go, onClose])

  // 고른 썸네일이 보이게 가로 스크롤
  useEffect(() => {
    thumbsRef.current?.children[index]?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [index])

  if (total === 0) return null

  return createPortal(
    <div className="gallery-overlay" role="dialog" aria-modal="true" aria-label={`${alt} 사진`} onClick={onClose}>
      <div className="gallery-top" onClick={e => e.stopPropagation()}>
        <span className="gallery-counter">{index + 1} / {total}</span>
        <button type="button" className="gallery-close" onClick={onClose} aria-label="닫기"><XIcon size={22} /></button>
      </div>

      <div
        className="gallery-stage"
        onClick={e => e.stopPropagation()}
        onTouchStart={e => { touchX.current = e.touches[0].clientX }}
        onTouchEnd={e => {
          if (touchX.current == null) return
          const dx = e.changedTouches[0].clientX - touchX.current
          touchX.current = null
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
        }}
      >
        <img key={photos[index]} src={cloudinarySized(photos[index], 1600)} alt={`${alt} 사진 ${index + 1}`} draggable={false} />
        {total > 1 && (
          <>
            <button type="button" className="gallery-nav prev" onClick={() => go(-1)} aria-label="이전 사진"><CaretLeftIcon size={22} weight="bold" /></button>
            <button type="button" className="gallery-nav next" onClick={() => go(1)} aria-label="다음 사진"><CaretRightIcon size={22} weight="bold" /></button>
          </>
        )}
      </div>

      {total > 1 && (
        <div className="gallery-thumbs" ref={thumbsRef} onClick={e => e.stopPropagation()}>
          {photos.map((url, i) => (
            <button
              key={url}
              type="button"
              className={`gallery-thumb${i === index ? ' active' : ''}`}
              onClick={() => setIndex(i)}
              aria-label={`사진 ${i + 1}`}
              aria-current={i === index}
            >
              <img src={cloudinarySized(url, 160)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}
