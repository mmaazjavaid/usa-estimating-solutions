import type { Metadata, Viewport } from 'next';
import { Inter, Manrope } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';
import { PageGlowShell } from '@/components/ui/page-glow';
import { getSiteUrl } from '@/lib/site-url';

/**
 * Public pages are rendered once and served from cache (ISR) instead of on every request: the
 * per-request rendering of every page (and every bot hit) is what exhausted the hosting CPU quota.
 * Admin edits purge the cache immediately (`revalidatePublicSite` in `lib/cms-revalidate.ts`), so
 * new pages and nav links still appear right away. This time-based refresh is only a backstop
 * for data changed outside the admin (e.g. directly in MongoDB).
 */
export const revalidate = 86400;

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const manrope = Manrope({ subsets: ['latin'], variable: '--font-serif' });

export const metadata: Metadata = {
  // Makes every canonical / Open Graph URL absolute on the primary domain (relative canonicals
  // resolve against whichever host served the page — e.g. the www duplicate).
  metadataBase: new URL(getSiteUrl()),
  title:
    'USA Estimating Solutions - Professional Construction Estimating Services',
  description:
    'We provide professional construction estimating services and detailed material takeoff solutions. Bid smarter, price accurately, and win more work.',
  keywords: [
    'construction estimating',
    'material takeoff',
    'cost estimation',
    'construction takeoff',
    'bid estimation',
  ],
};

export const viewport: Viewport = {
  themeColor: '#000000',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${inter.variable} ${manrope.variable} font-sans antialiased`}
      >
        <PageGlowShell>{children}</PageGlowShell>
        <Analytics />
      </body>
    </html>
  );
}
