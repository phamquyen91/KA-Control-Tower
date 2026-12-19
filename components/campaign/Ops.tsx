"use client";

import { useState } from "react";
import type { Rate } from "@/lib/campaignV2";
import d from "../dash/Dash.module.css";
import { Card, N, P, Pill, Seg, Swatch, useTip, type Raw } from "../dash/ui";
import { CH_LABEL, METRIC, TARGET, TEAM, diff, dl, pl, rateAt, rateTone, ratio, rt, type Ch, type Ctx, type Metric } from "./calc";
import { Group, Plot, Pts } from "./parts";
import s from "./Campaign.module.css";

type D = "D0" | "D1";
const SERIES: [string | null, string, string][] = [
  [null, "Tất cả", "#383838"],
  ["VIP", "VIP", "#fe5f00"],
  ["VIP FFM", "VIP FFM", "#0e4174"],
  ["Normal", "Normal", "#5f8f3f"],
];
const DESC: Record<Metric, string> = { opr: "Lấy đúng hạn lần 1, theo ngày hẹn lấy", odr: "Giao đúng hạn lần 1, theo ngày tới hạn giao" };
const ZOOM = [["Hà Nội", "Hà Nội"], ["Hồ Chí Minh", "HCM"]];

export default function Ops({ c, ch }: { c: Ctx; ch: Ch }) {
  const [day, setDay] = useState<D>("D0");
  return (
    <>
      <Group id="van-hanh" title="Chỉ số vận hành" sub={CH_LABEL[ch]}>
        <Seg label="Ngày" value={day} onChange={setDay} options={[["D0", "Ngày D"], ["D1", "Ngày D+1"]]} />
      </Group>
      <div className={d.grid2}>
        <RateTrend c={c} ch={ch} m="opr" day={day} />
        <RateTrend c={c} ch={ch} m="odr" day={day} />
        <Teams c={c} ch={ch} m="opr" day={day} />
        <Teams c={c} ch={ch} m="odr" day={day} />
      </div>
      <Cities c={c} ch={ch} />
    </>
  );
}

function RateTrend({ c, ch, m, day }: { c: Ctx; ch: Ch; m: Metric; day: D }) {
  const { bind, node } = useTip();
  const { p, i, j, y, range } = c;
  const x = p.ch[ch];
  const rate = (key: string | null, k: number): Rate | null => (key ? (x[m].seller[day][k][x[m].seller.keys.indexOf(key)] ?? null) : x[m].all[day][k]);
  const series = SERIES.map(([key, name, color]) => ({ key, name, color, v: range.map((k) => rt(rate(key, k))) })).filter((q) => q.v.some((v) => v != null));
  const all = series.flatMap((q) => q.v).filter((v): v is number => v != null);
  const now = rateAt(x, m, i, day),
    dj = diff(now, rateAt(x, m, j, day)),
    dy = diff(now, rateAt(x, m, y, day));
  const lo = Math.max(0, Math.min(0.85, Math.floor(Math.min(1, ...all) * 20) / 20)),
    step = 1 - lo > 0.3 ? 0.1 : 0.05;
  const H = 250,
    L = 42,
    R = 16,
    Y = (v: number) => H - 28 - ((v - lo) / (1 - lo)) * (H - 40);
  return (
    <Card
      title={`${METRIC[m]} qua các kỳ`}
      note={DESC[m]}
      controls={
        <span className={s.cmp}>
          {dj != null && (
            <>
              So {dl(c, j)}{" "}
              <b>
                <Pts v={dj} />
              </b>
            </>
          )}
          {dy != null && (
            <>
              {" "}
              · YoY{" "}
              <b>
                <Pts v={dy} />
              </b>
            </>
          )}
        </span>
      }
      legend={
        <>
          {series.map((q) => (
            <Swatch key={q.name} color={q.color} label={q.name} line />
          ))}
          <Swatch color="#2e7d32" label={`Mục tiêu ${P(TARGET[m], 0)}`} line dashed />
        </>
      }
      raw={() => ({
        cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Ngày", "text"], ["Nhóm", "text"], ["Đúng hạn", "int"], ["Mẫu", "int"], [METRIC[m], "pct"]],
        rows: range.flatMap((k) => series.map((q) => { const r = rate(q.key, k); return [p.periods[k], p.d0[k], day === "D0" ? "D" : "D+1", q.name, r?.ok, r?.n, rt(r)]; })),
      })}
      chart={() => (
        <>
          <Plot height={H} min={L + R + range.length * 34} fallback={560} label={`${METRIC[m]} ${CH_LABEL[ch]}`}>
            {(w) => {
              const g = Math.min((w - L - R) / range.length, 90),
                X = (q: number) => L + g * (q + 0.5);
              return (
                <>
                  {Array.from({ length: Math.round((1 - lo) / step) + 1 }, (_, q) => lo + q * step).map((v) => (
                    <g key={v}>
                      <line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} className={d.grid} />
                      <text x={L - 6} y={Y(v) + 4} textAnchor="end" className={d.tick}>
                        {P(v, 0)}
                      </text>
                    </g>
                  ))}
                  <line x1={L} x2={w - R} y1={Y(TARGET[m])} y2={Y(TARGET[m])} stroke="#2e7d32" strokeDasharray="4 4" />
                  {series.map((q) => (
                    <g key={q.name}>
                      <path d={q.v.map((v, z) => (v == null ? "" : `${q.v[z - 1] == null ? "M" : "L"}${X(z)},${Y(v)}`)).join("")} fill="none" stroke={q.color} strokeWidth={2} />
                      {q.v.map((v, z) => (v == null ? null : <circle key={z} cx={X(z)} cy={Y(v)} r={3.5} fill={q.color} stroke="#fff" />))}
                    </g>
                  ))}
                  {range.map((k, q) => (
                    <g key={k}>
                      <text x={X(q)} y={H - 8} textAnchor="middle" className={k === i ? s.cur : s.val}>
                        {pl(c, k)}
                      </text>
                      <rect x={X(q) - g / 2} y={8} width={g} height={H - 34} className={d.hit} {...bind({ title: p.periods[k], rows: series.filter((z) => z.v[q] != null).map((z) => [z.name, P(z.v[q])]) })} />
                    </g>
                  ))}
                </>
              );
            }}
          </Plot>
          {node}
        </>
      )}
    />
  );
}

function Teams({ c, ch, m, day }: { c: Ctx; ch: Ch; m: Metric; day: D }) {
  const { p, i } = c;
  const { wh, all } = p.ch[ch][m];
  const total = all[day][i]?.n ?? 0;
  const rows = wh.keys
    .map((k, q) => ({ name: TEAM[k] ?? k, now: wh[day][i][q], base: wh.base[i][q] }))
    .filter((r) => r.name !== "?" && r.now != null)
    .sort((a, b) => b.now!.n - a.now!.n);
  return (
    <Card
      title={`${m === "opr" ? "Đội lấy hàng" : "Đội giao hàng"} · ${pl(c, i)}`}
      note={`Xếp theo số đơn, ${day === "D0" ? "ngày D" : "ngày D+1"}`}
      raw={(): Raw => ({
        cols: [["Kỳ", "text"], ["Ngày", "text"], ["Đội", "text"], ["Đúng hạn", "int"], ["Đơn", "int"], [METRIC[m], "pct"], ["Ngày thường", "pct"]],
        rows: rows.map((r) => [p.periods[i], day === "D0" ? "D" : "D+1", r.name, r.now!.ok, r.now!.n, rt(r.now), rt(r.base)]),
      })}
      table={() =>
        rows.length ? (
          <table className={d.table}>
            <thead>
              <tr>
                <th>Đội</th>
                <th>Đơn</th>
                <th>Tỷ trọng</th>
                <th>{METRIC[m]}</th>
                <th>Ngày thường</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{N(r.now!.n)}</td>
                  <td>{P(ratio(r.now!.n, total))}</td>
                  <td>
                    <Pill tone={rateTone(m, rt(r.now))}>{P(rt(r.now))}</Pill>
                  </td>
                  <td>{P(rt(r.base))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className={d.note}>File BI không có số của ngày này.</p>
        )
      }
    />
  );
}

/** Hà Nội và HCM theo TỈNH lấy / giao (không phải vùng HNO của vận hành). */
function Cities({ c, ch }: { c: Ctx; ch: Ch }) {
  const { p, i, range } = c;
  const { prov } = p.ch[ch];
  const at = ZOOM.map(([name, label]) => ({ q: p.provinces.indexOf(name), label })).filter((x) => x.q >= 0);
  const ks = [...range].reverse().filter((k) => prov.vol[k]);
  if (!at.length || !ks.length) return null;
  const cell = (k: number, q: number) => ({ vol: prov.vol[k]![q], pu: rt(prov.opr[k]?.[q]), due: prov.odr[k]?.[q].n || null, dv: rt(prov.odr[k]?.[q]) });
  const pill = (m: Metric, v: number | null) => (v == null ? "—" : <Pill tone={rateTone(m, v)}>{P(v)}</Pill>);
  return (
    <Card
      title="Hà Nội và HCM qua các kỳ"
      note="Ngày D. Đơn lấy = đơn tạo, đơn giao = đơn tới hạn giao"
      raw={() => ({
        cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Tỉnh", "text"], ["Đơn lấy", "int"], [METRIC.opr, "pct"], ["Đơn giao", "int"], [METRIC.odr, "pct"]],
        rows: ks.flatMap((k) => at.map((x) => { const v = cell(k, x.q); return [p.periods[k], p.d0[k], x.label, v.vol, v.pu, v.due, v.dv]; })),
      })}
      table={() => (
        <table className={d.table}>
          <thead>
            <tr>
              <th rowSpan={2}>Kỳ</th>
              {at.map((x) => (
                <th key={x.label} colSpan={4} className={`${s.split} ${s.center}`}>
                  {x.label}
                </th>
              ))}
            </tr>
            <tr>
              {at.flatMap((x) =>
                ["Đơn lấy", "1st-PU", "Đơn giao", "1st-Deli"].map((t, q) => (
                  <th key={x.label + t} className={q ? undefined : s.split} style={{ textAlign: "right", fontWeight: 600 }}>
                    {t}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {ks.map((k) => (
              <tr key={k} className={k === i ? s.on : undefined}>
                <td>{pl(c, k)}</td>
                {at.flatMap((x) => {
                  const v = cell(k, x.q);
                  return [
                    <td key={`${x.q}a`} className={s.split}>
                      {N(v.vol)}
                    </td>,
                    <td key={`${x.q}b`}>{pill("opr", v.pu)}</td>,
                    <td key={`${x.q}c`}>{N(v.due)}</td>,
                    <td key={`${x.q}d`}>{pill("odr", v.dv)}</td>,
                  ];
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    />
  );
}
