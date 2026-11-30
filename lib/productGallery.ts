// 상품 사진 — 대표 사진(image_url) + 상세 사진(gallery_urls). 응모 상품 · 상점 상품 공통
// 상세 화면의 "상품 상세보기"(components/ProductDetailPhotos.tsx)와 관리자 사진 관리(components/admin/ProductPhotosModal.tsx)가 쓴다

import { API_URL, ApiError, apiFetch, request, type KujiSetAdminResponse, type RaffleProductResponse, type StoreProductResponse } from './api'

export const MAX_GALLERY = 10

export type GalleryTarget = { kind: 'raffle'; id: number } | { kind: 'store'; id: number }

const basePath = (t: GalleryTarget) => (t.kind === 'raffle' ? `/raffles/${t.id}` : `/store-products/${t.id}`)

type Product = RaffleProductResponse | StoreProductResponse

// 파일 업로드는 JSON request()를 못 써서(Content-Type을 브라우저가 정해야 함) 따로 보낸다
async function sendForm<T = Product>(path: string, method: string, token: string, form: FormData): Promise<T> {
  const res = await apiFetch(`${API_URL}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body: form })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = data?.detail
    throw new ApiError(res.status, typeof detail === 'string' ? detail : '사진을 올리지 못했어요.')
  }
  return data as T
}

export function replaceMainImage(token: string, target: GalleryTarget, file: File) {
  const form = new FormData()
  form.append('image', file)
  return sendForm(`${basePath(target)}/image`, 'PUT', token, form)
}

export function addGalleryImages(token: string, target: GalleryTarget, files: File[]) {
  const form = new FormData()
  files.forEach(f => form.append('images', f))
  return sendForm(`${basePath(target)}/gallery`, 'POST', token, form)
}

// 순서 바꾸기 · 빼기 — 남길 사진을 보여 줄 순서대로
export function setGalleryOrder(token: string, target: GalleryTarget, urls: string[]) {
  return request<Product>(`${basePath(target)}/gallery`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ urls }),
  })
}

// 쿠지 대표 사진(목록 카드 · 상세 배너) 바꾸기 — 쿠지는 상세 사진이 없고 대표 사진만 있다
export function replaceKujiImage(token: string, kujiSetId: number, file: File) {
  const form = new FormData()
  form.append('image', file)
  return sendForm<KujiSetAdminResponse>(`/kuji/${kujiSetId}/image`, 'PUT', token, form)
}
