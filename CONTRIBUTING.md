# Quy ước phát triển Apro

Tài liệu này ghi lại cấu trúc kho mã, quy ước đặt tên và cách kiểm tra thay đổi của Apro. Hướng dẫn chạy cục bộ nằm trong [README giao diện](frontend/README.md) và [README máy chủ](backend/README.md).

## Tổ chức mã nguồn

```text
Apro/frontend/
├── app/                Trang và tuyến đường
│   ├── (auth)/         Nhóm trang xác thực
│   ├── (workspace)/    Nhóm trang nghiệp vụ
│   └── api/            Tuyến xử lý yêu cầu của Next.js
├── components/         Thành phần giao diện dùng chung
├── features/           Mã giao diện theo chức năng
│   ├── forms/          Quản lý và thiết kế biểu mẫu
│   ├── requests/       Lập và theo dõi hồ sơ
│   │   └── api.ts      Hàm gọi dịch vụ hồ sơ
│   ├── workflows/      Thiết kế quy trình
│   ├── permissions/    Vai trò và quyền
│   └── operations/     Màn hình theo dõi vận hành
├── lib/                Tiện ích dùng chung
│   └── api/            Bộ gọi dịch vụ và xử lý lỗi
├── tests/              Kiểm thử giao diện
└── eslint.config.mjs   Cấu hình ESLint
```

```text
Apro/backend/
├── src/                             Mã ứng dụng máy chủ
│   ├── auth/                        Xác thực
│   ├── authorization/               Kiểm soát quyền truy cập
│   ├── organization/                Cơ cấu tổ chức
│   ├── form-templates/              Quản lý biểu mẫu
│   ├── requests/                    Quản lý hồ sơ đề nghị
│   │   ├── requests.controller.ts   Tiếp nhận yêu cầu
│   │   ├── requests.service.ts      Xử lý nghiệp vụ
│   │   └── requests.repository.ts   Truy cập dữ liệu
│   ├── workflows/                   Cấu hình quy trình
│   ├── workflow-execution/          Thực thi quy trình
│   ├── notifications/               Thông báo trong ứng dụng
│   └── usage/                       Theo dõi mức sử dụng
├── prisma/                          Lược đồ và dữ liệu khởi tạo
│   └── migrations/                  Lịch sử thay đổi cơ sở dữ liệu
├── test/                            Kiểm thử máy chủ
├── .prettierrc                      Cấu hình Prettier
└── eslint.config.mjs                Cấu hình ESLint
```

## Đặt tên và phân chia trách nhiệm

- Dùng chữ thường và dấu gạch nối trong tên tệp mới đặt theo chức năng, ví dụ `request-editor.tsx`. Giữ tên theo quy ước framework đối với các tệp như `page.tsx`, `layout.tsx` và `route.ts`.
- Dùng PascalCase cho tên lớp và thành phần React, camelCase cho hàm và biến, ví dụ `RequestsService` và `saveNewRequest`.
- Đặt trang giao diện trong `frontend/app`, mã dành riêng cho chức năng trong `frontend/features` và mã dùng chung trong `frontend/components` hoặc `frontend/lib`. Đặt các hàm gọi dịch vụ theo chức năng trong `api.ts` khi chức năng sử dụng cấu trúc này.
- Ở máy chủ, đặt mã trong mô-đun nghiệp vụ tương ứng. Dùng hậu tố `.controller.ts` cho tệp tiếp nhận yêu cầu, `.service.ts` cho xử lý nghiệp vụ và `.repository.ts` cho lớp truy cập dữ liệu khi mô-đun có lớp riêng. Dùng `.spec.ts` cho kiểm thử đơn vị Jest, ví dụ `step-metrics.spec.ts`.

## Định dạng và kiểm tra

| Phạm vi | Lệnh hiện có | Mục đích |
| --- | --- | --- |
| `frontend/` | `npm run lint` | Kiểm tra ESLint, gồm quy tắc React Hooks. |
| `frontend/` | `npm run typecheck` | Kiểm tra kiểu TypeScript của ứng dụng và mã kiểm thử. |
| `frontend/` | `npm test` | Chạy các bộ kiểm thử giao diện cấu hình trong `package.json`. |
| `backend/` | `npm run lint` | Kiểm tra ESLint và tự sửa các lỗi có thể sửa theo cấu hình. |
| `backend/` | `npm run format` | Định dạng các tệp TypeScript trong `src` và `test` theo Prettier. |
| `backend/` | `npm test` | Chạy Jest với cấu hình của máy chủ. |

Máy chủ tích hợp quy tắc Prettier vào ESLint. Cấu hình `backend/.prettierrc` dùng dấu nháy đơn và cho phép dấu phẩy cuối danh sách nhiều dòng ở các vị trí được hỗ trợ. Khi chỉnh một chức năng, chạy các kiểm tra liên quan từ thư mục ứng dụng tương ứng. Với lệnh có chức năng tự sửa, xem lại phần thay đổi trước khi ghi nhận vào Git.

## Ghi nhận thay đổi

Dùng thông điệp commit ngắn, nêu rõ nội dung thay đổi. Các tiền tố như `feat`, `fix` và `test` có thể dùng để làm rõ mục đích. Khi gửi yêu cầu hợp nhất, ghi chức năng bị ảnh hưởng và các kiểm tra đã thực hiện.
