'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  Users,
  Trophy,
  MoreHorizontal,
  Newspaper,
  Youtube,
  Layers,
  Wallet,
  Sparkles,
  Shield,
  Lock,
  ExternalLink,
  LogOut,
  X,
  ChevronRight,
} from 'lucide-react';
import { useSystemSetting } from '@/context/SystemSettingContext';

export default function AdminMobileBottomNav() {
  const pathname = usePathname();
  const { isCommunityEnabled } = useSystemSetting();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  // Hide on login and on 2D tactical pitch lineup builder (needs full viewport height)
  if (
    !pathname ||
    pathname === '/admin/login' ||
    /^\/admin\/matches\/[^/]+\/lineup/.test(pathname)
  ) {
    return null;
  }

  const primaryTabs = [
    { label: 'Beranda', href: '/admin/dashboard', icon: LayoutDashboard, exact: true },
    { label: 'Laga', href: '/admin/matches', icon: Calendar, exact: false },
    { label: 'Skuad', href: '/admin/players', icon: Users, exact: false },
    { label: 'Kompetisi', href: '/admin/competitions', icon: Trophy, exact: false },
  ];

  const moreRoutes = [
    { label: 'Berita & Artikel', desc: 'Tulis & edit berita klub', href: '/admin/articles', icon: Newspaper },
    { label: 'Kelola Video', desc: 'Highlight YouTube laga', href: '/admin/videos', icon: Youtube },
    { label: 'Main Poster', desc: 'Slide poster beranda', href: '/admin/main-poster', icon: Layers },
    { label: 'Catatan Pembayaran', desc: 'Iuran lapang & cicilan jersey', href: '/admin/payments', icon: Wallet },
    ...(isCommunityEnabled !== false
      ? [{ label: 'Member & Fun Match', desc: 'Data member & fun match', href: '/admin/members', icon: Sparkles }]
      : []),
    { label: 'Team Management', desc: 'Identitas, tema, lapangan, WA & PIN', href: '/admin/team-management', icon: Shield, locked: true },
  ];

  const isMoreActive = moreRoutes.some((r) => pathname.startsWith(r.href));

  return (
    <>
      {/* Slide-up "Lainnya" Sheet (Mobile Only) */}
      {moreOpen && (
        <div className="md:hidden fixed inset-0 z-[60] flex flex-col justify-end">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMoreOpen(false)}
          />
          <div className="relative z-10 bg-white border-t border-slate-200 rounded-t-2xl shadow-2xl max-h-[82vh] flex flex-col animate-fadeIn">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Menu Lainnya
              </span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Tutup menu"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-slate-100 px-2 py-1">
              {moreRoutes.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMoreOpen(false)}
                    className={`flex items-center gap-3 px-2.5 py-3 rounded-xl transition-colors ${
                      active ? 'bg-blue-50/70' : 'active:bg-slate-100'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-sm font-semibold truncate ${
                            active ? 'text-blue-700' : 'text-slate-900'
                          }`}
                        >
                          {item.label}
                        </span>
                        {item.locked && <Lock className="w-3 h-3 text-slate-400 shrink-0" />}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{item.desc}</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                  </Link>
                );
              })}
            </div>

            <div className="border-t border-slate-100 px-4 py-3 flex items-center gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Link
                href="/"
                target="_blank"
                onClick={() => setMoreOpen(false)}
                className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 active:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Lihat Web
              </Link>
              <form action="/api/auth/logout" method="POST" className="flex-1">
                <button
                  type="submit"
                  className="w-full py-2.5 px-3 rounded-xl bg-rose-50 active:bg-rose-100 text-rose-600 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Logout
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation Bar (Mobile Only) */}
      <nav
        aria-label="Navigasi Admin Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14">
          {primaryTabs.map((tab) => {
            const Icon = tab.icon;
            const active = tab.exact
              ? pathname === tab.href || pathname === '/admin'
              : pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex flex-col items-center justify-center gap-0.5 transition-colors active:bg-slate-50 ${
                  active ? 'text-blue-600' : 'text-slate-500'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
                <span className={`text-[10px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className={`flex flex-col items-center justify-center gap-0.5 transition-colors active:bg-slate-50 cursor-pointer ${
              moreOpen || isMoreActive ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <MoreHorizontal className={`w-5 h-5 ${moreOpen || isMoreActive ? 'stroke-[2.3]' : 'stroke-[1.8]'}`} />
            <span className={`text-[10px] leading-none ${moreOpen || isMoreActive ? 'font-bold' : 'font-medium'}`}>
              Lainnya
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
