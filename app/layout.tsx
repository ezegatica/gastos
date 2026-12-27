import { Analytics } from '@vercel/analytics/react';
import type { Metadata, Viewport } from 'next';
import { Noto_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppToaster } from '@/components/app-toaster';
import { SwRegister } from '@/components/sw-register';
import { ThemeProvider } from '@/components/theme-provider';
import './globals.css';

const notoSans = Noto_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans',
  display: 'swap'
});

export const metadata: Metadata = {
  title: 'Gastos',
  description: 'Gastos compartidos de viaje',
  applicationName: 'Gastos',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Gastos'
  },
  icons: {
    icon: [
      { url: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512x512.png', sizes: '512x512', type: 'image/png' }
    ],
    apple: '/icon-192x192.png'
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F6F4' },
    { media: '(prefers-color-scheme: dark)', color: '#121611' }
  ]
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-AR" suppressHydrationWarning>
      <body className={`${notoSans.variable} font-sans min-h-dvh bg-background text-foreground`}>
        <ThemeProvider>
          {children}
          <AppToaster />
          <SwRegister />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
