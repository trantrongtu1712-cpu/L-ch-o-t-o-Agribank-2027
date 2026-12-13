# Agribank — Hệ thống Điều phối Lịch triển khai Kế hoạch Đào tạo năm 2027

Ứng dụng Web tương tác (Interactive Gantt / Timeline Matrix) hỗ trợ điều phối, kéo-thả sắp xếp, rà soát trùng lịch (địa điểm & đối tượng học) và xuất file Excel cho Kế hoạch đào tạo năm 2027 của Agribank.

## Tính năng chính
- **Lưới lịch Gantt 2027 tương tác:** 12 tháng × Tuần (phóng to tự động chi tiết theo từng ngày), 13 địa điểm + hàng Trực tuyến / E-learning, tự động tách hàng (multi-lane stacking), chú thích rõ các kỳ nghỉ lễ 2027.
- **Đánh màu theo 15 nhóm đối tượng học / lĩnh vực nghiệp vụ (`I` – `XV`)** kèm dải chú giải bấm lọc nhanh.
- **Kéo-thả trực quan:** Dời ngày, chuyển địa điểm, kéo giãn 2 đầu thay đổi thời lượng, Hoàn tác/Làm lại (`Ctrl/Cmd+Z`), Lưu nháp (`LocalStorage`), Khôi phục bản gốc.
- **Cảnh báo xung đột kép:** Trùng thời gian & địa điểm (`⚠️`) + Trùng thời gian & nhóm đối tượng học (`👥`), hỗ trợ tùy chỉnh ngưỡng sức chứa phòng học cho từng địa điểm.
- **Tải lên Excel động & Xuất Excel 2 chế độ:**
  1. File Dữ liệu Kế hoạch Cập nhật (`.xlsx`) kèm Nhật ký điều chỉnh & danh sách xung đột.
  2. File Ma trận Lịch Tuần / Địa điểm (`.xlsx`) kế thừa mẫu năm 2026 + In / Xuất PDF khổ ngang.

## Chạy nội bộ trên máy Mac
- Bấm đúp vào file `start.command`, hoặc chạy lệnh:
  ```bash
  python3 server.py 8027
  ```
- Mở trình duyệt tại: `http://localhost:8027`
