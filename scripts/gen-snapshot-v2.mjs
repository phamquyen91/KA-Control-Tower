/**
 * Sinh bản chụp số đã gộp (lib/snapshot/agg.ts) từ bản dump của các file nguồn BI.
 *
 * Cách dùng:
 *   node scripts/gen-snapshot-v2.mjs <thư mục dump> <YYYY-MM-DD>
 *
 * Thư mục dump chứa 6 file JSON, mỗi file là ma trận ô (dòng đầu là tiêu đề)
 * đúng như tab nguồn: created.json, orderdate.json, gtc.json (3 file sản lượng
 * tuần) và cp_vol.json, cp_opr.json, cp_odr.json (3 tab của file "CP OPR ODR").
 *
 * Phép gộp KHÔNG viết lại ở đây: script nạp chính scripts/apps-script/Code.gs,
 * file mà Apps Script chạy hằng ngày. Bản chụp và bản live vì vậy luôn ra cùng
 * một kết quả.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const [, , dir, date, throughArg] = process.argv;
// Ngày chốt số: mặc định là hôm trước ngày lấy dữ liệu (file BI chạy mỗi sáng cho số T-1).
const through = throughArg ?? new Date(Date.parse(`${date}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
if (!dir || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) {
  console.error("Cách dùng: node scripts/gen-snapshot-v2.mjs <thư mục dump> <YYYY-MM-DD>");
  process.exit(1);
}

// Nạp Code.gs như một module CommonJS (file có đuôi .gs nên không require thẳng được).
const code = readFileSync(new URL("./apps-script/Code.gs", import.meta.url), "utf8");
const mod = { exports: {} };
vm.runInNewContext(code, { module: mod, exports: mod.exports, require: createRequire(import.meta.url) });
const G = mod.exports;

const load = (name) => JSON.parse(readFileSync(`${dir}/${name}.json`, "utf8"));
const raw = { created: load("created"), orderdate: load("orderdate"), gtc: load("gtc") };
const regionMap = G.regionMapFrom(raw.gtc);
const acc = {};
for (const s of Object.keys(raw)) G.aggregateVol(raw[s], s, regionMap, acc);
const vol = G.volRows(acc);
const cp = G.aggregateCp({ vol: load("cp_vol"), opr: load("cp_opr"), odr: load("cp_odr") }, regionMap);
const last = G.latestWeeks(acc);

const rows = (m) => m.slice(1).map((r) => JSON.stringify(r)).join(",\n");
writeFileSync(
  "lib/snapshot/agg.ts",
  `import "server-only";

// SỐ LIỆU NỘI BỘ — server-only. Sinh tự động bởi scripts/gen-snapshot-v2.mjs,
// KHÔNG SỬA TAY. Nguồn: 3 file sản lượng tuần + file "CP OPR ODR" trong folder
// BI, gộp bằng scripts/apps-script/Code.gs, lấy ngày ${date}.
// Dự phòng khi chưa đọc được tab agg_* của sheet đích.

export const AGG_SNAPSHOT_AT = "${date}";
export const AGG_LAST_WEEK = ${JSON.stringify(last)};
/** Số trong file BI chốt tới ngày này (file chạy mỗi sáng cho số hôm trước). */
export const AGG_DATA_THROUGH = "${through}";

/** [week, clientid, source, dim, value, vol, tan, tan_rdc] */
export const AGG_VOL: [string, string, string, string, string, number, number, number][] = [
${rows(vol)}
];

/** [period, type, day, clientid, metric, dim, value, n, ok] */
export const AGG_CP: [string, string, string, string, string, string, string, number, number][] = [
${rows(cp)}
];
`,
);
console.log(`agg.ts: ${vol.length - 1} dòng sản lượng, ${cp.length - 1} dòng campaign, tuần cuối`, last);
