// 상품 사진 주소 도우미 (화면·서버 공용)

// Cloudinary 사진 주소에 크기·형식 자동 변환을 붙인다 (원본 그대로면 장당 수백 KB).
// 다른 곳의 사진이거나 이미 변환이 붙어 있으면 그대로 둔다
export function cloudinarySized(url: string, width: number): string {
  const marker = '/image/upload/'
  const i = url.indexOf(marker)
  if (i < 0 || !url.includes('res.cloudinary.com')) return url
  const rest = url.slice(i + marker.length)
  if (/^(f_|q_|w_|c_|t_)/.test(rest)) return url
  return `${url.slice(0, i + marker.length)}f_auto,q_auto,c_limit,w_${width}/${rest}`
}

// 올리기 전에 사진 줄이기 (브라우저에서만) — 휴대폰 원본은 장당 10MB가 넘기도 해서 업로드가 거절되거나 느리다.
// 긴 변 maxSide px · JPEG로 다시 저장한다. 이미 작거나(maxBytes 이하) 움직이는 GIF이거나, 브라우저가 못 여는 형식이면 원본 그대로.
// 사진 방향(EXIF)은 브라우저가 그릴 때 이미 반영한다
export async function shrinkPhoto(file: File, maxSide = 1600, maxBytes = 1024 * 1024): Promise<File> {
  if (file.type === 'image/gif' || file.size <= maxBytes) return file
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.fillStyle = '#fff'   // 투명한 PNG를 JPEG로 바꿀 때 검게 되지 않게
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.85))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: Date.now() })
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(url)
  }
}
