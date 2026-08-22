import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import { SessionHydrator } from '@/components/session-hydrator';
import { DeviceConnectionProvider } from '@/hooks/use-device-connection';
import './globals.css';

const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: 'MIVA Exam Portal',
  description: 'Student Examination Portal for MIVA University.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#082339',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={manrope.variable}>
      <body className="font-sans antialiased min-h-screen bg-background">
        <DeviceConnectionProvider>
          <SessionHydrator />
          {children}
        </DeviceConnectionProvider>
      </body>
    </html>
  );
}
