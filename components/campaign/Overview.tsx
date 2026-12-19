"use client";

import type { Rate } from "@/lib/campaignV2";
import d from "../dash/Dash.module.css";
import { DC, ExcelButton, N, P, Pill, Swatch, Tag, useTip, type Raw } from "../dash/ui";
import { CHS, CH_COLOR, CH_LABEL, CH_SHORT, CH_TINT, METRIC, TARGET, WEIGHTS, diff, dl, fcAt, fcTone, growth, rateAt, rateTone, ratio, rt, volAt, worstProvinces, worstTeam, type Ch, type Ctx, type Metric, type Tone } from "./calc";
import { FcPill, K, Pct, Plot, Pts, bar } from "./parts";
import s from "./Campaign.module.css";

const METRICS: Metric[] = ["opr", "odr"];

/* ------------------------------ Ba thẻ sản lượng ------------------------------ */

/** ch = null là thẻ Tổng: cột chồng Express + Bulky. */
export function VolumeCard({ c, ch }: { c: Ctx; ch: Ch | null }) {
  const { p, i, j, y } = c;
  const v = volAt(p, ch, i),
    fc = fcAt(p, ch, i),
    prev = volAt(p, ch, j),
    ly = volAt(p, ch, y),
    base = volAt(p, ch, i, "base");
  const ids = [...new Set([y, i - 2, i - 1, i])].filter((k) => k >= 0);
  const name = ch ? CH_SHORT[ch] : "Tổng đơn tạo";
  const raw = (): Raw => ({
    cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Nhóm", "text"], ["Đơn tạo D", "int"], ["FC D", "int"], ["% FC", "pct"], ["Ngày thường", "int"], ...(ch ? METRICS.flatMap((m) => [[`${METRIC[m]} đúng hạn`, "int"], [`${METRIC[m]} mẫu`, "int"], [METRIC[m], "pct"]] as Raw["cols"]) : [])],
    rows: ids.flatMap((k) =>
      (ch ? [ch] : CHS).map((x) => [p.periods[k], p.d0[k], CH_LABEL[x], volAt(p, x, k), fcAt(p, x, k), ratio(volAt(p, x, k), fcAt(p, x, k)), volAt(p, x, k, "base"), ...(ch ? METRICS.flatMap((m) => { const r: Rate | null = p.ch[ch][m].all.D0[k]; return [r?.ok, r?.n, rt(r)]; }) : [])]),
    ),
  });
  const rates = ch ? METRICS.filter((m) => rateAt(p.ch[ch], m, i) != null) : [];
  return (
    <div className={d.card}>
      <div className={s.top}>
        <div>
          <span className={d.lbl}>
            {name} · ngày {dl(c, i)}
          </span>
          <div className={d.big} style={{ color: ch ? CH_COLOR[ch] : "#c94f12" }}>
            {N(v)}
          </div>
        </div>
        <div className={s.kvs}>
          {fc != null && (
            <div>
              <b>
                <Pct v={growth(v, fc)} />
              </b>
              so FC ({N(fc)})
            </div>
          )}
          {prev != null && (
            <div>
              <b>
                <Pct v={growth(v, prev)} />
              </b>
              so {dl(c, j)} ({N(prev)})
            </div>
          )}
          {ly != null && (
            <div>
              <b>
                <Pct v={growth(v, ly)} />
              </b>
              YoY so {dl(c, y)} ({N(ly)})
            </div>
          )}
          {v != null && base ? (
            <div>
              <b>{DC(v / base)}×</b>
              ngày thường
            </div>
          ) : null}
        </div>
      </div>
      <div className={s.legendRow}>
        <div className={d.legend} style={{ margin: 0 }}>
          {!ch && (
            <>
              <Swatch color={CH_COLOR.SPE} label="Express" />
              <Swatch color={CH_COLOR.SPB} label="Bulky" />
              <span>% = tỷ trọng</span>
            </>
          )}
        </div>
        <ExcelButton title={ch ? `${CH_LABEL[ch]} ngày D` : "Tổng đơn tạo ngày D"} raw={raw} />
      </div>
      <MiniBars c={c} ch={ch} ids={ids} fc={fc} />
      {ch && rates.length > 0 && (
        <div className={s.rates}>
          {rates.map((m) => {
            const r = rateAt(p.ch[ch], m, i),
              b = rateAt(p.ch[ch], m, i, "base");
            return (
              <span key={m}>
                {METRIC[m]} <Pill tone={rateTone(m, r)}>{P(r)}</Pill> {b != null && `ngày thường ${P(b)}`}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function MiniBars({ c, ch, ids, fc }: { c: Ctx; ch: Ch | null; ids: number[]; fc: number | null }) {
  const { bind, node } = useTip();
  const { p, i, y } = c;
  const H = ch ? 180 : 214,
    B = H - 22,
    vals = ids.map((k) => volAt(p, ch, k)),
    top = Math.max(1, ...vals.map((v) => v ?? 0), fc ?? 0) * 1.16,
    Y = (v: number) => B - (v / top) * (B - 14);
  const sep = ids[0] === y && ids.length > 1 && y < i - 2;
  return (
    <>
      <Plot height={H} fallback={340} label={`${ch ? CH_LABEL[ch] : "Tổng"}: ${ids.map((k, q) => `${dl(c, k)} ${N(vals[q])}`).join(", ")}`}>
        {(w) => {
          const g = Math.min(110, (w - 70) / Math.max(3, ids.length)),
            bw = Math.min(54, g * 0.72);
          return (
            <>
              {ids.map((k, q) => {
                const v = vals[q];
                if (v == null) return null;
                const now = k === i,
                  old = sep && q === 0,
                  x = q * g + (g - bw) / 2,
                  cx = x + bw / 2,
                  yf = now && fc ? Y(fc) : null;
                // Vạch FC nằm sát số trên đầu cột thì nhường chỗ cho vạch.
                const clash = yf != null && yf > Y(v) - 20 && yf <= Y(v) + 2;
                const parts = ch ? null : CHS.map((x2) => volAt(p, x2, k) ?? 0);
                const mid = Y(parts ? parts[0] : 0);
                const place = (lo: number, hi: number) => {
                  const m = (lo + hi) / 2;
                  return yf == null || Math.abs(yf - m) > 10 || yf > lo || yf < hi ? m : lo - yf > yf - hi ? (lo + yf) / 2 : (hi + yf) / 2;
                };
                return (
                  <g key={k}>
                    {parts ? (
                      <>
                        <rect x={x} y={mid + 1} width={bw} height={Math.max(0, B - mid - 1)} fill={CH_COLOR.SPE} opacity={now ? 1 : old ? 0.22 : 0.42} />
                        <path d={bar(x, bw, mid - 1, Y(v))} fill={CH_COLOR.SPB} opacity={now ? 1 : old ? 0.22 : 0.42} />
                        {([[parts[0], B, mid], [parts[1], mid, Y(v)]] as const).map(([n, lo, hi], z) =>
                          lo - hi >= 15 ? (
                            <text key={z} x={cx} y={place(lo, hi) + 4} textAnchor="middle" className={s.valOn} style={{ fill: now ? "#fff" : "#2b2b2b" }}>
                              {P(n / v, 0)}
                            </text>
                          ) : null,
                        )}
                      </>
                    ) : (
                      <path d={bar(x, bw, B, Y(v))} fill={now ? CH_COLOR[ch!] : CH_TINT[ch!]} opacity={old ? 0.55 : 1} />
                    )}
                    <text
                      x={cx}
                      y={!clash ? Y(v) - 5 : ch ? Y(v) + 16 : Math.min(yf!, Y(v)) - 6}
                      textAnchor="middle"
                      className={s.valOn}
                      style={clash && ch ? { fill: "#fff" } : undefined}
                    >
                      {K(v)}
                    </text>
                    {yf != null && (
                      <>
                        <line x1={x - 6} x2={x + bw + 6} y1={yf} y2={yf} stroke="#222" strokeWidth={1.8} strokeDasharray="5 3" />
                        <text x={x + bw + 9} y={yf + 4} className={s.valOn}>
                          FC {K(fc!)}
                        </text>
                      </>
                    )}
                    <text x={cx} y={H - 6} textAnchor="middle" className={now ? s.valOn : s.val}>
                      {dl(c, k)}
                    </text>
                    <rect
                      x={q * g}
                      y={0}
                      width={g}
                      height={H}
                      className={d.hit}
                      {...bind({
                        title: p.periods[k],
                        rows: [["Đơn tạo ngày D", N(v)], ["FC", N(fcAt(p, ch, k))], ["Đạt FC", P(ratio(v, fcAt(p, ch, k)))], ...(parts ? CHS.map((x2, z) => [CH_SHORT[x2], `${N(parts[z])} · ${P(parts[z] / v)}`] as [string, string]) : [])],
                      })}
                    />
                  </g>
                );
              })}
              <line x1={0} x2={w} y1={B} y2={B} className={d.axis} />
              {sep && <line x1={g} x2={g} y1={20} y2={H - 4} stroke="#d5d5d2" strokeDasharray="2 3" />}
            </>
          );
        }}
      </Plot>
      {node}
    </>
  );
}

/* ------------------------------ Nhận xét theo kênh ------------------------------ */

const word = (v: number) => (v > 0 ? "tăng" : "giảm");
const abs = (v: number, digits = 1) => `${DC(Math.abs(v) * 100, digits)}`;

export function Notes({ c, ch }: { c: Ctx; ch: Ch }) {
  const { p, i, j, y } = c;
  const x = p.ch[ch],
    v = volAt(p, ch, i),
    fc = fcAt(p, ch, i),
    prev = volAt(p, ch, j),
    ly = volAt(p, ch, y),
    rf = ratio(v, fc),
    dj = growth(v, prev),
    dy = growth(v, ly),
    w = x.weight;
  const points: { tone: Tone; title: string; text: string }[] = [];

  const vol: string[] = [];
  if (rf != null) vol.push(`${rf >= 1 ? "Vượt" : "Hụt"} FC ${abs(rf - 1)}% (${rf >= 1 ? "+" : "−"}${N(Math.abs(v! - fc!))} đơn)`);
  if (dj != null) {
    vol.push(`${word(dj)} ${abs(dj)}% so ${dl(c, j)}`);
    const a = x.prov.vol[i],
      b = x.prov.vol[j];
    if (a && b) {
      const movers = a
        .map((n, q) => ({ name: p.provinces[q], n: n - b[q] }))
        .sort((m, n) => (dj > 0 ? n.n - m.n : m.n - n.n))
        .slice(0, 3)
        .filter((m) => m.n * dj > 0);
      if (movers.length) vol.push(`${word(dj)} nhiều nhất ở ${movers.map((m) => `${m.name} (${m.n > 0 ? "+" : "−"}${K(Math.abs(m.n))})`).join(", ")}`);
    }
  }
  let volText = vol.length ? `${vol.join(", ")}.` : "";
  const wv = w?.vol[i],
    wf = w?.fc[i];
  if (wv) {
    const bits = wf ? WEIGHTS.map((name, q) => `${name} đạt ${P(wv[q] / wf[q], 0)} FC`) : [];
    volText += ` ${[...bits, `15kg++ chiếm ${P(wv[1] / (wv[0] + wv[1]), 0)} sản lượng`].join(", ")}.`;
  }
  if (dy != null) volText += ` YoY ${word(dy)} ${abs(dy)}%.`;
  if (volText) points.push({ tone: fcTone(rf), title: "Sản lượng", text: volText });

  for (const m of METRICS) {
    const r = rateAt(x, m, i);
    if (r == null) continue;
    const a = diff(r, rateAt(x, m, j)),
      b = diff(r, rateAt(x, m, y)),
      ok = rateTone(m, r) === "ok";
    let t = `${P(r)}, ${ok ? "đạt" : "hụt"} mục tiêu ${P(TARGET[m], 0)}${ok ? "" : ` ${abs(TARGET[m] - r)}pp`}`;
    if (a != null) t += Math.abs(a) < 5e-4 ? `, ngang ${dl(c, j)}` : `, ${word(a)} ${abs(a)}pp so ${dl(c, j)}`;
    t += ".";
    const team = worstTeam(x, m, i);
    if (team && (team.v! < TARGET[m] || (team.base != null && team.base - team.v! > 0.01))) t += ` Đội thấp nhất: ${team.name} ${P(team.v)}${team.base == null ? "" : ` (ngày thường ${P(team.base)})`}.`;
    const prov = worstProvinces(p, x, m, i);
    if (prov.length && prov[0].v! < TARGET[m]) t += ` Tỉnh ${m === "opr" ? "lấy" : "giao"} thấp nhất: ${prov.map((q) => `${q.name} ${P(q.v)}`).join(", ")}.`;
    if (b != null) t += ` YoY ${word(b)} ${abs(b)}pp.`;
    points.push({ tone: ok && a != null && a < -0.02 ? "warn" : rateTone(m, r), title: METRIC[m], text: t });
  }

  type Line = { name: string; sub?: boolean; team?: boolean; now: number | null; prev: number | null; ly: number | null; ref: number | null; m?: Metric };
  const at = <T,>(a: (T | null)[] | undefined, k: number) => (k < 0 ? null : (a?.[k] ?? null));
  const lines: Line[] = [
    { name: "Sản lượng ngày D", now: v, prev, ly, ref: fc },
    ...(wv ? WEIGHTS.map((name, q) => ({ name, sub: true, team: w!.from[i] === "team", now: wv[q], prev: w!.from[j] === w!.from[i] ? (at(w!.vol, j)?.[q] ?? null) : null, ly: w!.from[y] === w!.from[i] ? (at(w!.vol, y)?.[q] ?? null) : null, ref: wf?.[q] ?? null })) : []),
    ...METRICS.flatMap((m): Line[] => {
      if (rateAt(x, m, i) == null) return [];
      const byW = at(w?.[m], i);
      return [
        { name: METRIC[m], now: rateAt(x, m, i), prev: rateAt(x, m, j), ly: rateAt(x, m, y), ref: TARGET[m], m },
        ...(byW ? WEIGHTS.map((name, q) => ({ name, sub: true, now: rt(byW[q]), prev: rt(at(w![m], j)?.[q]), ly: rt(at(w![m], y)?.[q]), ref: TARGET[m], m })) : []),
      ];
    }),
  ];
  const hasPrev = lines.some((l) => l.prev != null),
    hasLy = lines.some((l) => l.ly != null);
  const cmp = (l: Line, o: number | null) => (o == null ? "—" : l.m ? <Pts v={diff(l.now, o)} /> : <Pct v={growth(l.now, o)} />);
  return (
    <div className={d.card}>
      <div className={d.cardHead}>
        <h4>
          {CH_LABEL[ch]} · nhận xét CP {dl(c, i)}
        </h4>
        <ExcelButton
          title={`${CH_LABEL[ch]} nhận xét CP ${dl(c, i)}`}
          raw={() => ({
            cols: [["Chỉ số", "text"], ["Nguồn", "text"], ["Kỳ này", "dec"], ["FC / mục tiêu", "dec"], ["Kỳ trước", "dec"], ["Cùng kỳ năm trước", "dec"]],
            rows: lines.map((l) => [l.name, l.team ? "Report team" : "BI", l.now, l.ref, l.prev, l.ly]),
          })}
        />
      </div>
      <ul className={s.points}>
        {points.map((t) => (
          <li key={t.title} className={s[t.tone]}>
            <b>{t.title}</b>
            {t.text}
          </li>
        ))}
      </ul>
      <div className={d.scroll}>
        <table className={d.table}>
          <thead>
            <tr>
              <th>Chỉ số</th>
              <th>{dl(c, i)}</th>
              <th>So FC / mục tiêu</th>
              {hasPrev && <th>So {dl(c, j)}</th>}
              {hasLy && <th>YoY ({dl(c, y)})</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, q) => (
              <tr key={q} className={l.sub ? s.subRow : undefined}>
                <td>
                  {l.name} {l.team && <Tag>Report team</Tag>}
                </td>
                <td>
                  <b>{l.m ? P(l.now) : N(l.now)}</b>
                </td>
                <td>{l.m ? <Pts v={diff(l.now, l.ref)} /> : <FcPill v={ratio(l.now, l.ref)} />}</td>
                {hasPrev && <td>{cmp(l, l.prev)}</td>}
                {hasLy && <td>{cmp(l, l.ly)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {wv && w!.from[i] === "team" && (
        <p className={d.note} style={{ margin: "8px 0 0" }}>
          Hai nhóm khối lượng lấy từ report team, cộng lại {N(wv[0] + wv[1])} đơn, không bằng tổng của BI.
        </p>
      )}
    </div>
  );
}
