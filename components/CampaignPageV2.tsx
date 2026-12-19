"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CampaignV2Payload } from "@/lib/campaignV2";
import d from "./dash/Dash.module.css";
import { ExportCtx, N, P, Pill, SP } from "./dash/ui";
import { gateFor, useApi } from "./dash/useApi";
import { CHS, CH_LABEL, dl, fcAt, growth, makeCtx, pl, volAt, type Ch } from "./campaign/calc";
import { Notes, VolumeCard } from "./campaign/Overview";
import Ops from "./campaign/Ops";
import { SellerTable, VolumeTrend, Warehouse } from "./campaign/Volume";
import s from "./campaign/Campaign.module.css";

// Page "Campaign Shopee" — dựng theo mock-up v4, số từ /api/campaign (campaignV2).
// Nguyên tắc KA chốt 19/12/2026: kỳ nào có số năm trước mới hiện YoY, không có thì
// ẩn hẳn; tiêu đề và ô chọn kỳ luôn ghim trên cùng.

// Hình bản đồ nặng ~200KB nên chỉ tải khi mở page này.
const MapSection = dynamic(() => import("./campaign/MapSection"), {
  ssr: false,
  loading: () => <div className={d.empty}>Đang tải bản đồ…</div>,
});

const dmy = (x: string) => `${x.slice(8, 10)}/${x.slice(5, 7)}/${x.slice(0, 4)}`;

/** `initial` chỉ dùng cho trang xem thử lúc dev; bình thường số đi qua API có kiểm tra quyền. */
export default function CampaignPageV2({ initial }: { initial?: CampaignV2Payload } = {}) {
  const state = useApi<CampaignV2Payload>(initial ? null : "/api/campaign");
  if (initial) return <Campaign p={initial} />;
  const gate = gateFor(state, "Tab Campaign Shopee");
  if (state.status !== "ready") return gate;
  if (!state.payload.periods.length) return gateFor({ status: "error", message: "Nguồn campaign chưa có kỳ nào." }, "Tab Campaign Shopee");
  return <Campaign p={state.payload} />;
}

function Campaign({ p }: { p: CampaignV2Payload }) {
  const [i, setI] = useState(p.periods.length - 1);
  const [ch, setCh] = useState<Ch>("SPE");
  const c = useMemo(() => makeCtx(p, i), [p, i]);
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);

  // Thanh chọn kênh ghim ngay dưới tiêu đề, nên cần chiều cao thật của tiêu đề.
  useLayoutEffect(() => {
    const el = head.current;
    if (!el) return;
    const ro = new ResizeObserver(() => root.current?.style.setProperty("--head-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Đổi kỳ hoặc kênh khi đang ở giữa trang: giữ nguyên mục đang xem tại chỗ.
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const keepPlace = () => {
    const at = [...(root.current?.querySelectorAll<HTMLElement>("[data-anchor]") ?? [])].filter((e) => e.getBoundingClientRect().top < innerHeight / 2).pop();
    anchor.current = at ? { id: at.id, top: at.getBoundingClientRect().top } : null;
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const el = a && document.getElementById(a.id);
    if (el) window.scrollBy(0, el.getBoundingClientRect().top - a.top);
  }, [i, ch]);

  const v = volAt(p, null, i),
    vsFc = growth(v, fcAt(p, null, i)),
    vsPrev = growth(v, volAt(p, null, c.j)),
    yoy = growth(v, volAt(p, null, c.y));
  const last = i === p.periods.length - 1;
  const hasMap = CHS.some((x) => p.ch[x].prov.vol[i] != null);
  const info: [string, string][] = [["Kỳ đang xem", p.periods[i]], ["Số chốt tới", p.dataThrough], ["Ngày thường", "Bình quân 7 ngày trước kỳ"], ["Nguồn", "File BI CP OPR ODR; FC tháng trên Drive"]];
  return (
    <div className={`${d.page} ${s.root}`} ref={root}>
      <div className={s.head} ref={head}>
        <h2>
          {dl(c, i)}: {N(v)} đơn
          {vsFc != null && `, ${vsFc >= 0 ? "vượt" : "hụt"} FC ${P(Math.abs(vsFc))}`}
          {vsPrev != null && `, ${SP(vsPrev)} so ${dl(c, c.j)}`}
          {yoy != null && `, YoY ${SP(yoy)}`} {!p.settled[i] && <Pill tone="warn">Chưa chốt</Pill>}
        </h2>
        <label className={s.pick}>
          Kỳ
          <select
            value={i}
            onChange={(e) => {
              keepPlace();
              setI(+e.target.value);
            }}
          >
            {p.periods.map((x, k) => (
              <option key={x} value={k}>
                {pl(c, k)}
              </option>
            )).reverse()}
          </select>
        </label>
      </div>
      {last && p.missing.length > 0 && (
        <p className={s.notice}>
          Kỳ {p.missing.join(", ")} chưa có trong file BI, đang xem kỳ gần nhất có số.
        </p>
      )}

      <ExportCtx value={{ prefix: "Campaign", through: p.periods[i].replace(/^CP\s*/, "CP"), info }}>
        <div className={d.grid3}>
          <VolumeCard c={c} ch={null} />
          {CHS.map((x) => (
            <VolumeCard key={x} c={c} ch={x} />
          ))}
        </div>
        <div className={d.grid2}>
          {CHS.map((x) => (
            <Notes key={x} c={c} ch={x} />
          ))}
        </div>
      </ExportCtx>

      <div className={`${d.bar} ${s.bar}`}>
        <div className={d.tabs} role="group" aria-label="Chọn kênh">
          {CHS.map((x) => (
            <button
              key={x}
              type="button"
              className={d.tab}
              aria-pressed={x === ch}
              onClick={() => {
                keepPlace();
                setCh(x);
              }}
            >
              {CH_LABEL[x]}
            </button>
          ))}
        </div>
        <nav className={d.jump} aria-label="Đi tới mục">
          {hasMap && <a href="#ban-do">Bản đồ</a>}
          <a href="#san-luong">Sản lượng</a>
          <a href="#kho">Kho Shopee</a>
          <a href="#van-hanh">Vận hành</a>
        </nav>
      </div>

      <ExportCtx value={{ prefix: `Campaign-${ch}`, through: p.periods[i].replace(/^CP\s*/, "CP"), info: [["Kênh", CH_LABEL[ch]], ...info] }}>
        {hasMap && <MapSection c={c} ch={ch} />}
        <VolumeTrend c={c} ch={ch} />
        <SellerTable c={c} ch={ch} />
        <Warehouse c={c} />
        <Ops c={c} ch={ch} />
      </ExportCtx>

      <div className={d.foot}>
        <b>Cách tính và nguồn</b>
        <ul>
          <li>Đơn tạo theo created date, so FC Assigned của đúng ngày. Ngày thường = bình quân 7 ngày trước kỳ.</li>
          <li>
            1st-PU OT: mẫu = đơn hẹn lấy trong ngày. 1st-Deli OT: mẫu = đơn tới hạn giao trong ngày. Mục tiêu 97% và 95%; vàng = hụt tới 5pp, đỏ = hụt hơn 5pp. Kỳ coi là chốt sau D+1 thêm{" "}
            {p.settleDays} ngày.
          </li>
          <li>
            File BI &quot;CP OPR ODR&quot;, số tới {dmy(p.dataThrough)}:{" "}
            {p.aggSource.kind === "live" ? `bản gộp tự động, đọc lúc ${p.aggSource.asOf}.` : `bản chụp ngày ${p.aggSource.asOf}.`}
            {p.aggSource.reason && <> Chưa đọc được bản gộp trực tiếp: {p.aggSource.reason}.</>}
          </li>
          <li>
            FC: folder FC tháng trên Drive, {p.fcSource.kind === "live" ? `bóc tự động, lần gần nhất ${p.fcSource.asOf}` : "đang dùng FC lưu trong repo"}; có tới {p.fcSource.lastDate ? dmy(p.fcSource.lastDate) : "—"}.
            {p.fcSource.reason && <> Chưa đọc được tab fc_daily: {p.fcSource.reason}.</>}
            {p.fcSource.warnings.length > 0 && <> Cảnh báo khi bóc: {p.fcSource.warnings.join("; ")}.</>}
          </li>
        </ul>
      </div>
    </div>
  );
}
