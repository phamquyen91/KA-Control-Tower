# Cài Apps Script gộp dữ liệu BI cho Control Tower

Page **Tình hình kinh doanh** và **Campaign Shopee** đọc số đã gộp từ thư mục BI
"KAS tower control" (3 file sản lượng tuần + file "CP OPR ODR"), folder FC và
folder AOP. File BI gốc nằm trong Workspace GHN, không share được cho service
account của web, nên luồng là:

```
File BI gốc (không đổi gì)  ──Apps Script, quyenpt1@ghn.vn, 8h sáng──▶  6 sheet Tower (chủ kasghn2026@gmail.com)  ──service account──▶  web
```

6 sheet Tower nằm trong folder
[KA SPE Control Tower V2](https://drive.google.com/drive/folders/18kKBw8Yj40fZEuMUoVOLcC9YeEG9cZIE),
**mỗi nguồn một sheet** để dễ kiểm soát và bàn giao (đổi chủ đúng sheet đó):

| Sheet | Tab | Nội dung |
|---|---|---|
| … – vol created / vol orderdate / vol gtc | `agg_vol_wk` | tuần × client × chiều (ALL, WEIGHT, LANE, PICK_REGION, DELI_REGION, PICK_WH, DELI_WH, PICK_WH_REGION) — số đơn, tấn |
| … – CP OPR ODR | `agg_cp` | kỳ campaign × CP/ngày thường × D/D+1 × client × chỉ số (vol_created, opr, odr) × chiều (ALL, REGION, SELLER, WH), giữ tử số và mẫu số |
| 4 sheet trên | `agg_meta` | giờ gộp, file BI nguồn, tuần mới nhất, ngày chốt (`data_through`), số dòng |
| … – FC | `fc_daily`, `fc_daily_meta` | FC theo ngày × kênh × block weight × loại (`assigned` = số tạo, `orderdate` = Pickup + Dropoff) |
| … – ticket (page Khiếu nại) | `agg_ticket`, `agg_meta` | `DAY`: số case theo ngày tạo × kênh × queue; `REASON`: theo khối tuần (tách ở ngày 01) × kênh × queue × L2\|L3 |
| … – AOP | `aop_monthly`, `aop_monthly_meta` | AOP theo tháng × kênh (SPB / SPE / SPR) × block weight × loại (`aop` / `revised`) |

Sheet Tower chứa số **đã gộp** (vài nghìn – vài chục nghìn dòng), không phải
bản sao từng dòng của BI: một file vol BI ~470 nghìn dòng × 15 cột ≈ 7 triệu ô,
sao nguyên sẽ chạm giới hạn 10 triệu ô/sheet sau vài tháng và web không đọc kịp.
Tra từng dòng thì mở file BI gốc.

Ngày chốt cả bộ = ngày chốt của nguồn CHẬM nhất. Sheet nào chưa có tab thì web
tự dùng bản chụp trong repo (`lib/snapshot/agg.ts`, FC/AOP trong
`lib/targetData.ts`) và ghi rõ ở chân trang. Sheet **KA control tower dest** cũ
không còn dùng cho hai page này.

File **"Phiếu Inhouse - IH"** không thuộc phạm vi script này.

## 1. Chạy bằng tài khoản nào

Chạy script bằng một tài khoản **@ghn.vn** đọc được cả 4 file BI, folder FC,
folder AOP và có quyền **sửa** 6 sheet Tower. Hiện là **quyenpt1@ghn.vn** (cài
06/12/2026). Trigger hằng ngày chạy dưới tài khoản đã bấm `installTrigger`.

Không dùng tài khoản Gmail sở hữu sheet Tower (kasghn2026@gmail.com): Workspace
GHN chặn share file / folder ra Gmail ngoài, nên tài khoản đó không đọc được
nguồn.

Trình duyệt đăng nhập nhiều tài khoản Google hay mở nhầm tài khoản ("không thể
mở tệp") — dùng cửa sổ ẩn danh chỉ đăng nhập đúng tài khoản trên.

## 2. Dán script

1. Mở project Apps Script **KA Control Tower V2** (hiện gắn với sheet KA control
   tower dest — chỉ là nơi để project, script không ghi gì vào sheet đó) bằng
   tài khoản ở mục 1.
2. Tạo 3 file `Code.gs`, `Fc.gs` và `Aop.gs`,
   dán toàn bộ nội dung 3 file cùng tên trong `scripts/apps-script/`.
3. Mục **Dịch vụ** (Services) → thêm **Drive API** (cần để chuyển tạm file
   .xlsx FC sang Google Sheet khi đọc; bản tạm bị xoá ngay sau khi đọc).
4. Cài đặt dự án → múi giờ **(GMT+07:00) Ho Chi Minh**.
5. Lưu.

## 3. Chạy thử một lần

Chọn hàm `runDaily` → Chạy → cấp quyền khi Google hỏi. Lần đầu mất 2–4 phút.
Xong thì 4 sheet vol / CP có tab `agg_*`; tab `agg_meta` của từng sheet ghi `refreshed_at` và `data_through`.

Nếu báo lỗi "Không thấy tab …" hoặc "Thiếu cột …": file nguồn đã đổi tên tab
hoặc tên cột — sửa `CFG` ở đầu `Code.gs` (và sửa luôn trong repo cho khớp).

Chạy thêm `runFc` một lần để bóc FC ngay (về sau `runDaily` tự gọi, và chỉ bóc
lại khi folder FC có file mới / sửa / xoá). Xem tab `fc_daily_meta`: không có
dòng `warning` là đủ.

Tương tự, chạy `runAop` một lần để bóc AOP ngay rồi xem tab `aop_monthly_meta`.

## Bật nguồn Khiếu nại (Ticket.gs)

Nguồn: file BI "KAS tower control - ticket", tab `ticket_daily`. Khi chưa làm các
bước này, page Khiếu nại dùng bản chụp `lib/snapshot/ticket.ts`.

1. Bằng kasghn2026@gmail.com: tạo một Google Sheet trống trong folder KA SPE
   Control Tower V2, share quyền **sửa** cho quyenpt1@ghn.vn và quyền **xem** cho
   service account của web.
2. Điền ID sheet đó vào `CFG.out.ticket` (`scripts/apps-script/Code.gs`) và
   `TOWER_SHEETS.ticket` (`lib/towerSheets.ts`), deploy web.
3. Trong project KA Control Tower V2: dán lại `Code.gs`, tạo file `Ticket.gs`,
   chạy `runTicket` một lần. Từ đó `runDaily` tự gọi mỗi sáng.

Làm mới bản chụp: tải tab `ticket_daily` về CSV rồi chạy
`node scripts/gen-snapshot-ticket.mjs <ticket.csv> <YYYY-MM-DD>`.

## Thêm FC tháng mới

Thả file SPE gửi vào đúng folder năm, ví dụ `2026/FC Shopee Bulky 2026` hoặc
`2027/FC Shopee Express 2027` (tạo folder năm mới theo cùng cách đặt tên). Quy
ước để script nhận đúng:

- Đường dẫn (tên folder hoặc tên file) có chữ **Bulky** hoặc **Express**.
- Bulky tách block weight: tên sheet hoặc tên file có **10-15kg** / **15kg+**.
- Trong file có các dòng **Assigned**, **Pickup**, **Dropoff**, **Total**
  (hoặc "Hẹn lấy" / "Orderdate") ở 4 cột đầu, hàng ngày nằm trong 20 hàng đầu.
- Trùng tháng thì bản có nhiều ngày nhất thắng, hoà thì bản sửa sau cùng — gửi
  bản cập nhật cứ thả vào, không cần xoá bản cũ.

Sáng hôm sau web có số. Muốn có ngay: chạy tay `runFc`.

## Thêm AOP mới

Thả Google Sheet (hoặc xlsx) AOP vào folder AOP. Quy ước để script nhận đúng:

- **Năm nằm trong tên file** (ví dụ `KA AOP 2028`, `SPE AOP 2026 H2 Revised - FIN`).
  Script cũng đọc năm từ tiêu đề tháng dạng `Jan-27` hoặc tên sheet, nhưng đặt ở
  tên file là chắc nhất; không ra năm thì sheet bị bỏ và ghi cảnh báo.
- Tên file có chữ **Revis** → bản hiệu chỉnh (chỉ vẽ đường phụ trên chart);
  còn lại là AOP chính (mọi ô % AOP, MTD, YTD).
- File nhiều sheet (Base / Best / Max…): sheet nào tên có chữ **Official** thì
  chỉ đọc sheet đó.
- Bảng có hàng tiêu đề tháng `Jan … Dec` (hoặc `Jan-27 …`) và khối **Volume**
  (đơn). Trong khối: nhóm ECOM / FREIGHT (hoặc Ecom / Bulky); SPE = dòng
  **Standard** của Shopee (không có thì dòng SHOPEE), SPR = dòng **Revert (SPR)**,
  SPB = hai dòng **10kg-15kg** và **15kg+** / **15kg++** của Shopee Bulky.
- Trùng tháng × kênh thì file sửa sau cùng thắng.

Muốn có ngay: chạy tay `runAop`.

## 4. Hẹn giờ hằng ngày

Chọn hàm `installTrigger` → Chạy. Script sẽ chạy `runDaily` lúc 8:00 sáng giờ
Việt Nam mỗi ngày. Chạy lại `installTrigger` không tạo trùng.

Nên đặt sau giờ các file BI cập nhật xong. Tab `script_log` của file BI ngày
4/12 và 5/12 đang báo `ABORT … Staging chi co -1 dong` cho `vol_created_wk` —
nhờ team data kiểm tra, vì script gộp chỉ đọc được số mà file BI đã có.

## 5. Web nhận số

Web đọc 6 sheet Tower qua service account sẵn có, cache 1 giờ. Không cần deploy lại.

## Cập nhật bản chụp trong repo (dự phòng)

Khi cần làm mới `lib/snapshot/agg.ts` (ví dụ trước khi deploy lúc script chưa cài):

```bash
node scripts/gen-snapshot-v2.mjs <thư-mục-dump> <YYYY-MM-DD>
```

`<thư-mục-dump>` chứa `created.json`, `orderdate.json`, `gtc.json`, `cp_vol.json`,
`cp_opr.json`, `cp_odr.json` — mỗi file là ma trận ô của tab tương ứng, dòng đầu
là tiêu đề. Script nạp chính `Code.gs` để gộp, nên bản chụp và bản chạy hằng
ngày dùng cùng một logic.
