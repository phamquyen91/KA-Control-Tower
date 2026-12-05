import "server-only";

import type { Channel } from "./aggData";

// GTTC 2025 theo tháng (T1–T12), dùng so YoY. Nguồn: "GTTC 2024-2026.csv"
// (thư mục AOP 2027/Raw Data), cột sl_giao_tra_thanh_cong — cùng định nghĩa với
// vol_gtc của tab `vol` (đã đối chiếu T1–T7/2026, lệch tối đa 0,01%).
// Các file BI mới chỉ có số từ 29/12/2025 nên không thay được bảng này.
export const GTTC_2025: Record<Channel, number[]> = {
  SPB: [798068, 832741, 724157, 779299, 844990, 991918, 977564, 1229798, 1367116, 1161277, 1144916, 1482752],
  SPE: [6345991, 6022101, 6183011, 5736115, 7480561, 7923808, 6478473, 6417148, 4936076, 6189184, 5979003, 6104861],
  SPR: [179539, 173078, 115272, 34832, 31621, 117574, 96816, 97142, 121249, 112738, 124935, 151589],
};
