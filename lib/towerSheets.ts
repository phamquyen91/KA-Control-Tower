import "server-only";

// Các sheet nguồn của page Kinh doanh, Campaign và Khiếu nại (từ 06/12/2026).
//
// Mỗi nguồn BI một sheet riêng do kasghn2026@gmail.com sở hữu, cùng nằm trong
// folder "KA SPE Control Tower V2". Apps Script (scripts/apps-script/Code.gs, chạy
// dưới quyenpt1@ghn.vn) đọc file BI gốc mỗi sáng, gộp gọn rồi ghi vào đây; web
// đọc các sheet này bằng service account. Đổi sheet thì sửa cả CFG.out trong
// Code.gs, và share sheet mới cho service account của web.

export const TOWER_SHEETS = {
  created: "1Y_zbqTZ5xHSNaIkSOUHUON_Nt5BUQyYHjHw72ZNDdKo",
  orderdate: "126nx-okiBBpKTWHbyqVJOkle9Z8hHDfvUlnBgKIVOqI",
  gtc: "1Pto5_gWcLdhEdGeye4KHDtiCsygckk_JwcqDb-1TjEI",
  cp: "1dTUdBrcO9srX-CB1CE0rqGY1q2BHsBypZC-Txv0n4qQ",
  fc: "15SfyGVvA8oiO97sJXRYgb2TE7WglEy5MdG1YDk_1l5A",
  aop: "1MlRUxvO1-WHxI-fRMy_yeIXm5nZwXK1mwxwN3dEkUOc",
  // Page Khiếu nại (Ticket.gs).
  ticket: "1Q8dGx6C_URnz-biK0UMiygP4P4BskP93wcQXSgXqS7o" as string,
} as const;

export const TOWER_FOLDER_URL = "https://drive.google.com/drive/folders/18kKBw8Yj40fZEuMUoVOLcC9YeEG9cZIE";
