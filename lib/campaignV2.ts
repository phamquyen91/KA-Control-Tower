import "server-only";

import { unstable_cache } from "next/cache";
import { getAggData, type AggSource, type CpAgg } from "./aggData";
import { SETTLE_DAYS } from "./campaignData";
import { campaignDate } from "./sheetParse";
import { getFcData, type FcSet, type FcSource } from "./fcData";
import { TEAM_WEIGHT_D0 } from "./campaignWeight";
import type { DataScope } from "./tabs";

// Payload page "Campaign Shopee" (bản dựng theo mock-up v4), từ file BI
// "CP OPR ODR" đã gộp (agg_cp):
//  - vol_created: đơn TẠO trong ngày D / D+1 / ngày thường (bình quân 7 ngày).
//  - opr = 1st-PU OT: mẫu theo ngày hẹn lấy (order date) — n = mọi đơn hẹn lấy ngày đó.
//  - odr = 1st-Deli OT: mẫu theo ngày tới hạn giao (deadline).
// Mỗi chỉ số giữ n và ok để giao diện tự chia sau khi cộng.

export interface Rate {
  n: number;
  ok: number;
}

type ByDay<T> = { D0: T; D1: T; base: T };

export interface Breakdown<T> {
  keys: string[];
  /** [kỳ][key] */
  D0: T[][];
  D1: T[][];
  base: T[][];
}

/** Ngày D theo tỉnh, [kỳ][tỉnh] theo thứ tự `provinces`; kỳ chưa có chiều tỉnh là null. */
export interface ProvinceData {
  /** Đơn tạo theo tỉnh lấy. */
  vol: (number[] | null)[];
  /** 1st-PU theo tỉnh lấy. */
  opr: (Rate[] | null)[];
  /** 1st-Deli theo tỉnh giao; n = đơn tới hạn giao. */
  odr: (Rate[] | null)[];
  /** Tuyến có đơn: [tỉnh lấy, tỉnh giao, đơn tới hạn giao]. */
  od: [number, number, number][][];
}

/** Bulky ngày D theo nhóm [10–15kg, 15kg++]. */
export interface WeightData {
  vol: ([number, number] | null)[];
  /** bi: file BI; team: chép từ report team, cách đếm khác BI. */
  from: ("bi" | "team" | null)[];
  fc: ([number, number] | null)[];
  opr: ([Rate, Rate] | null)[];
  odr: ([Rate, Rate] | null)[];
}

export interface CampaignCh {
  vol: ByDay<(number | null)[]>;
  fc: { D0: (number | null)[]; D1: (number | null)[] };
  volSeller: Breakdown<number>;
  opr: { all: ByDay<(Rate | null)[]>; seller: Breakdown<Rate | null>; wh: Breakdown<Rate | null> };
  odr: { all: ByDay<(Rate | null)[]>; seller: Breakdown<Rate | null>; wh: Breakdown<Rate | null> };
  prov: ProvinceData;
  /** Chỉ có với Bulky. */
  weight: WeightData | null;
}

export interface CampaignV2Payload {
  periods: string[];
  /** Ngày D của từng kỳ, YYYY-MM-DD. */
  d0: string[];
  /** Chỉ số kỳ cùng tên năm trước trong `periods`; -1 khi chưa có (YoY tự bật). */
  ly: number[];
  /** Kỳ đã đủ SETTLE_DAYS ngày sau D+1: ODR/OPR mới đáng tin. */
  settled: boolean[];
  /** Kỳ đã diễn ra nhưng file BI chưa nạp, vd ["12.12"]. */
  missing: string[];
  provinces: string[];
  dataThrough: string;
  settleDays: number;
  aggSource: AggSource;
  fcSource: FcSource;
  ch: Record<"SPB" | "SPE", CampaignCh>;
}

const SELLER_ORDER = ["VIP", "VIP FFM", "Normal", "WH", "Không rõ"];

function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function buildCh(ch: DataScope, cp: CpAgg[], periods: string[], d0: string[], fc: FcSet, provinces: string[]): CampaignCh {
  const mine = cp.filter((r) => r.ch === ch);
  const idx = new Map<string, CpAgg>();
  for (const r of mine) idx.set([r.period, r.type, r.day, r.metric, r.dim, r.value].join("|"), r);
  const get = (p: string, type: CpAgg["type"], day: CpAgg["day"], metric: CpAgg["metric"], dim: CpAgg["dim"], value: string) =>
    idx.get([p, type, day, metric, dim, value].join("|"));
  const rate = (r?: CpAgg): Rate | null => (r && r.n > 0 ? { n: r.n, ok: r.ok } : null);

  const keysOf = (metric: CpAgg["metric"], dim: CpAgg["dim"], order?: string[]) => {
    const tot = new Map<string, number>();
    for (const r of mine) if (r.metric === metric && r.dim === dim && r.type === "CP") tot.set(r.value, (tot.get(r.value) ?? 0) + r.n);
    const keys = [...tot.keys()];
    return order
      ? keys.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
      : keys.sort((a, b) => (tot.get(b) ?? 0) - (tot.get(a) ?? 0));
  };
  function bd<T>(metric: CpAgg["metric"], dim: CpAgg["dim"], val: (r?: CpAgg) => T, order?: string[]): Breakdown<T> {
    const keys = keysOf(metric, dim, order);
    const mk = (type: CpAgg["type"], day: CpAgg["day"]) => periods.map((p) => keys.map((k) => val(get(p, type, day, metric, dim, k))));
    return { keys, D0: mk("CP", "D0"), D1: mk("CP", "D+1"), base: mk("baseline", "D0") };
  }
  const allDay = <T,>(metric: CpAgg["metric"], val: (r?: CpAgg) => T): ByDay<T[]> => ({
    D0: periods.map((p) => val(get(p, "CP", "D0", metric, "ALL", "ALL"))),
    D1: periods.map((p) => val(get(p, "CP", "D+1", metric, "ALL", "ALL"))),
    base: periods.map((p) => val(get(p, "baseline", "D0", metric, "ALL", "ALL"))),
  });
  const volOf = (r?: CpAgg) => (r ? r.n : null);
  const ops = (metric: "opr" | "odr") => ({
    all: allDay(metric, rate),
    seller: bd(metric, "SELLER", rate, SELLER_ORDER),
    wh: bd(metric, "WH", rate),
  });
  const rate0 = (r?: CpAgg): Rate => ({ n: r?.n ?? 0, ok: r?.ok ?? 0 });
  const hasProv = new Set(mine.filter((r) => r.dim === "PROVINCE").map((r) => `${r.period}|${r.metric}`));
  const provOf = <T,>(metric: CpAgg["metric"], val: (r?: CpAgg) => T): (T[] | null)[] =>
    periods.map((p) => (hasProv.has(`${p}|${metric}`) ? provinces.map((v) => val(get(p, "CP", "D0", metric, "PROVINCE", v))) : null));
  const at = new Map(provinces.map((p, q) => [p, q]));
  const od: ProvinceData["od"] = periods.map(() => []);
  for (const r of mine) {
    if (r.dim !== "OD") continue;
    const [a, b] = r.value.split("|").map((v) => at.get(v));
    if (a != null && b != null) od[periods.indexOf(r.period)].push([a, b, r.n]);
  }
  const weight = (): WeightData => {
    const bi = <T,>(p: string, metric: CpAgg["metric"], val: (r?: CpAgg) => T): [T, T] | null => {
      const key = (band: string) => mine.find((r) => r.dim === "WEIGHT" && r.value.endsWith(band))?.value;
      const lo = key("<15kg"),
        hi = key(">=15kg");
      const a = lo && get(p, "CP", "D0", metric, "WEIGHT", lo),
        b = hi && get(p, "CP", "D0", metric, "WEIGHT", hi);
      return a && b ? [val(a), val(b)] : null;
    };
    const vol = periods.map((p) => bi(p, "vol_created", (r) => r?.n ?? 0));
    return {
      vol: vol.map((v, k) => v ?? TEAM_WEIGHT_D0[d0[k]] ?? null),
      from: vol.map((v, k) => (v ? "bi" : TEAM_WEIGHT_D0[d0[k]] ? "team" : null)),
      fc: d0.map((d) => {
        const a = fc.day(ch, d, "assigned", "<15kg"),
          b = fc.day(ch, d, "assigned", ">=15kg");
        return a != null && b != null ? [a, b] : null;
      }),
      opr: periods.map((p) => bi(p, "opr", rate0)),
      odr: periods.map((p) => bi(p, "odr", rate0)),
    };
  };
  return {
    vol: allDay("vol_created", volOf),
    fc: {
      // Đơn TẠO so FC Assigned (số tạo) — KA chốt 05/12/2026.
      D0: d0.map((d) => (d ? (fc.day(ch, d, "assigned") ?? null) : null)),
      D1: d0.map((d) => (d ? (fc.day(ch, addDays(d, 1), "assigned") ?? null) : null)),
    },
    volSeller: bd("vol_created", "SELLER", (r) => (r ? r.n : 0), SELLER_ORDER),
    opr: ops("opr"),
    odr: ops("odr"),
    prov: { vol: provOf("vol_created", (r) => r?.n ?? 0), opr: provOf("opr", rate0), odr: provOf("odr", rate0), od },
    weight: ch === "SPB" ? weight() : null,
  };
}

async function build(): Promise<CampaignV2Payload> {
  const [agg, fc] = await Promise.all([getAggData(), getFcData()]);
  // Ngày chốt lấy từ file BI (không còn đọc sheet dest).
  const dataThrough = agg.source.dataThrough;
  const year = Number(dataThrough.slice(0, 4));
  const labels = [...new Set(agg.cp.map((r) => r.period))];
  // Nhãn có thể kèm năm ("CP 11.11/2027") khi file BI có cột year; không có
  // thì coi là năm của ngày chốt dữ liệu.
  const yearOf = (p: string) => Number(/\/(\d{4})$/.exec(p)?.[1] ?? year);
  const dated = labels
    .map((p) => ({ p, d: campaignDate(p, yearOf(p)) ?? "" }))
    .filter((x) => x.d)
    .sort((a, b) => a.d.localeCompare(b.d));
  const periods = dated.map((x) => x.p);
  const d0 = dated.map((x) => x.d);
  const prevD = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
  const provinces = [...new Set(agg.cp.filter((r) => r.dim === "PROVINCE" && r.value !== "?").map((r) => r.value))].sort((a, b) => a.localeCompare(b, "vi"));
  const lastD = d0.at(-1) ?? "";
  const y0 = Number(lastD.slice(0, 4));
  const missing = [y0, y0 + 1]
    .flatMap((y) => Array.from({ length: 12 }, (_, m) => ({ l: `${m + 1}.${m + 1}`, d: `${y}-${String(m + 1).padStart(2, "0")}-${String(m + 1).padStart(2, "0")}` })))
    .filter((x) => lastD && x.d > lastD && x.d <= dataThrough)
    .map((x) => x.l);
  return {
    periods,
    d0,
    missing,
    provinces,
    ly: d0.map((d) => d0.indexOf(prevD(d))),
    settled: d0.map((d) => addDays(d, 1 + SETTLE_DAYS) <= dataThrough),
    dataThrough,
    settleDays: SETTLE_DAYS,
    aggSource: agg.source,
    fcSource: fc.source,
    ch: { SPB: buildCh("SPB", agg.cp, periods, d0, fc, provinces), SPE: buildCh("SPE", agg.cp, periods, d0, fc, provinces) },
  };
}

export const buildCampaignV2Payload = unstable_cache(build, ["campaign-v3.0"], { revalidate: 3600, tags: ["sheet"] });
