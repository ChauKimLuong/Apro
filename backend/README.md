## Thư cấp tài khoản và mã khôi phục mật khẩu

Chạy các lệnh dưới đây từ `Apro/backend`. Cấu hình mặc định dùng Mailpit trên máy cục bộ. Mở [hộp thư QA](http://127.0.0.1:8025) để xem thư thử nghiệm.

### Kết nối Gmail

1. Bật Xác minh 2 bước, sau đó tạo [mật khẩu ứng dụng Google](https://myaccount.google.com/apppasswords) riêng cho Apro. Xem [hướng dẫn Google](https://support.google.com/accounts/answer/185833?hl=vi) nếu tài khoản không có tùy chọn này.
2. Chạy `npm run mail:gmail` trong terminal riêng trên máy chạy backend. Nhập địa chỉ gửi, URL đăng nhập và mật khẩu ứng dụng khi được hỏi. Chỉ dùng `http://127.0.0.1:3000/login` nếu người nhận mở thư ngay trên máy chạy Apro. Dùng URL HTTPS của frontend khi người nhận dùng thiết bị khác.
3. Công cụ xác thực qua [Gmail SMTP](https://developers.google.com/workspace/gmail/imap/imap-smtp) trên cổng 465 với TLS. Khi thành công, công cụ lưu thông tin vào `.env` cục bộ và cho phép gửi một thư thử đến chính người gửi. Giữ riêng tệp này, không đưa vào Git hoặc bộ minh chứng.
4. Khởi động lại backend. Chạy `npm run mail:verify` để kiểm tra kết nối và xác thực mà không gửi thư. Khi cấp tài khoản, `emailDelivery=SENT` cho biết máy chủ SMTP đã nhận thư. Kiểm tra cả thư rác nếu người nhận chưa thấy thư.

### Kiểm thử

- Chạy `npm run test:mail` để kiểm tra cấu hình, TLS và mẫu thư. Chạy `npm run seed:f01` trên database QA đã chuẩn bị rồi `npm run test:f01:coverage` để kiểm tra luồng tài khoản và OTP. Jest luôn dùng Mailpit, kể cả khi đã cấu hình Gmail.
- Khi quay lại Mailpit, đặt `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_FROM=no-reply@apro.test`, để trống `SMTP_USER` và `SMTP_PASS` rồi khởi động lại backend.

## Ảnh đại diện và tệp đính kèm

Ảnh đại diện mới được nén thành WebP 320 × 320 và lưu trong `user_avatars`. Ảnh cũ có khóa đường dẫn vẫn đọc từ thư mục cũ hoặc Cloudinary cho đến khi chủ tài khoản đổi ảnh. Giữ lại nguồn ảnh cũ nếu còn tài khoản tham chiếu. Ảnh giao diện công khai dùng cấu hình riêng của frontend.

Khi nâng cấp, sao lưu PostgreSQL và dừng bản backend cũ trước khi chạy `npx prisma migrate deploy`. Migration khóa bảng `request_attachments`, sao chép nội dung vào `attachment_blobs` và so sánh từng tệp trong cùng giao dịch trước khi bỏ cột cũ. Cần đủ dung lượng trống cho bản sao và nhật ký giao dịch. Chạy `npx prisma generate`, `npm run build` rồi khởi động backend mới. Bản backend cũ cần schema cũ để tải tệp.

Giới hạn hiện tại là 5 tệp đang dùng trên mỗi đơn, tối đa 2 MiB mỗi tệp PDF, PNG hoặc JPEG. Hạn mức đơn vị tính theo tổng dung lượng tệp kể cả lịch sử. Cột Tiết kiệm chỉ tính dữ liệu trùng trong cùng đơn vị, không bao gồm ảnh đại diện hoặc chi phí chỉ mục PostgreSQL.

Để chạy bộ kiểm thử `request-drafts.local-spec.ts`, dùng database kiểm thử riêng, trống, đã chạy migration và `node --env-file=.env prisma/seed-provisioning.cjs` sau khi build. Bộ kiểm thử dùng các tài khoản với quyền khác nhau và tự tạo lịch ủy quyền. Không chạy trên dữ liệu đang sử dụng hoặc sau khi cấp REQUESTER hàng loạt.

## Ủy quyền, thời hạn và trao đổi

Chạy Prisma migrate deploy, generate, npm run build và npm run seed:catalog trước khi khởi động bản cập nhật. Phân công REQUEST_APPROVER có thêm TASK_DELEGATE. SYSTEM_ADMIN có METRICS_VIEW và SLA_OPERATE. SLA_VIEWER chỉ dùng để xem báo cáo theo phạm vi được cấp.

Lịch ủy quyền có hiệu lực từ thời điểm bắt đầu đến trước thời điểm kết thúc, tối đa 90 ngày. Người giao cần quyền duyệt và ủy quyền với đơn vị của người gửi. Người nhận có thể là quản lý cùng đơn vị với người giao (LEADER, MANAGER, EXECUTIVE), người có quyền duyệt hoặc người có TASK_RECEIVE trong phạm vi đơn. Quản trị viên có thể cấp vai trò DELEGATION_RECIPIENT cho người đủ điều kiện. Vai trò này chỉ cho phép nhận việc. Người nhận không được tự duyệt đơn của mình hoặc nhận hai nhiệm vụ trên cùng một bước. Nhiệm vụ giữ nguyên ID, hạn, bước và liên kết lịch sau chuyển. Tác vụ mỗi phút xử lý nhiệm vụ chờ. Hết hạn hoặc thu hồi lịch không hoàn tác các lần chuyển đã thực hiện. Hệ thống kiểm tra lại điều kiện của cả hai phân công trước khi quyết định. Từ chối và trả bổ sung cần quyền REQUEST_REJECT của người giao. Nhật ký lưu sự kiện chuyển và sự kiện quyết định riêng, có mã lịch, công việc, hai phân công, tên tại thời điểm chuyển, số vòng, bước và nhận xét. Người giao mở Lịch sử giao việc trong trang Ủy quyền phê duyệt. Người nhận mở Lịch sử duyệt thay trong Hộp phê duyệt.

Báo cáo lấy các lượt bước theo thời điểm bắt đầu, loại lượt bị hủy hoặc bỏ qua. Trung bình và p95 tính các lượt hoàn tất. Chỉ lượt có SLA mới tính vào tỷ lệ đúng hạn. Dashboard dùng thời gian từ lần gửi gần nhất đến quyết định cuối cùng trên đơn cá nhân.

Trao đổi trong đơn dành cho người gửi và người xử lý có quyền ở các vòng duyệt. Tin nhắn tối đa 1.000 ký tự, người dùng bấm Làm mới để lấy tin mới.

## Đồng bộ danh mục local

Sau khi chạy migration và `npm run build`, dùng `npm run seed:catalog` để bổ sung các đơn vị, chức danh, mẫu dựng sẵn, quyền và vai trò mặc định. Lệnh đồng bộ tên, mô tả và bổ sung quyền còn thiếu của vai trò chuẩn. Vai trò tùy chỉnh và các phân công hiện có được giữ nguyên. Lệnh không tạo tài khoản, không đặt lại mật khẩu và không tạo lịch sử nghiệp vụ giả.

Sau khi build và đồng bộ danh mục, chạy `npm run seed:requesters` để bổ sung REQUESTER cho phân công chính đang hiệu lực thuộc loại OFFICIAL. Lệnh giữ nguyên các quyền đã hết hạn hoặc bị thu hồi, bỏ qua vai trò bị tắt hoặc có bộ quyền khác mặc định.

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## AI tạo bản nháp mẫu đơn

Đặt `GEMINI_API_KEY` trong môi trường của backend hoặc trong `backend/.env`. Model mặc định là `gemini-3.5-flash-lite`. Có thể chọn model bằng `GEMINI_FORM_MODEL`.

Gọi `POST /form-templates/ai-draft` với phiên đăng nhập và header `X-Employee-Assignment-Id` của phân công có quyền `FORM_CREATE`. API nhận ba dạng yêu cầu.

| Thao tác | Nội dung JSON |
| --- | --- |
| Tạo mẫu | `{ "message": "Gợi ý mẫu đề nghị cấp lại mật khẩu" }` |
| Trả lời câu hỏi làm rõ | `{ "message": "Mẫu xin nghỉ phép", "previousMessage": "Tạo mẫu có ngày bắt đầu và ngày kết thúc" }` |
| Chỉnh bản nháp đang soạn | `{ "message": "Thêm ngày cần sử dụng", "currentDraft": { "name": "Đề nghị mua thiết bị", "fields": [{ "key": "item", "label": "Tên thiết bị", "type": "TEXT", "isRequired": true, "options": [] }] } }` |

Kết quả nằm trong `data`. Trạng thái `draft` đi kèm `draft` và `notes` để xem trước, còn `needs_clarification`, `out_of_scope` và `blocked` đi kèm `message`. `notes` là các yêu cầu cần cấu hình riêng, chẳng hạn công thức hoặc điều kiện bắt buộc. Sau khi người dùng xác nhận, giao diện gọi API lưu mẫu hiện có.

Mỗi lượt gửi riêng phần ngữ cảnh cần thiết. `currentDraft` dùng cấu trúc của mẫu đang mở gồm `name` và `fields`. Các trường đã có giữ `key` khi được tái sử dụng, còn backend sinh `key` cho trường mới. Khi trả lời câu hỏi làm rõ trong lúc chỉnh mẫu, có thể gửi cả `currentDraft` và `previousMessage`.

Thử endpoint với Gemini giả lập bằng `npm run test:e2e -- --runInBand ai-form-draft.e2e-spec.ts`.

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
