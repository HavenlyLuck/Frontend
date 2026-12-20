"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CrownIcon, FishSimpleIcon, LightningIcon, SparkleIcon, TreeEvergreenIcon, TrophyIcon } from "@phosphor-icons/react";
import PixelAvatar from "@/components/PixelAvatar";
import { getCurrentContest, type ContestSeason } from "@/lib/avatarContest";
import { FUN_RANK, getIdeaContest, type IdeaContestCurrent } from "@/lib/ideaContest";

// 공모전 상품 한 줄 — 응모권이면 장수, 아니면 상품 이름
const prizeText = (p: IdeaContestCurrent["prizes"][number]) =>
  !p.kind || p.kind === "ticket" ? `쌀 응모권 ${p.ssal_ticket}장` : p.name ?? "상품";
import { AVATAR_CONTEST_OPEN, FISHING_NEW, FISHING_OPEN, IDEA_CONTEST_KEYWORD, IDEA_CONTEST_OPEN, IDEA_CONTEST_RENEWED, LIGHTNING_OPEN } from "@/lib/features";
import { getFishingConfig, type FishingConfig } from "@/lib/fishing";

// 아바타로 즐기는 컨텐츠 모음 — 앞으로 생길 컨텐츠도 여기에 카드로 추가한다
export default function ContentsPage() {
  const [contest, setContest] = useState<ContestSeason | null>(null);
  const [idea, setIdea] = useState<IdeaContestCurrent | null>(null);
  const [fishing, setFishing] = useState<FishingConfig | null>(null);

  useEffect(() => {
    if (IDEA_CONTEST_OPEN)
      getIdeaContest()
        .then(setIdea)
        .catch(() => {});
    if (FISHING_OPEN)
      getFishingConfig()
        .then(setFishing)
        .catch(() => {});
    if (AVATAR_CONTEST_OPEN)
      getCurrentContest()
        .then(setContest)
        .catch(() => {});
  }, []);

  const funPrize = idea?.prizes.find(p => p.rank === FUN_RANK) ?? null;
  const leader = contest
    ? [...contest.entries].sort((a, b) => b.votes - a.votes)[0]
    : null;

  return (
    <div className="home-container" style={{ maxWidth: 960 }}>
      <div className="section-title" style={{ marginBottom: 20 }}>
        <SparkleIcon size={18} weight="fill" color="var(--accent)" /> 컨텐츠
      </div>

      <div className="contents-grid">
        {FISHING_OPEN ? (
          <Link href="/contents/fishing" className="contents-card is-live is-cloudsea">
            <div className="contents-card-art">
              <span className="cloudsea-drift" aria-hidden="true" />
              {/* 운룡 스프라이트 첫 프레임 (86×102 × 6장, 정수 1배 — public/fishing/manifest.json) */}
              <span
                aria-hidden="true"
                style={{
                  width: 86, height: 102, display: "inline-block", imageRendering: "pixelated",
                  backgroundImage: "url(/fishing/SS.png)", backgroundSize: "516px 102px", backgroundRepeat: "no-repeat",
                }}
              />
            </div>
            <div className="contents-card-body">
              <div className="contents-badges">
                <span className={`contents-badge${fishing?.open === false ? "" : " is-live"}`}>
                  {fishing?.open === false ? "상품 준비 중" : "상시 진행"}
                </span>
                {FISHING_NEW && <span className="contents-badge is-new">NEW</span>}
              </div>
              <div className="contents-card-title">구름 낚시</div>
              <div className="contents-card-desc">
                폭풍 구름 바다에 낚싯대를 던져, 다양한 상품들을 낚아보세요!
              </div>
              {fishing?.ss_remaining != null && fishing.ss_remaining > 0 && (
                <div className="contents-card-meta">운룡이 아직 구름 속에 있어요</div>
              )}
            </div>
          </Link>
        ) : (
          <div className="contents-card is-soon" aria-disabled="true">
            <div className="contents-card-art">
              <FishSimpleIcon size={56} weight="fill" color="var(--gold)" />
            </div>
            <div className="contents-card-body">
              <span className="contents-badge">준비 중</span>
              <div className="contents-card-title">구름 낚시</div>
              <div className="contents-card-desc">
                폭풍 구름 바다에서 구름 물고기를 낚는 컨텐츠를 준비하고 있어요.
              </div>
            </div>
          </div>
        )}

        {LIGHTNING_OPEN ? (
          <Link href="/contents/lightning" className="contents-card is-live is-storm">
            <div className="contents-card-art">
              <span className="storm-rain" aria-hidden="true" />
              <LightningIcon size={64} weight="fill" color="var(--gold)" />
            </div>
            <div className="contents-card-body">
              <span className="contents-badge is-live">상시 진행</span>
              <div className="contents-card-title">번개 피하기</div>
              <div className="contents-card-desc">
                번개를 피해서 상품을 획득해 보세요!
              </div>
              <div className="contents-card-meta">확률은 50%</div>
            </div>
          </Link>
        ) : (
          <div className="contents-card is-soon" aria-disabled="true">
            <div className="contents-card-art">
              <LightningIcon size={64} weight="fill" color="var(--gold)" />
            </div>
            <div className="contents-card-body">
              <span className="contents-badge">COMING SOON</span>
              <div className="contents-card-title">번개 피하기</div>
            </div>
          </div>
        )}

        {IDEA_CONTEST_OPEN ? (
          <Link
            href="/contents/idea-contest"
            className={`contents-card is-live${IDEA_CONTEST_KEYWORD?.theme === "christmas" ? " is-xmas" : ""}`}
          >
            <div className="contents-card-art">
              {IDEA_CONTEST_KEYWORD?.theme === "christmas" && <span className="xmas-snow" aria-hidden="true" />}
              {/* 검은 바탕 그림이라 screen으로 겹쳐 바탕을 지운다 */}
              <img
                src="/images/idea-contest.png"
                alt=""
                width={150}
                height={150}
                style={{ mixBlendMode: "screen", borderRadius: 0 }}
              />
            </div>
            <div className="contents-card-body">
              <div className="contents-badges">
                <span className="contents-badge is-live">매주 진행</span>
                {IDEA_CONTEST_RENEWED && <span className="contents-badge is-new">RENEWAL</span>}
              </div>
              <div className="contents-card-title">
                천운 아바타 아이디어 공모전
              </div>
              {IDEA_CONTEST_KEYWORD && (
                <div className="idea-keyword-chip">
                  {IDEA_CONTEST_KEYWORD.theme === "christmas" && <TreeEvergreenIcon size={14} weight="fill" />}
                  이번 주 키워드 <b>{IDEA_CONTEST_KEYWORD.word}</b>
                </div>
              )}
              <div className="contents-card-desc">
                여러분들의 아이디어를 실제로 구현해드립니다!
                <br />
                매주 3명을 뽑아{" "}
                {idea?.prizes.length
                  ? idea.prizes.filter(p => p.rank !== FUN_RANK).map(p => `${p.rank}등 ${prizeText(p)}`).join(", ")
                  : "상품"}
                을 드려요.
                {funPrize && ` 센스 있는 아이디어가 있으면 천운 특별상 ${prizeText(funPrize)}!`}
              </div>
              {idea && (
                <div className="contents-card-meta">
                  이번 주 응모 {idea.entries.length}개
                </div>
              )}
            </div>
          </Link>
        ) : (
          <div className="contents-card is-soon" aria-disabled="true">
            <div className="contents-card-art">
              {/* 검은 바탕 그림이라 screen으로 겹쳐 바탕을 지운다 */}
              <img
                src="/images/idea-contest.png"
                alt=""
                width={150}
                height={150}
                style={{ mixBlendMode: "screen", borderRadius: 0 }}
              />
            </div>
            <div className="contents-card-body">
              <span className="contents-badge">COMING SOON</span>
              <div className="contents-card-title">천운 아바타 아이디어 공모전</div>
              <div className="contents-card-desc">
                더 재미있게 새단장하고 있어요. 조금만 기다려 주세요!
              </div>
            </div>
          </div>
        )}

        {AVATAR_CONTEST_OPEN ? (
          <Link
            href="/contents/avatar-contest"
            className="contents-card is-live"
          >
            <div className="contents-card-art">
              {leader ? (
                <PixelAvatar config={leader.avatar_config} size={112} alt="" />
              ) : (
                <TrophyIcon size={48} weight="fill" />
              )}
              <CrownIcon
                className="contents-card-crown"
                size={28}
                weight="fill"
              />
            </div>
            <div className="contents-card-body">
              <span className="contents-badge is-live">진행 중</span>
              <div className="contents-card-title">아바타 자랑 대회</div>
              <div className="contents-card-desc">
                내 캐릭터를 뽐내고 투표를 받아보세요. 이번 주 1·2·3등에게 수상자
                전용 왕관과 쌀 응모권을 드려요.
              </div>
              {contest && (
                <div className="contents-card-meta">
                  참가 {contest.entries.length}명 · 현재 1위 {leader?.nickname}
                </div>
              )}
            </div>
          </Link>
        ) : (
          <div className="contents-card is-soon" aria-disabled="true">
            <div className="contents-card-art">
              <TrophyIcon size={44} weight="light" />
            </div>
            <div className="contents-card-body">
              <span className="contents-badge">준비 중</span>
              <div className="contents-card-title">아바타 자랑 대회</div>
              <div className="contents-card-desc">
                내 캐릭터를 뽐내고 투표를 받는 대회를 준비하고 있어요.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
