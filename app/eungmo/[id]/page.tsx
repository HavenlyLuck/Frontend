"use client";

import { trackViewContent } from "@/lib/metaPixel";
import InviteFriendCard from "@/components/InviteFriendCard";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ClockIcon,
  ConfettiIcon,
  FlameIcon,
  HeartIcon,
  LightningIcon,
  TicketIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import {
  ApiError,
  enterRaffleWithFreeTickets,
  getMyPoints,
  getRaffleProducts,
  type RaffleProductResponse,
  type RaffleEntryCreateResponse,
} from "@/lib/api";
import { getValidSession, isLoggedIn, loginPath, promptSignup } from "@/lib/auth";
import { payWithCard, paymentFailureMessage } from "@/lib/payment";
import RefundNotice from "@/components/RefundNotice";
import MobileBuyBar from "@/components/MobileBuyBar";
import { SHIPPING_FEE_TEXT } from "@/lib/shipping";
import { STORAGE_KEEP_DAYS } from "@/lib/storageExpiry";
import ProductDescription from "@/components/ProductDescription";
import { cloudinarySized } from "@/lib/image";
import ProductDetailPhotos from "@/components/ProductDetailPhotos";
import { notifyPointsUpdated } from "@/hooks/useMyPoints";
import { addRaffleToWishlist, getMyRaffleWishlist, removeRaffleFromWishlist } from "@/lib/wishlist";
import EmojiIcon from '@/components/EmojiIcon'
import { maskNickname } from "@/lib/mask";
import { formatRaffleCountdown, isOfficialRaffle } from "@/lib/raffle";
import OfficialBadge from "@/components/OfficialBadge";
import RaffleDrawReplay from "@/components/RaffleDrawReplay";


export default function RaffleProductPage({
  params,
}: {
  params: { id: string };
}) {
  const router = useRouter();
  const raffleId = Number(params.id);

  const [product, setProduct] = useState<
    RaffleProductResponse | null | undefined
  >(undefined);
  // 카드로 살 장수와 보관함 쌀 응모권으로 낼 장수 — 둘을 섞어 한 번에 응모할 수 있다
  const [cardCount, setCardCount] = useState(1);
  const [ssalCount, setSsalCount] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [purchaseResult, setPurchaseResult] =
    useState<RaffleEntryCreateResponse | null>(null);
  const [tearing, setTearing] = useState(false);
  // 완료 카드를 지금 보고 있는 화면 가운데에 띄우려고, 응모권 창 배경이 얼마나 스크롤됐는지 기억한다
  // (모바일에서 응모권 창이 길면 배경이 위에서부터 쌓여서, 그냥 두면 완료 카드가 맨 위에 붙는다)
  const overlayRef = useRef<HTMLDivElement>(null);
  const [successTop, setSuccessTop] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // 보관함 쌀 응모권(이벤트 · 추천인 보상) — 있으면 결제 대신 쓸 수 있다
  const [freeTicketCount, setFreeTicketCount] = useState(0);
  // 카드는 결제됐지만 쌀 응모권 사용이 실패했을 때 완료 카드에 함께 보여줄 안내
  const [partialNote, setPartialNote] = useState<string | null>(null);
  // 추첨이 끝난 상품 — "추첨 결과 확인하기"로 번개 추첨 연출을 다시 본다
  const [drawOpen, setDrawOpen] = useState(false);

  useEffect(() => {
    getRaffleProducts()
      .then((list) => {
        const found =
          list.find((rp) => rp.raffle_product_id === raffleId) ?? null;
        setProduct(found);
        if (found) {
          trackViewContent("raffle", found.raffle_product_id, found.product_name, found.ticket_price);
          setRemaining(found.remaining_seconds);
        }
      })
      .catch(() => setProduct(null));
  }, [raffleId]);

  // 매진·추첨 완료·취소된 응모는 마감 시각까지 셀 필요가 없다 — 타이머를 돌리지 않는다
  const raffleClosed =
    !!product &&
    (product.status !== "open" || product.sold_out_at != null || product.sold_slots >= product.total_slots);
  useEffect(() => {
    if (!product || raffleClosed) return;
    const timer = setInterval(
      () => setRemaining((prev) => Math.max(0, prev - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [product, raffleClosed]);


  // 찜 상태 — 서버에 저장된 내 찜 목록에 이 응모가 있는지
  const [isLiked, setIsLiked] = useState(false);
  const [wishBusy, setWishBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getValidSession()
      .then((session) => (session ? getMyRaffleWishlist(session.token) : []))
      .then((list) => {
        if (!cancelled) setIsLiked(list.some((p) => p.raffle_product_id === raffleId));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [raffleId]);

  const toggleWish = async () => {
    if (wishBusy) return;
    const session = await getValidSession();
    if (!session) {
      promptSignup();
      return;
    }
    const next = !isLiked;
    setIsLiked(next);
    setWishBusy(true);
    try {
      if (next) await addRaffleToWishlist(session.token, raffleId);
      else await removeRaffleFromWishlist(session.token, raffleId);
    } catch {
      setIsLiked(!next);
    } finally {
      setWishBusy(false);
    }
  };

  if (product === undefined) {
    return (
      <div>
        {/* 다 불러온 화면(<div><div.container>)과 같은 틀 — 틀이 달라 내용이 밀리지 않게 */}
        <div className="container">
          <div className="coming-soon-box large">
            <div className="emoji">
              <TicketIcon size={32} weight="light" />
            </div>
            <div className="title">불러오는 중이에요</div>
          </div>
        </div>
      </div>
    );
  }

  if (product === null) {
    return (
      <div>
        {/* 다 불러온 화면(<div><div.container>)과 같은 틀 — 틀이 달라 내용이 밀리지 않게 */}
        <div className="container">
          <div className="coming-soon-box large">
            <div className="emoji">
              <TicketIcon size={32} weight="light" />
            </div>
            <div className="title">응모 상품을 찾을 수 없어요</div>
            <div className="desc">마감되었거나 존재하지 않는 상품이에요</div>
          </div>
        </div>
      </div>
    );
  }

  const urgent = !raffleClosed && remaining > 0 && remaining < 3600;

  const soldCount = product.sold_slots;
  const maxPurchasable = Math.max(0, product.total_slots - soldCount);
  const soldOut = maxPurchasable === 0;
  // 마감 시간이 지났거나 백엔드가 닫힌 응모로 보는 경우 — 매진이 아니어도 구매를 막는다
  // (안 막으면 모달까지 열고 눌러봐야 "마감된 응모입니다"로 거절당함)
  const expired = remaining <= 0 || !product.is_open;
  // 추첨이 끝났으면 응모 버튼 자리에 "추첨 결과 확인하기", 매진 후 추첨 전(1분)이면 "추첨 대기 중"
  const drawn = product.status === "completed" && product.winner_entry_number != null;
  const drawPending = !drawn && soldOut && product.status !== "cancelled";
  const ctaLabel = drawn ? "추첨 결과 확인하기" : drawPending ? "추첨 대기 중" : soldOut ? "매진" : expired ? "마감" : "응모하기";
  const ctaClick = () => (drawn ? setDrawOpen(true) : openModal());
  const ctaDisabled = drawn ? false : soldOut || expired;
  const soldPct =
    product.total_slots > 0
      ? Math.min(100, Math.round((soldCount / product.total_slots) * 100))
      : 0;

  // 쌀 응모권은 가진 장수까지, 둘을 합쳐 남은 응모권 수까지
  const totalCount = cardCount + ssalCount;
  const payAmount = cardCount * product.ticket_price;
  const maxSsal = Math.min(freeTicketCount, Math.max(0, maxPurchasable - cardCount));
  const maxCard = Math.max(0, maxPurchasable - ssalCount);

  const changeCard = (delta: number) => {
    setSubmitError(null);
    setCardCount((prev) => Math.min(maxCard, Math.max(0, prev + delta)));
  };
  const changeSsal = (delta: number) => {
    setSubmitError(null);
    setSsalCount((prev) => Math.min(maxSsal, Math.max(0, prev + delta)));
  };

  const openModal = () => {
    // 구경은 누구나 — 응모하려고 할 때만 가입을 권한다
    if (!isLoggedIn()) {
      promptSignup();
      return;
    }
    setSubmitError(null);
    setPartialNote(null);
    setCardCount(1);
    setSsalCount(0);
    setTearing(false);
    setPurchaseResult(null);
    setModalOpen(true);
    // 로그인했으면 보관함 쌀 응모권 수를 확인해 쌀 응모권 수량 선택을 함께 보여준다
    getValidSession().then((session) => {
      if (!session) return;
      // 장수만 필요하니 목록(1장마다 한 줄) 대신 포인트 요약의 장수를 쓴다
      getMyPoints(session.token)
        .then((points) => {
          const count = points.ssal_ticket ?? 0;
          setFreeTicketCount(count);
          // 쌀 응모권이 있으면 1장을 쌀 응모권으로 시작한다
          if (count > 0) {
            setSsalCount(1);
            setCardCount(0);
          }
        })
        .catch(() => setFreeTicketCount(0));
    });
  };

  // 응모권 카드와 성공 카드는 같은 배경(.modal-overlay) 하나를 공유한다.
  // 상태 초기화는 배경 페이드아웃(0.25s)이 끝난 뒤에 해야 닫히는 도중 내용이 바뀌지 않는다.
  function closeTicketFlow() {
    setModalOpen(false);
    setTimeout(() => {
      setPurchaseResult(null);
      setTearing(false);
    }, 260);
  }

  const submitRaffle = async () => {
    const session = await getValidSession();
    if (!session) {
      alert("로그인 후 이용해주세요.");
      router.replace(loginPath());
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      if (totalCount < 1) return;
      // 카드 결제를 먼저 한다 — 결제창을 닫거나 실패하면 쌀 응모권은 쓰지 않은 채로 끝난다
      let entry: RaffleEntryCreateResponse | null = null;
      let added = 0;
      if (cardCount > 0) {
        const paid = await payWithCard(session.token, {
          order_type: "raffle_entry",
          target_id: product.raffle_product_id,
          quantity: cardCount,
        });
        if (paid.status !== "paid" || !paid.raffle_entry) {
          setSubmitError(paid.status === "conflict" ? "응모할 수 없습니다." : paymentFailureMessage(paid));
          return;
        }
        entry = paid.raffle_entry;
        added += cardCount;
      }
      // 이어서 보관함 쌀 응모권 사용 — 결제 없이 바로 응모된다
      if (ssalCount > 0) {
        try {
          entry = await enterRaffleWithFreeTickets(session.token, product.raffle_product_id, ssalCount);
          added += ssalCount;
          setFreeTicketCount((n) => Math.max(0, n - ssalCount));
        } catch (err) {
          const reason = err instanceof ApiError ? err.message : "쌀 응모권을 사용하지 못했어요.";
          if (!entry) {
            setSubmitError(reason);
            return;
          }
          // 카드 결제분은 이미 응모됐으니 완료 화면으로 넘어가고, 쌀 응모권만 못 썼다고 알린다
          setPartialNote(`카드 결제 ${cardCount}장은 응모됐지만, 쌀 응모권 ${ssalCount}장은 사용하지 못했어요. (${reason})`);
        }
      }
      if (!entry) return;
      const newSoldSlots = product.sold_slots + added;
      const justSoldOut = newSoldSlots >= product.total_slots;
      setProduct((prev) =>
        prev ? { ...prev, sold_slots: newSoldSlots } : prev,
      );
      // 응모권이 절취선을 따라 찢어지는 연출(당기다가 → 딱 끊어짐(~0.67s) → 떨어져 나감, CSS 1.05초).
      // 조각이 아직 날아가는 0.8초 시점에 같은 배경 위로 성공 카드를 띄워서, 빈 화면이나
      // 배경 깜빡임 없이 "찢었다 → 응모됐다"가 한 동작처럼 이어지게 한다.
      // tearing 클래스는 모달이 닫힐 때까지 유지 — 먼저 풀면 찢어진 조각이 다시 붙어 보인다.
      setTearing(true);
      await new Promise((resolve) => setTimeout(resolve, 800));
      setSuccessTop(overlayRef.current?.scrollTop ?? 0);
      setPurchaseResult(entry);
      // 쌀 응모권을 썼거나 첫 구매로 추천 보상을 받았을 수 있으니 상단 장수를 다시 불러온다
      notifyPointsUpdated();
      if (justSoldOut) {
        alert(
          "응모권이 모두 소진되었습니다! 당첨자 추첨 기능은 아직 준비 중이라, 별도 절차 없이 응모가 그대로 진행됩니다.",
        );
      }
    } catch (e) {
      setSubmitError(
        e instanceof Error ? e.message : "응모 처리 중 오류가 발생했습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  };


  return (
    <div>
      <div className="container">
        <div className="breadcrumb">
          <span>
            <Link href="/">홈</Link>
          </span>
          <span>
            <Link href="/eungmo">응모</Link>
          </span>
          <span>{product.product_name}</span>
        </div>

        <div className="product-layout">
          <div className="image-area">
            <div className="main-image">
              {product.image_url ? (
                <img src={cloudinarySized(product.image_url, 1080)} alt={product.product_name} />
              ) : (
                <div className="image-placeholder">
                  <TicketIcon size={72} weight="thin" />
                </div>
              )}
              <button
                className={`wish-heart ${isLiked ? "liked" : ""}`}
                aria-label={isLiked ? "찜 해제" : "찜하기"}
                aria-pressed={isLiked}
                disabled={wishBusy}
                onClick={toggleWish}
              >
                <HeartIcon size={20} weight={isLiked ? "fill" : "regular"} />
              </button>
            </div>
            {/* 아직 응모 중일 때만 — 친구를 불러 빨리 채우기 */}
            {product.status === "open" && !soldOut && (
              <InviteFriendCard path={`/eungmo/${product.raffle_product_id}`} productName={product.product_name} />
            )}
          </div>

          <div className="info-panel">
            <div className="status-row">
              <span className="badge raffle">
                <TicketIcon size={12} weight="fill" />{" "}
                {product.status === "completed"
                  ? "추첨 완료"
                  : soldOut
                    ? "추첨 대기"
                    : expired
                      ? "응모 마감"
                      : "응모 진행 중"}
              </span>
              {isOfficialRaffle(product) && <OfficialBadge />}
              {urgent && !soldOut && (
                <span className="badge urgent">
                  <FlameIcon size={12} weight="fill" /> 마감 임박
                </span>
              )}
            </div>

            <div className="product-title">{product.product_name}</div>
            <div className="price-sub">
              응모 마감 후 추첨으로 1명에게 판매됩니다
            </div>

            <div className="divider" />

            {product.description && (
              <ProductDescription text={product.description} part="intro" />
            )}

            <div className="raffle-section">
              <div className="raffle-header">
                <div className="raffle-title">
                  <TicketIcon size={16} weight="fill" /> 응모 현황
                </div>
                {raffleClosed ? (
                  <div className="raffle-countdown">
                    <ClockIcon size={14} weight="bold" />
                    {product.status === "completed"
                      ? "추첨 완료"
                      : product.status === "cancelled"
                        ? "응모 취소"
                        : "응모 마감 · 추첨 대기"}
                  </div>
                ) : (
                  <div
                    className={`raffle-countdown ${urgent ? "urgent-cd" : ""}`}
                  >
                    {urgent ? (
                      <FlameIcon size={14} weight="fill" />
                    ) : (
                      <ClockIcon size={14} weight="bold" />
                    )}
                    {formatRaffleCountdown(remaining)}
                  </div>
                )}
              </div>

              <div className="progress-wrap">
                <div className="progress-label">
                  <span>응모권 판매 현황</span>
                  <span>총 {product.total_slots.toLocaleString()}장</span>
                </div>
                <div className="progress-bar-row">
                  <div className="progress-bar">
                    <div
                      className="progress-fill"
                      style={{ transform: `scaleX(${soldPct / 100})` }}
                    />
                  </div>
                  <span className="progress-pct">{soldPct}%</span>
                </div>
              </div>

              <div
                className="raffle-stats"
                style={{ gridTemplateColumns: "1fr 1fr" }}
              >
                <div className="stat-item">
                  <div className="stat-value">
                    {product.ticket_price.toLocaleString()}
                    <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-secondary)", marginLeft: 3 }}>원</span>
                  </div>
                  <div className="stat-label">응모권 가격</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value">
                    {maxPurchasable.toLocaleString()}장
                  </div>
                  <div className="stat-label">
                    남은 응모권 (총 {product.total_slots.toLocaleString()}장)
                  </div>
                </div>
              </div>
            </div>

            {product.status === "completed" && product.winner_entry_number != null && (
              <div
                style={{
                  marginBottom: 12,
                  fontSize: 13,
                  color: "var(--gold)",
                  fontWeight: 700,
                }}
              >
                <EmojiIcon name="trophy" /> 당첨자:{" "}
                {product.winner_nickname
                  ? `${maskNickname(product.winner_nickname)}님`
                  : `${product.winner_entry_number}번 응모자`}
              </div>
            )}

            {product.drand_round != null && (
              <details style={{ marginBottom: 12, fontSize: 12, color: "var(--text-secondary)" }}>
                <summary style={{ cursor: "pointer" }}>
                  공정성 검증 · drand 라운드 #{product.drand_round}
                </summary>
                <div style={{ marginTop: 6, lineHeight: 1.6, wordBreak: "break-all" }}>
                  {product.drand_randomness ? (
                    <>
                      <div>난수: <code>{product.drand_randomness}</code></div>
                      <div>
                        당첨 칸 = 난수(16진수 정수) mod 전체 응모권 수. 응모 번호 오름차순으로 응모권
                        수만큼 칸을 이어 붙였을 때 그 칸의 주인이 당첨돼요.
                      </div>
                    </>
                  ) : (
                    <div>매진 순간 정해진 라운드예요. 이 라운드의 난수가 나오면 그 값으로 추첨해요.</div>
                  )}
                  <a
                    href={`https://api.drand.sh/52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971/public/${product.drand_round}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ textDecoration: "underline" }}
                  >
                    drand에서 직접 확인하기
                  </a>
                </div>
              </details>
            )}

            <div className="cta-row" id="main-cta">
              <button
                className="btn-raffle"
                onClick={ctaClick}
                disabled={ctaDisabled}
              >
                {drawn ? <LightningIcon size={17} weight="fill" /> : <TicketIcon size={17} weight="fill" />}{" "}
                {ctaLabel}
              </button>
            </div>
            <MobileBuyBar
              watchId="main-cta"
              price={<>{product.ticket_price.toLocaleString()}원 <small>/ 1장</small></>}
              label={<>{drawn ? <LightningIcon size={17} weight="fill" /> : <TicketIcon size={17} weight="fill" />} {ctaLabel}</>}
              onClick={ctaClick}
              disabled={ctaDisabled}
            />

            <RefundNotice kind="raffle" />
          </div>

          {/* 상품정보제공고시 · [랜덤 상품 안내] 같은 접는 칸 — PC는 사진 아래, 모바일은 구매 영역 아래 */}
          {/* 그 아래 "상품 상세보기" — 상세 사진을 펼쳐서 쭉 내려 본다 (components/ProductDetailPhotos.tsx) */}
          {(product.description || (product.gallery_urls?.length ?? 0) > 0) && (
            <div className="product-notices">
              {product.description && <ProductDescription text={product.description} part="notices" />}
              <ProductDetailPhotos photos={product.gallery_urls ?? []} alt={product.product_name} />
            </div>
          )}
        </div>
      </div>

      {/* 응모 모달 — 응모권 카드와 성공 카드가 이 배경 하나를 공유한다.
          결제 처리 중이거나 찢기 연출 중(성공 카드가 뜨기 전)엔 배경 클릭으로 닫히지 않게 막는다.
          (안 막으면 모달이 먼저 사라졌다가 결제 완료 후 성공 카드가 혼자 튀어나옴) */}
      <div
        ref={overlayRef}
        className={`modal-overlay ${modalOpen ? "open" : ""}`}
        onClick={(e) => {
          if (e.target !== e.currentTarget) return;
          if (submitting) return;
          if (tearing && !purchaseResult) return;
          closeTicketFlow();
        }}
      >
        <div className={`modal ticket-modal${tearing ? " tearing" : ""}`}>
          <div className="ticket-modal-top">
            <div className="modal-icon">
              <TicketIcon size={28} weight="fill" color="var(--accent)" />
            </div>
            <div className="modal-title">응모권 선택</div>
            <div className="modal-sub">
              {product.product_name}
              <br />
              응모권 1장당{" "}
              <strong style={{ color: "var(--text)" }}>
                {product.ticket_price.toLocaleString()}원
              </strong>
              이며 추첨일에 당첨자를 발표합니다.
            </div>

            <div className="ticket-count">
              <div className="ticket-split-row">
                <div className="ticket-split-label">
                  <b>쌀 응모권</b>
                  <span>보유 {freeTicketCount.toLocaleString()}장 · 무료</span>
                </div>
                <div className="ticket-selector ticket-selector-sm">
                  <button className="ticket-btn" onClick={() => changeSsal(-1)} disabled={submitting || ssalCount <= 0} aria-label="쌀 응모권 한 장 빼기">−</button>
                  <div className="ticket-num">{ssalCount}</div>
                  <button className="ticket-btn" onClick={() => changeSsal(1)} disabled={submitting || ssalCount >= maxSsal} aria-label="쌀 응모권 한 장 더하기">+</button>
                </div>
              </div>
              <div className="ticket-split-row">
                <div className="ticket-split-label">
                  <b>카드 결제</b>
                  <span>1장 {product.ticket_price.toLocaleString()}원</span>
                </div>
                <div className="ticket-selector ticket-selector-sm">
                  <button className="ticket-btn" onClick={() => changeCard(-1)} disabled={submitting || cardCount <= 0} aria-label="카드 결제 한 장 빼기">−</button>
                  <div className="ticket-num">{cardCount}</div>
                  <button className="ticket-btn" onClick={() => changeCard(1)} disabled={submitting || cardCount >= maxCard} aria-label="카드 결제 한 장 더하기">+</button>
                </div>
              </div>
              <div className="ticket-info">
                <span>최대 {maxPurchasable.toLocaleString()}장까지 응모 가능</span>
              </div>
              <div className="ticket-summary">
                <div>
                  <span>총 응모권</span>
                  <b>{totalCount.toLocaleString()}장</b>
                </div>
                <div>
                  <span>결제 금액</span>
                  <b>{payAmount.toLocaleString()}원</b>
                </div>
              </div>
              {ssalCount > 0 && (
                <div className="ticket-summary-note">쌀 응모권으로 응모한 {ssalCount}장은 낙첨돼도 쌀포인트가 적립되지 않아요.</div>
              )}
            </div>
          </div>

          <div className="ticket-modal-bottom">
            <div className="modal-notice">
              <WarningIcon
                size={13}
                weight="fill"
                style={{ flexShrink: 0, marginTop: "2px" }}
              />
              <span>
                매진 전에는 마이페이지 응모 내역에서 취소할 수 있어요.{" "}
                <b>매진되어 추첨이 시작되면 취소·환불할 수 없어요.</b> 기간 안에
                응모권이 다 팔리지 않으면 결제 금액이 카드로 자동 환불돼요.
                낙첨되면 카드로 산 응모권 1장당 1,000 쌀포인트를 드려요(현금으로 바꿀 수 없어요).
                당첨 상품은 단순 변심으로 반품할 수 없고, 보관함에서 {STORAGE_KEEP_DAYS}일 안에 배송 신청해야 해요(배송비 {SHIPPING_FEE_TEXT} 별도).{" "}
                <a href="/refund#응모" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>
                  취소·환불 정책
                </a>
              </span>
            </div>

            {submitError && (
              <div className="modal-notice" style={{ color: "var(--danger)" }}>
                <WarningIcon
                  size={13}
                  weight="fill"
                  style={{ flexShrink: 0, marginTop: "2px" }}
                />
                <span style={{ whiteSpace: "pre-line" }}>{submitError}</span>
              </div>
            )}

            <div className="modal-btn-row">
              <button
                className="btn-cancel"
                onClick={() => setModalOpen(false)}
                disabled={submitting}
              >
              취소
            </button>
            <button
              className="btn-confirm"
              onClick={submitRaffle}
              disabled={submitting || soldOut || expired || totalCount < 1}
            >
              <TicketIcon size={15} weight="fill" />{" "}
              {submitting
                ? cardCount > 0 ? "결제 중..." : "응모 중..."
                : cardCount > 0 ? `${payAmount.toLocaleString()}원 결제하기` : "쌀 응모권으로 응모하기"}
            </button>
            </div>
          </div>
        </div>

        {/* 구매 완료 — 찢어진 조각이 날아가는 동안 같은 배경 위로 겹쳐서 떠오른다 */}
        {purchaseResult && (
          <div className="success-modal-layer" style={{ top: successTop }}>
          <div className="modal success-modal" role="dialog" aria-modal="true" aria-label="응모 완료">
            <div className="modal-icon celebrate">
              <ConfettiIcon size={28} weight="fill" color="var(--gold)" />
            </div>
            <div className="modal-title">응모가 완료되었습니다!</div>
            <div className="modal-sub">
              내 응모 번호
              <br />
              <strong style={{ color: "var(--text)", fontSize: 20 }}>
                #{purchaseResult.entry_number}
              </strong>
            </div>
            <div className="modal-sub">
              이 상품에 지금까지 총{" "}
              <strong style={{ color: "var(--text)" }}>
                {purchaseResult.total_ticket_count}장
              </strong>{" "}
              응모하셨습니다.
            </div>
            {partialNote && (
              <div className="modal-notice" style={{ textAlign: "left" }}>
                <WarningIcon size={13} weight="fill" style={{ flexShrink: 0, marginTop: "2px" }} />
                <span>{partialNote}</span>
              </div>
            )}
            <div className="modal-btn-row">
              <button
                className="btn-confirm"
                style={{ width: "100%" }}
                onClick={closeTicketFlow}
              >
                확인
              </button>
            </div>
          </div>
          </div>
        )}
      </div>


      {drawOpen && drawn && <RaffleDrawReplay product={product} onClose={() => setDrawOpen(false)} />}
    </div>
  );
}
