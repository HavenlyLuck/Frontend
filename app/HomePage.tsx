"use client";

import { useState, useEffect } from "react";
import { HERO_PINNED_RAFFLE_IDS } from "@/lib/features";
import { isSoldOut } from "@/lib/storeStock";
import Link from "next/link";
import {
  GiftIcon,
  LightningIcon,
  StorefrontIcon,
  TicketIcon,
} from "@phosphor-icons/react";
import { getStoreProducts, type RaffleProductResponse, type StoreProductResponse } from "@/lib/api";
import CardImage from "@/components/CardImage";
import StoreProductCard from "@/components/StoreProductCard";
import KujiCard from "@/components/KujiCard";
import HomeHero, { WinnerTicker } from "@/components/HomeHero";
import { fetchKujiList, type KujiListItem } from "@/lib/kujiList";
import { formatRaffleCountdown, getListedRaffles, isDrawnRaffle, isListedRaffleVisible, isOfficialRaffle, isSoldOutRaffle, rafflePercent } from "@/lib/raffle";
import OfficialBadge from "@/components/OfficialBadge";
import RaffleWeeklyBadge from "@/components/RaffleWeeklyBadge";
import EmojiIcon from '@/components/EmojiIcon'

// 마감임박 섹션과 히어로 캐러셀은 아직 "준비중" 상태로 표시 (응모상품 섹션만 백엔드 연동됨)


function RaffleHomeCard({ rp, remainingSeconds }: { rp: RaffleProductResponse; remainingSeconds: number }) {
  const soldPct = rafflePercent(rp);
  const soldOut = isSoldOutRaffle(rp);
  const content = (
    <>
      <div className="card-img">
        {rp.image_url && <CardImage src={rp.image_url} alt={rp.product_name} />}
        {isOfficialRaffle(rp) && <OfficialBadge variant="overlay" />}
        {soldOut
          ? <div className="card-soldout-stamp"><span>SOLD OUT</span></div>
          : <div className="card-time-badge"><EmojiIcon name="timer" /> {formatRaffleCountdown(remainingSeconds)}</div>}
        {isDrawnRaffle(rp) && <div className="card-draw-hint"><LightningIcon size={15} weight="fill" /> 추첨 결과 확인하기</div>}
      </div>
      <div className="card-body">
        <div className="card-raffle-badge"><TicketIcon size={11} weight="fill" /> {rp.status === "completed" ? "추첨 완료" : soldOut ? "추첨 대기" : "응모 진행 중"}</div>
        <div className="card-title">{rp.product_name}</div>
        <div className="card-price"><span className="nowrap">{rp.ticket_price.toLocaleString()}원</span> <span className="card-price-unit">/ 장당</span></div>
        <div className="card-progress-row">
          <div className="card-progress-bar">
            <div className="card-progress-fill" style={{ width: `${soldPct}%` }} />
          </div>
          <span className="card-progress-pct">{soldPct}%</span>
        </div>
        <div className="card-progress-label">
          <span><span className="cnt">{rp.sold_slots.toLocaleString()}장</span> 판매</span>
          <span>총 {rp.total_slots.toLocaleString()}장</span>
        </div>
      </div>
    </>
  );
  // 매진돼도 무슨 상품이었는지 볼 수 있게 상세로는 들어간다 (상세에서 응모 버튼만 막힘)
  return (
    <Link className={`product-card-home${soldOut ? " is-soldout" : ""}`} href={`/eungmo/${rp.raffle_product_id}`}>{content}</Link>
  );
}

function pickRandom<T>(pool: T[], n: number): T[] {
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, n);
}

export default function HomePage() {
  // 홈 쿠지 — 최대 4개
  const [kujiItems, setKujiItems] = useState<KujiListItem[]>([]);
  const [shopProducts, setShopProducts] = useState<StoreProductResponse[]>([]);
  const [shopLoaded, setShopLoaded] = useState(false);

  useEffect(() => {
    // 홈에는 판매 중인 쿠지만
    fetchKujiList()
      .then((list) => setKujiItems(pickRandom(list.filter((k) => !k.soldOut), 4)))
      .catch(() => {});
    // 상점: 백엔드에 등록된 실제 상품 중 재고 있는 것 우선으로 4개
    getStoreProducts()
      .then((list) => {
        const inStock = pickRandom(list.filter((p) => !isSoldOut(p)), 4);
        const soldOut = list.filter((p) => isSoldOut(p));
        setShopProducts([...inStock, ...soldOut].slice(0, 4));
      })
      .catch(() => {})
      .finally(() => setShopLoaded(true));
  }, []);

  const [raffleProducts, setRaffleProducts] = useState<RaffleProductResponse[]>([]);
  const [raffleFetchedAt, setRaffleFetchedAt] = useState(0);
  const [raffleLoaded, setRaffleLoaded] = useState(false);
  const [nowTick, setNowTick] = useState(0);

  useEffect(() => {
    getListedRaffles()
      .then((list) => {
        setRaffleProducts(list);
        setRaffleFetchedAt(Date.now());
        setNowTick(Date.now());
      })
      .catch(() => {})
      .finally(() => setRaffleLoaded(true));
  }, []);

  useEffect(() => {
    if (raffleProducts.length === 0) return;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [raffleProducts.length]);

  const elapsedSeconds = raffleFetchedAt ? Math.floor((nowTick - raffleFetchedAt) / 1000) : 0;
  const visibleRaffleItems = raffleProducts
    .map((rp) => ({ rp, remainingSeconds: Math.max(0, rp.remaining_seconds - elapsedSeconds) }))
    .filter((item) => isListedRaffleVisible(item.rp, item.remainingSeconds, nowTick || Date.now()));
  const openRaffleItems = visibleRaffleItems.slice(0, 4);

  // 히어로에 크게 보여줄 응모 — 우선으로 띄우기로 한 상품(HERO_PINNED_RAFFLE_IDS)이 판매 중이면 그것,
  // 아니면 아직 살 수 있는 것 중 가장 많이 팔린(추첨이 가까운) 상품
  const buyable = visibleRaffleItems.filter((item) => !isSoldOutRaffle(item.rp));
  const pinned = HERO_PINNED_RAFFLE_IDS
    .map((id) => buyable.find((item) => item.rp.raffle_product_id === id))
    .find(Boolean);
  const featuredItem = pinned ?? buyable
    .sort((a, b) => b.rp.sold_slots / b.rp.total_slots - a.rp.sold_slots / a.rp.total_slots)[0];
  const featured = featuredItem
    ? { rp: featuredItem.rp, countdown: formatRaffleCountdown(featuredItem.remainingSeconds) }
    : null;

  return (
    <div>
      <HomeHero featured={featured} loaded={raffleLoaded} />
      <WinnerTicker />

      <div className="home-container">
        {/* 응모상품 */}
        <div className="section-header">
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <div className="section-title"><TicketIcon size={18} weight="fill" color="var(--accent)" /> 응모상품</div>
            <RaffleWeeklyBadge />
          </div>
          {/* 휴대폰에서 안내 배지가 아랫줄로 내려가도 전체보기는 제목 줄에 맞춘다 */}
          <Link className="see-all" href="/eungmo" style={{ alignSelf: "flex-start", marginTop: -4 }}>전체보기 →</Link>
        </div>

        {openRaffleItems.length === 0 ? (
          <div className="soon-strip">
            <span className="soon-dot" />
            지금 열린 응모가 없어요. 새 응모가 열리면 여기에 표시돼요.
          </div>
        ) : (
          <div className="product-grid-home">
            {openRaffleItems.map(({ rp, remainingSeconds }) => (
              <RaffleHomeCard key={rp.raffle_product_id} rp={rp} remainingSeconds={remainingSeconds} />
            ))}
          </div>
        )}

        {/* 쿠지상품 */}
        <div className="section-header">
          <div className="section-title"><GiftIcon size={18} weight="fill" color="var(--accent)" /> 쿠지상품</div>
          <Link className="see-all" href="/kuji">전체보기 →</Link>
        </div>

        {kujiItems.length === 0 ? (
          <div className="soon-strip">
            <span className="soon-dot" />
            지금 열린 쿠지가 없어요. 새 쿠지가 열리면 여기에 표시돼요.
          </div>
        ) : (
          <div className="product-grid-home">
            {kujiItems.map(item => (
              <KujiCard key={item.href} item={item} />
            ))}
          </div>
        )}

        {/* 상점 */}
        <div className="section-header">
          <div className="section-title"><StorefrontIcon size={18} weight="fill" color="var(--accent)" /> 상점</div>
          <Link className="see-all" href="/shop">전체보기 →</Link>
        </div>

        {shopLoaded && shopProducts.length === 0 ? (
          <div className="coming-soon-box" style={{ marginBottom: 56 }}>
            <div className="desc">상점 상품을 준비하고 있어요.</div>
          </div>
        ) : (
          <div className="product-grid-home">
            {shopProducts.map((p) => (
              <StoreProductCard key={p.store_product_id} product={p} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
