import { cloudinarySized } from '@/lib/image'

// 상품 카드 사진 — 사진 전체가 보이도록 contain으로 그리고, 남는 여백은 같은 사진을 흐리게 깔아 채운다.
// (.card-img 안에 넣어서 사용. 비율이 제각각인 상품 사진이 잘리지 않게 하기 위함)
// Cloudinary 사진은 크기를 줄여 받는다 — 흐린 배경은 아주 작게, 본 사진은 카드 크기(PC 약 240px)의 2배쯤
// fit="cover"는 여백 없이 카드를 꽉 채운다 (가운데 기준으로 양옆이 잘림 — 쿠지 배너처럼 가운데에 핵심이 있는 사진용)
export default function CardImage({ src, alt, fit = 'contain' }: { src: string; alt: string; fit?: 'contain' | 'cover' }) {
  if (fit === 'cover') {
    // 가로로 긴 사진의 가운데만 보이므로, 카드 높이(PC 약 360px × 2배 화면)에 맞춰 넓게 받는다
    return <img className="card-img-main card-img-cover" src={cloudinarySized(src, 1280)} loading="lazy" decoding="async" alt={alt} />
  }
  return (
    <>
      <img className="card-img-backdrop" src={cloudinarySized(src, 160)} alt="" aria-hidden="true" />
      <img className="card-img-main" src={cloudinarySized(src, 480)} loading="lazy" decoding="async" alt={alt} />
    </>
  )
}
