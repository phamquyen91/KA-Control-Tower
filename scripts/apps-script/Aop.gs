/**
 * KA Control Tower — bóc AOP (mục tiêu sản lượng theo tháng) từ folder Drive.
 *
 * NGUỒN: folder "AOP" của KA (CFG_AOP.rootId). Mỗi bản AOP là một Google Sheet
 * (hoặc xlsx), ví dụ "KA AOP 2026", "KA AOP 2027", "SPE AOP 2026 H2 Revised - FIN".
 * Thêm bản mới thì thả vào folder — script tự thấy ở lần chạy sau.
 *
 * QUY ƯỚC FILE:
 *  - Tên file có "revis" → bản hiệu chỉnh (kind = revised, chỉ vẽ một đường phụ);
 *    còn lại là AOP chính (kind = aop).
 *  - Năm: lấy từ tiêu đề tháng dạng "Jan-27"; không có thì tìm "20xx" trong tên
 *    sheet, rồi tên file, rồi 3 hàng đầu của sheet. Không ra năm thì bỏ và ghi
 *    cảnh báo (đặt năm vào tên file là chắc nhất).
 *  - File nhiều sheet: có sheet tên chứa "official" thì CHỈ đọc sheet đó; không
 *    thì đọc mọi sheet bóc được.
 *
 * LUẬT BÓC (chỉ khối Volume — số đơn):
 *  - Hàng tiêu đề tháng: hàng đầu tiên có ≥ 6 ô Jan…Dec (hoặc "Jan-27"); lấy các
 *    cột tới khi tháng lặp lại (bỏ khối "2026 baseline" phía sau của file 2027).
 *  - Khối Volume bắt đầu ở hàng có chữ "volume" ở cột A, hết khi cột A có chữ
 *    khác ECOM / FREIGHT / Bulky.
 *  - Nhóm: ECOM / FREIGHT / Bulky ở cột A–C. Sàn: ô có shopee / tiktok / lazada /
 *    tiki. Nhãn dòng = ô cuối có chữ trong cột A–C.
 *  - SPE = dòng "Standard" của Shopee ECOM; không có thì dòng SHOPEE (hoặc Total
 *    của Shopee) ECOM. SPR = dòng "Revert (SPR)" / Reverse. SPB = hai dòng
 *    "10kg-15kg" (<15kg) và "15kg+" / "15kg++" (>=15kg) của Shopee Bulky.
 *  - Trùng tháng × kênh × block × loại: lấy file sửa SAU CÙNG.
 *
 * KẾT QUẢ: sheet "… – AOP" (CFG.out.aop), tab `aop_monthly`
 * [month, scope, band, kind, value, source] + `aop_monthly_meta`.
 * Phần "hàm bóc" là JavaScript thuần để Node kiểm được.
 */

var CFG_AOP = {
  rootId: "1XWhSuOdOqk7BNaWzlR5fveWpelPmrKsN",
  out: "aop_monthly",
  maxRows: 200,
};

var AOP_HEADER = ["month", "scope", "band", "kind", "value", "source"];
var AOP_MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/* ======================================================================= */
/* Hàm bóc — JavaScript thuần                                               */
/* ======================================================================= */

function aopText_(v) {
  return v == null ? "" : String(v).trim();
}

function aopNum_(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  var s = aopText_(v).replace(/[,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** "Jan" → {m: 1}, "Jan-27" → {m: 1, y: 2027}, Date → {m, y}. */
function aopMonthCell_(v) {
  if (v instanceof Date) return { m: v.getMonth() + 1, y: v.getFullYear() };
  var t = aopText_(v).toLowerCase().match(/^([a-z]{3})[a-z]*(?:[-\s/']+(\d{2}|\d{4}))?$/);
  if (!t) return null;
  var m = AOP_MONTHS.indexOf(t[1]);
  if (m < 0) return null;
  var y = t[2] ? Number(t[2].length === 2 ? "20" + t[2] : t[2]) : null;
  return { m: m + 1, y: y };
}

function aopYearIn_(text) {
  var t = String(text || "").match(/20\d{2}/);
  return t ? Number(t[0]) : null;
}

/** Kênh/khối của một dòng trong khối Volume; null nếu không phải dòng cần. */
function aopRowKey_(group, platform, label) {
  var l = label.toLowerCase().replace(/\s+/g, "");
  if (group === "ecom") {
    if (l.indexOf("spr") >= 0 || l.indexOf("revert") >= 0 || l.indexOf("reverse") >= 0) return "SPR|total";
    if (platform !== "shopee") return null;
    if (l === "standard") return "SPE|std";
    if (l === "shopee" || l === "total") return "SPE|shopee";
    return null;
  }
  if (group === "bulky" && platform === "shopee") {
    if (l.indexOf("10kg-15kg") === 0 || l.indexOf("10-15kg") === 0) return "SPB|<15kg";
    if (l.indexOf("15kg+") === 0) return "SPB|>=15kg";
  }
  return null;
}

/**
 * Bóc một sheet. `rows` là ma trận ô (số, chuỗi hoặc Date). `names` = [tên sheet, tên file].
 * Trả { year, values: { "SPB|<15kg": {"2026-01": v, ...}, ... } } hoặc null nếu
 * không phải bảng AOP; ném lỗi khi là bảng AOP nhưng không xác định được năm.
 */
function aopParseSheet(rows, names) {
  rows = rows.slice(0, CFG_AOP.maxRows);
  var head = -1, cols = [];
  for (var r = 0; r < Math.min(rows.length, 15) && head < 0; r++) {
    var seen = {}, c = [];
    for (var i = 0; i < rows[r].length; i++) {
      var mc = aopMonthCell_(rows[r][i]);
      if (!mc) continue;
      if (seen[mc.m]) break; // tháng lặp lại → hết khối tháng đầu tiên
      seen[mc.m] = true;
      c.push({ col: i, m: mc.m, y: mc.y });
    }
    if (c.length >= 6) { head = r; cols = c; }
  }
  if (head < 0) return null;

  var year = cols[0].y || aopYearIn_(names[0]) || aopYearIn_(names[1]);
  for (var r2 = 0; !year && r2 < Math.min(3, rows.length); r2++) year = aopYearIn_(rows[r2].join(" "));
  if (!year) throw new Error("không xác định được năm (đặt năm 20xx vào tên file)");

  var values = {}, inVol = false, group = null, platform = null, found = 0;
  for (var r3 = head + 1; r3 < rows.length; r3++) {
    var row = rows[r3], a = aopText_(row[0]).toLowerCase();
    if (!inVol) {
      if (a.indexOf("volume") >= 0) inVol = true;
      continue;
    }
    if (a && a !== "ecom" && a !== "freight" && a !== "bulky") break; // sang khối khác
    var label = "";
    for (var k = 0; k < 3; k++) {
      var t = aopText_(row[k]), tl = t.toLowerCase();
      if (!t) continue;
      if (tl === "ecom") { group = "ecom"; platform = null; continue; }
      if (tl === "freight" || tl === "bulky" || tl.indexOf("total bulky") === 0) { group = "bulky"; platform = null; }
      if (tl.indexOf("shopee") >= 0) platform = "shopee";
      else if (tl.indexOf("tiktok") >= 0 || tl.indexOf("lazada") >= 0 || tl.indexOf("tiki") >= 0) platform = "other";
      label = t;
    }
    if (!label) continue;
    var key = aopRowKey_(group, platform, label);
    if (!key || values[key]) continue;
    var byMonth = {};
    cols.forEach(function (c) {
      var v = aopNum_(row[c.col]);
      if (v != null) byMonth[(c.y || year) + "-" + (c.m < 10 ? "0" : "") + c.m] = Math.round(v);
    });
    if (Object.keys(byMonth).length) { values[key] = byMonth; found++; }
  }
  if (!found) return null;
  return { year: year, values: values };
}

/** Gộp các sheet đã bóc thành bảng aop_monthly. `parts`: [{ kind, file, mtime, values }]. */
function aopBuildTable(parts) {
  var best = {};
  parts.forEach(function (p) {
    var v = p.values;
    var spe = v["SPE|std"] || v["SPE|shopee"];
    var series = [["SPE", "total", spe], ["SPR", "total", v["SPR|total"]], ["SPB", "<15kg", v["SPB|<15kg"]], ["SPB", ">=15kg", v["SPB|>=15kg"]]];
    series.forEach(function (s) {
      if (!s[2]) return;
      Object.keys(s[2]).forEach(function (mo) {
        if (!s[2][mo]) return; // ô 0 = chưa đặt mục tiêu, không phải mục tiêu 0
        var key = mo + "|" + s[0] + "|" + s[1] + "|" + p.kind;
        if (!best[key] || p.mtime > best[key].mtime) best[key] = { row: [mo, s[0], s[1], p.kind, s[2][mo], p.file], mtime: p.mtime };
      });
    });
  });
  var out = [AOP_HEADER];
  Object.keys(best).sort().forEach(function (k) { out.push(best[k].row); });
  return out;
}

/* ======================================================================= */
/* Phần chạy trong Apps Script                                              */
/* ======================================================================= */

/**
 * Bóc lại AOP khi folder có thay đổi. `force` = true thì bóc lại dù không đổi.
 * Gọi từ runDaily, hoặc chạy tay. Dùng listFolderFiles_/openAsSheet_ của Fc.gs.
 */
function runAop(force) {
  var props = PropertiesService.getScriptProperties();
  var files = listFolderFiles_(CFG_AOP.rootId);
  var stamp = files.map(function (f) { return f.path + "@" + f.mtime; }).sort().join("|");
  var dest = SpreadsheetApp.openById(CFG.out.aop);
  if (!force && props.getProperty("aop_stamp") === stamp && dest.getSheetByName(CFG_AOP.out)) return "unchanged";

  var parts = [], warnings = [];
  files.forEach(function (f) {
    var kind = f.path.toLowerCase().indexOf("revis") >= 0 ? "revised" : "aop";
    var opened = openAsSheet_(f.file);
    try {
      var sheets = opened.ss.getSheets();
      var official = sheets.filter(function (sh) { return sh.getName().toLowerCase().indexOf("official") >= 0; });
      (official.length ? official : sheets).forEach(function (sh) {
        var n = Math.min(CFG_AOP.maxRows, sh.getLastRow());
        if (n < 3 || sh.getLastColumn() < 8) return;
        var rows = sh.getRange(1, 1, n, sh.getLastColumn()).getValues();
        try {
          var got = aopParseSheet(rows, [sh.getName(), f.file.getName()]);
          if (got) parts.push({ kind: kind, file: f.file.getName() + " / " + sh.getName(), mtime: f.mtime, values: got.values });
        } catch (e) {
          warnings.push(f.path + " / " + sh.getName() + ": " + e.message + " — bỏ sheet này");
        }
      });
    } finally {
      if (opened.tmp) DriveApp.getFileById(opened.tmp).setTrashed(true);
    }
  });

  var table = aopBuildTable(parts);
  writeTab_(dest, CFG_AOP.out, table);
  var meta = dest.getSheetByName(CFG_AOP.out + "_meta") || dest.insertSheet(CFG_AOP.out + "_meta");
  meta.clearContents();
  var metaRows = [["key", "value"], ["refreshed_at", Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyy-MM-dd HH:mm")], ["files", files.length], ["rows", table.length - 1]];
  warnings.forEach(function (w) { metaRows.push(["warning", w]); });
  meta.getRange(1, 1, metaRows.length, 2).setValues(metaRows);
  props.setProperty("aop_stamp", stamp);
  return (table.length - 1) + " dòng, " + warnings.length + " cảnh báo";
}

if (typeof module !== "undefined") {
  module.exports = { CFG_AOP: CFG_AOP, aopParseSheet: aopParseSheet, aopBuildTable: aopBuildTable };
}
