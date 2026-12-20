const { ConfigService } = require('@nestjs/config');
const { createTransport } = require('nodemailer');
const { mailSettings } = require('../src/mail/smtp');

async function verify() {
  const settings = mailSettings(new ConfigService());
  const transport = createTransport(settings.transport);
  try {
    await transport.verify();
    console.log(
      settings.mailpit
        ? 'Đã kết nối Mailpit cục bộ. Thư thử nghiệm chỉ đến Mailpit.'
        : 'Kết nối SMTP thành công. Chưa gửi thư.',
    );
  } finally {
    transport.close();
  }
}
verify().catch((err) => {
  const reasons = {
    EAUTH: 'Máy chủ từ chối đăng nhập. Kiểm tra SMTP_USER và SMTP_PASS.',
    ETIMEDOUT: 'Kết nối quá hạn. Kiểm tra máy chủ, cổng và mạng.',
    ECONNECTION:
      'Không kết nối được. Kiểm tra SMTP_HOST, SMTP_PORT và dịch vụ SMTP.',
    ETLS: 'Không thiết lập được TLS. Kiểm tra cổng và chứng chỉ.',
  };
  console.error(
    reasons[err.code] ||
      'Không xác minh được SMTP. Kiểm tra cấu hình gửi thư và APP_LOGIN_URL.',
  );
  process.exitCode = 1;
});
