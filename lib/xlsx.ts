// Ghi file .xlsx tối giản ngay trên trình duyệt: số liệu không rời khỏi máy người
// xem và không cần thêm thư viện. xlsx = file zip chứa vài file XML; ở đây zip
// kiểu "store" (không nén) vì mỗi bảng chỉ vài trăm dòng.

export type XCell = string | number | null | undefined;
/** Cách hiện của cột. "date" / "month" nhận chuỗi YYYY-MM-DD / YYYY-MM, ghi thành ngày thật của Excel. */
export type XType = "text" | "int" | "dec" | "pct" | "date" | "month";
export interface XSheet {
  name: string;
  cols: { label: string; type: XType }[];
  rows: XCell[][];
}

// Thứ tự khớp cellXfs trong STYLES: 0 mặc định, 1 dòng tên cột, rồi từng kiểu cột.
const STYLE: Record<XType, number> = { text: 0, int: 2, dec: 3, pct: 4, date: 5, month: 6 };
const HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n`;
const NS = "http://schemas.openxmlformats.org";

const STYLES = `${HEAD}<styleSheet xmlns="${NS}/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/><numFmt numFmtId="166" formatCode="mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0E4174"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf numFmtId="3" applyNumberFormat="1"/><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="166" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function colName(i: number) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Số ngày kể từ 30/12/1899 — cách Excel lưu ngày. */
const serial = (iso: string) => (Date.parse(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 864e5;

function cellXml(v: XCell, ref: string, type: XType) {
  if (v == null || v === "" || (typeof v === "number" && !isFinite(v))) return "";
  const isDate = type === "date" || type === "month";
  if (typeof v === "number" || isDate) return `<c r="${ref}" s="${STYLE[type]}"><v>${typeof v === "number" ? v : serial(v)}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
}

function sheetXml({ cols, rows }: XSheet) {
  const widths = cols.map(({ label }, j) =>
    Math.min(70, Math.max(11, label.length + 3, ...rows.map((r) => (typeof r[j] === "string" ? (r[j] as string).length + 2 : 0)))),
  );
  const last = `${colName(cols.length - 1)}${rows.length + 1}`;
  return (
    `${HEAD}<worksheet xmlns="${NS}/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${widths.map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>` +
    `<row r="1">${cols.map((c, j) => `<c r="${colName(j)}1" s="1" t="inlineStr"><is><t>${esc(c.label)}</t></is></c>`).join("")}</row>` +
    rows.map((r, i) => `<row r="${i + 2}">${cols.map((c, j) => cellXml(r[j], `${colName(j)}${i + 2}`, c.type)).join("")}</row>`).join("") +
    `</sheetData><autoFilter ref="A1:${last}"/></worksheet>`
  );
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array) {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Các trường chung của header cục bộ và header thư mục trong zip. */
function zipFields(crc: number, size: number, nameLen: number) {
  const b = new DataView(new ArrayBuffer(26));
  b.setUint16(0, 20, true); // phiên bản cần để giải nén
  b.setUint16(2, 0x0800, true); // tên file UTF-8
  b.setUint16(8, 0x21, true); // ngày 01/01/1980
  b.setUint32(10, crc, true);
  b.setUint32(14, size, true);
  b.setUint32(18, size, true);
  b.setUint16(22, nameLen, true);
  return new Uint8Array(b.buffer);
}

function zip(files: [string, string][]) {
  const enc = new TextEncoder();
  const body: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let at = 0;
  for (const [path, text] of files) {
    const name = enc.encode(path),
      data = enc.encode(text);
    const f = zipFields(crc32(data), data.length, name.length);
    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, at, true);
    body.push(new Uint8Array([0x50, 0x4b, 3, 4]), f, name, data);
    dir.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), f, new Uint8Array(tail.buffer), name);
    at += 30 + name.length + data.length;
  }
  const dirSize = dir.reduce((a, x) => a + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, dirSize, true);
  end.setUint32(16, at, true);
  const parts = [...body, ...dir, new Uint8Array(end.buffer)];
  const out = new Uint8Array(at + dirSize + 22);
  let p = 0;
  for (const x of parts) {
    out.set(x, p);
    p += x.length;
  }
  return out;
}

export function buildXlsx(sheets: XSheet[]) {
  const REL = `${NS}/officeDocument/2006/relationships`;
  const CT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zip([
    [
      "[Content_Types].xml",
      `${HEAD}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`).join("")}</Types>`,
    ],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    [
      "xl/workbook.xml",
      `${HEAD}<workbook xmlns="${NS}/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${sheets.map((x, i) => `<sheet name="${esc(x.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    ],
    [
      "xl/_rels/workbook.xml.rels",
      `${HEAD}<Relationships xmlns="${NS}/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    ],
    ["xl/styles.xml", STYLES],
    ...sheets.map((x, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(x)] as [string, string]),
  ]);
}

/** "Đội lấy hàng · HCM" → "Doi-lay-hang-HCM" (tên file không dấu cho mọi máy đều mở được). */
export const fileSlug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export function downloadXlsx(fileName: string, sheets: XSheet[]) {
  const url = URL.createObjectURL(new Blob([buildXlsx(sheets)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
