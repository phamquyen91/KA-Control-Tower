import "server-only";

import { unstable_cache } from "next/cache";
import { getAggData, type AggSource, type Channel, type VolAgg } from "./aggData";
import { LANE_ORDER, WEIGHT_ORDER } from "./labels";
import type { FcKind } from "./targetData";
import { getAopData, type AopSet, type AopSource } from "./aopData";
import { getFcData, type FcSet, type FcSource } from "./fcData";
import { GTTC_2025 } from "./gttc2025";

// Payload page "Tình hình kinh doanh" (bản dựng theo mock-up v3).
//
// NGUỒN DUY NHẤT: các file BI trong folder "KAS tower control" (3 file sản
// lượng Created / Order date / GTTC), gộp bằng Apps Script thành tab agg_vol_wk.
// Từ 05/12/2026 web KHÔNG còn đọc tab `vol` của sheet "KA control tower dest"
// (team data ngừng cập nhật).
//
// KHỐI THỜI GIAN (cột timeview của file BI):
//  - Hiện tại mỗi dòng là một TUẦN TRỌN (thứ Hai). Tuần vắt qua hai tháng nên
//    số tháng chỉ GẦN ĐÚNG: tuần tính vào tháng chứa thứ Năm (quy ước ISO).
//    Đo trên T1–T11/2026: lệch −8% đến +13% mỗi tháng so với số tháng chuẩn.
//  - Khi BI tách tuần ở ranh giới tháng (timeview = thứ Hai, hoặc ngày 01 nếu
//    tháng mới bắt đầu giữa tuần), code tự nhận ra và cộng tháng CHÍNH XÁC;
//    xem theo tuần vẫn gộp hai mảnh về cùng một tuần. Không phải sửa code.

export const CHANNEL_LABEL: Record<Channel, string> = {
  SPB: "Shopee Bulky",
  SPE: "Shopee Express",
  SPR: "Shopee Reverse",
};

export interface ChannelBiz {
  /** Theo `months` của payload. */
  mCreated: number[];
  mGtc: number[];
  /** 12 tháng của năm. null = chưa có mục tiêu. */
  aop: (number | null)[];
  aopRevised: (number | null)[];
  /** FC Assigned theo tháng; tháng đang chạy là FC luỹ kế tới ngày chốt. */
  fc: (number | null)[];
  /**
   * GTTC theo tháng của MỌI tháng đã biết (YYYY-MM → số): năm 2025 lấy từ
   * GTTC_2025, từ 2026 lấy từ nguồn. YoY = tháng m so với tháng m − 12, nên
   * sang 2027 tự có YoY từ số 2026 mà không phải sửa code.
   */
  gHist: Record<string, number>;
  /** Đơn tạo theo tháng (chỉ có từ 2026), cùng cách dùng với gHist. */
  cHist: Record<string, number>;
  mtd: {
    gtc: number;
    mom: number | null;
    yoy: number | null;
    aop: number | null;
    completion: number | null;
    /** Phần FC tháng đã qua tới ngày chốt — vạch "nhịp cần". */
    pace: number;
    perDay: number;
    /** Số ngày đầu tháng đã có số (N) — kỳ so sánh MoM / YoY. */
    days: number;
    /** TB/ngày của N ngày đầu tháng trước (cùng kỳ). */
    prevPerDay: number | null;
    /**
     * Cách tính YoY: "same" = N ngày đầu cùng tháng năm trước (cùng kỳ, khi nguồn
     * có số tuần năm trước — từ 2027); "month" = TB/ngày CẢ tháng năm trước (2025
     * chỉ có số tháng nên chưa so cùng kỳ được).
     */
    yoyBasis: "same" | "month" | null;
  };
  ytd: { gtc: number; target: number | null; completion: number | null };
  /** Theo `weeks` của payload. */
  wCreated: number[];
  wOrder: number[];
  wGtc: number[];
  /** FC Assigned tuần (số tạo) — so với Created. null khi thiếu ngày nào đó. */
  wFc: (number | null)[];
  /** FC Pickup + Dropoff tuần (số hẹn lấy) — so với Order date. */
  wFcOrder: (number | null)[];
  geoPick: number[][];
  geoDeli: number[][];
  weight: {
    bands: string[];
    /** month × band, đơn GTTC. */
    gtc: number[][];
    aop: (number | null)[][];
    /** month × band, tấn GTTC. */
    tan: number[][];
    /** Giữ tên cũ cho giao diện: cùng số với `gtc`, mẫu số khi tính kg/đơn. */
    gtcWk: number[][];
  };
  lane: { lanes: string[]; rows: number[][] };
  team: { teams: string[]; rows: Record<"ALL" | "HN" | "HCM", number[][]> };
}

export interface BizV2Payload {
  months: string[];
  weeks: string[];
  /** Tuần cuối đã đủ 7 ngày tính tới ngày chốt; null nếu chưa có. */
  lastFullWeek: string | null;
  dataThrough: string;
  /** true khi file BI đã tách tuần ở ranh giới tháng — số tháng chính xác. */
  monthExact: boolean;
  aggSource: AggSource;
  fcSource: FcSource;
  aopSource: AopSource;
  sourceUrl: string;
  ch: Record<Channel, ChannelBiz>;
}

/** Folder BI chứa các file nguồn. */
const BI_FOLDER_URL = "https://drive.google.com/drive/folders/1xIiZIbkt0h8NtP4iRR4xqPY2lYvzdWf8";

const GEO = ["HN", "HCM", "Tỉnh"] as const;
const BANDS = ["<15kg", ">=15kg"] as const;
/** "Cross metro *" là biến thể ghi chú của "Cross metro" — gộp làm một. */
const laneOf = (l: string) => l.replace(/\s*\*$/, "");
const cityOf = (region: string) => (region === "HNO" ? "HN" : region === "HCM" ? "HCM" : "Tỉnh");
const bandOf = (v: string) => (v.includes("<15") ? "<15kg" : ">=15kg");

function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay(); // 1 = thứ Hai
/** Thứ Hai của tuần chứa ngày `date`. */
const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7));
const daysInMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mm, 0)).getUTCDate();
};
const lastDayOf = (m: string) => `${m}-${String(daysInMonth(m)).padStart(2, "0")}`;

/**
 * Quy tắc khối thời gian, suy từ chính dữ liệu: có khối nào bắt đầu không phải
 * thứ Hai nghĩa là BI đã tách tuần ở ranh giới tháng.
 */
function bucketRules(buckets: string[]) {
  const exact = buckets.some((b) => weekday(b) !== 1);
  const monthOf = exact ? (b: string) => b.slice(0, 7) : (b: string) => addDays(b, 3).slice(0, 7);
  /** Ngày cuối của khối. */
  const endOf = (b: string) => {
    const sun = addDays(mondayOf(b), 6);
    if (!exact) return sun;
    const eom = lastDayOf(b.slice(0, 7));
    return sun < eom ? sun : eom;
  };
  return { exact, monthOf, endOf, weekOf: mondayOf };
}

function sumBy(rows: VolAgg[], key: (r: VolAgg) => string, val: (r: VolAgg) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + val(r));
  return m;
}

function buildChannel(
  ch: Channel,
  vol: VolAgg[],
  months: string[],
  weeks: string[],
  dataThrough: string,
  rules: ReturnType<typeof bucketRules>,
  fc: FcSet,
  aop: AopSet,
): ChannelBiz {
  const mine = vol.filter((r) => r.ch === ch);
  const pick = (source: VolAgg["source"], dim: string) => mine.filter((r) => r.source === source && r.dim === dim);
  const scope = ch === "SPR" ? null : ch;

  // ---- Tuần (gộp các mảnh tách theo tháng về cùng thứ Hai) ----
  const wk = (source: VolAgg["source"]) => {
    const m = sumBy(pick(source, "ALL"), (r) => rules.weekOf(r.week), (r) => r.vol);
    return weeks.map((w) => m.get(w) ?? 0);
  };
  const weekFc = (kind: FcKind) =>
    weeks.map((w) => {
      if (!scope) return null;
      let s = 0;
      for (let i = 0; i < 7; i++) {
        const v = fc.day(scope, addDays(w, i), kind);
        if (v === undefined) return null;
        s += v;
      }
      return s;
    });

  // ---- Tháng ----
  const byMonth = (rows: VolAgg[]) => {
    const m = sumBy(rows, (r) => rules.monthOf(r.week), (r) => r.vol);
    return months.map((mo) => m.get(mo) ?? 0);
  };
  const grid = (rows: VolAgg[], cols: readonly string[], colOf: (r: VolAgg) => string, val: (r: VolAgg) => number = (r) => r.vol) =>
    months.map((mo) =>
      cols.map((c) => rows.filter((r) => rules.monthOf(r.week) === mo && colOf(r) === c).reduce((a, r) => a + val(r), 0)),
    );
  /** Số ngày đã có số trong tháng (tới ngày chốt). */
  const daysCovered = (mo: string) => {
    const buckets = [...new Set(pick("gtc", "ALL").map((r) => r.week))].filter((b) => rules.monthOf(b) === mo);
    return buckets.reduce((a, b) => {
      const end = rules.endOf(b) < dataThrough ? rules.endOf(b) : dataThrough;
      const span = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5 + 1;
      return a + Math.max(0, span);
    }, 0);
  };

  /** GTTC của N ngày đầu tháng `mo` (cộng theo khối, khối cắt ngang thì lấy theo tỷ lệ ngày). */
  const samePeriod = (mo: string, n: number) => {
    const rows = pick("gtc", "ALL").filter((r) => rules.monthOf(r.week) === mo);
    if (!rows.length) return null;
    const byBucket = sumBy(rows, (r) => r.week, (r) => r.vol);
    let left = n,
      total = 0;
    for (const b of [...byBucket.keys()].sort()) {
      if (left <= 0) break;
      const span = (Date.parse(`${rules.endOf(b)}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 864e5 + 1;
      total += byBucket.get(b)! * Math.min(1, left / span);
      left -= span;
    }
    return total || null;
  };

  const mCreated = byMonth(pick("created", "ALL"));
  const mGtc = byMonth(pick("gtc", "ALL"));

  const geoPick = grid(pick("created", "PICK_REGION"), GEO, (r) => cityOf(r.value));
  const geoDeli = grid(pick("gtc", "DELI_REGION"), GEO, (r) => cityOf(r.value));

  const teamRows = pick("created", "PICK_WH_REGION");
  const teamTotal = (t: string) => teamRows.filter((r) => r.value.startsWith(t + "|")).reduce((s, r) => s + r.vol, 0);
  const teams = [...new Set(teamRows.map((r) => r.value.split("|")[0]))].sort((a, b) => teamTotal(b) - teamTotal(a));
  const teamOf = (r: VolAgg) => r.value.split("|")[0];
  const team = {
    teams,
    rows: {
      ALL: grid(teamRows, teams, teamOf),
      HN: grid(teamRows.filter((r) => cityOf(r.value.split("|")[1]) === "HN"), teams, teamOf),
      HCM: grid(teamRows.filter((r) => cityOf(r.value.split("|")[1]) === "HCM"), teams, teamOf),
    },
  };

  const wRows = pick("gtc", "WEIGHT");
  const bandGtc = grid(wRows, BANDS, (r) => bandOf(r.value));
  const bandTan = grid(wRows, BANDS, (r) => bandOf(r.value), (r) => r.tan);

  const laneRows = pick("created", "LANE");
  const laneSeen = new Set(laneRows.filter((r) => r.vol > 0).map((r) => laneOf(r.value)));
  const order = [...new Set(LANE_ORDER.map(laneOf))];
  const lanes = [...laneSeen].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));

  // ---- YoY, MTD, YTD ----
  const hist = (vals: number[], base: Record<string, number> = {}) => {
    const h: Record<string, number> = { ...base };
    months.forEach((mo, k) => {
      if (vals[k] > 0) h[mo] = vals[k];
    });
    return h;
  };
  const g25Hist = Object.fromEntries(GTTC_2025[ch].map((v, k) => [`2025-${String(k + 1).padStart(2, "0")}`, v]));
  const gHist = hist(mGtc, g25Hist);
  const lastYear = (mo: string) => `${Number(mo.slice(0, 4)) - 1}${mo.slice(4)}`;

  const cur = months.length - 1;
  const curMonth = months[cur];
  const prevMonth = months[cur - 1];
  const year = curMonth.slice(0, 4);
  const all12 = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const gNow = mGtc[cur];
  const days = daysCovered(curMonth);
  const perDay = gNow / Math.max(1, days);
  // MoM / YoY so CÙNG KỲ: N ngày đầu tháng này với N ngày đầu tháng so sánh, không
  // so với TB/ngày cả tháng (tháng trước có ngày campaign kéo TB lên, so vậy ra
  // "giảm" giả). Khối nào chỉ phủ một phần N ngày thì lấy theo tỷ lệ số ngày.
  const prevSame = prevMonth ? samePeriod(prevMonth, days) : null;
  const prevPerDay = prevSame ? prevSame / days : null;
  const lySame = samePeriod(lastYear(curMonth), days);
  const ly = gHist[lastYear(curMonth)];
  const yoyBasis = lySame ? "same" : ly ? "month" : null;
  const lyPerDay = lySame ? lySame / days : ly ? ly / daysInMonth(lastYear(curMonth)) : null;

  // Nhịp cần: phần FC (Pickup + Dropoff, hình dạng ngày) đã qua tới ngày chốt;
  // không có FC thì theo tỷ lệ ngày lịch.
  const fcAll = scope ? fc.month(scope, curMonth, "orderdate") : undefined;
  const fcPart = scope ? fc.month(scope, curMonth, "orderdate", { through: dataThrough }) : undefined;
  const elapsed = Math.min(Number(dataThrough.slice(8, 10)), daysInMonth(curMonth));
  const pace = fcAll && fcPart ? fcPart / fcAll : elapsed / daysInMonth(curMonth);

  const aopOf = (mo: string) => aop.get(ch, mo, "aop") ?? null;
  const aopNow = aopOf(curMonth);
  const ytdMonths = months.map((mo, k) => ({ mo, k })).filter(({ mo }) => mo.startsWith(year));
  const ytdGtc = ytdMonths.reduce((a, { k }) => a + mGtc[k], 0);
  const ytdTarget = ytdMonths.reduce((a, { mo }) => a + (mo === curMonth ? (aopOf(mo) ?? 0) * pace : (aopOf(mo) ?? 0)), 0);

  return {
    mCreated,
    mGtc,
    aop: all12.map(aopOf),
    aopRevised: all12.map((mo) => aop.get(ch, mo, "revised") ?? null),
    fc: months.map((mo) => (scope ? (fc.month(scope, mo, "assigned", mo === curMonth ? { through: dataThrough } : {}) ?? null) : null)),
    gHist,
    cHist: hist(mCreated),
    mtd: {
      gtc: gNow,
      mom: prevPerDay ? perDay / prevPerDay - 1 : null,
      yoy: lyPerDay ? perDay / lyPerDay - 1 : null,
      aop: aopNow,
      completion: aopNow ? gNow / aopNow : null,
      pace,
      perDay,
      days,
      prevPerDay,
      yoyBasis,
    },
    ytd: { gtc: ytdGtc, target: ytdTarget || null, completion: ytdTarget ? ytdGtc / ytdTarget : null },
    wCreated: wk("created"),
    wOrder: wk("orderdate"),
    wGtc: wk("gtc"),
    wFc: weekFc("assigned"),
    wFcOrder: weekFc("orderdate"),
    geoPick,
    geoDeli,
    weight: {
      bands:
        ch === "SPB"
          ? WEIGHT_ORDER.map((b) => (b === "<15kg" ? "10–15kg" : "15kg++"))
          : WEIGHT_ORDER.map((b) => (b === "<15kg" ? "<15kg" : "≥15kg")),
      gtc: bandGtc,
      aop: months.map((mo) => WEIGHT_ORDER.map((b) => aop.get(ch, mo, "aop", b) ?? null)),
      tan: bandTan,
      gtcWk: bandGtc,
    },
    lane: { lanes, rows: grid(laneRows, lanes, (r) => laneOf(r.value)) },
    team,
  };
}

async function build(): Promise<BizV2Payload> {
  const [agg, fc, aop] = await Promise.all([getAggData(), getFcData(), getAopData()]);
  const dataThrough = agg.source.dataThrough;
  const rules = bucketRules([...new Set(agg.vol.map((r) => r.week))]);
  const months = [...new Set(agg.vol.map((r) => rules.monthOf(r.week)))]
    .filter((m) => m <= dataThrough.slice(0, 7))
    .sort();
  const weeks = [...new Set(agg.vol.map((r) => rules.weekOf(r.week)))].sort();
  // Tuần đủ 7 ngày: chủ nhật của tuần không quá ngày chốt.
  const full = weeks.filter((w) => addDays(w, 6) <= dataThrough);
  const ch = {} as Record<Channel, ChannelBiz>;
  for (const c of ["SPB", "SPE", "SPR"] as Channel[]) ch[c] = buildChannel(c, agg.vol, months, weeks, dataThrough, rules, fc, aop);
  return {
    months,
    weeks,
    lastFullWeek: full[full.length - 1] ?? null,
    dataThrough,
    monthExact: rules.exact,
    aggSource: agg.source,
    fcSource: fc.source,
    aopSource: aop.source,
    sourceUrl: BI_FOLDER_URL,
    ch,
  };
}

/** Payload đã gộp sẵn, cache 1 giờ: dựng lại từ ~35 nghìn dòng mỗi request thì phí. */
export const buildBizV2Payload = unstable_cache(build, ["biz-v2.8"], { revalidate: 3600, tags: ["sheet"] });
