import type { TabId } from "./tabs";

export const PLACEHOLDERS: Record<
  Exclude<TabId, "ops" | "biz" | "campaign" | "khieunai">,
  { description: string; planned: string[] }
> = {
  denbu: {
    description:
      "Giá trị đền bù theo tuần và theo tháng, bóc tách theo loại yêu cầu cho SPB / SPE / SPE Reverse, kèm FC miễn cước.",
    planned: [
      "Grand Total đền bù theo tháng và biến động MoM",
      "Tổng quan giá trị đền bù theo tuần cho Shopee Standard và Shopee Bulky",
      "Bảng phân tích theo loại đền bù × nhóm khách hàng (SPB / SPE / Reverse)",
      "FC miễn cước Pickup & Delivery, phân tích đền bù theo ngành hàng",
    ],
  },
  tms: {
    description:
      "Đồng bộ công việc của team KA-SPE từ hệ thống KATMS: task đang mở, quá hạn, đang xử lý và đã hoàn thành.",
    planned: [
      "Metric tổng quan: tổng task mở, quá hạn, đang xử lý, hoàn thành trong tuần",
      "Danh sách task kèm nhóm, người phụ trách, deadline và trạng thái",
      "Link trực tiếp sang KATMS cho từng task",
      "Đồng bộ realtime qua MCP KATMS",
    ],
  },
};
