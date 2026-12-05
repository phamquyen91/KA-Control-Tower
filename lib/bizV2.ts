import "server-only";

import { unstable_cache } from "next/cache";
import { getAggData, type AggSource, type Channel, type VolAgg } from "./aggData";
import { getBizDataset, type BizDataset } from "./bizData";
import { monthlyByBand, monthlySeries, scopeProgress } from "./bizMetrics";
import { BIZ_SOURCE_URL, LANE_ORDER, WEIGHT_ORDER } from "./labels";
import type { DataSource } from "./sheetSource";
import { aopFor, aopRevisedFor, type FcKind } from "./targetData";
import { getFcData, type FcSet, type FcSource } from "./fcData";
import { GTTC_2025 } from "./gttc2025";

// Payload page "Tình hình kinh doanh" (bản dựng theo mock-up v3).
//
// HAI NGUỒN, MỖI NGUỒN MỘT VIỆC:
//  - Tab `vol` THEO THÁNG (Express, Bulky): mọi số so với AOP — MTD, YTD, %
//    AOP, lane, nhóm khối lượng. Số tháng cắt đúng ranh giới tháng nên khớp AOP.
//  - 3 file BI THEO TUẦN (Created, Order date, GTTC): xem theo tuần, vùng lấy,
//    vùng giao, đội lấy, tấn, và toàn bộ Shopee Reverse (tab `vol` không có).
//
// SỐ TUẦN ĐỔI RA THÁNG: tuần tính vào tháng chứa ngày thứ Năm của tuần (quy
// ước ISO). Tuần vắt qua hai tháng nên tổng tháng quy từ tuần chỉ là gần đúng;
// giao diện ghi rõ chỗ nào dùng cách này.

export const CHANNEL_LABEL: Record<Channel, string> = {
  SPB: "Shopee Bulky",
  SPE: "Shopee Express",
  SPR: "Shopee Reverse",
};

export interface ChannelBiz {
  /** Số tháng lấy từ tab `vol` (chuẩn) hay quy từ số tuần (gần đúng). */
  monthBasis: "monthly" | "weekly";
  /** Theo `months` của payload. */
  mCreated: number[];
  mGtc: number[];
  /** 12 tháng của năm. null = chưa có mục tiêu. */
  aop: (number | null)[];
  aopRevised: (number | null)[];
  /** FC Created theo tháng; tháng đang chạy là FC luỹ kế tới ngày chốt. */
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
    prevPerDay: number | null;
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
    /** month × band, GTTC. */
    gtc: number[][];
    aop: (number | null)[][];
    /** month × band, tấn GTTC (quy từ tuần). */
    tan: number[][];
    /** month × band, đơn GTTC quy từ tuần — mẫu số khi tính kg/đơn. */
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
  monthlySource: DataSource;
  aggSource: AggSource;
  fcSource: FcSource;
  sourceUrl: string;
  ch: Record<Channel, ChannelBiz>;
}

const GEO = ["HN", "HCM", "Tỉnh"] as const;
/** "Cross metro *" là biến thể ghi chú của "Cross metro" — gộp làm một. */
const laneOf = (l: string) => l.replace(/\s*\*$/, "");
const cityOf = (region: string) => (region === "HNO" ? "HN" : region === "HCM" ? "HCM" : "Tỉnh");

/** Tuần (thứ 2) → tháng chứa thứ Năm của tuần. */
function monthOfWeek(week: string): string {
  const d = new Date(`${week}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3);
  return d.toISOString().slice(0, 7);
}

function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const daysInMonth = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return new Date(Date.UTC(y, mm, 0)).getUTCDate();
};

function sumBy(rows: VolAgg[], key: (r: VolAgg) => string, val: (r: VolAgg) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + val(r));
  return m;
}

function buildChannel(
  ch: Channel,
  ds: BizDataset,
  vol: VolAgg[],
  months: string[],
  weeks: string[],
  dataThrough: string,
  fc: FcSet,
): ChannelBiz {
  const mine = vol.filter((r) => r.ch === ch);
  const pick = (source: VolAgg["source"], dim: string) =>
    mine.filter((r) => r.source === source && r.dim === dim);

  // ---- Tuần ----
  const wk = (source: VolAgg["source"]) => {
    const m = sumBy(pick(source, "ALL"), (r) => r.week, (r) => r.vol);
    return weeks.map((w) => m.get(w) ?? 0);
  };
  const scope = ch === "SPR" ? null : ch;
  const weekFc = (kind: FcKind) =>
    weeks.map((w) => {
      if (!scope) return null;
      let s = 0;
      for (let i = 0; i < 7; i++) {
        const day = addDays(w, i);
        const v = fc.day(scope, day, kind);
        if (v === undefined) return null;
        s += v;
      }
      return s;
    });
  const wFc = weekFc("assigned");
  const wFcOrder = weekFc("orderdate");

  // ---- Tháng quy từ tuần (Reverse, vùng, đội, tấn) ----
  const byMonth = (rows: VolAgg[], val: (r: VolAgg) => number = (r) => r.vol) => {
    const m = sumBy(rows, (r) => monthOfWeek(r.week), val);
    return months.map((mo) => m.get(mo) ?? 0);
  };
  const grid = (rows: VolAgg[], cols: readonly string[], colOf: (r: VolAgg) => string, val: (r: VolAgg) => number = (r) => r.vol) =>
    months.map((mo) =>
      cols.map((c) =>
        rows.filter((r) => monthOfWeek(r.week) === mo && colOf(r) === c).reduce((a, r) => a + val(r), 0),
      ),
    );

  const geoPick = grid(pick("created", "PICK_REGION"), GEO, (r) => cityOf(r.value));
  const geoDeli = grid(pick("gtc", "DELI_REGION"), GEO, (r) => cityOf(r.value));

  const teamRows = pick("created", "PICK_WH_REGION");
  const teams = [...new Set(teamRows.map((r) => r.value.split("|")[0]))].sort(
    (a, b) => teamRows.filter((r) => r.value.startsWith(b + "|")).reduce((s, r) => s + r.vol, 0) -
      teamRows.filter((r) => r.value.startsWith(a + "|")).reduce((s, r) => s + r.vol, 0),
  );
  const team = {
    teams,
    rows: {
      ALL: grid(teamRows, teams, (r) => r.value.split("|")[0]),
      HN: grid(teamRows.filter((r) => cityOf(r.value.split("|")[1]) === "HN"), teams, (r) => r.value.split("|")[0]),
      HCM: grid(teamRows.filter((r) => cityOf(r.value.split("|")[1]) === "HCM"), teams, (r) => r.value.split("|")[0]),
    },
  };

  const bandKey = (v: string) => (v.includes("<15") ? "<15kg" : ">=15kg");
  const tan = grid(pick("gtc", "WEIGHT"), ["<15kg", ">=15kg"], (r) => bandKey(r.value), (r) => r.tan);
  const gtcWk = grid(pick("gtc", "WEIGHT"), ["<15kg", ">=15kg"], (r) => bandKey(r.value));

  const g25 = GTTC_2025[ch];
  const hist = (vals: number[], base: Record<string, number> = {}) => {
    const h: Record<string, number> = { ...base };
    months.forEach((mo, k) => {
      if (vals[k] > 0) h[mo] = vals[k];
    });
    return h;
  };
  const g25Hist = Object.fromEntries(g25.map((v, k) => [`2025-${String(k + 1).padStart(2, "0")}`, v]));
  const lastYear = (mo: string) => `${Number(mo.slice(0, 4)) - 1}${mo.slice(4)}`;
  const curMonth = months[months.length - 1];
  const elapsed = Number(dataThrough.slice(8, 10));
  const prevMonth = months[months.length - 2];

  if (scope) {
    // ---- Tháng chuẩn từ tab vol ----
    const series = monthlySeries(ds, scope);
    const at = (mo: string) => series.find((p) => p.month === mo);
    const mCreated = months.map((mo) => at(mo)?.created ?? 0);
    const mGtc = months.map((mo) => at(mo)?.gtc ?? 0);
    const prog = scopeProgress(ds, scope);
    const year = curMonth.slice(0, 4);
    const all12 = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
    const gNow = mGtc[mGtc.length - 1];
    const perDay = gNow / Math.max(1, elapsed);
    const prevPerDay = prevMonth ? mGtc[mGtc.length - 2] / daysInMonth(prevMonth) : null;
    const gHist = hist(mGtc, g25Hist);
    const g25m = gHist[lastYear(curMonth)];
    const fcAll = fc.month(scope, curMonth, "orderdate");
    const fcPart = fc.month(scope, curMonth, "orderdate", { through: dataThrough });
    const bands = monthlyByBand(ds, scope);
    const lanes = [...new Set(LANE_ORDER.map(laneOf))].filter((l) =>
      ds.rows.some((r) => r.scope === scope && laneOf(r.lane) === l && r.created > 0),
    );
    return {
      monthBasis: "monthly",
      mCreated,
      mGtc,
      aop: all12.map((mo) => aopFor(scope, mo) ?? null),
      aopRevised: all12.map((mo) => aopRevisedFor(scope, mo) ?? null),
      fc: months.map((mo) =>
        fc.month(scope, mo, "assigned", mo === curMonth ? { through: dataThrough } : {}) ?? null,
      ),
      gHist,
      cHist: hist(mCreated),
      mtd: {
        gtc: gNow,
        mom: prevPerDay ? perDay / prevPerDay - 1 : null,
        yoy: g25m ? perDay / (g25m / daysInMonth(curMonth)) - 1 : null,
        aop: prog.mtd.target || null,
        completion: prog.mtd.target ? prog.mtd.completion : null,
        pace: fcAll && fcPart ? fcPart / fcAll : elapsed / daysInMonth(curMonth),
        perDay,
        prevPerDay,
      },
      ytd: { gtc: prog.ytd.gtc, target: prog.ytd.target || null, completion: prog.ytd.target ? prog.ytd.completion : null },
      wCreated: wk("created"),
      wOrder: wk("orderdate"),
      wGtc: wk("gtc"),
      wFc,
      wFcOrder,
      geoPick,
      geoDeli,
      weight: {
        bands: WEIGHT_ORDER.map((b) => (scope === "SPB" ? (b === "<15kg" ? "10–15kg" : "15kg++") : b === "<15kg" ? "<15kg" : "≥15kg")),
        gtc: months.map((mo) => WEIGHT_ORDER.map((b) => bands.find((p) => p.month === mo)?.bands.find((x) => x.band === b)?.gtc ?? 0)),
        aop: months.map((mo) => WEIGHT_ORDER.map((b) => aopFor(scope, mo, b) ?? null)),
        tan,
        gtcWk,
      },
      lane: {
        lanes,
        rows: months.map((mo) => lanes.map((l) => ds.rows.filter((r) => r.scope === scope && r.month === mo && laneOf(r.lane) === l).reduce((a, r) => a + r.created, 0))),
      },
      team,
    };
  }

  // ---- Shopee Reverse: chỉ có số tuần ----
  const mGtc = byMonth(pick("gtc", "ALL"));
  const mCreated = byMonth(pick("created", "ALL"));
  const laneNames = [...new Set(pick("created", "LANE").map((r) => laneOf(r.value)))].sort(
    (a, b) => LANE_ORDER.indexOf(a as never) - LANE_ORDER.indexOf(b as never),
  );
  const ytdG = mGtc.reduce((a, b) => a + b, 0);
  const gNow = mGtc[mGtc.length - 1];
  const prev = mGtc[mGtc.length - 2];
  // Tháng quy từ tuần chưa chắc đủ ngày — ước số ngày đã có bằng số tuần × 7.
  // Tuần cuối có thể chưa đủ 7 ngày: chỉ tính tới ngày chốt.
  const daysCovered = (mo: string) =>
    weeks
      .filter((w) => monthOfWeek(w) === mo)
      .reduce((a, w) => {
        const span = (Date.parse(`${dataThrough}T00:00:00Z`) - Date.parse(`${w}T00:00:00Z`)) / 864e5 + 1;
        return a + Math.max(0, Math.min(7, span));
      }, 0);
  const perDay = gNow / Math.max(1, daysCovered(curMonth));
  const prevPerDay = prevMonth ? prev / Math.max(1, daysCovered(prevMonth)) : null;
  const gHist = hist(mGtc, g25Hist);
  const g25m = gHist[lastYear(curMonth)];
  return {
    monthBasis: "weekly",
    mCreated,
    mGtc,
    aop: Array(12).fill(null),
    aopRevised: Array(12).fill(null),
    fc: months.map(() => null),
    gHist,
    cHist: hist(mCreated),
    mtd: {
      gtc: gNow,
      mom: prevPerDay ? perDay / prevPerDay - 1 : null,
      yoy: g25m ? perDay / (g25m / daysInMonth(curMonth)) - 1 : null,
      aop: null,
      completion: null,
      pace: elapsed / daysInMonth(curMonth),
      perDay,
      prevPerDay,
    },
    ytd: { gtc: ytdG, target: null, completion: null },
    wCreated: wk("created"),
    wOrder: wk("orderdate"),
    wGtc: wk("gtc"),
    wFc,
    wFcOrder,
    geoPick,
    geoDeli,
    weight: { bands: ["<15kg", "≥15kg"], gtc: gtcWk, aop: months.map(() => [null, null]), tan, gtcWk },
    lane: { lanes: laneNames, rows: grid(pick("created", "LANE"), laneNames, (r) => laneOf(r.value)) },
    team,
  };
}

async function build(): Promise<BizV2Payload> {
  const [ds, agg, fc] = await Promise.all([getBizDataset(), getAggData(), getFcData()]);
  const dataThrough = ds.source.dataThrough;
  const months = ds.months.filter((m) => m <= dataThrough.slice(0, 7));
  const weeks = [...new Set(agg.vol.map((r) => r.week))].sort();
  // Tuần đủ 7 ngày: chủ nhật của tuần không quá ngày chốt của nguồn tuần.
  const lastAgg = agg.source.lastWeek.gtc ?? weeks[weeks.length - 1];
  const full = weeks.filter((w) => addDays(w, 6) <= dataThrough && w <= (lastAgg ?? w));
  const ch = {} as Record<Channel, ChannelBiz>;
  for (const c of ["SPB", "SPE", "SPR"] as Channel[]) ch[c] = buildChannel(c, ds, agg.vol, months, weeks, dataThrough, fc);
  return {
    months,
    weeks,
    lastFullWeek: full[full.length - 1] ?? null,
    dataThrough,
    monthlySource: ds.source,
    aggSource: agg.source,
    fcSource: fc.source,
    sourceUrl: BIZ_SOURCE_URL,
    ch,
  };
}

/** Payload đã gộp sẵn, cache 1 giờ: dựng lại từ ~35 nghìn dòng mỗi request thì phí. */
export const buildBizV2Payload = unstable_cache(build, ["biz-v2.3"], { revalidate: 3600, tags: ["sheet"] });
