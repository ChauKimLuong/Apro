# ORVA — Hồ sơ minh chứng TC2.1

Tài liệu soạn theo rubric trang 4–5, 13, 17 và BaoCao-Mau-ThayPhung.docx. Phiên bản tài liệu 1.0, baseline repository 6bb86bf ngày 12/12/2026.

## Cách sử dụng
- `ORVA_Chuong_3.md`: nội dung đưa vào mẫu báo cáo mới, mục 3.1–3.5.
- `ORVA_Chuong_4.md`: nội dung thiết kế đưa vào mẫu báo cáo mới, mục 4.1–4.7.
- `ORVA_SRS.md`: hồ sơ đặc tả đầy đủ (40 US, 25 BR, 6 NFR, liên kết 14 nhóm chức năng và KPI/BRM).
- `ORVA_SDD.md`: hồ sơ thiết kế, sơ đồ, ADR và đối chiếu mã nguồn.
- `ORVA_Tu_dien_du_lieu.md`: 26 model, 20 enum từ Prisma; thuộc tính, kiểu, nullable, FK, PK/UK và index.
- `ORVA_Test_case_truy_vet.md`: 46 nhóm test truy vết SRS và các ca biên, kết quả chưa chạy.
- `diagrams/`: 8 PNG có thể chèn báo cáo ngay; 13 nguồn Mermaid có thể chỉnh sửa, trong đó 3 ERD chi tiết theo nhóm; 2 nguồn PlantUML activity theo UML. PNG là hình tóm tắt; sơ đồ nguồn là bản chi tiết. Mở Markdown trong trình đọc hỗ trợ Mermaid để hiển thị sơ đồ nguồn.

## Checklist TC2.1
| Điều kiện mức 5 | Hồ sơ này | Trạng thái |
| --- | --- | --- |
| 100% story có AC | 40/40 | Đủ cấu trúc tài liệu |
| Mô hình as-is, to-be | BP-01/BP-02; UML activity nguồn | Có |
| Quy tắc và từ điển | 25 BR, 26 model và 20 enum | Có theo baseline; cập nhật khi thay đổi schema |
| ≥4 loại sơ đồ thiết kế | Ngữ cảnh, thành phần, ERD, tuần tự, triển khai; trạng thái bổ sung | Có 6 loại; 5 loại chính |
| ≥5 NFR định lượng | 6 NFR theo Mẫu 4B đề xuất | Có; chưa đo |
| Sơ đồ khớp 100% code | Bảng điểm đối chiếu và 5 điểm kiểm tra | Rà tĩnh bước đầu, chưa được hội đồng xác nhận 5/5 |
| Lý giải kiến trúc, phương án thay thế | 10 ADR | Có |
| Thay đổi thiết kế ghi tiến độ | Khung ghi thay đổi trong SDD | Nhóm bổ sung lịch sử thực, commit và xác nhận GVHD |

Không coi tài liệu này là biên bản nghiệm thu, không bịa kết quả kiểm thử hoặc phê duyệt. Cần xác nhận ngưỡng Mẫu 4B và các nhóm chưa đủ backend. W11 dùng bố cục cũ; hai bản Chương 3, 4 ở đây dùng bố cục mẫu Thầy Phụng mới, không sửa đè W11.
