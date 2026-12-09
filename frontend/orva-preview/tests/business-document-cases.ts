import { documentPresets, presetPrintConfig } from './document-test-presets';

export type BusinessKind = 'leave' | 'purchase' | 'travel';

export function businessDocumentCase(kind: BusinessKind, long = false, halfDay = false) {
  const preset = documentPresets.find((p) => p.id === kind)!;
  const purchaseRows = Array.from({ length: long ? 35 : 2 }, (_, i) => ({
    description: `VT-${String(i + 1).padStart(3, '0')} - ${i % 2 === 0 ? 'Màn hình làm việc 24 inch, độ phân giải Full HD, bảo hành 36 tháng' : 'Bàn phím và chuột không dây dùng cho bộ phận vận hành'}`,
    unit: 'Bộ',
    quantity: i + 1,
    unitPrice: 1500000,
    amount: (i + 1) * 1500000,
  }));
  const expenseRows = Array.from({ length: long ? 30 : 2 }, (_, i) => ({
    description: `CT-${String(i + 1).padStart(3, '0')} - ${i % 2 === 0 ? 'Chi phí đi lại, vận chuyển thiết bị và tài liệu phục vụ buổi làm việc' : 'Lưu trú và phụ cấp công tác theo dự toán đề nghị'}`,
    amount: (i + 1) * 500000,
  }));
  const values: Record<string, unknown> =
    kind === 'leave'
      ? {
          leaveType: 'Nghỉ phép năm',
          employeeCode: 'NV-00128',
          startPeriod: 'Sáng',
          endPeriod: 'Chiều',
          leaveBalanceBefore: 10,
          leaveBalanceAfter: 7,
          contactPhone: '0900 000 128 (dữ liệu thử)',
          startDate: '2026-12-07',
          endDate: '2026-12-09',
          leaveDays: 3,
          reason: long
            ? Array.from(
                { length: 30 },
                (_, i) =>
                  `NP-${String(i + 1).padStart(3, '0')} · Hoàn thành việc gia đình theo lịch đã đăng ký; các đầu việc được thống nhất bàn giao và cập nhật tiến độ.`,
              ).join('\n')
            : 'Tôi xin nghỉ để giải quyết việc gia đình theo kế hoạch đã đăng ký.',
          handover:
            'Bàn giao cho Trần Hoàng Nam: theo dõi đơn hàng, phản hồi khách hàng và cập nhật báo cáo hằng ngày. Có thể liên hệ khi cần trao đổi công việc.',
        }
      : kind === 'purchase'
        ? {
            employeeCode: 'NV-00128',
            purpose:
              'Bổ sung thiết bị cho nhân viên mới tại bộ phận vận hành, bảo đảm đủ điều kiện làm việc trong tháng 12.',
            requiredDate: '2026-12-10',
            supplier: 'Nhà cung cấp sẽ được lựa chọn theo báo giá',
            deliveryAddress: 'Kho thiết bị - Văn phòng bộ phận vận hành',
            receiver: 'Trần Hoàng Nam - Liên hệ qua danh bạ nội bộ',
            vatBasis: 'Chưa bao gồm VAT',
            attachmentsNote:
              'Hồ sơ cần bổ sung: bảng báo giá và đề xuất kỹ thuật. Tệp được quản lý tại mục Tài liệu của hồ sơ.',
            items: purchaseRows,
            amount: purchaseRows.reduce((sum, row) => sum + row.amount, 0),
            budgetSource: 'Ngân sách thiết bị văn phòng',
          }
        : {
            employeeCode: 'NV-00128',
            destination: 'Chi nhánh Đà Nẵng - Phòng vận hành',
            startDate: '2026-12-07',
            endDate: '2026-12-09',
            travelDays: 3,
            purpose:
              'Khảo sát quy trình tiếp nhận đơn hàng, hướng dẫn sử dụng hệ thống và thống nhất phương án bàn giao với chi nhánh.',
            transport: 'Máy bay và xe công tác',
            participants: 'Trần Hoàng Nam',
            expenses: expenseRows,
            amount: expenseRows.reduce((sum, row) => sum + row.amount, 0),
            advanceAmount: 1000000,
            paymentMethod: 'Chuyển khoản',
            bankDetails:
              'Ngân hàng: ngân hàng nội bộ (dữ liệu thử)\nSTK: 0000 0000 1234 - Chủ tài khoản: Nguyễn Minh Anh',
            settlementDate: '2026-12-14',
          };
  if (kind === 'leave' && halfDay)
    Object.assign(values, {
      startDate: '2026-12-07',
      endDate: '2026-12-07',
      startPeriod: 'Chiều',
      endPeriod: 'Chiều',
      leaveDays: 0.5,
      leaveBalanceAfter: 9.5,
    });
  return {
    id: kind,
    name: preset.name,
    fields: preset.fields(),
    values,
    printConfig: {
      ...presetPrintConfig(preset, {
        organization: 'CÔNG TY THƯƠNG MẠI AN VIỆT',
      }),
      recipient:
        kind === 'leave'
          ? 'Ban Giám đốc và Phòng Nhân sự'
          : kind === 'purchase'
            ? 'Bộ phận Mua hàng và người có thẩm quyền phê duyệt'
            : 'Ban Giám đốc và bộ phận phụ trách công tác',
      footer:
        'Nội dung được lập theo thông tin của người đề nghị. Xác nhận theo quy trình của đơn vị.',
    },
  };
}
