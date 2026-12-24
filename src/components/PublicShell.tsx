'use client';

import React, { Suspense, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Navbar from './Navbar';
import Footer from './Footer';
import PageLoader from './PageLoader';
import { ClubModeProvider } from '@/context/ClubModeContext';
import { SystemSettingProvider, SystemSettingData } from '@/context/SystemSettingContext';

/**
 * Membungkus Navbar, Footer & PageLoader dengan pengecekan path.
 * Halaman /admin/* tidak akan menampilkan Navbar & Footer publik dan tidak menggunakan wallpaper publik.
 */
export default function PublicShell({
  children,
  initialSettings,
}: {
  children: React.ReactNode;
  initialSettings?: Partial<SystemSettingData>;
}) {
  const pathname = usePathname();
  const isAdminPage = pathname.startsWith('/admin');

  // Catat kunjungan pengunjung publik (maks 1x per hari WIB per sesi browser)
  useEffect(() => {
    if (isAdminPage || typeof window === 'undefined') return;
    try {
      const todayKey = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const storageKey = `web_visit_tracked_${todayKey}`;
      if (window.sessionStorage.getItem(storageKey)) return;
      window.sessionStorage.setItem(storageKey, '1');
      fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: pathname || '/' }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // ignore storage/network errors
    }
  }, [isAdminPage, pathname]);

  return (
    <SystemSettingProvider initialSettings={initialSettings}>
      <ClubModeProvider>
        <Suspense fallback={null}>
          <PageLoader />
        </Suspense>
        <div
          className={
            !isAdminPage
              ? "min-h-screen flex flex-col cycling-main-bg"
              : "min-h-screen flex flex-col"
          }
        >
          {!isAdminPage && <Navbar />}
          <main className="flex-1">{children}</main>
          {!isAdminPage && <Footer />}
        </div>
      </ClubModeProvider>
    </SystemSettingProvider>
  );
}
