import "server-only";

// Đơn tạo ngày D của Shopee Bulky theo nhóm khối lượng [10–15kg, 15kg++], chép từ
// report campaign của team KA (19/12/2026) vì file BI "CP OPR ODR" chưa có cột
// khối lượng. Cách đếm khác BI nên hai nhóm cộng lại không bằng tổng của BI.
// BI thêm cột weight_range là web tự dùng số BI (chiều WEIGHT), bảng này thành dự phòng.

export const TEAM_WEIGHT_D0: Record<string, [number, number]> = {
  "2026-05-05": [82227, 115909],
  "2026-06-06": [83556, 114775],
  "2026-07-07": [107870, 125953],
  "2026-08-08": [124605, 141685],
  "2026-09-09": [147607, 108076],
  "2026-10-10": [135087, 104483],
  "2026-11-11": [152223, 135790],
};
