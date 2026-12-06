import "server-only";

import type { Channel } from "./aggData";
import type { WeightBand } from "./labels";
import { fetchSheetTabs } from "./sheetSource";
import { TOWER_SHEETS } from "./towerSheets";
import { AOP_RAW, AOP_REVISED_RAW, type TargetTuple } from "./targetData";

// AOP (mục tiêu sản lượng theo tháng, đối chiếu GTTC) cho page Kinh doanh.
//
// NGUỒN CHÍNH: tab `aop_monthly` của sheet "KA SPE Control Tower V2 – AOP", do Apps Script
// (scripts/apps-script/Aop.gs) bóc từ folder AOP trên Drive
// (1XWhSuOdOqk7BNaWzlR5fveWpelPmrKsN). KA thả bản AOP mới (năm mới, bản
// hiệu chỉnh) vào folder là web tự có số, không phải sửa code.
//
// DỰ PHÒNG: chưa có tab hoặc đọc lỗi thì dùng hai bảng trong lib/targetData.ts
// (AOP 2026 + H2 revised, đã đối chiếu khớp với sheet ngày 05/12/2026).
//
// Hai loại:
//  - aop     : AOP chính — mọi ô % AOP, MTD, YTD.
//  - revised : bản hiệu chỉnh — CHỈ vẽ thêm một đường phụ trên chart GTTC.

export type AopKind = "aop" | "revised";

export interface AopSource {
  kind: "live" | "snapshot";
  asOf: string;
  /** Các năm có AOP chính. */
  years: string[];
  reason: string | null;
  warnings: string[];
}

export interface AopSet {
  source: AopSource;
  /** Mục tiêu một tháng; không truyền band thì cộng các block. undefined = chưa có. */
  get(ch: Channel, month: string, kind: AopKind, band?: WeightBand): number | undefined;
}

interface AopRow {
  month: string;
  ch: Channel;
  band: WeightBand | "total";
  kind: AopKind;
  value: number;
}

function makeSet(rows: AopRow[], source: Omit<AopSource, "years">): AopSet {
  const map = new Map<string, AopRow[]>();
  for (const r of rows) {
    const k = `${r.ch}|${r.kind}|${r.month}`;
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  const years = [...new Set(rows.filter((r) => r.kind === "aop").map((r) => r.month.slice(0, 4)))].sort();
  return {
    source: { ...source, years },
    get(ch, month, kind, band) {
      const list = map.get(`${ch}|${kind}|${month}`);
      if (!list?.length) return undefined;
      if (band) return list.find((r) => r.band === band)?.value;
      const tot = list.find((r) => r.band === "total");
      return tot ? tot.value : list.reduce((a, r) => a + r.value, 0);
    },
  };
}

const fromTuples = (t: TargetTuple[], kind: AopKind): AopRow[] =>
  t.map(([month, ch, band, value]) => ({ month, ch, band, kind, value }));

function snapshot(reason: string | null): AopSet {
  return makeSet([...fromTuples(AOP_RAW, "aop"), ...fromTuples(AOP_REVISED_RAW, "revised")], {
    kind: "snapshot",
    asOf: "AOP lưu trong repo (lib/targetData.ts)",
    reason,
    warnings: [],
  });
}

const BANDS = new Set(["<15kg", ">=15kg", "total"]);

const monthCell = (v: unknown) => {
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 864e5).toISOString().slice(0, 7);
  return String(v ?? "").trim().slice(0, 7);
};

/** AOP cho một lần dựng payload; payload được cache ở tầng trên. */
export async function getAopData(): Promise<AopSet> {
  if (!process.env.GOOGLE_SA_KEY) return snapshot(null);
  try {
    const tabs = await fetchSheetTabs(TOWER_SHEETS.aop, ["aop_monthly", "aop_monthly_meta"]);
    if (tabs.aop_monthly.length < 2) throw new Error("Sheet Tower – AOP chưa có tab aop_monthly (Apps Script bóc AOP chưa chạy)");
    const rows: AopRow[] = [];
    for (const r of tabs.aop_monthly.slice(1)) {
      const ch = String(r[1]).trim();
      const band = String(r[2]).trim();
      const kind = String(r[3]).trim();
      const value = typeof r[4] === "number" ? r[4] : Number(String(r[4]).replace(/,/g, ""));
      const month = monthCell(r[0]);
      if (!/^\d{4}-\d{2}$/.test(month) || !["SPB", "SPE", "SPR"].includes(ch) || !BANDS.has(band)) continue;
      if ((kind !== "aop" && kind !== "revised") || !isFinite(value)) continue;
      rows.push({ month, ch: ch as Channel, band: band as AopRow["band"], kind, value });
    }
    const meta = tabs.aop_monthly_meta.slice(1);
    return makeSet(rows, {
      kind: "live",
      asOf: String(meta.find((m) => m[0] === "refreshed_at")?.[1] ?? "").slice(0, 10),
      reason: null,
      warnings: meta.filter((m) => m[0] === "warning").map((m) => String(m[1])),
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error("[aopData] rơi về AOP trong repo:", reason);
    return snapshot(reason);
  }
}
