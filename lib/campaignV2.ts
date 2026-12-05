import "server-only";

import { unstable_cache } from "next/cache";
import { getAggData, type AggSource, type CpAgg } from "./aggData";
import { getBizDataset } from "./bizData";
import { SETTLE_DAYS } from "./campaignData";
import { campaignDate } from "./sheetParse";
import { getFcData, type FcSet, type FcSource } from "./fcData";
import type { DataScope } from "./tabs";

// Payload page "Campaign Shopee" (bản dựng theo mock-up v3), từ file BI
// "CP OPR ODR" đã gộp (agg_cp):
//  - vol_created: đơn TẠO trong ngày D / D+1 / ngày thường (bình quân 7 ngày).
//  - opr: mẫu theo ngày hẹn lấy (order date) — n = mọi đơn hẹn lấy ngày đó.
//  - odr: mẫu theo ngày tới hạn giao (deadline).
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

export interface CampaignCh {
  vol: ByDay<(number | null)[]>;
  fc: { D0: (number | null)[]; D1: (number | null)[] };
  volSeller: Breakdown<number>;
  volRegion: Breakdown<number>;
  opr: { all: ByDay<(Rate | null)[]>; seller: Breakdown<Rate | null>; region: Breakdown<Rate | null>; wh: Breakdown<Rate | null> };
  odr: { all: ByDay<(Rate | null)[]>; seller: Breakdown<Rate | null>; region: Breakdown<Rate | null>; wh: Breakdown<Rate | null> };
}

export interface CampaignV2Payload {
  periods: string[];
  /** Ngày D của từng kỳ, YYYY-MM-DD. */
  d0: string[];
  /** Chỉ số kỳ cùng tên năm trước trong `periods`; -1 khi chưa có (YoY tự bật). */
  ly: number[];
  /** Kỳ đã đủ SETTLE_DAYS ngày sau D+1: ODR/OPR mới đáng tin. */
  settled: boolean[];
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

function buildCh(ch: DataScope, cp: CpAgg[], periods: string[], d0: string[], fc: FcSet): CampaignCh {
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
    region: bd(metric, "REGION", rate),
    wh: bd(metric, "WH", rate),
  });
  return {
    vol: allDay("vol_created", volOf),
    fc: {
      // Đơn TẠO so FC Assigned (số tạo) — KA chốt 05/12/2026.
      D0: d0.map((d) => (d ? (fc.day(ch, d, "assigned") ?? null) : null)),
      D1: d0.map((d) => (d ? (fc.day(ch, addDays(d, 1), "assigned") ?? null) : null)),
    },
    volSeller: bd("vol_created", "SELLER", (r) => (r ? r.n : 0), SELLER_ORDER),
    volRegion: bd("vol_created", "REGION", (r) => (r ? r.n : 0)),
    opr: ops("opr"),
    odr: ops("odr"),
  };
}

async function build(): Promise<CampaignV2Payload> {
  const [agg, ds, fc] = await Promise.all([getAggData(), getBizDataset(), getFcData()]);
  const dataThrough = ds.source.dataThrough;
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
  return {
    periods,
    d0,
    ly: d0.map((d) => d0.indexOf(prevD(d))),
    settled: d0.map((d) => addDays(d, 1 + SETTLE_DAYS) <= dataThrough),
    dataThrough,
    settleDays: SETTLE_DAYS,
    aggSource: agg.source,
    fcSource: fc.source,
    ch: { SPB: buildCh("SPB", agg.cp, periods, d0, fc), SPE: buildCh("SPE", agg.cp, periods, d0, fc) },
  };
}

export const buildCampaignV2Payload = unstable_cache(build, ["campaign-v2.2"], { revalidate: 3600, tags: ["sheet"] });
