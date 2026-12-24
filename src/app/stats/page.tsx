import React from 'react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/db';
import { unstable_cache } from 'next/cache';
import { Users } from 'lucide-react';
import { resolvePlayerForSeason } from '@/lib/seasonPlayer';
import SeasonSubNav from '@/components/SeasonSubNav';
import { calculatePlayerPerformance } from '@/lib/performancePoints';
import ScrollReveal from '@/components/ScrollReveal';
import { ensureDbColumns } from '@/lib/dbMigrations';

export const dynamic = 'force-dynamic';
export const revalidate = 60;

const getCachedStatsData = unstable_cache(
  async () => {
    try {
      await ensureDbColumns().catch(() => {});
      const [seasons, allMatches, allPlayersRaw, systemSetting] = await Promise.all([
        prisma.season.findMany({
          orderBy: { year: 'desc' },
          select: { id: true, name: true, year: true, isCurrent: true },
        }),
        prisma.footballMatch.findMany({
          orderBy: { matchDate: 'asc' },
          include: {
            lineups: {
              select: { playerId: true, isStarter: true },
            },
            events: {
              select: { id: true, matchId: true, type: true, minute: true, playerId: true, assistPlayerId: true },
            },
            attendances: {
              select: { id: true, playerId: true, status: true, declineReason: true, invitedAt: true, isLateDecline: true, isManualConfirm: true },
            },
          },
        }),
        prisma.player.findMany({
          where: {
            isGuest: false,
            member: null,
            NOT: [
              { id: 'unknown-player' },
              { slug: 'tidak-diketahui' },
              { name: 'Tidak Diketahui' },
            ],
          },
          select: {
            id: true,
            name: true,
            slug: true,
            number: true,
            position: true,
            photoUrl: true,
            status: true,
            joinDate: true,
            seasonData: true,
            goals: true,
            assists: true,
            appearances: true,
            yellowCards: true,
            redCards: true,
            seasons: { select: { id: true, name: true, year: true } },
            events: {
              select: { id: true, matchId: true, type: true, minute: true, playerId: true, assistPlayerId: true },
            },
            attendances: {
              select: { id: true, playerId: true, status: true, declineReason: true, invitedAt: true, isLateDecline: true, isManualConfirm: true },
            },
            assistedEvents: {
              select: { id: true, matchId: true, type: true, minute: true, playerId: true, assistPlayerId: true },
            },
            lineups: {
              select: {
                matchId: true,
                isStarter: true,
              },
            },
          },
        }),
        (prisma as any).systemSetting.findUnique({ where: { id: 'default' } }).catch(() => null),
      ]);
      return {
        seasons: seasons || [],
        allMatches: allMatches || [],
        allPlayersRaw: allPlayersRaw || [],
        playerDefaultPhoto: systemSetting?.playerDefaultPhoto || '/playertemplate.webp',
      };
    } catch (e) {
      console.warn('Database unreachable in getCachedStatsData, fallback to empty arrays:', e);
      return { seasons: [], allMatches: [], allPlayersRaw: [], playerDefaultPhoto: '/playertemplate.webp' };
    }
  },
  ['mariners-stats-page-cache'],
  { revalidate: 60, tags: ['stats', 'matches', 'players', 'seasons'] }
);

const formatPosition = (pos: string) => {
  const p = (pos || '').toUpperCase();
  if (p === 'GK' || p === 'GOALKEEPER') return 'Goalkeeper';
  if (p === 'DF' || p === 'DEFENDER') return 'Defender';
  if (p === 'MF' || p === 'MIDFIELDER') return 'Midfielder';
  if (p === 'FW' || p === 'FORWARD') return 'Forward';
  return pos;
};

export default async function StatsPage({
  searchParams,
}: {
  searchParams: Promise<{ season?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const cookieSeason = cookieStore.get('public_season')?.value;

  const { seasons, allMatches, allPlayersRaw, playerDefaultPhoto } = await getCachedStatsData();

  const mainSeason = seasons.find((s) => Boolean(s.isCurrent))?.name || (seasons.length > 0 ? seasons[0].name : '2026');
  const defaultSeason = mainSeason;
  // Khusus statistik: ketika awal dibuka tetap menampilkan musim utama
  const selectedSeason = params.season || (cookieSeason && cookieSeason !== 'all' && seasons.some((s) => s.name === cookieSeason) ? cookieSeason : defaultSeason);
  const activeTab = (params.tab || 'all').toLowerCase();

  const isAll = selectedSeason === 'all';

  // 1. Filter Season Matches for Stats Calculation
  const seasonMatches = isAll
    ? allMatches
    : allMatches.filter((m: any) => {
        const s = (m.seasonName || '').trim().toLowerCase();
        const yr =
          m.seasonName?.match(/\d{4}/)?.[0] ||
          (m.matchDate ? new Date(m.matchDate).getFullYear().toString() : '');
        const target = selectedSeason.trim().toLowerCase();
        return s === target || s.includes(target) || yr === target;
      });

  const seasonMatchIds = new Set(seasonMatches.map((m: any) => m.id));

  // Team Stats Calculation
  const finishedMatches = seasonMatches.filter((m: any) => {
    if (m.status === 'finished') return true;
    if (m.homeScore !== null && m.awayScore !== null) return true;
    return false;
  });

  let totalWins = 0;
  let totalDraws = 0;
  let totalLosses = 0;
  let totalGoals = 0;
  let totalConceded = 0;
  let cleanSheets = 0;

  finishedMatches.forEach((m: any) => {
    const marinersScore = m.isHome ? m.homeScore : m.awayScore;
    const opponentScore = m.isHome ? m.awayScore : m.homeScore;
    if (marinersScore !== null && opponentScore !== null) {
      totalGoals += marinersScore;
      totalConceded += opponentScore;
      if (opponentScore === 0) cleanSheets++;
      if (marinersScore > opponentScore) totalWins++;
      else if (marinersScore === opponentScore) totalDraws++;
      else totalLosses++;
    }
  });

  const totalPlayed = finishedMatches.length;
  const winRate = totalPlayed > 0 ? Math.round((totalWins / totalPlayed) * 100) : 0;
  const goalDiff = totalGoals - totalConceded;
  const totalPoints = (totalWins * 3) + (totalDraws * 1);

  // 2. Filter Players for Season:
  // Hanya sertakan pemain yang terdaftar di musim ini, atau yang pernah masuk lineup di musim ini
  const rawPlayers = isAll
    ? allPlayersRaw
    : allPlayersRaw.filter((p: any) => {
        const isEnrolled = Array.isArray(p.seasons) && p.seasons.some((s: any) => {
          const sName = (s.name || '').trim().toLowerCase();
          const sYr = s.year?.toString() || sName.match(/\d{4}/)?.[0];
          const target = selectedSeason.trim().toLowerCase();
          return sName === target || sYr === target;
        });
        if (isEnrolled) return true;

        const hasLineupInSeason = (p.lineups || []).some((l: any) => seasonMatchIds.has(l.matchId));
        return hasLineupInSeason;
      });

  // Calculate individual stats strictly adapted to the selected season!
  const allPlayers = rawPlayers.map((rawP: any) => {
    // Resolve player photo & number for target season, falling back to main season (isCurrent)
    const p = resolvePlayerForSeason(
      resolvePlayerForSeason(rawP, mainSeason),
      !isAll ? selectedSeason : mainSeason
    );

    // Penampilan di musim ini: Starter maupun Cadangan yang masuk skuad laga musim ini
    const calcAppearances = seasonMatches.filter((m: any) => {
      return (m.lineups || []).some((l: any) => l.playerId === p.id);
    }).length;

    // Gol di musim ini
    const calcGoals = (p.events || []).filter((e: any) => {
      if (!seasonMatchIds.has(e.matchId)) return false;
      return e.type === 'goal' || e.type === 'penalty';
    }).length;

    // Assist di musim ini
    const calcAssists =
      (p.events || []).filter((e: any) => {
        if (!seasonMatchIds.has(e.matchId)) return false;
        return e.type === 'assist';
      }).length +
      (p.assistedEvents || []).filter((e: any) => {
        if (!seasonMatchIds.has(e.matchId)) return false;
        return !['sub', 'gk_sub', 'opponent_goal', 'opponent_own_goal', 'opponent_penalty'].includes(e.type);
      }).length;

    // Kartu kuning di musim ini
    const calcYellow = (p.events || []).filter((e: any) => {
      if (!seasonMatchIds.has(e.matchId)) return false;
      return e.type === 'yellow_card';
    }).length;

    // Kartu merah di musim ini
    const calcRed = (p.events || []).filter((e: any) => {
      if (!seasonMatchIds.has(e.matchId)) return false;
      return e.type === 'red_card' || e.type === 'second_yellow';
    }).length;

    // Mode SEMUA MUSIM vs Musim Spesifik
    const appearances = isAll ? Math.max(p.appearances || 0, calcAppearances) : calcAppearances;
    const goals = isAll ? Math.max(p.goals || 0, calcGoals) : calcGoals;
    const assists = isAll ? Math.max(p.assists || 0, calcAssists) : calcAssists;
    const yellowCards = isAll ? Math.max(p.yellowCards || 0, calcYellow) : calcYellow;
    const redCards = isAll ? Math.max(p.redCards || 0, calcRed) : calcRed;

    // Calculate performance points: Gol (+5), Assist (+3), Tampil (+1), Tampil Tanpa Konfirmasi (0), Kartu Kuning (-1), Kartu Merah (-3)
    const perf = calculatePlayerPerformance(p, allMatches, selectedSeason);
    const fallbackBasePoints = (goals * 5) + (assists * 3) + (appearances * 1) - (yellowCards * 1) - (redCards * 3);
    const points = isAll && fallbackBasePoints > perf.statsMatchPoints ? fallbackBasePoints : perf.statsMatchPoints;

    return {
      ...p,
      goals,
      assists,
      appearances,
      yellowCards,
      redCards,
      points, // Pure Top Perform match points
      performancePoints: perf.totalPoints, // EXP points
      isIndiscipline: perf.isIndiscipline,
      badgeColor: perf.badgeColor,
    };
  });

  // Calculate sorted rankings for Performance, Scorers, Assists, Appearances
  const performancePlayers = [...allPlayers]
    .sort((a, b) => b.points - a.points || b.goals - a.goals || b.assists - a.assists || b.appearances - a.appearances)
    .slice(0, 5);

  const topScorers = [...allPlayers]
    .sort((a, b) => b.goals - a.goals || b.points - a.points)
    .slice(0, 5);

  const topAssists = [...allPlayers]
    .sort((a, b) => b.assists - a.assists || b.points - a.points)
    .slice(0, 5);

  const topAppearances = [...allPlayers]
    .sort((a, b) => b.appearances - a.appearances || b.points - a.points)
    .slice(0, 5);

  const statTabs = [
    { key: 'all', label: 'SEMUA' },
    { key: 'team', label: 'STATISTIK TIM' },
    { key: 'performance', label: 'TOP PERFORMA' },
    { key: 'scorers', label: 'TOP SKORER' },
    { key: 'assists', label: 'TOP ASSIST' },
    { key: 'appearances', label: 'TOP PENAMPILAN' },
  ];

  const seasonParam = selectedSeason && selectedSeason !== 'all' ? `&season=${encodeURIComponent(selectedSeason)}` : '';
  const displaySeasonLabel = selectedSeason === 'all' ? 'Semua Musim' : selectedSeason;

  const getRankBadgeStyle = (rank: number): React.CSSProperties | undefined =>
    rank === 0
      ? {
          background: 'linear-gradient(135deg, #fde047 0%, #f59e0b 55%, #b45309 100%)',
          color: '#1e1b08',
          boxShadow: '0 2px 12px rgba(245, 158, 11, 0.45)',
        }
      : rank === 1
      ? {
          background: 'linear-gradient(135deg, #f8fafc 0%, #cbd5e1 55%, #64748b 100%)',
          color: '#0f172a',
          boxShadow: '0 2px 10px rgba(148, 163, 184, 0.4)',
        }
      : rank === 2
      ? {
          background: 'linear-gradient(135deg, #fdba74 0%, #ea580c 55%, #9a3412 100%)',
          color: '#ffffff',
          boxShadow: '0 2px 10px rgba(234, 88, 12, 0.38)',
        }
      : undefined;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
      
      {/* Navigation Filter Tabs (Navbar Underline Style) */}
      <div className="flex items-center justify-start gap-4 sm:gap-6 border-b border-slate-200 overflow-x-auto no-scrollbar">
        {statTabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <Link
              key={tab.key}
              href={`/stats?tab=${tab.key}${seasonParam}`}
              className={`pb-2.5 sm:pb-3 text-xs sm:text-sm font-bold uppercase tracking-wider transition-all duration-200 border-b-2 shrink-0 ${
                isActive
                  ? 'text-blue-600 border-blue-600 font-black'
                  : 'text-slate-500 border-transparent hover:text-slate-900 hover:border-slate-300'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {/* Navigasi Musim (Di Bawah Navigasi Halaman, Latar Sama Persis) */}
      <SeasonSubNav
        seasons={seasons}
        selectedSeason={selectedSeason}
        basePath="/stats"
        searchParams={params}
        showAllOption={true}
      />

      {allPlayers.length === 0 && (
        <ScrollReveal>
          <div className="py-12 text-center space-y-3 border-t border-b border-slate-200">
            <Users className="w-10 h-10 text-slate-400 mx-auto" />
            <p className="text-sm font-bold text-slate-500">
              Belum ada data statistik pemain di {selectedSeason === 'all' ? 'Semua Musim' : `Musim ${selectedSeason}` }.
            </p>
          </div>
        </ScrollReveal>
      )}

      {/* ── 1. STATISTIK TIM (Tanpa box luar, cukup sub box kaca per statistik, judul tanpa ikon) ── */}
      {(activeTab === 'all' || activeTab === 'team') && (
        <ScrollReveal>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                STATISTIK TIM ({displaySeasonLabel})
              </h2>
              <span className="text-[10px] sm:text-xs font-bold text-slate-500">
                {totalPlayed} Laga Resmi
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-9 gap-2 sm:gap-3">
              {[
                { label: 'WIN RATE', value: `${winRate}%`, color: 'text-blue-600' },
                { label: 'MAIN', value: totalPlayed, color: 'text-slate-900' },
                { label: 'MENANG', value: totalWins, color: 'text-emerald-600' },
                { label: 'SERI', value: totalDraws, color: 'text-amber-500' },
                { label: 'KALAH', value: totalLosses, color: 'text-red-500' },
                { label: 'GOL', value: totalGoals, color: 'text-blue-600' },
                { label: 'KEBOBOLAN', value: totalConceded, color: 'text-slate-700' },
                { label: 'SELISIH GOL', value: goalDiff > 0 ? `+${goalDiff}` : goalDiff, color: goalDiff >= 0 ? 'text-blue-600' : 'text-red-500' },
                { label: 'NIRBOBOL', value: cleanSheets, color: 'text-emerald-600' },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="stats-tile-glass rounded-xl sm:rounded-2xl p-3 sm:p-3.5 flex flex-col items-center justify-center text-center transition-transform duration-200 hover:scale-[1.03]"
                >
                  <span className={`text-lg sm:text-xl font-black font-mono leading-none ${stat.color}`}>
                    {stat.value}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-1.5 leading-tight">
                    {stat.label}
                  </span>
                </div>
              ))}
            </div>
            <div className="pt-0.5 text-[9px] sm:text-[10px] text-slate-500 text-left font-medium">
              Dihitung dari {totalPlayed} laga resmi di {selectedSeason === 'all' ? 'Semua Musim' : `Musim ${selectedSeason}`}
            </div>
          </div>
        </ScrollReveal>
      )}

      {/* ── 2. TOP PERFORMA (Gaya identik dengan Beranda: tanpa box & sub-box, garis pembatas, judul tanpa ikon) ── */}
      {(activeTab === 'all' || activeTab === 'performance') && (
        <ScrollReveal delay={60}>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                TOP PERFORM ({displaySeasonLabel})
              </h2>
            </div>

            <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
              {performancePlayers.map((player, rank) => (
                <Link
                  key={player.id}
                  href={`/players/${player.slug}`}
                  className="flex items-center justify-between py-2.5 sm:py-3 px-1 hover:bg-slate-50/40 transition-colors group"
                >
                  <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                    <span
                      style={getRankBadgeStyle(rank)}
                      className={`w-7 h-7 rounded-full font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                        rank > 2 ? 'bg-transparent text-slate-500' : ''
                      }`}
                    >
                      {rank + 1}
                    </span>
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                      <img
                        src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : playerDefaultPhoto}
                        alt={player.name}
                        className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                        <span className="text-blue-600 font-mono font-black">{player.number}</span>
                        <span className="truncate group-hover:text-blue-600 transition-colors">{player.name}</span>
                      </p>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-[8px] sm:text-[9px] text-slate-500 font-bold uppercase tracking-wider">
                          {formatPosition(player.position)}
                        </span>
                        <span className="text-[8px] sm:text-[9px] text-slate-400 font-medium truncate">
                          • {player.goals} Gol • {player.assists} Ast • {player.appearances} Main
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <span className="text-base sm:text-xl font-black font-mono text-blue-600 leading-none">
                      {player.points}
                    </span>
                    <span className="text-[9px] sm:text-[10px] text-slate-500 block font-bold leading-none mt-0.5">
                      POIN
                    </span>
                  </div>
                </Link>
              ))}
            </div>
            <div className="pt-0.5 text-[9px] sm:text-[10px] text-slate-500 text-left font-medium">
              * Poin = Gol (+5), Assist (+3), Tampil (+1), Tampil Tanpa Konfirmasi (0), Kartu Kuning (-1), Kartu Merah (-3)
            </div>
          </div>
        </ScrollReveal>
      )}

      {/* ── 3. GRID TABLES (TOP SKORER, TOP ASSIST, TOP PENAMPILAN — identik dengan Beranda) ── */}
      {(activeTab === 'all' || activeTab === 'scorers' || activeTab === 'assists' || activeTab === 'appearances') && (
        <div className={activeTab === 'all' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8' : 'max-w-3xl'}>
          
          {/* Table 1: Top Scorers */}
          {(activeTab === 'all' || activeTab === 'scorers') && (
            <ScrollReveal className="h-full" delay={0}>
              <div className="space-y-2.5 h-full">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    TOP SKORER ({displaySeasonLabel})
                  </h2>
                </div>

                <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                  {topScorers.map((player, rank) => (
                    <Link
                      key={player.id}
                      href={`/players/${player.slug}`}
                      className="flex items-center justify-between py-2.5 sm:py-3 px-1 hover:bg-slate-50/40 transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                        <span
                          style={getRankBadgeStyle(rank)}
                          className={`w-7 h-7 rounded-full font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                            rank > 2 ? 'bg-transparent text-slate-500' : ''
                          }`}
                        >
                          {rank + 1}
                        </span>
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img
                            src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : playerDefaultPhoto}
                            alt={player.name}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                            <span className="text-blue-600 font-mono font-black">{player.number}</span>
                            <span className="truncate group-hover:text-blue-600 transition-colors">{player.name}</span>
                          </p>
                          <p className="text-[8px] sm:text-[9px] text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                            {formatPosition(player.position)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        <span className="text-base sm:text-xl font-black font-mono text-blue-600 leading-none">
                          {player.goals}
                        </span>
                        <span className="text-[9px] sm:text-[10px] text-slate-500 block font-bold leading-none mt-0.5">
                          GOL
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          )}

          {/* Table 2: Top Assists */}
          {(activeTab === 'all' || activeTab === 'assists') && (
            <ScrollReveal className="h-full" delay={80}>
              <div className="space-y-2.5 h-full">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    TOP ASSIST ({displaySeasonLabel})
                  </h2>
                </div>

                <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                  {topAssists.map((player, rank) => (
                    <Link
                      key={player.id}
                      href={`/players/${player.slug}`}
                      className="flex items-center justify-between py-2.5 sm:py-3 px-1 hover:bg-slate-50/40 transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                        <span
                          style={getRankBadgeStyle(rank)}
                          className={`w-7 h-7 rounded-full font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                            rank > 2 ? 'bg-transparent text-slate-500' : ''
                          }`}
                        >
                          {rank + 1}
                        </span>
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img
                            src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : playerDefaultPhoto}
                            alt={player.name}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                            <span className="text-blue-600 font-mono font-black">{player.number}</span>
                            <span className="truncate group-hover:text-blue-600 transition-colors">{player.name}</span>
                          </p>
                          <p className="text-[8px] sm:text-[9px] text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                            {formatPosition(player.position)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        <span className="text-base sm:text-xl font-black font-mono text-blue-600 leading-none">
                          {player.assists}
                        </span>
                        <span className="text-[9px] sm:text-[10px] text-slate-500 block font-bold leading-none mt-0.5">
                          ASSIST
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          )}

          {/* Table 3: Appearances */}
          {(activeTab === 'all' || activeTab === 'appearances') && (
            <ScrollReveal className="h-full" delay={160}>
              <div className="space-y-2.5 h-full">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs sm:text-sm font-black uppercase tracking-widest text-slate-900">
                    TOP PENAMPILAN ({displaySeasonLabel})
                  </h2>
                </div>

                <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
                  {topAppearances.map((player, rank) => (
                    <Link
                      key={player.id}
                      href={`/players/${player.slug}`}
                      className="flex items-center justify-between py-2.5 sm:py-3 px-1 hover:bg-slate-50/40 transition-colors group"
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                        <span
                          style={getRankBadgeStyle(rank)}
                          className={`w-7 h-7 rounded-full font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                            rank > 2 ? 'bg-transparent text-slate-500' : ''
                          }`}
                        >
                          {rank + 1}
                        </span>
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-slate-200 shrink-0 bg-slate-100">
                          <img
                            src={(player.photoUrl && player.photoUrl !== '/playertemplate.webp') ? player.photoUrl : playerDefaultPhoto}
                            alt={player.name}
                            className="w-full h-full object-cover object-top scale-[1.35] origin-top"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5 truncate">
                            <span className="text-blue-600 font-mono font-black">{player.number}</span>
                            <span className="truncate group-hover:text-blue-600 transition-colors">{player.name}</span>
                          </p>
                          <p className="text-[8px] sm:text-[9px] text-slate-500 font-bold uppercase tracking-wider mt-0.5">
                            {formatPosition(player.position)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0 pl-2">
                        <span className="text-base sm:text-xl font-black font-mono text-blue-600 leading-none">
                          {player.appearances}
                        </span>
                        <span className="text-[9px] sm:text-[10px] text-slate-500 block font-bold leading-none mt-0.5">
                          MAIN
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </ScrollReveal>
          )}

        </div>
      )}

    </div>
  );
}
