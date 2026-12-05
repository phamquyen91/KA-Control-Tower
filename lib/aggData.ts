import "server-only";

import { fetchDestTabs } from "./sheetSource";
import type { SheetRows } from "./sheetParse";
import { AGG_CP, AGG_DATA_THROUGH, AGG_LAST_WEEK, AGG_SNAPSHOT_AT, AGG_VOL } from "./snapshot/agg";

// Số đã gộp từ các file BI (3 file sản lượng tuần + file "CP OPR ODR").
//
// Apps Script (scripts/apps-script/Code.gs) gộp mỗi sáng và ghi vào 3 tab của
// sheet đích: agg_vol_wk, agg_cp, agg_meta. Web đọc 3 tab đó. Chưa có tab (chưa
// cài script) hoặc đọc lỗi thì rơi về bản chụp lib/snapshot/agg.ts — bản chụp
// được gộp bằng CHÍNH file Code.gs nên hai đường không lệch nhau.

export type Channel = "SPB" | "SPE" | "SPR";
export const CHANNELS: Channel[] = ["SPB", "SPE", "SPR"];
export const CHANNEL_OF_CLIENT: Record<string, Channel> = {
  "3892833": "SPB",
  "18692": "SPE",
  "224845": "SPR",
};

export type VolSource = "created" | "orderdate" | "gtc";

export interface VolAgg {
  /** Thứ 2 đầu tuần, YYYY-MM-DD. */
  week: string;
  ch: Channel;
  source: VolSource;
  dim: string;
  value: string;
  vol: number;
  /** Tấn (weight_tan). */
  tan: number;
}

export interface CpAgg {
  /** "CP 9.9" */
  period: string;
  /** CP = ngày campaign; baseline = bình quân 7 ngày thường. */
  type: "CP" | "baseline";
  day: "D0" | "D+1";
  ch: Channel;
  metric: "vol_created" | "opr" | "odr";
  dim: "ALL" | "REGION" | "SELLER" | "WH";
  value: string;
  /** Số đơn trong mẫu (với vol_created là số đơn tạo). */
  n: number;
  /** Số đơn đúng hạn (0 với vol_created). */
  ok: number;
}

export interface AggSource {
  kind: "live" | "snapshot";
  /** Ngày đọc (live) hoặc ngày tạo bản chụp. */
  asOf: string;
  /** Số trong file BI chốt tới ngày này (YYYY-MM-DD). */
  dataThrough: string;
  /** Tuần mới nhất có số của từng nguồn sản lượng. */
  lastWeek: Partial<Record<VolSource, string>>;
  /** Live lỗi hoặc chưa cài Apps Script nên đang dùng bản chụp. */
  reason: string | null;
}

export interface AggData {
  vol: VolAgg[];
  cp: CpAgg[];
  source: AggSource;
}

/** Ô ngày có thể về dạng chuỗi "2026-01-05", "1/5/2026" hoặc serial — quy về ISO. */
function isoCell(v: unknown): string {
  if (typeof v === "number") {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5);
    return d.toISOString().slice(0, 10);
  }
  const s = String(v ?? "").trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  return s.slice(0, 10);
}

const n = (v: unknown) => (typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, "")) || 0);

function parseVol(rows: SheetRows | (string | number)[][], withHeader: boolean): VolAgg[] {
  const out: VolAgg[] = [];
  for (const r of withHeader ? rows.slice(1) : rows) {
    const ch = CHANNEL_OF_CLIENT[String(r[1] ?? "").trim()];
    if (!ch) continue;
    out.push({
      week: isoCell(r[0]),
      ch,
      source: String(r[2]) as VolSource,
      dim: String(r[3]),
      value: String(r[4]),
      vol: n(r[5]),
      tan: n(r[6]),
    });
  }
  return out;
}

function parseCp(rows: SheetRows | (string | number)[][], withHeader: boolean): CpAgg[] {
  const out: CpAgg[] = [];
  for (const r of withHeader ? rows.slice(1) : rows) {
    const ch = CHANNEL_OF_CLIENT[String(r[3] ?? "").trim()];
    if (!ch) continue;
    const type = String(r[1]) === "baseline" ? "baseline" : "CP";
    out.push({
      period: String(r[0]).trim(),
      type,
      // Ngày nền ghi là "D0 (avg 7d)" — quy về D0, cột type đã phân biệt.
      day: String(r[2]).startsWith("D+1") ? "D+1" : "D0",
      ch,
      metric: String(r[4]) as CpAgg["metric"],
      dim: String(r[5]) as CpAgg["dim"],
      value: String(r[6]),
      n: n(r[7]),
      ok: n(r[8]),
    });
  }
  return out;
}

function snapshot(reason: string | null): AggData {
  return {
    vol: parseVol(AGG_VOL, false),
    cp: parseCp(AGG_CP, false),
    source: { kind: "snapshot", asOf: AGG_SNAPSHOT_AT, dataThrough: AGG_DATA_THROUGH, lastWeek: AGG_LAST_WEEK, reason },
  };
}

/** Bộ số gộp cho một lần dựng payload. Payload được cache ở tầng trên. */
export async function getAggData(): Promise<AggData> {
  if (!process.env.GOOGLE_SA_KEY) return snapshot(null);
  try {
    const tabs = await fetchDestTabs(["agg_vol_wk", "agg_cp", "agg_meta"]);
    if (tabs.agg_vol_wk.length < 2 || tabs.agg_cp.length < 2) {
      throw new Error("Sheet đích chưa có tab agg_vol_wk / agg_cp (Apps Script gộp số chưa chạy)");
    }
    const meta = Object.fromEntries(tabs.agg_meta.slice(1).map((r) => [String(r[0]), r[1]]));
    return {
      vol: parseVol(tabs.agg_vol_wk, true),
      cp: parseCp(tabs.agg_cp, true),
      source: {
        kind: "live",
        asOf: String(meta.refreshed_at ?? "").slice(0, 10),
        // Bản gộp cũ chưa có data_through: lùi về hôm trước ngày gộp.
        dataThrough: meta.data_through
          ? isoCell(meta.data_through)
          : new Date(Date.parse(`${String(meta.refreshed_at ?? "").slice(0, 10)}T00:00:00Z`) - 864e5).toISOString().slice(0, 10),
        lastWeek: {
          created: isoCell(meta.last_week_created),
          orderdate: isoCell(meta.last_week_orderdate),
          gtc: isoCell(meta.last_week_gtc),
        },
        reason: null,
      },
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error("[aggData] rơi về bản chụp:", reason);
    return snapshot(reason);
  }
}
