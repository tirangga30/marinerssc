import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { getAdminSession } from '@/lib/auth';
import { Users, Calendar, Newspaper, Activity, LogOut, ArrowRight, Shield, Sparkles, Trophy, Lock, Layers, Wallet, Youtube, Eye, ChevronRight } from 'lucide-react';
import { ensureDbColumns } from '@/lib/dbMigrations';
import { getVisitorStats } from '@/lib/analytics';
import DashboardSeasonSelector from '@/components/admin/DashboardSeasonSelector';
import BirthdayAlertBanner from '@/components/admin/BirthdayAlertBanner';

export const dynamic = 'force-dynamic';

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string }>;
}) {
  const session = await getAdminSession();
  if (!session) {
    redirect('/admin/login');
  }

  const cookieStore = await cookies();
  const cookieSeason = cookieStore.get('admin_season')?.value;
  const params = await searchParams;
  const requestedSeason = params.season || cookieSeason;

  // Fetch all seasons with their counts and system settings
  let seasons: any[] = [];
  let systemSetting: any = null;

  try {
    await ensureDbColumns().catch(() => {});
    const res = await Promise.all([
      prisma.season.findMany({
        orderBy: { year: 'desc' },
        include: {
          _count: {
            select: {
              players: true,
              matches: true,
              competitions: true,
            },
          },
        },
      }).catch(() => []),
      (prisma as any).systemSetting.findUnique({
        where: { id: 'default' },
      }).catch(() => null),
    ]);
    seasons = res[0] || [];
    systemSetting = res[1] || null;
  } catch (err) {
    console.error('Error fetching admin dashboard initial data:', err);
  }

  const isCommunityEnabled = systemSetting?.isCommunityEnabled !== false;

  const activeSeason =
    seasons.find((s) => s.name === requestedSeason || s.id === requestedSeason) ||
    seasons.find((s) => s.isCurrent) ||
    seasons[0];

  const activeSeasonName = activeSeason?.name || '2026';

  let seasonPlayerCount = 0;
  let seasonMatchCount = 0;
  let totalAllPlayers = 0;
  let memberCount = 0;
  let funMatchCount = 0;
  let articleCount = 0;
  let winRate = 75;
  let visitorStats = { daily: 0, weekly: 0, monthly: 0 };

  try {
    totalAllPlayers = await prisma.player.count({ where: { isGuest: false, NOT: { id: 'unknown-player' } } });
    memberCount = await prisma.member.count({ where: { status: 'ACTIVE' } });
    funMatchCount = await prisma.funMatch.count();
    articleCount = await prisma.article.count();
    visitorStats = await getVisitorStats().catch(() => ({ daily: 0, weekly: 0, monthly: 0 }));

    if (activeSeason) {
      seasonPlayerCount = activeSeason._count.players;
      seasonMatchCount = await prisma.footballMatch.count({
        where: { seasonName: activeSeason.name },
      });

      const finishedMatches = await prisma.footballMatch.findMany({
        where: { seasonName: activeSeason.name, status: 'finished' },
      });

      const wins = finishedMatches.filter(
        (m: any) =>
          m.homeScore !== null &&
          m.awayScore !== null &&
          ((m.isHome && m.homeScore > m.awayScore) || (!m.isHome && m.awayScore > m.homeScore))
      ).length;

      winRate = finishedMatches.length > 0 ? Math.round((wins / finishedMatches.length) * 100) : 0;
    }
  } catch (e) {
    console.error('Error fetching admin dashboard stats:', e);
  }

  // ── Birthday Detection for Today & Upcoming ──
  const birthdayPlayersToday: any[] = [];
  const upcomingBirthdayPlayers: any[] = [];

  try {
    const playersWithBday = await prisma.player.findMany({
      where: {
        birthDate: { not: null },
        NOT: { id: 'unknown-player' },
      },
      select: {
        id: true,
        name: true,
        number: true,
        position: true,
        birthDate: true,
        photoUrl: true,
        phone: true,
      },
    });

    const nowWib = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
    const currentMonth = nowWib.getMonth();
    const currentDay = nowWib.getDate();
    const currentYear = nowWib.getFullYear();

    playersWithBday.forEach((p) => {
      if (!p.birthDate) return;
      const bDate = new Date(p.birthDate);
      const bDay = bDate.getUTCDate();
      const bMonth = bDate.getUTCMonth();

      if (bDay === currentDay && bMonth === currentMonth) {
        birthdayPlayersToday.push({
          ...p,
          birthDate: p.birthDate.toISOString(),
        });
      } else {
        let nextBday = new Date(currentYear, bMonth, bDay);
        if (nextBday < nowWib) {
          nextBday = new Date(currentYear + 1, bMonth, bDay);
        }
        const diffMs = nextBday.getTime() - nowWib.getTime();
        const daysUntil = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        if (daysUntil <= 14) {
          upcomingBirthdayPlayers.push({
            ...p,
            birthDate: p.birthDate.toISOString(),
            daysUntil,
            formattedDate: bDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }),
          });
        }
      }
    });

    upcomingBirthdayPlayers.sort((a, b) => a.daysUntil - b.daysUntil);
  } catch (err) {
    console.error('Error checking birthdays:', err);
  }

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-3.5 sm:py-10 space-y-3.5 sm:space-y-8">
      
      {/* ── MOBILE HEADER: Ringkas & Datar (Tanpa Banner Glow) ── */}
      <div className="sm:hidden flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1 className="text-base font-bold text-slate-900 truncate">
            Halo, {session.email.split('@')[0]}
          </h1>
          <p className="text-[11px] text-slate-500 font-medium truncate">
            {(systemSetting?.teamName || 'TEAM').toUpperCase()} · Musim {activeSeasonName}
          </p>
        </div>
        <form action="/api/auth/logout" method="POST" className="shrink-0">
          <button
            type="submit"
            className="px-2.5 py-1.5 rounded-lg bg-white active:bg-rose-50 text-slate-600 active:text-rose-600 border border-slate-200 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </button>
        </form>
      </div>

      {/* ── DESKTOP TOP BANNER ── */}
      <div className="hidden sm:flex glass-panel p-4 sm:p-8 rounded-2xl sm:rounded-3xl border border-sky-400/30 flex-col sm:flex-row items-center justify-between gap-4 sm:gap-6 shadow-xl">
        <div className="space-y-1 text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-400 text-[10px] sm:text-xs font-bold uppercase tracking-widest">
            <Shield className="w-3 h-3 text-sky-400" />
            Panel Pengelola Klub
          </div>
          <h1 className="text-xl sm:text-3xl font-black uppercase text-blue-700 blue-gradient-text tracking-tight">
            Selamat Datang, {session.email.split('@')[0]}
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-600 font-medium">
            <span className="uppercase font-bold">{(systemSetting?.teamName || 'TEAM').toUpperCase()}</span> · Pengelolaan Musim Aktif: <b className="text-blue-700 font-bold">Musim {activeSeasonName}</b>
          </p>
        </div>

        <form action="/api/auth/logout" method="POST" className="w-full sm:w-auto">
          <button
            type="submit"
            className="w-full sm:w-auto px-4 py-2 sm:py-2.5 rounded-xl bg-white hover:bg-red-50 text-slate-700 hover:text-red-600 border border-slate-200 shadow-sm text-xs font-bold uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Logout
          </button>
        </form>
      </div>

      {/* ── BIRTHDAY ALERT BANNER & WHATSAPP GROUP GREETING ── */}
      <BirthdayAlertBanner
        birthdayPlayers={birthdayPlayersToday}
        upcomingPlayers={upcomingBirthdayPlayers}
        teamName={systemSetting?.teamName || 'TIM'}
      />

      {/* ── PROMINENT SEASON SELECTOR ON DASHBOARD ── */}
      <DashboardSeasonSelector seasons={seasons} selectedSeason={activeSeasonName} />

      {/* ── MOBILE STATS STRIP (Bersih, Datar, Mudah Dipindai) ── */}
      <div className="sm:hidden bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
        <div className={`grid ${isCommunityEnabled ? 'grid-cols-5' : 'grid-cols-4'} divide-x divide-slate-100 text-center`}>
          <div className="py-2.5 px-1">
            <p className="text-base font-black font-mono text-slate-900 leading-none">{seasonPlayerCount}</p>
            <p className="text-[10px] font-medium text-slate-500 mt-1 truncate">Skuad</p>
          </div>
          <div className="py-2.5 px-1">
            <p className="text-base font-black font-mono text-slate-900 leading-none">{seasonMatchCount}</p>
            <p className="text-[10px] font-medium text-slate-500 mt-1 truncate">Laga</p>
          </div>
          <div className="py-2.5 px-1">
            <p className="text-base font-black font-mono text-blue-600 leading-none">{winRate}%</p>
            <p className="text-[10px] font-medium text-slate-500 mt-1 truncate">Menang</p>
          </div>
          <div className="py-2.5 px-1">
            <p className="text-base font-black font-mono text-slate-900 leading-none">{articleCount}</p>
            <p className="text-[10px] font-medium text-slate-500 mt-1 truncate">Berita</p>
          </div>
          {isCommunityEnabled && (
            <div className="py-2.5 px-1">
              <p className="text-base font-black font-mono text-amber-600 leading-none">{memberCount}</p>
              <p className="text-[10px] font-medium text-slate-500 mt-1 truncate">Member</p>
            </div>
          )}
        </div>

        {/* Pengunjung Web 1-Baris Ringkas */}
        <div className="px-3 py-2 flex items-center justify-between gap-2 bg-slate-50/60">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 shrink-0">
            Pengunjung
          </span>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-slate-600">
              Hari <b className="text-emerald-700 font-black">{visitorStats.daily}</b>
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              7H <b className="text-blue-700 font-black">{visitorStats.weekly}</b>
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              30H <b className="text-slate-900 font-black">{visitorStats.monthly}</b>
            </span>
          </div>
        </div>
      </div>

      {/* ── DESKTOP STATS OVERVIEW GRID ── */}
      <div className={`hidden sm:grid grid-cols-2 ${isCommunityEnabled ? 'md:grid-cols-3 lg:grid-cols-6' : 'md:grid-cols-5'} gap-2.5 sm:gap-4`}>
        <div className="glass-panel p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-blue-200 space-y-1 bg-white shadow-sm">
          <div className="flex items-center justify-between text-blue-700">
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded">
              Musim {activeSeasonName}
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-slate-900">{seasonPlayerCount}</p>
          <p className="text-[10px] text-slate-600 font-semibold truncate">
            Skuad Terdaftar ({totalAllPlayers} di klub)
          </p>
        </div>

        <div className="glass-panel p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-blue-200 space-y-1 bg-white shadow-sm">
          <div className="flex items-center justify-between text-blue-700">
            <Calendar className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded">
              Musim {activeSeasonName}
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-slate-900">{seasonMatchCount}</p>
          <p className="text-[10px] text-slate-600 font-semibold truncate">Laga Utama Musim Ini</p>
        </div>

        <div className="glass-panel p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-blue-200 space-y-1 bg-white shadow-sm">
          <div className="flex items-center justify-between text-blue-700">
            <Activity className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded">
              Musim {activeSeasonName}
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-blue-700">{winRate}%</p>
          <p className="text-[10px] text-slate-600 font-semibold truncate">Rasio Menang</p>
        </div>

        {isCommunityEnabled && (
          <div className="glass-panel p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-amber-200 space-y-1 bg-white shadow-sm">
            <div className="flex items-center justify-between text-amber-700">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded">Komunitas</span>
            </div>
            <p className="text-2xl sm:text-3xl font-black font-mono text-amber-700">{memberCount}</p>
            <p className="text-[10px] text-slate-600 font-semibold truncate">Member Aktif ({funMatchCount} Fun Match)</p>
          </div>
        )}

        <div className="glass-panel p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 space-y-1 bg-white shadow-sm">
          <div className="flex items-center justify-between text-blue-700">
            <Newspaper className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 rounded">Berita</span>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-slate-900">{articleCount}</p>
          <p className="text-[10px] text-slate-600 font-semibold truncate">Artikel Berita</p>
        </div>

        <div className="glass-panel p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-emerald-200 space-y-1.5 bg-white shadow-sm col-span-2 md:col-span-1">
          <div className="flex items-center justify-between text-emerald-700">
            <Eye className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded">
              Pengunjung Web
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 pt-0.5 text-center">
            <div className="rounded-lg bg-slate-50 border border-slate-100 py-1 px-1">
              <p className="text-sm sm:text-base font-black font-mono text-emerald-700 leading-none">{visitorStats.daily}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500 mt-1">Harian</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-100 py-1 px-1">
              <p className="text-sm sm:text-base font-black font-mono text-blue-700 leading-none">{visitorStats.weekly}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500 mt-1">Mingguan</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-100 py-1 px-1">
              <p className="text-sm sm:text-base font-black font-mono text-slate-900 leading-none">{visitorStats.monthly}</p>
              <p className="text-[8px] font-bold uppercase text-slate-500 mt-1">Bulanan</p>
            </div>
          </div>
          <p className="text-[10px] text-slate-600 font-semibold truncate">Statistik Pengunjung</p>
        </div>
      </div>

      {/* ── MOBILE MENU LIST (Sederhana, Interaktif, Terkelompok, Tanpa AI Slop) ── */}
      <div className="sm:hidden space-y-3.5">
        {/* Grup 1: Tim & Pertandingan */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            Tim &amp; Pertandingan
          </p>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            <Link
              href="/admin/matches"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Kelola Pertandingan</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Jadwal, skor &amp; lineup 2D</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>

            <Link
              href="/admin/players"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Kelola Skuad Utama</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">{seasonPlayerCount} di musim ini · {totalAllPlayers} total klub</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>

            <Link
              href="/admin/competitions"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Trophy className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Kelola Kompetisi</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Liga, turnamen &amp; friendly</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>

            {isCommunityEnabled && (
              <Link
                href="/admin/members"
                className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-slate-900 leading-tight">Member &amp; Fun Match</p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">{memberCount} aktif · {funMatchCount} fun match</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
              </Link>
            )}
          </div>
        </div>

        {/* Grup 2: Konten & Pembayaran */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            Konten &amp; Pembayaran
          </p>
          <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
            <Link
              href="/admin/articles"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Newspaper className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Berita &amp; Artikel</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Tulis berita &amp; laporan laga</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>

            <Link
              href="/admin/videos"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Youtube className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Kelola Video</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Link YouTube highlight laga</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>

            <Link
              href="/admin/main-poster"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Main Poster</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Slide poster beranda</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>

            <Link
              href="/admin/payments"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight">Catatan Pembayaran</p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Iuran lapang &amp; cicilan jersey</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>
          </div>
        </div>

        {/* Grup 3: Pengaturan */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 px-1">
            Pengaturan
          </p>
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <Link
              href="/admin/team-management"
              className="flex items-center gap-3 px-3.5 py-3 active:bg-slate-50 transition-colors"
            >
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                <Shield className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 leading-tight flex items-center gap-1.5">
                  <span>Team Management</span>
                  <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                </p>
                <p className="text-[11px] text-slate-500 truncate mt-0.5">Identitas, tema, lapangan, WA &amp; PIN</p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── DESKTOP ACTION SHORTCUT MODULES ── */}
      <div className="hidden sm:grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        
        {/* Module 1: Kelola Kompetisi */}
        <Link
          href="/admin/competitions"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-blue-400 card-glow-hover space-y-3 bg-white shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl blue-gradient-bg text-white flex items-center justify-center shadow-lg border border-white/20">
            <Trophy className="w-5 h-5 text-amber-300" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors uppercase">
              Kelola Kompetisi
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">Kelola daftar turnamen, liga, dan friendly match klub untuk setiap musim.</p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-blue-700 flex items-center gap-1">
            Buka Kompetisi <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 2: Players */}
        <Link
          href="/admin/players"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-blue-400 card-glow-hover space-y-3 bg-white shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl blue-gradient-bg text-white flex items-center justify-center shadow-lg border border-white/20">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors uppercase">
              Kelola Skuad Utama
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">Bio, foto 4:5, posisi, nomor, dan statistik pemain utama.</p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-blue-700 flex items-center gap-1">
            Buka Skuad <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 3: Matches & Lineup */}
        <Link
          href="/admin/matches"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-blue-400 card-glow-hover space-y-3 bg-white shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl blue-gradient-bg text-white flex items-center justify-center shadow-lg border border-white/20">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors uppercase">
              Kelola Pertandingan
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">Jadwal laga, live skor, dan susunan pemain di 2D Lineup Builder.</p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-blue-700 flex items-center gap-1">
            Buka Laga <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 4: Members & Community */}
        {isCommunityEnabled && (
          <Link
            href="/admin/members"
            className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-amber-200 hover:border-amber-400 card-glow-hover space-y-3 bg-white shadow-sm"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center shadow-lg border border-white/20">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 group-hover:text-amber-700 transition-colors uppercase">
                Kelola Member &amp; Fun Match
              </h3>
              <p className="text-[11px] text-slate-600 mt-1">Data member, ID login, tarik ke skuad utama, dan jadwal fun match.</p>
            </div>
            <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-amber-700 flex items-center gap-1">
              Buka Member <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </Link>
        )}

        {/* Module 5: Articles */}
        <Link
          href="/admin/articles"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-slate-200 hover:border-blue-400 card-glow-hover space-y-3 bg-white shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl blue-gradient-bg text-white flex items-center justify-center shadow-lg border border-white/20">
            <Newspaper className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors uppercase">
              Kelola Berita &amp; Artikel
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">Tulis dan terbitkan berita terbaru seputar klub dan laporan laga.</p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-blue-700 flex items-center gap-1">
            Buka Artikel <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 6: Team Management (Portal Khusus PIN) */}
        <Link
          href="/admin/team-management"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-amber-200 hover:border-amber-400 card-glow-hover space-y-3 bg-amber-50/30 relative overflow-hidden shadow-sm"
        >
          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm">
            <Lock className="w-2.5 h-2.5 text-amber-700" /> TERKUNCI PIN
          </div>
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-white flex items-center justify-center shadow-lg border border-white/20">
            <Shield className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-amber-700 transition-colors uppercase">
              Team Management
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">
              Logo klub, nama tim, wallpaper login &amp; panel admin, kelola user &amp; PIN keamanan.
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-amber-700 flex items-center gap-1">
            Buka Portal (PIN) <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 7: Main Poster (Hero Beranda Slide) */}
        <Link
          href="/admin/main-poster"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-blue-200 hover:border-blue-400 card-glow-hover space-y-3 bg-blue-50/20 relative overflow-hidden shadow-sm"
        >
          <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 border border-blue-300 text-[9px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm">
            <Sparkles className="w-2.5 h-2.5 text-blue-700" /> SLIDE 5 DETIK
          </div>
          <div className="w-10 h-10 rounded-xl blue-gradient-bg text-white flex items-center justify-center shadow-lg border border-white/20">
            <Layers className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-blue-700 transition-colors uppercase">
              Main Poster
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">
              Unggah hingga 5 poster beranda yang berputar bergantian secara otomatis tiap 5 detik.
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-blue-700 flex items-center gap-1">
            Kelola Poster <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 8: Catatan Pembayaran */}
        <Link
          href="/admin/payments"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-emerald-200 hover:border-emerald-400 card-glow-hover space-y-3 bg-emerald-50/20 relative overflow-hidden shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white flex items-center justify-center shadow-lg border border-white/20">
            <Wallet className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-emerald-700 transition-colors uppercase">
              Catatan Pembayaran
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">
              Catat iuran lapang per pertandingan, cicilan jersey &amp; potongan sponsor, serta rincian nombok/lebihan.
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-emerald-700 flex items-center gap-1">
            Buka Catatan <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

        {/* Module 9: Kelola Video */}
        <Link
          href="/admin/videos"
          className="group glass-panel p-4 sm:p-5 rounded-xl sm:rounded-2xl border border-rose-200 hover:border-rose-400 card-glow-hover space-y-3 bg-rose-50/20 relative overflow-hidden shadow-sm"
        >
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-500 to-rose-700 text-white flex items-center justify-center shadow-lg border border-white/20">
            <Youtube className="w-5 h-5 text-white" />
          </div>
          <div>
            <h3 className="text-base font-black text-slate-900 group-hover:text-rose-700 transition-colors uppercase">
              Kelola Video
            </h3>
            <p className="text-[11px] text-slate-600 mt-1">
              Tambahkan link video YouTube highlight atau rekaman penuh untuk ditampilkan di detail pertandingan.
            </p>
          </div>
          <div className="pt-2 border-t border-slate-100 text-[11px] font-bold text-rose-700 flex items-center gap-1">
            Buka Video <ArrowRight className="w-3.5 h-3.5" />
          </div>
        </Link>

      </div>

    </div>
  );
}
