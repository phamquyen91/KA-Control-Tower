# KA Control Tower — Shopee Account

Control Tower cho team KA Scommerce (Shopee Account), dựng bằng Next.js App Router
theo brand GHN/SCommerce (cam `#FE5F00`, xanh `#0E4174`).

## Chạy local

```bash
npm install
npm run dev
```

Mở http://localhost:3000.

## Trạng thái các tab

| Tab | Trạng thái | Nguồn dữ liệu |
| --- | --- | --- |
| **Tình hình kinh doanh** | **Đã dựng** | `raw tab 1` + FC xlsx + AOP |
| **Sức khoẻ vận hành** | **Nhúng app báo cáo KAS qua iframe** | kas-shopee-performance |
| Khiếu nại | Placeholder | — |
| Đền bù | Placeholder | — |
| **Campaign Shopee** | **Đã dựng** | Sheet `KA control tower dest` · tab `DD` + `DD OPR` |
| Quản trị công việc KA-SPE | Placeholder | — |

Các tab placeholder liệt kê sẵn nội dung dự kiến để triển khai sau.

## Phân quyền

Hai tầng, định nghĩa ở `lib/access.ts`:

| Tầng | Hàm | Chặn theo | Áp dụng cho |
| --- | --- | --- | --- |
| 1 | `canSignIn` | Domain email — chỉ `@ghn.vn` | Toàn bộ app |
| 2 | `canViewBiz` | Danh sách email cụ thể | Tab Tình hình kinh doanh |

Tầng 2 gọi tầng 1 bên trong, nên dù ai đó lỡ thêm email ngoài `@ghn.vn` vào danh
sách tab kinh doanh thì cửa domain vẫn chặn.

So khớp domain là **chính xác**, không phải so hậu tố — `ke.gian@ghn.vn.attacker.com`
và `ke.gian@xghn.vn` đều bị từ chối.

Ghi đè bằng biến môi trường mà không cần sửa code: `SIGNIN_ALLOWED_DOMAINS` và
`BIZ_ALLOWED_EMAILS` (các giá trị cách nhau dấu phẩy).

### Cửa tầng 1 nằm ở đâu

`proxy.ts` ở gốc dự án. **Next.js 16 đã đổi tên `middleware.ts` thành `proxy.ts`**,
hàm export cũng đổi theo — xem
`node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`.

Matcher loại trừ `/api` có chủ đích: để các route API tự trả mã lỗi đúng nghĩa.
Nếu để proxy chặn, `fetch` từ giao diện sẽ nhận HTML trang đăng nhập kèm mã 200
thay vì 401, và chỗ gọi sẽ vỡ khi parse JSON.

Hai trang mở công khai: `/dang-nhap` (chặn thì thành vòng lặp chuyển hướng) và
`/privacy` (Google trỏ link tới đây từ màn hình đồng ý).

### Tầng 2 — tab "Tình hình kinh doanh"

Cơ chế:

1. **Đăng nhập Google** qua Auth.js (`auth.ts`). Callback `signIn` chặn ngay ở
   bước đăng nhập — email ngoài allowlist không tạo được session.
2. **Số liệu không nằm trong bundle client.** `lib/bizData.ts`,
   `lib/targetData.ts`, `lib/bizMetrics.ts` đều đánh dấu `server-only`, build sẽ
   fail nếu có component client lỡ import. Giao diện lấy số qua `GET /api/biz`,
   route đó kiểm tra session **và** allowlist trước khi trả dữ liệu.

Đây là điểm khiến nó là bảo mật thật chứ không phải tấm rèm: nếu dữ liệu vẫn
nằm trong bundle thì màn hình đăng nhập chỉ che mắt, mở DevTools là đọc được.
Proxy chặn được *trang* nhưng **không** chặn file tĩnh `_next/static` — ai có
sẵn URL của chunk vẫn tải được mà không cần đăng nhập.

Vì vậy **cả hai** tab có số liệu đều đi qua route riêng, và các module dữ liệu
đều `server-only`:

| Tab | Route | Cửa |
| --- | --- | --- |
| Tình hình kinh doanh | `/api/biz` | `canViewBiz` (allowlist email) |
| Campaign Shopee | `/api/campaign` | `canSignIn` (domain @ghn.vn) |

Kiểm chứng sau mỗi lần build — cả ba phải ra `0`:

```bash
grep -rl "13887419\|249020\|CP 8.8" .next/static | wc -l
```

Sửa danh sách email ở `lib/allowlist.ts`, hoặc đặt biến `BIZ_ALLOWED_EMAILS`
(các email cách nhau dấu phẩy) để đổi mà không cần sửa code.

### Gỡ lỗi đăng nhập

Google trả `invalid_client` hoặc trang báo `mã lỗi: Configuration` thì xem log
thật, đừng đoán: **Vercel → Logs**, lọc `/api/auth/callback/google`. Auth.js ghi
nguyên nhân gốc vào đó.

Ba biến phải có mặt đủ, thiếu một cái là luồng gãy ở những chỗ khác nhau:

| Biến | Thiếu thì sao |
| --- | --- |
| `AUTH_SECRET` | Không mã hoá được cookie state/PKCE, gãy ở bước callback |
| `AUTH_GOOGLE_ID` | Google chặn ngay màn hình đăng nhập |
| `AUTH_GOOGLE_SECRET` | Qua được màn hình đăng nhập rồi mới gãy ở bước đổi token |

> **Bẫy đã dính một lần:** lọc danh sách biến bằng chữ `SECRET` sẽ ra **cả**
> `AUTH_SECRET` lẫn `AUTH_GOOGLE_SECRET`. Xoá cả cụm thì mất luôn `AUTH_SECRET`,
> mà triệu chứng lại giống hệt lỗi sai client secret. Luôn đọc đủ tên biến.

Ngoài ra: reload trang **không** kiểm chứng được đăng nhập — nó chỉ đọc lại
cookie phiên, không chạm tới client secret. Muốn test thật thì đăng xuất rồi
đăng nhập lại, hoặc dùng cửa sổ ẩn danh.

### Biến môi trường bắt buộc

Xem `.env.example`. Thiếu các biến này thì tab kinh doanh báo lỗi tải, các tab
còn lại vẫn chạy bình thường.

| Biến | Lấy ở đâu |
| --- | --- |
| `AUTH_SECRET` | `npx auth secret` |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google Cloud Console → Credentials → OAuth client (Web application) |

Redirect URI phải khai đủ cả hai:
`http://localhost:3000/api/auth/callback/google` và
`https://ka-control-tower.vercel.app/api/auth/callback/google`.

## Header bảo mật

`next.config.ts` đặt các header tĩnh (`X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy`, `X-Robots-Tag`) và tắt `poweredByHeader`.
HSTS do Vercel tự thêm.

`Content-Security-Policy` nằm ở `proxy.ts` chứ không ở next.config, vì nó cần
nonce sinh mới theo từng request.

Ba dòng trong CSP dễ bị sửa hỏng, đừng đụng nếu chưa hiểu:

| Dòng | Vì sao phải có |
| --- | --- |
| `style-src 'unsafe-inline'` | Giao diện dùng `style={{}}` (chiều rộng thanh tỷ trọng, vị trí tooltip). Nonce **không** áp dụng được cho thuộc tính `style=""`, chỉ cho thẻ `<style>` |
| `form-action ... accounts.google.com` | Form đăng nhập POST về chính mình rồi được chuyển hướng sang Google, trình duyệt kiểm tra cả đích sau chuyển hướng. Thiếu là đăng nhập Google bị chặn |
| `frame-src <KAS_ORIGIN>` | Tab Sức khoẻ vận hành nhúng app báo cáo KAS |

Sửa CSP xong phải mở DevTools kiểm tra Console: vi phạm CSP không làm build fail,
nó chỉ âm thầm chặn ở trình duyệt.

### Vì sao root layout gọi `headers()`

`'strict-dynamic'` **vô hiệu hoá `'self'`** — chỉ script mang đúng nonce mới chạy.
Trang prerender tĩnh có HTML cố định từ lúc build nên không mang được nonce của
request, toàn bộ script bị chặn, React không hydrate. Triệu chứng rất dễ chẩn
đoán nhầm: trang vẫn hiện ra nhưng chết cứng, không gọi được API nào, mà build
thì vẫn xanh.

`app/layout.tsx` đọc `headers()` để buộc mọi route render động. Next 16 đã bỏ
`export const dynamic` khỏi route segment config nên đọc API động là cách còn
lại. App vốn nằm sau đăng nhập nên prerender tĩnh cũng không lợi gì.

Kiểm chứng sau khi đụng vào CSP hoặc cách render — nonce ở header phải khớp
nonce trong HTML, và build phải cho ra `ƒ` chứ không phải `○`:

```bash
npm run build 2>&1 | grep -E "^[┌├└]"
```

## Dữ liệu từ Google Sheet — đọc trực tiếp, có bản chụp dự phòng

Tab Tình hình kinh doanh và Campaign đọc sheet [`KA control tower dest`](https://docs.google.com/spreadsheets/d/1dK61YVEnTxhnD8Kc1dIkhVmhVxcablJCJrlUwomjpMg/edit)
(tab `vol`, `DD`, `DD OPR`) qua **Sheets API bằng service account**, làm mới mỗi
giờ. Sheet này do `kasghn2026@gmail.com` sở hữu, nhận dữ liệu từ sheet gốc
trong Workspace GHN — đặt ngoài Workspace vì chính sách GHN cấm share cho
service account (domain `*.iam.gserviceaccount.com` không nằm trong allowlist). Không có `GOOGLE_SA_KEY` thì rơi về **bản chụp** trong `lib/snapshot/*`.
Giao diện luôn ghi rõ đang xem live hay bản chụp, chốt tới ngày nào.

```
lib/sheetSource.ts   đọc sheet (JWT service account → Sheets API), cache 1h, fallback
lib/sheetParse.ts    bóc dòng thô → cấu trúc app. MỘT đường code cho cả live lẫn chụp
lib/snapshot/*.ts    bản chụp, sinh bằng scripts/gen-snapshot.ts — KHÔNG sửa tay
lib/targetData.ts    FC (sinh bằng scripts/gen-fc.py — KHÔNG sửa tay) và AOP
lib/bizData.ts       dataset tab Tình hình kinh doanh
lib/campaignData.ts  dataset tab Campaign (+ độ chín của kỳ)
```

Sheet **không** publish to web: publish là công khai, ai có link đọc được toàn bộ
sản lượng Shopee. Service account đọc bằng quyền riêng, số chỉ ra khỏi server
qua `/api/*` đã kiểm tra đăng nhập.

### Bật đọc trực tiếp

1. Google Cloud Console → *IAM & Admin › Service Accounts* → Create → *Keys › Add
   key (JSON)*. Không cần cấp role nào.
2. Share sheet cho email của service account (`…@…iam.gserviceaccount.com`),
   quyền **Viewer**.
3. Vercel → Environment Variables → `GOOGLE_SA_KEY` = nội dung file JSON. Dán
   bản base64 an toàn hơn (`private_key` có xuống dòng, dán thẳng vào Vercel hay
   hỏng): `base64 -i key.json | tr -d '\n'`. Redeploy.

Lỗi hay gặp: `Sheets API 403` = chưa share sheet cho email service account.
Khi live lỗi, app **không trắng trang** — rơi về bản chụp và hiện cảnh báo vàng
kèm lý do, để người xem biết số đang cũ.

### Cập nhật bản chụp

Bản chụp chỉ là lưới an toàn; nếu live đã chạy thì không cần đụng. Khi cần:

```bash
# 1. Tải sheet về xlsx, dump 3 tab ra JSON { vol, dd, opr } (ma trận ô, dòng đầu là tiêu đề)
# 2. Sinh lại, ngày = ngày lấy dữ liệu
npx tsx --conditions=react-server scripts/gen-snapshot.ts workbook.json 2026-09-11
```

Bản chụp đi qua đúng `sheetParse.ts` như đường live nên không thể lệch cách hiểu
cột. Tab `DD` (~20k dòng) được gom trước khi ghi; `vol` và `DD OPR` giữ thô.

### Ngày chốt dữ liệu suy từ ngày đọc, có kẹp trần

Sheet chạy tự động mỗi sáng, nạp số của **ngày hôm trước**. Nên `dataThrough`
= ngày đọc − 1 (giờ Việt Nam), không khai tay.

Nhưng chỉ vậy chưa đủ: nguồn đã từng **vẫn chạy mỗi sáng mà không sinh dữ
liệu cho tháng hiện tại** (13/11 mà tab `vol` vẫn dừng ở tháng 10). Vì vậy
`dataThrough` còn bị kẹp xuống ngày cuối của tháng cuối cùng THẬT SỰ có dữ
liệu. Không kẹp thì app khai "chốt tới hôm qua" trong khi số dừng từ hai tuần
trước — và vì ngày chốt còn là mốc cắt FC luỹ kế lẫn cắt AOP của tháng đang
chạy, khai khống sẽ kéo theo cả hai tỷ lệ sai.

Bản chụp áp cùng quy tắc, tính từ ngày sinh bản chụp.

### Cấu trúc sheet mà parser tin vào

Cột tra **theo tên**, không theo vị trí — sheet đã từng bỏ hẳn `delivery_team`
khỏi `vol` mà không báo. Thiếu cột bắt buộc thì ném lỗi (→ rơi về bản chụp) chứ
không lặng lẽ ra 0.

| Tab | Cột bắt buộc | Ghi chú |
| --- | --- | --- |
| `vol` | `timeview clientname lane weight_range vol_created vol_gtc` | `delivery_team` tuỳ chọn — không có thì bảng đội giao báo thiếu nguồn |
| `DD` | `period_label type day_offset clientname fromprovince_new toprovince_new delivery_team total_orders_in_sample ontime_deli_odr_count` | `day_offset` baseline dạng `D0 (avg 7d)` = trung bình ngày → mới có cột "gấp ngày thường" |
| `DD OPR` | như `DD` nhưng không có `toprovince_new`, đếm đúng hạn bằng `ontime_opr_count` | Nguồn khác tab `DD`, không trộn |

#### Hai loại sản lượng — đừng lẫn

Hai tab đều có cột tên `total_orders_in_sample` nhưng đếm hai đại lượng khác
nhau. Tổng của chúng KHÔNG bằng nhau, và đó là đúng.

| Đại lượng | Tab | Vị trí cột hiện tại | Dùng ở đâu |
| --- | --- | --- | --- |
| Sản lượng **hẹn lấy** | `DD OPR` | cột **H** | Biểu đồ sản lượng ngày D/D+1, bảng thống kê kỳ, bảng đội giao, bảng top tỉnh sản lượng lấy, và **mọi so sánh với FC** |
| Sản lượng **hẹn giao** | `DD` | cột **I** | Bảng top tỉnh sản lượng giao |

FC của Shopee là dự báo đơn **lấy**, nên chỉ sản lượng hẹn lấy mới so với FC
được. Lấy nhầm từ `DD` từng cho ra CP 8.8 Bulky 70k (34% FC, gấp 1,2 lần ngày
thường) thay vì 172k (83% FC, gấp 2,9 lần) — tức là khác nhau giữa "ngày
campaign chẳng khác ngày thường" và một ngày cao điểm thật.

Vị trí cột ở bảng trên chỉ để tra tay cho nhanh; **parser tra theo tên** nên
sheet chèn hay đổi thứ tự cột không làm lệch số.

Hai điểm trong `vol` dễ xử lý sai:

- **`Cross metro *` là lane riêng**, tồn tại song song với `Cross metro`. Giữ tách.
- **Dòng thiếu lane** gom vào `Không xác định` thay vì bỏ, để tổng vẫn khớp nguồn.

### Kỳ campaign "chưa chốt"

ODR/OPR của kỳ vừa diễn ra thấp giả tạo: đơn còn đang đi đường bị đếm là chưa
đúng hạn. Kỳ chưa đủ `SETTLE_DAYS` (5) ngày sau D+1 tính tới ngày chốt được gắn
nhãn "chưa chốt", để trống ODR/OPR trên bảng và đường ODR. Sản lượng vẫn hiện.

### YTD cộng cả tháng đang chạy, mục tiêu cắt theo

`scopeProgress` cộng **mọi tháng có trong nguồn**, kể cả tháng chưa hết — nên
số YTD khớp đúng khi cộng tay cả sheet. Bù lại, mẫu số cũng phải cắt: AOP của
tháng đang chạy chỉ tính phần ứng với quãng đã chạy (`aopThrough`). Giữ mục
tiêu trọn tháng thì tử số thiếu ngày mà mẫu số đủ tháng, tỷ lệ tụt giả tạo.

`aopThrough` cắt theo **hình dạng ngày của FC**, không chia đều số ngày: T9
chạy 27/30 ngày nhưng FC nói 92,1% sản lượng tháng rơi vào quãng đó (có ngày
9.9). Thiếu FC thì lùi về tỷ lệ ngày theo lịch.

Ô **MTD** cố tình khác: nó so với AOP **trọn tháng** vì câu hỏi ở đó là "đã đi
được bao nhiêu phần mục tiêu tháng", không phải "có bám kịp nhịp không".

## Số gộp từ thư mục BI (page Kinh doanh và Campaign)

Từ 06/12/2026 hai page đọc **6 sheet Tower** (chủ kasghn2026@gmail.com, folder
"KA SPE Control Tower V2", ID trong `lib/towerSheets.ts`): mỗi nguồn BI (vol
created / orderdate / gtc, CP OPR ODR) cùng FC và AOP có một sheet riêng. Apps
Script `scripts/apps-script/` chạy dưới quyenpt1@ghn.vn mỗi sáng đọc file BI
gốc, gộp gọn rồi ghi vào đó. Cài đặt: xem
[docs/cai-dat-apps-script.md](docs/cai-dat-apps-script.md).

- Hai page KHÔNG còn đọc sheet `KA control tower dest` (tab `vol`… ngừng cập
  nhật từ 05/12/2026). File BI gốc không đổi gì.
- File BI hiện chỉ có tuần trọn nên số tháng là gần đúng (tuần tính vào tháng
  chứa thứ Năm; đo T1–T11/2026 lệch −8% đến +13%/tháng). Khi BI tách tuần ở
  ngày 01 của tháng, `lib/bizV2.ts` tự nhận ra và cộng tháng chính xác.
- YoY dùng GTTC 2025 trong `lib/gttc2025.ts` vì nguồn tuần chỉ có từ 29/12/2025.
- Payload: `lib/bizV2.ts`, `lib/campaignV2.ts`; giao diện: `components/BizPageV2.tsx`,
  `components/CampaignPageV2.tsx`, bộ thành phần chung `components/dash/`.

## Mục tiêu: FC và AOP

Hai loại mục tiêu khác hẳn nhau về ý nghĩa:

| | Nguồn | Đối chiếu với |
| --- | --- | --- |
| **FC** | File forecast SPE gửi hằng tháng | Sản lượng **Created** |
| **AOP** | Folder AOP trên Drive (`Aop.gs` → tab `aop_monthly`, web `lib/aopData.ts`); repo chỉ là dự phòng | **GTTC** |
| **AOP revised** | Bản FIN hiệu chỉnh giữa năm (file tên có "Revis"), cùng folder | **GTTC**, chỉ vẽ một đường |

### AOP revised chỉ là một đường trên chart

`AOP_REVISED_RAW` trong `lib/targetData.ts` giữ bản hiệu chỉnh H2 mà FIN chốt
cho KA (nguồn: `Shopee_AOP H2 revised.xlsx`, 19/10/2026). Nó **chỉ** sinh ra
đường "Tổng vs AOP revised" trên chart GTTC Volume. Mọi ô số tổng — YTD, MTD,
thẻ tiến độ — vẫn tính theo AOP đầu năm. Đừng gộp hai bảng lại: giữ được cả
hai mới thấy được khoảng cách giữa cam kết đầu năm và bản hiệu chỉnh.

Bản hiệu chỉnh không phủ T1–T6 nên `aopRevisedFor` trả `undefined` ở nửa đầu
năm, và đường tự đứt quãng ở đó thay vì tụt xuống 0%.

Một điểm chưa chắc chắn, ghi lại để sau này khỏi đoán: file nguồn chỉ ghi
"Volume (đơn)", ô A1 chú "GTTC = Created x 95%", nên không khẳng định được số
đó là Created hay GTTC. Đã chốt dùng như **GTTC** để đặt cạnh AOP đầu năm. Nếu
FIN xác nhận là Created thì phải **chuyển đường này sang chart Created Volume**,
chứ không phải nhân 95% vào.

### Cập nhật FC khi SPE gửi file mới

Thả file vào `~/Documents/Claude/GHN/SPE/FC SPE Bulky` hoặc `FC SPE Express`
rồi chạy:

```bash
python3 scripts/gen-fc.py
```

Script ghi đè cả `DAILY_FC_RAW` lẫn `FC_RAW` trong `lib/targetData.ts` —
**đừng sửa tay hai bảng đó**. FC tháng được suy từ tổng FC ngày nên hai bảng
không thể trôi khỏi nhau.

Script tự xử ba chỗ mà làm tay từng sai:

- **Khuôn file không cố định.** Dòng sản lượng khi thì tên `Total`, khi
  `Hẹn lấy`, khi `Orderdate`, có bản ghi `Total (PU + DO)`. Script dò theo
  nhãn, và kiểm lại dòng đó bằng `Pickup + Dropoff` trên **từng ngày** — lệch
  thì dừng hẳn thay vì nạp số sai.
- **Trùng tháng.** Chọn bản có nhiều ngày nhất, hoà thì lấy bản sửa sau.
- **Block weight.** Đọc từ tên sheet, không có thì lùi về tên file (tháng
  2/2026 hai block nằm ở hai file riêng).

Phủ hiện tại **T1–T10/2026** cho cả hai scope. Riêng T4 Bulky nguồn chỉ có từ
03/04 nên thiếu 2 ngày đầu — đặc điểm của file, không phải lỗi bóc.

### Hai chart tính mức hoàn thành theo hai cách khác nhau — có chủ đích

| Chart | Mẫu số | Tháng đang chạy |
| --- | --- | --- |
| Created vs **FC** | FC luỹ kế **từ 01 tới ngày chốt dữ liệu** | So sòng phẳng, ra tỷ lệ dùng được |
| GTTC vs **AOP** | AOP **trọn tháng** | Thấp là đúng — đo "đã đi được bao nhiêu phần mục tiêu" |

FC có số theo từng ngày nên cắt được đúng phần đã chạy. AOP chỉ có ở mức tháng
nên giữ nguyên mẫu số trọn tháng; đó là thước đo tiến độ, không phải nhịp độ.

`BIZ_DATA_THROUGH` **suy ra từ `BIZ_SNAPSHOT_AT` trừ một ngày**, không khai tay:
sheet chạy tự động mỗi sáng nạp số của hôm trước, nên dữ liệu luôn dừng đúng một
ngày trước ngày lấy snapshot. Đổi ngày snapshot là ngày chốt tự theo.

YTD vẫn chỉ cộng các tháng đã đủ — xem `scopeProgress`.

### Những chỗ dễ đọc sai, đã xử lý sẵn trong giao diện

- **Tháng cuối chưa đủ tháng.** Giao diện ghi ngày chốt để không ai đọc cột thấp
  thành sụt giảm.
- **Baseline chỉ có ở D0.** So sánh campaign với ngày thường bắt buộc là CP D0 ↔
  baseline D0.
- **ODR/OPR tính theo trọng số đơn**, không lấy trung bình cộng các tỉnh.
- **Top tỉnh xếp theo sản lượng**, không theo ODR — tỉnh vài đơn không lọt top
  nhờ 100% may mắn.

## Tab "Sức khoẻ vận hành" — nhúng app kas-shopee-performance

Tab này **không build lại UI báo cáo**, mà nhúng nguyên app đã deploy
"GHN KAS — Báo Cáo Điều Hành Shopee" bằng `<iframe>`
(`components/OpsHealthIframe.tsx`).

Cơ chế đồng bộ với app nguồn:

- **Lúc mount**: `src` mang `?scope=spb|spe&period=day|month`. App nguồn hiện mới
  đọc `scope`; `period` sẽ bị ignore cho tới khi bên KAS bổ sung toggle
  ngày/tháng ở mức global.
- **Khi đổi scope sau đó**: gửi
  `postMessage({ source: 'control-tower', type: 'set-scope', scope }, KAS_ORIGIN)`
  thay vì đổi `src`, để iframe không reload và không mất state/scroll đang xem.
  `targetOrigin` luôn là origin cụ thể, không dùng `'*'`.
- **Chiều cao**: dùng `iframe-resizer` **4.x (MIT)** phía parent. App nguồn đã
  nhúng sẵn script phía child. Container chỉ giữ `min-height: 400px` để không co
  về 0px trước lần resize đầu — không set cứng chiều cao lớn.
- **`heightCalculationMethod: 'lowestElement'`** — không dùng mặc định
  `bodyOffset`. Với layout của app nguồn, `bodyOffset` đo ra `0`.
  `lowestElement` duyệt DOM tìm điểm thấp nhất nên đo đúng (~1970px).
- **Tự áp chiều cao thay vì để lib làm.** Child đo đúng và gửi lên message
  `[iFrameSizer]<id>:<height>:<width>:<type>`, nhưng phần parent của v4 không áp
  dụng cho app này — iframe kẹt ở mức sàn dù message báo 1970px. Component tự
  lắng nghe message đó (lọc theo `event.origin`) rồi set `height`. Vẫn phải gọi
  `iframeResizer()` vì child chỉ chịu đo cho parent nào đã init nó.
- **Thúc đo lại** ở các mốc 300/1500/3500ms sau khi load, và 600ms sau mỗi lần
  đổi scope — child không tự đo lại khi nội dung render bất đồng bộ xong.
- **Khi nhúng không lên được**: nếu sau `HANDSHAKE_TIMEOUT_MS` (6s) mà child của
  `iframe-resizer` chưa bắt tay, component hiện panel cảnh báo thay cho màn hình
  trắng câm — nêu nguyên nhân, in ra đúng origin cần whitelist, kèm nút mở báo
  cáo ở tab mới. Panel hiện **phía trên** iframe chứ không thay thế, nên nếu báo
  cáo thực tế vẫn render (chỉ thiếu script child) thì người dùng không mất nội dung.

> `iframe-resizer` phải giữ ở bản 4.x. Từ bản 5 trở đi package đổi sang giấy phép
> GPL-3.0/thương mại, không dùng nội bộ được khi chưa mua license.

### Cấu hình origin

Mặc định trỏ tới `https://kas-shopee-performance.vercel.app`. Nếu app nguồn đổi
domain, set biến môi trường:

```bash
NEXT_PUBLIC_KAS_ORIGIN=https://domain-moi.example.com
```

### App KAS có cổng đăng nhập riêng

Từ 31/08/2026 app nguồn thêm Supabase Auth, giới hạn email `@ghn.vn`. Cổng này
**tách biệt** với đăng nhập Control Tower — vào được Control Tower không có
nghĩa là vào được báo cáo.

**Và đăng nhập đó không thực hiện được bên trong khung nhúng.** Bấm nút đăng
nhập Google trong iframe sẽ ra `This content is blocked` — Google cấm tuyệt đối
trang đăng nhập của họ bị nhúng vào iframe để chống clickjacking. Đây là chính
sách toàn cầu của Google, không sửa được từ phía Control Tower.

Hệ quả: tab này hiện panel giải thích kèm nút mở báo cáo ở tab riêng. Muốn nhúng
thật sự chạy được thì cần team KAS làm một trong hai:

1. **OAuth qua popup** — mở Google ở cửa sổ popup (tầng trên cùng) thay vì điều
   hướng chính iframe, rồi trả session về. Đây là cách chuẩn cho OAuth trong iframe.
2. **Đường dẫn nhúng riêng** không đòi đăng nhập tương tác, chỉ tin domain đã
   khai trong `frame-ancestors` — vốn đã giới hạn sẵn ở `ka-control-tower.vercel.app`.

### Khi khung báo cáo hiện trang lỗi Google

App nguồn lấy dữ liệu từ một Google Sheet:

```
https://docs.google.com/spreadsheets/d/<sheetId>/export?format=csv&gid=<gid>
```

Sheet này **không công khai** (truy cập ẩn danh trả `401`). Khi không đọc được,
app nguồn tự điều hướng iframe sang `docs.google.com`, và trang lỗi của Google
chiếm nguyên khung báo cáo — dễ bị hiểu nhầm là lỗi của Control Tower.

Component phát hiện việc này bằng cách đếm số lần iframe phát sự kiện `load`
(cross-origin nên không đọc được `location`; SPA đổi route không phát `load`,
chỉ điều hướng thật mới phát). Từ lần thứ hai trở đi thì hiện panel giải thích
kèm nút tải lại khung.

Khắc phục: nhờ team KAS cấp quyền đọc sheet nguồn cho tài khoản Google của
người dùng. Nếu trình duyệt đăng nhập nhiều tài khoản Google, thử cửa sổ ẩn danh
để loại trừ việc Google chọn nhầm tài khoản.

### Việc cần phía team KAS

App nguồn phải khai báo `frame-ancestors` trong CSP cho domain thật của Control
Tower thì trình duyệt mới cho nhúng. Đây là việc bên KAS làm, phía Control Tower
không can thiệp được.

> **Trạng thái hiện tại:** CSP của app nguồn đang là
> `frame-ancestors 'self' https://control-tower.example.com` — mới chỉ có domain
> placeholder. Chạy local sẽ bị chặn và tab hiện panel cảnh báo. Cần gửi team KAS
> domain thật (và `http://localhost:3000` nếu muốn dev local nhúng được).

## Deploy (Vercel)

`vercel.json` đã pin `framework: nextjs`. Nếu để Vercel tự đoán và nó nhận nhầm
thành static site, build sẽ chạy xong nhưng fail ở khâu thu output với lỗi
`No Output Directory named "public" found` — Next.js xuất ra `.next`, không phải
`public`. Trong Project Settings, **Output Directory phải để mặc định** (không bật
override); override ở dashboard sẽ thắng phần suy luận từ framework.

Ngoài ra không cần config gì thêm. Chỉ set biến môi trường khi app nguồn đổi domain:

| Biến | Bắt buộc | Mặc định |
| --- | --- | --- |
| `NEXT_PUBLIC_KAS_ORIGIN` | Không | `https://kas-shopee-performance.vercel.app` |

### Domain cần gửi team KAS khai báo `frame-ancestors`

Vercel sinh nhiều loại domain, và CSP phải liệt kê **từng** domain muốn nhúng được:

| Loại | Dạng | Ghi chú |
| --- | --- | --- |
| Production | `https://<project>.vercel.app` | Ổn định — bắt buộc phải whitelist |
| Preview theo branch | `https://<project>-git-<branch>-<scope>.vercel.app` | Ổn định theo branch |
| Preview theo commit | `https://<project>-<hash>-<scope>.vercel.app` | Đổi mỗi lần deploy — không whitelist nổi |
| Dev local | `http://localhost:3000` | Chỉ thêm nếu muốn dev local nhúng được |

Preview theo commit đổi URL liên tục nên đừng cố whitelist; test nhúng trên
production hoặc trên preview-theo-branch. Nếu về sau gắn custom domain GHN thì
phải báo KAS bổ sung tiếp — CSP không hỗ trợ wildcard kiểu `*.vercel.app` một
cách an toàn.

## Cấu trúc

```
app/                    layout, globals.css (design token GHN), page
components/
  ControlTower.tsx      shell: state dataScope / dataPeriod / tab đang mở
  Sidebar.tsx           điều hướng theo nhóm
  Toggle.tsx            toggle SPB/SPE và Theo ngày/Theo tháng
  OpsHealthIframe.tsx   nhúng app báo cáo KAS
  Placeholder.tsx       khung placeholder cho các tab chưa làm
lib/                    dữ liệu (sheetSource/sheetParse/snapshot), metrics, view model, access
scripts/gen-snapshot.ts sinh lại bản chụp từ dump JSON của sheet
types/                  khai báo type cho iframe-resizer 4.x
```

## Responsive

Từ `max-width: 900px` sidebar chuyển thành off-canvas drawer, mở bằng nút
hamburger ở topbar, đóng bằng backdrop hoặc khi chọn xong một tab. Lúc đóng
drawer dùng `visibility: hidden` để không lọt focus bàn phím vào menu vô hình.
