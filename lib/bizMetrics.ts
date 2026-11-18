import "server-only";

import type { BizDataset, BizRow } from "./bizData";
import {
  LANE_ORDER,
  TEAM_ORDER,
  WEIGHT_ORDER,
  type DeliveryTeam,
  type Lane,
  type WeightBand,
} from "./labels";
import { aopFor, aopRevisedFor, aopThrough, fcFor, fcThrough } from "./targetData";
import { formatMonth, formatMonthShort } from "./format";
import type { DataScope } from "./tabs";

export interface MonthPoint {
  month: string;
  created: number;
  gtc: number;
}

export interface BreakdownRow<T extends string> {
  key: T;
  created: number;
  gtc: number;
  /** GTTC / Created của chính dòng này. */
  gtcRate: number;
  /** Tỷ trọng created của dòng này trên tổng tháng. */
  share: number;
  /** Biến động created so tháng liền trước; null khi không có tháng trước. */
  momCreated: number | null;
}

/** Tháng theo lịch hiện tại, dạng "YYYY-MM". */
function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function sum(rows: BizRow[], field: "created" | "gtc") {
  return rows.reduce((acc, r) => acc + r[field], 0);
}

function ratio(numerator: number, denominator: number) {
  return denominator === 0 ? 0 : numerator / denominator;
}

/** Chuỗi sản lượng theo tháng của một scope, tăng dần theo thời gian. */
export function monthlySeries(ds: BizDataset, scope: DataScope): MonthPoint[] {
  return ds.months.map((month) => {
    const rows = ds.rows.filter((r) => r.scope === scope && r.month === month);
    return { month, created: sum(rows, "created"), gtc: sum(rows, "gtc") };
  });
}

function breakdown<T extends string>(
  ds: BizDataset,
  scope: DataScope,
  month: string,
  prevMonth: string | undefined,
  keys: readonly T[],
  pick: (row: BizRow) => T,
): BreakdownRow<T>[] {
  const monthRows = ds.rows.filter(
    (r) => r.scope === scope && r.month === month,
  );
  const totalCreated = sum(monthRows, "created");

  return keys.map((key) => {
    const rows = monthRows.filter((r) => pick(r) === key);
    const created = sum(rows, "created");
    const gtc = sum(rows, "gtc");

    let momCreated: number | null = null;
    if (prevMonth) {
      const prevCreated = sum(
        ds.rows.filter(
          (r) =>
            r.scope === scope && r.month === prevMonth && pick(r) === key,
        ),
        "created",
      );
      momCreated = prevCreated === 0 ? null : created / prevCreated - 1;
    }

    return {
      key,
      created,
      gtc,
      gtcRate: ratio(gtc, created),
      share: ratio(created, totalCreated),
      momCreated,
    };
  });
}

export function laneBreakdown(
  ds: BizDataset,
  scope: DataScope,
  month: string,
  prevMonth?: string,
): BreakdownRow<Lane>[] {
  return breakdown(ds, scope, month, prevMonth, LANE_ORDER, (r) => r.lane);
}

export function weightBreakdown(
  ds: BizDataset,
  scope: DataScope,
  month: string,
  prevMonth?: string,
): BreakdownRow<WeightBand>[] {
  return breakdown(ds, scope, month, prevMonth, WEIGHT_ORDER, (r) => r.weight);
}

export interface BizSummary {
  month: string;
  prevMonth?: string;
  created: number;
  gtc: number;
  gtcRate: number;
  /** Biến động created so tháng liền trước. */
  momCreated: number | null;
  /** Tổng created toàn kỳ có trong dữ liệu. */
  ytdCreated: number;
}

export function bizSummary(ds: BizDataset, scope: DataScope): BizSummary {
  const series = monthlySeries(ds, scope);
  const latest = series[series.length - 1];
  const prev = series[series.length - 2];

  return {
    month: latest.month,
    prevMonth: prev?.month,
    created: latest.created,
    gtc: latest.gtc,
    gtcRate: ratio(latest.gtc, latest.created),
    momCreated: prev && prev.created > 0 ? latest.created / prev.created - 1 : null,
    ytdCreated: series.reduce((acc, p) => acc + p.created, 0),
  };
}

// ---------------------------------------------------------------------------
// Đối chiếu mục tiêu: FC cho Created, AOP cho GTTC.
// ---------------------------------------------------------------------------


export interface BandPoint {
  month: string;
  /** Sản lượng theo từng nhóm trọng lượng, đúng thứ tự WEIGHT_ORDER. */
  bands: { band: WeightBand; created: number; gtc: number }[];
  created: number;
  gtc: number;
}

export function monthlyByBand(ds: BizDataset, scope: DataScope): BandPoint[] {
  return ds.months.map((month) => {
    const bands = WEIGHT_ORDER.map((band) => {
      const rows = ds.rows.filter(
        (r) => r.scope === scope && r.month === month && r.weight === band,
      );
      return { band, created: sum(rows, "created"), gtc: sum(rows, "gtc") };
    });
    return {
      month,
      bands,
      created: bands.reduce((a, b) => a + b.created, 0),
      gtc: bands.reduce((a, b) => a + b.gtc, 0),
    };
  });
}

function ratioOf(actual: number, target: number | undefined) {
  return target === undefined || target === 0 ? undefined : actual / target;
}

/**
 * Mức hoàn thành FC.
 *
 * Tháng đang chạy được so với **FC luỹ kế tới đúng ngày chốt dữ liệu**, không
 * so với FC trọn tháng — FC có sẵn theo từng ngày nên so được sòng phẳng. So
 * với FC trọn tháng thì tỷ lệ rơi xuống vài phần trăm chỉ vì tháng mới bắt
 * đầu, chẳng nói lên điều gì về hiệu suất.
 */
export const fcCompletion = (
  ds: BizDataset,
  scope: DataScope,
  month: string,
  created: number,
  band?: WeightBand,
) =>
  ratioOf(
    created,
    month === currentMonth()
      ? fcThrough(scope, month, ds.source.dataThrough, band)
      : fcFor(scope, month, band),
  );

/**
 * Mức hoàn thành AOP.
 *
 * Luôn là sản lượng thực tế chia cho AOP TRỌN THÁNG, kể cả tháng đang chạy —
 * đây là "đã đi được bao nhiêu phần của mục tiêu tháng tính tới hôm nay", chứ
 * không phải thước đo nhịp độ. Vì vậy tháng đang chạy thấp là đúng bản chất,
 * không phải lỗi so sánh.
 */
export const aopCompletion = (
  scope: DataScope,
  month: string,
  gtc: number,
  band?: WeightBand,
) => ratioOf(gtc, aopFor(scope, month, band));

/**
 * Mức hoàn thành AOP H2 đã hiệu chỉnh — cùng cách tính với `aopCompletion`,
 * chỉ khác bảng mục tiêu. Trả undefined cho T1–T6 (bản hiệu chỉnh không phủ),
 * để giao diện ngắt đường thay vì vẽ 0%.
 */
export const aopRevisedCompletion = (
  scope: DataScope,
  month: string,
  gtc: number,
  band?: WeightBand,
) => ratioOf(gtc, aopRevisedFor(scope, month, band));

export interface ProgressStat {
  gtc: number;
  target: number;
  completion: number;
  /** Nhãn kỳ, ví dụ "T1–T8/2026" hoặc "T8/2026". */
  periodLabel: string;
  /**
   * Tháng cuối chưa hết và mục tiêu của nó đã được cắt theo quãng đã chạy,
   * dạng "YYYY-MM". Giao diện phải nói ra, nếu không con số AOP hiện trên thẻ
   * sẽ không khớp với bảng AOP gốc và bị tưởng là sai.
   */
  proRatedMonth?: string;
}

export interface ScopeProgress {
  ytd: ProgressStat;
  mtd: ProgressStat;
  /** Chuỗi GTTC theo tháng, dùng vẽ sparkline. */
  spark: number[];
}

/**
 * GTTC luỹ kế và GTTC tháng hiện tại, kèm mức hoàn thành so AOP cùng kỳ.
 *
 * YTD CỘNG CẢ THÁNG ĐANG CHẠY, tới đúng ngày chốt dữ liệu — đó là nghĩa thông
 * thường của "luỹ kế tới hôm nay", và là con số khớp khi ai đó cộng tay cả
 * sheet nguồn.
 *
 * Để tỷ lệ vẫn đọc được, MẪU SỐ cũng phải cắt tương ứng: AOP của tháng đang
 * chạy chỉ tính phần ứng với quãng đã chạy (`aopThrough`). Giữ nguyên mục tiêu
 * trọn tháng thì tử số thiếu ngày mà mẫu số đủ tháng, tỷ lệ tụt giả tạo — càng
 * đầu tháng càng sai nặng.
 *
 * Ô MTD thì khác: nó cố tình so với AOP TRỌN THÁNG vì câu hỏi ở đó là "đã đi
 * được bao nhiêu phần mục tiêu tháng", không phải "có đang bám kịp nhịp không".
 */
export function scopeProgress(ds: BizDataset, scope: DataScope): ScopeProgress {
  const series = monthlySeries(ds, scope);
  const latest = series[series.length - 1];
  const isPartial = latest.month === currentMonth();

  const ytdGtc = series.reduce((acc, p) => acc + p.gtc, 0);
  const ytdTarget = series.reduce((acc, p) => {
    const target =
      isPartial && p.month === latest.month
        ? aopThrough(scope, p.month, ds.source.dataThrough)
        : aopFor(scope, p.month);
    return acc + (target ?? 0);
  }, 0);

  const mtdTarget = aopFor(scope, latest.month) ?? 0;

  const first = formatMonthShort(series[0].month);
  const last = formatMonthShort(latest.month);

  return {
    ytd: {
      gtc: ytdGtc,
      target: ytdTarget,
      completion: ytdTarget === 0 ? 0 : ytdGtc / ytdTarget,
      periodLabel: `${first}–${last}/${series[0].month.slice(0, 4)}`,
      proRatedMonth: isPartial ? latest.month : undefined,
    },
    mtd: {
      gtc: latest.gtc,
      target: mtdTarget,
      completion: mtdTarget === 0 ? 0 : latest.gtc / mtdTarget,
      periodLabel: isPartial
        ? `${formatMonth(latest.month)} · đang chạy`
        : formatMonth(latest.month),
    },
    spark: series.map((p) => p.gtc),
  };
}

export interface LaneShareRow {
  month: string;
  shares: { lane: Lane; share: number }[];
  totalCreated: number;
}

/** Bảng tỷ trọng lane theo tháng: 4 cột tỷ trọng + 1 cột tổng tuyệt đối. */
export function laneShareByMonth(ds: BizDataset, scope: DataScope): LaneShareRow[] {
  // Chỉ giữ lane THỰC SỰ có sản lượng. Lane trống chiếm một cột toàn 0,0% mà
  // không nói gì — "Không xác định" là ví dụ: nguồn cũ có vài dòng thiếu lane,
  // nguồn hiện tại gán đủ nên cột đó rỗng hẳn.
  //
  // Điều kiện là tổng bằng 0 chứ không phải "làm tròn ra 0,0%": lane có vài
  // trăm đơn vẫn hiện 0,0% nhưng bỏ đi thì các dòng không còn cộng đủ 100%.
  const lanes = LANE_ORDER.filter((lane) =>
    ds.rows.some((r) => r.scope === scope && r.lane === lane && r.created > 0),
  );

  return ds.months.map((month) => {
    const rows = ds.rows.filter((r) => r.scope === scope && r.month === month);
    const totalCreated = sum(rows, "created");
    return {
      month,
      totalCreated,
      shares: lanes.map((lane) => ({
        lane,
        share: ratio(
          sum(
            rows.filter((r) => r.lane === lane),
            "created",
          ),
          totalCreated,
        ),
      })),
    };
  });
}

export interface BandShareRow {
  month: string;
  cells: { band: WeightBand; created: number; share: number }[];
}

/** Bảng sản lượng + tỷ trọng theo nhóm trọng lượng, mỗi hàng là một tháng. */
export function bandShareByMonth(ds: BizDataset, scope: DataScope): BandShareRow[] {
  return monthlyByBand(ds, scope).map((point) => ({
    month: point.month,
    cells: point.bands.map((b) => ({
      band: b.band,
      created: b.created,
      share: ratio(b.created, point.created),
    })),
  }));
}

export interface TeamShareRow {
  month: string;
  cells: { team: DeliveryTeam; created: number; share: number }[];
}

/**
 * Sản lượng và tỷ trọng theo đội giao, mỗi hàng một tháng.
 *
 * Cùng khuôn với bảng theo nhóm trọng lượng để đọc song song được: cột tuyệt
 * đối đứng cạnh cột tỷ trọng của chính đội đó.
 */
export function teamShareByMonth(ds: BizDataset, scope: DataScope): TeamShareRow[] | null {
  // Nguồn không bóc theo đội thì trả null — giao diện báo thiếu nguồn, không
  // vẽ bảng toàn 0 rồi để người đọc tưởng AHM không giao đơn nào.
  if (!ds.hasTeam) return null;
  return ds.months.map((month) => {
    const monthRows = ds.rows.filter(
      (r) => r.scope === scope && r.month === month,
    );
    const total = sum(monthRows, "created");
    return {
      month,
      cells: TEAM_ORDER.map((team) => {
        const created = sum(
          monthRows.filter((r) => r.team === team),
          "created",
        );
        return { team, created, share: ratio(created, total) };
      }),
    };
  });
}
