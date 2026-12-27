// 기능 켜기/끄기 스위치 — 값만 바꾸면 화면이 바로 따라간다.

// 컨텐츠 메뉴 전체 — 번개 피하기 등이 열려 있어 켠다.
export const CONTENTS_OPEN = true;

// 천운 아바타 아이디어 공모전: 닫힘. 컨텐츠 카드가 COMING SOON(클릭 불가)이 되고,
// /contents/idea-contest 주소로 들어와도 COMING SOON 안내만 보여준다. 다시 열 때 true로.
export const IDEA_CONTEST_OPEN = true;

// 아이디어 공모전 이번 주 키워드 — 매주 직접 바꾼다. 컨텐츠 카드와 공모전 페이지 위에 보인다. null이면 키워드 없이 보인다
//   word: 주제 · hint: 이런 걸 그려 보라는 예시 한 줄 · theme: 'christmas'면 눈 내리는 장식과 빨강 · 초록, 'newyear'면 해돋이 빛과 떠오르는 금빛 반짝이 · 빨강 · 금색 (비워 두면 기본 금색)
export const IDEA_CONTEST_KEYWORD: { word: string; hint: string; theme?: 'christmas' | 'newyear' } | null = {
  word: '새해',
  hint: '한복, 복주머니, 떡국, 일출, 양(2027 정미년)처럼 새해가 떠오르는 아이템을 그려 주세요',
  theme: 'newyear',
};

// 아이디어 공모전 리뉴얼 표시 — 컨텐츠 카드와 페이지에 'RENEWAL' 배지. 충분히 알렸으면 false
export const IDEA_CONTEST_RENEWED = true;

// 아바타 자랑 대회: 참가·투표·보상 서버 API가 아직 없어(lib/avatarContest.ts가 흉내만 냄) "준비 중"으로 둔다.
// 백엔드(/contests ...)가 준비되면 true로 바꾸면 컨텐츠 카드와 페이지가 열린다.
export const AVATAR_CONTEST_OPEN = false;

// 번개 피하기: 열림. false로 바꾸면 컨텐츠 카드가 COMING SOON(클릭 불가)이 되고, /contents/lightning 주소로 들어와도 준비 중 안내만 보여준다.
// 상품은 관리자 상품 게시 > 컨텐츠 탭에서 7단계를 모두 등록해야 시작할 수 있다 (덜 등록됐으면 게임 화면에 "상품 준비 중")
export const LIGHTNING_OPEN = true;

// 메인 배너의 서비스 소개 장에 우선으로 띄울 응모 상품 번호 (앞에 있을수록 먼저).
// 판매 중(매진 전)일 때만 뜨고, 끝났거나 없으면 평소처럼 가장 많이 팔린 응모를 띄운다. 비우면 평소대로
export const HERO_PINNED_RAFFLE_IDS: number[] = [
  7, // 극장판 체인소맨 레제편 레제 (S-FIRE)
]

// 메인 배너 응모 카드에 상품 사진 대신 쓸 사진 (응모 상품 번호 → public 안의 사진 경로). 없으면 상품 사진 그대로
export const HERO_RAFFLE_IMAGES: Record<number, string> = {
  7: '/images/banner/reze-hero.jpg', // 레제 — 얼굴이 크게 보이는 정사각형 사진
}

// 구름 낚시: 열림. false로 바꾸면 컨텐츠 카드가 "준비 중"(클릭 불가)이 되고, /contents/fishing 주소로 들어와도 준비 중 안내만 보여준다.
// 상품은 관리자 상품 게시 > 컨텐츠 > 구름 낚시에서 등록해야 던질 수 있다 (덜 등록됐으면 "상품 준비 중")
export const FISHING_OPEN = true;

// 구름 낚시 'NEW' 배지 (컨텐츠 카드) — 충분히 알렸으면 false
export const FISHING_NEW = true;

// 메인 배너 첫 장의 '구름 낚시 OPEN!' — 충분히 알렸으면 false (FISHING_OPEN이 false면 같이 사라진다)
export const FISHING_BANNER = true;
