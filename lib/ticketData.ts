import "server-only";

import { unstable_cache } from "next/cache";
import { isoCell } from "./aggData";
import { fetchSheetTabs } from "./sheetSource";
import { TICKET_DATA_THROUGH, TICKET_ROWS, TICKET_SNAPSHOT_AT } from "./snapshot/ticket";
import { TOWER_SHEETS } from "./towerSheets";

// Payload page "Khiếu nại", từ file BI "KAS tower control - ticket" đã gộp
// (scripts/apps-script/Ticket.gs → sheet Tower ticket, tab agg_ticket).
//
// Hai lỗ hổng của nguồn, đo được từ chính số liệu nên web tự mở lại khi BI bù xong:
//  - Kênh: case về ngày 28–31/10/2026 gần như không gắn SPE-Express / SPE-Bulky,
//    queue Hỗ trợ từ đó tới nay vẫn thiếu kênh cho quá nửa số case.
//  - Lý do: từ 30/11/2026 nhiều case về dạng "Chưa phân loại".
// Kỳ nào thiếu quá GAP_MAX thì không so sánh và không đưa vào bảng lý do.
//
// Hai lần nguồn đổi nhãn, xử lý ở đây để các kỳ dùng chung một thước đo:
//  - Giữa T11/2026 case hàng hoàn chuyển gần hết từ nhãn "damaged" (364 → 5
//    case/tuần) sang "lost" (7 → 211) → gộp hai nhãn làm một.
//  - L2 của Bulky đổi cách xếp từ T9/2026 trong khi L3 giữ nguyên → không dùng L2
//    của từng dòng, mà xếp mỗi L3 vào nhóm L2 nó thuộc về nhiều nhất từ T9.

/** Tỷ lệ case thiếu kênh / thiếu lý do tối đa để một kỳ còn đáng tin. */
const GAP_MAX = 0.05;
const UNCLASSIFIED = "Chưa phân loại";
/** Nguồn bắt đầu giữa tuần 23/02/2026; tuần đủ đầu tiên là 02/03, tháng đủ đầu tiên là T3. */
const FIRST_WEEK = "2026-03-02";
const FIRST_MONTH = "2026-03";
const L2_FROM = "2026-09-01";
const RTS_CLAIM = "Claim for damaged / lost RTS parcel";
const L3_MERGE: Record<string, string> = { "Claim for damaged RTS parcel": RTS_CLAIM, "Claim for lost RTS parcel": RTS_CLAIM };

export type TicketScope = "ALL" | "SPB" | "SPE";

export interface TicketPeriod {
  /** Thứ Hai đầu tuần (YYYY-MM-DD) hoặc tháng (YYYY-MM). */
  key: string;
  /** Đã đủ 7 ngày / đủ tháng. */
  full: boolean;
}

export interface TicketSeries {
  /** Case queue Khiếu nại. */
  kn: number[];
  /** Case queue Hỗ trợ. */
  ht: number[];
  /** Queue còn lại (GHN khác, Không rõ). */
  khac: number[];
  /** Kênh đủ tin để so sánh (luôn true với ALL). */
  chOk: boolean[];
  /** Tỷ lệ case Khiếu nại chưa có lý do. */
  gap: number[];
  /** [lý do][kỳ], chỉ queue Khiếu nại, không gồm "Chưa phân loại". */
  l2: { name: string; n: number[] }[];
  l3: { name: string; n: number[] }[];
}

export interface TicketPayload {
  dataThrough: string;
  weeks: TicketPeriod[];
  months: TicketPeriod[];
  scope: Record<TicketScope, { week: TicketSeries; month: TicketSeries }>;
  /** Case Khiếu nại không gắn kênh, theo tuần / tháng. */
  noChannel: { week: number[]; month: number[] };
  gapMax: number;
  source: { kind: "live" | "snapshot"; asOf: string; reason: string | null };
}

interface Row {
  dim: string;
  period: string;
  channel: string;
  queue: string;
  value: string;
  n: number;
}

function addDays(d: string, n: number) {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
}
function mondayOf(d: string) {
  const wd = new Date(`${d}T00:00:00Z`).getUTCDay();
  return addDays(d, -((wd + 6) % 7));
}
function lastDay(month: string) {
  return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
}

const toRow = (r: readonly unknown[]): Row => ({
  dim: String(r[0]),
  period: isoCell(r[1]),
  channel: String(r[2]),
  queue: String(r[3]),
  value: String(r[4] ?? ""),
  n: Number(r[5]) || 0,
});

async function load(): Promise<{ rows: Row[]; through: string; source: TicketPayload["source"] }> {
  const snap = (reason: string | null) => ({
    rows: TICKET_ROWS.map(toRow),
    through: TICKET_DATA_THROUGH,
    source: { kind: "snapshot" as const, asOf: TICKET_SNAPSHOT_AT, reason },
  });
  if (!process.env.GOOGLE_SA_KEY || !TOWER_SHEETS.ticket) return snap(null);
  try {
    const t = await fetchSheetTabs(TOWER_SHEETS.ticket, ["agg_ticket", "agg_meta"]);
    if (t.agg_ticket.length < 2) throw new Error("Sheet Tower ticket chưa có tab agg_ticket (Apps Script chưa chạy)");
    const meta = Object.fromEntries(t.agg_meta.slice(1).map((r) => [String(r[0]), r[1]]));
    const rows = t.agg_ticket.slice(1).map(toRow);
    // Ngày chốt = ngày tạo case mới nhất có trong số, không suy từ giờ sửa file.
    const through = rows.reduce((a, r) => (r.dim === "DAY" && r.period > a ? r.period : a), "");
    return { rows, through, source: { kind: "live", asOf: isoCell(meta.refreshed_at), reason: null } };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error("[ticketData] rơi về bản chụp:", reason);
    return snap(reason);
  }
}

const isKn = (q: string) => q.toLowerCase() === "khiếu nại";
const isHt = (q: string) => q.toLowerCase() === "hỗ trợ";
const IN_SCOPE: Record<TicketScope, (ch: string) => boolean> = {
  ALL: () => true,
  SPB: (ch) => ch === "SPE-Bulky",
  SPE: (ch) => ch === "SPE-Express",
};
const noCh = (ch: string) => ch !== "SPE-Bulky" && ch !== "SPE-Express";

function reasonOf(r: Row): [string, string] {
  const i = r.value.indexOf("|");
  const l3 = r.value.slice(i + 1);
  return [r.value.slice(0, i), L3_MERGE[l3] ?? l3];
}

/** Nhóm L2 của mỗi lý do L3: nhóm chiếm nhiều case nhất từ L2_FROM, không có thì cả lịch sử. */
function groupMap(rows: Row[]): Map<string, string> {
  const recent = new Map<string, Map<string, number>>(),
    all = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (r.dim !== "REASON" || !isKn(r.queue)) continue;
    const [l2, l3] = reasonOf(r);
    for (const m of r.period >= L2_FROM ? [recent, all] : [all]) {
      const c = m.get(l3) ?? new Map<string, number>();
      c.set(l2, (c.get(l2) ?? 0) + r.n);
      m.set(l3, c);
    }
  }
  return new Map([...all].map(([l3, c]) => [l3, [...(recent.get(l3) ?? c)].sort((a, b) => b[1] - a[1])[0][0]]));
}

function series(rows: Row[], groups: Map<string, string>, keys: string[], keyOf: (d: string) => string, scope: TicketScope): TicketSeries {
  const at = new Map(keys.map((k, i) => [k, i]));
  const zero = () => keys.map(() => 0);
  const out = { kn: zero(), ht: zero(), khac: zero() };
  const allKn = zero(),
    missCh = zero(),
    missWhy = zero();
  const l2 = new Map<string, number[]>(),
    l3 = new Map<string, number[]>();
  for (const r of rows) {
    const i = at.get(keyOf(r.period));
    if (i == null) continue;
    const kn = isKn(r.queue);
    if (r.dim === "DAY" && kn) {
      allKn[i] += r.n;
      if (noCh(r.channel)) missCh[i] += r.n;
    }
    if (!IN_SCOPE[scope](r.channel)) continue;
    if (r.dim === "DAY") out[kn ? "kn" : isHt(r.queue) ? "ht" : "khac"][i] += r.n;
    else if (kn) {
      const why = reasonOf(r)[1];
      if (why === UNCLASSIFIED) {
        missWhy[i] += r.n;
        continue;
      }
      for (const [m, name] of [
        [l2, groups.get(why) ?? why],
        [l3, why],
      ] as const) {
        const a = m.get(name) ?? zero();
        a[i] += r.n;
        m.set(name, a);
      }
    }
  }
  const list = (m: Map<string, number[]>) =>
    [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n.reduce((x, y) => x + y, 0) - a.n.reduce((x, y) => x + y, 0));
  return {
    ...out,
    chOk: keys.map((_, i) => scope === "ALL" || (allKn[i] > 0 && missCh[i] / allKn[i] <= GAP_MAX)),
    gap: keys.map((_, i) => (out.kn[i] ? missWhy[i] / out.kn[i] : 0)),
    l2: list(l2),
    l3: list(l3),
  };
}

async function build(): Promise<TicketPayload> {
  const { rows, through, source } = await load();
  const weeks: TicketPeriod[] = [];
  for (let w = FIRST_WEEK; w <= through; w = addDays(w, 7)) weeks.push({ key: w, full: addDays(w, 6) <= through });
  const months: TicketPeriod[] = [];
  for (let m = FIRST_MONTH; m <= through.slice(0, 7); m = addDays(lastDay(m), 1).slice(0, 7)) months.push({ key: m, full: lastDay(m) <= through });
  const wk = weeks.map((x) => x.key),
    mk = months.map((x) => x.key);
  const month = (d: string) => d.slice(0, 7);
  const groups = groupMap(rows);
  const both = (s: TicketScope) => ({ week: series(rows, groups, wk, mondayOf, s), month: series(rows, groups, mk, month, s) });
  const miss = (keys: string[], keyOf: (d: string) => string) => {
    const a = keys.map(() => 0);
    for (const r of rows) if (r.dim === "DAY" && isKn(r.queue) && noCh(r.channel) && keys.includes(keyOf(r.period))) a[keys.indexOf(keyOf(r.period))] += r.n;
    return a;
  };
  return {
    dataThrough: through,
    weeks,
    months,
    scope: { ALL: both("ALL"), SPB: both("SPB"), SPE: both("SPE") },
    noChannel: { week: miss(wk, mondayOf), month: miss(mk, month) },
    gapMax: GAP_MAX,
    source,
  };
}

export const buildTicketPayload = unstable_cache(build, ["ticket-v1.0"], { revalidate: 3600, tags: ["sheet"] });
