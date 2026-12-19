'use client'

import { useEffect, useState } from 'react'
import { cloudinarySized } from '@/lib/image'
import { maskNickname } from '@/lib/mask'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  CaretDownIcon,
  ChatCircleIcon,
  LockIcon,
  PencilSimpleIcon,
  QuestionIcon,
  StarIcon,
  TrashIcon,
  TicketIcon,
  WarningIcon,
  XIcon,
} from '@phosphor-icons/react'
import { ApiError, getMyProfile, setReviewMarketingConsent } from '@/lib/api'
import { getValidSession, loginPath } from '@/lib/auth'
import { formatKstDate } from '@/lib/date'
import { shrinkPhoto } from '@/lib/image'
import {
  createInquiry, createReview, deleteInquiry, deleteReview, getInquiries, getReviewableItems, getReviews, updateInquiry,
  productBadge,
  type InquiryResponse, type ReviewableItem, type ReviewResponse,
} from '@/lib/reviews'
import EmojiIcon from '@/components/EmojiIcon'

type ReviewTab = '후기' | '문의'

function Stars({ rating }: { rating: number }) {
  return (
    <span className="review-stars" aria-label={`별점 ${rating}점`}>
      {'★'.repeat(rating)}{'☆'.repeat(5 - rating)}
    </span>
  )
}

const EMPTY_REVIEW = { storageItemId: 0, title: '', content: '', rating: 5, imgPreview: '', imgFile: null as File | null }
const EMPTY_INQUIRY = { title: '', content: '', isPrivate: false }

// 후기 작성자 아이디 — 서버가 가운데를 * 로 가려서 보내고, 가린 부분은 흐리게 보여준다
function MaskedId({ value }: { value: string }) {
  // 백엔드가 아직 예전 버전이면 author가 없을 수 있다
  const m = value?.match(/^([^*]*)(\*+)(.*)$/)
  if (!m) return <>{value ?? ''}</>
  return (
    <>
      {m[1]}
      <span className="masked-id-blur" aria-label="가려진 글자">{m[2]}</span>
      {m[3]}
    </>
  )
}

export default function ReviewPage() {
  const router = useRouter()
  const [tab, setTab] = useState<ReviewTab>('후기')
  const [openId, setOpenId] = useState<number | null>(null)

  const [token, setToken] = useState<string | null>(null)
  const [reviews, setReviews] = useState<ReviewResponse[] | null>(null)
  const [inquiries, setInquiries] = useState<InquiryResponse[] | null>(null)
  const [loadError, setLoadError] = useState(false)

  const [showModal, setShowModal] = useState(false)
  const [reviewable, setReviewable] = useState<ReviewableItem[] | null>(null)
  const [reviewForm, setReviewForm] = useState(EMPTY_REVIEW)
  const [inquiryForm, setInquiryForm] = useState(EMPTY_INQUIRY)
  // 내 문의를 고치는 중이면 그 문의 id (모달을 수정 모드로 쓴다)
  const [editingInquiryId, setEditingInquiryId] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  // 후기 홍보 활용 동의 — null: 아직 모름(불러오는 중·실패). 동의 안 한 사람만 후기 쓰기 창에 선택 체크를 보여준다
  const [marketingAgreed, setMarketingAgreed] = useState<boolean | null>(null)
  const [marketingCheck, setMarketingCheck] = useState(false)
  // 사진 후기 보상(쌀 응모권 1장)을 받았으면 올린 뒤 안내 창을 띄운다
  const [rewarded, setRewarded] = useState(false)

  // 로그인했으면 토큰을 붙여서 받는다 — 내 비공개 문의 내용과 "내 후기" 삭제 버튼을 보기 위해
  const load = async (t: string | null) => {
    try {
      const [r, q] = await Promise.all([getReviews(t), getInquiries(t)])
      setReviews(r)
      setInquiries(q)
      setLoadError(false)
    } catch {
      setLoadError(true)
      setReviews(prev => prev ?? [])
      setInquiries(prev => prev ?? [])
    }
  }

  useEffect(() => {
    getValidSession().then((session) => {
      const t = session?.token ?? null
      setToken(t)
      load(t)
    })
  }, [])

  async function handleImgChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0]
    if (!picked) return
    const file = await shrinkPhoto(picked)   // 휴대폰 원본 사진은 너무 커서 업로드가 거절될 수 있다
    const reader = new FileReader()
    reader.onload = ev => setReviewForm(f => ({ ...f, imgPreview: ev.target?.result as string, imgFile: file }))
    reader.readAsDataURL(file)
  }

  async function openModal() {
    const session = await getValidSession()
    if (!session) {
      router.push(loginPath())
      return
    }
    setToken(session.token)
    setFormError(null)
    setShowModal(true)
    if (tab === '후기') {
      setMarketingCheck(false)
      getMyProfile(session.token)
        .then((p) => setMarketingAgreed(p.review_marketing_agreed ?? false))
        .catch(() => setMarketingAgreed(null))
      setReviewable(null)
      getReviewableItems(session.token)
        .then((items) => {
          // 후기는 배송 완료된 응모 당첨 상품 · 쿠지 상위상 · 상점 상품(카드 · 쌀포인트) — 걸러내기는 서버(GET /reviews/reviewable)가 한다
          setReviewable(items)
          setReviewForm(f => ({ ...f, storageItemId: items[0]?.storage_item_id ?? 0 }))
        })
        .catch(() => setReviewable([]))
    }
  }

  function closeModal() {
    if (submitting) return
    setShowModal(false)
    setFormError(null)
    setReviewForm(EMPTY_REVIEW)
    setInquiryForm(EMPTY_INQUIRY)
    setEditingInquiryId(null)
  }

  async function openInquiryEdit(q: InquiryResponse) {
    const session = await getValidSession()
    if (!session) {
      router.push(loginPath())
      return
    }
    setToken(session.token)
    setFormError(null)
    setInquiryForm({ title: q.title, content: q.content ?? '', isPrivate: q.is_private })
    setEditingInquiryId(q.inquiry_id)
    setShowModal(true)
  }

  async function removeInquiry(q: InquiryResponse) {
    if (!confirm(q.answered ? '이 문의를 지울까요? 달린 답변도 함께 지워져요.' : '이 문의를 지울까요?')) return
    const session = await getValidSession()
    if (!session) {
      router.push(loginPath())
      return
    }
    try {
      await deleteInquiry(session.token, q.inquiry_id)
      setInquiries(prev => prev?.filter(x => x.inquiry_id !== q.inquiry_id) ?? prev)
      if (openId === q.inquiry_id) setOpenId(null)
    } catch (err) {
      alert(err instanceof ApiError ? err.message : '문의를 지우지 못했어요.')
    }
  }

  async function submit() {
    if (!token || submitting) return
    setFormError(null)
    if (tab === '후기') {
      if (!reviewForm.storageItemId) return setFormError('후기를 쓸 상품을 골라주세요.')
      if (!reviewForm.title.trim() || !reviewForm.content.trim()) return setFormError('제목과 내용을 모두 입력해주세요.')
      // 쌀 응모권은 사진 후기에만 준다 — 사진 없이 올리면 한 번 알려 준다 (보상이 없는 쌀포인트 상점 상품은 묻지 않음)
      if (!reviewForm.imgFile && selectedRewardable && !confirm('사진 없이 올리면 쌀 응모권을 받을 수 없어요. 그래도 올릴까요?')) return
    } else if (!inquiryForm.title.trim() || !inquiryForm.content.trim()) {
      return setFormError('제목과 내용을 모두 입력해주세요.')
    }
    setSubmitting(true)
    try {
      if (tab === '후기') {
        const created = await createReview(token, {
          storage_item_id: reviewForm.storageItemId,
          rating: reviewForm.rating,
          title: reviewForm.title.trim(),
          content: reviewForm.content.trim(),
          image: reviewForm.imgFile,
        })
        setReviews(prev => [created, ...(prev ?? [])])
        if (created.ssal_ticket_rewarded) setRewarded(true)
        // 홍보 활용 동의에 체크했으면 계정 동의를 켠다 — 실패해도 후기는 이미 올라갔으니 조용히 넘긴다(설정에서 다시 켤 수 있음)
        if (marketingCheck && marketingAgreed === false) {
          setReviewMarketingConsent(token, true).then(() => setMarketingAgreed(true)).catch(() => {})
        }
      } else {
        const payload = {
          title: inquiryForm.title.trim(),
          content: inquiryForm.content.trim(),
          is_private: inquiryForm.isPrivate,
        }
        if (editingInquiryId !== null) {
          const updated = await updateInquiry(token, editingInquiryId, payload)
          setInquiries(prev => prev?.map(x => (x.inquiry_id === updated.inquiry_id ? updated : x)) ?? prev)
          setOpenId(updated.inquiry_id)
        } else {
          const created = await createInquiry(token, payload)
          setInquiries(prev => [created, ...(prev ?? [])])
          setOpenId(created.inquiry_id)
        }
      }
      setEditingInquiryId(null)
      setSubmitting(false)
      setShowModal(false)
      setReviewForm(EMPTY_REVIEW)
      setInquiryForm(EMPTY_INQUIRY)
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '올리지 못했어요. 잠시 후 다시 시도해 주세요.')
      setSubmitting(false)
    }
  }

  async function removeReview(review: ReviewResponse) {
    if (!token || !confirm('이 후기를 지울까요? 지우면 같은 상품에 다시 쓸 수 있지만, 쌀 응모권은 다시 받을 수 없어요.')) return
    try {
      await deleteReview(token, review.review_id)
      setReviews(prev => prev?.filter(r => r.review_id !== review.review_id) ?? prev)
    } catch (err) {
      alert(err instanceof ApiError ? err.message : '후기를 지우지 못했어요.')
    }
  }

  const selectedItem = reviewable?.find(i => i.storage_item_id === reviewForm.storageItemId)
  // 사진 후기 응모권 — 쌀포인트 상점 상품은 후기만 쓰고 보상은 없다 (서버 photo_reward_eligible과 같은 기준)
  const selectedRewardable = !(selectedItem?.product_type === 'store' && selectedItem?.pay_type === 'ssal')
  const noReviewable = tab === '후기' && reviewable !== null && reviewable.length === 0

  return (
    <div>
      <div className="home-container" style={{ maxWidth: 800 }}>

        {/* 타이틀 */}
        <div className="section-title" style={{ marginBottom: 14 }}>
          <ChatCircleIcon size={18} weight="fill" color="var(--accent)" /> 후기/문의
        </div>

        {/* 액션 버튼(왼쪽) + 탭(오른쪽) */}
        <div className="review-toolbar">
          <button className="review-write-btn" onClick={openModal}>
            {tab === '후기' ? '후기 올리기' : '문의하기'}
          </button>
          <div className="review-tabs">
            {(['후기', '문의'] as ReviewTab[]).map(t => (
              <button
                key={t}
                className={`review-tab${tab === t ? ' active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t === '후기' ? <StarIcon size={14} weight={tab === t ? 'fill' : 'regular'} /> : <QuestionIcon size={14} weight={tab === t ? 'fill' : 'regular'} />}
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* 사진 후기 보상 안내 */}
        {tab === '후기' && (
          <div className="review-reward-banner">
            <TicketIcon size={18} weight="fill" />
            <span><b>사진 후기를 쓰면 쌀 응모권 1장!</b> 응모 당첨 · 쿠지 상위상 · 카드 결제 상점 상품, 상품마다 1번 · 사진이 있어야 지급돼요</span>
          </div>
        )}

        {/* 후기 탭 */}
        {loadError && (
          <div className="coming-soon-box" style={{ marginBottom: 14 }}>
            <div className="desc">목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</div>
          </div>
        )}

        {tab === '후기' && reviews !== null && (
          reviews.length === 0 ? (
            !loadError && (
              <div className="coming-soon-box">
                <div className="desc">아직 후기가 없어요. 받은 상품의 첫 후기를 남겨주세요!</div>
              </div>
            )
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {reviews.map(r => (
                <div key={r.review_id} className="review-card">
                  <div className="review-card-head">
                    {r.product_type && (() => {
                      const badge = productBadge(r.product_type, r.pay_type)
                      return <div className={`review-type-badge ${badge.className}`}>{badge.label}</div>
                    })()}
                    <div className="review-product">{r.product_name ?? '상품'}</div>
                    <Stars rating={r.rating} />
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', margin: '2px 0 6px' }}>{r.title}</div>
                  <p className="review-content" style={{ whiteSpace: 'pre-line' }}>{r.content}</p>
                  {r.image_url && (
                    <a href={r.image_url} target="_blank" rel="noopener noreferrer" className="review-photo-frame" style={{ marginBottom: 10 }}>
                      <img src={cloudinarySized(r.image_url, 800)} alt="후기 사진" loading="lazy" />
                    </a>
                  )}
                  <div className="review-meta">
                    <span><MaskedId value={r.author} />{r.is_mine && ' (나)'}</span>
                    <span>{formatKstDate(r.created_at)}</span>
                    {r.is_mine && (
                      <button
                        type="button"
                        onClick={() => removeReview(r)}
                        style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 3, border: 'none', background: 'none', color: 'var(--text-tertiary)', fontSize: 12, cursor: 'pointer', padding: 0 }}
                      >
                        <TrashIcon size={12} /> 삭제
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* 문의 탭 */}
        {tab === '문의' && inquiries !== null && inquiries.length === 0 && !loadError && (
          <div className="coming-soon-box">
            <div className="desc">아직 문의가 없어요. 궁금한 점을 남겨주세요!</div>
          </div>
        )}

        {tab === '문의' && inquiries !== null && inquiries.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {inquiries.map(q => {
              const isOpen = openId === q.inquiry_id
              // 비공개 문의를 남이 보면 서버가 내용을 비워서 보낸다
              const hidden = q.is_private && q.content === null
              return (
                <div key={q.inquiry_id} className={`inquiry-card${isOpen ? ' open' : ''}`}>
                  {/* 헤더 */}
                  <button className="inquiry-head" onClick={() => setOpenId(isOpen ? null : q.inquiry_id)}>
                    <div className={`status-badge ${q.answered ? 'win' : 'waiting'}`}>{q.answered ? '답변완료' : '답변대기'}</div>
                    <div className="inquiry-title">
                      {q.is_private && <LockIcon size={13} />}
                      {q.title}
                    </div>
                    <div className="inquiry-meta">
                      <span>{q.is_mine ? q.nickname : maskNickname(q.nickname ?? '')}{q.is_mine && ' (나)'}</span>
                      <span>{formatKstDate(q.created_at)}</span>
                    </div>
                    <span className={`inquiry-caret${isOpen ? ' open' : ''}`}><CaretDownIcon size={16} /></span>
                  </button>

                  {/* 펼쳐지는 내용 */}
                  {isOpen && (
                    <div className="inquiry-body">
                      <div className="inquiry-question-box">
                        <div className="inquiry-box-label"><QuestionIcon size={13} /> 문의 내용</div>
                        {hidden
                          ? <p className="inquiry-box-text" style={{ color: 'var(--text-tertiary)', display: 'flex', alignItems: 'center', gap: 5 }}><LockIcon size={13} /> 비공개 문의입니다.</p>
                          : <p className="inquiry-box-text" style={{ whiteSpace: 'pre-line' }}>{q.content}</p>
                        }
                      </div>
                      {q.answer && (
                        <div className="inquiry-answer-box">
                          <div className="inquiry-box-label"><ChatCircleIcon size={13} weight="fill" /> 답변</div>
                          <p className="inquiry-box-text" style={{ whiteSpace: 'pre-line' }}>{q.answer}</p>
                        </div>
                      )}
                      {!q.answered && (
                        <div className="inquiry-pending-note">답변을 준비 중입니다. 조금만 기다려주세요 <EmojiIcon name="pending" /></div>
                      )}
                      {q.is_mine && (
                        <div className="inquiry-owner-actions">
                          {q.answered
                            ? <span className="inquiry-owner-hint">답변이 달린 문의는 수정할 수 없어요</span>
                            : (
                              <button type="button" onClick={() => openInquiryEdit(q)}>
                                <PencilSimpleIcon size={12} /> 수정
                              </button>
                            )}
                          <button type="button" onClick={() => removeInquiry(q)}>
                            <TrashIcon size={12} /> 삭제
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

      </div>

      {/* 모달 */}
      {showModal && (
        <>
          <div className="review-modal-backdrop" onClick={closeModal} />

          <div className="review-modal">
            <div className="review-modal-head">
              <div className="review-modal-title">
                {tab === '후기' ? '후기 올리기' : editingInquiryId !== null ? '문의 수정' : '문의하기'}
              </div>
              <button className="review-modal-close" onClick={closeModal} aria-label="닫기"><XIcon size={20} /></button>
            </div>

            {/* 후기 폼 */}
            {tab === '후기' && reviewable === null && (
              <div className="review-modal-form" style={{ color: 'var(--text-tertiary)', textAlign: 'center', padding: '24px 0' }}>
                후기를 쓸 수 있는 상품을 찾는 중...
              </div>
            )}

            {noReviewable && (
              <div className="review-modal-form" style={{ textAlign: 'center', padding: '16px 0' }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>후기를 쓸 수 있는 상품이 없어요</div>
                <div style={{ fontSize: 13, color: 'var(--text-tertiary)', lineHeight: 1.6 }}>
                  응모 당첨·쿠지·상점 상품을 배송받은 뒤(배송 완료) 후기를 쓸 수 있어요.
                  <br />상품마다 후기는 한 번만 쓸 수 있어요.
                </div>
                <Link href="/mypage/shipping" style={{ display: 'inline-block', marginTop: 12, fontSize: 13, color: 'var(--accent)' }}>배송 현황 보러 가기 →</Link>
              </div>
            )}

            {tab === '후기' && reviewable !== null && reviewable.length > 0 && (
              <div className="review-modal-form">
                <div>
                  <div className="field-label">후기 쓸 상품</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {selectedItem?.image_url && (
                      <img src={selectedItem.image_url} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', flexShrink: 0, border: '1px solid var(--border)' }} />
                    )}
                    <select
                      className="field-input"
                      value={reviewForm.storageItemId}
                      onChange={e => setReviewForm(f => ({ ...f, storageItemId: Number(e.target.value) }))}
                      style={{ cursor: 'pointer' }}
                    >
                      {reviewable.map(i => (
                        <option key={i.storage_item_id} value={i.storage_item_id}>
                          [{productBadge(i.product_type, i.pay_type).label}] {i.product_name} · {formatKstDate(i.created_at)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <div className="field-label">별점</div>
                  <div className="review-star-picker">
                    {[1, 2, 3, 4, 5].map(n => (
                      <button
                        key={n}
                        type="button"
                        className={n <= reviewForm.rating ? 'active' : ''}
                        onClick={() => setReviewForm(f => ({ ...f, rating: n }))}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="field-label">제목</div>
                  <input
                    id="review-title"
                    className="field-input"
                    placeholder="후기 제목을 입력하세요"
                    value={reviewForm.title}
                    onChange={e => setReviewForm(f => ({ ...f, title: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="field-label">내용</div>
                  <textarea
                    id="review-content"
                    className="field-textarea"
                    style={{ minHeight: 100 }}
                    placeholder="후기 내용을 작성해주세요"
                    value={reviewForm.content}
                    onChange={e => setReviewForm(f => ({ ...f, content: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="field-label">사진 (선택)</div>
                  {selectedRewardable ? (
                    <p className="review-reward-hint"><TicketIcon size={13} weight="fill" /> 사진을 넣으면 쌀 응모권 1장을 드려요 (상품마다 1번)</p>
                  ) : (
                    <p className="review-reward-hint">쌀포인트로 산 상품은 사진 후기 응모권이 지급되지 않아요</p>
                  )}
                  <label className="review-file-label">
                    <div className="review-file-btn">파일 선택</div>
                    <span className="review-file-status">{reviewForm.imgPreview ? '사진이 선택되었습니다' : '선택된 파일 없음'}</span>
                    <input type="file" accept="image/*" onChange={handleImgChange} style={{ display: 'none' }} disabled={submitting} />
                  </label>
                  {reviewForm.imgPreview && (
                    <div className="review-photo-frame review-file-preview">
                      <img src={reviewForm.imgPreview} alt="미리보기" />
                    </div>
                  )}
                </div>
                {/* 후기 홍보 활용 동의 — 선택. 안 해도 후기는 올라간다. 동의는 계정 단위(내 후기 전체)라 이미 동의했으면 안내만 */}
                {marketingAgreed === true ? (
                  <p className="review-consent-note">
                    후기 홍보 활용(천운 SNS·홈페이지)에 동의한 상태예요. <Link href="/mypage/settings">마이페이지 설정</Link>에서 바꿀 수 있어요.
                  </p>
                ) : marketingAgreed === false ? (
                  <label className={`review-private-row${marketingCheck ? ' checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={marketingCheck}
                      onChange={e => setMarketingCheck(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: 'var(--accent)', cursor: 'pointer' }}
                    />
                    <span className="label">(선택) 내 후기를 천운 SNS·홈페이지 홍보에 활용하는 데 동의합니다</span>
                    <a className="review-private-hint" href="/privacy#collect" target="_blank" rel="noopener noreferrer">자세히</a>
                  </label>
                ) : null}
              </div>
            )}

            {/* 문의 폼 */}
            {tab === '문의' && (
              <div className="review-modal-form">
                <div>
                  <div className="field-label">제목</div>
                  <input
                    id="inquiry-title"
                    className="field-input"
                    placeholder="문의 제목을 입력하세요"
                    value={inquiryForm.title}
                    onChange={e => setInquiryForm(f => ({ ...f, title: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="field-label">내용</div>
                  <textarea
                    id="inquiry-content"
                    className="field-textarea"
                    style={{ minHeight: 120 }}
                    placeholder="문의 내용을 상세히 작성해주세요"
                    value={inquiryForm.content}
                    onChange={e => setInquiryForm(f => ({ ...f, content: e.target.value }))}
                  />
                </div>
                <label className={`review-private-row${inquiryForm.isPrivate ? ' checked' : ''}`}>
                  <input
                    type="checkbox"
                    checked={inquiryForm.isPrivate}
                    onChange={e => setInquiryForm(f => ({ ...f, isPrivate: e.target.checked }))}
                    style={{ width: 16, height: 16, accentColor: 'var(--accent)', cursor: 'pointer' }}
                  />
                  <span className="label"><LockIcon size={13} /> 비공개 문의</span>
                  {inquiryForm.isPrivate && <span className="review-private-hint">다른 사용자에게 내용이 공개되지 않습니다</span>}
                </label>
              </div>
            )}

            {formError && (
              <div className="modal-notice" role="alert" style={{ margin: '0 0 12px' }}>
                <WarningIcon size={13} weight="fill" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>{formError}</span>
              </div>
            )}

            {/* 제출 버튼 */}
            <div className="review-modal-actions">
              {!noReviewable && !(tab === '후기' && reviewable === null) && (
                <button className="review-modal-submit" onClick={submit} disabled={submitting}>
                  {submitting ? '올리는 중...' : tab === '후기' ? '후기 올리기' : editingInquiryId !== null ? '수정 완료' : '문의 제출'}
                </button>
              )}
              <button className="review-modal-cancel" onClick={closeModal} disabled={submitting}>{noReviewable ? '닫기' : '취소'}</button>
            </div>
          </div>
        </>
      )}

      {/* 사진 후기 보상 지급 안내 — 회원가입 축하 창과 같은 응모권 카드 모양 */}
      <div className={`modal-overlay ${rewarded ? 'open' : ''}`} onClick={() => setRewarded(false)}>
        {rewarded && (
          <div className="modal signup-welcome-modal" role="dialog" aria-modal="true" aria-label="쌀 응모권 지급" style={{ margin: '0 16px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-title">후기 고마워요!</div>
            <div className="signup-welcome-ticket">
              <span className="signup-welcome-badge">사진 후기</span>
              <strong>쌀 응모권 1장</strong>
              <span>보관함에 지급되었어요</span>
            </div>
            <div className="modal-btn-row">
              <button className="btn-confirm" onClick={() => setRewarded(false)}>확인</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
