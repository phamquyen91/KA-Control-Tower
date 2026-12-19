import "server-only";

import { fetchSheetTabs } from "./sheetSource";
import { TOWER_SHEETS } from "./towerSheets";
import { DAILY_FC, DAILY_FC_ASSIGNED, type FcKind } from "./targetData";
import type { DataScope } from "./tabs";
import type { WeightBand } from "./labels";

// FC theo ngày cho page Kinh doanh và Campaign.
//
// NGUỒN CHÍNH: tab `fc_daily` của sheet "KA SPE Control Tower V2 – FC", do Apps Script (scripts/apps-script/Fc.gs)
// bóc từ folder FC trên Drive mỗi khi folder có file mới / sửa. KA thả file FC
// tháng mới vào folder là web tự có số, không phải sửa code.
//
// DỰ PHÒNG: chưa có tab (chưa cài script) hoặc đọc lỗi thì dùng FC trong repo
// (lib/targetData.ts, sinh bằng scripts/gen-fc.py) — cùng luật bóc, đã đối
// chiếu khớp 998/998 ngày cho cả hai loại FC.
//
// Hai loại FC (KA chốt 05/12/2026):
//  - assigned  : số TẠO, so với đơn theo created date.
//  - orderdate : Pickup + Dropoff, số HẸN LẤY, so với đơn theo order date.

export interface FcRow {
  date: string;
  scope: DataScope;
  band: WeightBand | "total";
  kind: FcKind;
  value: number;
}

export interface FcSource {
  kind: "live" | "snapshot";
  asOf: string;
  /** Ngày cuối cùng có FC. */
  lastDate: string | null;
  reason: string | null;
  warnings: string[];
}

export interface FcSet {
  source: FcSource;
  /** FC một ngày (cộng các block, hoặc riêng một block). undefined = file không có ngày / block đó. */
  day(scope: DataScope, date: string, kind: FcKind, band?: WeightBand): number | undefined;
  /** FC một tháng = cộng FC ngày, tuỳ chọn cắt tới ngày `through`. */
  month(scope: DataScope, month: string, kind: FcKind, opts?: { through?: string; band?: WeightBand }): number | undefined;
}

function makeSet(rows: FcRow[], source: Omit<FcSource, "lastDate">): FcSet {
  const byDay = new Map<string, FcRow[]>();
  for (const r of rows) {
    const k = `${r.scope}|${r.kind}|${r.date}`;
    const list = byDay.get(k);
    if (list) list.push(r);
    else byDay.set(k, [r]);
  }
  const lastDate = rows.reduce<string | null>((a, r) => (a && a > r.date ? a : r.date), null);
  const day: FcSet["day"] = (scope, date, kind, band) => {
    const list = byDay.get(`${scope}|${kind}|${date}`);
    if (!list?.length) return undefined;
    if (band) return list.find((r) => r.band === band)?.value;
    const tot = list.find((r) => r.band === "total");
    return tot ? tot.value : list.reduce((a, r) => a + r.value, 0);
  };
  return {
    source: { ...source, lastDate },
    day,
    month(scope, month, kind, opts = {}) {
      const list = rows.filter(
        (r) =>
          r.scope === scope &&
          r.kind === kind &&
          r.date.startsWith(month) &&
          (!opts.through || r.date <= opts.through) &&
          (opts.band ? r.band === opts.band : true),
      );
      if (!list.length) return undefined;
      if (opts.band) return list.reduce((a, r) => a + r.value, 0);
      // Không chọn block: mỗi ngày lấy dòng "total" nếu có, không thì cộng các block
      // (FC Bulky từ T12/2026 chỉ có tổng; trước đó tách 10–15kg / 15kg+).
      const days = new Set(list.map((r) => r.date));
      let sum = 0;
      for (const d of days) sum += day(scope, d, kind) ?? 0;
      return sum;
    },
  };
}

function snapshot(reason: string | null): FcSet {
  const rows: FcRow[] = [
    ...DAILY_FC.map((r) => ({ ...r, kind: "orderdate" as const })),
    ...DAILY_FC_ASSIGNED.map((r) => ({ ...r, kind: "assigned" as const })),
  ];
  return makeSet(rows, { kind: "snapshot", asOf: "FC trong repo (lib/targetData.ts)", reason, warnings: [] });
}

const isoCell = (v: unknown) => {
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : s.slice(0, 10);
};

/** FC cho một lần dựng payload; payload được cache ở tầng trên. */
export async function getFcData(): Promise<FcSet> {
  if (!process.env.GOOGLE_SA_KEY) return snapshot(null);
  try {
    const tabs = await fetchSheetTabs(TOWER_SHEETS.fc, ["fc_daily", "fc_daily_meta"]);
    if (tabs.fc_daily.length < 2) throw new Error("Sheet Tower – FC chưa có tab fc_daily (Apps Script bóc FC chưa chạy)");
    const rows: FcRow[] = [];
    for (const r of tabs.fc_daily.slice(1)) {
      const scope = String(r[1]).trim();
      const kind = String(r[3]).trim();
      const value = typeof r[4] === "number" ? r[4] : Number(r[4]);
      if ((scope !== "SPB" && scope !== "SPE") || (kind !== "assigned" && kind !== "orderdate") || !isFinite(value)) continue;
      rows.push({ date: isoCell(r[0]), scope, band: String(r[2]).trim() as FcRow["band"], kind, value });
    }
    const meta = tabs.fc_daily_meta.slice(1);
    return makeSet(rows, {
      kind: "live",
      asOf: String(meta.find((m) => m[0] === "refreshed_at")?.[1] ?? "").slice(0, 10),
      reason: null,
      warnings: meta.filter((m) => m[0] === "warning").map((m) => String(m[1])),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error("[fcData] rơi về FC trong repo:", reason);
    return snapshot(reason);
  }
}
