import type { Metadata } from 'next';
import { Geist, JetBrains_Mono, Oswald } from 'next/font/google';
import { AuthProvider } from '@/lib/auth-context';
import { ToastProvider } from '@/components/toast';
import { Nav } from '@/components/nav';
import './globals.css';

const geist = Geist({
  variable: '--font-geist',
  subsets: ['latin'],
  display: 'swap',
});

const oswald = Oswald({
  variable: '--font-oswald',
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains',
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'ClinicBook — Book doctors in seconds',
  description: 'Find doctors, see live availability, book and pay for appointments online.',
  icons: { icon: '/logo.svg' },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geist.variable} ${oswald.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-dvh bg-black text-zinc-50">
        <AuthProvider>
          <ToastProvider>
            <Nav />
            <main>{children}</main>
            <footer className="border-t border-white/10">
              <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-3 px-4 py-8 sm:flex-row sm:items-center sm:px-6 lg:px-8">
                <p className="mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                  ClinicBook — care, booked in seconds
                </p>
                <p className="text-xs text-zinc-600">Demo build · mock payments · times shown in UTC</p>
              </div>
            </footer>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
