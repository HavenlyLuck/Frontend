"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ApiError,
  getStoreProduct,
  getStoreProducts,
  purchaseStoreProduct,
  type StoreFundingStatus,
  type StoreProductResponse,
} from "@/lib/api";
import { notifyStorageUpdated } from "@/lib/storage";
import { notifyPointsUpdated, useMyPoints } from "@/hooks/useMyPoints";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import { trackViewContent } from "@/lib/metaPixel";
import { payWithCard, paymentFailureMessage, PaymentWindowError } from "@/lib/payment";
import { addToWishlist, getMyWishlist, removeFromWishlist } from "@/lib/wishlist";
import { getValidSession, isLoggedIn, loginPath, promptSignup } from "@/lib/auth";
import StoreProductCard, {
  STORE_LABEL,
  PayTypeIcon,
  formatStorePrice,
} from "@/components/StoreProductCard";
import RefundNotice from "@/components/RefundNotice";
import StoreFundingCard from "@/components/StoreFundingCard";
import MobileBuyBar from "@/components/MobileBuyBar";
import ProductDescription from "@/components/ProductDescription";
import { SHIPPING_NOTICE } from "@/lib/shipping";
import { isRegular, isSoldOut, maxOrderQty } from "@/lib/storeStock";
import { cloudinarySized } from "@/lib/image";
import ProductGallery, { GalleryButton } from "@/components/ProductGallery";
import { productPhotos } from "@/lib/productGallery";
import { ConfettiIcon, HeartIcon, WarningIcon } from "@phosphor-icons/react";

// 일반 상점 구매 때 쌀포인트로 할인받을 수 있는 최대 비율 — 서버(STORE_POINT_DISCOUNT_RATE_PERCENT)와 같아야 한다
const POINT_DISCOUNT_PERCENT = 20;

// 상점 상품 상세 — 관련 상품 섹션 때문에 목록을 받아 id로 찾는다.
export default function ShopProductPage({
  params,
}: {
  params: { id: string };
}) {
  const productId = Number(params.id);
  const router = useRouter();
  const [products, setProducts] = useState<StoreProductResponse[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // 품절 상품도 상세는 보여 준다 (관련 상품에서는 품절을 뺀다)
    getStoreProducts(undefined, true)
      .then((list) => {
        if (!cancelled) setProducts(list);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 결제 상점 상품의 응모 전환 모금 현황 — 다른 사람이 응모권을 사면 올라가므로 주기적으로 다시 불러온다
  const [funding, setFunding] = useState<StoreFundingStatus | null>(null);
  // 쌀 응모권 상품 — 계정당 한 주에 살 수 있는 장수와 이번 주에 이미 산 장수
  const [weekly, setWeekly] = useState<{ limit: number; bought: number } | null>(null);
  const loadDetail = () =>
    getValidSession()
      .then((session) => getStoreProduct(productId, session?.token))
      .then((detail) => {
        setFunding(detail.funding ?? null);
        setWeekly(detail.weekly_limit ? { limit: detail.weekly_limit, bought: detail.bought_this_week ?? 0 } : null);
        setProducts(
          (prev) =>
            prev?.map((p) =>
              p.store_product_id === productId ? { ...p, stock: detail.stock } : p,
            ) ?? prev,
        );
      })
      .catch(() => {});
  useEffect(() => {
    loadDetail();
    const timer = setInterval(loadDetail, 30_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [productId]);

  const product = products?.find((p) => p.store_product_id === productId);
  // 메타 픽셀 — 상품을 처음 불러왔을 때 한 번 (쌀포인트 상점은 돈 거래가 아니라 뺀다)
  const viewed = product && product.pay_type === "cash" ? product : null;
  useEffect(() => {
    if (viewed) trackViewContent("store", viewed.store_product_id, viewed.product_name, viewed.price);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewed?.store_product_id]);
  // 찜 상태 — 로그인했을 때만 서버에서 불러온다 (일반 상점 상품만 찜할 수 있다)
  const [isLiked, setIsLiked] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);   // 사진 더 보기 — 열려 있으면 보고 있는 사진 번호
  const [wishBusy, setWishBusy] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getValidSession()
      .then((session) => (session ? getMyWishlist(session.token) : []))
      .then((list) => {
        if (!cancelled) setIsLiked(list.some((i) => i.store_product_id === productId));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [productId]);
  const [qty, setQty] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  // 구매 팝업 안에서 보여줄 결과 — 실패 문구, 또는 완료 카드(산 개수·금액)
  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [purchaseDone, setPurchaseDone] = useState<{ quantity: number; amount: number; pointUsed: number; tickets: number } | null>(null);
  // 일반 상점: 쌀포인트 할인 (구매 금액의 20%까지, 1P = 1원)
  const [pointUse, setPointUse] = useState(0);
  const { ssalPoint } = useMyPoints();
  useBodyScrollLock(modalOpen);
  if (failed || (products && !product)) {
    return (
      <div className="container">
        <div className="coming-soon-box large" style={{ marginTop: 40 }}>
          <div className="title">
            {failed ? "상품을 불러오지 못했어요" : "찾을 수 없는 상품이에요"}
          </div>
          <div className="desc">
            {failed
              ? "잠시 후 다시 시도해주세요."
              : "판매가 끝났거나 삭제된 상품일 수 있어요."}
          </div>
          <Link
            href="/shop"
            className="hero-cta"
            style={{ marginTop: 20, display: "inline-block" }}
          >
            상점으로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  if (!product)
    return <div className="container" style={{ minHeight: "60vh" }} />;

  const label = STORE_LABEL[product.pay_type];
  const isCash = product.pay_type === "cash";
  const soldOut = isSoldOut(product);
  // 일반 상품 — 개수 없이 계속 판다. 남은 개수도 보여주지 않는다 (lib/storeStock.ts)
  const regular = isRegular(product);
  // 쌀 응모권: 이번 주에 더 살 수 있는 장수 — 다 샀으면 구매 버튼을 막는다
  const weeklyLeft = weekly ? Math.max(weekly.limit - weekly.bought, 0) : null;
  const maxQty = weeklyLeft === null ? maxOrderQty(product) : Math.min(maxOrderQty(product), weeklyLeft);
  const weeklyDone = weeklyLeft === 0;
  const blocked = soldOut || weeklyDone;
  const related = (products ?? [])
    .filter(
      (p) =>
        p.store_product_id !== product.store_product_id &&
        p.pay_type === product.pay_type &&
        !isSoldOut(p),
    )
    .slice(0, 4);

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
      if (next) await addToWishlist(session.token, productId);
      else await removeFromWishlist(session.token, productId);
    } catch {
      setIsLiked(!next);
    } finally {
      setWishBusy(false);
    }
  };

  const total = product.price * qty;
  // 쓸 수 있는 쌀포인트 — 구매 금액의 20%와 보유 쌀포인트 중 작은 쪽. 수량을 줄이면 입력값도 같이 줄어든다
  const pointLimit = isCash ? Math.min(Math.floor((total * POINT_DISCOUNT_PERCENT) / 100), ssalPoint) : 0;
  const pointApplied = Math.min(pointUse, pointLimit);
  const payAmount = total - pointApplied;

  const changeQty = (delta: number) =>
    setQty((prev) => Math.min(Math.max(maxQty, 1), Math.max(1, prev + delta)));

  const confirmPurchase = async () => {
    if (purchasing) return;
    const session = await getValidSession();
    if (!session) {
      router.replace(loginPath());
      return;
    }
    setPurchasing(true);
    setPurchaseError(null);
    try {
      // 일반 상점은 카드 결제 후 서버가 지급, 쌀포인트 상점은 쌀포인트 차감
      let res;
      if (isCash) {
        const paid = await payWithCard(session.token, {
          order_type: "store_purchase",
          target_id: product.store_product_id,
          quantity: qty,
          ...(pointApplied > 0 ? { point_use: pointApplied } : {}),
        });
        if (paid.status !== "paid" || !paid.store_purchase) {
          setPurchaseError(paid.status === "conflict" ? "구매할 수 없습니다." : paymentFailureMessage(paid));
          return;
        }
        res = paid.store_purchase;
      } else {
        res = await purchaseStoreProduct(session.token, product.store_product_id, qty);
      }
      setProducts(
        (prev) =>
          prev?.map((p) =>
            p.store_product_id === product.store_product_id
              ? { ...p, stock: res.remaining_stock }
              : p,
          ) ?? prev,
      );
      const pointUsed = res.point_used ?? 0;
      setPurchaseDone({ quantity: res.quantity, amount: res.amount_spent - pointUsed, pointUsed, tickets: res.free_tickets ?? 0 });
      // 재고가 바뀌면 응모 전환 가능 여부도 바뀐다
      loadDetail();
      setQty(1);
      setPointUse(0);
      notifyPointsUpdated();
      notifyStorageUpdated();
    } catch (err) {
      setPurchaseError(
        err instanceof ApiError || err instanceof PaymentWindowError
          ? err.message
          : "구매 처리 중 오류가 발생했습니다.",
      );
    } finally {
      setPurchasing(false);
    }
  };

  const openPurchaseModal = () => {
    // 구경은 누구나 — 사려고 할 때만 가입을 권한다
    if (!isLoggedIn()) {
      promptSignup();
      return;
    }
    setPurchaseError(null);
    setPurchaseDone(null);
    setPointUse(0);
    setQty((prev) => Math.min(prev, Math.max(maxQty, 1)));
    setModalOpen(true);
  };
  const closePurchaseModal = () => {
    if (purchasing) return;
    setModalOpen(false);
  };

  const photos = productPhotos(product);

  return (
    <div>
      <div className="container">
        <div className="breadcrumb">
          <span>
            <Link href="/">홈</Link>
          </span>
          <span>
            <Link href="/shop">상점</Link>
          </span>
          <span>{label} 상점</span>
        </div>

        <div className="product-layout">
          <div className="image-area">
            <div className="main-image">
              {product.image_url ? (
                <img
                  src={cloudinarySized(product.image_url, 1080)}
                  alt={product.product_name}
                  className="main-image-zoomable"
                  onClick={() => setGalleryIndex(0)}
                />
              ) : (
                <div className="image-placeholder">
                  <PayTypeIcon type={product.pay_type} size={64} />
                </div>
              )}
              {isCash && (
                <button
                  className={`wish-heart ${isLiked ? "liked" : ""}`}
                  aria-label={isLiked ? "찜 해제" : "찜하기"}
                  aria-pressed={isLiked}
                  disabled={wishBusy}
                  onClick={toggleWish}
                >
                  <HeartIcon size={20} weight={isLiked ? "fill" : "regular"} />
                </button>
              )}
              <GalleryButton count={photos.length} onClick={() => setGalleryIndex(0)} />
            </div>
          </div>

          <div className="info-panel">
            <div className="status-row">
              <span
                className="badge on-sale"
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <PayTypeIcon type={product.pay_type} size={12} /> {label}{" "}
                상점
              </span>
              {soldOut && (
                <span
                  className="badge"
                  style={{
                    background: "var(--bg-subtle)",
                    color: "var(--text-tertiary)",
                    border: "1px solid var(--border)",
                  }}
                >
                  품절
                </span>
              )}
            </div>

            <div className="product-title">{product.product_name}</div>
            <div className="price">
              {formatStorePrice(product.pay_type, product.price, product.category)}
            </div>
            {/* 한정 상품만 — 품절이거나 마지막 1개일 때 알린다 (일반 상품은 개수를 보여주지 않는다) */}
            {!regular && (soldOut || product.stock === 1) && (
              <div className="price-sub">
                {soldOut ? "현재 품절된 상품입니다" : "재고 1개 남음"}
              </div>
            )}

            {product.description && (
              <>
                <div className="divider" />
                <ProductDescription text={product.description} part="intro" />
              </>
            )}

            <div style={{ marginTop: 24 }}>
              <div
                style={{
                  fontSize: 13,
                  fontWeight: 600,
                  color: "var(--text)",
                  marginBottom: 10,
                }}
              >
                구매 수량
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 16,
                    border: "1px solid var(--border-strong)",
                    borderRadius: 10,
                    padding: "4px 10px",
                  }}
                >
                  <button
                    onClick={() => changeQty(-1)}
                    disabled={blocked}
                    aria-label="수량 줄이기"
                    style={{
                      width: 36,
                      height: 36,
                      border: "none",
                      background: "none",
                      fontSize: 18,
                      cursor: blocked ? "default" : "pointer",
                      color: "var(--text-secondary)",
                    }}
                  >
                    −
                  </button>
                  <span
                    style={{
                      fontSize: 15,
                      fontWeight: 700,
                      minWidth: 20,
                      textAlign: "center",
                      color: "var(--text)",
                    }}
                  >
                    {qty}
                  </span>
                  <button
                    onClick={() => changeQty(1)}
                    disabled={blocked}
                    aria-label="수량 늘리기"
                    style={{
                      width: 36,
                      height: 36,
                      border: "none",
                      background: "none",
                      fontSize: 18,
                      cursor: blocked ? "default" : "pointer",
                      color: "var(--text-secondary)",
                    }}
                  >
                    +
                  </button>
                </div>
                <span style={{ fontSize: 13, color: "var(--text-tertiary)" }}>
                  {weekly
                    ? `계정당 한 주에 ${weekly.limit}장까지 · 이번 주 ${weeklyLeft}장 남음`
                    : regular ? `한 번에 최대 ${maxQty}개` : `최대 ${product.stock}개까지 구매 가능`}
                </span>
              </div>
              <div
                style={{ marginTop: 12, fontSize: 14, color: "var(--text)" }}
              >
                총 결제 금액{" "}
                <strong>
                  {formatStorePrice(product.pay_type, product.price * qty, product.category)}
                </strong>
              </div>
            </div>

            <div className="cta-row" id="main-cta" style={{ marginTop: 24 }}>
              <button
                className="btn-raffle"
                disabled={blocked}
                onClick={openPurchaseModal}
              >
                {soldOut ? "품절" : weeklyDone ? "이번 주 구매 완료" : "구매하기"}
              </button>
            </div>
            <MobileBuyBar
              watchId="main-cta"
              price={formatStorePrice(product.pay_type, product.price, product.category)}
              label={soldOut ? "품절" : weeklyDone ? "이번 주 구매 완료" : "구매하기"}
              onClick={openPurchaseModal}
              disabled={blocked}
            />

            {isCash && funding && (
              <StoreFundingCard product={product} funding={funding} onChanged={loadDetail} />
            )}

            <RefundNotice kind={isCash ? "shop-cash" : "shop-point"} />
          </div>

          {/* 상품정보제공고시 · [랜덤 상품 안내] 같은 접는 칸 — PC는 사진 아래, 모바일은 구매 영역 아래 */}
          {product.description && (
            <div className="product-notices">
              <ProductDescription text={product.description} part="notices" />
            </div>
          )}
        </div>

        {related.length > 0 && (
          <div className="more-section">
            <div className="section-header">
              <div className="section-title">함께 보면 좋은 상품</div>
            </div>
            <div className="product-grid-home">
              {related.map((p) => (
                <StoreProductCard key={p.store_product_id} product={p} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 구매 팝업 — 확인 → (결제) → 완료 카드까지 같은 배경 위에서 이어진다. 결제 중에는 닫히지 않는다 */}
      <div
        className={`modal-overlay ${modalOpen ? "open" : ""}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) closePurchaseModal();
        }}
      >
        {purchaseDone ? (
          <div className="modal success-modal" role="dialog" aria-modal="true" aria-label="구매 완료" style={{ margin: "0 16px" }}>
            <div className="modal-icon celebrate">
              <ConfettiIcon size={28} weight="fill" color="var(--gold)" />
            </div>
            <div className="modal-title">구매가 완료되었습니다!</div>
            <div className="modal-sub">
              {product.product_name} · {purchaseDone.quantity}개
              <br />
              <strong style={{ color: "var(--text)" }}>
                {formatStorePrice(product.pay_type, purchaseDone.amount, product.category)}
              </strong>
              {isCash ? " 결제 완료" : " 차감"}
              {purchaseDone.pointUsed > 0 && ` (쌀포인트 ${purchaseDone.pointUsed.toLocaleString()}P 할인)`}
              <br />
              {purchaseDone.tickets > 0
                ? `쌀 응모권 ${purchaseDone.tickets}장이 들어왔어요. 응모할 때 결제 대신 쓸 수 있어요.`
                : "구매한 상품은 보관함에서 확인할 수 있어요."}
            </div>
            <div className="modal-btn-row">
              {/* 구매한 상품의 상점(일반 / 쌀포인트) 목록으로 돌아간다 */}
              <button className="btn-cancel" onClick={() => router.push(isCash ? "/shop" : "/shop?tab=ssal")}>
                계속 둘러보기
              </button>
              <button className="btn-confirm" onClick={() => router.push("/mypage/storage")}>
                보관함으로 가기
              </button>
            </div>
          </div>
        ) : (
          <div className="modal" role="dialog" aria-modal="true" aria-label="구매 확인" style={{ margin: "0 16px" }}>
            <div className="modal-icon">
              <span style={{ display: "flex", color: "var(--accent)" }}>
                <PayTypeIcon type={product.pay_type} size={28} />
              </span>
            </div>
            <div className="modal-title">구매 확인</div>
            <div className="modal-sub">
              {product.product_name}
              <br />
              {isCash ? "카드로 결제합니다." : "쌀포인트가 차감됩니다."}
            </div>

            <div className="ticket-count">
              <div className="ticket-label">구매 수량</div>
              <div className="ticket-selector">
                <button className="ticket-btn" onClick={() => changeQty(-1)} disabled={purchasing || qty <= 1} aria-label="수량 줄이기">
                  −
                </button>
                <div className="ticket-num">{qty}</div>
                <button className="ticket-btn" onClick={() => changeQty(1)} disabled={purchasing || qty >= maxQty} aria-label="수량 늘리기">
                  +
                </button>
              </div>
              <div className="ticket-info">
                <span>{weekly ? `이번 주 ${weeklyLeft}장 더 살 수 있어요` : regular ? "" : `남은 수량 ${product.stock.toLocaleString()}개`}</span>
                <span className="total">
                  총 {formatStorePrice(product.pay_type, total, product.category)}
                </span>
              </div>

              {isCash && (
                <div className="point-discount">
                  <div className="point-discount-head">
                    <span className="ticket-label" style={{ margin: 0 }}>쌀포인트 할인</span>
                    <span>
                      보유 {ssalPoint.toLocaleString()}P · 최대 {POINT_DISCOUNT_PERCENT}%
                    </span>
                  </div>
                  <div className="point-discount-row">
                    <div className="point-discount-input">
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="사용할 쌀포인트"
                        value={pointApplied ? pointApplied.toLocaleString() : ""}
                        placeholder="0"
                        disabled={purchasing || pointLimit === 0}
                        onChange={(e) => {
                          const n = Number(e.target.value.replace(/[^0-9]/g, "")) || 0;
                          setPointUse(Math.min(n, pointLimit));
                        }}
                      />
                      <span>P</span>
                    </div>
                    <button
                      type="button"
                      className="point-discount-max"
                      disabled={purchasing || pointLimit === 0}
                      onClick={() => setPointUse(pointApplied === pointLimit ? 0 : pointLimit)}
                    >
                      {pointApplied > 0 && pointApplied === pointLimit ? "사용 안 함" : "최대 사용"}
                    </button>
                  </div>
                  {pointApplied > 0 ? (
                    <div className="point-discount-summary">
                      <div><span>쌀포인트 할인</span><span className="minus">−{pointApplied.toLocaleString()}원</span></div>
                      <div className="final"><span>최종 결제 금액</span><span>{payAmount.toLocaleString()}원</span></div>
                    </div>
                  ) : (
                    <div className="point-discount-hint">
                      {pointLimit > 0
                        ? `이번 구매에 ${pointLimit.toLocaleString()}P까지 쓸 수 있어요 (1P = 1원)`
                        : "쓸 수 있는 쌀포인트가 없어요"}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="modal-notice">
              <WarningIcon size={13} weight="fill" style={{ flexShrink: 0, marginTop: "2px" }} />
              <span>
                {isCash
                  ? "배송 전에는 마이페이지 보관함에서 바로 취소할 수 있어요. 받은 날부터 7일 안에는 반품을 요청할 수 있지만, 상자나 포장을 개봉해 상품 가치가 떨어지면 반품이 어려워요."
                  : "쌀포인트로 교환한 상품은 교환 후 취소할 수 없어요. 받은 상품이 파손·불량이면 교환해 드려요."}{" "}
                <a href="/refund#상점" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>
                  취소·환불 정책
                </a>
                <br />
                {SHIPPING_NOTICE}
              </span>
            </div>

            {purchaseError && (
              <div className="modal-notice" role="alert">
                <WarningIcon size={13} weight="fill" style={{ flexShrink: 0, marginTop: "2px" }} />
                <span style={{ whiteSpace: "pre-line" }}>{purchaseError}</span>
              </div>
            )}

            <div className="modal-btn-row">
              <button className="btn-cancel" onClick={closePurchaseModal} disabled={purchasing}>
                취소
              </button>
              <button className="btn-confirm" onClick={confirmPurchase} disabled={purchasing}>
                <PayTypeIcon type={product.pay_type} size={15} />{" "}
                {purchasing ? "처리 중..." : isCash ? `${payAmount.toLocaleString()}원 결제하기` : "구매하기"}
              </button>
            </div>
          </div>
        )}
      </div>

      {galleryIndex !== null && (
        <ProductGallery photos={photos} alt={product.product_name} startIndex={galleryIndex} onClose={() => setGalleryIndex(null)} />
      )}
    </div>
  );
}
