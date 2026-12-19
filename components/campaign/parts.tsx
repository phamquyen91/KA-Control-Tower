"use client";

import type { ReactNode } from "react";
import d from "../dash/Dash.module.css";
import { N, P, PP, Pill, SP, useWidth } from "../dash/ui";
import { fcTone } from "./calc";
import s from "./Campaign.module.css";

/** K luôn làm tròn nghìn từ 10K, dưới đó giữ 1 số lẻ. */
export const K = (v: number) =>
  v >= 999_500 ? `${(v / 1e6).toFixed(2).replace(".", ",")}M` : v >= 1e4 ? `${Math.round(v / 1e3)}K` : v >= 1e3 ? `${(v / 1e3).toFixed(1).replace(".", ",")}K` : N(v);

const tone = (v: number | null) => (v == null || Math.abs(v) < 5e-4 ? undefined : v > 0 ? d.up : d.down);
export const Pct = ({ v, digits }: { v: number | null; digits?: number }) => <span className={tone(v)}>{SP(v, digits)}</span>;
/** Chênh lệch tỷ lệ, vào là phân số, in ra pp. */
export const Pts = ({ v }: { v: number | null }) => <span className={tone(v)}>{v == null ? "—" : Math.abs(v) < 5e-4 ? "0,0pp" : PP(v * 100)}</span>;
export const FcPill = ({ v }: { v: number | null }) => <Pill tone={fcTone(v)}>{P(v)}</Pill>;

/** SVG vẽ theo bề rộng thật của khung để chữ không bị phóng. */
export function Plot({ height, min = 0, fallback, label, children }: { height: number; min?: number; fallback: number; label: string; children: (w: number) => ReactNode }) {
  const [ref, measured] = useWidth(fallback);
  const w = Math.max(measured, min);
  return (
    <div className={d.chart} style={{ minWidth: min || undefined }} ref={ref}>
      <svg viewBox={`0 0 ${w} ${height}`} width={w} height={height} role="img" aria-label={label}>
        {children(w)}
      </svg>
    </div>
  );
}

/** Cột đứng, đầu bo tròn. */
export const bar = (x: number, w: number, base: number, top: number, r = 4) => {
  const k = Math.min(r, Math.max(0, base - top), w / 2);
  return `M${x},${base}V${top + k}q0,${-k} ${k},${-k}h${w - 2 * k}q${k},0 ${k},${k}V${base}Z`;
};

export function Group({ id, title, sub, children }: { id: string; title: string; sub?: string; children?: ReactNode }) {
  return (
    <div className={`${d.grp} ${s.group}`} id={id} data-anchor="">
      <h3>
        {title}
        {sub && <small>{sub}</small>}
      </h3>
      {children && <div className={d.ctl}>{children}</div>}
    </div>
  );
}
