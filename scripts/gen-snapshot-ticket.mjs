/**
 * Sinh bản chụp lib/snapshot/ticket.ts từ file CSV tải của tab ticket_daily.
 *   node scripts/gen-snapshot-ticket.mjs <ticket.csv> <YYYY-MM-DD ngày tải>
 * Nạp chính scripts/apps-script/Ticket.gs để gộp, nên trùng logic với bản chạy hằng ngày.
 */
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const [, , file, date] = process.argv;
if (!file || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) {
  console.error("Cách dùng: node scripts/gen-snapshot-ticket.mjs <ticket.csv> <YYYY-MM-DD>");
  process.exit(1);
}

/** CSV có ô trong ngoặc kép. */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const mod = { exports: {} };
vm.runInNewContext(readFileSync(new URL("./apps-script/Ticket.gs", import.meta.url), "utf8"), { module: mod });
const agg = mod.exports.aggregateTicket(parseCsv(readFileSync(file, "utf8").replace(/^\uFEFF/, "")));

writeFileSync(
  new URL("../lib/snapshot/ticket.ts", import.meta.url),
  `import "server-only";

// SỐ LIỆU NỘI BỘ — server-only. Sinh tự động bởi scripts/gen-snapshot-ticket.mjs,
// KHÔNG SỬA TAY. Nguồn: file BI "KAS tower control - ticket", lấy ngày ${date}.
// Dự phòng khi chưa đọc được sheet Tower ticket.

export const TICKET_SNAPSHOT_AT = "${date}";
export const TICKET_DATA_THROUGH = "${agg.through}";

/** [dim, period, channel, queue, value, n] */
export const TICKET_ROWS: [string, string, string, string, string, number][] = [
${agg.rows.slice(1).map((r) => JSON.stringify(r)).join(",\n")}
];
`,
);
console.log(`ticket.ts: ${agg.rows.length - 1} dòng, ${agg.total} case, chốt tới ${agg.through}`);
