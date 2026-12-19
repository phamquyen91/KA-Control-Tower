import type { CampaignCh, CampaignV2Payload, Rate } from "@/lib/campaignV2";

// Phép tính và hằng số của page Campaign, không có JSX.

export type Ch = "SPE" | "SPB";
export type Metric = "opr" | "odr";
export type Day = "D0" | "D1" | "base";

export const CHS: Ch[] = ["SPE", "SPB"];
export const CH_LABEL: Record<Ch, string> = { SPE: "Shopee Express", SPB: "Shopee Bulky" };
export const CH_SHORT: Record<Ch, string> = { SPE: "Express", SPB: "Bulky" };
export const CH_COLOR: Record<Ch, string> = { SPE: "#2a5fb3", SPB: "#6a3fb5" };
export const CH_TINT: Record<Ch, string> = { SPE: "#bcd2ee", SPB: "#d5c6ee" };

/** Cột opr / odr trong file BI chính là 1st-PU OT / 1st-Deli OT (KA chốt 19/12/2026). */
export const METRIC: Record<Metric, string> = { opr: "1st-PU OT", odr: "1st-Deli OT" };
/** Mục tiêu KA chốt 19/12/2026. */
export const TARGET: Record<Metric, number> = { opr: 0.97, odr: 0.95 };

export const TEAM: Record<string, string> = { AHM: "Ahamove", "BC CK": "BC cồng kềnh", "BC KD": "BC kinh doanh" };
export const WEIGHTS = ["10–15kg", "15kg++"] as const;

export type Tone = "ok" | "warn" | "bad" | "na";
/** Xanh = đạt, vàng = hụt tới 5pp, đỏ = hụt hơn 5pp. So trên số đã làm tròn 0,1pp như in ra. */
export const rateTone = (m: Metric, v: number | null): Tone =>
  v == null ? "na" : v >= TARGET[m] - 5e-4 ? "ok" : v >= TARGET[m] - 0.05 ? "warn" : "bad";
/** Đạt FC: lệch trong 10% là tốt, trong 25% là vàng. */
export const fcTone = (r: number | null): Tone => (r == null ? "na" : Math.abs(r - 1) <= 0.1 ? "ok" : Math.abs(r - 1) <= 0.25 ? "warn" : "bad");

export const rt = (r: Rate | null | undefined) => (r && r.n > 0 ? r.ok / r.n : null);
export const ratio = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? null : a / b);
export const diff = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
export const growth = (a: number | null | undefined, b: number | null | undefined) => {
  const r = ratio(a, b);
  return r == null ? null : r - 1;
};

/** Kỳ đang xem cùng các mốc so sánh. Chỉ số là vị trí trong p.periods; -1 = không có. */
export interface Ctx {
  p: CampaignV2Payload;
  i: number;
  /** Kỳ campaign liền trước. */
  j: number;
  /** Cùng kỳ năm trước. */
  y: number;
  /** Tối đa 13 kỳ tới kỳ đang xem; kỳ năm trước tự có khi nguồn có. */
  range: number[];
}

export function makeCtx(p: CampaignV2Payload, i: number): Ctx {
  const from = Math.max(0, i - 12);
  return { p, i, j: i - 1, y: p.ly[i], range: Array.from({ length: i - from + 1 }, (_, q) => from + q) };
}

const label = ({ p, i }: Ctx, k: number, sep: string) => {
  const [y, m, d] = p.d0[k].split("-");
  return `${+d}${sep}${+m}${y === p.d0[i].slice(0, 4) ? "" : `${sep}${y.slice(2)}`}`;
};
/** "11/11", kèm năm khi khác năm của kỳ đang xem. */
export const dl = (c: Ctx, k: number) => label(c, k, "/");
/** "11.11" cho trục biểu đồ. */
export const pl = (c: Ctx, k: number) => label(c, k, ".");

export const volAt = (p: CampaignV2Payload, ch: Ch | null, k: number, day: Day = "D0"): number | null => {
  if (k < 0) return null;
  if (ch) return p.ch[ch].vol[day][k];
  const a = CHS.map((c) => p.ch[c].vol[day][k]);
  return a.some((v) => v == null) ? null : a[0]! + a[1]!;
};
export const fcAt = (p: CampaignV2Payload, ch: Ch | null, k: number): number | null => {
  if (ch) return p.ch[ch].fc.D0[k];
  const a = CHS.map((c) => p.ch[c].fc.D0[k]);
  return a.some((v) => v == null) ? null : a[0]! + a[1]!;
};
export const rateAt = (c: CampaignCh, m: Metric, k: number, day: Day = "D0") => (k < 0 ? null : rt(c[m].all[day][k]));

/** Đội có tỷ lệ thấp nhất trong các đội chiếm trên 5% số đơn; chỉ có một đội thì không có gì để so. */
export function worstTeam(c: CampaignCh, m: Metric, i: number) {
  const total = c[m].all.D0[i]?.n ?? 0;
  const teams = c[m].wh.keys
    .map((k, q) => ({ name: TEAM[k] ?? k, n: c[m].wh.D0[i][q]?.n ?? 0, v: rt(c[m].wh.D0[i][q]), base: rt(c[m].wh.base[i][q]) }))
    .filter((x) => x.v != null && x.n / total > 0.05)
    .sort((a, b) => a.v! - b.v!);
  return teams.length > 1 ? teams[0] : undefined;
}

/** Ba tỉnh thấp nhất trong 15 tỉnh nhiều đơn nhất. */
export function worstProvinces(p: CampaignV2Payload, c: CampaignCh, m: Metric, i: number) {
  return (c.prov[m][i] ?? [])
    .map((r, q) => ({ name: p.provinces[q], n: r.n, v: rt(r) }))
    .sort((a, b) => b.n - a.n)
    .slice(0, 15)
    .filter((x) => x.v != null)
    .sort((a, b) => a.v! - b.v!)
    .slice(0, 3);
}
