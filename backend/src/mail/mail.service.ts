import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';

import { mailSettings } from './smtp';

function escapeHtml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function template(
  title: string,
  message: string,
  code: string,
  note: string,
  loginUrl: string,
) {
  return `<!doctype html><html lang="vi"><body style="margin:0;background:#f4f7fa;font:16px/1.6 Arial,sans-serif;color:#183448">
  <div style="max-width:520px;margin:24px auto;background:white;padding:28px;border-top:4px solid #087663">
  <b style="color:#087663">APRO</b><h1 style="font-size:22px">${escapeHtml(title)}</h1>
  <p>${escapeHtml(message)}</p>
  <p style="font: bold 22px monospace;padding:16px;background:#edf5f4;overflow-wrap:anywhere">${escapeHtml(code)}</p>
  <p>${escapeHtml(note)}</p>
  <a style="color:#075989" href="${escapeHtml(loginUrl)}">Mở trang đăng nhập Apro</a>
  <p style="font-size:14px;color:#526273">Không chia sẻ thông tin trong thư này với bất kỳ ai.</p>
  </div></body></html>`;
}

@Injectable()
export class MailService {
  private readonly transporter: Transporter;
  private readonly from: string;
  private readonly loginUrl: string;
  readonly mailpit: boolean;

  constructor(config: ConfigService) {
    const settings = mailSettings(config);
    this.transporter = createTransport(settings.transport);
    this.from = settings.from;
    this.loginUrl = settings.loginUrl;
    this.mailpit = settings.mailpit;
  }

  async sendPasswordResetCode(to: string, otp: string): Promise<void> {
    const note =
      'Mã có hiệu lực trong 10 phút. Nếu bạn không yêu cầu đặt lại mật khẩu, hãy bỏ qua thư này.';
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: 'Mã đặt lại mật khẩu Apro',
      text: `Mã đặt lại mật khẩu của bạn là ${otp}. ${note} Không chia sẻ mã này với bất kỳ ai.`,
      html: template(
        'Đặt lại mật khẩu',
        'Nhập mã sau vào trang khôi phục mật khẩu đang mở.',
        otp,
        note,
        this.loginUrl,
      ),
    });
  }

  async sendEmployeeWelcome(
    to: string,
    fullName: string,
    temporaryPassword: string,
    validHours: number,
  ): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: 'Tài khoản Apro của bạn đã được cấp',
      html: template(
        'Tài khoản Apro của bạn đã sẵn sàng',
        `Chào ${fullName}, hãy đăng nhập bằng email ${to} và mật khẩu tạm dưới đây.`,
        temporaryPassword,
        `Mật khẩu tạm có hiệu lực trong ${validHours} giờ. Bạn cần đổi mật khẩu ngay sau khi đăng nhập. Nếu đã hết hạn, hãy chọn Quên mật khẩu.`,
        this.loginUrl,
      ),
      text: [
        `Chào ${fullName},`,
        '',
        'Tài khoản Apro của bạn đã sẵn sàng.',
        `Đăng nhập: ${this.loginUrl}`,
        `Email: ${to}`,
        `Mật khẩu tạm: ${temporaryPassword}`,
        '',
        `Mật khẩu tạm có hiệu lực trong ${validHours} giờ. Bạn cần đổi mật khẩu ngay sau khi đăng nhập.`,
        'Nếu mật khẩu tạm hết hạn, hãy chọn Quên mật khẩu trên trang đăng nhập.',
      ].join('\n'),
    });
  }
}
