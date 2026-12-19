/**
 * KA Control Tower — gộp dữ liệu nguồn thành bảng nhỏ cho web đọc.
 *
 * LUỒNG (từ 06/12/2026): mỗi nguồn BI ghi ra MỘT sheet riêng do kasghn2026@gmail.com
 * sở hữu (folder "KA SPE Control Tower V2"), web đọc các sheet đó qua service
 * account. File BI gốc không đổi gì. Muốn bàn giao nguồn nào thì đổi chủ đúng
 * sheet đó — không còn sheet dest gom chung.
 *
 * CHẠY Ở ĐÂU: project Apps Script "KA Control Tower V2", chạy dưới một tài khoản
 * @ghn.vn đọc được 4 file BI + folder FC/AOP và có quyền SỬA các sheet Tower (hiện
 * là quyenpt1@ghn.vn). Gmail kasghn không chạy được: GHN chặn share file BI ra
 * Gmail ngoài.
 *
 * VÌ SAO PHẢI GỘP: mỗi file nguồn ~400 nghìn dòng theo tuần × tỉnh lấy × tỉnh
 * giao × lane × khối lượng × đội. Web chỉ cần tổng theo từng chiều, nên gộp
 * xong còn vài chục nghìn dòng, đọc qua Sheets API trong vài giây.
 *
 * CÙNG MỘT LOGIC CHO HAI ĐƯỜNG: phần "hàm gộp" bên dưới là JavaScript thuần,
 * không gọi Apps Script. Script tạo bản chụp trong repo (scripts/gen-snapshot-v2.mjs)
 * nạp chính file này để gộp số, nên bản chụp và bản chạy hằng ngày không thể
 * hiểu cột khác nhau. Sửa logic thì sửa ở đây.
 *
 * CÀI ĐẶT: xem docs/cai-dat-apps-script.md.
 */

var CFG = {
  sources: {
    created: { id: "1bXLf3j8r8w1sOl2L62bFLXNgzGu3rIKgSWdT8ye2hmU", tab: "vol_created_wk", metric: "vol_created" },
    orderdate: { id: "1e7JdAEImTw20Xyf50bJCWafJl3zrkC3MQX0BnawzQao", tab: "vol_orderdate_wk", metric: "vol_orderdate" },
    gtc: { id: "187mGoV_sfL0d4a-G8Xz6vfNxH-QO6W0C0Z3dZlfFCMM", tab: "vol_gtc_wk", metric: "vol_gtc" },
  },
  cp: { id: "1WI5CrcFrTgDR4FNS8Un9RR-oHEvkdJWCj8OUTc2BFtk", vol: "CP_VOL", opr: "CP_OPR", odr: "CP_ODR" },
  ticket: { id: "1DQrv-y99n3FH8Dof0jMcppRWdNPaaTNuKgK-GfJ04Hg", tab: "ticket_daily" },
  // Các sheet đích, mỗi nguồn một sheet (chủ kasghn2026@gmail.com). Đổi sheet thì
  // sửa ở đây VÀ lib/towerSheets.ts phía web; sheet mới phải share quyền sửa cho
  // tài khoản chạy script và quyền xem cho service account của web.
  out: {
    created: "1Y_zbqTZ5xHSNaIkSOUHUON_Nt5BUQyYHjHw72ZNDdKo",
    orderdate: "126nx-okiBBpKTWHbyqVJOkle9Z8hHDfvUlnBgKIVOqI",
    gtc: "1Pto5_gWcLdhEdGeye4KHDtiCsygckk_JwcqDb-1TjEI",
    cp: "1dTUdBrcO9srX-CB1CE0rqGY1q2BHsBypZC-Txv0n4qQ",
    fc: "15SfyGVvA8oiO97sJXRYgb2TE7WglEy5MdG1YDk_1l5A",
    aop: "1MlRUxvO1-WHxI-fRMy_yeIXm5nZwXK1mwxwN3dEkUOc",
    // Page Khiếu nại (Ticket.gs).
    ticket: "1Q8dGx6C_URnz-biK0UMiygP4P4BskP93wcQXSgXqS7o",
  },
  tabs: { vol: "agg_vol_wk", cp: "agg_cp", meta: "agg_meta" },
  chunkRows: 50000,
};

/* ======================================================================= */
/* Hàm gộp — JavaScript thuần, dùng chung cho Apps Script và Node           */
/* ======================================================================= */

var VOL_HEADER = ["week", "clientid", "source", "dim", "value", "vol", "tan", "tan_rdc"];
var CP_HEADER = ["period", "type", "day", "clientid", "metric", "dim", "value", "n", "ok"];

/** Chỉ số cột theo tên; thiếu cột bắt buộc thì dừng hẳn thay vì ra số 0. */
function colIndex(header, names) {
  var idx = {};
  var norm = header.map(function (h) { return String(h == null ? "" : h).trim().toLowerCase(); });
  names.forEach(function (n) {
    var i = norm.indexOf(n.toLowerCase());
    if (i < 0) throw new Error("Thiếu cột \"" + n + "\"");
    idx[n] = i;
  });
  return idx;
}

function num(v) {
  if (typeof v === "number") return v;
  var n = Number(String(v == null ? "" : v).replace(/,/g, ""));
  return isFinite(n) ? n : 0;
}

function txt(v) { return String(v == null ? "" : v).trim(); }

/** Ngày dạng YYYY-MM-DD, chịu được cả Date của Apps Script lẫn chuỗi. */
function isoDate(v) {
  if (v instanceof Date) {
    var y = v.getFullYear(), m = v.getMonth() + 1, d = v.getDate();
    return y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
  }
  return txt(v).slice(0, 10);
}

/**
 * Bản đồ tỉnh → vùng, suy từ chính dữ liệu: cột region_giao_new là vùng của
 * tỉnh giao. Dùng lại cho tỉnh lấy, để hai phía cùng một định nghĩa vùng.
 */
function regionMapFrom(rows) {
  var h = colIndex(rows[0], ["toprovince_new", "region_giao_new"]);
  var map = {};
  for (var i = 1; i < rows.length; i++) {
    var p = txt(rows[i][h.toprovince_new]), r = txt(rows[i][h.region_giao_new]);
    if (p && r && !map[p]) map[p] = r;
  }
  return map;
}

/**
 * Gộp một file sản lượng tuần. Mỗi dòng nguồn được cộng vào đúng một ô của
 * từng chiều; các chiều độc lập nên cộng mọi giá trị của một chiều luôn ra
 * đúng tổng (ALL). Kết quả cộng dồn vào `acc` để gộp nhiều file một lần.
 */
function aggregateVol(rows, source, regionMap, acc) {
  var h = colIndex(rows[0], ["timeview", "clientid", "region_giao_new", "fromprovince_new", "lane_new",
    "weight_range", "pick_wh_type", "deli_wh_type", "weight_tan", "weight_rdc_tan"]);
  var volName = CFG.sources[source].metric;
  var hv = colIndex(rows[0], [volName])[volName];
  for (var i = 1; i < rows.length; i++) {
    var r = rows[i];
    var week = isoDate(r[h.timeview]);
    if (!week) continue;
    var cid = txt(r[h.clientid]);
    var vol = num(r[hv]), tan = num(r[h.weight_tan]), rdc = num(r[h.weight_rdc_tan]);
    var pickReg = regionMap[txt(r[h.fromprovince_new])] || "?";
    var pickWh = txt(r[h.pick_wh_type]) || "?";
    var dims = [
      ["ALL", "ALL"],
      ["WEIGHT", txt(r[h.weight_range])],
      ["LANE", txt(r[h.lane_new])],
      ["PICK_REGION", pickReg],
      ["DELI_REGION", txt(r[h.region_giao_new]) || "?"],
      ["PICK_WH", pickWh],
      ["DELI_WH", txt(r[h.deli_wh_type]) || "?"],
      ["PICK_WH_REGION", pickWh + "|" + pickReg],
    ];
    for (var j = 0; j < dims.length; j++) {
      var k = week + "\u0001" + cid + "\u0001" + source + "\u0001" + dims[j][0] + "\u0001" + dims[j][1];
      var a = acc[k] || (acc[k] = [0, 0, 0]);
      a[0] += vol; a[1] += tan; a[2] += rdc;
    }
  }
  return acc;
}

function volRows(acc) {
  var out = [VOL_HEADER];
  Object.keys(acc).sort().forEach(function (k) {
    var p = k.split("\u0001"), a = acc[k];
    out.push([p[0], p[1], p[2], p[3], p[4], Math.round(a[0]), round3(a[1]), round3(a[2])]);
  });
  return out;
}

function round3(x) { return Math.round(x * 1000) / 1000; }

/**
 * Gộp ba tab campaign (CP_VOL, CP_OPR, CP_ODR). Giữ n (số đơn trong mẫu) và
 * ok (số đơn đúng hạn) để web tự chia sau khi cộng, không lấy trung bình tỷ lệ.
 * Ngày nền "D0 (avg 7d)" là số bình quân một ngày nên có phần lẻ — giữ nguyên.
 *
 * Chiều PROVINCE: tỉnh lấy với vol_created / opr, tỉnh giao với odr. Chiều OD
 * ("tỉnh lấy|tỉnh giao") chỉ giữ ngày D của kỳ campaign, cho bản đồ "hàng đi đâu".
 * Chiều WEIGHT tự có khi BI thêm cột weight_range vào tab, chưa có thì bỏ qua.
 */
function aggregateCp(tabs, regionMap) {
  var acc = {};
  function add(period, type, day, cid, metric, dim, value, n, ok) {
    var k = [period, type, day, cid, metric, dim, value].join("\u0001");
    var a = acc[k] || (acc[k] = [0, 0]);
    a[0] += n; a[1] += ok;
  }
  function each(rows, metric, nCol, okCol, provCol, side) {
    var need = ["period_label", "type", "day_offset", "clientid", provCol, "seller_type", side === "deli" ? "deli_wh_type" : "pick_wh_type", nCol];
    if (okCol) need.push(okCol);
    var h = colIndex(rows[0], need);
    var whCol = side === "deli" ? "deli_wh_type" : "pick_wh_type";
    // Cột năm KHÔNG bắt buộc. Có thì nhãn kỳ thành "CP 11.11/2027" để các kỳ
    // cùng tên của hai năm không cộng dồn vào nhau (cần cho YoY campaign).
    var yearCol = rows[0].indexOf("year");
    var weightCol = rows[0].indexOf("weight_range");
    var fromCol = side === "deli" ? rows[0].indexOf("fromprovince_new") : -1;
    for (var i = 1; i < rows.length; i++) {
      var r = rows[i];
      var period = txt(r[h.period_label]);
      if (!period) continue;
      if (yearCol >= 0 && txt(r[yearCol])) period += "/" + txt(r[yearCol]).slice(0, 4);
      var type = txt(r[h.type]), day = txt(r[h.day_offset]), cid = txt(r[h.clientid]);
      var n = num(r[h[nCol]]), ok = okCol ? num(r[h[okCol]]) : 0;
      var prov = txt(r[h[provCol]]);
      var reg = regionMap[prov] || "?";
      var dims = [["ALL", "ALL"], ["REGION", reg], ["SELLER", txt(r[h.seller_type]) || "?"], ["WH", txt(r[h[whCol]]) || "?"], ["PROVINCE", prov || "?"]];
      if (weightCol >= 0) dims.push(["WEIGHT", txt(r[weightCol]) || "?"]);
      if (fromCol >= 0 && type !== "baseline" && day === "D0") dims.push(["OD", (txt(r[fromCol]) || "?") + "|" + (prov || "?")]);
      for (var j = 0; j < dims.length; j++) add(period, type, day, cid, metric, dims[j][0], dims[j][1], n, ok);
    }
  }
  each(tabs.vol, "vol_created", "vol_created", null, "fromprovince_new", "pick");
  each(tabs.opr, "opr", "total_orders_in_sample", "ontime_opr_count", "fromprovince_new", "pick");
  each(tabs.odr, "odr", "total_orders_in_sample", "ontime_deli_odr_count", "toprovince_new", "deli");
  var out = [CP_HEADER];
  Object.keys(acc).sort().forEach(function (k) {
    var p = k.split("\u0001"), a = acc[k];
    out.push([p[0], p[1], p[2], p[3], p[4], p[5], p[6], Math.round(a[0] * 100) / 100, Math.round(a[1] * 100) / 100]);
  });
  return out;
}

/** Tuần mới nhất có dữ liệu của mỗi nguồn — web dùng để ghi "số chốt tới". */
function latestWeeks(acc) {
  var last = {};
  Object.keys(acc).forEach(function (k) {
    var p = k.split("\u0001");
    if (!last[p[2]] || p[0] > last[p[2]]) last[p[2]] = p[0];
  });
  return last;
}

/* ======================================================================= */
/* Phần chạy trong Apps Script                                              */
/* ======================================================================= */

/** Đọc cả tab theo từng khúc để không vượt giới hạn bộ nhớ một lần gọi. */
function readTab_(id, tab) {
  var sh = SpreadsheetApp.openById(id).getSheetByName(tab);
  if (!sh) throw new Error("Không thấy tab " + tab + " trong file " + id);
  var last = sh.getLastRow(), cols = sh.getLastColumn(), rows = [];
  for (var start = 1; start <= last; start += CFG.chunkRows) {
    var n = Math.min(CFG.chunkRows, last - start + 1);
    rows = rows.concat(sh.getRange(start, 1, n, cols).getValues());
  }
  return rows;
}

function writeTab_(ss, name, rows) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  for (var start = 0; start < rows.length; start += CFG.chunkRows) {
    var part = rows.slice(start, start + CFG.chunkRows);
    sh.getRange(start + 1, 1, part.length, part[0].length).setValues(part);
  }
}

function stamp_(d) { return Utilities.formatDate(d, "Asia/Ho_Chi_Minh", "yyyy-MM-dd HH:mm"); }

/** Ngày chốt của một file BI: file chạy mỗi sáng cho số tới HÔM TRƯỚC. */
function throughOf_(fileId) {
  return Utilities.formatDate(new Date(DriveApp.getFileById(fileId).getLastUpdated().getTime() - 864e5), "Asia/Ho_Chi_Minh", "yyyy-MM-dd");
}

/** Ghi một nguồn sản lượng vào sheet riêng của nó: tab agg_vol_wk + agg_meta. */
function writeVol_(source, raw, regionMap) {
  var t0 = new Date();
  var acc = aggregateVol(raw, source, regionMap, {});
  var rows = volRows(acc);
  var ss = SpreadsheetApp.openById(CFG.out[source]);
  writeTab_(ss, CFG.tabs.vol, rows);
  writeTab_(ss, CFG.tabs.meta, [
    ["key", "value"],
    ["refreshed_at", stamp_(new Date())],
    ["source_file", CFG.sources[source].id],
    ["last_week", latestWeeks(acc)[source] || ""],
    ["data_through", throughOf_(CFG.sources[source].id)],
    ["rows", rows.length - 1],
    ["seconds", Math.round((new Date() - t0) / 1000)],
  ]);
}

/**
 * Chạy hằng ngày bằng trigger (xem docs/cai-dat-apps-script.md).
 * Mỗi nguồn chạy riêng: một file BI lỗi thì các sheet khác vẫn có số mới; lỗi
 * được gom lại và ném ra cuối cùng để trigger báo đỏ.
 */
function runDaily() {
  var errors = [];
  function step(name, fn) {
    try { fn(); } catch (e) { errors.push(name + ": " + e.message); console.error(name + " lỗi: " + e.message); }
  }
  // FC / AOP: chỉ bóc lại khi folder có thay đổi.
  step("FC", function () { runFc(false); });
  step("AOP", function () { runAop(false); });
  // Khiếu nại (Ticket.gs): không cần bản đồ vùng nên chạy trước các file vol.
  if (CFG.out.ticket) step("Ticket", function () { runTicket(); });

  // Bản đồ tỉnh → vùng suy từ file GTTC, dùng chung cho mọi nguồn.
  var regionMap = null;
  step("vol gtc", function () {
    var raw = readTab_(CFG.sources.gtc.id, CFG.sources.gtc.tab);
    regionMap = regionMapFrom(raw);
    writeVol_("gtc", raw, regionMap);
  });
  if (!regionMap) throw new Error("Không đọc được file GTTC nên không có bản đồ vùng — dừng. " + errors.join(" | "));
  ["created", "orderdate"].forEach(function (s) {
    step("vol " + s, function () { writeVol_(s, readTab_(CFG.sources[s].id, CFG.sources[s].tab), regionMap); });
  });
  step("CP", function () {
    var t0 = new Date();
    var cp = aggregateCp({
      vol: readTab_(CFG.cp.id, CFG.cp.vol),
      opr: readTab_(CFG.cp.id, CFG.cp.opr),
      odr: readTab_(CFG.cp.id, CFG.cp.odr),
    }, regionMap);
    var ss = SpreadsheetApp.openById(CFG.out.cp);
    writeTab_(ss, CFG.tabs.cp, cp);
    writeTab_(ss, CFG.tabs.meta, [
      ["key", "value"],
      ["refreshed_at", stamp_(new Date())],
      ["source_file", CFG.cp.id],
      ["data_through", throughOf_(CFG.cp.id)],
      ["rows", cp.length - 1],
      ["seconds", Math.round((new Date() - t0) / 1000)],
    ]);
  });
  if (errors.length) throw new Error(errors.join(" | "));
}

/** Tạo trigger chạy mỗi sáng 8–9 giờ. Chạy tay một lần khi cài. */
function installTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "runDaily") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("runDaily").timeBased().everyDays(1).atHour(8).inTimezone("Asia/Ho_Chi_Minh").create();
}

if (typeof module !== "undefined") {
  module.exports = { CFG: CFG, regionMapFrom: regionMapFrom, aggregateVol: aggregateVol, volRows: volRows, aggregateCp: aggregateCp, latestWeeks: latestWeeks };
}
