"use client";

import { useState } from "react";
import { ISLAND_POINTS, OFFSHORE_PATHS, PROVINCES, type Zone } from "@/lib/vnGeo";
import type { CampaignCh } from "@/lib/campaignV2";
import d from "../dash/Dash.module.css";
import { Card, N, P, Pill, Seg, sum, useTip, type Raw } from "../dash/ui";
import { CH_LABEL, METRIC, TARGET, dl, growth, pl, rateTone, rt, type Ch, type Ctx, type Metric } from "./calc";
import { Group, Pct, Plot } from "./parts";
import s from "./Campaign.module.css";

// Hai bản đồ: tỉnh lấy (đơn tạo, 1st-PU) và tỉnh giao (đơn tới hạn giao, 1st-Deli).
// Bấm một tỉnh: bản đồ kia đổi thành tuyến của tỉnh đó, bên dưới hiện lịch sử.

type Side = "from" | "to";
type Mode = "share" | "grow" | "yoy" | "qual";
type View = "all" | "bac" | "nam";

const VIEWBOX: Record<View, string> = { all: "-8 0 918 1010", bac: "40 10 310 290", nam: "70 640 390 370" };
const RAMP: Record<Side, string[]> = {
  from: ["#fdeee5", "#fbd2bb", "#f6a981", "#ee7b45", "#cf4d16", "#8c2b08"],
  to: ["#e9f0f9", "#c5d9f0", "#94b7e3", "#5a8ad0", "#2a5fb3", "#12397c"],
};
const LINE: Record<Side, string> = { from: "#cf4d16", to: "#2a5fb3" };
const SHARE = { at: [0.005, 0.01, 0.02, 0.04, 0.1], label: ["<0,5%", "0,5–1%", "1–2%", "2–4%", "4–10%", "≥10%"] };
const GROW = { at: [-0.2, -0.05, 0.05, 0.2], color: ["#c0392b", "#eba79e", "#eeeeec", "#9fcbb0", "#2f8a57"], label: ["<−20%", "−20 đến −5%", "±5%", "+5 đến +20%", ">+20%"] };
const QUAL = ["#b4232b", "#e58a78", "#f5d9a6", "#5fa777"];
const bin = (v: number, at: number[]) => at.filter((x) => v >= x).length;
const ZONES: [Zone, string][] = [["bac", "Bắc"], ["trung", "Trung"], ["nam", "Nam"]];

interface SideData {
  n: number[];
  total: number;
  prev: number[] | null;
  ly: number[] | null;
  q: (number | null)[] | null;
  flow: boolean;
}

function sideData(c: CampaignCh, ctx: Ctx, side: Side, sel: { k: number; side: Side } | null): SideData | null {
  const { p, i, j, y } = ctx;
  const m: Metric = side === "from" ? "opr" : "odr";
  const flow = sel != null && sel.side !== side;
  const at = (k: number): number[] | null => {
    if (k < 0) return null;
    if (flow) {
      if (!c.prov.od[k].length) return null;
      const out = p.provinces.map(() => 0);
      for (const [a, b, n] of c.prov.od[k]) if ((side === "from" ? b : a) === sel.k) out[side === "from" ? a : b] += n;
      return out;
    }
    return side === "from" ? c.prov.vol[k] : (c.prov.odr[k]?.map((r) => r.n) ?? null);
  };
  const n = at(i);
  const total = n ? sum(n) : 0;
  if (!n || !total) return null;
  return { n, total, prev: at(j), ly: at(y), q: flow ? null : (c.prov[m][i]?.map(rt) ?? null), flow };
}

export default function MapSection({ c: ctx, ch }: { c: Ctx; ch: Ch }) {
  const { p, i, j, y } = ctx;
  const c = p.ch[ch];
  const [mode, setMode] = useState<Mode>("share");
  const [view, setView] = useState<View>("all");
  const [sel, setSel] = useState<{ k: number; side: Side } | null>(null);
  const has = (k: number) => k >= 0 && c.prov.vol[k] != null;
  const modes: [Mode, string][] = [["share", "Tỷ trọng"], ...(has(j) ? ([["grow", `So ${dl(ctx, j)}`]] as [Mode, string][]) : []), ...(has(y) ? ([["yoy", "YoY"]] as [Mode, string][]) : []), ["qual", "1st-PU / 1st-Deli"]];
  const now = modes.some((m) => m[0] === mode) ? mode : "share";
  const pick = (k: number, side: Side) => setSel(sel?.k === k && sel.side === side ? null : { k, side });
  return (
    <>
      <Group id="ban-do" title="Bản đồ lấy và giao" sub={`${CH_LABEL[ch]} · ngày ${dl(ctx, i)}`}>
        <Seg label="Tô màu theo" value={now} onChange={setMode} options={modes} />
        <Seg label="Vùng xem" value={view} onChange={setView} options={[["all", "Cả nước"], ["bac", "Miền Bắc"], ["nam", "Miền Nam"]]} />
      </Group>
      <div className={d.grid2}>
        {(["from", "to"] as Side[]).map((side) => {
          const data = sideData(c, ctx, side, sel);
          return data ? (
            <MapCard key={side} ctx={ctx} side={side} data={data} mode={data.flow ? "share" : now} view={view} sel={sel} onPick={pick} />
          ) : (
            <div key={side} className={d.empty}>
              <b>{side === "from" ? "Tỉnh lấy" : "Tỉnh giao"}</b>
              <span>File BI không có số theo tỉnh cho ngày D của kỳ này.</span>
            </div>
          );
        })}
      </div>
      {sel ? (
        <Detail ctx={ctx} ch={ch} k={sel.k} onClear={() => setSel(null)} />
      ) : (
        <p className={d.note} style={{ margin: 0 }}>
          Bấm vào một tỉnh trên bản đồ hoặc trong bảng để xem lịch sử các kỳ và hàng đi đâu, đến từ đâu.
        </p>
      )}
      <p className={d.note} style={{ margin: 0 }}>
        Ranh giới 34 tỉnh: Cục Đo đạc, Bản đồ và Thông tin địa lý Việt Nam, qua HDX COD-AB (CC BY 3.0 IGO), đã đơn giản hoá.
      </p>
    </>
  );
}

function MapCard({ ctx, side, data, mode, view, sel, onPick }: { ctx: Ctx; side: Side; data: SideData; mode: Mode; view: View; sel: { k: number; side: Side } | null; onPick: (k: number, side: Side) => void }) {
  const { bind, node } = useTip();
  const { p, i, j, y } = ctx;
  const from = side === "from",
    m: Metric = from ? "opr" : "odr",
    ramp = RAMP[side],
    names = p.provinces;
  const ref = mode === "yoy" ? data.ly : data.prev;
  const qAt = [TARGET[m] - 0.1, TARGET[m] - 0.05, TARGET[m] - 5e-4];
  const value = (k: number) => (mode === "share" ? data.n[k] / data.total : mode === "qual" ? (data.q?.[k] ?? null) : growth(data.n[k], ref?.[k]));
  const fill = (k: number) => {
    const v = value(k);
    return v == null ? "#e9e9e6" : mode === "share" ? ramp[bin(v, SHARE.at)] : mode === "qual" ? QUAL[bin(v, qAt)] : GROW.color[bin(v, GROW.at)];
  };
  const pct = (x: number) => Math.round(x * 100);
  const legend: [string, string][] =
    mode === "share"
      ? SHARE.label.map((t, q) => [ramp[q], t])
      : mode === "qual"
        ? [`<${pct(qAt[0])}%`, `${pct(qAt[0])}–${pct(qAt[1])}%`, `${pct(qAt[1])}–${pct(TARGET[m])}%`, `≥${pct(TARGET[m])}% (đạt)`].map((t, q) => [QUAL[q], t])
        : GROW.label.map((t, q) => [GROW.color[q], t]);
  const top = names.map((_, k) => k).filter((k) => data.n[k] > 0).sort((a, b) => data.n[b] - data.n[a]).slice(0, 10);
  const max = Math.max(0.5, data.n[top[0]] / data.total);
  const title = data.flow ? (from ? `Hàng giao ở ${names[sel!.k]} đến từ đâu` : `Hàng lấy ở ${names[sel!.k]} đi đâu`) : from ? "Tỉnh lấy" : "Tỉnh giao";
  const unit = data.flow ? "Đơn của tuyến" : from ? "Đơn tạo" : "Đơn tới hạn giao";
  const u = view === "all" ? 1.7 : 0.6;
  // Vẽ tỉnh đang chọn sau cùng để viền không bị tỉnh bên cạnh che.
  const shapes = PROVINCES.map((g) => ({ g, k: names.indexOf(g[0]) })).sort((a, b) => Number(a.k === sel?.k) - Number(b.k === sel?.k));
  const zoneOf = new Map(PROVINCES.map((g) => [g[0], g[1]]));
  const zones = ZONES.map(([z, label], q) => ({ label, v: sum(data.n.filter((_, k) => zoneOf.get(names[k]) === z)) / data.total, bg: ramp[[4, 2, 1][q]], ink: q ? "#2b2b2b" : "#fff" }));
  const raw = (): Raw => ({
    cols: [["Kỳ", "text"], ["Tỉnh", "text"], [unit, "int"], ["Tỷ trọng", "pct"], ...(data.prev ? ([[`${unit} ${dl(ctx, j)}`, "int"]] as Raw["cols"]) : []), ...(data.ly ? ([[`${unit} ${dl(ctx, y)}`, "int"]] as Raw["cols"]) : []), ...(data.q ? ([[METRIC[m], "pct"]] as Raw["cols"]) : [])],
    rows: names.map((x, k) => [p.periods[i], x, data.n[k], data.n[k] / data.total, ...(data.prev ? [data.prev[k]] : []), ...(data.ly ? [data.ly[k]] : []), ...(data.q ? [data.q[k]] : [])]),
  });
  return (
    <Card
      title={`${title} · 10 tỉnh đầu chiếm ${P(sum(top.map((k) => data.n[k])) / data.total)}`}
      note={data.flow ? "Theo đơn tới hạn giao ngày D" : from ? "Đơn tạo ngày D theo tỉnh lấy" : "Đơn tới hạn giao ngày D theo tỉnh giao"}
      raw={raw}
      chart={() => (
        <>
          <svg className={s.map} viewBox={VIEWBOX[view]} preserveAspectRatio="xMidYMid meet" role="group" aria-label={title}>
            {shapes.map(({ g, k }) => {
              if (k < 0) return <path key={g[0]} d={g[4]} fill="#e9e9e6" stroke="#fff" />;
              const { tabIndex, ...tip } = bind({
                title: names[k],
                rows: [
                  [unit, N(data.n[k])],
                  ["Tỷ trọng", P(data.n[k] / data.total)],
                  ...(data.prev ? [[`So ${dl(ctx, j)}`, fmtGrowth(growth(data.n[k], data.prev[k]))] as [string, string]] : []),
                  ...(data.ly ? [["YoY", fmtGrowth(growth(data.n[k], data.ly[k]))] as [string, string]] : []),
                  ...(data.q ? [[METRIC[m], P(data.q[k])] as [string, string]] : []),
                ],
              });
              return (
                <path
                  key={g[0]}
                  {...tip}
                  tabIndex={tabIndex}
                  role="button"
                  aria-pressed={sel?.k === k && sel.side === side}
                  d={g[4]}
                  fill={fill(k)}
                  fillRule="evenodd"
                  className={`${s.prov} ${sel?.k === k ? s.provOn : ""}`}
                  onClick={() => onPick(k, side)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onPick(k, side);
                  }}
                />
              );
            })}
            {OFFSHORE_PATHS.map((x, q) => (
              <path key={q} d={x} className={s.island} />
            ))}
            {ISLAND_POINTS.map(([x, z], q) => (
              <circle key={q} cx={x} cy={z} r={1.6} className={s.island} />
            ))}
            <text x={560} y={412} fontSize={20} className={s.islandLbl}>
              QĐ. Hoàng Sa
            </text>
            <text x={730} y={795} fontSize={20} className={s.islandLbl}>
              QĐ. Trường Sa
            </text>
            {top.map((k, q) => {
              const g = PROVINCES.find((x) => x[0] === names[k]);
              return g ? (
                <g key={k} className={s.pin}>
                  <circle cx={g[2]} cy={g[3]} r={7 * u} strokeWidth={0.8 * u} />
                  <text x={g[2]} y={g[3] + 3.3 * u} fontSize={9 * u}>
                    {q + 1}
                  </text>
                </g>
              ) : null;
            })}
          </svg>
          <div className={d.legend} style={{ marginTop: 8 }}>
            {legend.map(([color, t]) => (
              <span key={t}>
                <i className={d.sw} style={{ background: color }} />
                {t}
              </span>
            ))}
          </div>
          <div className={s.share}>
            {zones.map((z) => (
              <div key={z.label} style={{ width: `${z.v * 100}%`, background: z.bg, color: z.ink }} title={`Miền ${z.label} ${P(z.v)}`}>
                {z.v > 0.12 ? `${z.label} ${P(z.v, 0)}` : ""}
              </div>
            ))}
          </div>
          <table className={d.table}>
            <thead>
              <tr>
                <th>Tỉnh</th>
                <th style={{ width: "26%", textAlign: "left" }}>Tỷ trọng, thang 0–{P(max, 0)}</th>
                <th>Đơn</th>
                <th>%</th>
                {data.prev && <th>So {dl(ctx, j)}</th>}
                {data.ly && <th>YoY</th>}
                {data.q && <th>{from ? "1st-PU" : "1st-Deli"}</th>}
              </tr>
            </thead>
            <tbody>
              {top.map((k, q) => (
                <tr key={k} className={`${s.click} ${sel?.k === k ? s.on : ""}`} onClick={() => onPick(k, side)}>
                  <td>
                    {q + 1}. {names[k]}
                  </td>
                  <td>
                    <span className={s.barCell}>
                      <i style={{ width: `${(data.n[k] / data.total / max) * 100}%`, background: LINE[side] }} />
                    </span>
                  </td>
                  <td>{N(data.n[k])}</td>
                  <td>
                    <b>{P(data.n[k] / data.total)}</b>
                  </td>
                  {data.prev && (
                    <td>
                      <Pct v={growth(data.n[k], data.prev[k])} digits={0} />
                    </td>
                  )}
                  {data.ly && (
                    <td>
                      <Pct v={growth(data.n[k], data.ly[k])} digits={0} />
                    </td>
                  )}
                  {data.q && (
                    <td>
                      <Pill tone={rateTone(m, data.q[k])}>{P(data.q[k])}</Pill>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {node}
        </>
      )}
    />
  );
}

const fmtGrowth = (v: number | null) => (v == null ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${(Math.abs(v) * 100).toFixed(1).replace(".", ",")}%`);

function Detail({ ctx, ch, k, onClear }: { ctx: Ctx; ch: Ch; k: number; onClear: () => void }) {
  const { p, range } = ctx;
  const { prov } = p.ch[ch];
  const pick = range.map((x) => prov.vol[x]?.[k] ?? null),
    deli = range.map((x) => prov.odr[x]?.[k].n || null),
    pu = range.map((x) => rt(prov.opr[x]?.[k])),
    dv = range.map((x) => rt(prov.odr[x]?.[k]));
  const cells: [string, (number | null)[], boolean, string][] = [
    ["Đơn tạo ngày D (lấy)", pick, false, LINE.from],
    ["Đơn tới hạn giao ngày D", deli, false, LINE.to],
    [METRIC.opr, pu, true, LINE.from],
    [METRIC.odr, dv, true, LINE.to],
  ];
  return (
    <div className={s.detailWrap}>
      <Card
        title={`${p.provinces[k]} · ${CH_LABEL[ch]} qua các kỳ`}
        controls={
          <button type="button" className={d.chip} onClick={onClear}>
            Bỏ chọn
          </button>
        }
        raw={() => ({
          cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Đơn tạo (lấy)", "int"], ["Đơn tới hạn giao", "int"], [METRIC.opr, "pct"], [METRIC.odr, "pct"]],
          rows: range.map((x, q) => [p.periods[x], p.d0[x], pick[q], deli[q], pu[q], dv[q]]),
        })}
        chart={() => (
          <div className={s.sparks}>
            {cells.map(([name, values, pct, color]) => (
              <div key={name}>
                <span className={d.lbl}>{name}</span>
                <div className={s.v}>{pct ? P(values.at(-1)) : N(values.at(-1))}</div>
                <Spark ctx={ctx} name={name} values={values} pct={pct} color={color} />
              </div>
            ))}
          </div>
        )}
      />
    </div>
  );
}

function Spark({ ctx, name, values, pct, color }: { ctx: Ctx; name: string; values: (number | null)[]; pct: boolean; color: string }) {
  const { bind, node } = useTip();
  const pts = values.map((v, q) => [q, v] as const).filter((x): x is readonly [number, number] => x[1] != null);
  if (!pts.length) return null;
  const H = 96,
    vs = pts.map((x) => x[1]),
    lo = pct ? Math.min(...vs) - 0.03 : 0,
    hi = Math.max(...vs) * (pct ? 1 : 1.08);
  const label = (q: number) => pl(ctx, ctx.range[q]);
  return (
    <>
      <Plot height={H} fallback={250} label={`${name}: ${pts.map(([q, v]) => `${label(q)} ${pct ? P(v) : N(v)}`).join(", ")}`}>
        {(w) => {
          const x = (q: number) => 12 + (values.length > 1 ? (q * (w - 24)) / (values.length - 1) : 0),
            y = (v: number) => H - 22 - ((v - lo) / (hi - lo || 1)) * (H - 42);
          return (
            <>
              <path d={pts.map(([q, v], z) => `${z ? "L" : "M"}${x(q)},${y(v)}`).join("")} fill="none" stroke={color} strokeWidth={2} />
              {pts.map(([q, v]) => (
                <circle key={q} cx={x(q)} cy={y(v)} r={q === values.length - 1 ? 5 : 3} fill={color} stroke="#fff" {...bind({ title: label(q), rows: [[name, pct ? P(v) : N(v)]] })} />
              ))}
              <text x={12} y={H - 4} className={s.val}>
                {label(pts[0][0])}
              </text>
              {pts.length > 1 && (
                <text x={w - 12} y={H - 4} textAnchor="end" className={s.val}>
                  {label(pts.at(-1)![0])}
                </text>
              )}
            </>
          );
        }}
      </Plot>
      {node}
    </>
  );
}
