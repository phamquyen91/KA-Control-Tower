/**
 * KA Control Tower — bóc FC tháng của Shopee Express / Bulky từ folder Drive.
 *
 * NGUỒN: folder "FC" của KA (CFG_FC.rootId), mỗi năm một folder con, trong đó
 * "FC Shopee Bulky <năm>" và "FC Shopee Express <năm>". SPE gửi file tháng mới
 * thì thả vào đúng folder — script tự thấy ở lần chạy sau.
 *
 * KẾT QUẢ: tab `fc_daily` trong sheet "… – FC" (CFG.out.fc), mỗi dòng một ngày × kênh × block
 * weight × loại FC:
 *   - kind = assigned  : dòng "Assigned" (số TẠO) — so với đơn theo created date.
 *   - kind = orderdate : dòng "Total" = Pickup + Dropoff (số HẸN LẤY) — so với
 *                        đơn theo order date.
 * FC tháng = cộng FC ngày, không đọc ô tổng của file.
 *
 * Luật bóc giữ đúng như scripts/gen-fc.py (bản tạo FC trong repo):
 *   - Hàng ngày: hàng đầu tiên trong 20 hàng đầu có trên 5 ô ngày.
 *   - Nhãn dòng nằm ở 4 cột đầu. Hai kiểu file SPE từng gửi:
 *       cũ (T1–T11/2026): "Total" / "Hẹn lấy" / "Orderdate", "Pickup", "Dropoff", "Assigned";
 *       mới (từ T12/2026): cột method "pu", "do", "assigned", dòng tổng "GHN Bulky Total".
 *   - Total phải bằng Pickup + Dropoff từng ngày (lệch > 1 thì bỏ sheet đó và
 *     ghi cảnh báo, không nạp số sai).
 *   - Bulky: block weight đọc từ tên sheet, không có thì từ tên file; không có
 *     ở cả hai thì coi là FC TỔNG của Bulky (band = total, kiểu file từ T12/2026).
 *   - Trùng tháng × kênh × block: lấy bản NHIỀU NGÀY NHẤT, hoà thì bản sửa sau cùng.
 *
 * Phần "hàm bóc" là JavaScript thuần để Node kiểm được với file trên máy.
 */

var CFG_FC = {
  rootId: "1qnBPRfNTYNEoKv3Wu7J7gOmTUxP_JfB6",
  out: "fc_daily",
  headRows: 20,
};

var FC_HEADER = ["date", "scope", "band", "kind", "value", "source"];
var FC_TOTAL_LABELS = ["total", "hẹn lấy", "orderdate"];

/** Ô nhãn (đã trim + lowercase) có phải dòng `kind` không — chịu cả hai kiểu file. */
function fcLabelIs_(t, kind) {
  if (kind === "total") {
    for (var i = 0; i < FC_TOTAL_LABELS.length; i++) if (t.indexOf(FC_TOTAL_LABELS[i]) === 0) return true;
    return / total$/.test(t); // "GHN Bulky Total"
  }
  if (kind === "pickup") return t.indexOf("pickup") === 0 || t === "pu";
  if (kind === "dropoff") return t.indexOf("dropoff") === 0 || t === "do";
  if (kind === "assigned") return t.indexOf("assigned") === 0;
  return false;
}

/* ======================================================================= */
/* Hàm bóc — JavaScript thuần                                               */
/* ======================================================================= */

/** Kênh suy từ đường dẫn (tên folder + tên file). */
function fcScopeOf(path) {
  var t = String(path).toLowerCase();
  if (t.indexOf("bulky") >= 0) return "SPB";
  if (t.indexOf("express") >= 0 || t.indexOf("exp_") >= 0 || t.indexOf("exp ") >= 0) return "SPE";
  return null;
}

/** Block weight của Bulky; Express không tách block. */
function fcBandOf(scope, sheetName, fileName) {
  if (scope === "SPE") return "total";
  var texts = [sheetName, fileName];
  for (var i = 0; i < texts.length; i++) {
    var t = String(texts[i]).toLowerCase().replace(/ /g, "");
    if (t.indexOf("10-15") >= 0) return "<15kg";
    if (t.indexOf("15kg+") >= 0 || t.indexOf("15kgs+") >= 0 || t.indexOf(">15kg") >= 0 || t.indexOf("15kg_") >= 0) return ">=15kg";
  }
  return "total";
}

function fcIsDate(v) {
  return v instanceof Date || /^\d{4}-\d{2}-\d{2}$/.test(String(v == null ? "" : v));
}

function fcNum(v) {
  return typeof v === "number" && isFinite(v) ? v : null;
}

/**
 * Bóc một sheet. `rows` là ma trận ô, ô ngày đã quy về "YYYY-MM-DD" hoặc Date.
 * Trả null nếu sheet không có dữ liệu ngày; ném lỗi nếu Total ≠ Pickup + Dropoff.
 * Kết quả: { od: {date: v}, asg: {date: v} }.
 */
function fcParseSheet(rows) {
  rows = rows.slice(0, CFG_FC.headRows);
  var cols = null, dates = null;
  for (var r = 0; r < rows.length && !cols; r++) {
    var c = [], d = [];
    for (var i = 0; i < rows[r].length; i++) {
      if (fcIsDate(rows[r][i])) { c.push(i); d.push(rows[r][i] instanceof Date ? isoDateFc_(rows[r][i]) : String(rows[r][i])); }
    }
    if (c.length > 5) { cols = c; dates = d; }
  }
  if (!cols) return null;
  function labelled(kind) {
    for (var r = 0; r < rows.length; r++) {
      for (var k = 0; k < Math.min(4, rows[r].length); k++) {
        var cell = rows[r][k];
        if (typeof cell !== "string") continue;
        if (fcLabelIs_(cell.trim().toLowerCase(), kind)) return cols.map(function (i) { return rows[r][i]; });
      }
    }
    return null;
  }
  var total = labelled("total");
  if (!total) return null;
  var pickup = labelled("pickup"), dropoff = labelled("dropoff"), assigned = labelled("assigned");
  var od = {}, asg = {};
  for (var j = 0; j < dates.length; j++) {
    var v = fcNum(total[j]);
    if (v == null) continue;
    if (pickup && dropoff) {
      var p = fcNum(pickup[j]), q = fcNum(dropoff[j]);
      if (p != null && q != null && Math.abs(v - (p + q)) > 1) {
        throw new Error("ngày " + dates[j] + ": Total " + Math.round(v) + " ≠ Pickup+Dropoff " + Math.round(p + q));
      }
    }
    od[dates[j]] = Math.round(v);
    var a = assigned ? fcNum(assigned[j]) : null;
    if (a != null) asg[dates[j]] = Math.round(a);
  }
  return { od: od, asg: asg };
}

function isoDateFc_(d) {
  var y = d.getFullYear(), m = d.getMonth() + 1, x = d.getDate();
  return y + "-" + (m < 10 ? "0" : "") + m + "-" + (x < 10 ? "0" : "") + x;
}

/**
 * Gộp các sheet đã bóc thành bảng fc_daily.
 * `parts`: [{ scope, band, file, mtime (số), od, asg }]. Trả { rows, warnings }.
 */
function fcBuildTable(parts) {
  var best = {};
  parts.forEach(function (p) {
    var byMonth = {};
    Object.keys(p.od).forEach(function (d) { (byMonth[d.slice(0, 7)] = byMonth[d.slice(0, 7)] || []).push(d); });
    Object.keys(byMonth).forEach(function (m) {
      var key = m + "|" + p.scope + "|" + p.band;
      var days = byMonth[m];
      var cur = best[key];
      if (!cur || days.length > cur.days.length || (days.length === cur.days.length && p.mtime > cur.mtime)) {
        best[key] = { days: days, part: p, mtime: p.mtime };
      }
    });
  });
  var out = [FC_HEADER];
  Object.keys(best).sort().forEach(function (key) {
    var b = best[key], p = b.part;
    b.days.sort().forEach(function (d) {
      out.push([d, p.scope, p.band, "orderdate", p.od[d], p.file]);
      if (p.asg[d] != null) out.push([d, p.scope, p.band, "assigned", p.asg[d], p.file]);
    });
  });
  return out;
}

/* ======================================================================= */
/* Phần chạy trong Apps Script (cần bật dịch vụ nâng cao "Drive API")       */
/* ======================================================================= */

/** Mọi file Sheet/xlsx trong một folder (đệ quy), kèm đường dẫn. Dùng chung cho FC và AOP. */
function listFolderFiles_(rootId) {
  var out = [];
  (function walk(folder, path) {
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      var mt = f.getMimeType();
      if (mt === MimeType.MICROSOFT_EXCEL || mt === MimeType.GOOGLE_SHEETS) {
        out.push({ file: f, path: path + "/" + f.getName(), mtime: f.getLastUpdated().getTime() });
      }
    }
    var subs = folder.getFolders();
    while (subs.hasNext()) { var s = subs.next(); walk(s, path + "/" + s.getName()); }
  })(DriveApp.getFolderById(rootId), "");
  return out;
}

/**
 * Mở file dưới dạng Google Sheet; xlsx thì chuyển tạm một bản rồi xoá sau.
 * Chuyển nhiều file liền nhau dễ dính "User rate limit exceeded" của Drive API,
 * nên mỗi lần chuyển nghỉ một nhịp và gặp giới hạn thì chờ lâu dần rồi thử lại.
 */
function openAsSheet_(file) {
  if (file.getMimeType() === MimeType.GOOGLE_SHEETS) return { ss: SpreadsheetApp.openById(file.getId()), tmp: null };
  var wait = 2000;
  for (var attempt = 1; ; attempt++) {
    try {
      Utilities.sleep(800);
      var tmp = Drive.Files.create({ name: "tmp-fc-" + file.getName(), mimeType: MimeType.GOOGLE_SHEETS }, file.getBlob());
      return { ss: SpreadsheetApp.openById(tmp.id), tmp: tmp.id };
    } catch (e) {
      var limited = /rate limit|quota|429|403/i.test(String(e && e.message));
      if (!limited || attempt >= 6) throw e;
      Utilities.sleep(wait);
      wait *= 2;
    }
  }
}

/**
 * Bóc lại FC khi folder có thay đổi (thêm / sửa / xoá file). `force` = true
 * thì bóc lại dù không đổi. Gọi từ runDaily, hoặc chạy tay.
 */
function runFc(force) {
  var props = PropertiesService.getScriptProperties();
  var files = listFolderFiles_(CFG_FC.rootId);
  var stamp = files.map(function (f) { return f.path + "@" + f.mtime; }).sort().join("|");
  var dest = SpreadsheetApp.openById(CFG.out.fc);
  if (!force && props.getProperty("fc_stamp") === stamp && dest.getSheetByName(CFG_FC.out)) return "unchanged";

  var parts = [], warnings = [];
  files.forEach(function (f) {
    var scope = fcScopeOf(f.path);
    if (!scope) { warnings.push(f.path + ": không đoán được kênh từ tên folder/file"); return; }
    var opened = openAsSheet_(f.file);
    try {
      var tz = opened.ss.getSpreadsheetTimeZone();
      opened.ss.getSheets().forEach(function (sh) {
        var n = Math.min(CFG_FC.headRows, sh.getLastRow());
        if (n < 2 || sh.getLastColumn() < 6) return;
        var rows = sh.getRange(1, 1, n, sh.getLastColumn()).getValues().map(function (r) {
          return r.map(function (c) { return c instanceof Date ? Utilities.formatDate(c, tz, "yyyy-MM-dd") : c; });
        });
        try {
          var got = fcParseSheet(rows);
          if (!got) return; // sheet không phải bảng FC theo ngày (hướng dẫn, ghi chú…)
          var band = fcBandOf(scope, sh.getName(), f.file.getName());
          if (!band) { warnings.push(f.path + " / " + sh.getName() + ": không đoán được block weight (đặt tên sheet/file có 10-15kg hoặc 15kg+)"); return; }
          parts.push({ scope: scope, band: band, file: f.file.getName(), mtime: f.mtime, od: got.od, asg: got.asg });
        } catch (e) {
          warnings.push(f.path + " / " + sh.getName() + ": " + e.message + " — bỏ sheet này");
        }
      });
    } finally {
      if (opened.tmp) DriveApp.getFileById(opened.tmp).setTrashed(true);
    }
  });

  var table = fcBuildTable(parts);
  writeTab_(dest, CFG_FC.out, table);
  var meta = dest.getSheetByName(CFG_FC.out + "_meta") || dest.insertSheet(CFG_FC.out + "_meta");
  meta.clearContents();
  var metaRows = [["key", "value"], ["refreshed_at", Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyy-MM-dd HH:mm")], ["files", files.length], ["rows", table.length - 1]];
  warnings.forEach(function (w) { metaRows.push(["warning", w]); });
  meta.getRange(1, 1, metaRows.length, 2).setValues(metaRows);
  props.setProperty("fc_stamp", stamp);
  return (table.length - 1) + " dòng, " + warnings.length + " cảnh báo";
}

if (typeof module !== "undefined") {
  module.exports = { CFG_FC: CFG_FC, fcScopeOf: fcScopeOf, fcBandOf: fcBandOf, fcParseSheet: fcParseSheet, fcBuildTable: fcBuildTable };
}
