"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { downloadXlsx, fileSlug, type XCell, type XType } from "@/lib/xlsx";
import s from "./Dash.module.css";

// Bộ thành phần dùng chung cho page Tình hình kinh doanh và Campaign (mock-up v3).
// Biểu đồ vẽ SVG tay, một trục duy nhất: mục tiêu là ĐƯỜNG nối các kỳ, vẽ đè lên
// cột trên cùng trục; % hoàn thành in thành dòng chữ dưới tên kỳ — không dùng trục thứ hai.
//
// Biểu đồ vẽ theo ĐÚNG bề rộng thật của khung (đo bằng ResizeObserver) chứ không
// phóng một khổ cố định: phóng thì chữ 11px trong SVG thành 25–30px trên màn rộng,
// to và thô, lệch hẳn với chữ trong bảng.

/* ------------------------------ Định dạng ------------------------------ */

const NF = new Intl.NumberFormat("vi-VN");
export const N = (v: number | null | undefined) => (v == null || !isFinite(v) ? "—" : NF.format(Math.round(v)));
export const P = (v: number | null | undefined, d = 1) =>
  v == null || !isFinite(v) ? "—" : `${(v * 100).toFixed(d).replace(".", ",")}%`;
export const SP = (v: number | null | undefined, d = 1) =>
  v == null || !isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${(Math.abs(v) * 100).toFixed(d).replace(".", ",")}%`;
export const PP = (v: number | null | undefined, d = 1) =>
  v == null || !isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d).replace(".", ",")}pp`;
export const DC = (v: number, d = 1) => v.toFixed(d).replace(".", ",");
/** Số viết tắt: K = nghìn, M = triệu, B = tỷ. */
export const C = (v: number) =>
  v >= 1e9 ? `${DC(v / 1e9)}B` : v >= 1e6 ? `${DC(v / 1e6)}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : v >= 1e3 ? `${DC(v / 1e3).replace(",0", "")}K` : NF.format(Math.round(v));
/** Như `C` nhưng triệu / tỷ giữ 2 số lẻ — cho dòng sản lượng dưới biểu đồ. */
export const C2 = (v: number) => (v >= 1e9 ? `${DC(v / 1e9, 2)}B` : v >= 999_500 ? `${DC(v / 1e6, 2)}M` : C(v));
export const trend = (v: number | null | undefined) => (v == null || Math.abs(v) < 0.0005 ? s.flat : v > 0 ? s.up : s.down);
export const arrow = (v: number | null | undefined) => (v == null || Math.abs(v) < 0.0005 ? "" : v > 0 ? "▲ " : "▼ ");
/** Màu chữ cho % hoàn thành mục tiêu. */
export const okColor = (p: number | null) => (p == null ? "#85888e" : p >= 1 ? "#2e7d32" : p >= 0.9 ? "#8a6100" : "#c62828");
/** Màu cho độ lệch so FC: lệch ít là tốt, kể cả vượt. */
export const fcColor = (p: number | null) =>
  p == null ? "#85888e" : Math.abs(p - 1) <= 0.1 ? "#2e7d32" : Math.abs(p - 1) <= 0.25 ? "#8a6100" : "#c62828";
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export const COLORS = {
  orange: "#fe5f00",
  orangeLight: "#ff9e64",
  blue: "#0e4174",
  blueMid: "#7aa2c9",
  blueLight: "#b9cde2",
  ink: "#383838",
  grey: "#8d9197",
  greyLight: "#b9bdc3",
};

/* ------------------------------ Khối nhỏ ------------------------------ */

export function Tag({ children = "MẪU" }: { children?: ReactNode }) {
  return <span className={s.tag}>{children}</span>;
}

export function Pill({ tone, children }: { tone: "ok" | "warn" | "bad" | "na"; children: ReactNode }) {
  return <span className={`${s.pill} ${s[tone]}`}>{children}</span>;
}

export function Meter({ value, marker, color, track, label }: { value: number; marker?: number; color?: string; track?: string; label: string }) {
  return (
    <div className={s.meter} style={track ? { background: track } : undefined} role="img" aria-label={label} title={label}>
      <i style={{ width: `${Math.max(0, Math.min(value, 1)) * 100}%`, background: color }} />
      {marker != null && <u style={{ left: `${Math.min(marker, 1) * 100}%` }} />}
    </div>
  );
}

export function Seg<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: [T, string][];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className={s.seg} role="group" aria-label={label}>
      {options.map(([v, t]) => (
        <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {t}
        </button>
      ))}
    </div>
  );
}

export function Swatch({ color, label, line, dashed, faded }: { color: string; label: string; line?: boolean; dashed?: boolean; faded?: boolean }) {
  return (
    <span>
      <i
        className={line ? s.swLine : s.sw}
        style={line ? { borderTopColor: color, borderTopStyle: dashed ? "dashed" : "solid" } : { background: color, opacity: faded ? 0.5 : 1 }}
      />
      {label}
    </span>
  );
}

/**
 * Nhóm đang ẩn trên biểu đồ. Luôn còn ít nhất một nhóm hiện; nếu đổi kênh / khu
 * vực làm mọi nhóm còn lại đều đang ẩn thì coi như hiện hết.
 */
export function useHidden(keys: string[]) {
  const [off, setOff] = useState<string[]>([]);
  const hiddenNow = keys.filter((k) => off.includes(k));
  const hidden = hiddenNow.length === keys.length ? [] : hiddenNow;
  const toggle = (k: string) => {
    if (hidden.includes(k)) setOff(hidden.filter((x) => x !== k));
    else if (keys.length - hidden.length > 1) setOff([...hidden, k]);
  };
  return { hidden, toggle, reset: () => setOff([]) };
}

/** Chú giải bấm được: bấm tên nhóm để ẩn / hiện nhóm đó trên biểu đồ. */
export function LegendToggle({ items, state }: { items: { name: string; color: string }[]; state: ReturnType<typeof useHidden> }) {
  return (
    <>
      {items.map(({ name, color }) => {
        const on = !state.hidden.includes(name);
        return (
          <button key={name} type="button" className={s.lgBtn} aria-pressed={on} title={on ? `Bấm để ẩn ${name}` : `Bấm để hiện ${name}`} onClick={() => state.toggle(name)}>
            <i className={s.sw} style={{ background: color }} />
            {name}
          </button>
        );
      })}
      {state.hidden.length > 0 && (
        <button type="button" className={s.lgReset} onClick={state.reset}>
          Hiện tất cả
        </button>
      )}
    </>
  );
}

/** Số liệu gốc của một thẻ để xuất Excel: số chưa làm tròn, chưa định dạng. */
export interface Raw {
  cols: [string, XType][];
  rows: XCell[][];
}

/** Phần chung của mọi file xuất từ page: tiền tố tên file và các dòng ở sheet "Thông tin". */
export const ExportCtx = createContext<{ prefix: string; through: string; info: [string, string][] }>({ prefix: "", through: "", info: [] });

export function ExcelButton({ title, note, raw }: { title: string; note?: string; raw: () => Raw }) {
  const { prefix, through, info } = useContext(ExportCtx);
  const save = () => {
    const { cols, rows } = raw();
    downloadXlsx(`${[prefix, title, through].map(fileSlug).filter(Boolean).join("_")}.xlsx`, [
      { name: "Data", cols: cols.map(([label, type]) => ({ label, type })), rows },
      {
        name: "Thông tin",
        cols: [
          { label: "Mục", type: "text" },
          { label: "Nội dung", type: "text" },
        ],
        rows: [["Biểu đồ / bảng", title], ...info, ...(note ? [["Ghi chú", note]] : [])],
      },
    ]);
  };
  return (
    <button type="button" className={s.xls} onClick={save} title="Tải số liệu của khối này về file Excel" aria-label={`Tải Excel: ${title}`}>
      <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 1v6.5M3.2 4.9 6 7.7l2.8-2.8M1.2 10.8h9.6" />
      </svg>
      Excel
    </button>
  );
}

/** Thẻ có nút Biểu đồ / Bảng và nút tải Excel. `table` không truyền thì chỉ có biểu đồ. */
export function Card({
  title,
  note,
  legend,
  controls,
  chart,
  table,
  raw,
  defaultTable = false,
  wide,
}: {
  title: string;
  note?: string;
  legend?: ReactNode;
  controls?: ReactNode;
  chart?: () => ReactNode;
  table?: () => ReactNode;
  /** Bắt buộc, để không thẻ nào thiếu nút tải Excel. */
  raw: () => Raw;
  defaultTable?: boolean;
  wide?: boolean;
}) {
  const [asTable, setAsTable] = useState(defaultTable || !chart);
  return (
    <div className={`${s.card} ${wide ? s.wide : ""}`}>
      <div className={s.cardHead}>
        <h4>{title}</h4>
        <div className={s.ctl}>
          {controls}
          {chart && table && (
            <Seg
              label="Cách xem"
              value={asTable ? "t" : "c"}
              onChange={(v) => setAsTable(v === "t")}
              options={[
                ["c", "Biểu đồ"],
                ["t", "Bảng"],
              ]}
            />
          )}
          <ExcelButton title={title} note={note} raw={raw} />
        </div>
      </div>
      {note && <p className={s.note}>{note}</p>}
      {!asTable && legend && <div className={s.legend}>{legend}</div>}
      <div className={s.scroll}>{asTable ? table?.() : chart?.()}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={s.empty}>
      <b>{title}</b>
      <span>{children}</span>
    </div>
  );
}

/** Bảng đơn giản; cột đầu căn trái, còn lại căn phải. */
export function Table({ head, rows, groups }: { head: ReactNode[]; rows: ReactNode[][]; groups?: { label: string; span: number; tone?: "d0" | "d1" }[] }) {
  return (
    <table className={s.table}>
      <thead>
        {groups && (
          <tr>
            {groups.map((g, i) => (
              <th key={i} colSpan={g.span} className={g.tone ? s[g.tone] : i ? s.gh : undefined}>
                {g.label}
              </th>
            ))}
          </tr>
        )}
        <tr>
          {head.map((h, i) => (
            <th key={i}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.map((c, j) => (
              <td key={j}>{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ------------------------------ Tooltip ------------------------------ */

export type Tip = { title: string; rows: [string, string][] } | null;

export function useTip() {
  const [tip, setTip] = useState<{ t: Tip; x: number; y: number } | null>(null);
  const bind = (t: Tip) => ({
    onPointerMove: (e: React.PointerEvent) => setTip({ t, x: e.clientX, y: e.clientY }),
    onPointerLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent) => {
      const r = (e.target as Element).getBoundingClientRect();
      setTip({ t, x: r.right, y: r.top });
    },
    onBlur: () => setTip(null),
    tabIndex: 0,
    role: "img",
    "aria-label": t ? `${t.title}: ${t.rows.map((r) => r.join(" ")).join(", ")}` : undefined,
  });
  const node =
    tip && tip.t ? (
      <div
        className={s.tip}
        style={{
          left: Math.min(tip.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1200) - 240),
          top: tip.y + 14,
        }}
        role="status"
      >
        <b>{tip.t.title}</b>
        {tip.t.rows.map(([k, v], i) => (
          <div key={i}>
            <span>{k}</span>
            <b>{v}</b>
          </div>
        ))}
      </div>
    ) : null;
  return { bind, node };
}

/* ------------------------------ Bề rộng thật ------------------------------ */

/** Bề rộng thật (px) của khung chứa biểu đồ; trước khi đo dùng `fallback`. */
export function useWidth(fallback: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((es) => {
      const cw = Math.round(es[0].contentRect.width);
      if (cw > 0) setW(cw);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/* ------------------------------ Thang trục ------------------------------ */

function niceTop(max: number) {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const k of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (k * p >= max * 0.9999) return k * p;
  return 10 * p;
}
function tickCount(top: number) {
  const m = +(top / 10 ** Math.floor(Math.log10(top))).toFixed(1);
  return ({ 1: 5, 1.2: 4, 1.5: 3, 2: 4, 2.5: 5, 3: 3, 4: 4, 5: 5, 6: 3, 8: 4 } as Record<number, number>)[m] ?? 5;
}

/* ------------------------------ Biểu đồ cột ------------------------------ */

export interface ColSeries {
  name: string;
  color: string;
  values: (number | null)[];
  /** Tỷ trọng (0–1) in trong khúc cột chồng; khúc nhỏ quá thì tự bỏ chữ. */
  shares?: (number | null)[];
}

/** Màu chữ trên nền `hex`: nền sáng dùng chữ đậm, nền tối dùng chữ trắng. */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? "#2b2b2b" : "#fff";
}

export function ColumnChart({
  labels,
  series,
  targets = [],
  line,
  pctRows = [],
  fade = [],
  hatch = [],
  grouped = false,
  connect = false,
  every = 1,
  fmt = C,
  tip,
  width = 660,
  height = 270,
  minWidth = 520,
}: {
  labels: string[];
  series: ColSeries[];
  /** Đường mục tiêu nối các kỳ, vẽ đè lên cột (cùng trục). */
  targets?: { values: (number | null)[]; color: string; dashed?: boolean }[];
  /** Đường so sánh (vd cùng kỳ năm trước), cùng trục. */
  line?: { values: (number | null)[]; color: string; hollow?: number[] };
  /** Các dòng chữ dưới tên kỳ (vd % AOP, YoY). */
  pctRows?: { label: string; cells: ([string, string] | null)[] }[];
  fade?: number[];
  hatch?: number[];
  grouped?: boolean;
  /** Cột chồng: nối mờ ranh giới từng nhóm giữa hai cột liền nhau. */
  connect?: boolean;
  every?: number;
  fmt?: (v: number) => string;
  tip: (i: number) => Tip;
  width?: number;
  height?: number;
  minWidth?: number;
}) {
  const { bind, node } = useTip();
  const hid = useId().replace(/:/g, "");
  const [box, measured] = useWidth(width);
  width = measured;
  const n = labels.length;
  const L = pctRows.length ? 60 : 48,
    R = 10,
    T = 16,
    B = 28 + pctRows.length * 18,
    PW = width - L - R,
    PH = height - T - B;
  const tot = labels.map((_, i) =>
    grouped ? Math.max(0, ...series.map((x) => x.values[i] ?? 0)) : sum(series.map((x) => x.values[i] ?? 0)),
  );
  const top = niceTop(
    Math.max(1, ...tot, ...targets.flatMap((t) => t.values.filter((v): v is number => v != null)), ...(line?.values.filter((v): v is number => v != null) ?? [])) * 1.03,
  );
  const nt = tickCount(top);
  const x = (i: number) => L + ((i + 0.5) * PW) / n;
  const y = (v: number) => T + PH - (v / top) * PH;
  const slot = PW / n;
  const hasShares = series.some((sr) => sr.shares);
  // Cận trên cộng dồn của nhóm j ở kỳ i (cột chồng).
  const cum = (i: number, j: number) => sum(series.slice(0, j + 1).map((sr) => sr.values[i] ?? 0));
  const bw = grouped ? Math.min(24, (slot * 0.7) / series.length) : Math.min(hasShares ? 60 : 40, slot * (hasShares ? 0.62 : 0.56));
  const path = (vals: (number | null)[]) =>
    vals.map((v, i) => (v == null ? "" : `${vals[i - 1] == null ? "M" : "L"}${x(i)},${y(v)}`)).join("");
  return (
    <div className={s.chart} style={{ minWidth }} ref={box}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img">
        <defs>
          <pattern id={`h${hid}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#fff" />
            <rect width="3" height="6" fill="#c9ccd1" />
          </pattern>
        </defs>
        {Array.from({ length: nt + 1 }, (_, t) => {
          const v = (top * t) / nt;
          return (
            <g key={t}>
              <line x1={L} x2={width - R} y1={y(v)} y2={y(v)} className={t ? s.grid : s.axis} />
              <text x={L - 6} y={y(v) + 4} textAnchor="end" className={s.tick}>
                {fmt(v)}
              </text>
            </g>
          );
        })}
        {connect &&
          series.map((sr, j) => (
            <g key={`c${j}`} stroke={sr.color} strokeWidth={1.25} opacity={0.4}>
              {labels.slice(1).map((_, i) =>
                sr.values[i] || sr.values[i + 1] ? (
                  <line key={i} x1={x(i) + bw / 2 + 2} y1={y(cum(i, j))} x2={x(i + 1) - bw / 2 - 2} y2={y(cum(i + 1, j))} />
                ) : null,
              )}
            </g>
          ))}
        {labels.map((_, i) => {
          if (grouped) {
            return series.map((sr, j) => {
              const v = sr.values[i];
              if (v == null || v <= 0) return null;
              const bx = x(i) - (bw * series.length + 3 * (series.length - 1)) / 2 + j * (bw + 3);
              return <rect key={`${i}-${j}`} x={bx} y={y(v)} width={bw} height={y(0) - y(v)} rx={3} fill={hatch.includes(i) ? `url(#h${hid})` : sr.color} opacity={fade.includes(i) ? 0.45 : 1} />;
            });
          }
          let base = 0;
          return series.map((sr, j) => {
            const v = sr.values[i];
            if (v == null || v <= 0) return null;
            const y1 = y(base + v),
              y0 = y(base) - (j ? 1.5 : 0);
            base += v;
            const isTop = series.slice(j + 1).every((o) => !(o.values[i] && o.values[i]! > 0));
            const h = Math.max(0, y0 - y1);
            const fill = hatch.includes(i) ? `url(#h${hid})` : sr.color;
            const op = fade.includes(i) ? 0.45 : 1;
            // Đầu cột bo tròn 3px, chân cột vuông trên trục.
            return isTop && h > 4 ? (
              <path key={`${i}-${j}`} d={`M${x(i) - bw / 2},${y0}V${y1 + 3}q0,-3 3,-3H${x(i) + bw / 2 - 3}q3,0 3,3V${y0}Z`} fill={fill} opacity={op} />
            ) : (
              <rect key={`${i}-${j}`} x={x(i) - bw / 2} y={y1} width={bw} height={h} fill={fill} opacity={op} />
            );
          });
        })}
        {hasShares &&
          series.map((sr, j) =>
            labels.map((_, i) => {
              const v = sr.values[i],
                sh = sr.shares?.[i];
              if (!v || sh == null || sh < 0.08 || bw < 26) return null;
              const yTop = y(cum(i, j)),
                h = y(cum(i, j) - v) - yTop;
              if (h < 15) return null;
              return (
                <text key={`s${i}-${j}`} x={x(i)} y={yTop + h / 2 + 4} textAnchor="middle" className={s.inBar} style={{ fill: fade.includes(i) ? "#2b2b2b" : inkOn(sr.color) }}>
                  {P(sh, bw >= 42 ? 1 : 0)}
                </text>
              );
            }),
          )}
        {line && (
          <g>
            <path d={path(line.values)} fill="none" stroke={line.color} strokeWidth={1.75} strokeDasharray="5 4" />
            {line.values.map((v, i) =>
              v == null ? null : (
                <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={line.hollow?.includes(i) ? "#fff" : line.color} stroke={line.hollow?.includes(i) ? line.color : "#fff"} strokeWidth={1.5} />
              ),
            )}
          </g>
        )}
        {targets.map((t, k) => (
          <g key={`t${k}`}>
            <path d={path(t.values)} fill="none" stroke={t.color} strokeWidth={2} strokeDasharray={t.dashed ? "6 4" : undefined} strokeLinejoin="round" />
            {t.values.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={t.color} stroke="#fff" strokeWidth={1.5} />))}
          </g>
        ))}
        {labels.map((l, i) => (
          <g key={`l${i}`}>
            {(n - 1 - i) % every === 0 && (
              <text x={x(i)} y={T + PH + 17} textAnchor="middle" className={s.tick}>
                {l}
              </text>
            )}
            {pctRows.map((row, k) =>
              row.cells[i] ? (
                <text key={k} x={x(i)} y={T + PH + 35 + k * 18} textAnchor="middle" className={s.pc} style={{ fill: row.cells[i]![1] }}>
                  {row.cells[i]![0]}
                </text>
              ) : null,
            )}
            <rect x={L + i * slot} y={T} width={slot} height={PH + B - 6} className={s.hit} {...bind(tip(i))} />
          </g>
        ))}
        {pctRows.map((row, k) => (
          <text key={`pl${k}`} x={L - 6} y={T + PH + 35 + k * 18} textAnchor="end" className={s.pcLbl}>
            {row.label}
          </text>
        ))}
      </svg>
      {node}
    </div>
  );
}

/* ------------------------------ Biểu đồ đường ------------------------------ */

export function LineChart({
  labels,
  series,
  targets = [],
  lo = 50,
  hi = 100,
  unit = "%",
  tip,
  width = 660,
  height = 250,
}: {
  labels: string[];
  series: { name: string; color: string; values: (number | null)[]; dashed?: boolean }[];
  targets?: { value: number; color: string; label: string }[];
  lo?: number;
  hi?: number;
  unit?: string;
  tip: (i: number) => Tip;
  width?: number;
  height?: number;
}) {
  const { bind, node } = useTip();
  const [box, measured] = useWidth(width);
  width = measured;
  const n = labels.length;
  const L = 46,
    R = 84,
    T = 14,
    B = 28,
    PW = width - L - R,
    PH = height - T - B;
  const x = (i: number) => L + (n === 1 ? PW / 2 : (i * PW) / (n - 1));
  const y = (v: number) => T + PH - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * PH;
  const step = (hi - lo) / 5;
  const ends = series
    .map((sr) => {
      const i = sr.values.reduce<number>((a, v, k) => (v == null ? a : k), -1);
      return i < 0 ? null : { sr, i, y: y(sr.values[i]!) };
    })
    .filter((e): e is { sr: (typeof series)[number]; i: number; y: number } => !!e)
    .sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 14) ends[k].y = ends[k - 1].y + 14;
  return (
    <div className={s.chart} style={{ minWidth: 480 }} ref={box}>
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img">
        {Array.from({ length: 6 }, (_, k) => lo + k * step).map((v) => (
          <g key={v}>
            <line x1={L} x2={width - R} y1={y(v)} y2={y(v)} className={s.grid} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" className={s.tick}>
              {Math.round(v)}
              {unit}
            </text>
          </g>
        ))}
        {targets.map((t) => (
          <g key={t.label}>
            <line x1={L} x2={width - R} y1={y(t.value)} y2={y(t.value)} stroke={t.color} strokeDasharray="4 4" opacity={0.7} />
          </g>
        ))}
        {series.map((sr) => (
          <g key={sr.name}>
            <path
              d={sr.values.map((v, i) => (v == null ? "" : `${sr.values[i - 1] == null ? "M" : "L"}${x(i)},${y(v)}`)).join("")}
              fill="none"
              stroke={sr.color}
              strokeWidth={2.2}
              strokeDasharray={sr.dashed ? "6 4" : undefined}
            />
            {sr.values.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={sr.color} stroke="#fff" strokeWidth={1.5} />))}
          </g>
        ))}
        {ends.map((e) => (
          <text key={e.sr.name} x={x(e.i) + 9} y={e.y + 4} className={s.cap}>
            {e.sr.name}
          </text>
        ))}
        {labels.map((l, i) => {
          const g = PW / Math.max(1, n - 1);
          return (
            <g key={i}>
              <text x={x(i)} y={height - 8} textAnchor="middle" className={s.tick}>
                {l}
              </text>
              <rect x={x(i) - g / 2} y={T} width={g} height={PH} className={s.hit} {...bind(tip(i))} />
            </g>
          );
        })}
      </svg>
      {node}
    </div>
  );
}

/** Ô bảng: số tuyệt đối + tỷ trọng có thanh nền. */
export function ShareCell({ v, t }: { v: number; t: number }) {
  return (
    <span className={s.shareCell}>
      <i style={{ width: `${t ? (v / t) * 100 : 0}%` }} />
      <span>{P(t ? v / t : null)}</span>
    </span>
  );
}
