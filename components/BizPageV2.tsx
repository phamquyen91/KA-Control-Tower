"use client";

import { useState, type ReactNode } from "react";
import type { BizV2Payload, ChannelBiz } from "@/lib/bizV2";
import type { Channel } from "@/lib/aggData";
import s from "./dash/Dash.module.css";
import {
  C2,
  COLORS,
  Card,
  ColumnChart,
  Empty,
  ExportCtx,
  LegendToggle,
  Meter,
  N,
  P,
  Pill,
  SP,
  Seg,
  ShareCell,
  Swatch,
  Table,
  type Raw,
  arrow,
  fcColor,
  okColor,
  sum,
  trend,
  useHidden,
} from "./dash/ui";
import { gateFor, useApi } from "./dash/useApi";

// Page "Tình hình kinh doanh" — dựng theo mock-up v3, số từ /api/biz (bizV2).

const CH_LABEL: Record<Channel, string> = { SPB: "Shopee Bulky", SPE: "Shopee Express", SPR: "Shopee Reverse" };
const CHS: Channel[] = ["SPB", "SPE", "SPR"];
const LANE_COLORS = ["#1f5fa8", "#159a8c", "#fe5f00", "#8e44ad", "#d99a00"];
const TEAM_COLORS = ["#1f5fa8", "#fe5f00", "#159a8c", "#8e44ad", "#d99a00", "#8d9197", "#c2185b", "#6d4c41"];

const mNum = (m: string) => Number(m.slice(5, 7));
const mLbl = (m: string) => `T${mNum(m)}`;
const mLblY = (m: string) => `T${mNum(m)}/${m.slice(2, 4)}`;
const dLbl = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
/** 13 tháng kết thúc ở tháng `last` (gồm cả tháng đó). */
const prevYear = (m: string) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
const last13 = (last: string) =>
  Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(+last.slice(0, 4), mNum(last) - 1 - (12 - i), 1));
    return d.toISOString().slice(0, 7);
  });
const ratio = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? null : a / b);
const tone = (p: number | null): "ok" | "warn" | "bad" | "na" => (p == null ? "na" : p >= 1 ? "ok" : p >= 0.9 ? "warn" : "bad");

/** `initial` chỉ dùng cho trang xem thử lúc dev; bình thường số đi qua API có kiểm tra quyền. */
export default function BizPageV2({ initial }: { initial?: BizV2Payload } = {}) {
  const state = useApi<BizV2Payload>(initial ? null : "/api/biz");
  if (initial) return <Biz p={initial} />;
  const gate = gateFor(state, "Tab Tình hình kinh doanh");
  if (state.status !== "ready") return gate;
  return <Biz p={state.payload} />;
}

function Biz({ p }: { p: BizV2Payload }) {
  const [ch, setCh] = useState<Channel>("SPB");
  const c = p.ch[ch];
  const cur = p.months[p.months.length - 1];
  return (
    <div className={s.page}>
      <div className={s.sec} id="ov">
        <h2>Tổng quan</h2>
        <span className={s.sub}>
          GTTC tháng {mLbl(cur)} tới {dLbl(p.dataThrough)} · so AOP, tháng trước, cùng kỳ 2025
        </span>
      </div>
      <div className={s.grid3}>
        {CHS.map((k) => (
          <Overview key={k} ch={k} c={p.ch[k]} cur={cur} dataThrough={p.dataThrough} />
        ))}
      </div>
      {!p.monthExact && (
        <div className={s.warnBox}>
          <b>Số tháng, MTD và % AOP đang là số gần đúng.</b> File BI hiện chỉ có số theo tuần trọn (thứ Hai–Chủ nhật); tuần vắt qua hai tháng được
          tính cả vào tháng chứa thứ Năm, nên từng tháng có thể lệch vài phần trăm và tháng đang chạy có thể gồm cả những ngày cuối tháng trước. Số
          theo tuần không bị ảnh hưởng.
        </div>
      )}

      <div className={s.bar}>
        <div className={s.tabs} role="group" aria-label="Chọn kênh">
          {CHS.map((k) => (
            <button key={k} type="button" className={s.tab} aria-pressed={k === ch} onClick={() => setCh(k)}>
              {CH_LABEL[k]}
            </button>
          ))}
        </div>
        <nav className={s.jump} aria-label="Đi tới mục">
          <a href="#tuan">Tuần gần nhất</a>
          <a href="#thoigian">Theo thời gian</a>
          <a href="#diaban">Địa bàn</a>
          <a href="#khoiluong">Khối lượng</a>
          <a href="#lane">Lane</a>
          {ch !== "SPE" && <a href="#doi">Đội lấy hàng</a>}
        </nav>
      </div>

      <ExportCtx
        value={{
          prefix: `Kinh-doanh-${ch}`,
          through: p.dataThrough,
          info: [
            ["Kênh", CH_LABEL[ch]],
            ["Số chốt tới", p.dataThrough],
            ["Số tháng", p.monthExact ? "Chính xác theo ranh giới tháng" : "Quy từ tuần, gần đúng"],
            ["Nguồn", "File BI (created, orderdate, GTTC); FC và AOP trên Drive; GTTC 2025 từ file GTTC 2024-2026"],
          ],
        }}
      >
        <WeekBlock key={`w${ch}`} ch={ch} c={c} p={p} />
        <TimeBlock key={`t${ch}`} ch={ch} c={c} p={p} />
        <GeoBlock key={`g${ch}`} c={c} p={p} />
        <WeightBlock key={`k${ch}`} ch={ch} c={c} p={p} />
        <LaneBlock key={`l${ch}`} c={c} p={p} />
        {ch !== "SPE" && <TeamBlock key={`d${ch}`} c={c} p={p} />}
      </ExportCtx>

      <Foot p={p} />
    </div>
  );
}

function Group({ id, title, sub, right }: { id: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className={s.grp} id={id}>
      <h3>
        {title}
        {sub && <small>{sub}</small>}
      </h3>
      {right}
    </div>
  );
}

/* ------------------------------ Tổng quan ------------------------------ */

function Overview({ ch, c, cur, dataThrough }: { ch: Channel; c: ChannelBiz; cur: string; dataThrough: string }) {
  const m = c.mtd;
  const prev = addDays(`${cur}-01`, -1).slice(0, 7);
  return (
    <div className={s.card}>
      <div className={s.row}>
        <span className={s.ch}>{CH_LABEL[ch]}</span>
        {m.completion != null ? <Pill tone={tone(m.completion >= m.pace ? 1 : m.completion / m.pace)}>{P(m.completion)} AOP tháng</Pill> : <Pill tone="na">Chưa có AOP</Pill>}
      </div>
      <span className={s.lbl}>
        GTTC MTD {mLbl(cur)} · tới {dLbl(dataThrough)}
      </span>
      <div className={s.big}>{N(m.gtc)}</div>
      {m.completion != null ? (
        <>
          <Meter value={m.completion} marker={m.pace} label={`Đạt ${P(m.completion)} AOP tháng · vạch đen = nhịp cần tới ${dLbl(dataThrough)} (${P(m.pace, 0)})`} />
          <span className={s.fine}>
            AOP {mLbl(cur)}: {N(m.aop)}
          </span>
        </>
      ) : (
        <>
          <div className={`${s.meter} ${s.meterNa}`} />
          <span className={s.fine}>{CH_LABEL[ch]} chưa có AOP tháng {mLbl(cur)}.</span>
        </>
      )}
      {m.monthDone && (
        <div className={s.rowWrap} title={`${mLbl(cur)} trọn tháng so ${mLbl(prev)} trọn tháng và ${mLbl(cur)}/${Number(cur.slice(0, 4)) - 1}`}>
          <span>
            MoM<b className={trend(m.mom)}>{arrow(m.mom) + SP(m.mom)}</b>
          </span>
          <span>
            YoY<b className={trend(m.yoy)}>{arrow(m.yoy) + SP(m.yoy)}</b>
          </span>
        </div>
      )}
      <div className={s.block}>
        <div className={s.row}>
          <span className={s.lbl}>GTTC YTD {cur.slice(0, 4)}</span>
          {c.ytd.completion != null ? <Pill tone={tone(c.ytd.completion)}>{P(c.ytd.completion)} AOP YTD</Pill> : <Pill tone="na">Chưa có AOP</Pill>}
        </div>
        <div className={s.mid}>{N(c.ytd.gtc)}</div>
        {c.ytd.completion != null ? (
          <>
            <Meter value={c.ytd.completion} marker={1} label={`Đạt ${P(c.ytd.completion)} AOP YTD`} />
            <span className={s.fine}>
              AOP YTD tới {dLbl(dataThrough)}: {N(c.ytd.target)}
            </span>
          </>
        ) : (
          <>
            <div className={`${s.meter} ${s.meterNa}`} />
            <span className={s.fine}>{CH_LABEL[ch]} chưa có AOP năm {cur.slice(0, 4)}.</span>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Tuần gần nhất ------------------------------ */

function WeekBlock({ ch, c, p }: { ch: Channel; c: ChannelBiz; p: BizV2Payload }) {
  const i = p.lastFullWeek ? p.weeks.indexOf(p.lastFullWeek) : -1;
  if (i < 0)
    return (
      <>
        <Group id="tuan" title="Tuần gần nhất" />
        <Empty title="Chưa có tuần đủ 7 ngày">Nguồn tuần chưa có số.</Empty>
      </>
    );
  const w = p.weeks[i];
  const item = (title: string, vals: number[], fc?: (number | null)[], fcName = "FC tuần") => {
    const v = vals[i],
      pv = i > 0 ? vals[i - 1] : null,
      wow = ratio(v, pv);
    const f = fc?.[i] ?? null;
    const pf = ratio(v, f);
    return (
      <div className={s.card} key={title}>
        <span className={s.lbl}>{title}</span>
        <div className={s.big}>{N(v)}</div>
        <div className={s.rowWrap}>
          <span>
            WoW<b className={trend(wow == null ? null : wow - 1)}>{arrow(wow == null ? null : wow - 1) + SP(wow == null ? null : wow - 1)}</b>
          </span>
          <span className={s.fine}>tuần trước {N(pv)}</span>
        </div>
        <div className={s.slot}>
          {fc ? (
            f != null ? (
              <span>
                {fcName} <b>{N(f)}</b> · đạt <b style={{ color: fcColor(pf) }}>{P(pf)}</b>
              </span>
            ) : (
              <span className={s.fine}>Chưa có FC đủ 7 ngày cho tuần này.</span>
            )
          ) : (
            <span className={s.fine}>{ch === "SPR" ? "Reverse không có FC." : "GTTC so AOP theo tháng, không có FC tuần."}</span>
          )}
        </div>
        <span className={s.fine}>TB/ngày: {N(v / 7)}</span>
      </div>
    );
  };
  return (
    <>
      <Group
        id="tuan"
        title="Tuần gần nhất"
        sub={`${dLbl(w)}–${dLbl(addDays(w, 6))} · tuần đủ 7 ngày gần nhất, so tuần trước`}
      />
      <div className={s.grid3}>
        {item("Đơn tạo (Created)", c.wCreated, ch === "SPR" ? undefined : c.wFc, "FC Assigned")}
        {item("Đơn theo ngày hẹn lấy (Order date)", c.wOrder, ch === "SPR" ? undefined : c.wFcOrder, "FC Pickup + Dropoff")}
        {item("Giao trả thành công (GTTC)", c.wGtc)}
      </div>
    </>
  );
}

/* ------------------------------ Theo thời gian ------------------------------ */

type Metric = "created" | "order" | "gtc";

function TimeBlock({ ch, c, p }: { ch: Channel; c: ChannelBiz; p: BizV2Payload }) {
  const [view, setView] = useState<"week" | "month">("month");
  const [metric, setMetric] = useState<Metric>("gtc");
  const [span, setSpan] = useState(10);
  const fcOk = ch !== "SPR";

  let body: ReactNode;
  if (view === "week") {
    const vals = metric === "created" ? c.wCreated : metric === "order" ? c.wOrder : c.wGtc;
    const end = p.weeks.length;
    const from = Math.max(0, end - span);
    const idx = Array.from({ length: end - from }, (_, k) => from + k);
    const full = p.lastFullWeek ? p.weeks.indexOf(p.lastFullWeek) : end - 1;
    const labels = idx.map((k) => dLbl(p.weeks[k]));
    const v = idx.map((k) => vals[k]);
    const fc = !fcOk || metric === "gtc" ? null : idx.map((k) => (metric === "created" ? c.wFc : c.wFcOrder)[k]);
    const fcName = metric === "created" ? "FC Assigned" : "FC Pickup + Dropoff";
    // YoY tuần: cùng tuần năm trước = lùi 364 ngày (giữ đúng thứ Hai). Tự hiện khi nguồn có số năm trước.
    const lyIdx = idx.map((k) => p.weeks.indexOf(addDays(p.weeks[k], -364)));
    const wYoy = idx.map((k, j) => (k <= full && lyIdx[j] >= 0 && vals[lyIdx[j]] ? vals[k] / vals[lyIdx[j]] - 1 : null));
    const hasWYoy = wYoy.some((x) => x != null);
    // Tuần đang chạy dở không so WoW / YoY (chỉ so tuần trọn).
    const wow = idx.map((k) => (k <= full && k > 0 && vals[k - 1] ? vals[k] / vals[k - 1] - 1 : null));
    const partial = idx.map((k, j) => (k > full ? j : -1)).filter((j) => j >= 0);
    body = (
      <Card
        wide
        title={`${metricName(metric)} theo tuần`}
        note={`Tuần bắt đầu thứ Hai. ${partial.length ? "Cột gạch chéo = tuần chưa đủ 7 ngày, chưa so WoW. " : ""}WoW = so tuần trước${hasWYoy ? ", YoY = so cùng tuần năm trước" : "; YoY tuần tự hiện khi nguồn có số năm trước (từ 2027)"}.${fc ? ` ${fcName} tuần = cộng FC ngày.` : ""}`}
        legend={
          <>
            <Swatch color={COLORS.blue} label={metricName(metric)} />
            {fc && <Swatch color={COLORS.orange} label={fcName} line />}
          </>
        }
        chart={() => (
          <ColumnChart
            labels={labels}
            series={[{ name: metricName(metric), color: COLORS.blue, values: v }]}
            targets={fc ? [{ values: fc, color: COLORS.orange }] : []}
            hatch={partial}
            every={span > 13 ? 2 : 1}
            height={290}
            minWidth={Math.max(520, idx.length * 40 + 70)}
            pctRows={[
              volRow(v),
              { label: "WoW", cells: wow.map((x) => (x == null ? null : [SP(x, 0), x >= 0 ? "#2e7d32" : "#c62828"])) },
              ...(hasWYoy ? [{ label: "YoY", cells: wYoy.map((x) => (x == null ? null : [SP(x, 0), x >= 0 ? "#2e7d32" : "#c62828"])) as ([string, string] | null)[] }] : []),
              ...(fc ? [{ label: "% FC", cells: v.map((x, j) => (fc[j] ? [P(x / fc[j]!, 0), fcColor(x / fc[j]!)] : null)) as ([string, string] | null)[] }] : []),
            ]}
            tip={(j) => ({
              title: `Tuần ${labels[j]}–${dLbl(addDays(p.weeks[idx[j]], 6))}`,
              rows: [
                [metricName(metric), N(v[j])],
                ["WoW", SP(wow[j])],
                ...(hasWYoy ? ([["YoY", SP(wYoy[j])]] as [string, string][]) : []),
                ...(fc ? ([[fcName, N(fc[j])], ["% FC", P(ratio(v[j], fc[j]))]] as [string, string][]) : []),
              ],
            })}
          />
        )}
        raw={() => ({
          cols: [["Tuần từ", "date"], ["Tuần đến", "date"], ["Đủ 7 ngày", "text"], [metricName(metric), "int"], ["WoW", "pct"], ["Cùng tuần năm trước", "int"], ["YoY", "pct"], ...(fc ? ([[fcName, "int"], ["% FC", "pct"]] as Raw["cols"]) : [])],
          rows: idx.map((k, j) => [
            p.weeks[k],
            addDays(p.weeks[k], 6),
            partial.includes(j) ? "Chưa" : "Đủ",
            v[j],
            wow[j],
            lyIdx[j] >= 0 ? vals[lyIdx[j]] : null,
            wYoy[j],
            ...(fc ? [fc[j], ratio(v[j], fc[j])] : []),
          ]),
        })}
        table={() => (
          <Table
            head={["Tuần", metricName(metric), "WoW", ...(hasWYoy ? ["YoY"] : []), ...(fc ? [fcName, "% FC"] : [])]}
            rows={idx.map((k, j) => [
              `${labels[j]}–${dLbl(addDays(p.weeks[k], 6))}`,
              N(v[j]),
              SP(wow[j]),
              ...(hasWYoy ? [SP(wYoy[j])] : []),
              ...(fc ? [N(fc[j]), P(ratio(v[j], fc[j]))] : []),
            ])}
          />
        )}
        controls={<Seg label="Số tuần" value={span} onChange={setSpan} options={[[10, "10 tuần"], [13, "13 tuần"], [26, "26 tuần"]]} />}
      />
    );
  } else {
    const ms = last13(p.months[p.months.length - 1]);
    const year = ms[12].slice(0, 4);
    const curM = ms[12];
    const isGtc = metric !== "created";
    // Số mọi tháng đã biết; YoY = tháng m so tháng m − 12. GTTC có sẵn 2025,
    // đơn tạo chỉ có từ 2026 nên YoY đơn tạo tự hiện từ T1/2027.
    const hist = isGtc ? c.gHist : c.cHist;
    const vals = ms.map((m) => hist[m] ?? null);
    const yoyBase = ms.map((m) => hist[prevYear(m)] ?? null);
    const aop = ms.map((m) => (isGtc && m.slice(0, 4) === year ? c.aop[mNum(m) - 1] : null));
    const aopR = ms.map((m) => (isGtc && m.slice(0, 4) === year ? c.aopRevised[mNum(m) - 1] : null));
    const fc = ms.map((m) => {
      const k = p.months.indexOf(m);
      return !isGtc && k >= 0 ? c.fc[k] : null;
    });
    const target = isGtc ? aop : fc;
    const pct = vals.map((v, j) => ratio(v, target[j]));
    const yoy = vals.map((v, j) => {
      const b = yoyBase[j];
      if (v == null || !b) return null;
      // Tháng đang chạy dở không so YoY (chỉ so tháng trọn).
      if (ms[j] === curM && !c.mtd.monthDone) return null;
      return v / b - 1;
    });
    const hasYoy = yoyBase.some((x) => x != null);
    const hasRev = aopR.some((v, j) => v != null && v !== aop[j]);
    const labels = ms.map(mLblY);
    body = (
      <Card
        wide
        title={isGtc ? "GTTC theo tháng · 13 tháng" : "Đơn tạo theo tháng so FC · 13 tháng"}
        note={
          isGtc
            ? `${mLbl(curM)} đang chạy (cột nhạt): % AOP so trọn tháng nên còn thấp; YoY hiện khi chốt đủ tháng.`
            : `Tháng đang chạy so FC luỹ kế tới ${dLbl(p.dataThrough)}.${hasYoy ? "" : " Đơn tạo chỉ có từ T1/2026 nên YoY tự hiện từ T1/2027."}`
        }
        legend={
          <>
            <Swatch color={COLORS.blue} label={isGtc ? "GTTC" : "Đơn tạo"} />
            {isGtc ? (
              <>
                {aop.some((x) => x != null) && <Swatch color={COLORS.ink} label="AOP" line />}
                {hasRev && <Swatch color={COLORS.orange} label="AOP điều chỉnh" line dashed />}
              </>
            ) : (
              <Swatch color={COLORS.orange} label="FC Assigned" line />
            )}
            {hasYoy && <Swatch color={COLORS.grey} label="Cùng kỳ năm trước" line dashed />}
          </>
        }
        chart={() => (
          <ColumnChart
            labels={labels}
            series={[{ name: isGtc ? "GTTC" : "Đơn tạo", color: COLORS.blue, values: vals }]}
            fade={[12]}
            targets={
              isGtc
                ? [
                    { values: aop, color: COLORS.ink },
                    ...(hasRev ? [{ values: aopR, color: COLORS.orange, dashed: true }] : []),
                  ]
                : [{ values: fc, color: COLORS.orange }]
            }
            line={hasYoy ? { values: yoyBase, color: COLORS.grey } : undefined}
            height={290}
            minWidth={590}
            pctRows={[
              volRow(vals),
              ...(pct.some((x) => x != null)
                ? [{ label: isGtc ? "% AOP" : "% FC", cells: pct.map((x) => (x == null ? null : [P(x, 0), isGtc ? okColor(x) : fcColor(x)])) as ([string, string] | null)[] }]
                : []),
              ...(hasYoy ? [{ label: "YoY", cells: yoy.map((x) => (x == null ? null : [SP(x, 0), x >= 0 ? "#2e7d32" : "#c62828"])) as ([string, string] | null)[] }] : []),
            ]}
            tip={(j) => ({
              title: labels[j] + (ms[j] === curM ? " (đang chạy)" : ""),
              rows: [
                [isGtc ? "GTTC" : "Đơn tạo", N(vals[j])],
                [isGtc ? "AOP" : "FC", N(target[j])],
                [isGtc ? "% AOP" : "% FC", P(pct[j])],
                ...(hasYoy ? ([["Cùng kỳ năm trước", N(yoyBase[j])], ["YoY", SP(yoy[j])]] as [string, string][]) : []),
              ],
            })}
          />
        )}
        raw={() => ({
          cols: [["Tháng", "month"], ["Trạng thái", "text"], [isGtc ? "GTTC" : "Đơn tạo", "int"], [isGtc ? "AOP" : "FC Assigned", "int"], [isGtc ? "% AOP" : "% FC", "pct"], ...(isGtc ? ([["AOP điều chỉnh", "int"]] as Raw["cols"]) : []), ["Cùng kỳ năm trước", "int"], ["YoY", "pct"]],
          rows: ms.map((m, j) => [m, monthState(p, m), vals[j], target[j], pct[j], ...(isGtc ? [aopR[j]] : []), yoyBase[j], yoy[j]]),
        })}
        table={() => (
          <Table
            head={["Tháng", isGtc ? "GTTC" : "Đơn tạo", isGtc ? "AOP" : "FC", isGtc ? "% AOP" : "% FC", ...(isGtc ? ["AOP đ/c"] : []), ...(hasYoy ? ["Cùng kỳ năm trước", "YoY"] : [])]}
            rows={ms.map((m, j) => [
              labels[j],
              N(vals[j]),
              N(target[j]),
              P(pct[j]),
              ...(isGtc ? [N(aopR[j])] : []),
              ...(hasYoy ? [N(yoyBase[j]), SP(yoy[j])] : []),
            ])}
          />
        )}
      />
    );
  }

  return (
    <>
      <Group
        id="thoigian"
        title="Sản lượng theo thời gian"
        right={
          <div className={s.ctl}>
            <Seg
              label="Chỉ số"
              value={view === "month" && metric === "order" ? "gtc" : metric}
              onChange={setMetric}
              options={
                view === "week"
                  ? [
                      ["created", "Created"],
                      ["order", "Order date"],
                      ["gtc", "GTTC"],
                    ]
                  : [
                      ["created", "Created"],
                      ["gtc", "GTTC"],
                    ]
              }
            />
            <Seg
              label="Kỳ"
              value={view}
              onChange={setView}
              options={[
                ["week", "Tuần"],
                ["month", "Tháng"],
              ]}
            />
          </div>
        }
      />
      <div className={s.grid1}>{body}</div>
    </>
  );
}

/** Dòng sản lượng tuyệt đối (K / M / B) ngay dưới tên kỳ. */
const volRow = (vals: (number | null)[]) => ({
  label: "Sản lượng",
  cells: vals.map((v) => (v == null ? null : [C2(v), COLORS.ink])) as ([string, string] | null)[],
});

/** Tháng cuối chưa chốt đủ ngày thì ghi rõ trong file xuất để không bị hiểu là số cả tháng. */
const monthState = (p: BizV2Payload, m: string) =>
  m === p.dataThrough.slice(0, 7) && !p.ch.SPB.mtd.monthDone ? `Đang chạy, tới ${dLbl(p.dataThrough)}` : "Đủ tháng";

const metricName = (m: Metric) => (m === "created" ? "Đơn tạo" : m === "order" ? "Order date" : "GTTC");

/* ------------------------------ Địa bàn ------------------------------ */

function monthsWithData(p: BizV2Payload, grid: number[][]) {
  return p.months.map((m, k) => ({ m, k })).filter(({ k }) => sum(grid[k] ?? []) > 0);
}

function ShareTable({ p, grid, cols }: { p: BizV2Payload; grid: number[][]; cols: string[] }) {
  const rows = monthsWithData(p, grid);
  return (
    <Table
      groups={[{ label: "", span: 1 }, ...cols.map((c) => ({ label: c, span: 2 })), { label: "Tổng", span: 1 }]}
      head={["Tháng", ...cols.flatMap(() => ["Sản lượng", "Tỷ trọng"]), "Sản lượng"]}
      rows={rows.map(({ m, k }) => {
        const r = grid[k];
        const t = sum(r);
        return [mLblY(m), ...r.flatMap((v) => [N(v), <ShareCell key={`${m}`} v={v} t={t} />]), <b key="t">{N(t)}</b>];
      })}
    />
  );
}

/** Dạng dọc (mỗi dòng một tháng × một nhóm) để lọc / pivot ngay trong Excel. */
function shareRaw(p: BizV2Payload, grid: number[][], cols: string[], dim: string, metric: string): Raw {
  return {
    cols: [["Tháng", "month"], ["Trạng thái", "text"], [dim, "text"], [metric, "int"], ["Tỷ trọng", "pct"]],
    rows: monthsWithData(p, grid).flatMap(({ m, k }) => cols.map((c, j) => [m, monthState(p, m), c, grid[k][j], ratio(grid[k][j], sum(grid[k]))])),
  };
}

function GeoBlock({ c, p }: { c: ChannelBiz; p: BizV2Payload }) {
  const cols = ["HN", "HCM", "Tỉnh"];
  return (
    <>
      <Group id="diaban" title="Sản lượng theo địa bàn" sub="HN = Hà Nội · HCM = HCM mới (gồm Bình Dương, Vũng Tàu) · Tỉnh = còn lại" />
      <div className={s.grid1}>
        <Card title="Lấy hàng — đơn tạo theo vùng lấy" raw={() => shareRaw(p, c.geoPick, cols, "Vùng lấy", "Đơn tạo")} table={() => <ShareTable p={p} grid={c.geoPick} cols={cols} />} />
        <Card title="Giao hàng — GTTC theo vùng giao" raw={() => shareRaw(p, c.geoDeli, cols, "Vùng giao", "GTTC")} table={() => <ShareTable p={p} grid={c.geoDeli} cols={cols} />} />
      </div>
    </>
  );
}

/* ------------------------------ Khối lượng ------------------------------ */

function WeightBlock({ ch, c, p }: { ch: Channel; c: ChannelBiz; p: BizV2Payload }) {
  const W = c.weight;
  const rows = p.months.map((m, k) => ({ m, k })).filter(({ k }) => sum(W.gtc[k] ?? []) > 0);
  const hasAop = W.aop.some((r) => r.some((v) => v != null));
  const labels = rows.map(({ m }) => mLblY(m));
  const cur = p.months.length - 1;
  const kg = (k: number, j: number) => (W.gtcWk[k][j] ? (W.tan[k][j] * 1000) / W.gtcWk[k][j] : null);
  return (
    <>
      <Group id="khoiluong" title="Sản lượng theo nhóm khối lượng" sub={ch === "SPB" ? "Bulky: 10–15kg và 15kg++" : "<15kg và ≥15kg"} />
      <div className={s.grid2}>
        {W.bands.map((band, b) => {
          const vals = rows.map(({ k }) => W.gtc[k][b]);
          const aop = rows.map(({ k }) => W.aop[k][b]);
          const pct = vals.map((v, j) => ratio(v, aop[j]));
          return (
            <Card
              key={band}
              title={`GTTC nhóm ${band}${hasAop ? " so AOP" : ""}`}
              note={hasAop ? "Tháng đang chạy so AOP trọn tháng." : "Kênh này chưa có AOP theo nhóm khối lượng."}
              legend={
                <>
                  <Swatch color={b ? COLORS.orange : COLORS.blue} label={`GTTC ${band}`} />
                  {hasAop && <Swatch color={COLORS.ink} label="AOP" line />}
                </>
              }
              chart={() => (
                <ColumnChart
                  labels={labels}
                  series={[{ name: band, color: b ? COLORS.orange : COLORS.blue, values: vals }]}
                  targets={hasAop ? [{ values: aop, color: COLORS.ink }] : []}
                  fade={rows.map(({ k }, j) => (k === cur ? j : -1)).filter((j) => j >= 0)}
                  pctRows={hasAop ? [{ label: "% AOP", cells: pct.map((x) => (x == null ? null : [P(x, 0), okColor(x)])) }] : []}
                  minWidth={420}
                  tip={(j) => ({
                    title: labels[j],
                    rows: [
                      ["GTTC", N(vals[j])],
                      ["AOP", N(aop[j])],
                      ["% AOP", P(pct[j])],
                    ],
                  })}
                />
              )}
              raw={() => ({
                cols: [["Tháng", "month"], ["Trạng thái", "text"], ["Nhóm khối lượng", "text"], ["GTTC", "int"], ["AOP", "int"], ["% AOP", "pct"]],
                rows: rows.map(({ m }, j) => [m, monthState(p, m), band, vals[j], aop[j], pct[j]]),
              })}
              table={() => (
                <Table
                  head={["Tháng", "GTTC", "AOP", "% AOP"]}
                  rows={labels.map((l, j) => [l, N(vals[j]), N(aop[j]), P(pct[j])])}
                />
              )}
            />
          );
        })}
        <Card
          wide
          title="GTTC theo khối lượng"
          note="Số đơn GTTC, tấn và kg/đơn của từng nhóm — từ file GTTC (weight_tan)."
          raw={() => ({
            cols: [["Tháng", "month"], ["Trạng thái", "text"], ["Nhóm khối lượng", "text"], ["Đơn GTTC", "int"], ["Tấn", "dec"], ["kg/đơn", "dec"]],
            rows: rows.flatMap(({ m, k }) => W.bands.map((x, j) => [m, monthState(p, m), x, W.gtcWk[k][j], W.tan[k][j], kg(k, j)])),
          })}
          table={() => (
            <Table
              groups={[{ label: "", span: 1 }, ...W.bands.map((x) => ({ label: x, span: 3 }))]}
              head={["Tháng", ...W.bands.flatMap(() => ["Đơn", "Tấn", "kg/đơn"])]}
              rows={rows.map(({ m, k }) => [
                mLblY(m),
                ...W.bands.flatMap((_, j) => [N(W.gtcWk[k][j]), N(W.tan[k][j]), kg(k, j) == null ? "—" : kg(k, j)!.toFixed(1).replace(".", ",")]),
              ])}
            />
          )}
        />
      </div>
    </>
  );
}

/* ------------------------------ Lane ------------------------------ */

function LaneBlock({ c, p }: { c: ChannelBiz; p: BizV2Payload }) {
  const rows = monthsWithData(p, c.lane.rows);
  const labels = rows.map(({ m }) => mLblY(m));
  const cur = p.months.length - 1;
  const lanes = c.lane.lanes;
  const items = lanes.map((name, j) => ({ name, j, color: LANE_COLORS[j % LANE_COLORS.length] }));
  const legend = useHidden(lanes);
  return (
    <>
      <Group id="lane" title="Đơn tạo theo lane" />
      <div className={s.grid1}>
        <Card
          title="Sản lượng và tỷ trọng lane theo tháng"
          note={`Cao cột = số đơn tạo, % = tỷ trọng trên tổng các lane. Bấm tên lane để ẩn / hiện. ${mLbl(p.months[cur])} đang chạy (cột nhạt).`}
          legend={<LegendToggle items={items} state={legend} />}
          chart={() => <StackChart labels={labels} data={rows.map(({ k }) => c.lane.rows[k])} items={items} hidden={legend.hidden} fade={rows.findIndex(({ k }) => k === cur)} connect />}
          raw={() => shareRaw(p, c.lane.rows, lanes, "Lane", "Đơn tạo")}
          table={() => <ShareTable p={p} grid={c.lane.rows} cols={lanes} />}
        />
      </div>
    </>
  );
}

/**
 * Cột chồng theo số đơn, in % tỷ trọng trong khúc đủ lớn. Ẩn nhóm chỉ bỏ nhóm đó
 * khỏi cột; % vẫn tính trên TỔNG mọi nhóm để không đổi nghĩa khi bấm.
 */
function StackChart({
  labels,
  data,
  items,
  hidden,
  fade,
  connect,
}: {
  labels: string[];
  data: number[][];
  items: { name: string; j: number; color: string }[];
  hidden: string[];
  fade: number;
  connect?: boolean;
}) {
  const show = items.filter((x) => !hidden.includes(x.name));
  const totals = data.map((r) => sum(r));
  return (
    <ColumnChart
      labels={labels}
      series={show.map(({ name, j, color }) => ({
        name,
        color,
        values: data.map((r) => r[j] || null),
        shares: data.map((r, i) => ratio(r[j], totals[i])),
      }))}
      fade={fade >= 0 ? [fade] : []}
      connect={connect}
      height={330}
      minWidth={640}
      tip={(i) => ({
        title: labels[i],
        rows: [
          ...show.map(({ name, j }) => [name, `${N(data[i][j])} · ${P(ratio(data[i][j], totals[i]))}`] as [string, string]),
          ...(hidden.length ? ([["Đang hiện", N(sum(show.map(({ j }) => data[i][j])))]] as [string, string][]) : []),
          [hidden.length ? "Tổng mọi nhóm" : "Tổng", N(totals[i])],
        ],
      })}
    />
  );
}

/* ------------------------------ Đội lấy hàng ------------------------------ */

function TeamBlock({ c, p }: { c: ChannelBiz; p: BizV2Payload }) {
  const [area, setArea] = useState<"ALL" | "HN" | "HCM">("ALL");
  const grid = c.team.rows[area];
  const rows = monthsWithData(p, grid);
  const labels = rows.map(({ m }) => mLblY(m));
  const cur = p.months.length - 1;
  const teams = c.team.teams;
  // Chỉ đưa vào chú giải đội có đơn ở khu vực đang xem; màu vẫn theo đội.
  const items = teams
    .map((name, j) => ({ name, j, color: TEAM_COLORS[j % TEAM_COLORS.length] }))
    .filter(({ j }) => rows.some(({ k }) => grid[k][j] > 0));
  const legend = useHidden(items.map((x) => x.name));
  return (
    <>
      <Group id="doi" title="Sản lượng theo đội lấy hàng" sub="đơn tạo theo loại kho lấy (pick_wh_type)" />
      <div className={s.grid1}>
        <Card
          wide
          title={`Đội lấy hàng · ${area === "ALL" ? "Toàn quốc" : area}`}
          note={`Cao cột = số đơn tạo, % = tỷ trọng trên tổng các đội. Bấm tên đội để ẩn / hiện. ${mLbl(p.months[cur])} đang chạy (cột nhạt).`}
          controls={
            <Seg
              label="Khu vực"
              value={area}
              onChange={setArea}
              options={[
                ["ALL", "Toàn quốc"],
                ["HN", "HN"],
                ["HCM", "HCM"],
              ]}
            />
          }
          legend={<LegendToggle items={items} state={legend} />}
          chart={() => <StackChart labels={labels} data={rows.map(({ k }) => grid[k])} items={items} hidden={legend.hidden} fade={rows.findIndex(({ k }) => k === cur)} />}
          raw={() => shareRaw(p, grid, teams, "Đội lấy hàng", "Đơn tạo")}
          table={() => <ShareTable p={p} grid={grid} cols={teams} />}
        />
      </div>
    </>
  );
}

/* ------------------------------ Nguồn ------------------------------ */

function Foot({ p }: { p: BizV2Payload }) {
  const a = p.aggSource;
  return (
    <div className={s.foot}>
      <b>Nguồn số</b>
      <ul>
        <li>
          Toàn bộ sản lượng (Created, Order date, GTTC; vùng, đội, lane, khối lượng, tấn): 3 file BI trong folder KAS tower control —{" "}
          {a.kind === "live" ? `gộp tự động, đọc lúc ${a.asOf}` : `bản chụp ngày ${a.asOf}`}; số chốt tới {dLbl(a.dataThrough)}.{" "}
          <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer">
            Mở folder ↗
          </a>
          {a.reason && <> Chưa đọc được bản gộp trực tiếp: {a.reason}.</>}
        </li>
        <li>
          {p.monthExact
            ? "Số tháng cộng chính xác theo ranh giới tháng (file BI đã tách tuần ở ngày 01)."
            : "Số tháng đang QUY TỪ TUẦN: file BI chỉ có tuần trọn, tuần vắt qua hai tháng được tính vào tháng chứa thứ Năm. Khi BI tách tuần ở ngày 01 của tháng, số tháng tự chính xác."}
        </li>
        <li>
          YoY = so cùng kỳ năm trước, tự tính khi nguồn có số năm trước. GTTC theo tháng của 2025 lấy từ file GTTC 2024-2026; đơn tạo, order date và
          số theo tuần chỉ có từ 2026 nên YoY của chúng tự hiện từ T1/2027.
        </li>
        <li>Created so FC Assigned (số tạo); Order date so FC Pickup + Dropoff (số hẹn lấy). FC tuần = cộng FC ngày của 7 ngày.</li>
        <li>
          FC: folder FC tháng trên Drive —{" "}
          {p.fcSource.kind === "live" ? `bóc tự động, lần gần nhất ${p.fcSource.asOf}` : "đang dùng FC lưu trong repo"}; có FC tới{" "}
          {p.fcSource.lastDate ? `${p.fcSource.lastDate.slice(8, 10)}/${p.fcSource.lastDate.slice(5, 7)}/${p.fcSource.lastDate.slice(0, 4)}` : "—"}.
          {p.fcSource.lastDate && p.fcSource.lastDate < p.dataThrough && <b> Chưa có file FC cho các ngày sau đó — các ô so FC để trống.</b>}
          {p.fcSource.reason && <> Chưa đọc được tab fc_daily: {p.fcSource.reason}.</>}
          {p.fcSource.warnings.length > 0 && <> Cảnh báo khi bóc: {p.fcSource.warnings.join("; ")}.</>}
        </li>
        <li>
          AOP: folder AOP trên Drive —{" "}
          {p.aopSource.kind === "live" ? `bóc tự động, lần gần nhất ${p.aopSource.asOf}` : "đang dùng AOP lưu trong repo"}; có AOP năm{" "}
          {p.aopSource.years.join(", ") || "—"}. % AOP so GTTC; đường AOP điều chỉnh chỉ để tham khảo, mọi ô % vẫn theo AOP chính.
          {p.aopSource.reason && <> Chưa đọc được tab aop_monthly: {p.aopSource.reason}.</>}
          {p.aopSource.warnings.length > 0 && <> Cảnh báo khi bóc: {p.aopSource.warnings.join("; ")}.</>}
        </li>
      </ul>
    </div>
  );
}
