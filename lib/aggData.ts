import "server-only";

import { fetchSheetTabs } from "./sheetSource";
import { TOWER_SHEETS } from "./towerSheets";
import type { SheetRows } from "./sheetParse";
import { AGG_CP, AGG_DATA_THROUGH, AGG_LAST_WEEK, AGG_SNAPSHOT_AT, AGG_VOL } from "./snapshot/agg";

// Số đã gộp từ các file BI (3 file sản lượng tuần + file "CP OPR ODR").
//
// Apps Script (scripts/apps-script/Code.gs) gộp mỗi sáng, mỗi nguồn ghi vào
// sheet Tower riêng (lib/towerSheets.ts): 3 sheet vol có tab agg_vol_wk, sheet
// CP có tab agg_cp, mỗi sheet thêm tab agg_meta. Web đọc 4 sheet song song.
// Thiếu tab hoặc đọc lỗi thì rơi về bản chụp lib/snapshot/agg.ts — bản chụp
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
export function isoCell(v: unknown): string {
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

type Meta = Record<string, string | number | undefined>;

async function readTower(source: keyof typeof TOWER_SHEETS, tab: string): Promise<{ rows: SheetRows; meta: Meta }> {
  const t = await fetchSheetTabs(TOWER_SHEETS[source], [tab, "agg_meta"]);
  if (t[tab].length < 2) throw new Error(`Sheet Tower – ${source} chưa có tab ${tab} (Apps Script gộp số chưa chạy)`);
  return { rows: t[tab], meta: Object.fromEntries(t.agg_meta.slice(1).map((r) => [String(r[0]), r[1] as string | number])) };
}

/** Bộ số gộp cho một lần dựng payload. Payload được cache ở tầng trên. */
export async function getAggData(): Promise<AggData> {
  if (!process.env.GOOGLE_SA_KEY) return snapshot(null);
  try {
    const [created, orderdate, gtc, cp] = await Promise.all([
      readTower("created", "agg_vol_wk"),
      readTower("orderdate", "agg_vol_wk"),
      readTower("gtc", "agg_vol_wk"),
      readTower("cp", "agg_cp"),
    ]);
    const metas = [created, orderdate, gtc, cp].map((x) => x.meta);
    const earliest = (key: string) =>
      metas.map((m) => String(m[key] ?? "").slice(0, 10)).filter(Boolean).sort()[0] ?? "";
    // Cả bộ chỉ chốt tới ngày của nguồn CHẬM nhất, và tính là đọc lúc nguồn cũ nhất được gộp.
    const asOf = earliest("refreshed_at");
    // data_through do Apps Script suy từ giờ sửa file BI − 1 ngày. Giờ sửa có thể
    // nhảy mà không có số mới (vd script của BI ghi log ABORT mỗi sáng), nên chặn
    // trên bằng ngày cuối của khối cuối: Chủ nhật của tuần, hoặc cuối tháng nếu
    // BI tách tuần ở ngày 01.
    const bucketEnd = (b: string) => {
      const d = new Date(`${b}T00:00:00Z`);
      const sun = new Date(d.getTime() + ((7 - d.getUTCDay()) % 7) * 864e5);
      const eom = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      return (sun < eom ? sun : eom).toISOString().slice(0, 10);
    };
    const through = [created, orderdate, gtc]
      .flatMap((x) => [
        x.meta.data_through ? isoCell(x.meta.data_through) : "",
        x.meta.last_week ? bucketEnd(isoCell(x.meta.last_week)) : "",
      ])
      .concat(cp.meta.data_through ? [isoCell(cp.meta.data_through)] : [])
      .filter(Boolean)
      .sort()[0];
    return {
      vol: [created, orderdate, gtc].flatMap((x) => parseVol(x.rows, true)),
      cp: parseCp(cp.rows, true),
      source: {
        kind: "live",
        asOf,
        dataThrough: through ?? new Date(Date.parse(`${asOf}T00:00:00Z`) - 864e5).toISOString().slice(0, 10),
        lastWeek: {
          created: isoCell(created.meta.last_week),
          orderdate: isoCell(orderdate.meta.last_week),
          gtc: isoCell(gtc.meta.last_week),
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
