'use client'

import { useState } from 'react'
import ProductGallery from '@/components/ProductGallery'
import { cloudinarySized } from '@/lib/image'

// 상품 상세 사진 — 상품정보제공고시 아래 "상품 상세보기" 접는 칸. 펼치면 상세 사진(gallery_urls)이 위에서 아래로 이어진다.
// 사진을 누르면 전체 화면으로 크게 본다. 상세 사진이 없는 상품은 칸을 그리지 않는다
export default function ProductDetailPhotos({ photos, alt }: { photos: string[]; alt: string }) {
  const [zoom, setZoom] = useState<number | null>(null)
  if (photos.length === 0) return null
  return (
    <>
      <details className="product-info-notice product-detail-photos">
        <summary>상품 상세보기</summary>
        <div className="product-detail-photos-list">
          {photos.map((url, i) => (
            <img
              key={url}
              src={cloudinarySized(url, 1080)}
              alt={`${alt} 상세 사진 ${i + 1}`}
              loading="lazy"
              onClick={() => setZoom(i)}
            />
          ))}
        </div>
      </details>
      {zoom !== null && <ProductGallery photos={photos} alt={alt} startIndex={zoom} onClose={() => setZoom(null)} />}
    </>
  )
}
