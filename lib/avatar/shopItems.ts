// 아바타 머리 모양(무료)과 쌀포인트 상점 "아바타" 탭에서 파는 아이템.
// 그림은 hd.ts(HD_ITEMS)에 있고, 여기 id가 그 층 이름이다. (배경 아이템은 그림 대신 rooms.ts의 방 배경 id를 room에 적는다)
// 백엔드 app/core/avatar_items.py와 id·slot을 맞춰야 한다. 화면의 가격은 서버(/avatar-items) 값으로 덮어쓴다.

import type { RoomBackgroundId } from './rooms'
import type { AuraId } from './auras'
import type { BackId } from './backs'
import type { SkinId } from './skins'

// 착용 칸 — 칸마다 아이템 하나. 머리 모양은 무료라 상점 아이템 칸이 아니다.
// 순서 = 캐릭터 꾸미기 탭 순서
// hairItem = 상점에서 산 머리 (입으면 무료 머리 모양 대신 이 머리로 그린다)
// set = 세트 — 상의·하의·모자를 한 벌로 바꾸는 코디 (입으면 그 세 칸은 가려진다. compose.ts layersOf)
export type WearSlot = 'set' | 'hairItem' | 'skin' | 'top' | 'bottom' | 'hat' | 'shoes' | 'held' | 'back' | 'aura' | 'background'
export type HairId = 'buns' | 'short'

export const WEAR_SLOTS: WearSlot[] = ['set', 'hairItem', 'skin', 'top', 'bottom', 'hat', 'shoes', 'held', 'back', 'aura', 'background']
export const SLOT_LABELS: Record<WearSlot, string> = {
  set: '세트',
  hairItem: '머리',
  skin: '피부',
  top: '상의',
  bottom: '하의',
  hat: '모자',
  shoes: '신발',
  held: '소품',
  back: '등',
  aura: '오라',
  background: '배경',
}

// 그림을 겹치는 순서 (뒤 → 앞). 배경·등·오라는 그림 층이 아니라 캐릭터 방에 따로 그려서 빠진다.
// 문신·눈·입 칸은 없앴다 (2026-11)
export const LAYER_ORDER: WearSlot[] = ['bottom', 'shoes', 'top', 'hairItem', 'hat', 'held']

// 머리 모양 — 누구나 고를 수 있다. layer가 null이면 기본 그림(똥머리) 그대로
export const HAIRS: { id: HairId; name: string; layer: string | null }[] = [
  { id: 'buns', name: '똥머리', layer: null },
  { id: 'short', name: '짧은 머리', layer: 'hair-short' },
]

export interface AvatarShopItem {
  id: string
  name: string
  price: number // 쌀포인트
  slot: WearSlot
  room?: RoomBackgroundId // 배경 아이템만 — 캐릭터 방에 깔 배경
  aura?: AuraId // 오라 아이템만 — 캐릭터 둘레에 그릴 빛 효과 (auras.ts)
  back?: BackId // 등 아이템만 — 캐릭터 등에 다는 장식 (backs.ts)
  skin?: SkinId // 피부 아이템만 — 캐릭터 피부색 (skins.ts)
  ideaBy?: string // 아바타 아이디어 공모전 수상작 — 아이디어를 낸 회원 닉네임(가린 것, 예: '혱*'). 아이템 이름 밑에 "Idea by 혱*"로 보인다
  fullHead?: boolean // 머리 아이템만 — 머리카락이 아니라 얼굴까지 통째로 바꾸는 머리 (얼굴이 가려지고 눈을 깜빡이지 않는다)
  // 모자 아이템만 — 상점 머리(hairItem) 위에 쓸 때 맞추는 방법 (compose.ts fitHat). 안 적으면 'band'. 세트 머리 장식도 'band'
  //   cover: 머리를 덮는 모자(비니·캡) — 모자 위로 튀어나온 머리를 모자 속에 넣는다(지운다). 위치는 그대로
  //   top:   머리 위에 얹는 장식(왕관·새싹) — 머리 꼭대기까지 올리고, 머리색에 묻히지 않게 짙은 테두리를 두른다
  //   band:  머리띠류(토끼 귀·헤드폰) — 머리 꼭대기까지 올린다
  // 새 머리는 따로 적을 것 없이 그림에서 꼭대기 높이를 재서 맞춘다. 확인: node scripts/preview-hair-hats.mjs <머리 id>
  hatFit?: HatFit
  // 머리 아이템만 — 이 머리에는 도저히 안 맞는 모자 id. 그 모자를 써도 벗기지 않고 그림에서만 숨긴다 (꾸미기 화면에 안내가 뜬다)
  hideHats?: string[]
}

export type HatFit = 'cover' | 'top' | 'band'

export const AVATAR_SHOP_ITEMS: AvatarShopItem[] = [
  // ── 세트 — 그림은 hdExtra.ts에 두 장: id(옷 · 상의 자리) + id-head(머리 장식 · 모자 자리). 머리카락·얼굴은 그대로 ──
  // 산타 카리나: 빨간 토끼 귀 머리띠(호랑가시 잎) + 흰 털 장식 빨간 드레스
  { id: 'set-santa-karina', name: '산타 카리나', price: 5000, slot: 'set', ideaBy: '혱*' },
  // 제4회 공모전 1등 — 손발 없이 옷 안에 쏙 들어가는 눈사람 코스프레 (후드·목도리·단추·나뭇가지 팔). 발판 자리까지 내려와서 compose.ts NO_STRIP_ITEMS에도 적는다
  { id: 'set-snowman', name: '통통 눈사람 세트', price: 5000, slot: 'set', ideaBy: 't******9' },
  // ── 피부 — 캐릭터 피부색 (색은 skins.ts). 안 입으면 기본 피부 ──
  { id: 'skin-fair', name: '하얀 피부', price: 1000, slot: 'skin', skin: 'fair', ideaBy: 'D***Y' },
  { id: 'skin-tan', name: '구릿빛 피부', price: 1000, slot: 'skin', skin: 'tan', ideaBy: 'D***Y' },
  { id: 'skin-brown', name: '갈색 피부', price: 1000, slot: 'skin', skin: 'brown', ideaBy: 'D***Y' },
  { id: 'skin-deep', name: '짙은 갈색 피부', price: 1000, slot: 'skin', skin: 'deep', ideaBy: 'D***Y' },
  // ── 오라 — 캐릭터 둘레에서 움직이는 빛 (그림은 auras.ts) ──
  {
    id: 'aura-gold-halo',
    name: '금빛 후광',
    price: 8000,
    slot: 'aura',
    aura: 'gold-halo',
  },
  {
    id: 'aura-thunder',
    name: '정전기',
    price: 8000,
    slot: 'aura',
    aura: 'thunder',
  },
  {
    id: 'aura-blue-flame',
    name: '푸른 도깨비불',
    price: 8000,
    slot: 'aura',
    aura: 'blue-flame',
  },
  {
    id: 'aura-sakura',
    name: '벚꽃 바람',
    price: 8000,
    slot: 'aura',
    aura: 'sakura',
  },
  // ── 등 — 날개·망토처럼 등에 다는 장식 (그림은 backs.ts). 오라와 같이 입을 수 있다 ──
  {
    id: 'back-angel-wings',
    name: '천사 날개',
    price: 5000,
    slot: 'back',
    back: 'angel-wings',
  },
  {
    id: 'hat-red-beanie',
    name: '빨간 방울 비니',
    price: 2000,
    slot: 'hat',
    hatFit: 'cover',
  },
  {
    id: 'hat-cap',
    name: '갈색 캡모자',
    price: 2000,
    slot: 'hat',
    hatFit: 'cover',
  },
  {
    id: 'held-flowers',
    name: '빨간 꽃다발',
    price: 2000,
    slot: 'held',
  },
  {
    id: 'top-cat-hoodie',
    name: '냥냥 후드티',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'hat-bunny',
    name: '토끼 귀 머리띠',
    price: 2000,
    slot: 'hat',
  },
  {
    id: 'hat-crown',
    name: '반짝 왕관',
    price: 2000,
    slot: 'hat',
    hatFit: 'top',
  },
  {
    id: 'hat-cat-headphones',
    name: '냥냥 헤드폰',
    price: 2000,
    slot: 'hat',
  },
  {
    id: 'hat-sprout',
    name: '새싹 머리핀',
    price: 2000,
    slot: 'hat',
    hatFit: 'top',
  },
  {
    id: 'shoes-sneakers',
    name: '흰 운동화',
    price: 1500,
    slot: 'shoes',
  },
  {
    id: 'held-milktea',
    name: '밀크티 한 잔',
    price: 2000,
    slot: 'held',
  },
  {
    id: 'held-balloon',
    name: '하트 풍선',
    price: 2000,
    slot: 'held',
  },
  // 아이디어 공모전 3등 수상작 — 목에 감고 꼬리가 바람에 날리는 목도리 (그림은 hdExtra.ts)
  {
    id: 'held-red-scarf',
    name: '빨간 목도리',
    price: 2000,
    slot: 'held',
    ideaBy: '혱*',
  },
  // 토벌봉 — 오른손 옆에 붙여 세워 든다(아래 끝이 바닥에 닿는다). 그림은 hdExtra.ts, 발판 자리까지 내려와서 compose.ts NO_STRIP_ITEMS에도 적는다
  {
    id: 'held-chiikawa-stick',
    name: '햄스터 토벌봉',
    price: 2000,
    slot: 'held',
    ideaBy: '뽀*',
  },
  {
    id: 'held-hachiware-stick',
    name: '고양이 토벌봉',
    price: 2000,
    slot: 'held',
    ideaBy: '뽀*',
  },
  {
    id: 'held-usagi-stick',
    name: '토끼 토벌봉',
    price: 2000,
    slot: 'held',
    ideaBy: '뽀*',
  },
  // 아이디어 공모전 11월 5주차 1등 — 네잎클로버. 캐릭터 방에서는 시안 그림 그대로 머리 옆에 크게 떠서 금빛 별과 반짝이고(floatingItems.ts), 아바타 그림만 쓰는 곳(낚시·추첨 영상)은 머리 위 작은 그림(hdExtra.ts)
  {
    id: 'held-clover',
    name: '행운의 네잎클로버',
    price: 2000,
    slot: 'held',
    ideaBy: '아***드',
  },
  // 2등 — 오른팔을 뻗어 큰 도토리에 손을 얹는다. 발판 자리까지 내려와서 compose.ts NO_STRIP_ITEMS에도 적는다
  {
    id: 'held-acorn',
    name: '토끼 도토리',
    price: 2000,
    slot: 'held',
    ideaBy: '거**프',
  },
  {
    id: 'bg-night',
    name: '달빛 밤하늘',
    price: 5000,
    slot: 'background',
    room: 'night',
  },
  {
    id: 'bg-stage',
    name: '스포트라이트 무대',
    price: 5000,
    slot: 'background',
    room: 'stage',
  },
  {
    id: 'bg-park',
    name: '햇살 공원',
    price: 5000,
    slot: 'background',
    room: 'park',
  },
  // 아이디어 공모전 11월 5주차 3등 — 핑크빛 노을과 바다 (그림 파일 + 물결 움직임, rooms.ts)
  {
    id: 'bg-sunset-sea',
    name: '노을진 바다',
    price: 5000,
    slot: 'background',
    room: 'sunset',
    ideaBy: 'D***Y',
  },
  // 제4회 공모전 2등 — 눈 내리는 크리스마스 (그림 파일 + 내리는 눈 움직임, rooms.ts)
  {
    id: 'bg-xmas-snow',
    name: '눈 오는 크리스마스',
    price: 5000,
    slot: 'background',
    room: 'xmas',
    ideaBy: '거**프',
  },
  // 제4회 공모전 3등 — 양말 걸린 벽난로 (그림 파일 + 불꽃 일렁임 움직임, rooms.ts)
  {
    id: 'bg-fireplace',
    name: '양말 걸린 벽난로',
    price: 5000,
    slot: 'background',
    room: 'fireplace',
    ideaBy: '토*쓰',
  },
  {
    id: 'top-neko-hoodie',
    name: '네코 후드티',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-aurora-jumper',
    name: '별하늘 오로라 점퍼',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-dracula-cape',
    name: '드라큘라 케이프',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-dino-hoodie',
    name: '공룡 후드티',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-wizard-robe',
    name: '마법사 로브',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-blouse',
    name: '베이직 블라우스',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-school-vest',
    name: '스쿨 니트 조끼',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-plain-hoodie',
    name: '무지 후드티',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-knit-sweater',
    name: '니트 스웨터',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'top-highneck',
    name: '하이넥 티셔츠',
    price: 2000,
    slot: 'top',
  },
  {
    id: 'bottom-track-shorts',
    name: '트레이닝 반바지',
    price: 2000,
    slot: 'bottom',
  },
  {
    id: 'bottom-cargo-pants',
    name: '카고 팬츠',
    price: 2000,
    slot: 'bottom',
  },
  {
    id: 'hair-cone-head',
    name: '뾰족 원뿔 머리',
    price: 3000,
    slot: 'hairItem',
    fullHead: true,
    hideHats: ['hat-cat-headphones'], // 헤드폰 띠가 뾰족한 머리 위에 떠 버린다
  },
  // 아이디어 공모전 12월 1주차 3등 — 검정고무신풍 머리 (애니판 실루엣, 이마 5줄 줄임, 가는 갈색 아치 눈썹)
  {
    id: 'hair-giyoung',
    name: '고무신 머리',
    price: 3000,
    slot: 'hairItem',
    fullHead: true,
    ideaBy: '거**프',
  },
  {
    id: 'hair-monster',
    name: '초록 괴물 머리',
    price: 3000,
    slot: 'hairItem',
    fullHead: true,
  },
  {
    id: 'hair-alien',
    name: '외계인 머리',
    price: 3000,
    slot: 'hairItem',
    fullHead: true,
  },
  // 금색 불꽃 갈기 + 끝이 빨강·주황 (그림은 hdExtra.ts — 변환 도구로 가져오고 눈은 기본 눈으로 맞췄다). 눈이 기본 자리라 fullHead가 아니다
  {
    id: 'hair-lion-mane',
    name: '열혈 불꽃 머리',
    price: 3000,
    slot: 'hairItem',
    ideaBy: '깡*단',
  },
]
