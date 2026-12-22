import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Oswald } from 'next/font/google';
import './globals.css';
import PublicShell from '@/components/PublicShell';
import { prisma } from '@/lib/db';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { getThemeColors, DEFAULT_LIGHT_BG, DEFAULT_DARK_BG } from '@/lib/themeColors';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-jakarta',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
});

const oswald = Oswald({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-oswald',
  display: 'swap',
  fallback: ['ui-monospace', 'monospace'],
});

export async function generateMetadata(): Promise<Metadata> {
  let teamName = 'Mars FC';
  let logoVersion = '1';

  try {
    await ensureDbColumns().catch(() => null);
    const setting = await (prisma as any).systemSetting.findUnique({
      where: { id: 'default' },
    });
    if (setting) {
      if (setting.teamName) teamName = setting.teamName;
      if (setting.updatedAt) {
        logoVersion = new Date(setting.updatedAt).getTime().toString();
      } else if (setting.teamLogo) {
        logoVersion = Buffer.from(setting.teamLogo).toString('base64').slice(-8);
      }
    }
  } catch (e) {
    // fallback
  }

  const icoUrl = `/api/team-logo?format=ico&v=${logoVersion}`;
  const pngUrl = `/api/team-logo?v=${logoVersion}`;

  return {
    title: `${teamName} - Website Komunitas Sepakbola`,
    description: `Website resmi komunitas sepak bola ${teamName}. Informasi jadwal pertandingan, hasil laga, skuad pemain, statistik tim, dan berita klub terbaru.`,
    icons: {
      icon: [
        { url: icoUrl, type: 'image/x-icon' },
        { url: pngUrl, type: 'image/png' },
      ],
      shortcut: icoUrl,
      apple: pngUrl,
    },
    verification: {
      google: 'vRkFi6sss2BFLqgmFsbyxGQuT3p4arjTZ631pixiFFQ',
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let initialSettings: any = undefined;
  let themeMode: 'light' | 'dark' = 'light';
  let lightBgColor = DEFAULT_LIGHT_BG;
  let darkBgColor = DEFAULT_DARK_BG;
  try {
    await ensureDbColumns().catch(() => null);
    const [setting, colors] = await Promise.all([
      (prisma as any).systemSetting.findUnique({
        where: { id: 'default' },
      }),
      getThemeColors().catch(() => ({ lightBgColor: DEFAULT_LIGHT_BG, darkBgColor: DEFAULT_DARK_BG })),
    ]);
    lightBgColor = colors.lightBgColor;
    darkBgColor = colors.darkBgColor;
    if (setting) {
      themeMode = setting.themeMode === 'dark' ? 'dark' : 'light';
      initialSettings = {
        teamName: setting.teamName || 'TEAM',
        teamLogo: setting.teamLogo?.startsWith('data:') ? '/api/team-logo' : (setting.teamLogo || '/defaultteam.webp'),
        clubType: setting.clubType || 'SOCCER CLUB',
        playerDefaultPhoto: setting.playerDefaultPhoto || '/playertemplate.webp',
        loginWallpaper: setting.loginWallpaper,
        adminWallpaper: setting.adminWallpaper || '/stadium.webp',
        playerCardBg: setting.playerCardBg || '/bgprofil2.webp',
        matchCardBg: setting.matchCardBg || '/stadium.webp',
        teamStatsBg: setting.teamStatsBg || '',
        themeMode,
        lightBgColor,
        darkBgColor,
        isCommunityEnabled: setting.isCommunityEnabled !== false,
        showHeroOverlay: Boolean(setting.showHeroOverlay),
        heroTagline: setting.heroTagline || 'SOCCER CLUB',
        heroSubtitle: setting.heroSubtitle || 'Lebih dari sekadar sepak bola.',
        heroCtaText: setting.heroCtaText || 'LIHAT TIM',
      };
    }
  } catch (e) {
    // fallback if db connection fails during build
  }

  return (
    <html
      lang="id"
      data-theme={themeMode}
      className={`${jakarta.variable} ${oswald.variable}`}
      style={
        {
          '--light-page-bg': lightBgColor,
          '--dark-page-bg': darkBgColor,
        } as React.CSSProperties
      }
    >
      <head>
        <meta name="google-site-verification" content="vRkFi6sss2BFLqgmFsbyxGQuT3p4arjTZ631pixiFFQ" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Oswald:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
        <link
          rel="stylesheet"
          href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
        />
      </head>
      <body className="bg-slate-50 text-slate-900 min-h-screen flex flex-col antialiased selection:bg-blue-600 selection:text-white">
        <PublicShell initialSettings={initialSettings}>{children}</PublicShell>
      </body>
    </html>
  );
}
