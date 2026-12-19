"use client";

import { useState, type ReactNode } from "react";
import type { Breakdown, CampaignCh, CampaignV2Payload, Rate } from "@/lib/campaignV2";
import s from "./dash/Dash.module.css";
import { COLORS, Card, ColumnChart, ExportCtx, LineChart, N, P, PP, Pill, SP, ShareCell, Swatch, Table, fcColor, sum, type Raw } from "./dash/ui";
import { gateFor, useApi } from "./dash/useApi";

// Page "Campaign Shopee" — dựng theo mock-up v3, số từ /api/campaign (campaignV2).

type Ch = "SPB" | "SPE";
const CH_LABEL: Record<Ch, string> = { SPB: "Shopee Bulky", SPE: "Shopee Express" };
const SELLERS = ["VIP", "VIP FFM", "Normal"];
const SELLER_LABEL: Record<string, string> = { VIP: "VIP Seller", "VIP FFM": "VIP FFM", Normal: "Normal Seller" };

const rt = (r: Rate | null | undefined) => (r && r.n > 0 ? r.ok / r.n : null);
const dLbl = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const short = (p: string) => p.replace(/^CP\s*/, "").replace(/\/20(\d\d)$/, "/$1");
const ratio = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? null : a / b);
/** Màu cho tỷ lệ so ngày thường: thấp hơn 2pp là đỏ, 1pp là vàng. */
const vsBase = (v: number | null, base: number | null) =>
  v == null || base == null ? undefined : v - base <= -0.02 ? "#c62828" : v - base <= -0.01 ? "#8a6100" : "#2e7d32";

/** `initial` chỉ dùng cho trang xem thử lúc dev; bình thường số đi qua API có kiểm tra quyền. */
export default function CampaignPageV2({ initial }: { initial?: CampaignV2Payload } = {}) {
  const state = useApi<CampaignV2Payload>(initial ? null : "/api/campaign");
  if (initial) return <Campaign p={initial} />;
  const gate = gateFor(state, "Tab Campaign Shopee");
  if (state.status !== "ready") return gate;
  if (!state.payload.periods.length)
    return gateFor({ status: "error", message: "Nguồn campaign chưa có kỳ nào." }, "Tab Campaign Shopee");
  return <Campaign p={state.payload} />;
}

function Campaign({ p }: { p: CampaignV2Payload }) {
  const last = p.periods.length - 1;
  const [sel, setSel] = useState(last);
  const [cmp, setCmp] = useState(Math.max(0, last - 1));
  const [ch, setCh] = useState<Ch>("SPB");
  const c = p.ch[ch];
  return (
    <div className={s.page}>
      <div className={s.rng}>
        <label>
          Kỳ{" "}
          <select value={sel} onChange={(e) => setSel(+e.target.value)}>
            {p.periods.map((x, i) => (
              <option key={x} value={i}>
                {short(x)} ({dLbl(p.d0[i])})
              </option>
            ))}
          </select>
        </label>
        <label>
          so với{" "}
          <select value={cmp} onChange={(e) => setCmp(+e.target.value)}>
            {p.periods.map((x, i) => (
              <option key={x} value={i}>
                {short(x)}
              </option>
            ))}
          </select>
        </label>
        <span className={s.fine}>
          Ngày thường = bình quân 7 ngày trước kỳ. Số chốt tới {dLbl(p.dataThrough)}; kỳ chỉ coi là chốt sau D+1 thêm {p.settleDays} ngày.
        </span>
      </div>

      <div className={s.sec} id="ov">
        <h2>Tổng quan · {p.periods[sel]}</h2>
        <span className={s.sub}>Chỉ ngày D · cả hai kênh, không đổi theo nút bên dưới</span>
      </div>
      <div className={s.grid3}>
        {(["SPB", "SPE"] as Ch[]).map((k) => (
          <Overview key={k} ch={k} c={p.ch[k]} p={p} i={sel} j={cmp} />
        ))}
        <Alerts p={p} i={sel} />
      </div>

      <div className={s.bar}>
        <div className={s.tabs} role="group" aria-label="Chọn kênh">
          {(["SPB", "SPE"] as Ch[]).map((k) => (
            <button key={k} type="button" className={s.tab} aria-pressed={k === ch} onClick={() => setCh(k)}>
              {CH_LABEL[k]}
            </button>
          ))}
        </div>
        <nav className={s.jump} aria-label="Đi tới mục">
          <a href="#sl">Sản lượng</a>
          <a href="#vh">Vận hành</a>
          <a href="#zoom">HNO / HCM</a>
          <a href="#doi">Đội vận hành</a>
        </nav>
      </div>

      <ExportCtx
        value={{
          prefix: `Campaign-${ch}`,
          through: p.dataThrough,
          info: [["Kênh", CH_LABEL[ch]], ["Số chốt tới", p.dataThrough], ["Ngày thường", "Bình quân 7 ngày trước kỳ"], ["Nguồn", "File BI CP OPR ODR; FC tháng trên Drive"]],
        }}
      >
        <Volume key={`v${ch}`} c={c} p={p} i={sel} j={cmp} />
        <Ops key={`o${ch}`} c={c} p={p} i={sel} />
        <Zoom c={c} p={p} i={sel} j={cmp} />
        <Teams c={c} p={p} i={sel} />
      </ExportCtx>

      <div className={s.foot}>
        <b>Cách tính và nguồn</b>
        <ul>
          <li>
            File BI &quot;CP OPR ODR&quot;: đơn tạo theo created date; OPR theo ngày hẹn lấy (order date, mẫu = mọi đơn hẹn lấy ngày đó); ODR theo
            ngày tới hạn giao (mẫu = đơn tới hạn ngày đó). Tỷ lệ = cộng tử số / cộng mẫu số, không lấy trung bình các tỷ lệ.
          </li>
          <li>
            {p.aggSource.kind === "live" ? `Bản gộp tự động, đọc lúc ${p.aggSource.asOf}.` : `Bản chụp ngày ${p.aggSource.asOf}.`}
            {p.aggSource.reason && <> Chưa đọc được bản gộp trực tiếp: {p.aggSource.reason}.</>}
          </li>
          <li>Đơn tạo so FC Assigned (số tạo) của ngày D và D+1.</li>
          <li>
            FC: folder FC tháng trên Drive —{" "}
            {p.fcSource.kind === "live" ? `bóc tự động, lần gần nhất ${p.fcSource.asOf}` : "đang dùng FC lưu trong repo"}; có FC tới{" "}
            {p.fcSource.lastDate ? `${p.fcSource.lastDate.slice(8, 10)}/${p.fcSource.lastDate.slice(5, 7)}/${p.fcSource.lastDate.slice(0, 4)}` : "—"}.
            {p.fcSource.lastDate && p.fcSource.lastDate < p.dataThrough && <b> Chưa có file FC cho các ngày sau đó — các ô so FC để trống.</b>}
            {p.fcSource.reason && <> Chưa đọc được tab fc_daily: {p.fcSource.reason}.</>}
            {p.fcSource.warnings.length > 0 && <> Cảnh báo khi bóc: {p.fcSource.warnings.join("; ")}.</>}
          </li>
          <li>Nguồn mới chỉ có các kỳ 2026, chưa có 1st-PU, 1st-Deli, FD — các chỉ số này sẽ hiện khi team data bổ sung.</li>
          <li>Sản lượng giao theo địa bàn = số đơn tới hạn giao (mẫu ODR) theo vùng giao.</li>
        </ul>
      </div>
    </div>
  );
}

function Group({ id, title, sub }: { id: string; title: string; sub?: string }) {
  return (
    <div className={s.grp} id={id}>
      <h3>
        {title}
        {sub && <small>{sub}</small>}
      </h3>
    </div>
  );
}

/* ------------------------------ Tổng quan ------------------------------ */

function Overview({ ch, c, p, i, j }: { ch: Ch; c: CampaignCh; p: CampaignV2Payload; i: number; j: number }) {
  const v = c.vol.D0[i],
    fc = c.fc.D0[i],
    base = c.vol.base[i],
    vj = c.vol.D0[j];
  const ly = p.ly[i];
  const vy = ly >= 0 ? c.vol.D0[ly] : null;
  const pf = ratio(v, fc);
  const opr = rt(c.opr.all.D0[i]),
    odr = rt(c.odr.all.D0[i]);
  const oprJ = rt(c.opr.all.D0[j]),
    odrJ = rt(c.odr.all.D0[j]);
  const oprB = rt(c.opr.all.base[i]),
    odrB = rt(c.odr.all.base[i]);
  const delta = (a: number | null, b: number | null) => (a == null || b == null ? null : (a - b) * 100);
  return (
    <div className={s.card}>
      <div className={s.row}>
        <span className={s.ch}>{CH_LABEL[ch]}</span>
        {p.settled[i] ? <Pill tone="ok">Đã chốt</Pill> : <Pill tone="warn">Chưa chốt — ODR còn chạy</Pill>}
      </div>
      <span className={s.lbl}>Đơn tạo ngày D ({dLbl(p.d0[i])})</span>
      <div className={s.big}>{N(v)}</div>
      <div className={s.rowWrap}>
        <span>
          FC<b style={{ color: fcColor(pf) }}>{pf == null ? "—" : P(pf)}</b>
        </span>
        <span>
          ×ngày thường<b>{base ? `${(v! / base).toFixed(1).replace(".", ",")}×` : "—"}</b>
        </span>
        <span>
          so {short(p.periods[j])}
          <b style={{ color: v != null && vj ? (v >= vj ? "#2e7d32" : "#c62828") : undefined }}>{SP(ratio(v, vj) == null ? null : ratio(v, vj)! - 1)}</b>
        </span>
      </div>
      <div className={s.slot}>
        {vy != null ? (
          <span>
            Cùng kỳ năm trước <b>{N(vy)}</b> · YoY{" "}
            <b style={{ color: v != null && v >= vy ? "#2e7d32" : "#c62828" }}>{SP(ratio(v, vy) == null ? null : ratio(v, vy)! - 1)}</b>
          </span>
        ) : (
          <span className={s.fine}>YoY: chưa có kỳ này của năm trước (nguồn bắt đầu từ 2026).</span>
        )}
      </div>
      <div className={s.dd}>
        <span>
          D+1<b>{N(c.vol.D1[i])}</b>
        </span>
        <span>
          FC D<b>{N(fc)}</b>
        </span>
        <span>
          Ngày thường<b>{N(base)}</b>
        </span>
        <span>
          {short(p.periods[j])} D<b>{N(vj)}</b>
        </span>
      </div>
      <div className={s.opl}>
        {(
          [
            ["OPR ngày D", opr, oprB, delta(opr, oprJ)],
            ["ODR ngày D", odr, odrB, delta(odr, odrJ)],
          ] as [string, number | null, number | null, number | null][]
        ).map(([k, x, b, d]) => (
          <div key={k} style={{ background: x == null ? "var(--bg)" : x - (b ?? x) <= -0.02 ? "var(--danger-tint)" : "var(--success-tint)" }}>
            {k}
            <b style={{ color: vsBase(x, b) }}>{P(x)}</b>
            ngày thường {P(b)} · so {short(p.periods[j])} {PP(d)}
          </div>
        ))}
      </div>
    </div>
  );
}

function Alerts({ p, i }: { p: CampaignV2Payload; i: number }) {
  const items: { warn: boolean; title: string; text: string }[] = [];
  for (const k of ["SPB", "SPE"] as Ch[]) {
    const c = p.ch[k];
    for (const [name, m] of [
      ["OPR", c.opr],
      ["ODR", c.odr],
    ] as const) {
      for (const day of ["D0", "D1"] as const) {
        const x = rt(m.all[day][i]),
          b = rt(m.all.base[i]);
        if (x != null && b != null && x - b <= -0.02) {
          // vùng kéo xuống nhiều nhất: số đơn trễ vượt mức ngày thường
          const reg = m.region.keys
            .map((key, q) => {
              const r = m.region[day][i][q];
              const rb = rt(m.region.base[i][q]);
              return { key, miss: r && rb != null ? r.n * (rb - r.ok / r.n) : 0 };
            })
            .sort((a, b2) => b2.miss - a.miss)[0];
          items.push({
            warn: x - b > -0.05,
            title: `${k} ${name} ${day === "D0" ? "ngày D" : "D+1"} ${P(x)} (ngày thường ${P(b)})`,
            text: reg && reg.miss > 0 ? `Vùng kéo xuống nhiều nhất: ${reg.key}.` : "Giảm đều các vùng.",
          });
        }
      }
    }
    const pf = ratio(c.vol.D0[i], c.fc.D0[i]);
    if (pf != null && Math.abs(pf - 1) > 0.15)
      items.push({ warn: Math.abs(pf - 1) <= 0.25, title: `${k} đơn tạo ngày D đạt ${P(pf)} FC`, text: `Thực tế ${N(c.vol.D0[i])} so FC ${N(c.fc.D0[i])}.` });
  }
  return (
    <div className={s.card}>
      <div className={s.row}>
        <span className={s.ch}>Cần chú ý</span>
        <span className={s.fine}>{p.periods[i]}</span>
      </div>
      {items.length ? (
        <ul className={s.alerts}>
          {items.slice(0, 6).map((a) => (
            <li key={a.title} className={a.warn ? s.w : undefined}>
              <b>{a.title}</b>
              {a.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.note}>Không có chỉ số nào thấp hơn ngày thường quá 2pp, đơn tạo lệch FC trong ±15%.</p>
      )}
      {!p.settled[i] && <p className={s.note}>Kỳ chưa chốt: ODR và OPR còn có thể đổi.</p>}
    </div>
  );
}

/* ------------------------------ Sản lượng ------------------------------ */

function Volume({ c, p, i, j }: { c: CampaignCh; p: CampaignV2Payload; i: number; j: number }) {
  const labels = p.periods.map(short);
  const pctD = c.vol.D0.map((v, k) => ratio(v, c.fc.D0[k]));
  const pctD1 = c.vol.D1.map((v, k) => ratio(v, c.fc.D1[k]));
  const yoy = c.vol.D0.map((v, k) => (p.ly[k] >= 0 ? ratio(v, c.vol.D0[p.ly[k]]) : null)).map((x) => (x == null ? null : x - 1));
  const hasYoy = yoy.some((x) => x != null);
  return (
    <>
      <Group id="sl" title="Sản lượng" sub="đơn tạo theo created date" />
      <div className={s.grid1}>
        <Card
          title="Đơn tạo ngày D và D+1 qua các kỳ"
          note="Đường đứt xám = ngày thường (bình quân 7 ngày trước kỳ). % dưới cột là so FC Assigned ngày tương ứng; YoY tự hiện khi có kỳ cùng tên năm trước."
          legend={
            <>
              <Swatch color={COLORS.orange} label="Ngày D" />
              <Swatch color={COLORS.blue} label="D+1" />
              <Swatch color={COLORS.grey} label="Ngày thường" line dashed />
            </>
          }
          chart={() => (
            <ColumnChart
              grouped
              labels={labels}
              series={[
                { name: "D", color: COLORS.orange, values: c.vol.D0 },
                { name: "D+1", color: COLORS.blue, values: c.vol.D1 },
              ]}
              line={{ values: c.vol.base, color: COLORS.grey }}
              pctRows={[
                { label: "% FC D", cells: pctD.map((x) => (x == null ? null : [P(x, 0), fcColor(x)])) },
                { label: "% FC D+1", cells: pctD1.map((x) => (x == null ? null : [P(x, 0), fcColor(x)])) },
                ...(hasYoy ? [{ label: "YoY D", cells: yoy.map((x) => (x == null ? null : [SP(x, 0), x >= 0 ? "#2e7d32" : "#c62828"])) as ([string, string] | null)[] }] : []),
              ]}
              tip={(k) => ({
                title: `${p.periods[k]} (${dLbl(p.d0[k])})`,
                rows: [
                  ["Ngày D", N(c.vol.D0[k])],
                  ["FC D", N(c.fc.D0[k])],
                  ["D+1", N(c.vol.D1[k])],
                  ["FC D+1", N(c.fc.D1[k])],
                  ["Ngày thường", N(c.vol.base[k])],
                ],
              })}
            />
          )}
          raw={() => ({
            cols: [["Kỳ", "text"], ["Ngày D (ngày)", "date"], ["Đơn tạo D", "int"], ["FC Assigned D", "int"], ["% FC D", "pct"], ["Đơn tạo D+1", "int"], ["FC Assigned D+1", "int"], ["% FC D+1", "pct"], ["Ngày thường", "int"], ["YoY D", "pct"]],
            rows: p.periods.map((x, k) => [x, p.d0[k], c.vol.D0[k], c.fc.D0[k], pctD[k], c.vol.D1[k], c.fc.D1[k], pctD1[k], c.vol.base[k], yoy[k]]),
          })}
          table={() => (
            <Table
              head={["Kỳ", "Ngày D", "FC D", "% FC", "D+1", "FC D+1", "% FC", "Ngày thường", "D × ngày thường", ...(hasYoy ? ["YoY D"] : [])]}
              rows={p.periods.map((x, k) => [
                x,
                N(c.vol.D0[k]),
                N(c.fc.D0[k]),
                P(pctD[k]),
                N(c.vol.D1[k]),
                N(c.fc.D1[k]),
                P(pctD1[k]),
                N(c.vol.base[k]),
                c.vol.base[k] ? `${(c.vol.D0[k]! / c.vol.base[k]!).toFixed(2).replace(".", ",")}×` : "—",
                ...(hasYoy ? [SP(yoy[k])] : []),
              ])}
            />
          )}
        />
      </div>
      <div className={s.grid2}>
        <Card title={`Sản lượng theo sale channel · ${p.periods[i]}`} note={`Theo loại seller; cột cuối so ngày D của ${p.periods[j]}.`} raw={() => {
            const bd = c.volSeller;
            return {
              cols: [["Kỳ", "text"], ["Seller", "text"], ["Đơn tạo D", "int"], ["Tỷ trọng D", "pct"], ["Đơn tạo D+1", "int"], ["Tỷ trọng D+1", "pct"], ["Ngày thường", "int"], [`Đơn tạo D ${p.periods[j]}`, "int"]],
              rows: bd.keys.map((k, q) => [p.periods[i], SELLER_LABEL[k] ?? k, bd.D0[i][q], ratio(bd.D0[i][q], sum(bd.D0[i])), bd.D1[i][q], ratio(bd.D1[i][q], sum(bd.D1[i])), bd.base[i][q], bd.D0[j][q]]),
            };
          }} table={() => <SellerVol bd={c.volSeller} i={i} j={j} />} />
        <Card
          title={`Sản lượng theo địa bàn · ${p.periods[i]}`}
          note="Lấy = đơn tạo theo vùng lấy. Giao = đơn tới hạn giao (mẫu ODR) theo vùng giao."
          raw={() => {
            const { sorted, pv, dv, tp, tdl } = regionVol(c, i);
            return {
              cols: [["Kỳ", "text"], ["Vùng", "text"], ["Lấy D", "int"], ["Tỷ trọng lấy D", "pct"], ["Lấy D+1", "int"], ["Giao D", "int"], ["Tỷ trọng giao D", "pct"], ["Giao D+1", "int"]],
              rows: sorted.map((k) => [p.periods[i], k, pv("D0", k), ratio(pv("D0", k), tp), pv("D1", k), dv("D0", k), ratio(dv("D0", k), tdl), dv("D1", k)]),
            };
          }}
          table={() => <RegionVol c={c} i={i} />}
        />
      </div>
    </>
  );
}

function SellerVol({ bd, i, j }: { bd: Breakdown<number>; i: number; j: number }) {
  const tD = sum(bd.D0[i] ?? []),
    tD1 = sum(bd.D1[i] ?? []);
  return (
    <Table
      head={["Seller", "Ngày D", "Tỷ trọng", "D+1", "Tỷ trọng", "× ngày thường", "so kỳ so sánh"]}
      rows={[
        ...bd.keys.map((k, q) => {
          const d = bd.D0[i][q],
            base = bd.base[i][q],
            dj = bd.D0[j][q];
          return [
            SELLER_LABEL[k] ?? k,
            N(d),
            <ShareCell key="a" v={d} t={tD} />,
            N(bd.D1[i][q]),
            <ShareCell key="b" v={bd.D1[i][q]} t={tD1} />,
            base ? `${(d / base).toFixed(1).replace(".", ",")}×` : "—",
            SP(dj ? d / dj - 1 : null),
          ];
        }),
        [<b key="t">Tổng</b>, <b key="d">{N(tD)}</b>, "", <b key="d1">{N(tD1)}</b>, "", "", ""],
      ]}
    />
  );
}

function regionVol(c: CampaignCh, i: number) {
  const pick = c.volRegion;
  const deli = c.odr.region;
  const keys = [...new Set([...pick.keys, ...deli.keys])].filter((k) => k !== "?");
  const pv = (day: "D0" | "D1", k: string) => {
    const q = pick.keys.indexOf(k);
    return q < 0 ? 0 : (pick[day][i][q] ?? 0);
  };
  const dv = (day: "D0" | "D1", k: string) => {
    const q = deli.keys.indexOf(k);
    return q < 0 ? 0 : (deli[day][i][q]?.n ?? 0);
  };
  const tp = sum(keys.map((k) => pv("D0", k))),
    tdl = sum(keys.map((k) => dv("D0", k)));
  const sorted = keys.sort((a, b) => pv("D0", b) - pv("D0", a));
  return { sorted, pv, dv, tp, tdl };
}

function RegionVol({ c, i }: { c: CampaignCh; i: number }) {
  const { sorted, pv, dv, tp, tdl } = regionVol(c, i);
  return (
    <Table
      groups={[
        { label: "", span: 1 },
        { label: "Lấy hàng", span: 3 },
        { label: "Giao hàng", span: 3 },
      ]}
      head={["Vùng", "Ngày D", "Tỷ trọng", "D+1", "Ngày D", "Tỷ trọng", "D+1"]}
      rows={sorted.map((k) => [
        k,
        N(pv("D0", k)),
        <ShareCell key="a" v={pv("D0", k)} t={tp} />,
        N(pv("D1", k)),
        N(dv("D0", k)),
        <ShareCell key="b" v={dv("D0", k)} t={tdl} />,
        N(dv("D1", k)),
      ])}
    />
  );
}

/* ------------------------------ Dữ liệu tỷ lệ cho Excel ------------------------------ */

// Xuất cả tử số và mẫu số để người dùng tự cộng lại tỷ lệ được.
const rateCells = (r: Rate | null | undefined) => [r?.ok, r?.n, rt(r)];
const RATE_COLS = (dim: string): Raw["cols"] => [["Kỳ", "text"], ["Chỉ số", "text"], [dim, "text"], ["Ngày", "text"], ["Đúng hạn", "int"], ["Mẫu", "int"], ["Tỷ lệ", "pct"]];
const DAYS = [["D0", "D"], ["D1", "D+1"], ["base", "Ngày thường"]] as const;
const rateRows = (period: string, metric: "opr" | "odr", key: string, of: (d: "D0" | "D1" | "base") => Rate | null | undefined) =>
  DAYS.map(([d, label]) => [period, metric.toUpperCase(), key, label, ...rateCells(of(d))]);

/* ------------------------------ Vận hành ------------------------------ */

function rangeOf(vals: (number | null)[]) {
  const xs = vals.filter((v): v is number => v != null).map((v) => v * 100);
  if (!xs.length) return { lo: 50, hi: 100 };
  const lo = Math.max(0, Math.floor((Math.min(...xs) - 3) / 5) * 5);
  return { lo, hi: 100 };
}

function Ops({ c, p, i }: { c: CampaignCh; p: CampaignV2Payload; i: number }) {
  const labels = p.periods.map(short);
  const lineCard = (name: string, m: CampaignCh["opr"], note: string) => {
    const D = m.all.D0.map(rt),
      D1 = m.all.D1.map(rt),
      B = m.all.base.map(rt);
    const { lo, hi } = rangeOf([...D, ...D1, ...B]);
    const pc = (v: number | null) => (v == null ? null : v * 100);
    return (
      <Card
        title={`${name} ngày D và D+1 qua các kỳ`}
        note={note}
        legend={
          <>
            <Swatch color={COLORS.orange} label="Ngày D" line />
            <Swatch color={COLORS.blue} label="D+1" line />
            <Swatch color={COLORS.grey} label="Ngày thường" line dashed />
          </>
        }
        chart={() => (
          <LineChart
            labels={labels}
            lo={lo}
            hi={hi}
            series={[
              { name: "D", color: COLORS.orange, values: D.map(pc) },
              { name: "D+1", color: COLORS.blue, values: D1.map(pc) },
              { name: "Thường", color: COLORS.grey, values: B.map(pc), dashed: true },
            ]}
            tip={(k) => ({
              title: `${p.periods[k]}${p.settled[k] ? "" : " (chưa chốt)"}`,
              rows: [
                ["Ngày D", `${P(D[k])} · ${N(m.all.D0[k]?.n)} đơn`],
                ["D+1", `${P(D1[k])} · ${N(m.all.D1[k]?.n)} đơn`],
                ["Ngày thường", P(B[k])],
              ],
            })}
          />
        )}
        raw={() => ({
          cols: [["Kỳ", "text"], ["Ngày D (ngày)", "date"], ["Trạng thái", "text"], ...(["D", "D+1", "ngày thường"].flatMap((d) => [[`Đúng hạn ${d}`, "int"], [`Mẫu ${d}`, "int"], [`${name} ${d}`, "pct"]]) as Raw["cols"])],
          rows: p.periods.map((x, k) => [x, p.d0[k], p.settled[k] ? "Đã chốt" : "Chưa chốt", ...(["D0", "D1", "base"] as const).flatMap((d) => rateCells(m.all[d][k]))]),
        })}
        table={() => (
          <Table
            head={["Kỳ", "Ngày D", "Mẫu D", "D+1", "Mẫu D+1", "Ngày thường", "D − thường"]}
            rows={p.periods.map((x, k) => [
              x + (p.settled[k] ? "" : " *"),
              P(D[k]),
              N(m.all.D0[k]?.n),
              P(D1[k]),
              N(m.all.D1[k]?.n),
              P(B[k]),
              PP(D[k] == null || B[k] == null ? null : (D[k]! - B[k]!) * 100),
            ])}
          />
        )}
      />
    );
  };
  return (
    <>
      <Group id="vh" title="Chỉ số vận hành" sub="OPR theo ngày hẹn lấy · ODR theo ngày tới hạn giao" />
      <div className={s.grid2}>
        {lineCard("OPR", c.opr, "Tỷ lệ lấy đúng hạn trên mọi đơn hẹn lấy trong ngày.")}
        {lineCard("ODR", c.odr, "Tỷ lệ giao đúng hạn trên mọi đơn tới hạn giao trong ngày.")}
      </div>
      <div className={s.grid1}>
        <Card
          title={`D so với D+1 theo nhóm seller · ${p.periods[i]}`}
          note="Màu chữ: đỏ khi thấp hơn ngày thường của chính nhóm đó từ 2pp, vàng từ 1pp."
          raw={() => ({
            cols: RATE_COLS("Nhóm seller"),
            rows: (["opr", "odr"] as const).flatMap((x) => [
              ...rateRows(p.periods[i], x, "Overall", (d) => c[x].all[d][i]),
              ...SELLERS.flatMap((k) => rateRows(p.periods[i], x, SELLER_LABEL[k], (d) => c[x].seller[d][i]?.[c[x].seller.keys.indexOf(k)])),
            ]),
          })}
          table={() => <SellerOps c={c} i={i} />}
        />
      </div>
    </>
  );
}

function SellerOps({ c, i }: { c: CampaignCh; i: number }) {
  const cell = (r: Rate | null | undefined, b: Rate | null | undefined, tone: "d0" | "d1" | null): ReactNode => {
    const v = rt(r);
    return (
      <span className={tone === "d0" ? s.cellD0 : tone === "d1" ? s.cellD1 : undefined} style={{ color: tone ? vsBase(v, rt(b)) : undefined, fontWeight: tone ? 700 : 400, padding: "2px 4px", borderRadius: 4 }}>
        {P(v)}
      </span>
    );
  };
  const row = (label: string, m: "all" | string) => {
    const pick = (x: CampaignCh["opr"], day: "D0" | "D1" | "base") =>
      m === "all" ? x.all[day][i] : x.seller[day][i]?.[x.seller.keys.indexOf(m)] ?? null;
    return [
      label,
      cell(pick(c.opr, "D0"), pick(c.opr, "base"), "d0"),
      cell(pick(c.opr, "D1"), pick(c.opr, "base"), "d1"),
      cell(pick(c.opr, "base"), null, null),
      cell(pick(c.odr, "D0"), pick(c.odr, "base"), "d0"),
      cell(pick(c.odr, "D1"), pick(c.odr, "base"), "d1"),
      cell(pick(c.odr, "base"), null, null),
      N(pick(c.odr, "D0")?.n),
    ];
  };
  return (
    <Table
      groups={[
        { label: "", span: 1 },
        { label: "OPR", span: 3 },
        { label: "ODR", span: 3 },
        { label: "", span: 1 },
      ]}
      head={["Nhóm", "Ngày D", "D+1", "Ngày thường", "Ngày D", "D+1", "Ngày thường", "Mẫu ODR ngày D"]}
      rows={[row("Overall", "all"), ...SELLERS.map((k) => row(SELLER_LABEL[k], k))]}
    />
  );
}

/* ------------------------------ Zoom HNO / HCM ------------------------------ */

function Zoom({ c, p, i, j }: { c: CampaignCh; p: CampaignV2Payload; i: number; j: number }) {
  const card = (reg: string) => {
    const qv = c.volRegion.keys.indexOf(reg),
      qo = c.opr.region.keys.indexOf(reg),
      qd = c.odr.region.keys.indexOf(reg);
    const vol = (day: "D0" | "D1" | "base", k: number) => (qv < 0 ? null : c.volRegion[day][k][qv]);
    const opr = (day: "D0" | "D1" | "base", k: number) => (qo < 0 ? null : c.opr.region[day][k][qo]);
    const odr = (day: "D0" | "D1" | "base", k: number) => (qd < 0 ? null : c.odr.region[day][k][qd]);
    return (
      <Card
        key={reg}
        title={`${reg} · ${p.periods[i]}`}
        note={`Lấy theo vùng lấy, giao theo vùng giao. Cột cuối là ngày D của ${p.periods[j]}.`}
        raw={() => ({
          cols: [["Kỳ", "text"], ["Vùng", "text"], ["Ngày", "text"], ["Đơn tạo (lấy)", "int"], ["OPR đúng hạn", "int"], ["OPR mẫu", "int"], ["OPR", "pct"], ["ODR đúng hạn", "int"], ["Đơn tới hạn giao", "int"], ["ODR", "pct"]],
          rows: [...new Set([i, j])].flatMap((k) => DAYS.map(([d, label]) => [p.periods[k], reg, label, vol(d, k), ...rateCells(opr(d, k)), ...rateCells(odr(d, k))])),
        })}
        table={() => (
          <Table
            head={["Chỉ số", "Ngày D", "D+1", "Ngày thường", `${short(p.periods[j])} D`]}
            rows={[
              ["Đơn tạo (lấy)", N(vol("D0", i)), N(vol("D1", i)), N(vol("base", i)), N(vol("D0", j))],
              ["Đơn tới hạn giao", N(odr("D0", i)?.n), N(odr("D1", i)?.n), N(odr("base", i)?.n), N(odr("D0", j)?.n)],
              ["OPR", P(rt(opr("D0", i))), P(rt(opr("D1", i))), P(rt(opr("base", i))), P(rt(opr("D0", j)))],
              ["ODR", P(rt(odr("D0", i))), P(rt(odr("D1", i))), P(rt(odr("base", i))), P(rt(odr("D0", j)))],
            ]}
          />
        )}
      />
    );
  };
  return (
    <>
      <Group id="zoom" title="Zoom HNO và HCM" sub="HNO = Hà Nội · HCM = HCM mới" />
      <div className={s.grid2}>{["HNO", "HCM"].map(card)}</div>
    </>
  );
}

/* ------------------------------ Đội vận hành ------------------------------ */

function Teams({ c, p, i }: { c: CampaignCh; p: CampaignV2Payload; i: number }) {
  const whRaw = (x: "opr" | "odr"): Raw => {
    const bd = c[x].wh;
    return { cols: RATE_COLS("Đội"), rows: bd.keys.flatMap((k, q) => (k === "?" ? [] : rateRows(p.periods[i], x, k, (d) => bd[d][i][q]))) };
  };
  const tbl = (bd: Breakdown<Rate | null>) => (
    <Table
      groups={[
        { label: "", span: 1 },
        { label: "Ngày D", span: 2, tone: "d0" },
        { label: "D+1", span: 2, tone: "d1" },
        { label: "Ngày thường", span: 1 },
      ]}
      head={["Đội", "Mẫu", "Tỷ lệ", "Mẫu", "Tỷ lệ", "Tỷ lệ"]}
      rows={bd.keys
        .map((k, q) => ({ k, q }))
        .filter(({ k }) => k !== "?")
        .sort((a, b) => (bd.D0[i][b.q]?.n ?? 0) - (bd.D0[i][a.q]?.n ?? 0))
        .map(({ k, q }) => {
          const b = rt(bd.base[i][q]);
          return [
            k,
            N(bd.D0[i][q]?.n),
            <b key="a" style={{ color: vsBase(rt(bd.D0[i][q]), b) }}>
              {P(rt(bd.D0[i][q]))}
            </b>,
            N(bd.D1[i][q]?.n),
            <b key="b" style={{ color: vsBase(rt(bd.D1[i][q]), b) }}>
              {P(rt(bd.D1[i][q]))}
            </b>,
            P(b),
          ];
        })}
    />
  );
  return (
    <>
      <Group id="doi" title="Chất lượng theo đội vận hành" sub={p.periods[i]} />
      <div className={s.grid2}>
        <Card title="Đội lấy hàng — OPR" note="Theo loại kho lấy (pick_wh_type)." raw={() => whRaw("opr")} table={() => tbl(c.opr.wh)} />
        <Card title="Đội giao hàng — ODR" note="Theo loại kho giao (deli_wh_type)." raw={() => whRaw("odr")} table={() => tbl(c.odr.wh)} />
      </div>
    </>
  );
}
