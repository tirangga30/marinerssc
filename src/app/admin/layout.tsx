'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import AdminMobileBottomNav from '@/components/admin/AdminMobileBottomNav';

/**
 * Admin Layout
 * Dynamically uses custom wallpapers configured via Team Management Portal,
 * with robust fallbacks for /admin/login and /admin dashboard panels.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/admin/login';

  const [loginWallpaper, setLoginWallpaper] = useState('/NYCOMP.webp');
  const [adminWallpaper, setAdminWallpaper] = useState('/stadium.webp');

  const fetchWallpapers = () => {
    fetch('/api/admin/system-settings')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          if (data.loginWallpaper) setLoginWallpaper(data.loginWallpaper);
          if (data.adminWallpaper) setAdminWallpaper(data.adminWallpaper);
        }
      })
      .catch((err) => console.warn('Failed to fetch admin wallpapers:', err));
  };

  useEffect(() => {
    fetchWallpapers();
    const handleUpdate = () => fetchWallpapers();
    window.addEventListener('system_settings_updated', handleUpdate);
    return () => window.removeEventListener('system_settings_updated', handleUpdate);
  }, []);

  if (isLoginPage) {
    return (
      <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden overscroll-none">
        {/* Stadium/Custom background photo for login */}
        <div
          className="fixed inset-0 bg-cover bg-center bg-no-repeat transition-all duration-700 pointer-events-none"
          style={{ backgroundImage: `url('${loginWallpaper}')`, zIndex: 0 }}
          aria-hidden="true"
        />
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(3,7,18,0.40) 0%, rgba(3,7,18,0.50) 50%, rgba(3,7,18,0.60) 100%)',
            zIndex: 1,
          }}
          aria-hidden="true"
        />
        <div className="relative flex flex-col h-full w-full overflow-hidden" style={{ zIndex: 10 }}>
          <main className="flex-1 h-full w-full overflow-hidden">{children}</main>
        </div>
      </div>
    );
  }

  const isLineupBuilder = /^\/admin\/matches\/[^/]+\/lineup/.test(pathname || '');

  return (
    <div className="relative min-h-screen bg-slate-50 sm:bg-slate-900 text-slate-900">
      {/* Stadium/Custom wallpaper for Desktop Admin Panel (mobile stays clean & calm for high contrast) */}
      <div
        className="hidden sm:block fixed inset-0 bg-cover bg-center bg-no-repeat pointer-events-none transition-all duration-700"
        style={{ backgroundImage: `url('${adminWallpaper || '/stadium.webp'}')`, zIndex: 0 }}
        aria-hidden="true"
      />
      {/* Translucent overlay for legibility on desktop */}
      <div
        className="hidden sm:block fixed inset-0 bg-slate-950/40 backdrop-blur-[1px] pointer-events-none"
        style={{ zIndex: 1 }}
        aria-hidden="true"
      />
      <div className="relative flex flex-col min-h-screen" style={{ zIndex: 10 }}>
        <div className={`flex-1 flex flex-col min-h-screen ${isLineupBuilder ? '' : 'pb-16 md:pb-0'}`}>
          {children}
        </div>
      </div>
      <AdminMobileBottomNav />
    </div>
  );
}
