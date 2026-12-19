"use client";

import { useState, type ReactNode } from "react";
import type { TicketPayload, TicketPeriod, TicketScope, TicketSeries } from "@/lib/ticketData";
import { L2_VI, L3_VI } from "@/lib/ticketLabels";
import s from "./dash/Dash.module.css";
import { C2, COLORS, Card, ColumnChart, Empty, ExportCtx, LegendToggle, N, P, SP, Seg, Table, arrow, sum, trend, useHidden, type Raw } from "./dash/ui";
import { gateFor, useApi } from "./dash/useApi";

// Page "Khiếu nại" — dựng theo mock-up khieu-nai-v3, số từ /api/khieunai (ticketData).
// Chỉ so tuần đủ với tuần đủ, tháng đủ với tháng đủ.

const SCOPES: [TicketScope, string][] = [
  ["ALL", "Tất cả"],
  ["SPB", "Shopee Bulky"],
  ["SPE", "Shopee Express"],
];
const SCOPE_LABEL: Record<TicketScope, string> = { ALL: "Tổng Shopee", SPB: "Shopee Bulky", SPE: "Shopee Express" };
type View = "week" | "month";
const VIEWS: [View, string][] = [
  ["week", "Tuần"],
  ["month", "Tháng"],
];
const QUEUES = [
  { key: "kn", name: "Khiếu nại", color: COLORS.orange },
  { key: "ht", name: "Hỗ trợ", color: COLORS.blueMid },
  { key: "khac", name: "Queue khác", color: COLORS.greyLight },
] as const;

const dLbl = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const mLbl = (m: string) => `T${Number(m.slice(5, 7))}`;
const weekLbl = (w: string) => `${dLbl(w)}–${dLbl(addDays(w, 6))}`;
const lbl = (v: View, k: string) => (v === "week" ? dLbl(k) : `${mLbl(k)}/${k.slice(2, 4)}`);
const longLbl = (v: View, k: string) => (v === "week" ? `Tuần ${weekLbl(k)}` : `Tháng ${Number(k.slice(5, 7))}/${k.slice(0, 4)}`);
/** Case tăng là xấu: tăng đỏ, giảm xanh. */
const tone = (v: number | null) => trend(v == null ? null : -v);
const inkOf = (v: number) => (v > 0 ? "#c62828" : v < 0 ? "#2e7d32" : "#85888e");
const lastFull = (ps: TicketPeriod[]) => ps.findLastIndex((x) => x.full);

/** Thay đổi của kỳ i so kỳ liền trước; null nếu một trong hai kỳ chưa đủ ngày hoặc thiếu kênh. */
function change(ps: TicketPeriod[], t: TicketSeries, vals: number[], i: number): number | null {
  if (i < 1 || !ps[i].full || !ps[i - 1].full || !t.chOk[i] || !t.chOk[i - 1] || !vals[i - 1]) return null;
  return vals[i] / vals[i - 1] - 1;
}

/** `initial` chỉ dùng cho trang xem thử lúc dev; bình thường số đi qua API có kiểm tra quyền. */
export default function ComplaintPage({ initial }: { initial?: TicketPayload } = {}) {
  const state = useApi<TicketPayload>(initial ? null : "/api/khieunai");
  if (initial) return <Page p={initial} />;
  const gate = gateFor(state, "Tab Khiếu nại");
  if (state.status !== "ready") return gate;
  return <Page p={state.payload} />;
}

function Page({ p }: { p: TicketPayload }) {
  const [scope, setScope] = useState<TicketScope>("ALL");
  return (
    <div className={s.page}>
      <div className={s.sec}>
        <h2>Tổng quan khiếu nại</h2>
        <span className={s.sub}>số case theo ngày tạo · chốt tới {dLbl(p.dataThrough)}</span>
      </div>
      <div className={s.grid3}>
        {SCOPES.map(([k]) => (
          <Overview key={k} scope={k} p={p} />
        ))}
      </div>

      <div className={s.bar}>
        <div className={s.tabs} role="group" aria-label="Phạm vi">
          {SCOPES.map(([k, t]) => (
            <button key={k} type="button" className={s.tab} aria-pressed={k === scope} onClick={() => setScope(k)}>
              {t}
            </button>
          ))}
        </div>
        <nav className={s.jump} aria-label="Đi tới mục">
          <a href="#thoigian">Theo thời gian</a>
          <a href="#lydo">Lý do khiếu nại</a>
          <a href="#choso">Chưa có nguồn</a>
        </nav>
      </div>

      <ExportCtx
        value={{
          prefix: `Khieu-nai-${scope === "ALL" ? "Shopee" : scope}`,
          through: p.dataThrough,
          info: [
            ["Phạm vi", SCOPE_LABEL[scope]],
            ["Số chốt tới", p.dataThrough],
            ["Nguồn", 'File BI "KAS tower control - ticket", đếm theo ngày tạo case'],
          ],
        }}
      >
        <TimeBlock key={`t${scope}`} scope={scope} p={p} />
        <ReasonBlock key={`r${scope}`} scope={scope} p={p} />
      </ExportCtx>

      <div className={s.grp} id="choso">
        <h3>Chưa có nguồn</h3>
      </div>
      <div className={s.grid2}>
        <Empty title="Khiếu nại theo tỉnh giao">File ticket của BI chưa có cột tỉnh. Cần thêm cột deli_province.</Empty>
        <Empty title="High-escalation">
          File ticket của BI chưa đánh dấu case escalation. Cần danh sách case gồm: ngày tạo, forward / reverse, loại seller (VIP / Normal), tỉnh, đã solve hay chưa.
        </Empty>
      </div>

      <Foot p={p} />
    </div>
  );
}

/* ------------------------------ Tổng quan ------------------------------ */

function Delta({ name, v, why }: { name: string; v: number | null; why: string }) {
  return (
    <span>
      {name}
      <b className={tone(v)}>{arrow(v) + SP(v)}</b> {v == null && <span className={s.fine}>{why}</span>}
    </span>
  );
}

function Overview({ scope, p }: { scope: TicketScope; p: TicketPayload }) {
  const { week, month } = p.scope[scope];
  const w = lastFull(p.weeks),
    m = lastFull(p.months),
    cur = p.months.length - 1;
  /** Vì sao không so được kỳ i với kỳ trước. */
  const why = (v: View, ps: TicketPeriod[], t: TicketSeries, i: number) => {
    const miss = [i - 1, i].find((k) => k >= 0 && !t.chOk[k]);
    return miss == null ? "chưa có kỳ trước" : `${v === "week" ? `tuần ${dLbl(ps[miss].key)}` : mLbl(ps[miss].key)} thiếu kênh ở nguồn`;
  };
  if (w < 0) return <Empty title={SCOPE_LABEL[scope]}>Chưa có tuần đủ 7 ngày.</Empty>;
  // Hỗ trợ thiếu kênh cho quá nửa số case nên chỉ hiện ở thẻ tổng.
  const ht = (v: number) => scope === "ALL" && <span className={s.fine}>Hỗ trợ {N(v)}</span>;
  return (
    <div className={s.card}>
      <span className={s.ch}>{SCOPE_LABEL[scope]}</span>
      <span className={s.lbl}>Khiếu nại tuần {weekLbl(p.weeks[w].key)}</span>
      <div className={s.big}>{N(week.kn[w])}</div>
      <div className={s.rowWrap}>
        <Delta name="WoW" v={change(p.weeks, week, week.kn, w)} why={why("week", p.weeks, week, w)} />
        {ht(week.ht[w])}
      </div>
      {m >= 0 && (
        <div className={s.block}>
          <span className={s.lbl}>Khiếu nại {mLbl(p.months[m].key)} trọn tháng</span>
          <div className={s.mid}>{N(month.kn[m])}</div>
          <div className={s.rowWrap} style={{ marginTop: 0 }}>
            <Delta name="MoM" v={change(p.months, month, month.kn, m)} why={why("month", p.months, month, m)} />
            {ht(month.ht[m])}
          </div>
        </div>
      )}
      {cur !== m && (
        <div className={s.block}>
          <span className={s.lbl}>
            Khiếu nại MTD {mLbl(p.months[cur].key)} · tới {dLbl(p.dataThrough)}
          </span>
          <div className={s.rowWrap} style={{ marginTop: 0 }}>
            <div className={s.mid}>{N(month.kn[cur])}</div>
            {ht(month.ht[cur])}
          </div>
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Theo thời gian ------------------------------ */

function TimeBlock({ scope, p }: { scope: TicketScope; p: TicketPayload }) {
  const [view, setView] = useState<View>("week");
  const [span, setSpan] = useState(10);
  const queues = scope === "ALL" ? QUEUES.filter((q) => sum(p.scope.ALL.week[q.key]) > 0) : QUEUES.slice(0, 1);
  const legend = useHidden(queues.map((q) => q.name));
  const ps = view === "week" ? p.weeks : p.months;
  const t = p.scope[scope][view];
  const from = view === "week" ? Math.max(0, ps.length - span) : Math.max(0, ps.length - 13);
  const idx = ps.map((_, i) => i).slice(from);
  const show = queues.filter((q) => !legend.hidden.includes(q.name));
  const tot = ps.map((_, i) => sum(show.map((q) => t[q.key][i])));
  const chg = idx.map((i) => change(ps, t, tot, i));
  const name = view === "week" ? "WoW" : "MoM";
  const state = (i: number) => (!ps[i].full ? `Đang chạy, tới ${dLbl(p.dataThrough)}` : !t.chOk[i] ? "Thiếu kênh" : "Đủ kỳ");
  const badCh = idx.filter((i) => !t.chOk[i]);
  const raw = (): Raw => ({
    cols: [[view === "week" ? "Tuần từ" : "Tháng", view === "week" ? "date" : "month"], ["Trạng thái", "text"], ...queues.map((q) => [q.name, "int"] as [string, "int"]), ["Tổng", "int"]],
    rows: idx.map((i) => [ps[i].key, state(i), ...queues.map((q) => t[q.key][i]), sum(queues.map((q) => t[q.key][i]))]),
  });
  const notes = [
    view === "week" ? "Tuần bắt đầu thứ Hai." : "",
    ps[ps.length - 1].full ? "" : `Cột gạch chéo = ${view === "week" ? "tuần" : "tháng"} đang chạy, chưa so ${name}.`,
    badCh.length ? `${badCh.map((i) => lbl(view, ps[i].key)).join(", ")} thiếu kênh ở nguồn nên thấp hơn thực tế, không so ${name}.` : "",
    scope === "ALL" ? "" : "Queue Hỗ trợ chưa tách được theo kênh nên chỉ xem ở Tất cả.",
  ];
  return (
    <>
      <div className={s.grp} id="thoigian">
        <h3>Theo thời gian</h3>
        <div className={s.ctl}>
          {view === "week" &&
            [10, 20, 99].map((n) => (
              <button key={n} type="button" className={s.chip} aria-pressed={span === n} onClick={() => setSpan(n)}>
                {n === 99 ? "Tất cả" : `${n} tuần`}
              </button>
            ))}
          <Seg label="Xem theo" value={view} onChange={setView} options={VIEWS} />
        </div>
      </div>
      <Insight scope={scope} p={p} />
      <Card
        title={`Số case ${SCOPE_LABEL[scope]} theo ${view === "week" ? "tuần" : "tháng"}`}
        note={notes.filter(Boolean).join(" ")}
        legend={<LegendToggle items={queues.map(({ name: n, color }) => ({ name: n, color }))} state={legend} />}
        raw={raw}
        chart={() => (
          <ColumnChart
            labels={idx.map((i) => lbl(view, ps[i].key))}
            series={show.map((q) => ({ name: q.name, color: q.color, values: idx.map((i) => t[q.key][i]) }))}
            hatch={ps[ps.length - 1].full ? [] : [idx.length - 1]}
            fade={idx.map((i, j) => (t.chOk[i] ? -1 : j)).filter((j) => j >= 0)}
            height={300}
            every={idx.length > 24 ? 2 : 1}
            minWidth={Math.max(520, idx.length * 44 + 70)}
            pctRows={[
              { label: show.length > 1 ? "Tổng case" : "Số case", cells: idx.map((i) => [C2(tot[i]), COLORS.ink]) },
              { label: show.length > 1 ? `${name} tổng` : name, cells: chg.map((x) => (x == null ? null : [SP(x, 0), inkOf(x)])) },
            ]}
            tip={(j) => ({
              title: longLbl(view, ps[idx[j]].key),
              rows: [
                ...show.map((q) => [q.name, N(t[q.key][idx[j]])] as [string, string]),
                ...(show.length > 1 ? ([["Tổng đang hiện", N(tot[idx[j]])]] as [string, string][]) : []),
                [show.length > 1 ? `${name} tổng` : name, SP(chg[j])],
                ["Trạng thái", state(idx[j])],
              ],
            })}
          />
        )}
        table={() => (
          <Table
            head={[view === "week" ? "Tuần" : "Tháng", ...show.map((q) => q.name), ...(show.length > 1 ? ["Tổng"] : []), show.length > 1 ? `${name} tổng` : name, "Trạng thái"]}
            rows={idx
              .map((i, j) => [
                view === "week" ? weekLbl(ps[i].key) : lbl(view, ps[i].key),
                ...show.map((q) => N(t[q.key][i])),
                ...(show.length > 1 ? [<b key="t">{N(tot[i])}</b>] : []),
                <span key="c" className={tone(chg[j])}>
                  {SP(chg[j])}
                </span>,
                state(i),
              ])
              .reverse()}
          />
        )}
      />
    </>
  );
}

/** Vài câu đọc nhanh, sinh từ số của đúng phạm vi đang xem. */
function Insight({ scope, p }: { scope: TicketScope; p: TicketPayload }) {
  const t = p.scope[scope].week;
  const w = lastFull(p.weeks);
  const items: { tone: "bad" | "warn"; head: string; text: string }[] = [];
  const wow = w > 0 ? change(p.weeks, t, t.kn, w) : null;
  if (w >= 8) {
    const prev = Array.from({ length: 8 }, (_, k) => w - 1 - k).filter((i) => t.chOk[i]);
    const avg = sum(prev.map((i) => t.kn[i])) / prev.length;
    items.push({
      tone: (wow ?? 0) > 0 ? "bad" : "warn",
      head: `Tuần ${weekLbl(p.weeks[w].key)}: ${N(t.kn[w])} khiếu nại${wow == null ? "" : `, ${SP(wow)} so tuần trước`}`,
      text: `${SP(t.kn[w] / avg - 1)} so bình quân ${prev.length} tuần trước đó (${N(avg)} case).`,
    });
  }
  if (scope === "ALL" && wow != null) {
    const part = (k: "SPB" | "SPE") => p.scope[k].week.kn[w] - p.scope[k].week.kn[w - 1];
    const sgn = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "") + N(Math.abs(v));
    if (p.scope.SPB.week.chOk[w] && p.scope.SPB.week.chOk[w - 1])
      items.push({
        tone: "warn",
        head: `Chênh ${sgn(t.kn[w] - t.kn[w - 1])} case so tuần trước`,
        text: `Express ${sgn(part("SPE"))}, Bulky ${sgn(part("SPB"))}, còn lại là case chưa rõ kênh.`,
      });
  }
  const ok = reasonPeriods(p.weeks, t, p.gapMax);
  const r = ok[ok.length - 1];
  if (r > 0 && ok.includes(r - 1)) {
    const up = t.l3.map((x) => ({ ...x, d: x.n[r] - x.n[r - 1] })).sort((a, b) => b.d - a.d)[0];
    if (up && up.d >= 10)
      items.push({
        tone: "bad",
        head: `Lý do tăng nhiều nhất tuần ${weekLbl(p.weeks[r].key)}: ${L3_VI[up.name] ?? up.name}`,
        text: `${N(up.n[r - 1])} → ${N(up.n[r])} case (+${N(up.d)}).${r < w ? " Đây là tuần gần nhất có đủ lý do." : ""}`,
      });
  }
  if (!items.length) return null;
  return (
    <div className={s.card}>
      <span className={s.ch}>Đọc nhanh</span>
      <ul className={s.alerts}>
        {items.map((x) => (
          <li key={x.head} className={x.tone === "warn" ? s.w : undefined}>
            <b>{x.head}</b>
            {x.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ Lý do ------------------------------ */

/** Kỳ dùng được cho bảng lý do: đủ ngày, đủ kênh, thiếu phân loại trong ngưỡng. */
const reasonPeriods = (ps: TicketPeriod[], t: TicketSeries, gapMax: number) =>
  ps.map((_, i) => i).filter((i) => ps[i].full && t.chOk[i] && t.gap[i] <= gapMax && t.kn[i] > 0);

function ReasonBlock({ scope, p }: { scope: TicketScope; p: TicketPayload }) {
  const [view, setView] = useState<View>("week");
  const ps = view === "week" ? p.weeks : p.months;
  const t = p.scope[scope][view];
  const cols = reasonPeriods(ps, t, p.gapMax).slice(-6);
  const last = cols[cols.length - 1];
  const bad = ps.map((_, i) => i).filter((i) => i > (last ?? -1) && t.gap[i] > p.gapMax);
  const common = { view, ps, t, cols };
  return (
    <>
      <div className={s.grp} id="lydo">
        <h3>
          Lý do khiếu nại<small>queue Khiếu nại · 6 {view === "week" ? "tuần" : "tháng"} gần nhất có đủ lý do</small>
        </h3>
        <Seg label="Xem lý do theo" value={view} onChange={setView} options={VIEWS} />
      </div>
      {bad.length > 0 && (
        <div className={s.warnBox}>
          <b>Chưa có lý do cho các {view === "week" ? "tuần" : "tháng"} mới nhất.</b> Nguồn BI để &ldquo;Chưa phân loại&rdquo;{" "}
          {bad.map((i) => `${P(t.gap[i], 0)} case ${view === "week" ? "tuần " + dLbl(ps[i].key) : mLbl(ps[i].key)}`).join(", ")}. Bảng dừng ở kỳ cuối còn đủ lý do và tự
          chạy tiếp khi BI bù xong.
        </div>
      )}
      {cols.length === 0 ? (
        <Empty title="Chưa có kỳ nào đủ lý do">Nguồn chưa phân loại đủ.</Empty>
      ) : (
        <div className={s.grid1}>
          <ReasonCard title="Phân loại theo nhóm vấn đề" unit="Nhóm vấn đề" list={t.l2} names={L2_VI} top={8} rest {...common} />
          <ReasonCard title="Top 10 lý do tạo case (L3)" unit="Lý do" list={t.l3} names={L3_VI} top={10} {...common} />
        </div>
      )}
    </>
  );
}

function ReasonCard({
  title,
  unit,
  list,
  names,
  top,
  rest,
  view,
  ps,
  t,
  cols,
}: {
  title: string;
  unit: string;
  list: TicketSeries["l2"];
  names: Record<string, string>;
  top: number;
  rest?: boolean;
  view: View;
  ps: TicketPeriod[];
  t: TicketSeries;
  cols: number[];
}) {
  const last = cols[cols.length - 1];
  const ranked = [...list].sort((a, b) => b.n[last] - a.n[last]);
  const head = ranked.slice(0, top);
  const others = cols.map((i) => t.kn[i] - sum(head.map((x) => x.n[i])));
  const name = view === "week" ? "WoW" : "MoM";
  const cell = (v: number, i: number) => (
    <>
      {N(v)} <span className={s.fine}>{P(v / t.kn[i], 1)}</span>
    </>
  );
  const delta = (a: number | undefined, b: number) => {
    const v = a && cols.includes(last - 1) ? b / a - 1 : null;
    return <span className={tone(v)}>{SP(v)}</span>;
  };
  const rows: ReactNode[][] = head.map((x, k) => [
    <span key="n" title={x.name}>
      {k + 1}. {names[x.name] ?? x.name}
    </span>,
    ...cols.map((i) => cell(x.n[i], i)),
    delta(x.n[last - 1], x.n[last]),
  ]);
  rows.push([rest ? "Nhóm khác và chưa phân loại" : "Lý do khác và chưa phân loại", ...cols.map((i, j) => cell(others[j], i)), delta(others[cols.indexOf(last - 1)], others[cols.length - 1])]);
  rows.push(["Tổng khiếu nại", ...cols.map((i) => <b key={i}>{N(t.kn[i])}</b>), delta(t.kn[last - 1], t.kn[last])]);
  return (
    <Card
      title={title}
      note={`Số case và tỷ trọng trên tổng khiếu nại của kỳ, xếp theo ${longLbl(view, ps[last].key).toLowerCase()}.`}
      raw={() => ({
        cols: [[view === "week" ? "Tuần từ" : "Tháng", view === "week" ? "date" : "month"], [unit, "text"], ["Tên gốc", "text"], ["Số case", "int"], ["Tỷ trọng", "pct"]],
        rows: cols.flatMap((i) => [
          ...ranked.filter((x) => x.n[i] > 0).map((x) => [ps[i].key, names[x.name] ?? x.name, x.name, x.n[i], x.n[i] / t.kn[i]]),
          [ps[i].key, "Chưa phân loại", "Chưa phân loại", Math.round(t.gap[i] * t.kn[i]), t.gap[i]],
        ]),
      })}
      table={() => <Table head={[unit, ...cols.map((i) => lbl(view, ps[i].key)), name]} rows={rows} />}
    />
  );
}

/* ------------------------------ Nguồn ------------------------------ */

function Foot({ p }: { p: TicketPayload }) {
  const miss = p.months.map((m, i) => ({ m: m.key, n: p.noChannel.month[i] })).filter((x) => x.n > 0);
  return (
    <div className={s.foot}>
      <b>Nguồn số</b>
      <ul>
        <li>
          File BI &ldquo;KAS tower control - ticket&rdquo; — {p.source.kind === "live" ? `gộp tự động, lần gần nhất ${p.source.asOf}` : `bản chụp ngày ${p.source.asOf}`}; case tạo tới{" "}
          {dLbl(p.dataThrough)}.{p.source.reason && <> Chưa đọc được bản gộp trực tiếp: {p.source.reason}.</>}
        </li>
        <li>Khiếu nại / Hỗ trợ theo queue xử lý. Tuần tính thứ Hai–Chủ nhật; báo cáo KAC tính thứ Hai–thứ Bảy nên số tuần lệch nhau vài phần trăm.</li>
        <li>Hỗ trợ từ 28/10 cao hơn báo cáo KAC: BI đổi sang nguồn ticket mới từ ngày đó, số Hỗ trợ hai bên chưa khớp.</li>
        <li>
          Nhóm vấn đề xếp theo lý do L3 vì nguồn đổi cách xếp nhóm từ T9. Hàng hoàn hư hỏng và mất gộp một dòng vì giữa T11 nguồn chuyển gần hết case từ nhãn &ldquo;hư
          hỏng&rdquo; sang &ldquo;mất&rdquo;.
        </li>
        {miss.length > 0 && (
          <li>
            Khiếu nại chưa gắn kênh (chỉ nằm trong Tổng Shopee): {miss.map((x) => `${mLbl(x.m)} ${N(x.n)}`).join(", ")} case. Kỳ thiếu kênh quá {P(p.gapMax, 0)} không so sánh ở SPB / SPE.
          </li>
        )}
      </ul>
    </div>
  );
}
