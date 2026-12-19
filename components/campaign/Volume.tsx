"use client";

import { useState } from "react";
import type { CampaignCh } from "@/lib/campaignV2";
import d from "../dash/Dash.module.css";
import { COLORS, Card, DC, N, P, SP, Seg, Swatch, useTip, type Raw } from "../dash/ui";
import { CH_COLOR, CH_LABEL, CH_SHORT, CHS, dl, fcTone, growth, pl, ratio, volAt, type Ch, type Ctx } from "./calc";
import { Group, K, Pct, Plot, Pts, bar } from "./parts";
import s from "./Campaign.module.css";

const TONE = { ok: "#2e7d32", warn: "#8a6100", bad: "#c62828", na: "#74777d" };

/* ------------------------------ Đơn tạo D, D+1 so FC ------------------------------ */

export function VolumeTrend({ c, ch }: { c: Ctx; ch: Ch }) {
  const { p, i, range } = c;
  const x = p.ch[ch];
  const rows = range.map((k) => ({
    k,
    v: [x.vol.D0[k], x.vol.D1[k]],
    f: [x.fc.D0[k], x.fc.D1[k]],
    yoy: growth(x.vol.D0[k], volAt(p, ch, p.ly[k])),
  }));
  const hasYoy = rows.some((r) => r.yoy != null);
  const { bind, node } = useTip();
  const H = hasYoy ? 348 : 331,
    B = 268,
    L = 56;
  const max = Math.max(1, ...rows.flatMap((r) => [...r.v, ...r.f]).map((v) => v ?? 0)),
    step = max > 3e5 ? 1e5 : max > 1e5 ? 5e4 : 2e4,
    top = Math.ceil(max / step) * step;
  const Y = (v: number) => B - (v / top) * (B - 20);
  return (
    <>
      <Group id="san-luong" title="Sản lượng qua các kỳ" sub={CH_LABEL[ch]} />
      <Card
        title="Đơn tạo ngày D và D+1 so FC"
        note={`Các kỳ tới kỳ đang chọn. Số dưới cột là mức đạt FC${hasYoy ? " và YoY" : ""}.`}
        legend={
          <>
            <Swatch color={COLORS.orangeLight} label="Ngày D" />
            <Swatch color={COLORS.blueMid} label="Ngày D+1" />
            <Swatch color="#222" label="FC" line />
          </>
        }
        raw={() => ({
          cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Đơn tạo D", "int"], ["FC D", "int"], ["% FC D", "pct"], ["Đơn tạo D+1", "int"], ["FC D+1", "int"], ["% FC D+1", "pct"], ["Ngày thường", "int"], ...(hasYoy ? ([["YoY D", "pct"]] as Raw["cols"]) : [])],
          rows: rows.map((r) => [p.periods[r.k], p.d0[r.k], r.v[0], r.f[0], ratio(r.v[0], r.f[0]), r.v[1], r.f[1], ratio(r.v[1], r.f[1]), x.vol.base[r.k], ...(hasYoy ? [r.yoy] : [])]),
        })}
        chart={() => (
          <>
            <Plot height={H} min={L + 10 + rows.length * 62} fallback={1140} label={`Đơn tạo ngày D và D+1 của ${CH_LABEL[ch]}`}>
              {(w) => {
                const g = Math.min((w - L - 10) / rows.length, 150),
                  bw = Math.min(30, (g - 14) / 2);
                return (
                  <>
                    {Array.from({ length: Math.round(top / step) + 1 }, (_, q) => q * step).map((t) => (
                      <g key={t}>
                        <line x1={L} x2={w - 10} y1={Y(t)} y2={Y(t)} className={t ? d.grid : d.axis} />
                        <text x={L - 6} y={Y(t) + 4} textAnchor="end" className={d.tick}>
                          {t ? `${t / 1e3}K` : 0}
                        </text>
                      </g>
                    ))}
                    {rows.map((r, q) => {
                      const cx = L + q * g + g / 2;
                      return (
                        <g key={r.k}>
                          {[0, 1].map((z) => {
                            const v = r.v[z],
                              f = r.f[z],
                              bx = cx - bw - 2 + z * (bw + 4);
                            if (v == null) return null;
                            const near = f != null && Math.abs(Y(v) - Y(f)) < 14 ? Math.max(v, f) : v;
                            return (
                              <g key={z}>
                                <path d={bar(bx, bw, B, Y(v), 3)} fill={z ? COLORS.blueMid : COLORS.orangeLight} />
                                <text x={bx + bw / 2} y={Y(near) - 5} textAnchor="middle" className={s.val}>
                                  {K(v)}
                                </text>
                                {f != null && <line x1={bx - 2} x2={bx + bw + 2} y1={Y(f)} y2={Y(f)} stroke="#222" strokeWidth={2} />}
                                <text x={cx} y={B + 36 + z * 17} textAnchor="middle" className={d.pc} style={{ fill: TONE[fcTone(ratio(v, f))] }}>
                                  {P(ratio(v, f), 0)}
                                </text>
                              </g>
                            );
                          })}
                          {r.yoy != null && (
                            <text x={cx} y={B + 70} textAnchor="middle" className={d.pc} style={{ fill: r.yoy >= 0 ? TONE.ok : TONE.bad }}>
                              {SP(r.yoy, 0)}
                            </text>
                          )}
                          <text x={cx} y={B + 17} textAnchor="middle" className={r.k === i ? s.cur : s.val}>
                            {pl(c, r.k)}
                          </text>
                          <rect
                            x={cx - g / 2}
                            y={8}
                            width={g}
                            height={H - 10}
                            className={d.hit}
                            {...bind({
                              title: p.periods[r.k],
                              rows: [["Ngày D", N(r.v[0])], ["FC ngày D", N(r.f[0])], ["Ngày D+1", N(r.v[1])], ["FC ngày D+1", N(r.f[1])], ["Ngày thường", N(x.vol.base[r.k])], ...(r.yoy == null ? [] : ([["YoY ngày D", SP(r.yoy)]] as [string, string][]))],
                            })}
                          />
                        </g>
                      );
                    })}
                    {["D/FC", "D+1/FC", ...(hasYoy ? ["YoY (D)"] : [])].map((t, q) => (
                      <text key={t} x={L - 6} y={B + 36 + q * 17} textAnchor="end" className={d.pcLbl}>
                        {t}
                      </text>
                    ))}
                  </>
                );
              }}
            </Plot>
            {node}
          </>
        )}
      />
    </>
  );
}

/* ------------------------------ Sale channel ------------------------------ */

const SELLERS: [string, string, string][] = [
  ["VIP", "VIP Seller", "lấy tại shop"],
  ["VIP FFM", "VIP FFM", "lấy tại shop"],
  ["Normal", "Normal Seller", "lấy tại shop"],
  ["WH", "Kho Shopee (WH)", "lấy từ kho Shopee"],
];
type DayKey = "D0" | "D1" | "base";

/** null khi BI chưa tách nhóm đó ở kỳ này (các kỳ đầu 2026 ghi "Không rõ"). */
const sellerAt = (x: CampaignCh, key: string, k: number, day: DayKey) => {
  const q = x.volSeller.keys.indexOf(key);
  return k < 0 || q < 0 ? null : x.volSeller[day][k][q] || null;
};

export function SellerTable({ c, ch }: { c: Ctx; ch: Ch }) {
  const { p, i, j, y, range } = c;
  const x = p.ch[ch];
  const [view, setView] = useState<"vol" | "share">("vol");
  const [day, setDay] = useState<"D0" | "D1">("D0");
  const share = view === "share";
  const get = (key: string | null, k: number, dk: DayKey = day) => (key ? sellerAt(x, key, k, dk) : volAt(p, ch, k, dk));
  const val = (key: string | null, k: number) => (share ? ratio(get(key, k), volAt(p, ch, k, day)) : get(key, k));
  const groups: [string | null, string, string][] = [...SELLERS.filter(([key]) => range.some((k) => get(key, k) != null)), ...(share ? [] : ([[null, "Tổng", ""]] as [null, string, string][]))];
  const hasLy = groups.some(([key]) => val(key, i) != null && val(key, y) != null);
  const delta = (key: string | null, k: number) => {
    const a = val(key, i),
      b = k < 0 ? null : val(key, k);
    return a == null || b == null ? "—" : share ? <Pts v={a - b} /> : <Pct v={growth(a, b)} />;
  };
  return (
    <Card
      title={`Theo sale channel · ${CH_LABEL[ch]} qua các kỳ, tới ${pl(c, i)}`}
      note="Mỗi hàng có thang riêng để thấy xu hướng của nhóm nhỏ, so giữa các nhóm thì đọc số"
      controls={
        <>
          <Seg label="Xem theo" value={view} onChange={setView} options={[["vol", "Sản lượng"], ["share", "Tỷ trọng"]]} />
          <Seg label="Ngày" value={day} onChange={setDay} options={[["D0", "Ngày D"], ["D1", "Ngày D+1"]]} />
        </>
      }
      raw={() => ({
        cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Nhóm", "text"], ["Đơn tạo D", "int"], ["Tỷ trọng D", "pct"], ["Đơn tạo D+1", "int"], ["Tỷ trọng D+1", "pct"], ["Ngày thường", "int"]],
        rows: range.flatMap((k) => SELLERS.map(([key, name]) => [p.periods[k], p.d0[k], name, get(key, k, "D0"), ratio(get(key, k, "D0"), x.vol.D0[k]), get(key, k, "D1"), ratio(get(key, k, "D1"), x.vol.D1[k]), get(key, k, "base")])),
      })}
      table={() => (
        <table className={`${d.table} ${s.seller}`}>
          <thead>
            <tr>
              <th>Nhóm</th>
              <th>{dl(c, i)}</th>
              <th className={s.strip}>
                <Plot height={18} fallback={620} label="Các kỳ">
                  {(w) => {
                    const g = Math.min(w / range.length, 100);
                    return range.map((k, q) => (
                      <text key={k} x={q * g + g / 2} y={13} textAnchor="middle" className={k === i ? s.cur : s.val}>
                        {pl(c, k)}
                      </text>
                    ));
                  }}
                </Plot>
              </th>
              {j >= 0 && <th>So {dl(c, j)}</th>}
              {hasLy && <th>YoY</th>}
              <th>× ngày thường</th>
            </tr>
          </thead>
          <tbody>
            {groups.map(([key, name, sub]) => {
              const a = get(key, i),
                base = get(key, i, "base"),
                sh = ratio(a, volAt(p, ch, i, day));
              return (
                <tr key={name} className={key ? undefined : s.total}>
                  <td>
                    {name}
                    {sub && (
                      <>
                        <br />
                        <span className={d.sub} style={{ fontWeight: 400 }}>
                          {sub}
                        </span>
                      </>
                    )}
                  </td>
                  <td>
                    {a == null ? (
                      "—"
                    ) : (
                      <>
                        <b style={{ fontSize: 15 }}>{share ? P(sh) : N(a)}</b>
                        {key && (
                          <>
                            <br />
                            <span className={d.sub}>{share ? `${N(a)} đơn` : P(sh)}</span>
                          </>
                        )}
                      </>
                    )}
                  </td>
                  <td className={s.strip}>
                    <Strip c={c} name={name} values={range.map((k) => val(key, k))} orders={range.map((k) => get(key, k))} totals={range.map((k) => volAt(p, ch, k, day))} share={share} color={day === "D0" ? "#cf4d16" : COLORS.blue} />
                  </td>
                  {j >= 0 && <td>{delta(key, j)}</td>}
                  {hasLy && <td>{delta(key, y)}</td>}
                  <td>{a && base ? `${DC(a / base)}×` : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    />
  );
}

function Strip({ c, name, values, orders, totals, share, color }: { c: Ctx; name: string; values: (number | null)[]; orders: (number | null)[]; totals: (number | null)[]; share: boolean; color: string }) {
  const { bind, node } = useTip();
  const H = 70,
    B = H - 2,
    max = Math.max(1e-9, ...values.map((v) => v ?? 0)) * 1.34;
  const firstReal = values.findIndex((v) => v != null),
    gap = firstReal < 0 ? values.length : firstReal;
  return (
    <>
      <Plot height={H} fallback={620} label={`${name}: ${c.range.map((k, q) => `${pl(c, k)} ${N(orders[q])}`).join(", ")}`}>
        {(w) => {
          const g = Math.min(w / values.length, 100);
          return (
            <>
              {gap > 0 && (
                <>
                  <rect x={4} y={20} width={gap * g - 8} height={B - 20} rx={4} fill="#fafaf8" stroke="#c9c9c5" strokeDasharray="4 3" />
                  <text x={(gap * g) / 2} y={(20 + B) / 2 + 4} textAnchor="middle" className={s.val}>
                    {gap * g > 110 ? "BI chưa tách nhóm" : "chưa tách"}
                  </text>
                </>
              )}
              {values.map((v, q) => {
                if (v == null) return null;
                const now = q === values.length - 1,
                  y = B - (v / max) * (B - 4);
                return (
                  <g key={q}>
                    <path d={bar(q * g + g * 0.13, g * 0.74, B, y, 3)} fill={color} opacity={now ? 1 : 0.38} />
                    <text x={q * g + g / 2} y={y - 5} textAnchor="middle" className={now ? s.valOn : s.val}>
                      {share ? P(v) : K(v)}
                    </text>
                    <rect
                      x={q * g}
                      y={0}
                      width={g}
                      height={H}
                      className={d.hit}
                      {...bind({ title: `${name} · ${pl(c, c.range[q])}`, rows: [["Đơn tạo", N(orders[q])], ["Tỷ trọng", P(ratio(orders[q], totals[q]))], ...(q && orders[q - 1] != null ? ([["So kỳ trước", SP(growth(orders[q], orders[q - 1]))]] as [string, string][]) : [])] })}
                    />
                  </g>
                );
              })}
              <line x1={0} x2={w} y1={B} y2={B} className={d.axis} />
            </>
          );
        }}
      </Plot>
      {node}
    </>
  );
}

/* ------------------------------ Kho Shopee ------------------------------ */

export function Warehouse({ c }: { c: Ctx }) {
  const { p, i, j, y, range } = c;
  const get = (ch: Ch, k: number, day: DayKey = "D0") => sellerAt(p.ch[ch], "WH", k, day);
  const total = (k: number) => {
    const a = CHS.map((x) => get(x, k));
    return a.some((v) => v == null) ? null : a[0]! + a[1]!;
  };
  const t = total(i);
  return (
    <>
      <Group id="kho" title="Kho Shopee (Warehouse)" sub="đơn lấy từ kho, seller_type = WH · cả hai kênh" />
      <Card
        title={`Tổng đơn lấy từ kho Shopee · CP ${dl(c, i)}`}
        raw={() => ({
          cols: [["Kỳ", "text"], ["Ngày D", "date"], ["Kênh", "text"], ["Đơn WH D", "int"], ["Tỷ trọng trong kênh", "pct"], ["Đơn WH D+1", "int"], ["Ngày thường", "int"]],
          rows: range.flatMap((k) => CHS.map((x) => [p.periods[k], p.d0[k], CH_LABEL[x], get(x, k), ratio(get(x, k), volAt(p, x, k)), get(x, k, "D1"), get(x, k, "base")])),
        })}
        chart={() => (
          <>
            <div className={d.rowWrap} style={{ marginTop: 2 }}>
              <span className={d.big} style={{ fontSize: 24 }}>
                {N(t)}
              </span>
              {total(j) != null && (
                <span>
                  <b>
                    <Pct v={growth(t, total(j))} />
                  </b>{" "}
                  so {dl(c, j)}
                </span>
              )}
              {total(y) != null && (
                <span>
                  <b>
                    <Pct v={growth(t, total(y))} />
                  </b>{" "}
                  YoY
                </span>
              )}
            </div>
            {t && (
              <div className={s.share}>
                {CHS.map((x) => {
                  const r = get(x, i)! / t;
                  return (
                    <div key={x} style={{ width: `${r * 100}%`, background: CH_COLOR[x], color: "#fff" }} title={`${CH_SHORT[x]} ${P(r)}`}>
                      {r > 0.3 ? `${CH_SHORT[x]} ${P(r, 0)}` : P(r, 0)}
                    </div>
                  );
                })}
              </div>
            )}
            <div className={s.halves}>
              {CHS.map((x) => {
                const v = get(x, i),
                  prev = get(x, j),
                  ly = get(x, y),
                  base = get(x, i, "base");
                return (
                  <div key={x} className={s.half}>
                    <div>
                      <div className={s.halfName}>
                        <i style={{ background: CH_COLOR[x] }} />
                        {CH_SHORT[x]}
                      </div>
                      <div className={s.halfNum} style={{ color: CH_COLOR[x] }}>
                        {N(v)}
                      </div>
                      {prev != null && (
                        <div className={s.stat}>
                          So {dl(c, j)}
                          <b>
                            <Pct v={growth(v, prev)} />
                          </b>
                        </div>
                      )}
                      {ly != null && (
                        <div className={s.stat}>
                          YoY
                          <b>
                            <Pct v={growth(v, ly)} />
                          </b>
                        </div>
                      )}
                      {v && base ? (
                        <div className={s.stat}>
                          Ngày thường<b>{DC(v / base)}×</b>
                        </div>
                      ) : null}
                      <div className={s.stat}>
                        Ngày D+1<b>{N(get(x, i, "D1"))}</b>
                      </div>
                      <div className={s.stat}>
                        Trong tổng {CH_SHORT[x]}
                        <b>{P(ratio(v, volAt(p, x, i)))}</b>
                      </div>
                    </div>
                    <div>
                      <span className={d.lbl}>Đơn tạo ngày D qua các kỳ</span>
                      <WhBars c={c} ch={x} values={range.map((k) => get(x, k))} />
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      />
    </>
  );
}

function WhBars({ c, ch, values }: { c: Ctx; ch: Ch; values: (number | null)[] }) {
  const { bind, node } = useTip();
  const H = 150,
    B = H - 20,
    max = Math.max(1, ...values.map((v) => v ?? 0)) * 1.14;
  return (
    <div className={d.scroll}>
      <Plot height={H} min={values.length * 23} fallback={360} label={`Đơn kho Shopee ${CH_SHORT[ch]} qua các kỳ`}>
        {(w) => {
          const g = Math.min(w / values.length, 60);
          return (
            <>
              {values.map((v, q) => {
                const now = q === values.length - 1,
                  k = c.range[q];
                return (
                  <g key={k}>
                    {v != null && (
                      <>
                        <path d={bar(q * g + 3, g - 6, B, B - (v / max) * (B - 8), 3)} fill={CH_COLOR[ch]} opacity={now ? 1 : 0.38} />
                        <text x={q * g + g / 2} y={B - (v / max) * (B - 8) - 4} textAnchor="middle" className={now ? s.valOn : s.val} style={{ fontSize: 10 }}>
                          {K(v)}
                        </text>
                      </>
                    )}
                    <text x={q * g + g / 2} y={H - 5} textAnchor="middle" className={now ? s.valOn : s.val} style={{ fontSize: 10 }}>
                      {pl(c, k)}
                    </text>
                    <rect x={q * g} y={0} width={g} height={H} className={d.hit} {...bind({ title: `${CH_SHORT[ch]} · ${pl(c, k)}`, rows: [["Đơn kho Shopee", N(v)], ["Trong tổng kênh", P(ratio(v, volAt(c.p, ch, k)))]] })} />
                  </g>
                );
              })}
              <line x1={0} x2={w} y1={B} y2={B} className={d.axis} />
            </>
          );
        }}
      </Plot>
      {node}
    </div>
  );
}
