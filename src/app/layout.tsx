import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import NextTopLoader from 'nextjs-toploader';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

export const metadata: Metadata = {
  title: { default: 'TAPP', template: '%s · TAPP' },
  description: 'Station stock, supplies and end-of-day reports for Tycoon Oil & Gas.',
  applicationName: 'TAPP',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'TAPP' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
};

// Zoom stays enabled (WCAG 1.4.4). Inputs are 16px so iOS does not auto-zoom on focus.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#8b0000',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        <NextTopLoader color="#8b0000" showSpinner={false} height={3} />
        {children}
        <Toaster position="top-center" toastOptions={{ duration: 4000, style: { borderRadius: 12, fontSize: 14 } }} />
      </body>
    </html>
  );
}
