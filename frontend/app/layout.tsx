import type { Metadata } from 'next';
import localFont from 'next/font/local';
import '@fontsource-variable/inter';
import './globals.css';
import '@/components/shared/select.css';
import '@/features/theme/workspace-theme.css';
import { aproLogoUrl } from '@/config/public-media';
import { ThemeProvider } from '@/features/theme/theme-provider';
import { themeBootstrap } from '@/features/theme/theme-bootstrap';
import Providers from './providers';
const orvaFont = localFont({
  src: [
    { path: './fonts/BeVietnamPro-Regular.ttf', weight: '400', style: 'normal' },
    { path: './fonts/BeVietnamPro-Medium.ttf', weight: '500', style: 'normal' },
    { path: './fonts/BeVietnamPro-SemiBold.ttf', weight: '600', style: 'normal' },
    { path: './fonts/BeVietnamPro-Bold.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-orva',
  display: 'swap',
  preload: false,
});
export const metadata: Metadata = {
  title: 'Apro · Quản lý phê duyệt',
  applicationName: 'Apro',
  description: 'Không gian làm việc và phê duyệt nội bộ doanh nghiệp',
  icons: { icon: { url: aproLogoUrl, type: 'image/png', sizes: '549x549' } },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={orvaFont.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <ThemeProvider>
          <Providers>{children}</Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
