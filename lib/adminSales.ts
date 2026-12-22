import { getLedger, type LedgerOutflow, type LedgerRound, type LedgerSale, type LedgerStorageItem } from './api'
import { shiftDate, todayKey } from './sales'

/*
 * 관리자 판매 기록 — 상품 게시 "판매완료" 탭 (결제 1건 = 한 줄, 같은 상품이 또 팔려도 합치지 않음).
 * 주간 장부 API(GET /admin/ledger)의 판매 기록으로 만든다.
 *   쿠지 결제별 나간 상 = sales[].prizes (서버가 결제의 제비 번호로 계산)
 *   상점 결제의 보관함 상품 = sales[].storage_items, 응모 당첨 상품 = rounds[].winner_storage_item → "재고로 되돌리기"
 * 재고 · 상점 팔린 개수는 서버 값을 쓴다 (/inventory/items의 sold, 관리자 상점 목록의 sold_count).
 * 상점 팔린 개수는 sold_count가 없을 때를 위해 장부 회차의 tickets_sold로도 갖고 있는다.
 */

// 서비스 준비를 시작한 뒤부터 센다 (장부 API는 한 번에 1년까지만 줘서 나눠 부른다)
const SALES_START = '2026-09-01'
const MAX_SPAN_DAYS = 365

// 판매완료 탭 한 줄
export interface SaleLogEntry {
  id: string
  at: string                 // UTC
  kind: 'kuji' | 'store_cash' | 'store_ssal'
  productId: number | null   // 쿠지 세트 id / 상점 상품 id
  title: string
  quantity: number           // 쿠지: 뽑은 장수, 상점: 산 개수
  amountKrw: number
  amountSsal: number
  prizes: string[]           // 쿠지: 이 결제로 나간 상 ("B상 1", "D상 2", "라스트원상")
  storageItems: LedgerStorageItem[]   // 상점: 이 결제로 보관함에 들어간 상품 (서버가 아직 안 주면 빈 목록)
}

export interface SalesSnapshot {
  storeSold: Map<number, number>                    // 상점 상품 id → 팔린 개수 (sold_count가 없을 때 대신)
  raffleWinnerItem: Map<number, LedgerStorageItem>  // 응모 id → 당첨 상품의 보관함 줄
  log: SaleLogEntry[]                               // 최신순
  contentWins: LedgerOutflow[]                      // 번개 피하기 · 구름 낚시 · 공모전 실제 상품 당첨 — 최신순 (닉네임은 TODO(백엔드))
}

async function fetchAll(token: string) {
  const today = todayKey()
  const sales: LedgerSale[] = []
  const outflows: LedgerOutflow[] = []
  const rounds = new Map<string, LedgerRound>()
  for (let from = SALES_START; from <= today; from = shiftDate(from, MAX_SPAN_DAYS + 1)) {
    const end = shiftDate(from, MAX_SPAN_DAYS)
    const data = await getLedger(token, from, end < today ? end : today)
    sales.push(...data.sales)
    outflows.push(...data.outflows)
    // 회차 숫자(팔린 개수 등)는 기간과 상관없이 지금 값이라 나중 것으로 덮어도 같다
    for (const r of data.rounds) rounds.set(r.round_id, r)
  }
  return { sales, outflows, rounds: [...rounds.values()] }
}

const roundNumber = (roundId: string | null, prefix: string) =>
  roundId?.startsWith(`${prefix}-`) ? Number(roundId.slice(prefix.length + 1)) : null

// "B" → "B상", "라스트원" → "라스트원상" (이미 "상"으로 끝나면 그대로)
const gradeLabel = (g: string) => (g.endsWith('상') ? g : `${g}상`)

function prizeLabels(s: LedgerSale): string[] {
  const counts = new Map<string, number>()
  for (const p of s.prizes ?? []) counts.set(p.grade, (counts.get(p.grade) ?? 0) + p.quantity)
  const lastOne = counts.get('라스트원') ?? 0
  counts.delete('라스트원')
  const labels = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([g, n]) => `${gradeLabel(g)} ${n}`)
  if (lastOne > 0) labels.push('라스트원상')
  return labels
}

export async function fetchSalesSnapshot(token: string): Promise<SalesSnapshot> {
  const { sales, outflows, rounds } = await fetchAll(token)

  const storeSold = new Map<number, number>()
  const raffleWinnerItem = new Map<number, LedgerStorageItem>()
  for (const r of rounds) {
    const storeId = roundNumber(r.round_id, 'store')
    if (storeId != null) storeSold.set(storeId, r.tickets_sold)
    const raffleId = roundNumber(r.round_id, 'raffle')
    if (raffleId != null && r.winner_storage_item) raffleWinnerItem.set(raffleId, r.winner_storage_item)
  }

  const log: SaleLogEntry[] = sales
    .filter((s): s is LedgerSale & { kind: SaleLogEntry['kind'] } =>
      s.status !== 'refunded' && (s.kind === 'kuji' || s.kind === 'store_cash' || s.kind === 'store_ssal'))
    .map(s => ({
      id: s.id,
      at: s.at,
      kind: s.kind,
      productId: roundNumber(s.round_id, s.kind === 'kuji' ? 'kuji' : 'store'),
      title: s.title,
      quantity: s.tickets,
      amountKrw: s.amount_krw,
      amountSsal: s.amount_ssal,
      prizes: s.kind === 'kuji' ? prizeLabels(s) : [],
      storageItems: s.storage_items ?? [],
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))

  // 되돌리기 · 보관 기한 전환(quantity 음수)은 빼고, 실제로 나간 당첨만 최신순
  const contentWins = outflows
    .filter(o => o.reason === 'content_prize' && o.quantity > 0)
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))

  return { storeSold, raffleWinnerItem, log, contentWins }
}

// 판매 시각을 한국 시간 "11/28 14:03"으로 (서버 시각은 UTC, 시간대 표시 없이 올 수 있다)
export function formatSaleTime(at: string): string {
  const utc = /Z$|[+-]\d\d:?\d\d$/.test(at) ? at : `${at}Z`
  const d = new Date(new Date(utc).getTime() + 9 * 3600 * 1000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}
