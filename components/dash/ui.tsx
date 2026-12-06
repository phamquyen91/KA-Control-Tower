"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
export const C = (v: number) =>
  v >= 1e6 ? `${DC(v / 1e6)}tr` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : v >= 1e3 ? `${DC(v / 1e3).replace(",0", "")}k` : NF.format(Math.round(v));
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

/** Thẻ có nút Biểu đồ / Bảng. `table` không truyền thì chỉ có biểu đồ. */
export function Card({
  title,
  note,
  legend,
  controls,
  chart,
  table,
  defaultTable = false,
  wide,
}: {
  title: ReactNode;
  note?: ReactNode;
  legend?: ReactNode;
  controls?: ReactNode;
  chart?: () => ReactNode;
  table?: () => ReactNode;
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

type Tip = { title: string; rows: [string, string][] } | null;

function useTip() {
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
function useWidth(fallback: number) {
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
  const bw = grouped ? Math.min(24, (slot * 0.7) / series.length) : Math.min(40, slot * 0.56);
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

/* ------------------------------ Biểu đồ miền 100% ------------------------------ */

export function AreaShare({ labels, keys, colors, rows, tip }: { labels: string[]; keys: string[]; colors: string[]; rows: number[][]; tip: (i: number) => Tip }) {
  const { bind, node } = useTip();
  const [box, w] = useWidth(1000);
  const h = 330,
    L = 46,
    R = 170,
    T = 14,
    B = 28,
    PW = w - L - R,
    PH = h - T - B,
    n = rows.length;
  const x = (i: number) => L + (n === 1 ? PW / 2 : (i * PW) / (n - 1));
  const y = (v: number) => T + PH - v * PH;
  const share = rows.map((r) => {
    const t = sum(r) || 1;
    return r.map((v) => v / t);
  });
  // Cận dưới của từng lớp = tổng tỷ trọng các lớp trước nó (không gán lại biến trong render).
  const lower = keys.map((_, j) => share.map((r) => sum(r.slice(0, j))));
  const layers = keys.map((k, j) => {
    const base = lower[j];
    const up = base.map((b, i) => b + share[i][j]);
    const d = `M${up.map((v, i) => `${x(i)},${y(v)}`).join("L")}L${base
      .map((v, i) => [x(i), y(v)])
      .reverse()
      .map((p) => p.join(","))
      .join("L")}Z`;
    const mids = base.map((b, i) => b + share[i][j] / 2);
    return { k, j, d, mids };
  });
  const ends = keys
    .map((k, j) => {
      const m = (lower[j][n - 1] ?? 0) + (share[n - 1]?.[j] ?? 0) / 2;
      return { k, j, a: y(m), y: y(m) };
    })
    .reverse();
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 18) ends[i].y = ends[i - 1].y + 18;
  return (
    <div className={s.chart} style={{ minWidth: 640 }} ref={box}>
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img">
        {layers.map((l) => (
          <g key={l.k}>
            <path d={l.d} fill={colors[l.j]} />
            {[0, Math.floor((n - 1) / 2), n - 1].map((i) =>
              share[i][l.j] > 0.09 ? (
                <text key={i} x={x(i) + (i === 0 ? 8 : i === n - 1 ? -8 : 0)} y={y(l.mids[i]) + 4} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className={s.inArea}>
                  {P(share[i][l.j])}
                </text>
              ) : null,
            )}
          </g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <text key={v} x={L - 8} y={y(v) + 4} textAnchor="end" className={s.tick}>
            {v * 100}%
          </text>
        ))}
        {ends.map((e) => (
          <g key={e.k}>
            <path d={`M${w - R + 2},${e.a}L${w - R + 14},${e.y}`} stroke={colors[e.j]} strokeWidth={1.5} fill="none" />
            <rect x={w - R + 17} y={e.y - 5} width={10} height={10} rx={2} fill={colors[e.j]} />
            <text x={w - R + 32} y={e.y + 4} className={s.tick} style={{ fill: "#383838" }}>
              {e.k} <tspan fontWeight={700}>{P(share[n - 1]?.[e.j] ?? 0)}</tspan>
            </text>
          </g>
        ))}
        {labels.map((l, i) => {
          const g = PW / Math.max(1, n - 1);
          return (
            <g key={i}>
              <text x={x(i)} y={h - 8} textAnchor="middle" className={s.tick}>
                {l}
              </text>
              <rect x={Math.max(L, x(i) - g / 2)} y={T} width={i === 0 || i === n - 1 ? g / 2 : g} height={PH} className={s.hit} {...bind(tip(i))} />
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
