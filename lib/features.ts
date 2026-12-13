// 기능 켜기/끄기 스위치 — 값만 바꾸면 화면이 바로 따라간다.

// 컨텐츠 메뉴 전체 — 번개 피하기 등이 열려 있어 켠다.
export const CONTENTS_OPEN = true;

// 천운 아바타 아이디어 공모전: 리뉴얼 중이라 닫아 둔다. 컨텐츠 카드가 COMING SOON(클릭 불가)이 되고,
// /contents/idea-contest 주소로 들어와도 COMING SOON 안내만 보여준다. 리뉴얼이 끝나면 true로.
export const IDEA_CONTEST_OPEN = false;

// 아바타 자랑 대회: 참가·투표·보상 서버 API가 아직 없어(lib/avatarContest.ts가 흉내만 냄) "준비 중"으로 둔다.
// 백엔드(/contests ...)가 준비되면 true로 바꾸면 컨텐츠 카드와 페이지가 열린다.
export const AVATAR_CONTEST_OPEN = false;

// 번개 피하기: 열림. false로 바꾸면 컨텐츠 카드가 COMING SOON(클릭 불가)이 되고, /contents/lightning 주소로 들어와도 준비 중 안내만 보여준다.
// 상품은 관리자 상품 게시 > 컨텐츠 탭에서 7단계를 모두 등록해야 시작할 수 있다 (덜 등록됐으면 게임 화면에 "상품 준비 중")
export const LIGHTNING_OPEN = true;

// 메인 배너 두 번째 장에 우선으로 띄울 응모 상품 번호 (앞에 있을수록 먼저).
// 판매 중(매진 전)일 때만 뜨고, 끝났거나 없으면 평소처럼 가장 많이 팔린 응모를 띄운다. 비우면 평소대로
export const HERO_PINNED_RAFFLE_IDS: number[] = [
  7, // 극장판 체인소맨 레제편 레제 (S-FIRE)
]

// 메인 배너 응모 카드에 상품 사진 대신 쓸 사진 (응모 상품 번호 → public 안의 사진 경로). 없으면 상품 사진 그대로
export const HERO_RAFFLE_IMAGES: Record<number, string> = {
  7: '/images/banner/reze-hero.jpg', // 레제 — 얼굴이 크게 보이는 정사각형 사진
}

// 구름 낚시: 준비 중. 컨텐츠 카드가 "준비 중"(클릭 불가)이고, /contents/fishing 주소로 들어와도 준비 중 안내만 보여준다.
// 백엔드 배포(alembic upgrade head) + 관리자 상품 게시 > 컨텐츠 > 구름 낚시 등록을 마치고 true로 바꾼다.
// (로컬에서 화면을 확인하려면 잠시 process.env.NODE_ENV === "development"로)
export const FISHING_OPEN = false;
