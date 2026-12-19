/**
 * KA Control Tower — gộp file BI "KAS tower control - ticket" cho page Khiếu nại.
 *
 * Nguồn: tab ticket_daily, mỗi dòng = ngày chốt × ngày tạo × nguồn × queue × kênh
 * × L1 × L2 × L3, cột tickets là số case. Cùng một ngày tạo có nhiều dòng (khác
 * snapshot_date) là các case KHÁC NHAU chốt ở các ngày khác nhau, nên cộng hết.
 *
 * Ghi ra sheet Tower riêng (CFG.out.ticket), tab agg_ticket + agg_meta:
 *   dim = DAY      → period là ngày tạo case, value để trống
 *   dim = REASON   → value là "L2|L3", period là đầu khối tuần (thứ Hai, hoặc ngày
 *                    01 nếu tuần vắt qua hai tháng), cộng lại đúng cả tuần lẫn tháng.
 *
 * Hàm aggregateTicket là JavaScript thuần: scripts/gen-snapshot-ticket.mjs nạp
 * chính file này để tạo bản chụp trong repo.
 */

var TICKET_HEADER = ["dim", "period", "channel", "queue", "value", "n"];

/** Đầu khối tuần của ngày YYYY-MM-DD: thứ Hai, nhưng không lùi quá ngày 01 của tháng. */
function ticketBucket(day) {
  var d = new Date(day + "T00:00:00Z");
  var mon = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10);
  var first = day.slice(0, 7) + "-01";
  return mon > first ? mon : first;
}

/** Ngày YYYY-MM-DD theo giờ của script; chịu được Date lẫn chuỗi. */
function ticketDay(v) {
  if (Object.prototype.toString.call(v) === "[object Date]") {
    var m = v.getMonth() + 1, d = v.getDate();
    return v.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
  }
  return String(v == null ? "" : v).trim().slice(0, 10);
}

function aggregateTicket(rows) {
  var head = rows[0].map(function (h) { return String(h == null ? "" : h).trim().toLowerCase(); });
  var ix = {};
  ["created_date", "queue", "channel", "l2", "l3", "tickets"].forEach(function (n) {
    ix[n] = head.indexOf(n);
    if (ix[n] < 0) throw new Error("ticket_daily thiếu cột \"" + n + "\"");
  });
  var acc = {}, through = "", total = 0, buckets = {};
  function add(dim, period, ch, q, value, n) {
    var k = [dim, period, ch, q, value].join("\u0001");
    acc[k] = (acc[k] || 0) + n;
  }
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var day = ticketDay(r[ix.created_date]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    var n = Number(String(r[ix.tickets]).replace(/,/g, "")) || 0;
    var ch = String(r[ix.channel]).trim(), q = String(r[ix.queue]).trim();
    var b = buckets[day] || (buckets[day] = ticketBucket(day));
    if (day > through) through = day;
    total += n;
    add("DAY", day, ch, q, "", n);
    add("REASON", b, ch, q, String(r[ix.l2]).trim() + "|" + String(r[ix.l3]).trim(), n);
  }
  var out = [TICKET_HEADER];
  Object.keys(acc).sort().forEach(function (k) { out.push(k.split("\u0001").concat([acc[k]])); });
  return { rows: out, through: through, total: total };
}

/** Gọi từ runDaily, hoặc chạy tay để có số ngay. */
function runTicket() {
  if (!CFG.out.ticket) throw new Error("Chưa điền ID sheet Tower ticket ở CFG.out.ticket (Code.gs)");
  var t0 = new Date();
  var agg = aggregateTicket(readTab_(CFG.ticket.id, CFG.ticket.tab));
  if (agg.rows.length < 2) throw new Error("ticket_daily không có dòng nào — giữ nguyên số cũ");
  var ss = SpreadsheetApp.openById(CFG.out.ticket);
  writeTab_(ss, "agg_ticket", agg.rows);
  writeTab_(ss, CFG.tabs.meta, [
    ["key", "value"],
    ["refreshed_at", stamp_(new Date())],
    ["source_file", CFG.ticket.id],
    ["data_through", agg.through],
    ["tickets", agg.total],
    ["rows", agg.rows.length - 1],
    ["seconds", Math.round((new Date() - t0) / 1000)],
  ]);
}

if (typeof module !== "undefined") module.exports = { aggregateTicket: aggregateTicket };
