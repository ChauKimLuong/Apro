# Prompt cho Codex tích hợp frontend Apro

**Quân dùng file này thế nào?** Mở chat Codex tại workspace có bản UI mới nhất Quân đang làm từ `PrjectDemo` (ProjectDemo), đính kèm file này và bảo Codex thực hiện từ mục **Nhiệm vụ**. Nếu UI và Apro ở hai repo, cho Codex quyền đọc cả hai checkout và nói rõ nhánh chứa UI của Quân. Dùng đường dẫn thực tế trên máy Quân vì đường dẫn và tên nhánh của mỗi người có thể khác nhau.

## Nhiệm vụ

Bạn đang làm việc cùng Quân. Hãy đưa **giao diện Quân đã xây dựng từ ProjectDemo** vào dự án **Apro** và kết nối với backend NestJS trên `origin/main` của Apro. UI Quân đang làm là bản đã được chỉnh kỹ hơn và là bản dùng để phát triển tiếp. Tên hiển thị của sản phẩm là **Apro**. Sau khi tích hợp, chạy ca Hà gửi đơn → Dũng nhận thông báo và mở đúng nhiệm vụ → Dũng duyệt → Hà thấy kết quả, rồi chia commit FE theo từng luồng.

### Repo GitHub và nhánh cần mở

- **Apro** là repo chính. Lấy backend NestJS và tạo nhánh tích hợp từ `main`. Xem riêng nhánh `feat/frontend-handoff` để lấy prompt, adapter và FE tham chiếu. [Repo Apro](https://github.com/ChauKimLuong/Apro) · [Backend Apro trên main](https://github.com/ChauKimLuong/Apro/tree/main/backend) · [Nhánh FE bàn giao](https://github.com/ChauKimLuong/Apro/tree/feat/frontend-handoff)
- **ProjectDemo** có repo GitHub tên `ChauKimLuong/test`. Thư mục local thường đặt tên `PrjectDemo`. Mở nhánh hoặc checkout chứa UI mới nhất của Quân, bao gồm các sửa đổi local Quân muốn tích hợp. [Repo ProjectDemo](https://github.com/ChauKimLuong/test)

Nếu chưa có repo trên máy, clone repo còn thiếu vào thư mục riêng. Nếu đã có checkout của Quân thì dùng checkout đó để giữ đúng bản UI đang làm.

```bash
git clone https://github.com/ChauKimLuong/Apro.git Apro
git clone https://github.com/ChauKimLuong/test.git PrjectDemo
```

### Ba nguồn mã và cách dùng

| Nguồn | Cách dùng |
| --- | --- |
| **UI mới nhất của Quân từ `PrjectDemo`** | Giữ layout desktop, theme sáng, sidebar, điều hướng, component, form và tương tác đã có. Đọc code và chạy UI của Quân trước để hiểu luồng và biết chính xác màn nào đang dùng mock. |
| **Apro `origin/main`** | Là căn cứ cho route, method, DTO, status, quyền theo phân công, phiên bản mẫu/quy trình và dữ liệu đã gửi. Mốc lúc soạn file là `ebeac66`. Sau khi fetch, đọc controller, DTO và bài test của `main` mới nhất nếu khác tài liệu. |
| **Apro `origin/feat/frontend-handoff`** | Là bản đối chiếu. `frontend/auth-playground` có các luồng Vite đã gọi Nest API. `frontend/orva-preview` có ví dụ Next proxy, chuông polling và một số màn để thử. Bản này có dữ liệu demo, màn nhúng Vite và đường đọc DB local của preview. Chọn lọc cách gọi API, kiểu dữ liệu và hành vi đã kiểm thử để đưa vào component của Quân. |

Ưu tiên giữ cách trình bày Quân đã chốt. Nếu một màn có ở cả hai bản, sửa lớp lấy dữ liệu, trạng thái và thao tác của **màn của Quân**. Tránh phục hồi nguyên thư mục FE từ nhánh bàn giao hoặc thay màn của Quân bằng iframe preview. Khi UI chưa có một màn mà nghiệp vụ cần, xây màn đó bằng hệ thống thiết kế của Quân. Phạm vi hiện tại ưu tiên desktop. Chỉ chỉnh UI ở nơi cần hiển thị đúng trạng thái, quyền, dữ liệu hoặc phản hồi API.

### Cách triển khai

1. **Xác định bản UI cần nối.** Kiểm tra `git status`, nhánh, README, `AGENTS.md` nếu có, package manager, lệnh dev và build, các route và lớp gọi API. Nếu còn thay đổi local của Quân, giữ chúng và chọn checkout riêng cho Apro. Nếu chưa biết checkout hoặc nhánh nào chứa UI mới nhất, hỏi đúng thông tin đó trước khi nhập mã.
2. **Lập bảng đối chiếu màn hiện có.** Ghi ngắn route hoặc component của Quân, dữ liệu đang lấy từ đâu, API thật cần dùng và phần còn thiếu. Phân biệt các màn quản lý mẫu/quy trình với màn nhân viên điền, gửi và theo dõi đơn. Ưu tiên hoàn thành luồng Hà–Dũng qua **chính UI của Quân** trước khi mở rộng sang các màn quản trị còn lại.
3. **Nối nền tảng.** Dùng một lớp gọi API theo stack của Quân. Hoàn tất login, logout, kiểm tra phiên, chọn phân công và quyền trước. Ở màn đã chuyển, dùng Nest API cho dữ liệu và thao tác. Dữ liệu mock của màn giữ trong fixture test nếu vẫn cần. Dùng lỗi tiếng Việt của BE, trạng thái đang tải/rỗng và trạng thái quyền để UI phản hồi rõ ràng.
4. **Nối luồng dọc.** Nối mẫu đang sử dụng → gửi/lưu nháp → đơn đã gửi → hàng chờ → chuông → chi tiết task → duyệt/từ chối → tiến trình. Giữ đúng cookie, header và ngữ cảnh ID ở phần dưới. Sau đó nối các màn tổ chức, phân quyền, quản lý mẫu/quy trình và nhật ký có trong UI của Quân. Nếu cần xem adapter tham chiếu, đọc mã hoặc trích phần logic phù hợp.
5. **Kiểm thử và bàn giao.** Build chính FE của Quân. Chạy ca UI xuyên suốt với backend thật và dữ liệu test, ghi rõ màn nào đã nối và màn nào còn dùng demo hoặc thiếu API. Nếu gặp thiếu API hoặc lỗi backend, báo lại method, route, status, payload đã lược dữ liệu nhạy cảm và bước tái hiện. Giữ bản tích hợp trên nhánh riêng và tách sửa BE cần duyệt ra khỏi commit FE. Push hay mở PR theo yêu cầu của Quân.

### Lấy mã và tạo nhánh tích hợp

Chạy từ repo **Apro** trong Git Bash. Chỉ tạo nhánh trong checkout đã có chỗ cho công việc tích hợp. Nếu đang sửa FE trên một nhánh của Apro, giữ nhánh đó và mang commit hoặc file UI cần thiết sang nhánh tích hợp sau khi xem diff. Nếu UI nằm ở repo ProjectDemo riêng, tìm ứng dụng dưới `frontend/` hoặc theo cấu trúc hiện tại của Quân. Giữ checkout đó làm nguồn và đưa cây mã frontend của Quân vào Apro, gồm component, cấu hình, lockfile và tài nguyên mà ứng dụng thật dùng. Dùng `backend/`, Prisma, seed và các quyền từ Apro.

```bash
git status --short --branch
git fetch origin main feat/frontend-handoff
git log -1 --format='%h %aI %s' origin/main
git diff --stat origin/main...origin/feat/frontend-handoff -- frontend
git switch -c feat/frontend-integration origin/main

# Xem code tham chiếu ngay từ Git, không ghi đè file trong checkout.
git show origin/feat/frontend-handoff:frontend/auth-playground/src/api.ts
git show origin/feat/frontend-handoff:frontend/orva-preview/lib/apro/gateway.mjs
```

Nếu muốn chạy preview để so sánh, checkout `feat/frontend-handoff` ở thư mục riêng. Trong nhánh tích hợp, đặt FE của Quân làm ứng dụng bàn giao và cập nhật lệnh chạy thật của nó để người khác thử lại được.

## Chạy local

Khởi động UI của Quân theo package manager, lockfile và script trong chính dự án đó. Backend Apro và FE tham chiếu đã được thử với Node.js 24. Chạy FE và BE ở terminal riêng, kiểm tra cổng đang dùng trước khi khởi động thêm tiến trình.

### Cấu hình môi trường

Dùng URL gốc của Nest, ví dụ `http://127.0.0.1:3005`, làm đích của proxy phía server FE. Browser gọi proxy cùng origin để cookie `apro_session` hoạt động. Các file môi trường local giữ trên máy chạy ứng dụng. Sau khi sửa, khởi động lại tiến trình đọc file đó.

#### A. FE của Quân gọi chung BE đang chạy trên máy bên Apro

Trong thư mục ứng dụng FE của Quân, tạo `.env.local` rồi điền ví dụ dưới đây. Đổi `192.168.1.25:3005` thành IP và cổng BE mà bên Apro cấp. Nếu dùng staging thì điền URL HTTPS của staging vào cùng biến.

```dotenv
APRO_API_URL=http://192.168.1.25:3005
```

`APRO_API_URL` là tên đề xuất cho **proxy server của FE Quân**. Codex cần nối biến này vào adapter của Quân hoặc giữ tên tương đương mà adapter đó đang đọc và ghi lại trong `.env.example` của FE. Dùng biến server và giữ URL nội bộ ở phía proxy. Máy Quân chỉ cần cấu hình đích API và tài khoản test được cấp. `DATABASE_URL`, mật khẩu seed, cấu hình SMTP và OTP nằm ở BE chung.

- Hai máy cùng mạng riêng thì dùng IP LAN/VPN đã được cấp. `127.0.0.1` trên máy Quân dùng cho BE local hoặc khi Quân đã chuyển tiếp cổng từ BE chung về máy mình.
- Thử gọi `GET /auth/me` qua proxy FE trước khi đăng nhập. Nhận `401` từ Nest là proxy đã tới đúng BE. Sau đó đăng nhập để kiểm tra cookie và `GET /employee-assignments/me`.

#### B. Quân chạy FE, Nest và PostgreSQL trên máy riêng

**FE của Quân** dùng cùng biến của chế độ A và đổi giá trị sang địa chỉ Nest local. Dán vào file `.env.local` ở thư mục ứng dụng FE của Quân.

```dotenv
APRO_API_URL=http://127.0.0.1:3005
```

**Backend Apro** cần `backend/.env`. Nếu chạy lần đầu với Docker Compose trên máy Quân, copy nguyên khối Git Bash sau từ thư mục gốc repo Apro. Lệnh sinh mật khẩu riêng và khóa OTP tự động. Nếu `.env` đã tồn tại, lệnh báo để Quân chỉnh file đang dùng.

```bash
cd backend && node <<'NODE'
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

if (fs.existsSync('.env')) {
  console.log('Đã có backend/.env. Hãy kiểm tra các biến trong file hiện tại.');
  process.exit(0);
}

const databasePassword = randomBytes(18).toString('hex');
const lines = [
  'PORT=3005',
  'POSTGRES_USER=apro',
  'POSTGRES_DB=apro',
  `POSTGRES_PASSWORD=${databasePassword}`,
  `DATABASE_URL="postgresql://apro:${databasePassword}@127.0.0.1:5434/apro?schema=public"`,
  `SEED_USER_PASSWORD=${randomBytes(18).toString('hex')}`,
  `SEED_PROVISIONING_PASSWORD=${randomBytes(18).toString('hex')}`,
  'SMTP_HOST=127.0.0.1',
  'SMTP_PORT=1025',
  'SMTP_FROM=no-reply@apro.test',
  'APP_LOGIN_URL=http://127.0.0.1:3010/login',
  `PASSWORD_RESET_OTP_SECRET=${randomBytes(32).toString('hex')}`,
];

fs.writeFileSync('.env', lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
console.log('Đã tạo backend/.env. Đọc mật khẩu seed trong file trên máy Quân.');
NODE
```

| Biến trong `backend/.env` | Cần điền gì |
| --- | --- |
| `PORT` | Cổng Nest. Ví dụ dùng `3005`, phải khớp với đích proxy FE. |
| `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD` | Tài khoản, tên DB và mật khẩu dùng để khởi tạo PostgreSQL từ Compose. Ví dụ dùng user/DB `apro` và mật khẩu do lệnh sinh. |
| `DATABASE_URL` | Chuỗi kết nối của Nest và Prisma. Với Compose trên máy Quân dùng cổng `5434`. User, mật khẩu và tên DB phải khớp với PostgreSQL đang chạy. |
| `SEED_USER_PASSWORD` | Mật khẩu local cho `active@example.test` và `locked@example.test` khi seed auth. |
| `SEED_PROVISIONING_PASSWORD` | Mật khẩu local của tài khoản Công ty A mới tạo, gồm An, Hà và Dũng. Cả hai mật khẩu seed cần từ 12 ký tự và tối đa 72 byte. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` | Ví dụ Mailpit local dùng `127.0.0.1`, `1025` và `no-reply@apro.test`. Xem thư tại `http://127.0.0.1:8025`. |
| `APP_LOGIN_URL` | URL trang đăng nhập của FE dùng trong email cấp tài khoản. Ví dụ `http://127.0.0.1:3010/login`, chỉnh theo cổng và route thực tế của Quân. |
| `PASSWORD_RESET_OTP_SECRET` | Chuỗi hex 64 ký tự cho luồng quên mật khẩu, do lệnh sinh. |

Nếu máy đã có PostgreSQL hoặc Compose volume Apro, giữ thông tin kết nối của DB đang dùng. Đổi mật khẩu trong `.env` sau khi Compose đã khởi tạo volume sẽ không tự đổi mật khẩu trong PostgreSQL. Sau khi cấu hình, chạy [các bước migrate và seed](#nếu-quân-chạy-backend-và-postgresql-local-riêng). Cập nhật `baseUrl` trong các file `.http` về cổng Nest thực tế khi test tay.

### Chạy FE tham chiếu để đối chiếu khi cần

Các lệnh dưới đây dành cho checkout của nhánh bàn giao. Ca nghiệm thu chính chạy trên UI Quân đang tích hợp.

```bash
# Terminal Vite, từ gốc repo
cd frontend/auth-playground
npm ci
APRO_BACKEND_URL=http://127.0.0.1:3005 npm run dev -- --host 127.0.0.1 --port 5174
```

```bash
# Terminal Next, từ gốc repo
cd frontend/orva-preview
npm ci
[ -f .env.local ] || cp .env.example .env.local
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Biến của hai bản tham chiếu khác biến đề xuất cho FE của Quân. Vite đọc `APRO_BACKEND_URL` từ terminal khi chạy lệnh `npm run dev`. Dùng địa chỉ BE chung thay cho URL local ở lệnh Vite nếu cần. Next preview đọc hai biến dưới đây từ `frontend/orva-preview/.env.local`.

```dotenv
APRO_PREVIEW_API_URL=http://127.0.0.1:3005
NEXT_PUBLIC_APRO_WORKSPACE_URL=http://127.0.0.1:5174
```

`NEXT_PUBLIC_APRO_WORKSPACE_URL` chỉ dành cho màn nhúng Vite của preview. Gateway Next preview hiện chỉ chấp nhận đích loopback. Nếu dùng preview với BE chung, trỏ `APRO_PREVIEW_API_URL` tới cổng loopback đã chuyển tiếp hoặc cập nhật gateway để hỗ trợ upstream từ cấu hình. FE chính tích hợp trực tiếp qua proxy của Quân.

## Seed dữ liệu test cho Quân

### Nếu Quân dùng chung backend

Dùng luôn các tài khoản và dữ liệu mẫu ở backend chung. Người vận hành backend chuẩn bị dữ liệu **một lần**. Đặt đích upstream của proxy FE thành địa chỉ API do người vận hành cung cấp, có thể là địa chỉ mạng riêng hoặc URL staging. Browser tiếp tục gọi proxy cùng origin của FE. Giá trị `127.0.0.1` trên máy Quân chỉ trỏ về máy Quân, trừ khi đã cấu hình đường hầm tới BE chung. Nếu tham khảo bộ Next gateway cũ, kiểm tra cấu hình upstream vì bản preview chỉ cho phép đích loopback. Proxy của Quân nên lấy đúng đích đã cấu hình ở server. Kiểm tra đường truyền bằng cách gọi `GET /auth/me` qua proxy và thấy `401` lúc chưa đăng nhập. Sau đó dùng tài khoản test được cấp. Trên hai trình duyệt, một người dùng Hà, người còn lại dùng Dũng. Dữ liệu chỉ xuất hiện ở cả hai FE khi chúng gọi cùng backend. Seed hai bản local độc lập sẽ cho cùng cơ cấu và tài khoản mẫu, mỗi máy vẫn có đơn và thông báo riêng.

### Nếu Quân chạy backend và PostgreSQL local riêng

Chạy từ checkout dựa trên `origin/main`, dùng DB dev của Apro. Chuẩn bị `backend/.env` theo [chế độ B](#b-quân-chạy-fe-nest-và-postgresql-trên-máy-riêng) ở trên. Các lệnh dưới đây chạy trong thư mục `backend/`.

**1. Chuẩn bị schema**

```bash
docker compose up -d
docker compose ps
npm ci
npx prisma migrate deploy
npx prisma generate
npm run build
```

Đợi dịch vụ `db` ở trạng thái `healthy` trước khi chạy migration. Build tạo Prisma Client đã biên dịch ở `dist/generated/prisma` mà hai script seed nạp.

**2. Seed tài khoản, cơ cấu và phân quyền**

```bash
npx prisma db seed
node --env-file=.env prisma/seed-provisioning.cjs
npm run start:dev
```

- `npx prisma db seed` gọi `prisma/seed.cjs`, nạp danh mục quyền và tạo `active@example.test`, `locked@example.test`. Chạy lại cập nhật mật khẩu của hai tài khoản auth này theo `SEED_USER_PASSWORD`.
- `prisma/seed-provisioning.cjs` tạo Công ty A, Khối Công nghệ, Phòng Công nghệ thông tin, chức danh, phân công, quan hệ quản lý và các vai trò mẫu. Script hiện yêu cầu host PostgreSQL local. Với tài khoản Công ty A đã có, lần seed lại giữ mật khẩu hiện tại. Đổi `SEED_PROVISIONING_PASSWORD` chỉ tác động tới tài khoản được tạo mới.
- Bản seed Prisma không có mẫu nghỉ phép đã xuất bản, workflow nghỉ phép đã kích hoạt hoặc đơn đã gửi. Chuẩn bị mẫu và workflow bằng tài khoản An theo mục [Ca bắt buộc Hà gửi đơn → Dũng duyệt](#ca-bắt-buộc-hà-gửi-đơn--dũng-duyệt) ở dưới. Dùng API thật để chạy ca và tạo dữ liệu, để backend tự phát sinh task, nhật ký và thông báo. Chỉ tạo thêm mẫu khi chưa có fixture phù hợp.

| Tài khoản test | Phân công seed | Dùng để kiểm tra |
| --- | --- | --- |
| `an@example.test` | CEO · Công ty A | `SYSTEM_ADMIN` toàn tổ chức. Chuẩn bị và xuất bản mẫu, tạo và kích hoạt workflow. |
| `ha@example.test` | Phó phòng · Phòng Công nghệ thông tin | `REQUESTER`. Tạo và gửi đơn, xem đơn và tiến trình của mình. Quản lý trực tiếp là Dũng. |
| `dung@example.test` | Trưởng phòng · Phòng Công nghệ thông tin | `REQUEST_APPROVER`. Nhận rồi duyệt hoặc từ chối task được giao cho phân công này. |
| `chi@example.test` | Nhân viên · Khối Công nghệ | Ca kiểm tra không có quyền duyệt của Dũng. |

**3. Kiểm tra nhanh sau seed**

1. Đăng nhập từng tài khoản cần test qua `POST /auth/login`. Kiểm tra `GET /auth/me` trả đúng người, rồi lấy phân công và quyền thật qua `GET /employee-assignments/me` và `GET /employee-assignments/me/access`.
2. Xác nhận Hà có `REQUEST_CREATE` và `REQUEST_SUBMIT` ở phân công Phòng CNTT. Dũng có `REQUEST_APPROVE` và `REQUEST_REJECT` ở phân công Trưởng phòng CNTT. An có `FORM_REVIEW` và `WORKFLOW_MANAGE`. Nếu vừa seed database test mới, dùng mật khẩu provisioning đã đặt ở bước 1.
3. Sau khi An kích hoạt workflow một bước với `DIRECT_MANAGER`, Hà gửi đơn thử. Dùng `taskId` từ hàng chờ của Dũng đối chiếu với `approvalTaskId` của thông báo. Lấy ID từ API. Các ID trong file `.http` chỉ dùng đối chiếu fixture mẫu.

Nếu dữ liệu Công ty A đã có và chỉ cần bổ sung các lượt cấp mẫu đang thiếu, script có các chế độ nhỏ hơn. Chọn lệnh theo mục đích. Hai lệnh cấp vai trò riêng cần các phân công mẫu đã tồn tại và dùng lượt cấp cố định, nên lượt đã thu hồi phải được cấp lại theo luồng quản trị.

```bash
# Danh mục quyền và vai trò mặc định
node --env-file=.env prisma/seed-provisioning.cjs --permissions-only

# Vai trò lập đơn của An và Hà
node --env-file=.env prisma/seed-provisioning.cjs --requester-only

# Vai trò duyệt đơn của An, Bình, Quang và Dũng
node --env-file=.env prisma/seed-provisioning.cjs --approvers-only
```

Đọc mã gốc khi cần đối chiếu [seed auth](../backend/prisma/seed.cjs), [seed cấp quyền và cơ cấu](../backend/prisma/seed-provisioning.cjs) và [danh sách nhân sự Công ty A](../backend/prisma/seed-organization-example.cjs).

## Cookie đăng nhập và phân công

1. `POST /auth/login` gửi `{ email, password }`. Nest trả cookie phiên `apro_session` có `HttpOnly`, `SameSite=Strict`, `Path=/` và `Secure` trong production. Trình duyệt giữ cookie. Dùng `GET /auth/me` để khôi phục phiên khi tải trang và xử lý `mustChangePassword` nếu BE yêu cầu. `POST /auth/logout` thu hồi phiên và xóa cookie.
2. Cho browser gọi một đường dẫn cùng origin, ví dụ `/api/apro/...`. Nếu dùng Next route handler hoặc dev proxy, chuyển `Cookie` sang Nest và chuyển từng `Set-Cookie` từ Nest về browser với thuộc tính gốc. Giữ nguyên HTTP method, status và body, kể cả phản hồi lỗi và tải tệp. Dùng `credentials: 'same-origin'` phía browser. Nếu kiến trúc của Quân thực sự cần gọi cross-origin, phải chốt CORS với nhóm BE và kiểm tra quy tắc cookie trên môi trường đó. `/api/...` ở preview là URL nội bộ FE. Các URL trong bảng dưới là route Nest, hiện dùng trực tiếp ở gốc.
3. Sau login, lấy `GET /employee-assignments/me` và `GET /employee-assignments/me/access` để có danh sách phân công và vai trò/quyền trên từng phân công. Hai API này dùng cookie để xác định người dùng. Chọn một phân công có thể thao tác (`canAct`). Có thể tự chọn phân công chính khi hợp lệ nếu UI chưa có lựa chọn đã lưu. Dùng `employeeAssignmentId` của phân công đó cho `X-Employee-Assignment-Id` ở các API nghiệp vụ yêu cầu ngữ cảnh.
4. `userId` nhận diện tài khoản, `employeeId` là tham số route hồ sơ, `employeeAssignmentId` là phân công đang thao tác. `requestId` nhận diện đơn còn `taskId` nhận diện nhiệm vụ duyệt. Lấy từng ID từ đúng API. Dùng quyền/phạm vi BE trả về cho UI và để guard của BE quyết định quyền ở mỗi request. Ví dụ, `REQUEST_CREATE` và `REQUEST_SUBMIT` phục vụ thao tác của Hà, `REQUEST_APPROVE` và `REQUEST_REJECT` phục vụ thao tác của người được giao nhiệm vụ. `FORM_REVIEW`, `FORM_MANAGE` và `AUDIT_LOG_VIEW` còn cần đúng phạm vi đơn vị. Cookie hoặc token phiên không được đưa vào localStorage hay log.
5. Khi đổi phân công, hủy các lần tải cũ hoặc bỏ kết quả đến muộn, làm mới danh sách mẫu, đơn, hàng chờ và chuông bằng header mới. Kiểm tra lần nữa khi bấm hành động từ tab cũ. Khi logout hoặc hết phiên, xóa lựa chọn, dữ liệu cá nhân và timer polling. Khi BE trả `403`, báo đúng lỗi hoặc yêu cầu chọn lại phân công, tránh tự đưa người dùng về trang đăng nhập.

Ví dụ browser gọi cùng origin. Đây là tiền tố ví dụ cho adapter của Quân.

```ts
const response = await fetch('/api/apro/approval-tasks/inbox', {
  credentials: 'same-origin',
  headers: { 'X-Employee-Assignment-Id': selectedAssignmentId },
  cache: 'no-store',
  signal,
})
```

## Các API chính trên main

Kiểm tra DTO và kiểu trả về trước khi gắn vào UI. Dùng một lớp API chung. Đọc cả phản hồi thành công dạng `{ data: ... }` lẫn cấu trúc riêng theo endpoint. Với lỗi, ưu tiên `message` tiếng Việt của BE và ánh xạ `errors[].field` nếu có. Thường gặp `401` hết phiên, `400` dữ liệu/header sai, `403` thiếu quyền hoặc sai phạm vi, `404` không có hoặc không được xem tài nguyên, `409` dữ liệu đã đổi hoặc thao tác xung đột. Giữ nội dung form khi gửi lỗi.

### Tài khoản, cơ cấu và phân quyền

| Việc cần nối | API Nest |
| --- | --- |
| Đăng nhập, xem phiên, đăng xuất | `POST /auth/login` · `GET /auth/me` · `POST /auth/logout` |
| Đổi và đặt lại mật khẩu | `POST /auth/password` · `POST /auth/forgot-password` · `POST /auth/reset-password` |
| Phân công và quyền của tôi | `GET /employee-assignments/me` · `GET /employee-assignments/me/access` |
| Nhân viên và cấp tài khoản | `GET /employees` · `GET /employees/:employeeId` · `GET /users/provisioning-options` · `POST /users` · `PATCH /users/:userId/status` |
| Phân công | `GET /employee-assignments/options` · `GET /employee-assignments/history?userId=…` · `POST /employee-assignments/primary` · `POST /employee-assignments/concurrent` · `PATCH /employee-assignments/:assignmentId/manager`, `/end` hoặc `/transfer` |
| Tổ chức | `GET /organization/units` · `GET /organization/positions` · `GET /organization/chart`. Tạo, sửa và đổi trạng thái đi qua các route tương ứng của `/organization/units` và `/organization/positions`. |
| Vai trò và quyền | `GET /system-roles` · `GET /system-roles/permissions` · `GET /system-roles/permissions/catalog` · `POST /system-roles` · `PATCH /system-roles/:systemRoleId` · `PATCH /system-roles/:systemRoleId/status` |
| Cấp và thu hồi vai trò theo phân công | `GET` hoặc `POST /employee-assignments/:employeeAssignmentId/role-assignments` · `PATCH /employee-assignments/:employeeAssignmentId/role-assignments/:roleAssignmentId/revoke` |

Cấp tài khoản đi qua `POST /users` với `USER_CREATE`. Luồng OTP có phản hồi chung để bảo vệ thông tin tài khoản. Dùng tên người, chức danh và đơn vị cho người dùng nhận biết. Các UUID dùng làm khóa và điều hướng.

### Mẫu biểu và quy trình

| Việc cần nối | API Nest |
| --- | --- |
| Danh mục mẫu để điền đơn | `GET /form-templates/active` · `GET /form-templates/active/:id` |
| Tạo và sửa mẫu | `GET /form-templates/target-units` · `GET /form-templates/drafts` · `GET /form-templates/drafts/:id` · `POST /form-templates` · `PUT /form-templates/drafts/:id` · `DELETE /form-templates/drafts/:id` |
| Gửi kiểm duyệt hoặc xuất bản trực tiếp | `POST /form-templates/drafts/:id/submit` · `POST /form-templates/drafts/:id/publish` |
| Hàng chờ kiểm duyệt mẫu | `GET /form-templates/review-queue` · `GET /form-templates/review-queue/:id` · `POST /form-templates/:id/review` |
| Quản lý, lịch sử, phiên bản mẫu | `GET /form-templates/manage` · `GET /form-templates/manage/:id/history` · `GET /form-templates/manage/:id/revisions` · `GET /form-templates/manage/:id/revisions/:version` · `PATCH /form-templates/:id/deactivate` · `PATCH /form-templates/:id/reactivate` |
| Sửa mẫu đã công bố | `POST` để tạo, `GET` để xem, `PUT` để lưu hoặc `DELETE` để bỏ tại `/form-templates/manage/:id/working-draft`. Thêm `/submit` hoặc `/publish` bằng `POST`. |
| Danh sách, chi tiết và tạo workflow | `GET /workflows?formTemplateId=…` · `GET /workflows/:workflowId` · `POST /workflows` |
| Thay đổi workflow | `POST /workflows/:workflowId/steps` · `PATCH /workflows/:workflowId/steps/:stepId` · `DELETE /workflows/:workflowId/steps/:stepId` · `PATCH /workflows/:workflowId/steps/order` · `PUT /workflows/:workflowId/steps/:stepId/conditions` · `PATCH /workflows/:workflowId/activate` · `POST /workflows/:workflowId/drafts` |

Đơn vị áp dụng của mẫu bao gồm đơn vị đó và các đơn vị con. Hiển thị nhà quản lý hoặc người có quyền kiểm duyệt đúng phạm vi theo BE. Workflow gắn với cặp `formTemplateId` và `templateVersion`. Khi template lên bản mới, hiển thị chính xác phiên bản mẫu của từng workflow và phiên bản hiện hành. Tách giao diện cấu hình người duyệt khỏi điều kiện chạy bước. Cho người dùng thường tập trung vào nội dung mẫu và nội dung đơn. Hiện phiên bản ở màn quản lý hoặc nhật ký có quyền xem.

### Đơn và tệp theo vòng gửi

| Việc cần nối | API Nest và dữ liệu chính |
| --- | --- |
| Mở màn điền mới | `GET /form-templates/active/:id` lấy các trường và phiên bản công bố. Mở form ở FE ngay. |
| Tạo, xem và lưu nháp | `POST /requests` với `{ formTemplateId, templateVersion, values? }` · `GET /requests/drafts` · `GET /requests/:requestId/draft` · `PATCH /requests/:requestId/draft` với `{ expectedDraftVersion, values }` |
| Gửi mới trực tiếp | `POST /requests/submit` với `{ formTemplateId, templateVersion, values, requestId? }`, trả `201`. Nếu sử dụng `requestId` cho lần gửi, giữ cùng khóa khi retry cùng payload. |
| Gửi nội dung đang sửa của đơn nháp | `POST /requests/:requestId/submit` với `{ expectedDraftVersion, values? }`, trả `200`. Dùng `draftVersion` mới nhất mà màn hình đã đọc/lưu. |
| Đơn đã gửi và tiến trình | `GET /requests/submitted` · `GET /requests/:requestId/submitted` · `GET /requests/:requestId/progress` · `GET /requests/:requestId/submissions/:round` |
| Hủy và nhật ký | `PATCH /requests/:requestId/cancel` với `{ expectedStatus: 'DRAFT' \| 'PENDING' }` · `GET /requests/:requestId/audit-logs`, yêu cầu `AUDIT_LOG_VIEW` theo phạm vi |
| Gửi mới hoặc tạo nháp kèm tệp | `POST /requests/submit-with-attachments` · `POST /requests/drafts-with-attachments`. Multipart có trường `payload` là JSON dạng chuỗi và trường `files`, lặp `files` cho nhiều tệp. |
| Quản lý tệp ở nháp đã có | `POST /requests/:requestId/attachments`, multipart với `payload` chứa `expectedDraftVersion` · `DELETE /requests/:requestId/attachments/:attachmentId`, JSON có `expectedDraftVersion` |
| Tải tệp | Nháp `GET /requests/:requestId/attachments/:attachmentId`. Người nộp xem theo vòng `GET /requests/:requestId/submissions/:round/attachments/:attachmentId`. Người duyệt dùng `GET /approval-tasks/:taskId/attachments/:attachmentId`. |

Tệp hỗ trợ PDF, PNG và JPEG, tối đa 5 tệp trong bản làm việc và 2 MiB mỗi tệp. Khi dùng `FormData`, để browser tự đặt boundary; proxy phải chuyển cả request body và header multipart. Dùng đúng URL theo ngữ cảnh khi mở tệp. Sau khi gửi, hiển thị snapshot của vòng đã gửi. Số ngày nghỉ là trường tự tính theo cấu hình của mẫu, bao gồm ngày bắt đầu và kết thúc hợp lệ, bỏ thứ Bảy, Chủ nhật. FE xem trước, BE tính khi gửi và lưu kết quả theo vòng. Hiển thị lỗi ngay cạnh trường nếu ngày kết thúc trước ngày bắt đầu.

Tại đơn đã bị từ chối, nút tạo từ đơn cũ mở một đơn mới điền sẵn các trường còn tương thích với mẫu đang dùng. Lịch sử đơn gốc giữ nguyên. Tại màn task, hiện hai thao tác **Duyệt** và **Từ chối** theo yêu cầu UI hiện hành. Dữ liệu vòng duyệt cũ vẫn đọc được theo trạng thái BE trả.

### Hàng chờ duyệt và chuông

| Hành động | API Nest và dữ liệu chính |
| --- | --- |
| Hàng chờ | `GET /approval-tasks/inbox` theo phân công, dùng `taskId` của mỗi hàng để mở chi tiết |
| Chi tiết | `GET /approval-tasks/:taskId`, hiển thị dữ liệu đã gửi, người nộp, đơn vị, thời hạn và hành động được phép |
| Duyệt | `POST /approval-tasks/:taskId/approve` với `{ comment? }` |
| Từ chối | `POST /approval-tasks/:taskId/reject` với `{ reason }` |
| Chuông | `GET /notifications`, trả `{ data, unreadCount }`. Mỗi mục có `id`, `type`, `title`, `message`, `requestId`, `approvalTaskId`, `createdAt` và `readAt`. |
| Đánh dấu đã đọc | `PATCH /notifications/:notificationId/read`, trả `200`. Gọi lại giữ nguyên `data.readAt`. |

- Sau khi biết phân công hiện tại, tải chuông ngay. Poll mỗi 5 giây khi tab đang hiển thị. Tải ngay khi tab trở lại, cửa sổ được focus hoặc đổi phân công. Dọn timer và event listener đúng vòng đời. Gộp hai sự kiện tải gần nhau và bỏ kết quả của phân công cũ nếu đến muộn.
- Phản hồi đầu của mỗi phân công cập nhật danh sách/badge và đặt mốc cho toast. Với các lần sau, hiện toast khi có `APPROVAL_REQUIRED` mới, mỗi `notification.id` tối đa một lần trong phiên của tab và phân công đó. Các thông báo cũ vẫn xem được trong chuông. Mở thông báo giao việc bằng `approvalTaskId`. Thông báo kết quả có thể mở chi tiết đơn bằng `requestId`.
- Khi mở một mục, gọi đánh dấu đã đọc theo ID thông báo, rồi đồng bộ badge từ API. Sau duyệt/từ chối, làm mới chi tiết và hàng chờ. Với quy trình nhiều bước, lấy trạng thái mới của đơn và bước đang chạy từ BE. Quyết định thành công của một người có thể mới hoàn tất task của người đó.
- Hiển thị họ tên, chức danh, đơn vị và trạng thái của người duyệt do BE trả trong `currentStep.assignees` hoặc trong dữ liệu tiến trình tương ứng. Dùng bản chụp và thông tin của đúng vòng khi xem lịch sử.

## Ca bắt buộc Hà gửi đơn → Dũng duyệt

Dùng ba phiên trình duyệt tách biệt hoặc ba browser context. Hai tab cùng profile và cùng origin sẽ dùng chung cookie.

1. **An chuẩn bị.** Đăng nhập, chọn phân công quản trị. Chọn mẫu nghỉ phép đã công bố trong phạm vi Hà và xác nhận có workflow active cho đúng phiên bản mẫu. Để ca kiểm thử có kết quả rõ ràng, có thể tạo mẫu riêng với đúng một bước `DIRECT_MANAGER`, chế độ `ALL`. Lấy ID của mẫu, phiên bản từ response publish và ID của workflow từ response create.
2. **Hà gửi.** Chọn phân công Phòng CNTT. Vào Đơn từ → chọn mẫu nghỉ phép, điền 04/12/2026 đến 08/12/2026. Mẫu có cấu hình `WEEKDAYS` phải hiện **3 ngày làm việc**. Mở sẵn chuông ở phiên Dũng để lần tải đầu có mốc trước khi Hà gửi. Hà bấm **Gửi đơn** ngay, kỳ vọng `201` từ `POST /requests/submit`, chi tiết đơn ở trạng thái chờ duyệt, bước hiện tại hiển thị Dũng với chức danh và đơn vị nếu API trả dữ liệu đó.
3. **Dũng nhận.** Giữ phiên Dũng ở phân công quản lý đúng. Khi tab đang hiển thị, kỳ vọng chuông xuất hiện thông báo mới trong một chu kỳ polling cộng độ trễ request. Chờ thêm hai chu kỳ và xác nhận chỉ hiện một toast cho thông báo đó. Thử quay lại tab để xác nhận tải ngay. So `approvalTaskId` trong chuông với `taskId` trong hàng chờ.
4. **Dũng mở và duyệt.** Bấm thông báo, kiểm tra mở đúng task và đúng đơn của Hà. Xác nhận nội dung, 3 ngày làm việc, thời hạn và quyền duyệt. Bấm **Duyệt**, kỳ vọng `200`, task `APPROVED`, task rời hàng chờ. Với workflow một bước, đơn chuyển `APPROVED`.
5. **Hà thấy kết quả.** Mở lại Đơn đã gửi và Tiến trình. Xác nhận tên người duyệt, trạng thái chấp thuận, snapshot và dữ liệu vòng gửi giữ đúng. Nếu quyền và dữ liệu seed sẵn sàng, mở chuông và xác nhận có `REQUEST_APPROVED` cho chính phân công đã gửi.
6. **Ca biên.** Kiểm tra logout/mất cookie trả `401`, thiếu hoặc sai header ở API yêu cầu ngữ cảnh bị từ chối, Dũng đổi phân công thì không thấy task của phân công cũ, Chi không mở hoặc duyệt được task của Dũng. Khi bấm lại trên tab cũ, giữ thông báo đúng của BE. Với approve gửi lại cùng góp ý có thể nhận `200` idempotent, đổi góp ý sau khi đã xử lý nhận `409`. Kiểm tra `readAt` giữ nguyên khi PATCH hai lần. Thử ngày đảo ngược, lưu nháp rồi gửi, tệp đúng vòng và tải tệp dưới phân công khác.

Payload mẫu để tạo fixture mới. Nếu mã đã tồn tại, đổi `code` trước khi tạo.

```json
{
  "code": "FE_E2E_NGHI_PHEP",
  "name": "Đơn xin nghỉ phép - kiểm thử tích hợp",
  "fields": [
    { "key": "leave_from", "label": "Ngày bắt đầu", "type": "DATE", "isRequired": true },
    { "key": "leave_until", "label": "Ngày kết thúc", "type": "DATE", "isRequired": true }
  ],
  "leaveDaysConfig": {
    "startFieldKey": "leave_from",
    "endFieldKey": "leave_until",
    "method": "WEEKDAYS"
  }
}
```

| Thứ tự | Request | Body mẫu |
| --- | --- | --- |
| 1 | An `POST /form-templates` | JSON mẫu trên. Kiểm tra đơn vị đích là Công ty A hoặc Phòng CNTT, dùng `targetOrganizationalUnitId` từ API nếu cần chỉ định. |
| 2 | An `POST /form-templates/drafts/:id/publish` | `{ "expectedVersion": 1 }` cho bản nháp mới chưa qua lần sửa |
| 3 | An `POST /workflows` | `{ "formTemplateId": "<id mẫu>", "templateVersion": 1 }` |
| 4 | An `POST /workflows/:workflowId/steps` | `{ "name": "Quản lý trực tiếp duyệt", "mode": "ALL", "approverRules": [{ "type": "DIRECT_MANAGER" }] }` |
| 5 | An `PATCH /workflows/:workflowId/activate` | API không yêu cầu body. |
| 6 | Hà `POST /requests/submit` | `{ "formTemplateId": "<id mẫu>", "templateVersion": 1, "values": { "leave_from": "2026-12-04", "leave_until": "2026-12-08" } }` |
| 7 | Dũng `POST /approval-tasks/:taskId/approve` | `{ "comment": "Đã kiểm tra lịch nghỉ" }` |

Đối chiếu các ca có sẵn tại [gửi đơn và khởi tạo workflow](../backend/src/requests/requests/start-workflow-on-submit.http), [hàng chờ](../backend/src/workflow-execution/requests/approval-inbox.http), [duyệt](../backend/src/workflow-execution/requests/approve-task.http), [chuông](../backend/src/notifications/requests/get-notifications.http), [đánh dấu đã đọc](../backend/src/notifications/requests/mark-notification-read.http) và [Supertest luồng đơn](../backend/test/request-drafts.local-spec.ts). Với test có ghi DB, dùng database local riêng cho test, migrate và seed trước. Chạy lệnh build và test trong FE của Quân, rồi chạy ca browser thật trên UI đó với API Nest trước khi chốt. Ca chạy trên bản preview chỉ dùng đối chiếu hành vi. Ghi kết quả từng ca và lỗi còn lại nếu có.

Ví dụ chạy bộ Supertest luồng đơn từ `backend/` sau khi cấu hình, migrate và seed **database test riêng**. Cấu hình Jest mặc định của lệnh `npm run test:e2e` chưa chọn các file `.local-spec.ts`, nên cần chỉ rõ regex cho ca này.

```bash
npm run test:e2e -- --runInBand --testRegex 'request-drafts[.]local-spec[.]ts$'
```

## Commit FE theo ngày giờ lịch sử của timeline

Đặt ngày giờ cho **các commit FE mới** về mốc lịch sử của module tương ứng. Dùng timeline tháng 10–12/2026 đã ghi trong lịch sử Apro. Ví dụ phần chuông thuộc M07 ngày **23/11/2026**. Ngày thực hiện tích hợp có thể được ghi riêng trong báo cáo kiểm thử.

1. Ưu tiên mốc cụ thể nhóm đã giao. Khi chỉ có mốc module, dùng bảng dưới đây và đối chiếu commit BE tương ứng trên `origin/main`. Chọn giờ sau mốc BE của chức năng cùng ngày và giờ tăng dần cho các commit cùng module. Ghi lại giờ đã chọn trong bàn giao.
2. Nếu một nhóm thay đổi gồm các tính năng thuộc nhiều ngày, tách commit theo chức năng để mỗi nhóm có đúng mốc. Ví dụ gửi đơn M05 và tệp đính kèm theo vòng có hai mốc riêng.
3. Đặt **cả** `GIT_AUTHOR_DATE` và `GIT_COMMITTER_DATE` cùng một thời điểm với múi giờ `+0700`. Kiểm tra hai giá trị sau commit. Lịch sử và ngày giờ đã có trên `main` được giữ nguyên. Ngày GitHub merge PR do GitHub ghi riêng.

| Hạng mục FE | Mốc lịch sử tham chiếu (+07) | Tiêu đề commit gợi ý |
| --- | --- | --- |
| Đăng nhập, kiểm tra phiên, đăng xuất | M01 từ 12/10/2026. Đăng xuất BE ở `278d114` lúc 17:30. | `feat: connect account session` |
| Chọn phân công, tổ chức và quản lý vai trò | M02, dùng mốc của từng chức năng trong tháng 10/2026. Nhóm tạo/sửa vai trò dùng ngày 20/10, đối chiếu `5384b95` lúc 09:40. | `feat: connect assignment context and roles` |
| Mẫu đã công bố và quản lý mẫu | M03 ngày 28/10/2026, đối chiếu `04c7db8` lúc 21:05 cho luồng phiên bản. | `feat: connect published form templates` |
| Tạo, quản lý và kích hoạt quy trình | M04 ngày 02–04/11/2026, đối chiếu `909966e` ngày 04/11 lúc 10:10 nếu có tạo nháp từ quy trình đang dùng. | `feat: connect approval workflows` |
| Nháp, gửi, xem và hủy đơn | M05 ngày 09/11/2026, đối chiếu `58f0596` lúc 16:30 nếu gom cả hủy đơn. | `feat: connect request drafts and submissions` |
| Hàng chờ, duyệt/từ chối, tiến trình và quyền cá nhân theo phân công | M06 ngày 16/11/2026. Tiến trình ở `1b412eb` lúc 13:15, API xem quyền từng phân công ở `9d88029` lúc 14:45. | `feat: connect approval tasks and request progress` |
| Chuông và ca Hà gửi → Dũng duyệt | M07 ngày 23/11/2026, đối chiếu `a985aa8` lúc 16:00. | `feat: connect approval notifications` · `test: cover the request approval flow` |
| Tệp theo vòng gửi và thông tin người duyệt đã bổ sung | Ngày 08/12/2026, tệp ở `b847503` lúc 23:30 và thông tin người duyệt ở `59468d6` lúc 23:50. | `feat: connect attachments and approval assignees` |

Ví dụ đặt commit tích hợp chuông về **23/11/2026 lúc 16:15 +07**. Dùng giờ nhóm đã chốt nếu có, hoặc chọn giờ phù hợp theo các mốc ở trên.

```bash
git status --short
# Chọn các thay đổi thuộc phần chuông. Stage riêng các file mới đã rà.
git add -p -- frontend/
git diff --cached --stat
git diff --cached --check

APRO_COMMIT_TIME='2026-11-23 16:15:00 +0700'
GIT_AUTHOR_DATE="$APRO_COMMIT_TIME" GIT_COMMITTER_DATE="$APRO_COMMIT_TIME" \
  git commit -m "feat: connect approval notifications"

git log -1 --format='%h%nAuthor:    %aI%nCommitter: %cI%n%s'
```

Gom theo luồng kiểm thử được. Dùng tiêu đề ngắn theo Conventional Commits, không thêm mã task vào tiêu đề. Giữ `.env` thật, mật khẩu seed, cookie, bản build và dependency ngoài Git. Trước khi giao, báo nhánh, SHA và giờ từng commit, đường dẫn FE của Quân trong Apro, lệnh chạy, danh sách màn đã dùng API thật và kết quả build/test. Báo kết quả ca Hà → Dũng trên UI của Quân, có đối chiếu đúng task. Với màn còn dùng demo hoặc thiếu API, ghi tên màn, phần còn thiếu và bằng chứng kiểm tra.
